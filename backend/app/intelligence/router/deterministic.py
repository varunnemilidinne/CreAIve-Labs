"""SQL / deterministic answers (section 7): if the database can answer, no LLM.

Handlers parse the request with rules, run a read-only capability tool, and
format the answer from a template. They return None when they cannot answer
exactly, and the pipeline falls through to reasoning.
"""
from __future__ import annotations

import re
from datetime import date, datetime, timedelta, timezone
from typing import Awaitable, Callable
from zoneinfo import ZoneInfo

from ..observability.context import RequestContext
from ..observability.traces import TraceRecorder
from ..tools import executor

WEEKDAYS = ["monday", "tuesday", "wednesday", "thursday", "friday", "saturday", "sunday"]


def parse_day(text: str, tz: str = "America/New_York", today: date | None = None) -> date | None:
    t = text.lower()
    now = today or datetime.now(ZoneInfo(tz)).date()
    if "tomorrow" in t:
        return now + timedelta(days=1)
    if "today" in t or "tonight" in t:
        return now
    if "yesterday" in t:
        return now - timedelta(days=1)
    m = re.search(r"\b(\d{4})-(\d{2})-(\d{2})\b", t)
    if m:
        return date(int(m.group(1)), int(m.group(2)), int(m.group(3)))
    for i, name in enumerate(WEEKDAYS):
        if re.search(rf"\b{name}\b", t):
            delta = (i - now.weekday()) % 7
            return now + timedelta(days=delta or 7) if "next" in t else now + timedelta(days=delta)
    return None


Answer = dict
Handler = Callable[[RequestContext, TraceRecorder, str], Awaitable[Answer | None]]


async def bookings_on_day(ctx: RequestContext, rec: TraceRecorder, text: str) -> Answer | None:
    if not re.search(r"\b(appointments?|bookings?|reservations?)\b", text, re.I):
        return None
    day = parse_day(text)
    if not day:
        return None
    out = await executor.execute(ctx, rec, "booking.list", {"date": day.isoformat()}, role="system")
    if out.get("status") == "unsupported" or "count" not in out:
        return None
    n = out["count"]
    noun = "booking" if n == 1 else "bookings"
    return {"answer": f"You have {n} {noun} on {day.strftime('%A, %B %-d')}.", "data": out, "source": "booking.list"}


async def calls_recent(ctx: RequestContext, rec: TraceRecorder, text: str) -> Answer | None:
    if not re.search(r"\bcalls?\b", text, re.I):
        return None
    hours = 24 * 7 if re.search(r"\bweek\b", text, re.I) else 24
    out = await executor.execute(ctx, rec, "calls.recent", {"hours": hours, "limit": 100}, role="system")
    period = "the last 7 days" if hours > 24 else "the last 24 hours"
    return {"answer": f"Your AI phone agent answered {out['count']} call{'s' if out['count'] != 1 else ''} in {period}.",
            "data": {"count": out["count"]}, "source": "calls.recent"}


async def open_orders(ctx: RequestContext, rec: TraceRecorder, text: str) -> Answer | None:
    if not re.search(r"\borders?\b", text, re.I):
        return None
    status = next((s for s in ("new", "confirmed", "ready", "completed", "cancelled") if re.search(rf"\b{s}\b", text, re.I)), None)
    out = await executor.execute(ctx, rec, "orders.list", {"status": status, "limit": 100} if status else {"limit": 100}, role="system")
    label = f"{status} " if status else ""
    return {"answer": f"You have {out['count']} {label}order{'s' if out['count'] != 1 else ''} (most recent 100 checked).",
            "data": {"count": out["count"]}, "source": "orders.list"}


HANDLERS: list[Handler] = [bookings_on_day, calls_recent, open_orders]


async def answer(ctx: RequestContext, rec: TraceRecorder, text: str) -> Answer | None:
    if not ctx.tenant_id:
        return None
    for h in HANDLERS:
        try:
            res = await h(ctx, rec, text)
        except Exception:
            res = None
        if res:
            return res
    return None
