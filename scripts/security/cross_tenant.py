"""Cross-tenant attack test: signs in as a user of one fixture business and asks every table that has a tenant_id
for rows of any OTHER business. Any row returned is a leak; the script exits 1 and names the tables.

A temporary login is created for a fixture (demo) business and deleted at the end, whatever happens.
  NEXT_PUBLIC_SUPABASE_URL, NEXT_PUBLIC_SUPABASE_ANON_KEY, SUPABASE_SERVICE_ROLE_KEY
"""
from __future__ import annotations

import json
import os
import secrets
import sys
import urllib.error
import urllib.request

# Tables whose rows are shared across businesses on purpose (no private business data). Add only with a reason.
SHARED: dict[str, str] = {}


def env(n: str) -> str:
    v = (os.environ.get(n) or "").replace("\\n", "").strip()
    if not v:
        sys.exit(f"missing env {n}")
    return v


URL, ANON, SVC = env("NEXT_PUBLIC_SUPABASE_URL"), env("NEXT_PUBLIC_SUPABASE_ANON_KEY"), env("SUPABASE_SERVICE_ROLE_KEY")
S = {"apikey": SVC, "Authorization": f"Bearer {SVC}", "Content-Type": "application/json"}


def call(path: str, headers: dict, method: str = "GET", body=None):
    req = urllib.request.Request(URL + path, headers=headers, method=method, data=json.dumps(body).encode() if body is not None else None)
    with urllib.request.urlopen(req, timeout=30) as r:
        raw = r.read()
        return r.headers, (json.loads(raw) if raw else None)


def main() -> int:
    spec = call("/rest/v1/", {**S, "Accept": "application/openapi+json"})[1]
    tables = sorted(t for t, d in spec["definitions"].items() if "tenant_id" in (d.get("properties") or {}))
    # Tables keyed by the owner's login instead of the business (landscaping, contractor, gym, auto, ...).
    user_tables = sorted(t for t, d in spec["definitions"].items()
                         if "user_id" in (d.get("properties") or {}) and "tenant_id" not in (d.get("properties") or {}))
    tenant = call("/rest/v1/tenants?select=id&is_fixture=eq.true&limit=1", S)[1][0]["id"]
    email, pw = f"xtenant-{secrets.token_hex(4)}@example.com", secrets.token_urlsafe(18)
    user = call("/auth/v1/admin/users", S, "POST", {"email": email, "password": pw, "email_confirm": True})[1]
    leaks = []
    try:
        call("/rest/v1/profiles", {**S, "Prefer": "return=minimal"}, "POST", {"id": user["id"], "tenant_id": tenant, "role": "restaurant", "name": "Cross-tenant test"})
        token = call("/auth/v1/token?grant_type=password", {"apikey": ANON, "Content-Type": "application/json"}, "POST", {"email": email, "password": pw})[1]["access_token"]
        U = {"apikey": ANON, "Authorization": f"Bearer {token}", "Prefer": "count=exact", "Range": "0-0"}
        for t in tables:
            if t in SHARED:
                continue
            try:
                h, _ = call(f"/rest/v1/{t}?select=tenant_id&tenant_id=neq.{tenant}", U)
                n = (h.get("Content-Range") or "*/0").split("/")[-1]
                if n not in ("0", "*"):
                    leaks.append(f"{t} ({n} rows of other businesses)")
            except urllib.error.HTTPError:
                pass   # denied: good
        for t in user_tables:
            if t in SHARED:
                continue
            try:
                h, _ = call(f"/rest/v1/{t}?select=user_id&user_id=neq.{user['id']}", U)
                n = (h.get("Content-Range") or "*/0").split("/")[-1]
                if n not in ("0", "*"):
                    leaks.append(f"{t} ({n} rows of other users)")
            except urllib.error.HTTPError:
                pass
    finally:
        try:
            call(f"/rest/v1/profiles?id=eq.{user['id']}", S, "DELETE")
        finally:
            call(f"/auth/v1/admin/users/{user['id']}", S, "DELETE")
    print(f"cross-tenant check: {len(tables)} business tables and {len(user_tables)} per-login tables probed as a signed-in user of another business, {len(leaks)} leaking")
    for l in leaks:
        print(f"  LEAK {l}")
    return 1 if leaks else 0


if __name__ == "__main__":
    sys.exit(main())
