"""creaive-worker: production monitoring loop for the website assistant.

Every 5 minutes: read the last 15 minutes of turns from Postgres, compute health (error and fallback rate,
p95 latency and time to first token, guardrail hits, spend vs the daily cap, negative feedback) and write one
`span` event per check into ops_events, the table the /dashboard/ops health page and its alerts already read.
A failing check is written with ok=false, which the ops page shows as an incident."""
from __future__ import annotations

import asyncio
from datetime import datetime, timedelta, timezone

from . import telemetry
from .settings import settings

WINDOW_MIN = 15
CHECKS = {  # metric: (limit, higher_is_bad)
    "error_rate": (0.05, True), "fallback_rate": (0.10, True), "p95_latency_ms": (12000, True), "p95_ttft_ms": (6000, True),
    "guardrail_rate": (0.10, True), "negative_feedback_rate": (0.25, True), "spend_vs_cap": (0.8, True),
}


def pct(xs: list[float], p: float) -> float:
    return sorted(xs)[min(len(xs) - 1, int(round(p * (len(xs) - 1))))] if xs else 0.0


def health(rows: list[dict], spent_today: float, cap: float) -> dict[str, float]:
    a = [r for r in rows if r.get("role") == "assistant"]
    n = len(a) or 1
    fb = [r for r in a if r.get("feedback") is not None]
    serious = {"price", "app_store", "human_claim", "uncited_source", "ungrounded", "link"}
    return {
        "turns": float(len(a)),
        "error_rate": sum(1 for r in a if "model_error" in (r.get("flags") or [])) / n,
        "fallback_rate": sum(1 for r in a if r.get("outcome") == "fallback") / n,
        "p95_latency_ms": pct([float(r.get("latency_ms") or 0) for r in a], 0.95),
        "p95_ttft_ms": pct([float(r.get("ttft_ms") or 0) for r in a if r.get("ttft_ms") is not None], 0.95),
        "guardrail_rate": sum(1 for r in a if serious & set(r.get("flags") or [])) / n,
        "negative_feedback_rate": (sum(1 for r in fb if r["feedback"] < 0) / len(fb)) if fb else 0.0,
        "spend_vs_cap": spent_today / cap if cap else 0.0,
    }


def evaluate(h: dict[str, float]) -> list[dict]:
    out = []
    for k, (limit, bad_high) in CHECKS.items():
        v = h[k]
        ok = (v <= limit) if bad_high else (v >= limit)
        if h["turns"] < 5 and k not in ("spend_vs_cap",):
            ok = True       # too little traffic to judge a rate
        out.append({"name": f"site_chat.{k}", "value": round(v, 4), "limit": limit, "ok": ok})
    return out


async def tick() -> list[dict]:
    from backend.app.intelligence.db.client import db
    now = datetime.now(timezone.utc)
    rows = await db().select("site_chat_messages", "role,outcome,flags,latency_ms,ttft_ms,feedback",
                             {"created_at": f"gte.{(now - timedelta(minutes=WINDOW_MIN)).isoformat()}"}, limit=5000)
    day = await db().select("site_chat_messages", "cost_usd", {"role": "eq.assistant",
                            "created_at": f"gte.{now.replace(hour=0, minute=0, second=0, microsecond=0).isoformat()}"}, limit=20000)
    h = health(rows, sum(float(r.get("cost_usd") or 0) for r in day), settings().daily_cost_cap_usd)
    checks = evaluate(h)
    await db().insert("ops_events", [{"kind": "span", "name": c["name"], "path": "/chat", "value": c["value"], "ok": c["ok"],
                                      "meta": {"limit": c["limit"], "window_min": WINDOW_MIN, "turns": h["turns"]}} for c in checks],
                      returning=False)
    return checks


async def main() -> None:
    telemetry.setup("creaive-worker")
    while True:
        try:
            with telemetry.tracer.start_as_current_span("chat.monitor.tick"):
                await tick()
        except Exception:
            pass    # the next tick retries; a dead monitor shows up as missing ops events
        await asyncio.sleep(300)


if __name__ == "__main__":
    asyncio.run(main())
