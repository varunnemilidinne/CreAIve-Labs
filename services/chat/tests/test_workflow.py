import uuid

import pytest
from temporalio import activity
from temporalio.worker import Worker

from creaive_chat.workflows import BookDemoWorkflow, DemoRequest

calls: list[str] = []
attempts = {"email": 0}


@activity.defn(name="validate_request")
async def validate_request(req: DemoRequest) -> None:
    calls.append("validate")


@activity.defn(name="create_demo_lead")
async def create_demo_lead(req: DemoRequest) -> str:
    calls.append("lead")
    return "lead-1"


@activity.defn(name="email_visitor")
async def email_visitor(req: DemoRequest) -> bool:
    attempts["email"] += 1
    if attempts["email"] < 3:
        raise RuntimeError("email provider timeout")   # retried by Temporal
    calls.append("email")
    return True


@activity.defn(name="notify_team")
async def notify_team(req: DemoRequest) -> bool:
    calls.append("notify")
    return True


async def test_book_demo_workflow_retries_and_orders_steps():
    from temporalio.testing import WorkflowEnvironment
    try:
        env = await WorkflowEnvironment.start_time_skipping()
    except Exception as e:   # the test server binary is downloaded on first use
        pytest.skip(f"temporal test server unavailable: {e}")
    async with env:
        async with Worker(env.client, task_queue="t", workflows=[BookDemoWorkflow],
                          activities=[validate_request, create_demo_lead, email_visitor, notify_team]):
            res = await env.client.execute_workflow(BookDemoWorkflow.run, DemoRequest(session_id="s1", email="jo@cafe.com", name="Jo"),
                                                    id=f"demo-{uuid.uuid4()}", task_queue="t")
    assert calls == ["validate", "lead", "email", "notify"] and attempts["email"] == 3
    assert res.lead_id == "lead-1" and "jo%40cafe.com" in res.booking_url
