"""Postgres, the durable record: sessions, turns, tool outcomes, leads, and an ai_traces row per turn
so website chat shows up in the AI Control Center next to every other AI feature.
Reuses the runtime's database client (Supabase PostgREST with the service role)."""
from __future__ import annotations

import re
from datetime import datetime, timezone
from typing import Any

from backend.app.intelligence.db.client import db


def _now() -> str:
    return datetime.now(timezone.utc).isoformat()


async def upsert_session(session_id: str, **fields: Any) -> None:
    row = {"session_id": session_id, "last_seen_at": _now(), **{k: v for k, v in fields.items() if v is not None}}
    await db().client.post("/site_chat_sessions", json=row,
                           headers={"Prefer": "resolution=merge-duplicates,return=minimal"})


async def add_message(row: dict) -> str | None:
    rows = await db().insert("site_chat_messages", row)
    return rows[0]["id"] if rows else None


async def add_tool_call(row: dict) -> None:
    await db().insert("site_chat_tool_calls", row, returning=False)


async def create_lead(*, name: str, email: str, company: str, message: str, source: str) -> str | None:
    rows = await db().insert("leads", {"name": name, "email": email, "company": company, "service": "",
                                       "message": message[:1000], "source": source, "status": "new"})
    return rows[0]["id"] if rows else None


async def set_feedback(message_id: str, value: int) -> None:
    await db().update("site_chat_messages", {"feedback": 1 if value > 0 else -1},
                      {"id": f"eq.{message_id}", "role": "eq.assistant"}, returning=False)


_UUID = re.compile(r"[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}", re.I)


def uuid_ids(ids: list[str]) -> list[str]:
    """ai_traces.retrieved_source_ids is uuid[]: keep the document ids ("doc:<uuid>" -> "<uuid>") and drop
    fact ids, which are kept in final_result.sources. A non-uuid here made every answered turn's insert fail."""
    return [m.group(0) for i in ids if (m := _UUID.search(i))]


async def record_trace(t: dict) -> None:
    """Mirror the turn into ai_traces (feature site_chat) for the Control Center's traces, cost and model views."""
    r = await db().client.post("/ai_traces", json=t, headers={"Prefer": "resolution=merge-duplicates,return=minimal"})
    r.raise_for_status()   # a rejected row must surface on the turn's span, not vanish


async def set_intent(message_id: str, intent: str | None) -> None:
    await db().update("site_chat_messages", {"intent": intent}, {"id": f"eq.{message_id}"}, returning=False)
