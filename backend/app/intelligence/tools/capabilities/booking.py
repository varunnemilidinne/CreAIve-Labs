"""Booking capabilities over the existing per-trade tables.

prepare_booking runs the whole deterministic chain (resolve customer, validate
service, read the day's bookings, detect a clash) and returns one compact
proposal, so the model never needs several round trips (section 20).
"""
from __future__ import annotations

import re
from dataclasses import dataclass
from datetime import date as Date

from pydantic import BaseModel, Field, field_validator

from ...db.client import db
from ...observability.context import RequestContext
from ..registry import ToolSpec, register


@dataclass(frozen=True)
class BookingTable:
    table: str
    date_col: str | None
    time_col: str | None
    phone_col: str
    name_col: str | None
    service_col: str | None
    notes_col: str
    new_status: str
    party_col: str | None = None


ADAPTERS = {
    "grooming": BookingTable("grooming_appointments", "requested_date", "requested_time", "customer_phone", "customer_name", "service_type", "notes", "new"),
    "spa": BookingTable("spa_appointments", "requested_date", "requested_time", "customer_phone", "customer_name", "service_type", "notes", "new"),
    "clinic": BookingTable("clinic_appointments", "requested_date", "requested_time", "patient_phone", "patient_name", "service_type", "notes", "new"),
    "restaurant": BookingTable("reservations", "date", "time", "customer_phone", "customer_name", None, "special_requests", "confirmed", "party_size"),
}


async def _trade(ctx: RequestContext) -> str:
    t = await db().one("tenants", "business_type", {"id": f"eq.{ctx.tenant_id}"})
    trade = (t or {}).get("business_type")
    if trade not in ADAPTERS:
        raise ValueError(f"bookings are not supported for trade {trade!r} yet")
    return trade


def _phone(p: str) -> str:
    digits = re.sub(r"\D", "", p)
    return f"+1{digits}" if len(digits) == 10 else f"+{digits}" if digits else p


class PrepareBooking(BaseModel):
    customer_phone: str = Field(min_length=7, max_length=20)
    customer_name: str | None = Field(default=None, max_length=120)
    service: str | None = Field(default=None, max_length=120)
    date: Date | None = None
    time: str | None = Field(default=None, pattern=r"^\d{1,2}:\d{2}$")
    party_size: int | None = Field(default=None, ge=1, le=50)
    notes: str | None = Field(default=None, max_length=500)

    @field_validator("customer_phone")
    @classmethod
    def phone(cls, v: str) -> str:
        return _phone(v)


async def prepare_booking(ctx: RequestContext, a: PrepareBooking) -> dict:
    trade = await _trade(ctx)
    ad = ADAPTERS[trade]
    customer = await db().one("customer_profiles", "name,phone,visit_count", {"tenant_id": f"eq.{ctx.tenant_id}", "phone": f"eq.{a.customer_phone}"})
    problems, warnings = [], []
    service_ok = None
    if a.service and ad.service_col:
        catalog = await db().select("service_catalog", "name", {"tenant_id": f"eq.{ctx.tenant_id}"}, limit=200)
        if catalog:
            names = {c["name"].lower(): c["name"] for c in catalog if c.get("name")}
            service_ok = names.get(a.service.lower())
            if not service_ok:
                problems.append(f"service {a.service!r} is not in the service catalog")
    if ad.date_col and not a.date:
        problems.append("date is required")
    if trade == "restaurant" and not a.party_size:
        problems.append("party size is required")
    clash = None
    if ad.date_col and a.date and ad.time_col and a.time:
        same = await db().select(ad.table, f"id,{ad.time_col}", {"tenant_id": f"eq.{ctx.tenant_id}", ad.date_col: f"eq.{a.date.isoformat()}",
                                                                   ad.time_col: f"eq.{a.time}"}, limit=5)
        if same and trade != "restaurant":
            clash = [s["id"] for s in same]
            problems.append(f"{len(same)} booking(s) already at {a.date} {a.time}")
        elif same:
            warnings.append(f"{len(same)} other reservation(s) at that time")
    return {"status": "ready" if not problems else "needs_changes", "trade": trade, "problems": problems, "warnings": warnings,
            "customer": {"known": bool(customer), "name": (customer or {}).get("name") or a.customer_name,
                         "visits": (customer or {}).get("visit_count")},
            "proposal": {**a.model_dump(mode="json"), "service": service_ok or a.service}, "clash_ids": clash}


class CreateBooking(PrepareBooking):
    pass


async def create_booking(ctx: RequestContext, a: CreateBooking) -> dict:
    prep = await prepare_booking(ctx, a)
    if prep["status"] != "ready":
        return {"status": "not_created", "problems": prep["problems"]}
    ad = ADAPTERS[prep["trade"]]
    row = {"tenant_id": ctx.tenant_id, ad.phone_col: a.customer_phone, "status": ad.new_status, ad.notes_col: a.notes or ""}
    if ad.name_col:
        row[ad.name_col] = prep["customer"]["name"] or ""
    if ad.service_col:
        row[ad.service_col] = prep["proposal"]["service"] or ""
    if ad.date_col and a.date:
        row[ad.date_col] = a.date.isoformat()
    if ad.time_col and a.time:
        row[ad.time_col] = a.time
    if ad.party_col and a.party_size:
        row[ad.party_col] = a.party_size
    created = (await db().insert(ad.table, row))[0]
    return {"status": "created", "booking_id": created.get("id"), "table": ad.table, "when": f"{a.date or ''} {a.time or ''}".strip()}


class ListBookings(BaseModel):
    date: Date
    limit: int = Field(default=50, ge=1, le=200)


async def list_bookings(ctx: RequestContext, a: ListBookings) -> dict:
    trade = await _trade(ctx)
    ad = ADAPTERS[trade]
    if not ad.date_col:
        return {"status": "unsupported", "message": f"{trade} bookings have no date column"}
    rows = await db().select(ad.table, "*", {"tenant_id": f"eq.{ctx.tenant_id}", ad.date_col: f"eq.{a.date.isoformat()}"},
                             order=f"{ad.time_col}.asc" if ad.time_col else None, limit=a.limit)
    keep = [c for c in ("id", ad.time_col, ad.name_col, ad.service_col, ad.party_col, "status") if c]
    return {"date": a.date.isoformat(), "count": len(rows), "bookings": [{k: r.get(k) for k in keep} for r in rows]}


class CancelBooking(BaseModel):
    booking_id: str = Field(min_length=1, max_length=64)
    reason: str | None = Field(default=None, max_length=300)


async def cancel_booking(ctx: RequestContext, a: CancelBooking) -> dict:
    ad = ADAPTERS[await _trade(ctx)]
    updated = await db().update(ad.table, {"status": "cancelled"}, {"id": f"eq.{a.booking_id}", "tenant_id": f"eq.{ctx.tenant_id}"})
    return {"status": "cancelled" if updated else "not_found", "booking_id": a.booking_id}


KW = ("book", "booking", "appointment", "reservation", "reserve", "schedule", "slot", "availability", "available", "table", "cancel", "reschedule")
register(ToolSpec("booking.prepare", "booking", "Check a booking before creating it: resolves the customer, validates the service, "
                  "and detects clashes. Always call this before booking.create.", PrepareBooking, prepare_booking,
                  ("booking.read",), keywords=KW))
register(ToolSpec("booking.create", "booking", "Create a booking after booking.prepare returned status ready.", CreateBooking,
                  create_booking, ("booking.write",), risk_level="medium", read_only=False, keywords=KW))
register(ToolSpec("booking.list", "booking", "List bookings for one date.", ListBookings, list_bookings, ("booking.read",), keywords=KW))
register(ToolSpec("booking.cancel", "booking", "Cancel one booking by id.", CancelBooking, cancel_booking, ("booking.write",),
                  risk_level="medium", read_only=False, keywords=KW))
