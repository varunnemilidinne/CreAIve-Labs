"""Customer memory: preferences and history for one caller, from
customer_profiles (maintained by the phone-agent webhook)."""
from __future__ import annotations

from ..db.client import DBError, db


async def customer_state(tenant_id: str | None, phone: str | None) -> dict | None:
    if not tenant_id or not phone:
        return None
    try:
        row = await db().one("customer_profiles", "*", {"tenant_id": f"eq.{tenant_id}", "phone": f"eq.{phone}"})
    except DBError:
        return None
    if not row:
        return None
    keep = ("name", "preferences", "notes", "last_order", "visit_count", "last_visit", "favorite_items", "pet_name", "summary")
    return {k: row[k] for k in keep if row.get(k) not in (None, "", [], {})}
