"""Calibration engine. Numeric confidence is shown only when it is empirically
calibrated for that task; until then the product shows evidence bands."""
from __future__ import annotations

from datetime import datetime, timezone

from ..db.client import db
from ..observability.context import RequestContext
from .decisions import Band, Decision

MIN_CALIBRATION_N = 200          # resolved predictions per task before any number is displayed
MAX_ECE_FOR_DISPLAY = 0.05
BUCKETS = [(0.0, 0.5), (0.5, 0.6), (0.6, 0.7), (0.7, 0.8), (0.8, 0.9), (0.9, 1.0001)]


async def record(ctx: RequestContext | None, task_type: str, prediction: dict, *, decision: Decision = "ANSWER",
                 probability: float | None = None, band: Band | None = None, subject: str | None = None, trade: str | None = None,
                 model: str | None = None, prompt_id: str | None = None, prompt_version: int | None = None,
                 policy_version: str | None = None, tenant_id: str | None = None) -> str:
    from .fixtures import is_fixture
    tid = tenant_id or (ctx.tenant_id if ctx else None)
    row = (await db().insert("ai_predictions", {
        "tenant_id": tid, "fixture": await is_fixture(tid), "task_type": task_type, "trade": trade, "subject": subject,
        "decision": decision, "prediction": prediction, "predicted_probability": probability, "evidence_band": band,
        "model": model, "model_version": model, "prompt_id": prompt_id, "prompt_version": prompt_version,
        "policy_version": policy_version, "trace_id": ctx.trace_id if ctx else None}))[0]
    return row["id"]


async def resolve(prediction_id: str, actual: dict, correct: bool, error: dict | None = None) -> None:
    await db().update("ai_predictions", {"actual_outcome": actual, "correct": correct, "error": error,
                                         "resolved_at": datetime.now(timezone.utc).isoformat()}, {"id": f"eq.{prediction_id}"}, returning=False)


def metrics(rows: list[dict]) -> dict:
    """rows: predicted_probability (0-1) and correct (bool). Brier, ECE, reliability curve, accuracy by bucket."""
    pts = [(float(r["predicted_probability"]), 1.0 if r["correct"] else 0.0) for r in rows
           if r.get("predicted_probability") is not None and r.get("correct") is not None]
    n = len(pts)
    if not n:
        return {"n": 0, "brier": None, "ece": None, "curve": [], "displayable": False}
    brier = sum((p - y) ** 2 for p, y in pts) / n
    curve, ece = [], 0.0
    for lo, hi in BUCKETS:
        b = [(p, y) for p, y in pts if lo <= p < hi]
        if not b:
            continue
        conf = sum(p for p, _ in b) / len(b)
        acc = sum(y for _, y in b) / len(b)
        ece += len(b) / n * abs(acc - conf)
        curve.append({"bucket": f"{lo:.1f}-{min(hi, 1):.2f}", "n": len(b), "mean_predicted": round(conf, 4), "accuracy": round(acc, 4),
                      "gap": round(acc - conf, 4)})
    return {"n": n, "brier": round(brier, 4), "ece": round(ece, 4), "curve": curve,
            "displayable": n >= MIN_CALIBRATION_N and ece <= MAX_ECE_FOR_DISPLAY}


def band_by_evidence(evidence: int) -> Band:
    return "HIGH" if evidence >= 4 else "MEDIUM" if evidence >= 2 else "LOW"


async def task_metrics(task_type: str, trade: str | None = None, limit: int = 5000) -> dict:
    f = {"task_type": f"eq.{task_type}", "resolved_at": "not.is.null", "fixture": "is.false"}
    if trade:
        f["trade"] = f"eq.{trade}"
    rows = await db().select("ai_predictions", "predicted_probability,correct,decision,evidence_band", f, order="created_at.desc", limit=limit)
    m = metrics(rows)
    by_band: dict[str, dict] = {}
    for r in rows:
        if r.get("evidence_band") and r.get("correct") is not None:
            d = by_band.setdefault(r["evidence_band"], {"n": 0, "correct": 0})
            d["n"] += 1
            d["correct"] += 1 if r["correct"] else 0
    m["accuracy_by_band"] = {k: {"n": v["n"], "accuracy": round(v["correct"] / v["n"], 4)} for k, v in by_band.items()}
    return m


def display(probability: float | None, band: Band | None, calibrated: bool) -> str:
    """What a person sees. Never a raw model number."""
    if calibrated and probability is not None:
        return f"{round(probability * 100)}% (calibrated)"
    return {"HIGH": "High evidence", "MEDIUM": "Medium evidence", "LOW": "Low evidence"}.get(band or "LOW", "Low evidence")
