"""Earned autonomy. New tenants start in shadow mode: the AI records what it WOULD
do, nothing high-impact happens automatically, and predictions are compared with
what actually happened. Autonomy is proposed from measured performance and granted
by the owner, never assumed."""
from __future__ import annotations

from datetime import datetime, timedelta, timezone

from ..db.client import db
from .decisions import POLICIES, selective_metrics

MODES = ("shadow", "assisted", "autonomous")
MIN_RESOLVED = 20          # resolved predictions before a promotion can be proposed
WINDOW_DAYS = 30


async def mode(tenant_id: str, action: str) -> str:
    row = await db().one("ai_autonomy", "mode", {"tenant_id": f"eq.{tenant_id}", "action": f"eq.{action}"})
    return row["mode"] if row else "shadow"


async def evaluate(tenant_id: str, action: str, task_type: str) -> dict:
    """Measured performance for this tenant and action, and what mode it has earned."""
    since = (datetime.now(timezone.utc) - timedelta(days=WINDOW_DAYS)).isoformat()
    rows = await db().select("ai_predictions", "decision,correct,evidence_band",
                             {"tenant_id": f"eq.{tenant_id}", "task_type": f"eq.{task_type}", "created_at": f"gte.{since}"}, limit=2000)
    m = selective_metrics([{**r, "confident": r.get("evidence_band") == "HIGH"} for r in rows])
    p = POLICIES[task_type]
    current = await mode(tenant_id, action)
    earned = current
    if (m["n"] or 0) >= MIN_RESOLVED and (m["selective_accuracy"] or 0) >= p.min_selective_accuracy \
            and (m["false_confidence_rate"] or 0) <= p.max_false_confidence:
        earned = "assisted" if current == "shadow" else "autonomous" if current == "assisted" else current
    elif current != "shadow" and (m["n"] or 0) >= MIN_RESOLVED and (m["selective_accuracy"] or 1) < p.min_selective_accuracy - 0.05:
        earned = "shadow" if current == "assisted" else "assisted"      # performance dropped: step back automatically
    return {"action": action, "current": current, "earned": earned, "metrics": m, "window_days": WINDOW_DAYS,
            "thresholds": {"min_resolved": MIN_RESOLVED, "selective_accuracy": p.min_selective_accuracy, "false_confidence": p.max_false_confidence}}


async def set_mode(tenant_id: str, action: str, new_mode: str, by: str, evidence: dict) -> None:
    assert new_mode in MODES
    await db().upsert("ai_autonomy", {"tenant_id": tenant_id, "action": action, "mode": new_mode, "updated_by": by, "evidence": evidence,
                                      "updated_at": datetime.now(timezone.utc).isoformat()}, on_conflict="tenant_id,action")
