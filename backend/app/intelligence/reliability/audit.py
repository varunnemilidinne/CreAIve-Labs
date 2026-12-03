"""Auditable decisions: SIGNAL -> EVIDENCE -> DECISION SUMMARY -> TOOL/ACTION -> VALIDATION -> OUTCOME.
Facts, claims, sources and a concise rationale; never private chain-of-thought."""
from __future__ import annotations

from ..db.client import db


async def log(*, tenant_id: str | None, actor: str, action: str, signal: dict, evidence: list, summary: str, tool: str | None,
              validation: dict, outcome: dict, mode: str | None = None, decision: str | None = None, record_id: str | None = None,
              prediction_id: str | None = None, trace_id: str | None = None) -> str:
    row = (await db().insert("ai_decisions", {"tenant_id": tenant_id, "actor": actor, "action": action, "mode": mode, "decision": decision,
                                              "signal": signal, "evidence": evidence[:30], "summary": summary[:1000], "tool": tool,
                                              "validation": validation, "outcome": outcome, "record_id": record_id,
                                              "prediction_id": prediction_id, "trace_id": trace_id}))[0]
    return row["id"]
