"""Knowledge tools. The research role receives only these (plus the provider's
web_search/web_fetch): it can read and record sources and claims, nothing else."""
from __future__ import annotations

from typing import Any

from pydantic import BaseModel, Field

from ...knowledge import claims as claim_store
from ...knowledge import sources as source_store
from ...knowledge import trade_profiles
from ...observability.context import RequestContext
from ..registry import ToolSpec, register

READ_ROLES = ("assistant", "planner", "research", "verifier", "system")


class KnowledgeSearch(BaseModel):
    question: str = Field(min_length=2, max_length=500)
    trade: str | None = Field(default=None, max_length=60)


async def knowledge_search(ctx: RequestContext, a: KnowledgeSearch) -> dict:
    from ...observability.traces import TraceRecorder
    from ...retrieval.progressive import retrieve
    rec = TraceRecorder(ctx=ctx, trace_id=ctx.trace_id or "tool")
    res = await retrieve(ctx, rec, a.question, trade=a.trade)
    return {"sufficient": res.sufficient, "stopped_at": res.stopped_at,
            "evidence": [{"id": c.id, "kind": c.kind, "status": c.status, "text": c.content[:400]} for c in res.evidence[:6]],
            "conflicts": [c.id for c in res.conflicts], "unknown": res.unknown_predicates}


class SaveSource(BaseModel):
    source_type: str = Field(pattern="^(OFFICIAL_BUSINESS|GOVERNMENT|REGULATOR|TRADE_ASSOCIATION|COMPETITOR|DIRECTORY|DOCUMENT|BLOG|OTHER)$")
    url: str = Field(max_length=1000)
    title: str | None = Field(default=None, max_length=300)
    publisher: str | None = Field(default=None, max_length=200)
    content: str = Field(min_length=20, max_length=200_000)
    trade: str | None = Field(default=None, max_length=60)


async def save_source(ctx: RequestContext, a: SaveSource) -> dict:
    # OWNER sources can only come from the owner's own input, never from a research agent.
    row = await source_store.save_source(source_store.SourceIn(**a.model_dump(), tenant_id=ctx.tenant_id))
    return {"source_id": row["id"], "content_hash": row["content_hash"]}


class SaveClaim(BaseModel):
    subject_type: str = Field(pattern="^(business|trade|customer|location|regulation|product)$")
    subject_id: str = Field(max_length=120)
    predicate: str = Field(pattern=r"^[a-z][a-z0-9_]{1,60}$")
    object_type: str = Field(pattern="^(text|number|boolean|list|money|hours|field|module|workflow)$")
    object_value: Any
    statement: str = Field(min_length=5, max_length=600)
    scope: str = Field(pattern="^(BUSINESS|TRADE|LOCATION|REGULATION|PRODUCT)$")
    trade: str | None = Field(default=None, max_length=60)
    source_id: str = Field(min_length=10, max_length=64)
    source_type: str
    source_url: str | None = None
    evidence_text: str = Field(min_length=5, max_length=2000)
    directness: float = Field(ge=0, le=1)
    freshness_policy: str = Field(default="long", pattern="^(volatile|periodic|long|event)$")


async def save_claim(ctx: RequestContext, a: SaveClaim) -> dict:
    text = await source_store.source_text(a.source_id)
    if text is None:
        return {"status": "rejected", "reason": "unknown source_id; fetch and save the source first"}
    if not source_store.evidence_in_source(a.evidence_text, text):
        return {"status": "rejected", "reason": "evidence_text must be an exact quote from the source"}
    res = await claim_store.save_claim(claim_store.ClaimIn(
        subject_type=a.subject_type, subject_id=a.subject_id, predicate=a.predicate, object_type=a.object_type,
        object_value=a.object_value, statement=a.statement, scope=a.scope,
        tenant_id=ctx.tenant_id if a.scope in ("BUSINESS", "LOCATION") else None,
        trade=trade_profiles.slug(a.trade) if a.trade else None, freshness_policy=a.freshness_policy,
        evidence=[claim_store.EvidenceIn(source_id=a.source_id, source_type=a.source_type, url=a.source_url,
                                          evidence_text=a.evidence_text, directness=a.directness,
                                          business_specific=a.scope in ("BUSINESS", "LOCATION"))]))
    c = res.claim
    return {"claim_id": c["id"], "status": c["status"], "confidence": c["confidence"], "action": res.action,
            "conflict_with": [x["id"] for x in res.conflict_with], "resolution_required": res.resolution_required}


class GetTradeProfile(BaseModel):
    trade: str = Field(min_length=2, max_length=60)


async def get_trade_profile(ctx: RequestContext, a: GetTradeProfile) -> dict:
    p = await trade_profiles.latest(a.trade)
    return {"found": bool(p), "trade": trade_profiles.slug(a.trade), "version": (p or {}).get("version"),
            "status": (p or {}).get("status"), "profile": (p or {}).get("profile")}


register(ToolSpec("knowledge.search", "knowledge", "Search internal knowledge (claims, trade profiles, playbooks) with evidence.",
                  KnowledgeSearch, knowledge_search, ("knowledge.read",), roles=READ_ROLES, cost_class="retrieval",
                  keywords=("what", "why", "how", "policy", "hours", "services", "know", "information", "trade", "industry")))
register(ToolSpec("knowledge.save_source", "research", "Record a web page or document you read, before citing it.",
                  SaveSource, save_source, ("knowledge.write",), read_only=False, roles=("research", "system"), keywords=("source",)))
register(ToolSpec("knowledge.save_claim", "research", "Record one atomic fact with its evidence quote from a saved source.",
                  SaveClaim, save_claim, ("knowledge.write",), read_only=False, roles=("research", "system"),
                  keywords=("claim", "research", "fact", "evidence", "rules", "licensing")))
register(ToolSpec("knowledge.trade_profile", "knowledge", "Get the latest trade profile (workflows, fields, vocabulary) for a trade.",
                  GetTradeProfile, get_trade_profile, ("knowledge.read",), roles=READ_ROLES, keywords=("trade", "industry", "profile")))
