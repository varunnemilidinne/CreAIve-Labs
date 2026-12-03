"""Retrievable documents: playbooks, product docs, trade profiles, approved
configuration examples, owner documents, research notes. Chunked on paragraph
boundaries (~1,200 chars) and embedded for hybrid search."""
from __future__ import annotations

import re

from ..db.client import db
from ..retrieval.embeddings import embed, to_pgvector
from . import versions

DOC_TYPES = ("playbook", "product", "trade_profile", "config_example", "owner_document", "faq", "research")


def chunk(text: str, target: int = 1200) -> list[str]:
    paras = [p.strip() for p in re.split(r"\n\s*\n", text) if p.strip()]
    chunks, cur = [], ""
    for p in paras:
        if cur and len(cur) + len(p) > target:
            chunks.append(cur)
            cur = p
        else:
            cur = f"{cur}\n\n{p}" if cur else p
    if cur:
        chunks.append(cur)
    return chunks or [text[:target]]


async def ingest(doc_type: str, title: str, content: str, *, tenant_id: str | None = None, trade: str | None = None,
                 metadata: dict | None = None, source_id: str | None = None, replace_key: str | None = None) -> list[dict]:
    """Store a document as chunks. `replace_key` (e.g. "playbook:restaurant")
    replaces an earlier version of the same document instead of duplicating it."""
    if doc_type not in DOC_TYPES:
        raise ValueError(f"unknown doc_type {doc_type}")
    meta = {**(metadata or {}), **({"replace_key": replace_key} if replace_key else {})}
    if replace_key:
        await db().delete("kb_documents", {"metadata->>replace_key": f"eq.{replace_key}"})
    parts = chunk(content)
    vectors = await embed([f"{title}\n{p}" for p in parts]) or [None] * len(parts)
    rows = [{"doc_type": doc_type, "title": title if len(parts) == 1 else f"{title} ({i + 1}/{len(parts)})", "content": p,
             "tenant_id": tenant_id, "trade": trade, "metadata": {**meta, "chunk": i, "chunks": len(parts)},
             "source_id": source_id, "embedding": to_pgvector(v)} for i, (p, v) in enumerate(zip(parts, vectors))]
    out = await db().insert("kb_documents", rows)
    await versions.bump(tenant_id)
    return out
