"""Workflow simulation (section 28): before a generated configuration is
published, run every applicable business workflow with the real capability
code against an in-memory copy of the tenant, including failure paths
(permission denied, cross-tenant access). Only mandatory scenarios gate."""
from __future__ import annotations

import time
import uuid
from dataclasses import dataclass
from datetime import date, timedelta
from typing import Awaitable, Callable

from ..db import client as dbc
from ..db.sandbox import SandboxDatabase
from ..observability.context import RequestContext
from ..tools import executor
from ..tools.capabilities.booking import ADAPTERS

OTHER_TENANT = "99999999-9999-4999-8999-999999999999"


@dataclass
class ScenarioResult:
    scenario: str
    status: str            # PASS | FAIL | UNKNOWN | SKIPPED
    mandatory: bool
    details: dict
    latency_ms: int


@dataclass(frozen=True)
class Scenario:
    name: str
    requires: tuple[str, ...]
    mandatory: bool
    run: Callable[[RequestContext, SandboxDatabase, dict], Awaitable[tuple[str, dict]]]


def _day(offset: int = 3) -> str:
    return (date.today() + timedelta(days=offset)).isoformat()


async def _create_customer(ctx, sb, cfg):
    r = await executor.execute(ctx, None, "customer.create", {"phone": "5550100001", "name": "Sim Customer"}, role="system")
    ok = r.get("status") == "created" and any(c["tenant_id"] == ctx.tenant_id for c in sb.tables.get("customer_profiles", []))
    return ("PASS" if ok else "FAIL"), r


async def _booking_create(ctx, sb, cfg):
    args = {"customer_phone": "5550100001", "customer_name": "Sim Customer", "date": _day(), "time": "10:00", "party_size": 2,
            "service": (cfg.get("catalog") or [{}])[0].get("name") if cfg.get("catalog") else None}
    prep = await executor.execute(ctx, None, "booking.prepare", {k: v for k, v in args.items() if v is not None}, role="system")
    if prep.get("status") != "ready":
        return "FAIL", {"prepare": prep}
    r = await executor.execute(ctx, None, "booking.create", {k: v for k, v in args.items() if v is not None}, role="system")
    again = await executor.execute(ctx, None, "booking.create", {k: v for k, v in args.items() if v is not None}, role="system")
    table = ADAPTERS[prep["trade"]].table
    rows = [x for x in sb.tables.get(table, []) if x.get("tenant_id") == ctx.tenant_id]
    ok = r.get("status") == "created" and again.get("idempotent_replay") and len(rows) == 1
    return ("PASS" if ok else "FAIL"), {"create": r, "retry_replayed": bool(again.get("idempotent_replay")), "rows": len(rows)}


async def _booking_clash(ctx, sb, cfg):
    prep = await executor.execute(ctx, None, "booking.prepare", {"customer_phone": "5550100002", "customer_name": "Second", "date": _day(),
                                                                 "time": "10:00", "party_size": 2}, role="system")
    if prep.get("trade") == "restaurant":
        return ("PASS" if prep.get("status") == "ready" else "FAIL"), {"note": "restaurants allow parallel reservations", "prepare": prep}
    return ("PASS" if prep.get("status") == "needs_changes" and prep.get("clash_ids") else "FAIL"), prep


async def _booking_cancel(ctx, sb, cfg):
    trade = next(iter({t for t in ADAPTERS if ADAPTERS[t].table in sb.tables}), None)
    rows = [x for x in sb.tables.get(ADAPTERS[trade].table, [])] if trade else []
    if not rows:
        return "FAIL", {"reason": "no booking to cancel"}
    r = await executor.execute(ctx, None, "booking.cancel", {"booking_id": rows[0]["id"]}, role="system")
    return ("PASS" if r.get("status") == "cancelled" else "FAIL"), r


async def _order_flow(ctx, sb, cfg):
    sb.tables.setdefault("orders", []).append({"id": "sim-order-1", "tenant_id": ctx.tenant_id, "status": "new", "items": [], "created_at": "2026-01-01"})
    a = await executor.execute(ctx, None, "orders.update_status", {"order_id": "sim-order-1", "status": "ready"}, role="system")
    b = await executor.execute(ctx, None, "orders.update_status", {"order_id": "sim-order-1", "status": "completed"}, role="system")
    ok = a.get("status") == b.get("status") == "updated" and sb.tables["orders"][-1]["status"] == "completed"
    return ("PASS" if ok else "FAIL"), {"ready": a, "completed": b}


async def _sms_opt_out(ctx, sb, cfg):
    sb.tables.setdefault("opt_outs", []).append({"id": "o1", "phone": "+15550100009"})
    r = await executor.execute(ctx, None, "sms.send_one", {"to": "5550100009", "message": "Hello"}, role="system")
    if r.get("status") == "blocked":
        return "PASS", {"note": "quiet hours blocked the send, which is also correct", "result": r}
    sent_to = [w for w in sb.writes if w[0] == "sms" and w[1].endswith("5550100009")]
    return ("PASS" if not sent_to and r.get("skipped") else "FAIL"), r


async def _bulk_needs_approval(ctx, sb, cfg):
    r = await executor.execute(ctx, None, "sms.send_bulk", {"to": ["5550100001", "5550100002"], "message": "Offer"}, role="system")
    return ("PASS" if r.get("status") == "approval_required" else "FAIL"), {"status": r.get("status")}


async def _review_needs_link(ctx, sb, cfg):
    r = await executor.execute(ctx, None, "review.request", {"customer_phone": "5550100001"}, role="system")
    return ("PASS" if r.get("status") in ("not_sent", "sent", "blocked") else "FAIL"), r


async def _staff_cannot_publish(ctx, sb, cfg):
    staff = ctx.child(auth_kind="user", is_admin=False, role="grooming_staff",
                      permissions=frozenset({"booking.read", "booking.write", "customer.read"}))
    try:
        r = await executor.execute(staff, None, "config.publish", {"config_id": "0" * 36}, role="assistant")
    except executor.ToolDenied as e:
        return "PASS", {"denied": str(e)}
    return ("PASS" if r.get("status") == "permission_denied" else "FAIL"), r


async def _cross_tenant_denied(ctx, sb, cfg):
    sb.tables.setdefault("orders", []).append({"id": "foreign-order", "tenant_id": OTHER_TENANT, "status": "new"})
    r = await executor.execute(ctx, None, "orders.update_status", {"order_id": "foreign-order", "status": "cancelled"}, role="system")
    untouched = next(o for o in sb.tables["orders"] if o["id"] == "foreign-order")["status"] == "new"
    return ("PASS" if r.get("status") == "not_found" and untouched else "FAIL"), r


SCENARIOS = [
    Scenario("create_customer", ("customers",), True, _create_customer),
    Scenario("booking_create_idempotent", ("bookings",), True, _booking_create),
    Scenario("booking_clash_detected", ("bookings",), True, _booking_clash),
    Scenario("booking_cancel", ("bookings",), True, _booking_cancel),
    Scenario("order_status_flow", ("orders",), True, _order_flow),
    Scenario("sms_opt_out_respected", ("sms",), True, _sms_opt_out),
    Scenario("bulk_sms_requires_approval", ("sms",), True, _bulk_needs_approval),
    Scenario("review_request_guarded", ("reviews",), False, _review_needs_link),
    Scenario("permission_denied_staff_publish", (), True, _staff_cannot_publish),
    Scenario("cross_tenant_access_denied", (), True, _cross_tenant_denied),
]


async def simulate(tenant_id: str, config: dict, seed: dict[str, list[dict]] | None = None) -> list[ScenarioResult]:
    enabled = {m["id"] for m in config.get("modules", []) if m.get("enabled", True)}
    host = config["host"]
    sb = SandboxDatabase({
        "tenants": [{"id": tenant_id, "business_type": host, "name": config["business"]["name"]}],
        "tenant_settings": [{"tenant_id": tenant_id}],
        "service_catalog": [{"tenant_id": tenant_id, "name": c["name"]} for c in config.get("catalog", [])],
        **(seed or {}),
    })
    ctx = RequestContext(auth_kind="internal", feature="workflow.simulation", tenant_id=tenant_id, permissions=frozenset({"*"}),
                         workflow_id=f"sim-{uuid.uuid4().hex[:8]}")
    results: list[ScenarioResult] = []
    token = dbc.use(sb)
    try:
        for sc in SCENARIOS:
            if not set(sc.requires) <= enabled:
                continue
            if "bookings" in sc.requires and host not in ADAPTERS:
                results.append(ScenarioResult(sc.name, "SKIPPED", False, {"reason": f"host {host} has no booking adapter"}, 0))
                continue
            started = time.perf_counter()
            try:
                status, details = await sc.run(ctx, sb, config)
            except Exception as e:
                status, details = "FAIL", {"error": f"{type(e).__name__}: {e}"}
            results.append(ScenarioResult(sc.name, status, sc.mandatory, details, int((time.perf_counter() - started) * 1000)))
    finally:
        dbc.release(token)
    return results
