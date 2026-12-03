"""Versioned trade priors (hierarchical: national -> state -> city; parent trade for new
industries). Priors are starting hypotheses for predictions and shadow mode, never tenant facts."""
from __future__ import annotations

from typing import Literal

from pydantic import BaseModel, Field

from ..agents.loop import run_agent
from ..db.client import db
from ..router.model_router import TaskClass


class Prior(BaseModel):
    value: float | None = None
    basis: str = ""
    evidence_ids: list[str] = Field(default_factory=list)


class TradePriors(BaseModel):
    decision: Literal["ANSWER", "RESEARCH_MORE"] = "ANSWER"
    weekly_work_per_staff: Prior = Prior()
    seasonality: list[float] | None = None
    cancellation_rate: Prior = Prior()
    booking_lead_days: Prior = Prior()
    service_mix: dict[str, float] = Field(default_factory=dict)


async def latest(trade: str, jurisdiction: dict | None = None) -> dict | None:
    """Most specific priors available: city, then state, then national, then parent trade."""
    j = jurisdiction or {}
    rows = await db().select("ai_trade_priors", "trade,parent_trade,jurisdiction,version,priors,status", {"trade": f"eq.{trade}", "status": "neq.retired"},
                             order="version.desc", limit=50)
    def spec(r):
        rj = r.get("jurisdiction") or {}
        if rj and any(rj.get(k) and rj.get(k) != j.get(k) for k in ("state", "city")):
            return -1
        return sum(1 for k in ("state", "city") if rj.get(k))
    ranked = sorted((r for r in rows if spec(r) >= 0), key=lambda r: (spec(r), r["version"]), reverse=True)
    if ranked:
        return ranked[0]
    parent = next((r["parent_trade"] for r in rows if r.get("parent_trade")), None)
    return await latest(parent, jurisdiction) if parent else None


async def generate(ctx, rec, trade: str, blueprint: dict, knowledge: str, *, naics_code: str | None, jurisdiction: dict,
                   parent_trade: str | None = None) -> dict | None:
    services = blueprint.get("services") or []
    content = (f"TRADE: {blueprint.get('trade_label', trade)} ({trade}); NAICS {naics_code or 'unknown'}; region {jurisdiction or 'US'}\n"
               f"SERVICES: {services}\nWORK RECORD TYPES: {[e['plural'] for e in blueprint.get('entities', []) if e.get('role') == 'work']}\n\n"
               f"EVIDENCE\n{knowledge[:12000]}\n\nReturn the result with emit_result.")
    res = await run_agent(ctx, rec, role="planner", prompt_id="os_priors", task=TaskClass.EXTRACTION, user_content=content,
                          response_model=TradePriors, max_steps=2, max_tokens=1500, temperature=0)
    if not res.structured or res.structured.decision != "ANSWER":
        return None
    last = await db().select("ai_trade_priors", "version", {"trade": f"eq.{trade}"}, order="version.desc", limit=1)
    p: TradePriors = res.structured
    evidence = sorted({i for x in (p.weekly_work_per_staff, p.cancellation_rate, p.booking_lead_days) for i in x.evidence_ids})
    row = (await db().insert("ai_trade_priors", {"trade": trade, "naics_code": naics_code, "parent_trade": parent_trade, "jurisdiction": jurisdiction,
                                                 "version": (last[0]["version"] + 1) if last else 1, "priors": p.model_dump(),
                                                 "evidence_ids": evidence, "status": "hypothesis"}))[0]
    return row
