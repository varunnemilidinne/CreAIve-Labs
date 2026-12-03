"""Embeddings (384 dimensions everywhere, so vectors are comparable).

Order: Supabase gte-small edge function -> OpenAI text-embedding-3-small
(dimensions=384) -> Gemini text-embedding-004 (384). If none is reachable,
returns None and retrieval runs lexical-only (still correct, less recall).
"""
from __future__ import annotations

import hashlib
import logging

import httpx

from ..caching.store import LRU
from ..config import settings
from ..models import providers as prov
from ..observability.tracing import span

log = logging.getLogger("creaive.embed")
DIMENSIONS = 384
_cache = LRU(maxsize=2048)


def _key(text: str) -> str:
    return hashlib.sha256(text.encode()).hexdigest()


async def _supabase(texts: list[str], batch: int = 8) -> list[list[float]] | None:
    """Small batches: the edge worker has a compute limit; on a resource error the
    batch is retried one text at a time."""
    s = settings()
    if not s.embed_secret or not s.supabase_url:
        return None
    out: list[list[float]] = []
    async with httpx.AsyncClient(timeout=60) as c:
        async def call(items: list[str]) -> list[list[float]] | None:
            r = await c.post(s.embed_endpoint, json={"input": [t[:4000] for t in items]}, headers={"x-embed-secret": s.embed_secret})
            if r.status_code == 200:
                return r.json()["embeddings"]
            log.warning("embed function %s: %s", r.status_code, r.text[:200])
            return None
        for i in range(0, len(texts), batch):
            part = texts[i:i + batch]
            got = await call(part)
            if got is None and len(part) > 1:
                got = []
                for t in part:
                    one = await call([t])
                    if one is None:
                        return None
                    got += one
            if got is None:
                return None
            out.extend(got)
    return out


async def embed(texts: list[str]) -> list[list[float]] | None:
    if not texts:
        return []
    cached = [_cache.get(_key(t)) for t in texts]
    missing = [t for t, v in zip(texts, cached) if v is None]
    fresh: list[list[float]] | None = []
    if missing:
        with span("embed", "retrieval", count=len(missing)) as sp:
            fresh = await _supabase(missing)
            source = "supabase-gte-small"
            if fresh is None:
                for name in ("openai", "gemini"):
                    if prov.available(name):
                        try:
                            fresh = await prov.providers()[name].embed(missing, DIMENSIONS)
                            source = name
                            break
                        except Exception as e:  # try the next source
                            log.warning("%s embed failed: %s", name, e)
            sp.set_attribute("source", source if fresh else "none")
        if fresh is None:
            return None
        for t, v in zip(missing, fresh):
            _cache.set(_key(t), v, 3600)
    it = iter(fresh or [])
    return [v if v is not None else next(it) for v in cached]


async def embed_one(text: str) -> list[float] | None:
    out = await embed([text])
    return out[0] if out else None


def to_pgvector(v: list[float] | None) -> str | None:
    return None if v is None else "[" + ",".join(f"{x:.6f}" for x in v) + "]"
