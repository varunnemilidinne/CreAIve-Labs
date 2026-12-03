"""Temporal workflow + activity. The workflow owns timing and retries; each
activity advances the same durable run (wf_runs/wf_steps) one leg, so traces,
checkpoints and the Control Center look identical with or without Temporal."""
from __future__ import annotations

from datetime import datetime, timedelta, timezone

from temporalio import activity, workflow
from temporalio.common import RetryPolicy

TERMINAL = {"succeeded", "failed", "requires_review", "cancelled"}


@activity.defn(name="advance_run")
async def advance_run(run_id: str) -> dict:
    from ..engine import run_now
    row = await run_now(run_id, budget_s=500)
    nxt = row.get("next_run_at")
    wait = 60
    if nxt:
        wait = max(5, int((datetime.fromisoformat(str(nxt).replace("Z", "+00:00")) - datetime.now(timezone.utc)).total_seconds()))
    return {"status": row.get("status"), "next_in": wait}


@workflow.defn(name="BusinessOnboarding")
class BusinessOnboardingTemporal:
    @workflow.run
    async def run(self, run_id: str) -> str:
        while True:
            res = await workflow.execute_activity("advance_run", run_id, start_to_close_timeout=timedelta(minutes=10),
                                                  retry_policy=RetryPolicy(maximum_attempts=5, initial_interval=timedelta(seconds=10)))
            if res["status"] in TERMINAL:
                return res["status"]
            await workflow.sleep(timedelta(seconds=min(res.get("next_in", 60), 7 * 24 * 3600)))
