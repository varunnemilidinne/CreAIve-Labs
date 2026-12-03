"""Knowledge version counters. Any write to a tenant's (or the shared) knowledge
bumps its version, which is part of every retrieval/semantic cache key, so
stale cache entries are never served after knowledge changes."""
from __future__ import annotations

from ..db.client import DBError, db

FOREVER = "2999-01-01T00:00:00Z"


def _key(tenant_id: str | None) -> str:
    return f"kbver:{tenant_id or 'shared'}"


async def get(tenant_id: str | None) -> int:
    try:
        row = await db().one("ai_cache", "value", {"cache_key": f"eq.{_key(tenant_id)}"})
    except DBError:
        return 0
    return int((row or {}).get("value", {}).get("v", 0))


async def bump(tenant_id: str | None) -> int:
    v = await get(tenant_id) + 1
    try:
        await db().upsert("ai_cache", {"cache_key": _key(tenant_id), "layer": "app", "tenant_id": tenant_id,
                                        "scope": "kb_version", "value": {"v": v}, "expires_at": FOREVER}, on_conflict="cache_key")
    except DBError:
        pass
    return v


async def combined(tenant_id: str | None) -> int:
    """Version for a tenant-scoped retrieval (tenant knowledge + shared knowledge)."""
    return (await get(tenant_id)) * 100_000 + await get(None)
