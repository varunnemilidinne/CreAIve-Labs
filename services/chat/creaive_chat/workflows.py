"""Temporal: long-running, must-not-lose chatbot work. A normal answer never touches Temporal;
a demo request does, because it has side effects that must each happen exactly once, survive restarts
and retry safely: validate -> create lead -> email the visitor their booking link -> notify the team."""
from __future__ import annotations

import re
from dataclasses import dataclass
from datetime import timedelta
from urllib.parse import urlencode

from temporalio import activity, workflow
from temporalio.common import RetryPolicy

with workflow.unsafe.imports_passed_through():
    import httpx

    from .facts import CAL
    from .settings import settings

WORKFLOW_NAME = "BookDemoWorkflow"
RETRY = RetryPolicy(initial_interval=timedelta(seconds=2), backoff_coefficient=2.0, maximum_interval=timedelta(minutes=2),
                    maximum_attempts=6, non_retryable_error_types=["InvalidRequest"])


@dataclass
class DemoRequest:
    session_id: str
    email: str
    name: str = ""
    phone: str = ""
    business: str = ""
    need: str = ""
    page: str = ""


@dataclass
class DemoResult:
    lead_id: str | None
    booking_url: str
    visitor_emailed: bool
    team_notified: bool


def booking_url(name: str, email: str, business: str = "") -> str:
    q = {k: v for k, v in {"name": name, "email": email, "notes": business}.items() if v}
    return f"{CAL}?{urlencode(q)}" if q else CAL


class InvalidRequest(Exception):
    pass


@activity.defn
async def validate_request(req: DemoRequest) -> None:
    if not re.fullmatch(r"[\w.+-]+@[\w-]+\.[\w.-]+", req.email or ""):
        raise InvalidRequest("a valid email is required")


@activity.defn
async def create_demo_lead(req: DemoRequest) -> str | None:
    from backend.app.intelligence.db.client import db
    prior = await db().select("leads", "id", {"source": "eq.site-chat-demo", "email": f"eq.{req.email}",
                                              "message": f"like.*{req.session_id}*"}, limit=1)
    if prior:   # activity retries and workflow replays never create a second lead
        return prior[0]["id"]
    msg = "; ".join(x for x in [f"phone {req.phone}" if req.phone else "", req.need, f"page {req.page}" if req.page else "",
                                f"chat session {req.session_id}"] if x)
    rows = await db().insert("leads", {"name": req.name, "email": req.email, "company": req.business, "service": "demo",
                                       "message": msg[:1000], "source": "site-chat-demo", "status": "new"})
    return rows[0]["id"] if rows else None


async def _send(to: str, subject: str, html: str, key: str) -> bool:
    s = settings()
    if not s.resend_api_key:
        return False
    async with httpx.AsyncClient(timeout=15) as c:
        r = await c.post("https://api.resend.com/emails", headers={"Authorization": f"Bearer {s.resend_api_key}",
                                                                   "Idempotency-Key": key},
                         json={"from": s.from_email, "to": [to], "subject": subject, "html": html})
        if r.status_code >= 500:
            raise RuntimeError(f"resend {r.status_code}")   # retried by Temporal
        return r.status_code < 300


@activity.defn
async def email_visitor(req: DemoRequest) -> bool:
    url = booking_url(req.name, req.email, req.business)
    html = (f"<p>Hi {req.name or 'there'},</p><p>Thanks for your interest in CreAIve Labs. Pick a time for your free "
            f"30-minute call here: <a href=\"{url}\">{url}</a></p><p>CreAIve Labs</p>")
    return await _send(req.email, "Book your CreAIve Labs call", html, f"demo-visitor-{req.session_id}")


@activity.defn
async def notify_team(req: DemoRequest) -> bool:
    html = (f"<p>Demo requested from the website chat.</p><p>Name: {req.name}<br>Email: {req.email}<br>Phone: {req.phone}"
            f"<br>Business: {req.business}<br>Need: {req.need}<br>Session: {req.session_id}</p>")
    return await _send(settings().team_email, f"Website chat demo request: {req.business or req.email}", html,
                       f"demo-team-{req.session_id}")


@workflow.defn(name=WORKFLOW_NAME)
class BookDemoWorkflow:
    @workflow.run
    async def run(self, req: DemoRequest) -> DemoResult:
        opts = {"start_to_close_timeout": timedelta(seconds=30), "retry_policy": RETRY}
        await workflow.execute_activity(validate_request, req, **opts)
        lead_id = await workflow.execute_activity(create_demo_lead, req, **opts)
        emailed = await workflow.execute_activity(email_visitor, req, **opts)
        notified = await workflow.execute_activity(notify_team, req, **opts)
        return DemoResult(lead_id=lead_id, booking_url=booking_url(req.name, req.email, req.business),
                          visitor_emailed=emailed, team_notified=notified)


ACTIVITIES = [validate_request, create_demo_lead, email_visitor, notify_team]
_client = None


async def client():
    global _client
    if _client is None:
        from temporalio.client import Client
        s = settings()
        _client = await Client.connect(s.temporal_address, namespace=s.temporal_namespace,
                                       api_key=s.temporal_api_key or None, tls=bool(s.temporal_api_key))
    return _client


async def start_demo(req: DemoRequest) -> str:
    """Start (or find) the demo workflow for this session. The workflow id makes it idempotent."""
    from temporalio.common import WorkflowIDReusePolicy
    from temporalio.exceptions import WorkflowAlreadyStartedError
    wid = f"demo-{req.session_id}"
    c = await client()
    try:
        await c.start_workflow(BookDemoWorkflow.run, req, id=wid, task_queue=settings().task_queue,
                               id_reuse_policy=WorkflowIDReusePolicy.REJECT_DUPLICATE)
    except WorkflowAlreadyStartedError:
        pass
    return wid
