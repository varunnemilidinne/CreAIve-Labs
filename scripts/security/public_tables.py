"""Fails if any table or view returns rows to the public key without a login (tenant data must need a session).

Uses the same key that ships in the website and app. Lists every table from the database API description,
asks each for one row with the public key, and exits 1 naming any that answer.
  NEXT_PUBLIC_SUPABASE_URL, NEXT_PUBLIC_SUPABASE_ANON_KEY, SUPABASE_SERVICE_ROLE_KEY (only to list table names)
"""
from __future__ import annotations

import json
import os
import sys
import urllib.error
import urllib.request

# Public on purpose (no customer or business data). Add a table here only with a reason.
ALLOWED: dict[str, str] = {}


def env(name: str) -> str:
    v = (os.environ.get(name) or "").replace("\\n", "").strip()
    if not v:
        sys.exit(f"missing env {name}")
    return v


def main() -> int:
    url, key = env("NEXT_PUBLIC_SUPABASE_URL"), env("NEXT_PUBLIC_SUPABASE_ANON_KEY")
    head = {"apikey": key, "Authorization": f"Bearer {key}"}
    svc = env("SUPABASE_SERVICE_ROLE_KEY")   # the table list is not visible to the public key; every probe below uses the public key
    spec = json.loads(urllib.request.urlopen(urllib.request.Request(f"{url}/rest/v1/", headers={"apikey": svc, "Authorization": f"Bearer {svc}",
                                                                                              "Accept": "application/openapi+json"}), timeout=30).read())
    tables = sorted(t for t, d in (spec.get("definitions") or {}).items() if "properties" in d)
    exposed = []
    for t in tables:
        req = urllib.request.Request(f"{url}/rest/v1/{t}?select=*", headers={**head, "Prefer": "count=exact", "Range": "0-0"})
        try:
            with urllib.request.urlopen(req, timeout=30) as r:
                total = (r.headers.get("Content-Range") or "*/0").split("/")[-1]
            if total not in ("0", "*") and t not in ALLOWED:
                exposed.append(f"{t} ({total} rows)")
        except urllib.error.HTTPError:
            pass   # denied: good
    print(f"public-key check: {len(tables)} tables probed with the public key, {len(exposed)} returning rows")
    for e in exposed:
        print(f"  EXPOSED {e}")
    return 1 if exposed else 0


if __name__ == "__main__":
    sys.exit(main())
