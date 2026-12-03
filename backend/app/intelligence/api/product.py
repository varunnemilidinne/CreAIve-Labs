"""Product-facing routes: execute, business configure, workflows, feedback,
outcomes, approvals."""
from __future__ import annotations

import hmac
import json
from datetime import datetime, timezone
from typing import Literal

from fastapi import APIRouter, HTTPException, Request
from pydantic import BaseModel, Field

from ..agents.planner import Intake
from ..config import env, settings
from ..db.client import db
from ..gateway import rate_limit
from ..gateway.auth import authenticate, require_admin, require_tenant_access
from ..pipeline import ExecuteRequest, execute
from ..tools import executor
from ..workflows import engine
from ..workflows.onboarding import start_onboarding

router = APIRouter()


@router.post("/v1/execute")
async def execute_route(request: Request):
    body = await request.json()
    feature = str(body.pop("feature", "assistant"))[:80]
    ctx = await authenticate(request, feature)
    await rate_limit.check("execute", ctx.tenant_id or ctx.user_id or "platform")
    req = ExecuteRequest.model_validate(body)
    return (await execute(ctx, req)).model_dump()


class ConfigureRequest(Intake):
    tenant_id: str | None = None
    wait_seconds: int = Field(default=200, ge=0, le=250)


@router.post("/ai/business/configure")
async def configure_business(request: Request, body: ConfigureRequest):
    """Start (or resume) BusinessOnboardingWorkflow for a tenant and advance it
    for up to wait_seconds in this request; the dispatcher continues the rest."""
    ctx = await authenticate(request, "business.configure")
    tenant = body.tenant_id or ctx.tenant_id
    require_tenant_access(ctx, tenant)
    await rate_limit.check("configure", tenant or "platform")
    intake = Intake.model_validate(body.model_dump(exclude={"tenant_id", "wait_seconds"}))
    key = f"onboard:{tenant}:{abs(hash(intake.model_dump_json())) % 10**12}"
    run = await start_onboarding(tenant, intake, idempotency_key=key)
    if body.wait_seconds and run["status"] in ("pending", "running", "waiting") and not run["state"].get("temporal_workflow_id"):
        run = await engine.run_now(run["id"], budget_s=body.wait_seconds)
    return await workflow_status(run["id"])


async def workflow_status(run_id: str) -> dict:
    run = await db().one("wf_runs", "*", {"id": f"eq.{run_id}"})
    if not run:
        raise HTTPException(404, "workflow not found")
    steps = await db().select("wf_steps", "step,status,attempt,output,error,started_at,finished_at,duration_ms",
                              {"run_id": f"eq.{run_id}"}, order="started_at.asc")
    checks = await db().select("wf_verifications", "kind,scenario,persona,status,mandatory,details,artifact_url,latency_ms",
                               {"run_id": f"eq.{run_id}"})
    state = run.get("state") or {}
    return {"workflow_id": run["id"], "type": run["workflow_type"], "status": run["status"], "current_step": run.get("current_step"),
            "error": run.get("error"), "trace_id": run.get("trace_id"), "tenant_id": run.get("tenant_id"), "steps": steps,
            "verifications": checks, "config_id": state.get("config_id"), "validation": state.get("validation"),
            "unknowns": state.get("unknowns"), "published": bool(state.get("published")),
            "created_at": run["created_at"], "updated_at": run.get("updated_at")}


@router.get("/v1/workflows/{run_id}")
async def get_workflow(request: Request, run_id: str):
    ctx = await authenticate(request, "workflow.status")
    status = await workflow_status(run_id)
    require_tenant_access(ctx, status["tenant_id"]) if status["tenant_id"] else require_admin(ctx)
    return status


@router.post("/v1/workflows/{run_id}/advance")
async def advance_workflow(request: Request, run_id: str):
    ctx = await authenticate(request, "workflow.advance")
    status = await workflow_status(run_id)
    require_tenant_access(ctx, status["tenant_id"]) if status["tenant_id"] else require_admin(ctx)
    await engine.run_now(run_id, budget_s=200)
    return await workflow_status(run_id)


def _dispatch_ok(request: Request) -> bool:
    token = request.headers.get("authorization", "").removeprefix("Bearer ").strip()
    for secret in (env("NOTIFY_DISPATCH_SECRET"), settings().cron_secret):
        if secret and token and hmac.compare_digest(token, secret):
            return True
    return False


@router.post("/v1/workflows/dispatch")
async def dispatch_workflows(request: Request):
    if not _dispatch_ok(request):
        raise HTTPException(401, "Unauthorized")
    return await engine.dispatch(budget_s=250)


class BrowserResult(BaseModel):
    scenario: str
    persona: str
    status: Literal["PASS", "FAIL", "UNKNOWN", "SKIPPED"]
    mandatory: bool = True
    details: dict = Field(default_factory=dict)
    artifact_url: str | None = None
    latency_ms: int | None = None


@router.post("/v1/workflows/{run_id}/browser-results")
async def browser_results(request: Request, run_id: str, results: list[BrowserResult]):
    if not _dispatch_ok(request):
        raise HTTPException(401, "Unauthorized")
    run = await db().one("wf_runs", "id,tenant_id", {"id": f"eq.{run_id}"})
    if not run:
        raise HTTPException(404, "workflow not found")
    await db().insert("wf_verifications", [{"run_id": run_id, "tenant_id": run["tenant_id"], "kind": "browser", **r.model_dump()}
                                           for r in results], returning=False)
    await db().update("wf_runs", {"next_run_at": datetime.now(timezone.utc).isoformat()}, {"id": f"eq.{run_id}"}, returning=False)
    await engine.kick("browser-results")   # evaluate the results now, not at the next scheduled dispatch
    return {"stored": len(results)}


class FeedbackIn(BaseModel):
    trace_id: str | None = None
    workflow_id: str | None = None
    kind: Literal["accepted", "modified", "rejected", "corrected", "workflow_succeeded", "workflow_failed",
                  "customer_converted", "customer_dropped", "module_disabled"]
    target: str | None = Field(default=None, max_length=120)
    reason: str | None = Field(default=None, max_length=1000)
    before: dict | None = None
    after: dict | None = None


@router.post("/v1/feedback")
async def feedback(request: Request, body: FeedbackIn):
    ctx = await authenticate(request, "feedback")
    if body.trace_id:
        t = await db().one("ai_traces", "tenant_id", {"trace_id": f"eq.{body.trace_id}"})
        if t and t.get("tenant_id"):
            require_tenant_access(ctx, t["tenant_id"])
        await db().update("ai_traces", {"user_feedback": body.kind}, {"trace_id": f"eq.{body.trace_id}"}, returning=False)
    row = (await db().insert("ai_feedback", {**body.model_dump(), "tenant_id": ctx.tenant_id, "user_id": ctx.user_id}))[0]
    return {"id": row["id"]}


class OutcomeIn(BaseModel):
    outcome: str = Field(max_length=80)
    success: bool
    trace_id: str | None = None
    workflow_id: str | None = None
    value: float | None = None
    attributes: dict = Field(default_factory=dict)


@router.post("/v1/outcomes")
async def outcome(request: Request, body: OutcomeIn):
    ctx = await authenticate(request, "outcome")
    row = (await db().insert("ai_outcomes", {**body.model_dump(), "tenant_id": ctx.tenant_id}))[0]
    if body.trace_id:
        await db().update("ai_traces", {"business_outcome": f"{body.outcome}:{'ok' if body.success else 'failed'}"},
                          {"trace_id": f"eq.{body.trace_id}"}, returning=False)
    return {"id": row["id"]}


@router.get("/v1/approvals")
async def list_approvals(request: Request, status: str = "pending"):
    ctx = await authenticate(request, "approvals")
    f = {"status": f"eq.{status}"}
    if not ctx.is_admin:
        f["tenant_id"] = f"eq.{ctx.tenant_id}"
    return await db().select("ai_approvals", "*", f, order="created_at.desc", limit=100)


class Decision(BaseModel):
    decision: Literal["approve", "reject"]
    execute: bool = True


@router.post("/v1/approvals/{approval_id}")
async def decide(request: Request, approval_id: str, body: Decision):
    """A person decides, outside any model. Approving can execute the exact approved call."""
    ctx = await authenticate(request, "approvals.decide")
    row = await db().one("ai_approvals", "*", {"id": f"eq.{approval_id}"})
    if not row or row["status"] != "pending":
        raise HTTPException(404, "no pending approval")
    require_tenant_access(ctx, row["tenant_id"]) if row["tenant_id"] else require_admin(ctx)
    if row["risk_level"] == "critical":
        require_admin(ctx)
    status = "approved" if body.decision == "approve" else "rejected"
    await db().update("ai_approvals", {"status": status, "decided_by": ctx.email or ctx.user_id or ctx.auth_kind,
                                       "decided_at": datetime.now(timezone.utc).isoformat()}, {"id": f"eq.{approval_id}"}, returning=False)
    result = None
    if status == "approved" and body.execute:
        args = {k: v for k, v in row["arguments"].items() if k != "_hash"}
        run_ctx = ctx.child(tenant_id=row["tenant_id"], auth_kind="internal", permissions=frozenset({"*"}))
        result = await executor.execute(run_ctx, None, row["tool_id"], args, role="system", approval_id=approval_id)
    return {"status": status, "result": result}


@router.get("/v1/configs/explain")
async def explain_config(request: Request, tenant_id: str | None = None):
    """Owner-facing explainability (section 62): why each module is on, which
    evidence supports it, what is unknown or conflicting, when it was verified.
    Structured reasons only; never model chain-of-thought."""
    from ..knowledge import claims as claim_store
    ctx = await authenticate(request, "config.explain")
    tenant = tenant_id or ctx.tenant_id
    require_tenant_access(ctx, tenant)
    rows = await db().select("kb_business_configs", "id,version,status,config,explanation,validation,created_at,published_at",
                             {"tenant_id": f"eq.{tenant}"}, order="version.desc", limit=1)
    if not rows:
        raise HTTPException(404, "no configuration yet")
    row = rows[0]
    cfg = row["config"]
    ids = sorted({e for m in cfg.get("modules", []) for e in m.get("evidence_ids", [])})
    evidence = {c["id"]: c for c in await claim_store.with_evidence(ids)}
    modules = [{"module": m["id"], "enabled": m.get("enabled", True), "why": m.get("reason"), "confidence": m.get("confidence"),
                "evidence": [{"statement": evidence[e]["statement"], "status": evidence[e]["status"], "verified": evidence[e].get("last_verified"),
                              "sources": [{"type": (x.get("source") or {}).get("source_type"), "url": (x.get("source") or {}).get("url"),
                                           "quote": x["evidence_text"][:200]} for x in evidence[e].get("evidence", [])]}
                             for e in m.get("evidence_ids", []) if e in evidence]} for m in cfg.get("modules", [])]
    return {"version": row["version"], "status": row["status"], "published_at": row.get("published_at"), "modules": modules,
            "unknowns": cfg.get("unknowns", []), "checks": [c for c in (row.get("validation") or {}).get("checks", []) if c.get("status") != "PASS"]}


class AnswersIn(BaseModel):
    answers: dict[str, str] = Field(min_length=1, max_length=30)


@router.post("/v1/workflows/{run_id}/answers")
async def owner_answers(request: Request, run_id: str, body: AnswersIn):
    """The owner answers the open questions. Answers become OWNER_CONFIRMED
    claims and the workflow re-plans from the blueprint step."""
    from ..knowledge import claims as claim_store
    from ..knowledge.sources import SourceIn, save_source
    ctx = await authenticate(request, "workflow.answers")
    run = await db().one("wf_runs", "*", {"id": f"eq.{run_id}"})
    if not run:
        raise HTTPException(404, "workflow not found")
    require_tenant_access(ctx, run["tenant_id"]) if run["tenant_id"] else require_admin(ctx)
    intake = run["input"]["intake"]
    intake["answers"] = {**(intake.get("answers") or {}), **{k[:80]: v[:1000] for k, v in body.answers.items()}}
    from ..reliability.fixtures import is_fixture
    fixture = await is_fixture(run["tenant_id"])
    src = None if fixture else await save_source(SourceIn(source_type="OWNER", content=json.dumps(body.answers), title="Owner answers", tenant_id=run["tenant_id"]))
    for k, v in ({} if fixture else body.answers).items():   # fixture answers stay in the workflow; never claims
        await claim_store.save_claim(claim_store.ClaimIn(
            subject_type="business", subject_id=run["tenant_id"] or intake["business_name"], predicate="owner_answer_" + "".join(
                ch if ch.isalnum() else "_" for ch in k.lower())[:50], object_type="text", object_value=v[:1000],
            statement=f"{k}: {v}"[:1000], scope="BUSINESS", tenant_id=run["tenant_id"], freshness_policy="volatile",
            evidence=[claim_store.EvidenceIn(source_id=src["id"], source_type="OWNER", evidence_text=v[:500])]))
    names = [s.name for s in engine.definitions()[run["workflow_type"]].steps]
    # A generated system only re-runs the specialists (answers mostly settle compliance questions); a host config re-plans.
    later = names[names.index("os_specialists" if (run.get("state") or {}).get("path") == "os" else "retrieve_knowledge"):]
    await engine.reset_steps(run, later)
    await db().update("wf_runs", {"input": {**run["input"], "intake": intake}, "state": {**(run["state"] or {}), "intake": intake},
                                  "status": "pending", "error": None, "finished_at": None, "lease_owner": None, "lease_until": None,
                                  "next_run_at": datetime.now(timezone.utc).isoformat()}, {"id": f"eq.{run_id}"}, returning=False)
    await engine.run_now(run_id, budget_s=230)
    return await workflow_status(run_id)


class OSIntakeIn(BaseModel):
    blueprint: dict
    transcript: str = Field(min_length=1, max_length=60000)
    today: str
    subject: str | None = None
    caller_phone: str | None = None
    summary: str = ""


@router.post("/v1/os/intake")
async def os_intake(request: Request, body: OSIntakeIn):
    """Phone intake for generated systems: verified extraction + selective decision (+ prediction for calibration)."""
    from ..os.blueprint import OSBlueprint
    from ..os.intake import extract, plan_writes
    from ..runtime import runtime
    ctx = await authenticate(request, "os.phone_intake")
    async with runtime.traced(ctx, "os.phone_intake", "EXTRACTION") as rec:
        bp = OSBlueprint.model_validate(body.blueprint)
        out = await extract(ctx, rec, bp, body.transcript, body.today, subject=body.subject)
        out.plan = plan_writes(bp, out, body.caller_phone, body.today, body.summary) if out.decision == "ANSWER" or out.customer else {}
        rec.final_result = {"decision": out.decision, "fields": len(out.evidence), "rejected": len(out.rejected)}
    return out.model_dump()


@router.get("/v1/os/forecast")
async def os_forecast(request: Request, blueprint_id: str | None = None):
    """Weekly volume per work record type: last week's prediction vs actual (error, why), next week's prediction.
    Resolving predictions updates the tenant's versioned learning state."""
    from datetime import date
    from zoneinfo import ZoneInfo
    from ..reliability import calibration, learning, priors
    ctx = await authenticate(request, "os.forecast")
    if not ctx.tenant_id:
        raise HTTPException(400, "tenant required")
    # preview (verification before publishing): read-only, nothing is predicted or learned
    preview = bool(blueprint_id)
    f = {"tenant_id": f"eq.{ctx.tenant_id}", **({"id": f"eq.{blueprint_id}", "status": "in.(validated,published)"} if preview else {"status": "eq.published"})}
    row = await db().one("os_blueprints", "blueprint", f)
    if not row:
        raise HTTPException(404, "no published system")
    bp = row["blueprint"]
    today = datetime.now(ZoneInfo(bp.get("timezone") or "America/New_York")).date()
    p = await priors.latest(bp["trade"])
    staff = await db().count("profiles", {"tenant_id": f"eq.{ctx.tenant_id}"}) or 1
    prior = None
    if p and (p["priors"].get("weekly_work_per_staff") or {}).get("value"):
        prior = round(float(p["priors"]["weekly_work_per_staff"]["value"]) * staff, 1)
    cards = []
    for e in bp["entities"]:
        if e.get("role") == "work" and e.get("date_field"):
            f = await learning.weekly_volume(ctx.tenant_id, bp["trade"], e["id"], e["date_field"], today, prior, record=not preview)
            cal = await calibration.task_metrics("weekly_volume")
            f["display"] = calibration.display(None, f["band"], cal["displayable"])
            f["entity"], f["label"] = e["id"], e["plural"]
            f["prior"] = prior
            f["recommended"] = ("Plan for more capacity than usual" if f["last_week"] and f["last_week"]["error"] > 0 and (f["state"] or {}).get("bias", 0) > 0.1
                                else "Keep the usual schedule")
            cards.append(f)
    return {"forecasts": cards}


@router.get("/v1/os/autonomy")
async def os_autonomy(request: Request):
    from ..reliability import autonomy
    ctx = await authenticate(request, "os.autonomy")
    row = await db().one("os_blueprints", "blueprint", {"tenant_id": f"eq.{ctx.tenant_id}", "status": "eq.published"})
    actions = [("phone_intake", "phone_intake")] + [(f"automation:{a['id']}", "automation") for a in ((row or {}).get("blueprint") or {}).get("automations", [])]
    return {"actions": [await autonomy.evaluate(ctx.tenant_id, a, t) for a, t in actions]}


class AutonomyIn(BaseModel):
    action: str = Field(max_length=120)
    mode: Literal["shadow", "assisted", "autonomous"]


@router.post("/v1/os/autonomy")
async def os_autonomy_set(request: Request, body: AutonomyIn):
    """The owner grants (or withdraws) autonomy; granting above what was earned is refused."""
    from ..reliability import autonomy
    ctx = await authenticate(request, "os.autonomy")
    task = "phone_intake" if body.action == "phone_intake" else "automation"
    ev = await autonomy.evaluate(ctx.tenant_id, body.action, task)
    order = autonomy.MODES
    if order.index(body.mode) > max(order.index(ev["earned"]), order.index(ev["current"])):
        raise HTTPException(409, f"{body.action} has earned '{ev['earned']}' so far; it needs more verified results first")
    await autonomy.set_mode(ctx.tenant_id, body.action, body.mode, f"owner:{ctx.user_id}", ev["metrics"])
    return await autonomy.evaluate(ctx.tenant_id, body.action, task)
