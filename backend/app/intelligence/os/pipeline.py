"""Orchestration of OS generation inside BusinessOnboardingWorkflow. Each stage is
a durable, checkpointed workflow step; agents exchange structured state only.

choose_path -> os_intake -> os_domain_model -> os_specialists (4 in parallel)
-> os_assemble (code merge + code validation + error router, bounded repair)
-> os_review (independent reviewer, one routed repair) -> validate -> simulate
(code + generated scenarios) -> browser_verify (preview) -> provision (code)."""
from __future__ import annotations

import asyncio
import re
import time
from datetime import datetime, timezone

from ..agents.planner import Intake, _knowledge_block
from ..db.client import db
from ..knowledge import trade_profiles
from ..observability.tracing import span
from ..validation.dsl import ValidationReport
from ..workflows.engine import RunContext, StepResult
from . import agents as A
from .blueprint import OSBlueprint
from .compiler import validate_blueprint
from .merge import merge, prune_optional, route_errors
from .simulate import SimResult, generated, run_scenario

# Trades with a hand-built dashboard: onboarding stays on the host path.
HOST_TRADES = {
    "restaurant": ("restaurant", "cafe", "bistro", "diner", "pizzeria", "bar and grill", "eatery"),
    "grooming": ("grooming", "pet grooming", "dog grooming", "groomer"),
    "landscaping": ("landscaping", "lawn care", "lawn service", "landscaper", "yard care"),
    "contractor": ("contractor", "general contractor", "remodeling", "home remodeling", "handyman"),
    "spa": ("spa", "day spa", "med spa", "massage"),
    "clinic": ("clinic", "medical clinic", "veterinary clinic"),
}
SPECIALISTS = ("operations", "ui", "growth", "compliance")
MAX_REPAIR_ROUNDS = 2
REVIEW_FIT = 0.75


def host_for(trade: str) -> str | None:
    t = re.sub(r"\s+", " ", trade.lower().replace("_", " ")).strip()
    for host, names in HOST_TRADES.items():
        if t in names:
            return host
    return None


async def s_choose_path(rc: RunContext) -> StepResult:
    intake = Intake.model_validate(rc.state["intake"])
    host = host_for(intake.trade)
    path = "host" if host else "os"
    return StepResult("succeeded", {"path": path, "host": host}, state={"path": path})


def _is_os(rc: RunContext) -> bool:
    return rc.state.get("path") == "os"


async def _knowledge(rc: RunContext) -> str:
    from ..retrieval.progressive import Sufficiency, retrieve
    intake = Intake.model_validate(rc.state["intake"])
    profile = await trade_profiles.latest(intake.trade)
    r = await retrieve(rc.ctx, rc.rec, f"How does a {intake.trade} business operate? {intake.description[:600]}",
                       trade=rc.state["trade"], need=Sufficiency(min_units=3))
    return _knowledge_block(profile, r)


async def s_os_intake(rc: RunContext) -> StepResult:
    if not _is_os(rc):
        return StepResult("skipped", {"reason": "trade has a hand-built dashboard"})
    intake = Intake.model_validate(rc.state["intake"])
    norm = await A.normalize_intake(rc.ctx, rc.rec, intake)
    return StepResult("succeeded", {"requirements": len(norm.requirements), "unknown_facts": norm.unknown_facts[:10]},
                      state={"os_norm": norm.model_dump()})


async def _template(trade_slug: str) -> dict | None:
    rows = await db().select("os_blueprints", "blueprint,version", {"tenant_id": "is.null", "trade": f"eq.{trade_slug}", "status": "eq.validated"},
                             order="version.desc", limit=1)
    return rows[0]["blueprint"] if rows else None


async def s_os_model(rc: RunContext) -> StepResult:
    if not _is_os(rc):
        return StepResult("skipped", {})
    intake = Intake.model_validate(rc.state["intake"])
    norm = A.IntakeOut.model_validate(rc.state["os_norm"])
    knowledge = await _knowledge(rc)
    tpl = await _template(rc.state["trade"])
    if tpl:  # an approved system for this trade exists: adapt it (consistent and far cheaper than designing from nothing)
        knowledge = ("APPROVED SYSTEM FOR THIS TRADE (adapt it to this owner; keep what fits, change what the owner does differently)\n"
                     + A.as_json({k: tpl.get(k) for k in ("trade", "trade_label", "terms", "entities")}) + "\n\n" + knowledge)
    dm = await A.model_domain(rc.ctx, rc.rec, intake, norm, knowledge, [])
    return StepResult("succeeded", {"entities": [e.id for e in dm.entities], "workflows": len(dm.workflows), "from_template": bool(tpl)},
                      state={"os_model": dm.model_dump(), "os_knowledge": knowledge[:20000]})


async def _run_specialists(rc: RunContext, names, errors: dict[str, list[str]], escalate: bool) -> dict:
    intake = Intake.model_validate(rc.state["intake"])
    norm = A.IntakeOut.model_validate(rc.state["os_norm"])
    dm = A.DomainModel.model_validate(rc.state["os_model"])
    knowledge = rc.state.get("os_knowledge", "")
    calls = {
        "operations": lambda: A.operations(rc.ctx, rc.rec, intake, norm, dm, errors.get("operations", []), escalate),
        "ui": lambda: A.ui(rc.ctx, rc.rec, intake, norm, dm, errors.get("ui", []), escalate),
        "growth": lambda: A.growth(rc.ctx, rc.rec, intake, norm, dm, errors.get("growth", []), escalate),
        "compliance": lambda: A.compliance(rc.ctx, rc.rec, intake, norm, dm, knowledge, errors.get("compliance", []), escalate),
    }
    with span("os specialists", "agent", agents=",".join(names)):
        outs = await asyncio.gather(*(calls[n]() for n in names))
    return {n: o.model_dump() for n, o in zip(names, outs)}


async def s_os_specialists(rc: RunContext) -> StepResult:
    if not _is_os(rc):
        return StepResult("skipped", {})
    outs = await _run_specialists(rc, SPECIALISTS, {}, False)
    return StepResult("succeeded", {"agents": list(outs)}, state={"os_specs": outs})


def _merge_state(state: dict):
    intake = Intake.model_validate(state["intake"])
    s = state["os_specs"]
    return merge(intake, A.IntakeOut.model_validate(state["os_norm"]), A.DomainModel.model_validate(state["os_model"]),
                 A.OperationsOut.model_validate(s["operations"]), A.UIOut.model_validate(s["ui"]), A.GrowthOut.model_validate(s["growth"]),
                 A.ComplianceOut.model_validate(s["compliance"]))


async def _repair(rc: RunContext, routed: dict[str, list[str]], escalate: bool) -> dict:
    """Re-run the agents that own the errors. A domain-model change invalidates every specialist."""
    state = dict(rc.state)
    if "modeler" in routed:
        intake = Intake.model_validate(state["intake"])
        dm = await A.model_domain(rc.ctx, rc.rec, intake, A.IntakeOut.model_validate(state["os_norm"]), state.get("os_knowledge", ""),
                                  routed["modeler"], escalate)
        state["os_model"] = dm.model_dump()
        rc.run["state"]["os_model"] = state["os_model"]
        names = SPECIALISTS
    else:
        names = tuple(n for n in SPECIALISTS if n in routed)
    outs = await _run_specialists(rc, names, routed, escalate)
    return {**state["os_specs"], **outs}


async def _save_draft(rc: RunContext, bp: dict, report: ValidationReport, status: str) -> dict:
    tenant = rc.run["tenant_id"]
    filters = {"trade": f"eq.{bp['trade']}", "tenant_id": f"eq.{tenant}" if tenant else "is.null"}
    last = await db().select("os_blueprints", "version", filters, order="version.desc", limit=1)
    row = (await db().insert("os_blueprints", {"tenant_id": tenant, "trade": bp["trade"], "version": (last[0]["version"] + 1) if last else 1,
                                               "status": status, "blueprint": bp, "validation": report.model_dump(),
                                               "workflow_id": rc.run["id"], "trace_id": rc.ctx.trace_id}))[0]
    return row


async def s_os_assemble(rc: RunContext) -> StepResult:
    """Code merge -> code validation -> error router -> bounded repair of only the failing agents."""
    if not _is_os(rc):
        return StepResult("skipped", {})
    history = list(rc.state.get("os_repair_history") or [])
    started = time.monotonic()
    while True:
        rnd = len(history)
        merged = _merge_state(rc.state)
        report, _ = validate_blueprint(merged.blueprint)
        routed = route_errors(report.failures, merged.authors)
        history.append({"round": rnd, "status": report.status, "errors": {k: len(v) for k, v in routed.items()}, "merge_fixes": merged.fixes[:10]})
        if report.status != "FAIL" or rnd >= MAX_REPAIR_ROUNDS:
            break
        rc.run["state"]["os_specs"] = await _repair(rc, routed, escalate=rnd >= 1)
        if time.monotonic() - started > 140:   # checkpoint the repaired outputs and continue in the next invocation (300 s limit)
            return StepResult("waiting", {"rounds": history}, state={"os_specs": rc.state["os_specs"], "os_model": rc.state["os_model"],
                                                                      "os_repair_history": history}, retry_in_s=0)
    pruned: list[str] = []
    if report.status == "FAIL":   # optional parts (automations, home widgets) that still fail are dropped, not allowed to block the business
        bp2, pruned = prune_optional(merged.blueprint, report)
        if pruned:
            report2, _ = validate_blueprint(bp2)
            if report2.status != "FAIL":
                merged.blueprint, report = bp2, report2
                history.append({"round": "prune", "status": report.status, "dropped": pruned})
    status = {"PASS": "validated", "FAIL": "rejected"}.get(report.status, "requires_review")
    row = await _save_draft(rc, merged.blueprint, report, status)
    out = {"blueprint_id": row["id"], "version": row["version"], "validation": report.status, "rounds": history, "dropped": pruned,
           "failures": [c.model_dump() for c in report.failures][:20]}
    state = {"os_specs": rc.state["os_specs"], "os_model": rc.state["os_model"], "os_blueprint_id": row["id"], "os_repair_history": [],
             "os_blueprint": merged.blueprint, "os_authors": merged.authors, "validation": report.status,
             "unknowns": merged.blueprint["unknowns"]}
    if report.status == "FAIL":
        return StepResult("requires_review", out, state=state, message="generated system still fails validation after repair: "
                          + "; ".join(f"{c.path}: {c.message}" for c in report.failures if c.status == "FAIL")[:400])
    return StepResult("succeeded", out, state=state)


async def s_os_review(rc: RunContext) -> StepResult:
    """Independent reviewer (fresh context, different prompt and model tier). One routed repair when it fails,
    in a second invocation so each stays inside the function time limit."""
    if not _is_os(rc):
        return StepResult("skipped", {})
    intake = Intake.model_validate(rc.state["intake"])
    norm = A.IntakeOut.model_validate(rc.state["os_norm"])
    pending = rc.state.get("os_review_pending")
    if not pending:
        rev = await A.review(rc.ctx, rc.rec, intake, norm, rc.state["os_blueprint"])
        if (rev.verdict == "FAIL" or rev.fit_score < REVIEW_FIT) and (rev.issues or rev.uncovered_requirements):
            routed: dict[str, list[str]] = {}
            for i in rev.issues:
                routed.setdefault(i.agent, []).append(f"reviewer: {i.problem}")
            for item in rev.uncovered_requirements:   # "r1" or "r1: why it is uncovered"
                rid, _, why = item.partition(":")
                req = next((r for r in norm.requirements if r.id == rid.strip()), None)
                text = f"requirement {rid.strip()} is not covered: {req.text if req else ''} {why.strip()}".strip()
                routed.setdefault("modeler", []).append(text)
                routed.setdefault("operations", []).append(text)
            return StepResult("waiting", {"fit_score": rev.fit_score, "verdict": rev.verdict, "repairing": sorted(routed)},
                              state={"os_review_pending": {"review": rev.model_dump(), "routed": routed}}, retry_in_s=0)
        return _review_result(rev, [rev.model_dump()], {})

    first = A.ReviewOut.model_validate(pending["review"])
    reviews = [first.model_dump()]
    state: dict = {"os_review_pending": None}
    rc.run["state"]["os_specs"] = await _repair(rc, pending["routed"], escalate=True)
    merged = _merge_state(rc.state)
    report, _ = validate_blueprint(merged.blueprint)
    rev = first
    if report.status != "FAIL":   # keep the repaired design only if it is still legal and reviews better
        rev2 = await A.review(rc.ctx, rc.rec, intake, norm, merged.blueprint)
        reviews.append(rev2.model_dump())
        if rev2.fit_score >= first.fit_score:
            status = {"PASS": "validated"}.get(report.status, "requires_review")
            row = await _save_draft(rc, merged.blueprint, report, status)
            rev = rev2
            state.update({"os_specs": rc.state["os_specs"], "os_model": rc.state["os_model"], "os_blueprint_id": row["id"],
                          "os_blueprint": merged.blueprint, "os_authors": merged.authors, "validation": report.status,
                          "unknowns": merged.blueprint["unknowns"]})
    return _review_result(rev, reviews, state)


def _review_result(rev: "A.ReviewOut", reviews: list[dict], state: dict) -> StepResult:
    out = {"fit_score": rev.fit_score, "verdict": rev.verdict, "uncovered": rev.uncovered_requirements, "rounds": len(reviews), "reviews": reviews}
    state = {**state, "os_review": rev.model_dump(), "verifier_score": rev.fit_score}
    if rev.fit_score < 0.6:
        return StepResult("requires_review", out, state=state, message=f"independent reviewer fit {rev.fit_score:.2f}: a person should look before publishing")
    return StepResult("succeeded", out, state=state)


async def s_os_priors(rc: RunContext) -> StepResult:
    """Trade priors (hypotheses) for predictions and shadow mode; reused across businesses in the trade."""
    if not _is_os(rc):
        return StepResult("skipped", {})
    from ..reliability import priors
    from ..reliability.fixtures import is_fixture
    if await is_fixture(rc.run["tenant_id"]):
        return StepResult("skipped", {"reason": "fixture business: priors are not generated from test data"})
    intake = Intake.model_validate(rc.state["intake"])
    bp = rc.state["os_blueprint"]
    have = await priors.latest(bp["trade"], intake.jurisdiction)
    if have:
        return StepResult("succeeded", {"reused": True, "version": have["version"]})
    row = await priors.generate(rc.ctx, rc.rec, bp["trade"], bp, rc.state.get("os_knowledge", ""), naics_code=intake.naics_code,
                                jurisdiction=intake.jurisdiction)
    return StepResult("succeeded" if row else "skipped", {"version": row["version"] if row else None,
                                                           "reason": None if row else "evidence too thin; predictions start in shadow mode without priors"})


async def os_validate(rc: RunContext) -> StepResult:
    report, _ = validate_blueprint(rc.state["os_blueprint"])
    out = {"compiler": report.status, "failures": [c.model_dump() for c in report.failures][:20], "reviewer": rc.state.get("os_review")}
    if report.status == "FAIL":
        return StepResult("requires_review", out, message="generated system failed deterministic validation")
    if report.status in ("REQUIRES_REVIEW", "UNKNOWN"):
        return StepResult("requires_review", out, message="owner confirmation needed: " +
                          "; ".join(c.message for c in report.failures if c.status != "PASS")[:400])
    return StepResult("succeeded", out)


async def os_simulate(rc: RunContext) -> StepResult:
    bp = OSBlueprint.model_validate(rc.state["os_blueprint"])
    results = generated(bp)
    try:
        sc = await A.scenarios(rc.ctx, rc.rec, Intake.model_validate(rc.state["intake"]), rc.state["os_blueprint"])
        results += [run_scenario(bp, s) for s in sc.scenarios[:8]]
    except A.AgentFailed as e:
        results.append(SimResult("scenario generator", "SKIPPED", False, {"error": str(e)[:300]}))
    rows = [{"run_id": rc.run["id"], "tenant_id": rc.run["tenant_id"], "kind": "simulation", "scenario": r.scenario[:200], "status": r.status,
             "mandatory": r.mandatory, "details": r.details, "latency_ms": r.latency_ms} for r in results]
    if rows:
        await db().insert("wf_verifications", rows, returning=False)
    failed = [r.scenario for r in results if r.mandatory and r.status == "FAIL"]
    realistic_failed = [r.scenario for r in results if not r.mandatory and r.status == "FAIL"]
    out = {"scenarios": len(results), "passed": sum(r.status == "PASS" for r in results), "failed": failed, "realistic_failed": realistic_failed}
    if failed:
        return StepResult("requires_review", out, message=f"mandatory scenarios failed: {failed[:5]}")
    return StepResult("succeeded", out)


def os_pages(bp: dict) -> list[str]:
    return ["/dashboard/os"] + [f"/dashboard/os/p/{p['id']}" for p in bp["pages"]] + [f"/dashboard/os/f/{f}" for f in bp["features"]] \
        + ["/dashboard/os/automations", "/dashboard/os/setup"]


async def os_provision(rc: RunContext) -> StepResult:
    """Code: publish the blueprint, switch the owner's login to it, set feature flags, keep a reusable trade template."""
    tenant = rc.run["tenant_id"]
    if not tenant:
        return StepResult("requires_review", {"reason": "tenant does not exist"}, message="no tenant to provision")
    bp = rc.state["os_blueprint"]
    report, _ = validate_blueprint(bp)
    if report.status != "PASS":
        return StepResult("requires_review", {"validation": report.status}, message="blueprint is not PASS; not publishing")
    now = datetime.now(timezone.utc).isoformat()
    await db().update("os_blueprints", {"status": "superseded"}, {"tenant_id": f"eq.{tenant}", "status": "eq.published"}, returning=False)
    await db().update("os_blueprints", {"status": "published", "published_at": now}, {"id": f"eq.{rc.state['os_blueprint_id']}"}, returning=False)
    feats = set(bp["features"])
    await db().upsert("tenant_settings", {"tenant_id": tenant, "feature_ai_calls": "calls" in feats, "feature_brain": "brain" in feats,
                                          "feature_sms": "sms" in feats, "feature_reviews": "reviews" in feats, "feature_social": "marketing" in feats,
                                          "feature_rebook": "retention" in feats, "updated_at": now}, on_conflict="tenant_id")
    await db().update("tenants", {"business_type": bp["trade"]}, {"id": f"eq.{tenant}"}, returning=False)
    profiles = await db().select("profiles", "id,role", {"tenant_id": f"eq.{tenant}"})
    owners = [p["id"] for p in profiles if not re.search(r"staff|crew", p.get("role") or "")]
    for pid in owners:
        await db().update("profiles", {"role": "os"}, {"id": f"eq.{pid}"}, returning=False)
    from ..reliability.fixtures import is_fixture
    if await is_fixture(tenant):
        return StepResult("succeeded", {"status": "published", "blueprint_id": rc.state["os_blueprint_id"], "owners_switched": len(owners),
                                        "dashboard": "/dashboard/os", "template": "not saved (fixture business)"},
                          state={"published": True, "published_at": now})
    # Reusable trade template (business-specific details removed); the next business in this trade starts from it.
    tpl = {**bp, "brand": {**bp["brand"], "name": bp["trade_label"], "tagline": ""}, "prices": {}, "hours": None, "unknowns": [], "services": []}
    last = await db().select("os_blueprints", "version", {"tenant_id": "is.null", "trade": f"eq.{bp['trade']}", "status": "eq.validated"},
                             order="version.desc", limit=1)
    await db().insert("os_blueprints", {"tenant_id": None, "trade": bp["trade"], "version": (last[0]["version"] + 1) if last else 1,
                                        "status": "validated", "blueprint": tpl, "workflow_id": rc.run["id"]}, returning=False)
    return StepResult("succeeded", {"status": "published", "blueprint_id": rc.state["os_blueprint_id"], "owners_switched": len(owners),
                                    "dashboard": "/dashboard/os"}, state={"published": True, "published_at": now})
