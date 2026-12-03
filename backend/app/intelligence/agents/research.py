"""Research orchestrator (sections 15, 24).

request -> query planner -> parallel workers (business, trade, regulatory,
workflow/competitor) -> source filter + claim extraction (inside workers,
through web.fetch and knowledge.save_claim with exact-quote verification) ->
claim resolution (claim store) -> contradiction pass (one targeted secondary
search) -> VERIFIED / CONFLICTED / UNKNOWN. Workers exchange ids, not essays.
"""
from __future__ import annotations

import asyncio
from typing import Literal
from urllib.parse import urlparse

from pydantic import BaseModel, Field

from ..db.client import db, in_list
from ..knowledge import trade_profiles
from ..observability.context import RequestContext
from ..observability.traces import TraceRecorder
from ..observability.tracing import set_output, span
from ..router.model_router import TaskClass
from ..tools import registry
from .loop import run_agent, web_search_tool

Worker = Literal["business", "trade", "regulatory", "workflow"]


class ResearchRequest(BaseModel):
    trade: str
    business_name: str | None = None
    business_url: str | None = None
    location: str | None = None
    questions: list[str] = Field(default_factory=list)
    workers: list[Worker] | None = None


class WorkerReport(BaseModel):
    claim_ids: list[str] = Field(default_factory=list, description="ids returned by knowledge.save_claim")
    unknowns: list[str] = Field(default_factory=list, description="questions no authoritative source answered")


class ResearchResult(BaseModel):
    trade: str
    verified: list[dict] = Field(default_factory=list)
    inferred: list[dict] = Field(default_factory=list)
    conflicted: list[dict] = Field(default_factory=list)
    unknown: list[str] = Field(default_factory=list)
    claim_ids: list[str] = Field(default_factory=list)
    source_ids: list[str] = Field(default_factory=list)
    workers: dict[str, dict] = Field(default_factory=dict)


def plan_queries(r: ResearchRequest) -> dict[str, tuple[str, list[str] | None]]:
    """Deterministic query planner: worker -> (question, allowed domains)."""
    where = r.location or "the United States"
    plan: dict[str, tuple[str, list[str] | None]] = {}
    chosen = r.workers or (["business"] if (r.business_name or r.business_url) else []) + ["trade", "regulatory", "workflow"]
    if "business" in chosen and (r.business_name or r.business_url):
        domain = [urlparse(r.business_url).hostname.removeprefix("www.")] if r.business_url and urlparse(r.business_url).hostname else None
        plan["business"] = (f"Published facts about the business {r.business_name or r.business_url} in {where}: services offered, "
                            f"service area, hours, contact details. Scope BUSINESS. Use only the business's own pages and listings.", domain)
    if "trade" in chosen:
        plan["trade"] = (f"How a {r.trade} business operates: services, one-time vs recurring work, what is recorded for each job or "
                         f"visit (fields and units), common customer-facing terminology. Scope TRADE.", None)
    if "regulatory" in chosen:
        plan["regulatory"] = (f"Licenses, permits, certifications or insurance required to operate a {r.trade} business in {where}. "
                              f"Use government or regulator sources. Scope REGULATION.", None)
    if "workflow" in chosen:
        plan["workflow"] = (f"Features that business management software for {r.trade} companies provides (scheduling, routing, quotes, "
                            f"invoicing, customer records, field data). Scope TRADE.", None)
    for i, q in enumerate(r.questions[:3]):
        plan[f"question_{i + 1}"] = (q, None)
    return plan


RESEARCH_TOOLS = ("web.fetch", "knowledge.save_claim", "knowledge.trade_profile")


async def _worker(ctx: RequestContext, rec: TraceRecorder, name: str, question: str, domains: list[str] | None,
                  req: ResearchRequest) -> WorkerReport:
    tools = [registry.get(t) for t in RESEARCH_TOOLS]
    wctx = ctx.child(agent_run_id=f"research:{name}")
    brief = (f"Research question: {question}\nTrade: {req.trade}\n"
             + (f"Business: {req.business_name}\n" if req.business_name else "")
             + (f"Business website: {req.business_url}\n" if req.business_url else "")
             + "Save each supported fact with knowledge.save_claim (source_id from web.fetch, evidence copied exactly). "
               f"Use trade '{req.trade}'. Then call emit_result.")
    res = await run_agent(wctx, rec, role="research", prompt_id="research_worker", task=TaskClass.RESEARCH, user_content=brief,
                          tools=tools, server_tools=[web_search_tool(4, domains)], response_model=WorkerReport, max_steps=10,
                          max_tokens=2500, signals=("regulatory_ambiguity",) if name == "regulatory" else ())
    report = res.structured or WorkerReport(unknowns=[question] if not res.completed else [])
    # Trust only claim ids produced by this worker's own tool calls, never ids the model reports.
    report.claim_ids = [c["claim_id"] for c in res.tool_calls if c.get("claim_id")]
    return report


async def research(ctx: RequestContext, rec: TraceRecorder, req: ResearchRequest) -> ResearchResult:
    with span("research orchestrator", "agent", input=req.model_dump()) as s:
        plan = plan_queries(req)
        names = list(plan)
        reports = await asyncio.gather(*[_worker(ctx, rec, n, plan[n][0], plan[n][1], req) for n in names], return_exceptions=True)
        out = ResearchResult(trade=trade_profiles.slug(req.trade))
        ids: list[str] = []
        for n, r in zip(names, reports):
            if isinstance(r, Exception):
                out.workers[n] = {"status": "error", "error": str(r)[:200]}
                out.unknown.append(plan[n][0])
                continue
            out.workers[n] = {"status": "ok", "claims": len(r.claim_ids), "unknowns": r.unknowns}
            ids += r.claim_ids
            out.unknown += r.unknowns
        claims = await db().select("kb_claims", "id,statement,predicate,object_value,status,confidence,scope", {"id": in_list(set(ids))}) if ids else []
        # Contradiction pass: one targeted secondary search for conflicted predicates.
        conflicted = [c for c in claims if c["status"] == "CONFLICTED"]
        if conflicted:
            q = ("Resolve these conflicting statements using the most authoritative current sources (government, regulator, "
                 "official business pages): " + "; ".join(c["statement"] for c in conflicted[:5]))
            try:
                extra = await _worker(ctx, rec, "resolve_conflicts", q, None, req)
                ids += extra.claim_ids
                claims = await db().select("kb_claims", "id,statement,predicate,object_value,status,confidence,scope", {"id": in_list(set(ids))})
            except Exception as e:
                out.workers["resolve_conflicts"] = {"status": "error", "error": str(e)[:200]}
        for c in claims:
            (out.verified if c["status"] in ("VERIFIED", "OWNER_CONFIRMED") else
             out.conflicted if c["status"] == "CONFLICTED" else out.inferred).append(c)
        out.unknown += [f"{c['predicate']}: sources conflict ({c['statement']})" for c in out.conflicted]
        out.claim_ids = [c["id"] for c in claims]
        src = await db().select("kb_claim_sources", "source_id", {"claim_id": in_list(out.claim_ids)}) if out.claim_ids else []
        out.source_ids = sorted({x["source_id"] for x in src})
        rec.retrieved_claim_ids = out.claim_ids
        rec.retrieved_source_ids = out.source_ids
        set_output(s, {"verified": len(out.verified), "inferred": len(out.inferred), "conflicted": len(out.conflicted),
                       "unknown": len(out.unknown), "sources": len(out.source_ids)})
        return out


class TradeProfileDraft(trade_profiles.TradeProfile):
    pass


async def synthesize_profile(ctx: RequestContext, rec: TraceRecorder, trade: str, result: ResearchResult) -> dict | None:
    """Turn researched claims into a versioned trade profile (verified only when well supported)."""
    claims = result.verified + result.inferred
    if not claims:
        return None
    listing = "\n".join(f"- {c['id']} | {c['status']} | {c['confidence']} | {c['statement']}" for c in claims[:60])
    res = await run_agent(ctx, rec, role="planner", prompt_id="planner", task=TaskClass.EXTRACTION,
                          user_content=("Summarize ONLY the claims below into a trade profile for "
                                        f"'{trade}'. Anything not supported goes to unknowns.\n\nCLAIMS\n{listing}\n\n"
                                        f"UNKNOWN\n" + "\n".join(f"- {u}" for u in result.unknown)),
                          response_model=TradeProfileDraft, max_steps=2, max_tokens=2500)
    if not res.structured:
        return None
    verified_share = len(result.verified) / max(1, len(claims))
    status = "verified" if len(result.verified) >= 5 and verified_share >= 0.5 and not result.conflicted else "draft"
    return await trade_profiles.save(res.structured, status=status, confidence=round(verified_share, 3),
                                     source_ids=result.source_ids, claim_ids=result.claim_ids, created_by="research_orchestrator")
