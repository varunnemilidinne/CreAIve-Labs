"""Fixture tenants (demo and test businesses). Their data is used to validate the
platform but never becomes trade knowledge, templates, priors or calibration data."""
from __future__ import annotations

from ..db.client import db

_cache: dict[str, bool] = {}


async def is_fixture(tenant_id: str | None) -> bool:
    if not tenant_id:
        return False
    if tenant_id not in _cache:
        row = await db().one("tenants", "is_fixture", {"id": f"eq.{tenant_id}"})
        _cache[tenant_id] = bool((row or {}).get("is_fixture"))
    return _cache[tenant_id]
