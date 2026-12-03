"""Cache layers (section 35).

  L1  in-process LRU (per function instance, seconds)
  L2  retrieval cache       -> Redis if REDIS_URL, else Postgres ai_cache
  L3  prompt cache          -> provider-side (Anthropic cache_control), measured in traces
  L4  semantic answer cache -> Postgres ai_cache with pgvector similarity (opt-in per task)
  L5  tool-result cache     -> Redis/Postgres, read-only tools only

Every key embeds tenant, scope, knowledge version, permission hash and locale,
so an entry can never be served across tenants or permission sets.
"""
from __future__ import annotations

import hashlib
import json
import time
from collections import OrderedDict
from datetime import datetime, timedelta, timezone
from typing import Any

from ..config import settings
from ..db.client import DBError, db


def cache_key(layer: str, *, tenant_id: str | None, scope: str, parts: Any, knowledge_version: int = 0,
              permissions: frozenset[str] | tuple = (), locale: str = "en") -> str:
    perm = hashlib.sha256(",".join(sorted(permissions)).encode()).hexdigest()[:10]
    body = hashlib.sha256(json.dumps(parts, sort_keys=True, default=str).encode()).hexdigest()[:32]
    return f"{layer}:{tenant_id or 'shared'}:{scope}:v{knowledge_version}:{perm}:{locale}:{body}"


class LRU:
    def __init__(self, maxsize: int = 512):
        self.maxsize = maxsize
        self._d: OrderedDict[str, tuple[float, Any]] = OrderedDict()

    def get(self, key: str) -> Any:
        hit = self._d.get(key)
        if not hit:
            return None
        if hit[0] < time.monotonic():
            self._d.pop(key, None)
            return None
        self._d.move_to_end(key)
        return hit[1]

    def set(self, key: str, value: Any, ttl_s: float) -> None:
        self._d[key] = (time.monotonic() + ttl_s, value)
        self._d.move_to_end(key)
        while len(self._d) > self.maxsize:
            self._d.popitem(last=False)

    def clear(self) -> None:
        self._d.clear()


l1 = LRU()
_redis = None


def redis_client():
    global _redis
    if _redis is None and settings().redis_url:
        import redis.asyncio as redis
        _redis = redis.from_url(settings().redis_url, decode_responses=True)
    return _redis


class Stats:
    hits: dict[str, int] = {}
    misses: dict[str, int] = {}

    @classmethod
    def record(cls, layer: str, hit: bool) -> None:
        d = cls.hits if hit else cls.misses
        d[layer] = d.get(layer, 0) + 1


async def get(layer: str, key: str) -> Any:
    v = l1.get(key)
    if v is not None:
        Stats.record(layer, True)
        return v
    r = redis_client()
    try:
        if r is not None:
            raw = await r.get(key)
            v = json.loads(raw) if raw else None
        else:
            row = await db().one("ai_cache", "value,expires_at", {"cache_key": f"eq.{key}", "expires_at": f"gt.{datetime.now(timezone.utc).isoformat()}"})
            v = row["value"] if row else None
    except (DBError, Exception):
        v = None
    Stats.record(layer, v is not None)
    if v is not None:
        l1.set(key, v, 30)
    return v


async def set(layer: str, key: str, value: Any, ttl_s: int, tenant_id: str | None, scope: str,
              knowledge_version: int = 0, embedding: list[float] | None = None) -> None:
    l1.set(key, value, min(ttl_s, 60))
    r = redis_client()
    try:
        if r is not None and embedding is None:
            await r.set(key, json.dumps(value, default=str), ex=ttl_s)
            return
        await db().upsert("ai_cache", {
            "cache_key": key, "layer": layer, "tenant_id": tenant_id, "scope": scope, "knowledge_version": knowledge_version,
            "value": value, "embedding": embedding, "hits": 0,
            "expires_at": (datetime.now(timezone.utc) + timedelta(seconds=ttl_s)).isoformat()}, on_conflict="cache_key")
    except Exception:
        pass  # caching is best effort


async def semantic_lookup(tenant_id: str, scope: str, embedding: list[float], threshold: float = 0.92,
                          knowledge_version: int = 0) -> Any:
    """L4: nearest cached answer for this tenant+scope above a cosine similarity threshold."""
    try:
        rows = await db().rpc("ai_semantic_lookup", {"p_tenant": tenant_id, "p_scope": scope, "p_embedding": embedding,
                                                     "p_min_similarity": threshold, "p_knowledge_version": knowledge_version})
    except DBError:
        return None
    Stats.record("semantic", bool(rows))
    return rows[0]["value"] if rows else None
