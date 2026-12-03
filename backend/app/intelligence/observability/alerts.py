"""Owner alerts: one email per alert per day (e.g. AI spend crossing a threshold), through Resend.
Deduplicated in ops_events (kind 'alert', name = alert key, path = day), so a busy day sends each alert once."""
from __future__ import annotations

import html
import logging
from datetime import datetime, timezone

import httpx

from ..config import env
from ..db.client import db

log = logging.getLogger("creaive.alerts")
_sent: set[str] = set()


async def once_per_day(key: str, subject: str, body: str) -> bool:
    day = datetime.now(timezone.utc).date().isoformat()
    if f"{key}:{day}" in _sent:
        return False
    try:
        if await db().count("ops_events", {"kind": "eq.alert", "name": f"eq.{key}", "path": f"eq.{day}"}):
            _sent.add(f"{key}:{day}")
            return False
        await db().insert("ops_events", {"kind": "alert", "name": key, "path": day, "ok": False, "meta": {"subject": subject}}, returning=False)
    except Exception as e:   # never let alerting break an AI request
        log.warning("alert dedupe failed: %s", e)
    _sent.add(f"{key}:{day}")
    key_ = env("RESEND_API_KEY")
    to = env("ADMIN_EMAIL") or "hello@creaivelabs.com"
    if not key_:
        log.warning("alert not emailed (RESEND_API_KEY unset): %s", subject)
        return False
    try:
        async with httpx.AsyncClient(timeout=15) as c:
            r = await c.post("https://api.resend.com/emails", headers={"Authorization": f"Bearer {key_}"}, json={
                "from": f"CreAIve Labs alerts <{env('RESEND_FROM_EMAIL') or 'hello@creaivelabs.com'}>", "to": [to], "subject": subject,
                "html": f'<div style="font-family:-apple-system,Segoe UI,sans-serif;font-size:15px;line-height:1.6;color:#0d1117">'
                        f'<p style="white-space:pre-line">{html.escape(body)}</p></div>'})
        return r.status_code < 300
    except httpx.HTTPError as e:
        log.warning("alert email failed: %s", e)
        return False
