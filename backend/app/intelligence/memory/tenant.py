"""Tenant memory: compact, task-relevant business state from the database
(Level 0) plus the published configuration. Never the whole row set."""
from __future__ import annotations

from ..db.client import DBError, db


async def tenant_state(tenant_id: str | None) -> dict | None:
    if not tenant_id:
        return None
    try:
        t = await db().one("tenants", "id,name,business_type,phone,subscription_status", {"id": f"eq.{tenant_id}"})
        s = await db().one("tenant_settings", "*", {"tenant_id": f"eq.{tenant_id}"})
    except DBError:
        return None
    if not t:
        return None
    flags = {k.removeprefix("feature_"): v for k, v in (s or {}).items() if k.startswith("feature_")}
    cfg = (s or {}).get("dashboard_config") or {}
    modules = [m.get("id") for m in cfg.get("modules", [])] if isinstance(cfg, dict) and isinstance(cfg.get("modules"), list) else None
    return {"id": t["id"], "name": t.get("name"), "trade": t.get("business_type"), "features": flags,
            "config_version": cfg.get("version") if isinstance(cfg, dict) else None, "modules": modules}
