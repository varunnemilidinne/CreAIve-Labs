"""Customer, staff, calls, orders, messaging and analytics capabilities."""
from __future__ import annotations

import re
from datetime import datetime, timedelta, timezone

import httpx
from pydantic import BaseModel, Field

from ...config import env
from ...db.client import db
from ...observability.context import RequestContext
from ..registry import ToolSpec, register


def _digits(p: str) -> str:
    return re.sub(r"\D", "", p)


# -- customers -----------------------------------------------------------------
class CustomerLookup(BaseModel):
    phone: str | None = Field(default=None, max_length=20)
    name: str | None = Field(default=None, max_length=80)


async def customer_lookup(ctx: RequestContext, a: CustomerLookup) -> dict:
    f = {"tenant_id": f"eq.{ctx.tenant_id}"}
    if a.phone:
        d = _digits(a.phone)
        f["phone"] = f"in.(\"+1{d[-10:]}\",\"+{d}\",\"{d}\")"
    elif a.name:
        f["name"] = f"ilike.*{a.name.replace('*', '')}*"
    else:
        return {"status": "invalid", "message": "phone or name required"}
    rows = await db().select("customer_profiles", "name,phone,visit_count,last_visit,preferences,notes", f, limit=5)
    return {"count": len(rows), "customers": rows}


register(ToolSpec("customer.lookup", "customer", "Find a customer by phone or name; returns history and preferences.",
                  CustomerLookup, customer_lookup, ("customer.read",),
                  keywords=("customer", "client", "caller", "who", "phone", "name", "history", "preferences", "sarah")))


class CreateCustomer(BaseModel):
    phone: str = Field(min_length=7, max_length=20)
    name: str | None = Field(default=None, max_length=120)
    notes: str | None = Field(default=None, max_length=500)


async def create_customer(ctx: RequestContext, a: CreateCustomer) -> dict:
    d = _digits(a.phone)
    phone = f"+1{d[-10:]}" if len(d) in (10, 11) else a.phone
    existing = await db().one("customer_profiles", "id", {"tenant_id": f"eq.{ctx.tenant_id}", "phone": f"eq.{phone}"})
    if existing:
        return {"status": "exists", "customer_id": existing["id"]}
    row = (await db().insert("customer_profiles", {"tenant_id": ctx.tenant_id, "phone": phone, "name": a.name, "notes": a.notes}))[0]
    return {"status": "created", "customer_id": row["id"]}


register(ToolSpec("customer.create", "customer", "Add a new customer (no duplicate for the same phone).", CreateCustomer,
                  create_customer, ("customer.write",), risk_level="low", read_only=False,
                  keywords=("new customer", "add customer", "client", "customer")))


# -- staff ---------------------------------------------------------------------
class StaffLookup(BaseModel):
    name: str | None = Field(default=None, max_length=80)


async def staff_lookup(ctx: RequestContext, a: StaffLookup) -> dict:
    f = {"tenant_id": f"eq.{ctx.tenant_id}", "role": "ilike.*_staff*"}
    rows = await db().select("profiles", "id,name,role", f, limit=100)
    crew = await db().select("profiles", "id,name,role", {"tenant_id": f"eq.{ctx.tenant_id}", "role": "ilike.*crew*"}, limit=100)
    people = rows + [c for c in crew if c["id"] not in {r["id"] for r in rows}]
    if a.name:
        people = [p for p in people if a.name.lower() in (p.get("name") or "").lower()]
    return {"count": len(people), "staff": people}


register(ToolSpec("staff.lookup", "staff", "List staff or crew members, optionally filtered by name.", StaffLookup, staff_lookup,
                  ("staff.read",), keywords=("staff", "crew", "employee", "groomer", "technician", "assign", "who works", "team")))


# -- calls ---------------------------------------------------------------------
class RecentCalls(BaseModel):
    hours: int = Field(default=24, ge=1, le=720)
    limit: int = Field(default=20, ge=1, le=100)


async def recent_calls(ctx: RequestContext, a: RecentCalls) -> dict:
    since = (datetime.now(timezone.utc) - timedelta(hours=a.hours)).isoformat()
    rows = await db().select("calls", "call_id,from_number,summary,sentiment,duration,created_at",
                             {"tenant_id": f"eq.{ctx.tenant_id}", "created_at": f"gte.{since}"}, order="created_at.desc", limit=a.limit)
    return {"count": len(rows), "calls": rows}


register(ToolSpec("calls.recent", "calls", "Recent calls the AI phone agent answered, with summaries.", RecentCalls, recent_calls,
                  ("calls.read",), keywords=("call", "calls", "phone", "voicemail", "caller", "rang", "missed")))


# -- orders --------------------------------------------------------------------
class ListOrders(BaseModel):
    status: str | None = Field(default=None, pattern="^(new|confirmed|ready|completed|cancelled)$")
    limit: int = Field(default=20, ge=1, le=100)


async def list_orders(ctx: RequestContext, a: ListOrders) -> dict:
    f = {"tenant_id": f"eq.{ctx.tenant_id}"}
    if a.status:
        f["status"] = f"eq.{a.status}"
    rows = await db().select("orders", "id,customer_phone,items,status,order_type,created_at", f, order="created_at.desc", limit=a.limit)
    return {"count": len(rows), "orders": rows}


class UpdateOrder(BaseModel):
    order_id: str = Field(min_length=1, max_length=64)
    status: str = Field(pattern="^(confirmed|ready|completed|cancelled)$")


async def update_order(ctx: RequestContext, a: UpdateOrder) -> dict:
    rows = await db().update("orders", {"status": a.status}, {"id": f"eq.{a.order_id}", "tenant_id": f"eq.{ctx.tenant_id}"})
    return {"status": "updated" if rows else "not_found", "order_id": a.order_id, "new_status": a.status}


OKW = ("order", "orders", "ticket", "kitchen", "pickup", "delivery", "ready", "complete")
register(ToolSpec("orders.list", "orders", "List recent orders, optionally by status.", ListOrders, list_orders, ("orders.read",), keywords=OKW))
register(ToolSpec("orders.update_status", "orders", "Change one order's status.", UpdateOrder, update_order, ("orders.write",),
                  risk_level="medium", read_only=False, keywords=OKW))


# -- messaging -----------------------------------------------------------------
async def _opted_out(phone: str) -> bool:
    d = _digits(phone)
    rows = await db().select("opt_outs", "id", {"phone": f"in.(\"{d}\",\"+{d}\",\"+1{d[-10:]}\",\"1{d[-10:]}\")"}, limit=1)
    return bool(rows)


def _quiet_hours_utc() -> bool:
    h = datetime.now(timezone.utc).hour
    return 2 <= h < 16  # same legal window as lib/sms-guard.ts


async def _twilio(to: str, body: str) -> str:
    from ...db.client import db
    from ...db.sandbox import SandboxDatabase
    if isinstance(db(), SandboxDatabase):  # workflow simulation: never send real messages
        db().writes.append(("sms", to))
        return "SIMULATED"
    sid, token, frm = env("TWILIO_ACCOUNT_SID"), env("TWILIO_AUTH_TOKEN"), env("TWILIO_PHONE_NUMBER")
    if not (sid and token and frm):
        raise RuntimeError("SMS is not configured")
    async with httpx.AsyncClient(timeout=15) as c:
        r = await c.post(f"https://api.twilio.com/2010-04-01/Accounts/{sid}/Messages.json", auth=(sid, token),
                         data={"To": to, "From": frm, "Body": body})
    if r.status_code >= 300:
        raise RuntimeError(f"Twilio {r.status_code}")
    return r.json().get("sid", "")


class SendSMS(BaseModel):
    to: list[str] = Field(min_length=1, max_length=500)
    message: str = Field(min_length=1, max_length=480)


async def send_sms(ctx: RequestContext, a: SendSMS) -> dict:
    if _quiet_hours_utc():
        return {"status": "blocked", "reason": "quiet_hours"}
    sent, skipped = [], []
    for raw in a.to:
        to = "+1" + _digits(raw)[-10:] if len(_digits(raw)) in (10, 11) else raw
        if await _opted_out(to):
            skipped.append({"to": to, "reason": "opted_out"})
            continue
        sent.append({"to": to, "sid": await _twilio(to, f"{a.message}\n\nReply STOP to opt out.")})
    return {"status": "sent", "sent": len(sent), "skipped": skipped}


class SendOneSMS(BaseModel):
    to: str = Field(min_length=7, max_length=20)
    message: str = Field(min_length=1, max_length=480)


async def send_one_sms(ctx: RequestContext, a: SendOneSMS) -> dict:
    return await send_sms(ctx, SendSMS(to=[a.to], message=a.message))


SKW = ("text", "sms", "message", "send", "notify", "remind", "blast", "campaign")
register(ToolSpec("sms.send_one", "sms", "Send one SMS to one customer (quiet hours and opt-outs enforced).", SendOneSMS, send_one_sms,
                  ("sms.send",), risk_level="medium", read_only=False, cost_class="sms", keywords=SKW))
register(ToolSpec("sms.send_bulk", "sms", "Send the same SMS to many customers. Always requires human approval.", SendSMS, send_sms,
                  ("sms.send",), risk_level="high", read_only=False, requires_confirmation=True, cost_class="sms", keywords=SKW))


class RequestReview(BaseModel):
    customer_phone: str = Field(min_length=7, max_length=20)
    customer_name: str | None = Field(default=None, max_length=80)


async def request_review(ctx: RequestContext, a: RequestReview) -> dict:
    t = await db().one("tenants", "name,business_type", {"id": f"eq.{ctx.tenant_id}"}) or {}
    s = await db().one("tenant_settings", "google_review_link", {"tenant_id": f"eq.{ctx.tenant_id}"}) or {}
    link = s.get("google_review_link")
    if not link:
        return {"status": "not_sent", "reason": "no Google review link configured for this business"}
    name = f" {a.customer_name}" if a.customer_name else ""
    res = await send_one_sms(ctx, SendOneSMS(to=a.customer_phone, message=f"Hi{name}, thanks for choosing {t.get('name', 'us')}! "
                                                                             f"Would you leave us a quick review? {link}"))
    if res.get("sent"):
        await db().insert("review_requests", {"tenant_id": ctx.tenant_id, "customer_phone": a.customer_phone, "customer_name": a.customer_name,
                                              "business_name": t.get("name"), "business_type": t.get("business_type"),
                                              "google_link": link, "sent_at": datetime.now(timezone.utc).isoformat()}, returning=False)
    return res


register(ToolSpec("review.request", "review", "Text one customer a link to leave a Google review.", RequestReview, request_review,
                  ("review.write",), risk_level="medium", read_only=False, cost_class="sms",
                  keywords=("review", "google review", "rating", "feedback", "stars")))


# -- analytics -----------------------------------------------------------------
class TodaySummary(BaseModel):
    days: int = Field(default=1, ge=1, le=90)


async def today_summary(ctx: RequestContext, a: TodaySummary) -> dict:
    since = (datetime.now(timezone.utc) - timedelta(days=a.days)).isoformat()
    f = {"tenant_id": f"eq.{ctx.tenant_id}", "created_at": f"gte.{since}"}
    return {"period_days": a.days, "calls": await db().count("calls", f), "orders": await db().count("orders", f)}


register(ToolSpec("analytics.summary", "analytics", "Counts of calls and orders over the last N days.", TodaySummary, today_summary,
                  ("analytics.read",), keywords=("how many", "count", "revenue", "today", "this week", "stats", "summary", "busy")))
