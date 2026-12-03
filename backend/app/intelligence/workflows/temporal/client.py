"""Temporal client (active when TEMPORAL_ADDRESS is set)."""
from __future__ import annotations

from ...config import settings

TASK_QUEUE = "creaive-intelligence"


async def connect():
    from temporalio.client import Client
    s = settings()
    kwargs = {"namespace": s.temporal_namespace}
    if s.temporal_api_key:
        kwargs.update({"api_key": s.temporal_api_key, "tls": True})
    return await Client.connect(s.temporal_address, **kwargs)


async def start_if_configured(run_id: str) -> str | None:
    """Hand a run to Temporal. Returns the Temporal workflow id, or None when Temporal is not configured."""
    if not settings().temporal_address:
        return None
    client = await connect()
    handle = await client.start_workflow("BusinessOnboarding", run_id, id=f"wf-{run_id}", task_queue=TASK_QUEUE)
    return handle.id
