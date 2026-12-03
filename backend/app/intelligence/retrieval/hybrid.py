"""Hybrid retrieval: metadata scope -> Postgres full-text + pgvector in
parallel -> reciprocal rank fusion (kb_hybrid_search), then optional reranking."""
from __future__ import annotations

import re
from dataclasses import dataclass, field

from ..db.client import db
from ..observability.tracing import set_output, span
from .embeddings import embed_one, to_pgvector


@dataclass
class Scope:
    tenant_id: str | None = None
    trade: str | None = None
    claim_scopes: list[str] | None = None     # OWNER, BUSINESS, CUSTOMER, TRADE, LOCATION, REGULATION, PRODUCT
    doc_types: list[str] | None = None        # playbook, product, trade_profile, config_example, ...
    customer_id: str | None = None


@dataclass
class Candidate:
    kind: str                 # claim | document
    id: str
    title: str
    content: str
    scope: str
    status: str | None
    confidence: float | None
    lexical_rank: int | None
    vector_rank: int | None
    fused: float
    rerank_score: float | None = None
    level: str = ""
    extra: dict = field(default_factory=dict)

    @property
    def score(self) -> float:
        return self.rerank_score if self.rerank_score is not None else self.fused


def normalize_query(q: str) -> str:
    return re.sub(r"\s+", " ", q.strip().lower())[:500]


async def search(query: str, scope: Scope, k: int = 20, *, level: str = "") -> list[Candidate]:
    q = normalize_query(query)
    with span("hybrid search", "retrieval", input={"query": q, "k": k, "level": level, "trade": scope.trade,
                                                    "claim_scopes": scope.claim_scopes, "doc_types": scope.doc_types}) as s:
        vec = await embed_one(q)
        s.set_attribute("semantic", vec is not None)
        rows = await db().rpc("kb_hybrid_search", {
            "p_query": q, "p_embedding": to_pgvector(vec), "p_tenant": scope.tenant_id, "p_trade": scope.trade,
            "p_scopes": scope.claim_scopes, "p_doc_types": scope.doc_types, "p_k": k}) or []
        out = [Candidate(kind=r["kind"], id=r["id"], title=r["title"] or "", content=r["content"] or "", scope=r["scope"] or "",
                         status=r.get("status"), confidence=float(r["confidence"]) if r.get("confidence") is not None else None,
                         lexical_rank=r.get("lexical_rank"), vector_rank=r.get("vector_rank"), fused=float(r["fused"]), level=level,
                         extra={"tenant_id": r.get("tenant_id"), "trade": r.get("trade"),
                                "vector_distance": float(r["vector_distance"]) if r.get("vector_distance") is not None else None})
               for r in rows]
        # Customer claims are only visible for the customer being asked about.
        if scope.customer_id is None:
            out = [c for c in out if c.scope != "CUSTOMER"]
        set_output(s, [{"kind": c.kind, "id": c.id, "fused": round(c.fused, 4), "lex": c.lexical_rank, "vec": c.vector_rank} for c in out])
        return out
