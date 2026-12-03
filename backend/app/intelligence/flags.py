"""Feature flags for controlled rollout: off, internal, specific tenants,
percentage (canary), full. Rollback = set mode to off. Evaluation is
deterministic per tenant (stable hash), so a tenant stays in its cohort."""
from __future__ import annotations

import hashlib
import time

from .db.client import DBError, db
from .observability.context import RequestContext

_cache: dict[str, dict] = {}
_loaded = 0.0
TTL_S = 30


async def _load(force: bool = False) -> None:
    global _loaded
    if not force and time.monotonic() - _loaded < TTL_S:
        return
    _loaded = time.monotonic()
    try:
        rows = await db().select("ai_feature_flags")
    except DBError:
        return
    _cache.clear()
    _cache.update({r["key"]: r for r in rows})


def bucket(key: str, subject: str) -> int:
    return int(hashlib.sha256(f"{key}:{subject}".encode()).hexdigest()[:8], 16) % 100


def evaluate(flag: dict | None, ctx: RequestContext | None) -> bool:
    if not flag:
        return False
    mode = flag.get("mode", "off")
    tenant = (ctx.tenant_id if ctx else None) or ""
    if mode == "full":
        return True
    if mode == "off":
        return False
    if mode == "internal":
        return bool(ctx and (ctx.is_admin or ctx.auth_kind == "internal")) or tenant in (flag.get("tenant_ids") or [])
    if mode == "tenants":
        return tenant in (flag.get("tenant_ids") or [])
    if mode == "percent":
        subject = tenant or (ctx.user_id if ctx else "") or (ctx.request_id if ctx else "")
        return bucket(flag["key"], subject) < int(flag.get("percent") or 0)
    return False


async def enabled(key: str, ctx: RequestContext | None) -> bool:
    await _load()
    return evaluate(_cache.get(key), ctx)


async def variant(key: str, ctx: RequestContext | None) -> dict | None:
    await _load()
    flag = _cache.get(key)
    return (flag.get("variant") or {}) if evaluate(flag, ctx) else None


async def all_flags() -> list[dict]:
    await _load(force=True)
    return list(_cache.values())


def reset_cache() -> None:
    global _loaded
    _loaded = 0.0
    _cache.clear()
