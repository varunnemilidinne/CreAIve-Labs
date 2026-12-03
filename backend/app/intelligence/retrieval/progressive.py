"""Hierarchical, progressive retrieval (sections 9 and 10).

Level 0 (structured DB/API data) is answered by the intent router before we
get here. Then, stopping as soon as evidence is sufficient:

  L1 tenant claims      L2 customer memory     L3 trade profile + regulation
  L4 internal playbooks L5 approved configs    L6 expanded internal RAG
  L7 web research (only when explicitly allowed, never automatic)

Within a level: top 3 -> enough? -> widen to 8 -> enough? -> next level.
"""
from __future__ import annotations

from dataclasses import dataclass, field
from typing import Awaitable, Callable

from ..caching import store as cache
from ..knowledge import versions
from ..observability.context import RequestContext
from ..observability.traces import TraceRecorder
from ..observability.tracing import set_output, span
from .hybrid import Candidate, Scope, normalize_query, search
from .reranker import rerank


@dataclass
class Sufficiency:
    min_units: int = 2
    min_score: float = 0.55
    required_predicates: list[str] = field(default_factory=list)


@dataclass
class RetrievalResult:
    evidence: list[Candidate]
    levels_visited: list[str]
    stopped_at: str | None
    sufficient: bool
    conflicts: list[Candidate]
    unknown_predicates: list[str]
    web_research_needed: bool
    from_cache: bool = False

    def as_dict(self) -> dict:
        return {"levels_visited": self.levels_visited, "stopped_at": self.stopped_at, "sufficient": self.sufficient,
                "evidence": [{"kind": c.kind, "id": c.id, "level": c.level, "score": round(c.score, 4), "status": c.status}
                             for c in self.evidence],
                "conflicts": [c.id for c in self.conflicts], "unknown_predicates": self.unknown_predicates,
                "web_research_needed": self.web_research_needed, "from_cache": self.from_cache}


def _levels(tenant_id: str | None, trade: str | None, customer_id: str | None) -> list[tuple[str, Scope, bool]]:
    lv: list[tuple[str, Scope, bool]] = []
    if tenant_id:
        lv.append(("L1_tenant_claims", Scope(tenant_id, trade, ["OWNER", "BUSINESS", "LOCATION"], ["owner_document"]), True))
    if tenant_id and customer_id:
        lv.append(("L2_customer_memory", Scope(tenant_id, trade, ["CUSTOMER"], [], customer_id), True))
    if trade:
        lv.append(("L3_trade_profile", Scope(tenant_id, trade, ["TRADE", "REGULATION"], ["trade_profile"]), False))
    lv.append(("L4_playbooks", Scope(tenant_id, trade, [], ["playbook", "product", "faq"]), False))
    lv.append(("L5_approved_configs", Scope(tenant_id, trade, [], ["config_example"]), False))
    lv.append(("L6_expanded", Scope(tenant_id, None, None, None, customer_id), False))
    return lv


def _usable(c: Candidate, min_score: float) -> bool:
    if c.kind == "claim" and c.status in ("UNKNOWN", "EXPIRED", "CONFLICTED"):
        return False
    return c.score >= min_score if c.rerank_score is not None else (c.lexical_rank is not None or (c.extra.get("vector_distance") or 1) < 0.35)


def _enough(evidence: list[Candidate], need: Sufficiency) -> tuple[bool, list[str]]:
    usable = [c for c in evidence if _usable(c, need.min_score)]
    missing = [p for p in need.required_predicates if not any(c.kind == "claim" and c.title == p for c in usable)]
    return (len(usable) >= need.min_units and not missing), missing


async def retrieve(ctx: RequestContext, rec: TraceRecorder, question: str, *, trade: str | None = None,
                   customer_id: str | None = None, need: Sufficiency | None = None, allow_web: bool = False,
                   research: Callable[[str], Awaitable[int]] | None = None, use_cache: bool = True) -> RetrievalResult:
    need = need or Sufficiency()
    tenant = ctx.tenant_id
    q = normalize_query(question)
    rec.retrieval_query = q
    kv = await versions.combined(tenant)
    key = cache.cache_key("retrieval", tenant_id=tenant, scope=f"{trade}:{customer_id}", knowledge_version=kv,
                          permissions=ctx.permissions, parts={"q": q, "need": need.__dict__, "web": allow_web})
    with span("hierarchical retrieval", "retrieval", input={"question": q, "trade": trade, "allow_web": allow_web}) as s:
        if use_cache:
            hit = await cache.get("retrieval", key)
            if hit:
                s.set_attribute("cache", "hit")
                res = RetrievalResult(evidence=[Candidate(**c) for c in hit["evidence"]], levels_visited=hit["levels_visited"],
                                      stopped_at=hit["stopped_at"], sufficient=hit["sufficient"],
                                      conflicts=[Candidate(**c) for c in hit["conflicts"]],
                                      unknown_predicates=hit["unknown_predicates"], web_research_needed=hit["web_research_needed"],
                                      from_cache=True)
                _record(rec, res)
                return res
        evidence: list[Candidate] = []
        conflicts: list[Candidate] = []
        visited: list[str] = []
        stopped, ok, missing = None, False, list(need.required_predicates)
        for name, scope, tenant_only in _levels(tenant, trade, customer_id):
            visited.append(name)
            for k in (3, 8):
                cands = await search(q, scope, k=k * 2, level=name)
                if tenant_only:
                    cands = [c for c in cands if c.extra.get("tenant_id", tenant) == tenant]
                conflicts += [c for c in cands if c.status == "CONFLICTED" and c.id not in {x.id for x in conflicts}]
                fresh = [c for c in cands if c.id not in {e.id for e in evidence}]
                if not fresh:
                    break
                ranked = await rerank(ctx, rec, q, fresh, top=k)
                evidence += [c for c in ranked if _usable(c, need.min_score)]
                ok, missing = _enough(evidence, need)
                if ok:
                    stopped = name
                    break
            if ok:
                break
        web_needed = not ok
        if web_needed and allow_web and research is not None:
            visited.append("L7_web_research")
            added = await research(question)
            s.set_attribute("web_claims_added", added)
            if added:
                for name, scope, _ in _levels(tenant, trade, customer_id)[:3]:
                    ranked = await rerank(ctx, rec, q, await search(q, scope, k=12, level="L7_web_research"), top=8)
                    evidence += [c for c in ranked if _usable(c, need.min_score) and c.id not in {e.id for e in evidence}]
                ok, missing = _enough(evidence, need)
                stopped = "L7_web_research" if ok else None
                web_needed = not ok
        res = RetrievalResult(evidence=sorted(evidence, key=lambda c: c.score, reverse=True)[:12], levels_visited=visited,
                              stopped_at=stopped, sufficient=ok, conflicts=conflicts, unknown_predicates=missing,
                              web_research_needed=web_needed)
        set_output(s, res.as_dict())
        _record(rec, res)
        if use_cache:
            await cache.set("retrieval", key, {
                "evidence": [c.__dict__ for c in res.evidence], "levels_visited": visited, "stopped_at": stopped,
                "sufficient": ok, "conflicts": [c.__dict__ for c in conflicts], "unknown_predicates": missing,
                "web_research_needed": web_needed}, ttl_s=600, tenant_id=tenant, scope="retrieval", knowledge_version=kv)
        return res


def _record(rec: TraceRecorder, res: RetrievalResult) -> None:
    rec.retrieved_claim_ids = [c.id for c in res.evidence if c.kind == "claim"]
    rec.retrieval_scores = [{"id": c.id, "kind": c.kind, "level": c.level, "fused": round(c.fused, 5),
                             "rerank": c.rerank_score} for c in res.evidence]
