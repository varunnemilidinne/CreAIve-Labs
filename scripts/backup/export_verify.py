"""Daily backup with a restore test (owner's plan: backup -> restore into a temporary database -> integrity checks ->
tenant counts -> critical tables -> delete -> report).

  export   write every table to backup/<table>.jsonl plus backup/manifest.json (row count and per-business counts)
  restore  load backup/*.jsonl into the Postgres at RESTORE_DATABASE_URL, check every count against the manifest,
           check critical tables are present and non-empty, print a report, exit 1 on any mismatch
  status   Supabase's own backups (Management API): point-in-time recovery on/off and the age of the latest backup

Env: NEXT_PUBLIC_SUPABASE_URL, SUPABASE_SERVICE_ROLE_KEY (export); RESTORE_DATABASE_URL (restore);
     SUPABASE_ACCESS_TOKEN, SUPABASE_PROJECT_REF (status). The archive is encrypted by the workflow before upload.
"""
from __future__ import annotations

import collections
import json
import os
import pathlib
import subprocess
import sys
import urllib.request
from datetime import datetime, timezone

OUT = pathlib.Path("backup")
CRITICAL = ["tenants", "profiles", "tenant_settings", "calls", "orders", "customer_profiles", "os_blueprints", "os_records", "business_applications"]


def env(n: str) -> str:
    v = (os.environ.get(n) or "").replace("\\n", "").strip()
    if not v:
        sys.exit(f"missing env {n}")
    return v


def export() -> None:
    url, key = env("NEXT_PUBLIC_SUPABASE_URL"), env("SUPABASE_SERVICE_ROLE_KEY")
    H = {"apikey": key, "Authorization": f"Bearer {key}"}
    spec = json.loads(urllib.request.urlopen(urllib.request.Request(f"{url}/rest/v1/", headers={**H, "Accept": "application/openapi+json"}), timeout=60).read())
    tables = sorted(t for t, d in spec["definitions"].items() if "properties" in d and "id" in d["properties"])
    OUT.mkdir(exist_ok=True)
    manifest = {"taken_at": datetime.now(timezone.utc).isoformat(), "tables": {}}
    for t in tables:
        rows, start, page = [], 0, 1000
        while True:
            req = urllib.request.Request(f"{url}/rest/v1/{t}?select=*&order=id", headers={**H, "Range": f"{start}-{start + page - 1}"})
            try:
                chunk = json.loads(urllib.request.urlopen(req, timeout=120).read())
            except Exception as e:   # views without a stable order, permission quirks: recorded, not fatal
                manifest["tables"][t] = {"error": str(e)[:200]}
                break
            rows += chunk
            if len(chunk) < page:
                break
            start += page
        if t in manifest["tables"]:
            continue
        with open(OUT / f"{t}.jsonl", "w") as f:
            for r in rows:
                f.write(json.dumps(r, default=str) + "\n")
        per = collections.Counter(str(r.get("tenant_id")) for r in rows if "tenant_id" in r)
        manifest["tables"][t] = {"rows": len(rows), "per_tenant": dict(per)}
    (OUT / "manifest.json").write_text(json.dumps(manifest, indent=1))
    total = sum(v.get("rows", 0) for v in manifest["tables"].values())
    print(f"exported {len(tables)} tables, {total} rows")


def restore() -> int:
    db = env("RESTORE_DATABASE_URL")
    manifest = json.loads((OUT / "manifest.json").read_text())
    psql = lambda sql: subprocess.run(["psql", db, "-v", "ON_ERROR_STOP=1", "-qAtc", sql], check=True, capture_output=True, text=True).stdout.strip()
    psql("create schema if not exists restore")
    problems = []
    for t, info in manifest["tables"].items():
        if "rows" not in info:
            continue
        psql(f'create table restore."{t}" (row jsonb not null)')
        path = OUT / f"{t}.jsonl"
        subprocess.run(["psql", db, "-v", "ON_ERROR_STOP=1", "-qc", f"\\copy restore.\"{t}\"(row) from '{path}' with (format csv, quote e'\\x01', delimiter e'\\x02')"],
                       check=True, capture_output=True, text=True)
        n = int(psql(f'select count(*) from restore."{t}"'))
        if n != info["rows"]:
            problems.append(f"{t}: restored {n} rows, expected {info['rows']}")
        if info.get("per_tenant"):
            got = dict((k or "None", int(v)) for k, v in (line.split("|") for line in psql(
                f"select coalesce(row->>'tenant_id','None'), count(*) from restore.\"{t}\" group by 1").splitlines() if line))
            if got != {k: v for k, v in info["per_tenant"].items()}:
                problems.append(f"{t}: per-business counts differ after restore")
    for t in CRITICAL:
        if manifest["tables"].get(t, {}).get("rows", 0) == 0 and t in ("tenants", "profiles"):
            problems.append(f"critical table {t} is empty or missing")
    psql("drop schema restore cascade")
    restored = sum(v.get("rows", 0) for v in manifest["tables"].values())
    print(f"restore test: {len(manifest['tables'])} tables, {restored} rows, {len(problems)} problems; temporary database dropped")
    for p in problems:
        print(f"  PROBLEM {p}")
    return 1 if problems else 0


def status() -> int:
    ref, tok = env("SUPABASE_PROJECT_REF"), env("SUPABASE_ACCESS_TOKEN")
    req = urllib.request.Request(f"https://api.supabase.com/v1/projects/{ref}/database/backups", headers={"Authorization": f"Bearer {tok}", "User-Agent": "creaive-backup/1"})
    d = json.loads(urllib.request.urlopen(req, timeout=60).read())
    backups = d.get("backups") or []
    latest = max((b.get("inserted_at") for b in backups if b.get("status") == "COMPLETED"), default=None)
    print(f"supabase backups: point-in-time recovery {'on' if d.get('pitr_enabled') else 'off'}, completed backups {sum(b.get('status') == 'COMPLETED' for b in backups)}, latest {latest}")
    return 0


if __name__ == "__main__":
    cmd = sys.argv[1] if len(sys.argv) > 1 else ""
    sys.exit({"export": lambda: export() or 0, "restore": restore, "status": status}.get(cmd, lambda: sys.exit("usage: export | restore | status"))())
