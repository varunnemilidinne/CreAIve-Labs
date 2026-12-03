"""BusinessOnboardingWorkflow (section 30) and ReconfigureWorkflow.

intake -> normalize identity -> lookup trade profile -> determine knowledge
gaps -> research (only if required) -> retrieve knowledge -> blueprint
(planner) -> validate (compiler + verifier) -> simulate -> browser verify ->
provision -> publish -> observe (Perfect Provision Rate window).

Every step is resumable and idempotent. Nothing publishes unless every
mandatory check passes; anything unresolved stops for the owner or an admin.
"""
from __future__ import annotations

from datetime import datetime, timedelta, timezone

import httpx

from .. import flags
from ..agents.planner import Intake, plan_business, request_module, verify_fit
from ..agents.research import ResearchRequest, research, synthesize_profile
from ..config import settings
from ..db.client import db
from ..knowledge import claims as claim_store
from ..knowledge import trade_profiles
from ..knowledge.sources import SourceIn, save_source
from ..observability.context import RequestContext
from ..os import pipeline as os_pipeline
from ..retrieval.progressive import Sufficiency, retrieve
from ..tools.capabilities import config_tools
from ..validation import compiler
from .engine import RunContext, Step, StepResult, WorkflowDef, define, start
from .simulation import simulate

OBSERVE_DAYS = 7
_retrievals: dict[str, object] = {}  # run id -> RetrievalResult handed from retrieve to blueprint in-process


async def s_intake(rc: RunContext) -> StepResult:
    intake = Intake.model_validate(rc.input["intake"])
    return StepResult("succeeded", {"trade": trade_profiles.slug(intake.trade)},
                      state={"intake": intake.model_dump(), "trade": trade_profiles.slug(intake.trade)})


async def s_identity(rc: RunContext) -> StepResult:
    """The owner's own statements become OWNER_CONFIRMED claims (highest authority)."""
    intake = Intake.model_validate(rc.state["intake"])
    tenant = rc.run["tenant_id"]
    from ..reliability.fixtures import is_fixture
    if await is_fixture(tenant):
        return StepResult("skipped", {"reason": "fixture business: intake statements are not saved as knowledge"})
    src = await save_source(SourceIn(source_type="OWNER", content=intake.model_dump_json(), title="Owner intake",
                                     tenant_id=tenant, metadata={"workflow_id": rc.run["id"]}))
    saved = []
    facts = [("name", "text", intake.business_name, f"The business is called {intake.business_name}"),
             ("trade", "text", intake.trade, f"The business is a {intake.trade}"),
             ("description", "text", intake.description[:500], intake.description[:500])]
    if intake.hours:
        facts.append(("hours", "hours", intake.hours, f"Business hours: {intake.hours}"))
    if intake.location:
        facts.append(("service_area", "text", intake.location, f"Serves {intake.location}"))
    for pred, typ, val, stmt in facts:
        r = await claim_store.save_claim(claim_store.ClaimIn(
            subject_type="business", subject_id=tenant or intake.business_name, predicate=pred, object_type=typ, object_value=val,
            statement=stmt, scope="BUSINESS", tenant_id=tenant, trade=rc.state["trade"], freshness_policy="volatile",
            evidence=[claim_store.EvidenceIn(source_id=src["id"], source_type="OWNER", evidence_text=str(val)[:500])]))
        saved.append(r.claim["id"])
    return StepResult("succeeded", {"owner_claims": len(saved)}, state={"owner_source_id": src["id"], "owner_claim_ids": saved})


async def s_trade_profile(rc: RunContext) -> StepResult:
    p = await trade_profiles.latest(rc.state["trade"])
    return StepResult("succeeded", {"found": bool(p), "status": (p or {}).get("status"), "version": (p or {}).get("version")},
                      state={"profile_status": (p or {}).get("status"), "profile_version": (p or {}).get("version")})


async def s_gaps(rc: RunContext) -> StepResult:
    intake = Intake.model_validate(rc.state["intake"])
    workers = []
    p = await trade_profiles.latest(rc.state["trade"])
    recent = bool(p) and datetime.fromisoformat(str(p["created_at"]).replace("Z", "+00:00")) > datetime.now(timezone.utc) - timedelta(days=30)
    if rc.state.get("profile_status") != "verified" and not recent:
        workers += ["trade", "workflow", "regulatory"]
    if intake.business_url:
        workers.append("business")
    return StepResult("succeeded", {"research_workers": workers}, state={"research_workers": workers})


async def s_research(rc: RunContext) -> StepResult:
    workers = rc.state.get("research_workers") or []
    if not workers:
        return StepResult("skipped", {"reason": "trade knowledge already verified"})
    if not await flags.enabled("research.enabled", rc.ctx):
        return StepResult("skipped", {"reason": "flag research.enabled is off; planning from internal knowledge and the owner's description"},
                          state={"research_skipped": True})
    intake = Intake.model_validate(rc.state["intake"])
    res = await research(rc.ctx, rc.rec, ResearchRequest(trade=intake.trade, business_name=intake.business_name,
                                                         business_url=intake.business_url, location=intake.location, workers=workers))
    profile = await synthesize_profile(rc.ctx, rc.rec, intake.trade, res) if any(w != "business" for w in workers) else None
    return StepResult("succeeded", {"verified": len(res.verified), "inferred": len(res.inferred), "conflicted": len(res.conflicted),
                                    "unknown": res.unknown[:20], "sources": len(res.source_ids),
                                    "profile_version": (profile or {}).get("version"), "profile_status": (profile or {}).get("status")},
                      state={"research_claim_ids": res.claim_ids, "research_unknowns": res.unknown[:20]})


async def s_retrieve(rc: RunContext) -> StepResult:
    intake = Intake.model_validate(rc.state["intake"])
    q = f"How should a {intake.trade} business be set up? {intake.description[:600]}"
    r = await retrieve(rc.ctx, rc.rec, q, trade=rc.state["trade"], need=Sufficiency(min_units=3), use_cache=False)
    _retrievals[rc.run["id"]] = r  # in-process handoff to the next step (state stays JSON)
    return StepResult("succeeded", r.as_dict(), state={"retrieval": r.as_dict()})


async def s_blueprint(rc: RunContext) -> StepResult:
    if rc.state.get("path") == "os":
        _retrievals.pop(rc.run["id"], None)
        return StepResult("skipped", {"reason": "no hand-built dashboard for this trade; generating its own operating system"})
    intake = Intake.model_validate(rc.state["intake"])
    retrieval = _retrievals.pop(rc.run["id"], None)
    if retrieval is None:  # resumed in a new process: retrieve again (cheap, cached)
        retrieval = await retrieve(rc.ctx, rc.rec, f"How should a {intake.trade} business be set up? {intake.description[:600]}",
                                   trade=rc.state["trade"], need=Sufficiency(min_units=3))
    tenant = rc.run["tenant_id"]
    previous = await config_tools.current_published(tenant) if tenant else None
    version = await config_tools.next_version(tenant) if tenant else 1
    plan = await plan_business(rc.ctx, rc.rec, intake, retrieval=retrieval, version=version, previous=previous)
    if not plan.config or not plan.report:
        return StepResult("failed", {"error": plan.error}, message=plan.error or "planner failed", retry_in_s=120)
    unknowns = [u.model_dump() for u in (plan.output.unknowns if plan.output else [])]
    status = {"PASS": "validated", "FAIL": "rejected"}.get(plan.report.status, "requires_review")
    row = await config_tools.store_draft(rc.ctx, plan.config, plan.report.model_dump(), status,
                                         explanation={"modules": plan.output.explanations if plan.output else {},
                                                      "blueprint": plan.output.blueprint.model_dump() if plan.output else None})
    out = {"config_id": row["id"], "version": row["version"], "validation": plan.report.status, "attempts": plan.attempts,
           "failures": [c.model_dump() for c in plan.report.failures][:20], "unknowns": unknowns}
    return StepResult("succeeded", out, state={"config_id": row["id"], "config": plan.config, "validation": plan.report.status,
                                               "unknowns": unknowns})


async def s_validate(rc: RunContext) -> StepResult:
    if rc.state.get("path") == "os":
        return await os_pipeline.os_validate(rc)
    intake = Intake.model_validate(rc.state["intake"])
    tenant = rc.run["tenant_id"]
    report, _ = await compiler.validate(rc.state["config"], rc.ctx,
                                        previous=await config_tools.current_published(tenant) if tenant else None)
    verdict = await verify_fit(rc.ctx, rc.rec, intake, rc.state["config"], None)
    out = {"compiler": report.status, "failures": [c.model_dump() for c in report.failures][:20],
           "verifier": verdict.model_dump() if verdict else None}
    for need in (verdict.uncovered_needs if verdict else [])[:3]:
        gap = await request_module(rc.ctx, rc.rec, need, intake)
        out.setdefault("gap_requests", []).append(gap)
    if report.status == "FAIL":
        return StepResult("requires_review", out, message="configuration failed deterministic validation")
    if report.status in ("REQUIRES_REVIEW", "UNKNOWN"):
        return StepResult("requires_review", out, message="owner confirmation needed: " +
                          "; ".join(c.message for c in report.failures if c.status != "PASS")[:400])
    if verdict and (verdict.verdict == "REQUIRES_REVIEW" or verdict.fit_score < 0.6):
        return StepResult("requires_review", out, message=f"verifier fit {verdict.fit_score:.2f}: review before publishing")
    return StepResult("succeeded", out, state={"verifier_score": verdict.fit_score if verdict else None})


async def s_simulate(rc: RunContext) -> StepResult:
    if rc.state.get("path") == "os":
        return await os_pipeline.os_simulate(rc)
    tenant = rc.run["tenant_id"] or "00000000-0000-4000-8000-000000000001"
    results = await simulate(tenant, rc.state["config"])
    rows = [{"run_id": rc.run["id"], "tenant_id": rc.run["tenant_id"], "kind": "simulation", "scenario": r.scenario, "status": r.status,
             "mandatory": r.mandatory, "details": r.details, "latency_ms": r.latency_ms} for r in results]
    if rows:
        await db().insert("wf_verifications", rows, returning=False)
    failed = [r.scenario for r in results if r.mandatory and r.status == "FAIL"]
    out = {"scenarios": len(results), "passed": sum(r.status == "PASS" for r in results), "failed": failed}
    if failed:
        return StepResult("requires_review", out, message=f"mandatory scenarios failed: {failed}")
    return StepResult("succeeded", out)


async def s_browser(rc: RunContext) -> StepResult:
    """Real UI check in GitHub Actions (Playwright) as the owner; results come back as wf_verifications rows."""
    tenant = rc.run["tenant_id"]
    if not tenant:
        return StepResult("skipped", {"reason": "no tenant yet"})
    rows = await db().select("wf_verifications", "scenario,persona,status,mandatory,details", {"run_id": f"eq.{rc.run['id']}", "kind": "eq.browser"})
    requested_at = rc.state.get("browser_requested_at")
    if rows and requested_at:
        failed = [r["scenario"] for r in rows if r["mandatory"] and r["status"] == "FAIL"]
        missing = browser_evidence_missing(rc, rows)
        out = {"checks": len(rows), "passed": sum(r["status"] == "PASS" for r in rows), "failed": failed, "missing": missing}
        if failed:
            return StepResult("requires_review", out, message=f"browser checks failed: {failed[:5]}")
        if missing:   # no evidence is not a pass
            return StepResult("requires_review", out, message=f"browser verification incomplete; no passing result for: {missing[:5]}")
        return StepResult("succeeded", out)
    requested = rc.state.get("browser_requested_at")
    if requested and datetime.fromisoformat(requested) < datetime.now(timezone.utc) - timedelta(minutes=45):
        return StepResult("requires_review", {"reason": "browser verification did not report within 45 minutes"},
                          message="browser verification timed out")
    if not requested:
        s = settings()
        if not s.github_token:
            return StepResult("requires_review", {"reason": "GITHUB_ACCESS_TOKEN missing; cannot run browser verification"},
                              message="browser verification unavailable")
        from ..validation.catalog import MODULES
        if rc.state.get("path") == "os":
            host, pages = "os", os_pipeline.os_pages(rc.state["os_blueprint"])
        else:
            cfg = rc.state["config"]
            host = cfg["host"]
            pages = sorted({MODULES[m["id"]].pages[cfg["host"]] for m in cfg["modules"] if m.get("enabled", True) and m["id"] in MODULES
                            and cfg["host"] in MODULES[m["id"]].pages})
        async with httpx.AsyncClient(timeout=20) as c:
            r = await c.post(f"https://api.github.com/repos/{s.github_repo}/dispatches",
                             headers={"Authorization": f"token {s.github_token}", "Accept": "application/vnd.github+json"},
                             json={"event_type": "ai-browser-verify", "client_payload": {
                                 "run_id": rc.run["id"], "tenant_id": tenant, "host": host, "pages": pages,
                                 "blueprint_id": rc.state.get("os_blueprint_id")}})
        if r.status_code >= 300:
            return StepResult("failed", {"github_status": r.status_code, "body": r.text[:300]}, message="could not start browser verification")
        return StepResult("waiting", {"dispatched": True, "pages": pages}, state={"browser_requested_at": datetime.now(timezone.utc).isoformat()},
                          retry_in_s=120)
    return StepResult("waiting", {"waiting_for": "browser verification results"}, retry_in_s=120)


def browser_evidence_missing(rc: RunContext, rows: list[dict]) -> list[str]:
    """Every expected page (and, for generated systems, every record form) needs a PASS row."""
    passed = {r["scenario"] for r in rows if r["status"] == "PASS"}
    if rc.state.get("path") == "os":
        bp = rc.state["os_blueprint"]
        expected = [f"page {p}?preview={rc.state.get('os_blueprint_id')}" for p in os_pipeline.os_pages(bp)]
        expected += [f"create {e['label'].lower()} through the form" for e in bp["entities"]]
    else:
        expected = []
    return [e for e in expected if e not in passed]


async def s_provision(rc: RunContext) -> StepResult:
    if rc.state.get("path") == "os":
        return await os_pipeline.os_provision(rc)
    tenant = rc.run["tenant_id"]
    if not tenant:
        return StepResult("requires_review", {"reason": "tenant does not exist"}, message="no tenant to provision")
    ctx = rc.ctx.child(auth_kind="internal", is_admin=True)
    res = await config_tools.publish(ctx, rc.state["config_id"])
    if res.get("status") != "published":
        return StepResult("requires_review", res, message=f"publish blocked: {res.get('status')}")
    return StepResult("succeeded", res, state={"published": True, "published_at": datetime.now(timezone.utc).isoformat()})


async def s_publish(rc: RunContext) -> StepResult:
    await db().insert("ai_outcomes", {"workflow_id": rc.run["id"], "tenant_id": rc.run["tenant_id"], "outcome": "tenant_provisioned",
                                      "success": True, "attributes": {"config_id": rc.state.get("config_id"),
                                                                      "verifier_score": rc.state.get("verifier_score")}}, returning=False)
    return StepResult("succeeded", {"live": True})


async def s_observe(rc: RunContext) -> StepResult:
    """Perfect Provision Rate: after the window, zero mandatory owner corrections,
    zero critical workflow failures, zero permission/security failures."""
    published = datetime.fromisoformat(rc.state["published_at"])
    due = published + timedelta(days=OBSERVE_DAYS)
    now = datetime.now(timezone.utc)
    if now < due:
        return StepResult("waiting", {"until": due.isoformat()}, retry_in_s=int((due - now).total_seconds()) + 60)
    tenant = rc.run["tenant_id"]
    corrections = await db().count("ai_feedback", {"tenant_id": f"eq.{tenant}", "kind": "in.(corrected,module_disabled,rejected)",
                                                   "created_at": f"gte.{published.isoformat()}"})
    failures = await db().count("ai_traces", {"tenant_id": f"eq.{tenant}", "status": "eq.error", "created_at": f"gte.{published.isoformat()}"})
    denied = await db().count("ai_spans", {"tenant_id": f"eq.{tenant}", "kind": "eq.tool", "status": "eq.error",
                                          "started_at": f"gte.{published.isoformat()}"})
    perfect = corrections == 0 and failures == 0 and denied == 0
    await db().insert("ai_outcomes", {"workflow_id": rc.run["id"], "tenant_id": tenant, "outcome": "perfect_provision", "success": perfect,
                                      "attributes": {"owner_corrections": corrections, "ai_errors": failures, "tool_errors": denied,
                                                     "window_days": OBSERVE_DAYS}}, returning=False)
    return StepResult("succeeded", {"perfect": perfect, "owner_corrections": corrections, "ai_errors": failures, "tool_errors": denied})


STEPS = (
    Step("intake", s_intake), Step("normalize_identity", s_identity), Step("lookup_trade_profile", s_trade_profile),
    Step("determine_gaps", s_gaps), Step("research", s_research, mandatory=False, max_attempts=2),
    Step("retrieve_knowledge", s_retrieve), Step("choose_path", os_pipeline.s_choose_path), Step("create_blueprint", s_blueprint),
    Step("os_intake", os_pipeline.s_os_intake), Step("os_domain_model", os_pipeline.s_os_model),
    Step("os_specialists", os_pipeline.s_os_specialists), Step("os_assemble", os_pipeline.s_os_assemble, max_attempts=2),
    Step("os_review", os_pipeline.s_os_review, max_attempts=2), Step("os_priors", os_pipeline.s_os_priors, mandatory=False, max_attempts=1),
    Step("validate", s_validate),
    Step("simulate", s_simulate), Step("browser_verify", s_browser, max_attempts=2), Step("provision", s_provision),
    Step("publish", s_publish), Step("observe", s_observe, mandatory=False),
)
ONBOARDING = define(WorkflowDef("business_onboarding", STEPS))
RECONFIGURE = define(WorkflowDef("business_reconfigure", STEPS))


async def start_onboarding(tenant_id: str | None, intake: Intake, idempotency_key: str | None = None) -> dict:
    return await start("business_onboarding", {"intake": intake.model_dump()}, tenant_id=tenant_id, idempotency_key=idempotency_key)


async def start_reconfigure(ctx: RequestContext, request: str) -> str:
    t = await db().one("tenants", "name,business_type", {"id": f"eq.{ctx.tenant_id}"}) or {}
    intake = Intake(business_name=t.get("name") or "My business", trade=t.get("business_type") or "other", description=request)
    run = await start("business_reconfigure", {"intake": intake.model_dump()}, tenant_id=ctx.tenant_id)
    return run["id"]


async def s_trade_research(rc: RunContext) -> StepResult:
    """Admin-triggered trade research: workers -> claims -> versioned trade profile."""
    req = ResearchRequest(trade=rc.input["trade"], location=rc.input.get("location"), workers=rc.input.get("workers"))
    res = await research(rc.ctx, rc.rec, req)
    profile = await synthesize_profile(rc.ctx, rc.rec, req.trade, res)
    return StepResult("succeeded", {"verified": len(res.verified), "inferred": len(res.inferred), "conflicted": len(res.conflicted),
                                    "unknown": res.unknown[:20], "sources": len(res.source_ids),
                                    "profile": {k: (profile or {}).get(k) for k in ("trade", "version", "status", "confidence")}})


TRADE_RESEARCH = define(WorkflowDef("trade_research", (Step("research_trade", s_trade_research, max_attempts=2),)))
