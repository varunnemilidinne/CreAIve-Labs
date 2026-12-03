"""Tenant learning loop. Trade priors give the starting hypothesis; each resolved
prediction updates a versioned, append-only tenant state (systematic bias and error).
History is never overwritten."""
from __future__ import annotations

from datetime import date, timedelta

from ..db.client import db
from . import calibration

ALPHA = 0.3            # weight of the newest observation in the bias estimate


async def latest(tenant_id: str, key: str) -> dict | None:
    rows = await db().select("ai_tenant_learning", "version,state,created_at", {"tenant_id": f"eq.{tenant_id}", "key": f"eq.{key}"},
                             order="version.desc", limit=1)
    return rows[0] if rows else None


def update_state(prev: dict | None, predicted: float, actual: float) -> dict:
    """Relative bias (actual/predicted - 1) as an exponentially weighted mean; MAE alongside."""
    s = dict(prev or {"bias": 0.0, "n": 0, "mae": 0.0})
    rel = (actual - predicted) / predicted if predicted else 0.0
    n = s["n"] + 1
    s["bias"] = round(rel if s["n"] == 0 else (1 - ALPHA) * s["bias"] + ALPHA * rel, 4)
    s["mae"] = round(((s["mae"] * s["n"]) + abs(actual - predicted)) / n, 3)
    s["n"] = n
    s["last"] = {"predicted": predicted, "actual": actual}
    return s


async def observe(tenant_id: str, key: str, predicted: float, actual: float) -> dict:
    prev = await latest(tenant_id, key)
    state = update_state(prev["state"] if prev else None, predicted, actual)
    await db().insert("ai_tenant_learning", {"tenant_id": tenant_id, "key": key, "version": (prev["version"] + 1) if prev else 1, "state": state},
                      returning=False)
    return state


def week_start(d: date) -> date:
    return d - timedelta(days=d.weekday())


def forecast(history: list[int], prior: float | None, state: dict | None) -> tuple[float, str, int]:
    """-> (prediction, why, evidence units). Tenant history outweighs the trade prior as it accumulates."""
    recent = history[-4:]
    if recent:
        base = sum(recent) / len(recent)
        why = f"average of the last {len(recent)} weeks"
        if prior is not None and len(recent) < 4:
            w = len(recent) / 4
            base = w * base + (1 - w) * prior
            why += f", blended with the trade prior ({prior:g}/week)"
    elif prior is not None:
        base, why = prior, "trade prior only (no history yet)"
    else:
        return 0.0, "no history and no trade prior", 0
    if state and state.get("n", 0) >= 3 and abs(state.get("bias", 0)) >= 0.05:
        base *= 1 + state["bias"]
        why += f", corrected for this business's measured bias ({state['bias']:+.0%})"
    return round(base, 1), why, len(recent) + (1 if prior is not None else 0)


async def weekly_volume(tenant_id: str, trade: str, entity: str, date_field: str, today: date, prior: float | None,
                        record: bool = True) -> dict:
    """Resolve last week's prediction against actual records, update tenant state, predict next week."""
    key = f"weekly_volume:{entity}"
    this_week = week_start(today)
    weeks = [this_week - timedelta(weeks=i) for i in range(8, 0, -1)]
    rows = await db().select("os_records", f"data->>{date_field}", {"tenant_id": f"eq.{tenant_id}", "entity": f"eq.{entity}",
                                                                     "deleted_at": "is.null",
                                                                     f"data->>{date_field}": f"gte.{weeks[0].isoformat()}"}, limit=10000)
    counts = {w: 0 for w in weeks}
    for r in rows:
        v = str(list(r.values())[0] or "")[:10]
        try:
            d = week_start(date.fromisoformat(v))
        except ValueError:
            continue
        if d in counts:
            counts[d] += 1
    last_week = weeks[-1]
    open_preds = [] if not record else await db().select("ai_predictions", "id,prediction", {"tenant_id": f"eq.{tenant_id}", "task_type": "eq.weekly_volume",
                                                                         "subject": f"eq.{key}:{last_week.isoformat()}", "resolved_at": "is.null"})
    resolved = None
    for p in open_preds:
        predicted = float(p["prediction"]["value"])
        actual = counts[last_week]
        err = actual - predicted
        within = abs(err) <= max(2, 0.2 * max(predicted, 1))
        await calibration.resolve(p["id"], {"value": actual}, within, {"abs": err, "rel": round(err / predicted, 3) if predicted else None})
        resolved = {"predicted": predicted, "actual": actual, "error": err, "state": await observe(tenant_id, key, predicted, actual)}
    state = (await latest(tenant_id, key) or {}).get("state")
    history = [counts[w] for w in weeks]
    first = next((i for i, c in enumerate(history) if c), None)
    history = history[first:] if first is not None else []
    value, why, evidence = forecast(history, prior, state)
    subject = f"{key}:{this_week.isoformat()}"
    exists = await db().select("ai_predictions", "id", {"tenant_id": f"eq.{tenant_id}", "task_type": "eq.weekly_volume", "subject": f"eq.{subject}"}, limit=1)
    if record and not exists and evidence:
        await calibration.record(None, "weekly_volume", {"value": value, "why": why}, band=calibration.band_by_evidence(evidence),
                                 subject=subject, trade=trade, tenant_id=tenant_id, policy_version="learning.v1")
    return {"key": key, "week": this_week.isoformat(), "prediction": value, "why": why, "evidence_units": evidence,
            "band": calibration.band_by_evidence(evidence), "last_week": resolved, "history": history, "state": state}
