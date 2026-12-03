"""Durable workflow engine on Postgres (the Temporal stand-in; see
workflows/temporal for the Temporal SDK definitions of the same workflows).

* A run is a row in wf_runs; each step's result is a row in wf_steps.
* Steps are idempotent functions. Resuming a run skips steps that already
  succeeded, so a crash after research resumes at planning, not at intake.
* Runs are leased (SKIP LOCKED) so concurrent dispatchers never double-run.
* A step returns succeeded | waiting (resume later) | failed (retry with
  backoff up to max attempts) | requires_review (stop for a human).
* Every step runs in its own AI trace, linked by workflow_id.
"""
from __future__ import annotations

import time
import traceback
import uuid
from dataclasses import dataclass, field
from datetime import datetime, timedelta, timezone
from typing import Any, Awaitable, Callable, Literal

import httpx

from ..config import env, settings
from ..db.client import db
from ..observability.context import RequestContext
from ..observability.traces import TraceRecorder

StepStatus = Literal["succeeded", "waiting", "failed", "requires_review", "skipped"]


@dataclass
class StepResult:
    status: StepStatus
    output: dict = field(default_factory=dict)
    state: dict = field(default_factory=dict)        # merged into the run's durable state
    retry_in_s: int = 60                              # for waiting / failed
    message: str = ""


@dataclass
class RunContext:
    run: dict
    ctx: RequestContext
    rec: TraceRecorder

    @property
    def state(self) -> dict:
        return self.run["state"]

    @property
    def input(self) -> dict:
        return self.run["input"]


StepFn = Callable[[RunContext], Awaitable[StepResult]]


@dataclass(frozen=True)
class Step:
    name: str
    fn: StepFn
    mandatory: bool = True
    max_attempts: int = 3


@dataclass(frozen=True)
class WorkflowDef:
    type: str
    steps: tuple[Step, ...]


_defs: dict[str, WorkflowDef] = {}


def define(wf: WorkflowDef) -> WorkflowDef:
    _defs[wf.type] = wf
    return wf


def definitions() -> dict[str, WorkflowDef]:
    from . import onboarding  # noqa: F401  (registers on import)
    return _defs


def _now() -> str:
    return datetime.now(timezone.utc).isoformat()


async def start(workflow_type: str, input: dict, *, tenant_id: str | None, idempotency_key: str | None = None) -> dict:
    definitions()
    if workflow_type not in _defs:
        raise ValueError(f"unknown workflow {workflow_type}")
    if idempotency_key:
        existing = await db().one("wf_runs", "*", {"idempotency_key": f"eq.{idempotency_key}"})
        if existing:
            return existing
    row = (await db().insert("wf_runs", {"workflow_type": workflow_type, "tenant_id": tenant_id, "status": "pending", "input": input,
                                         "state": {}, "idempotency_key": idempotency_key, "next_run_at": _now()}))[0]
    from .temporal.client import start_if_configured
    remote = await start_if_configured(row["id"])
    if remote:
        row = (await db().update("wf_runs", {"state": {"temporal_workflow_id": remote}}, {"id": f"eq.{row['id']}"}))[0]
    return row


async def _finish_step(run_id: str, step: str, status: str, attempt: int, output: dict | None, error: str | None, started: float) -> None:
    await db().upsert("wf_steps", {"run_id": run_id, "step": step, "status": status, "attempt": attempt, "output": output,
                                   "error": error, "finished_at": _now(), "duration_ms": int((time.perf_counter() - started) * 1000)},
                      on_conflict="run_id,step")


async def advance(run: dict, *, owner: str, budget_s: float = 240.0) -> dict:
    """Run steps of one leased run until it finishes, waits, fails, or the time budget ends."""
    from ..runtime import runtime
    wf = definitions()[run["workflow_type"]]
    deadline = time.monotonic() + budget_s
    done = {r["step"]: r for r in await db().select("wf_steps", "step,status,attempt", {"run_id": f"eq.{run['id']}"})}
    for step in wf.steps:
        prev = done.get(step.name)
        if prev and prev["status"] in ("succeeded", "skipped"):
            continue
        if time.monotonic() > deadline:
            return await _release(run, "running", next_in=0)
        attempt = (prev or {}).get("attempt", 0) + (0 if (prev or {}).get("status") == "waiting" else 1)
        attempt = max(attempt, 1)
        ctx = RequestContext(auth_kind="internal", feature=f"workflow.{run['workflow_type']}.{step.name}", tenant_id=run.get("tenant_id"),
                             workflow_id=run["id"], agent_run_id=f"{run['workflow_type']}:{step.name}", permissions=frozenset({"*"}))
        await db().upsert("wf_steps", {"run_id": run["id"], "step": step.name, "status": "running", "attempt": attempt,
                                       "started_at": _now(), "input": {"state_keys": sorted(run["state"].keys())}}, on_conflict="run_id,step")
        await db().update("wf_runs", {"current_step": step.name, "updated_at": _now()}, {"id": f"eq.{run['id']}"}, returning=False)
        started = time.perf_counter()
        try:
            async with runtime.traced(ctx, f"workflow {run['workflow_type']} / {step.name}", "WORKFLOW_STEP") as rec:
                if not run.get("trace_id"):
                    run["trace_id"] = rec.trace_id
                    await db().update("wf_runs", {"trace_id": rec.trace_id}, {"id": f"eq.{run['id']}"}, returning=False)
                res = await step.fn(RunContext(run=run, ctx=ctx, rec=rec))
                rec.final_result = {"step": step.name, "status": res.status, "message": res.message[:300]}
                rec.status_override = {"succeeded": "success", "skipped": "success", "waiting": "success",
                                       "failed": "error", "requires_review": "requires_review"}[res.status]
        except Exception as e:  # unexpected error = failed attempt
            res = StepResult("failed", output={"error": f"{type(e).__name__}: {e}", "trace": traceback.format_exc()[-1500:]},
                             retry_in_s=min(600, 30 * 2 ** attempt), message=str(e)[:300])
        run["state"] = {**run["state"], **res.state}
        await db().update("wf_runs", {"state": run["state"], "updated_at": _now()}, {"id": f"eq.{run['id']}"}, returning=False)
        if res.status in ("succeeded", "skipped"):
            await _finish_step(run["id"], step.name, res.status, attempt, res.output, None, started)
            continue
        if res.status == "waiting":
            await _finish_step(run["id"], step.name, "waiting", attempt, res.output, None, started)
            if res.retry_in_s == 0 and deadline - time.monotonic() > CONTINUE_MIN_S:
                # a checkpoint that asks to continue now: re-enter (the step re-runs from its saved state)
                return await advance(run, owner=owner, budget_s=deadline - time.monotonic())
            return await _release(run, "waiting", next_in=res.retry_in_s)
        if res.status == "requires_review":
            await _finish_step(run["id"], step.name, "failed" if step.mandatory else "skipped", attempt, res.output, res.message, started)
            return await _release(run, "requires_review", next_in=None, error=res.message)
        await _finish_step(run["id"], step.name, "failed", attempt, res.output, res.message, started)
        if attempt >= step.max_attempts:
            if step.mandatory:
                return await _release(run, "failed", next_in=None, error=f"{step.name}: {res.message}")
            await _finish_step(run["id"], step.name, "skipped", attempt, res.output, res.message, started)
            continue
        return await _release(run, "running", next_in=res.retry_in_s)
    return await _release(run, "succeeded", next_in=None)


async def _release(run: dict, status: str, *, next_in: int | None, error: str | None = None) -> dict:
    patch: dict[str, Any] = {"status": status, "lease_owner": None, "lease_until": None, "updated_at": _now(), "error": error}
    if next_in is not None:
        patch["next_run_at"] = (datetime.now(timezone.utc) + timedelta(seconds=next_in)).isoformat()
    if status in ("succeeded", "failed", "requires_review", "cancelled"):
        patch["finished_at"] = _now()
    rows = await db().update("wf_runs", patch, {"id": f"eq.{run['id']}"})
    return rows[0] if rows else {**run, **patch}


async def lease(owner: str, types: list[str] | None = None, seconds: int = 290) -> dict | None:
    rows = await db().rpc("wf_lease_next", {"p_owner": owner, "p_lease_seconds": seconds, "p_types": types})
    return rows[0] if rows else None


async def run_now(run_id: str, budget_s: float = 240.0) -> dict:
    """Lease a specific run (if due and free) and advance it in this request."""
    owner = f"req-{uuid.uuid4().hex[:8]}"
    until = (datetime.now(timezone.utc) + timedelta(seconds=int(budget_s) + 30)).isoformat()
    rows = await db().update("wf_runs", {"lease_owner": owner, "lease_until": until, "status": "running"},
                             {"id": f"eq.{run_id}", "status": "in.(pending,running,waiting)", "or": f"(lease_until.is.null,lease_until.lt.{_now()})"})
    if not rows:
        return await db().one("wf_runs", "*", {"id": f"eq.{run_id}"}) or {}
    res = await advance(rows[0], owner=owner, budget_s=budget_s)
    if res.get("status") in ("running", "waiting", "pending") and await more_due():
        await kick("run_now")
    return res


# Evidence each step produces; re-running the step clears it so old results can never count again.
STEP_EVIDENCE = {"simulate": ("simulation", ()), "browser_verify": ("browser", ("browser_requested_at",))}


async def reset_steps(run: dict, steps: list[str]) -> None:
    """Forget the listed steps (and the evidence they produced) so they run again from scratch."""
    await db().delete("wf_steps", {"run_id": f"eq.{run['id']}", "step": f"in.({','.join(steps)})"})
    state = dict(run.get("state") or {})
    for s in steps:
        kind, keys = STEP_EVIDENCE.get(s, (None, ()))
        if kind:
            await db().delete("wf_verifications", {"run_id": f"eq.{run['id']}", "kind": f"eq.{kind}"})
        for k in keys:
            state.pop(k, None)
    run["state"] = state
    await db().update("wf_runs", {"state": state}, {"id": f"eq.{run['id']}"}, returning=False)


CONTINUE_MIN_S = 120      # time left needed to continue a checkpointed step in the same invocation
KICK_WITHIN_S = 90        # work due this soon is chained immediately instead of waiting for the scheduler


async def kick(reason: str) -> None:
    """Start the next dispatcher invocation now (self-chaining), so workflows never wait on
    GitHub's throttled schedule. The request is fired and not awaited to completion."""
    s = settings()
    secret = env("NOTIFY_DISPATCH_SECRET") or s.cron_secret
    if not secret:
        return
    try:
        async with httpx.AsyncClient(timeout=httpx.Timeout(3.0)) as c:
            await c.post(f"{s.app_url}/api/intelligence/v1/workflows/dispatch", headers={"Authorization": f"Bearer {secret}", "x-kick": reason})
    except httpx.HTTPError:
        pass   # expected: we do not wait for the chained invocation


async def more_due() -> bool:
    soon = (datetime.now(timezone.utc) + timedelta(seconds=KICK_WITHIN_S)).isoformat()
    rows = await db().select("wf_runs", "id", {"status": "in.(pending,running,waiting)", "next_run_at": f"lte.{soon}"}, limit=1)
    return bool(rows)


async def dispatch(budget_s: float = 250.0, types: list[str] | None = None) -> dict:
    owner = f"dispatch-{uuid.uuid4().hex[:8]}"
    deadline = time.monotonic() + budget_s
    ran = []
    while time.monotonic() < deadline - 20:
        run = await lease(owner, types)
        if not run:
            break
        res = await advance(run, owner=owner, budget_s=max(20.0, deadline - time.monotonic() - 10))
        ran.append({"id": run["id"], "type": run["workflow_type"], "status": res.get("status")})
    chained = bool(ran) and await more_due()
    if chained:
        await kick("dispatch")
    return {"ran": ran, "chained": chained}
