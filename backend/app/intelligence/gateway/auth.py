"""Gateway authentication and authorization (deterministic; never the model).

Three ways in:
  * Service: Next.js server routes send `X-Intelligence-Token` plus the tenant
    and user they already verified (`X-Tenant-Id`, `X-User-Id`). Only server
    code holds the token.
  * User: a Supabase access token (`Authorization: Bearer <jwt>`), verified
    by Supabase Auth; tenant comes from the user's profile, never the request.
  * Cron: `Authorization: Bearer <CRON_SECRET>` for scheduled jobs.
Admin = admin role or owner email, and two-factor (aal2) when enrolled.
"""
from __future__ import annotations

import base64
import hmac
import json
import time

import httpx
from fastapi import HTTPException, Request

from ..config import settings
from ..db.client import db
from ..observability.context import RequestContext

ADMIN_ROLES = {"admin", "superadmin", "owner"}
STAFF_PERMISSIONS = frozenset({"booking.read", "booking.write", "customer.read", "staff.read", "calls.read", "orders.read", "orders.write"})
OWNER_PERMISSIONS = frozenset({"booking.*", "customer.*", "staff.*", "calls.*", "orders.*", "invoice.*", "review.*",
                               "sms.send", "knowledge.*", "config.read", "config.propose", "analytics.read", "ai.feedback"})
SERVICE_PERMISSIONS = frozenset({"*"})

_jwt_cache: dict[str, tuple[float, dict]] = {}


def _eq(a: str, b: str) -> bool:
    return bool(a) and bool(b) and hmac.compare_digest(a, b)


def _aal(token: str) -> str | None:
    try:
        payload = token.split(".")[1]
        payload += "=" * (-len(payload) % 4)
        return json.loads(base64.urlsafe_b64decode(payload)).get("aal")
    except Exception:
        return None


async def _verify_user(token: str) -> dict:
    hit = _jwt_cache.get(token)
    if hit and hit[0] > time.monotonic():
        return hit[1]
    s = settings()
    async with httpx.AsyncClient(timeout=10) as c:
        r = await c.get(f"{s.supabase_url}/auth/v1/user", headers={"apikey": s.supabase_service_key, "Authorization": f"Bearer {token}"})
    if r.status_code != 200:
        raise HTTPException(401, "Invalid or expired session")
    user = r.json()
    _jwt_cache[token] = (time.monotonic() + 60, user)
    return user


def permissions_for(role: str | None, is_admin: bool) -> frozenset[str]:
    if is_admin:
        return SERVICE_PERMISSIONS
    if role and ("staff" in role or "crew" in role):
        return STAFF_PERMISSIONS
    return OWNER_PERMISSIONS


async def authenticate(request: Request, feature: str) -> RequestContext:
    s = settings()
    service = request.headers.get("x-intelligence-token", "")
    auth = request.headers.get("authorization", "")
    bearer = auth[7:].strip() if auth.lower().startswith("bearer ") else ""
    common = {"feature": feature, "session_id": request.headers.get("x-session-id") or None,
              "workflow_id": request.headers.get("x-workflow-id") or None}
    if service:
        if not _eq(service, s.service_token):
            raise HTTPException(401, "Invalid service token")
        tenant = request.headers.get("x-tenant-id") or None
        user = request.headers.get("x-user-id") or None
        return RequestContext(auth_kind="service", tenant_id=tenant, user_id=user, is_admin=False,
                              permissions=SERVICE_PERMISSIONS, **common)
    if bearer and _eq(bearer, s.cron_secret):
        return RequestContext(auth_kind="cron", permissions=SERVICE_PERMISSIONS, is_admin=True, **common)
    if not bearer:
        raise HTTPException(401, "Unauthorized")
    user = await _verify_user(bearer)
    profile = await db().one("profiles", "role,tenant_id", {"id": f"eq.{user['id']}"}) or {}
    role = profile.get("role")
    email = (user.get("email") or "").lower()
    is_admin = role in ADMIN_ROLES or email in s.owner_emails
    if is_admin and any(f.get("status") == "verified" for f in user.get("factors") or []) and _aal(bearer) != "aal2":
        raise HTTPException(403, "Two-factor verification required")
    return RequestContext(auth_kind="user", tenant_id=profile.get("tenant_id"), user_id=user["id"], role=role, email=email,
                          is_admin=is_admin, permissions=permissions_for(role, is_admin), **common)


def require_admin(ctx: RequestContext) -> None:
    if not ctx.is_admin:
        raise HTTPException(403, "Admin only")


def require_tenant_access(ctx: RequestContext, tenant_id: str | None) -> None:
    """Resource ownership: non-admin callers only touch their own tenant."""
    if ctx.is_admin or ctx.auth_kind in ("service", "cron", "internal"):
        return
    if not tenant_id or tenant_id != ctx.tenant_id:
        raise HTTPException(403, "Cross-tenant access denied")
