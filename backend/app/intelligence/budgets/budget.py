"""Token and cost budgets, enforced before any model call.

Limits: per-tenant row in ai_budgets, else platform defaults from settings;
plus a platform-wide daily cost ceiling. Usage comes from ai_usage_daily,
cached for a few seconds per tenant to keep the check cheap.
"""
from __future__ import annotations

import time
from dataclasses import dataclass
from datetime import datetime, timezone

from ..config import PLATFORM_TENANT, env, settings
from ..db.client import DBError, db

TASK_TOKEN_BUDGETS = {  # engineering targets for context size (section 36)
    "ROUTING": 700, "SIMPLE_ACTION": 1_500, "TENANT_QA": 2_500, "CUSTOMER_KNOWLEDGE": 2_500,
    "RAG_QA": 5_000, "ANALYSIS": 6_000, "PLANNING": 10_000, "COMPLEX_PLANNING": 10_000,
    "RESEARCH": 30_000, "GENERATION": 8_000, "EXTRACTION": 6_000, "PASSTHROUGH": 200_000,
}


class BudgetExceeded(Exception):
    def __init__(self, scope: str, limit: float, used: float, unit: str):
        super().__init__(f"{scope} AI budget reached: {used:.4f}/{limit:.4f} {unit} today")
        self.scope, self.limit, self.used, self.unit = scope, limit, used, unit


@dataclass
class Usage:
    tokens: int
    cost: float


_usage_cache: dict[str, tuple[float, Usage]] = {}
_limit_cache: dict[str, tuple[float, dict | None]] = {}
TTL_S = 5.0


async def _usage(tenant: str) -> Usage:
    hit = _usage_cache.get(tenant)
    if hit and time.monotonic() - hit[0] < TTL_S:
        return hit[1]
    day = datetime.now(timezone.utc).date().isoformat()
    try:
        row = await db().one("ai_usage_daily", "input_tokens,output_tokens,cost_usd", {"tenant_id": f"eq.{tenant}", "day": f"eq.{day}"})
    except DBError:
        row = None
    u = Usage(int((row or {}).get("input_tokens", 0)) + int((row or {}).get("output_tokens", 0)), float((row or {}).get("cost_usd", 0)))
    _usage_cache[tenant] = (time.monotonic(), u)
    return u


async def _limits(tenant: str) -> dict | None:
    hit = _limit_cache.get(tenant)
    if hit and time.monotonic() - hit[0] < 60:
        return hit[1]
    try:
        row = await db().one("ai_budgets", "*", {"tenant_id": f"eq.{tenant}"})
    except DBError:
        row = None
    _limit_cache[tenant] = (time.monotonic(), row)
    return row


_platform_cache: tuple[float, float] | None = None


async def _platform_cost() -> float:
    global _platform_cache
    if _platform_cache and time.monotonic() - _platform_cache[0] < TTL_S:
        return _platform_cache[1]
    try:
        rows = await db().rpc("ai_usage_today_total")
        cost = float(rows[0]["cost_usd"]) if rows else 0.0
    except DBError:
        cost = 0.0
    _platform_cache = (time.monotonic(), cost)
    return cost


async def _spend_alerts(cost: float, limit: float) -> None:
    """Warn the owner before the money runs out: at a fixed daily amount (AI_SPEND_ALERT_USD, default $5),
    at 80% of the platform cap, and when the cap is reached. Each alert is emailed at most once a day."""
    from ..observability import alerts
    warn = float(env("AI_SPEND_ALERT_USD", "5") or 5)
    marks = [("ai_spend_warn", warn, f"AI spend today passed ${warn:.2f}"), ("ai_spend_80", 0.8 * limit, "AI spend today passed 80% of the daily cap"),
             ("ai_spend_cap", limit, "AI daily cap reached: AI requests are paused until tomorrow")]
    for key, threshold, subject in marks:
        if cost >= threshold:
            await alerts.once_per_day(key, subject, f"{subject}.\n\nSpent today: ${cost:.2f}\nDaily cap: ${limit:.2f} (AI_PLATFORM_DAILY_COST_USD)\n\n"
                                      "Check the AI Control Center (app.creaivelabs.com/ai, Cost) and your Anthropic credit balance.")


async def check(tenant_id: str | None, est_tokens: int, est_cost: float) -> None:
    s = settings()
    platform_cost = await _platform_cost()
    try:
        await _spend_alerts(platform_cost, s.platform_daily_cost_limit_usd)
    except Exception:   # alerting never blocks a request
        pass
    if platform_cost + est_cost > s.platform_daily_cost_limit_usd:
        raise BudgetExceeded("platform", s.platform_daily_cost_limit_usd, platform_cost, "USD")
    if tenant_id:
        lim = await _limits(tenant_id) or {}
        used = await _usage(tenant_id)
        tok_limit = lim.get("daily_token_limit") or s.default_daily_token_limit
        cost_limit = float(lim.get("daily_cost_limit_usd") or s.default_daily_cost_limit_usd)
        if used.tokens + est_tokens > tok_limit:
            raise BudgetExceeded("tenant", tok_limit, used.tokens, "tokens")
        if used.cost + est_cost > cost_limit:
            raise BudgetExceeded("tenant", cost_limit, used.cost, "USD")


def note_spend(tenant_id: str | None, tokens: int, cost: float) -> None:
    global _platform_cache
    if _platform_cache:
        _platform_cache = (_platform_cache[0], _platform_cache[1] + cost)
    key = tenant_id or PLATFORM_TENANT
    hit = _usage_cache.get(key)
    if hit:
        _usage_cache[key] = (hit[0], Usage(hit[1].tokens + tokens, hit[1].cost + cost))
