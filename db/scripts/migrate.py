"""Apply database migrations in order through the Supabase Management API.

  python db/scripts/migrate.py            apply pending migrations
  python db/scripts/migrate.py --status   list applied and pending
  python db/scripts/migrate.py --rollback 0003   run down file for 0003

Env: SUPABASE_ACCESS_TOKEN, SUPABASE_PROJECT_REF.
Each migration runs in one transaction together with its ledger row, so a
failure leaves the database unchanged.
"""
from __future__ import annotations

import hashlib
import json
import os
import pathlib
import sys
import urllib.error
import urllib.request

ROOT = pathlib.Path(__file__).resolve().parents[1] / "migrations"


def env(name: str) -> str:
    v = (os.environ.get(name) or "").replace("\\n", "").strip()
    if not v:
        sys.exit(f"missing env {name}")
    return v


def query(sql: str):
    req = urllib.request.Request(
        f"https://api.supabase.com/v1/projects/{env('SUPABASE_PROJECT_REF')}/database/query",
        data=json.dumps({"query": sql}).encode(), method="POST",
        headers={"Authorization": f"Bearer {env('SUPABASE_ACCESS_TOKEN')}", "Content-Type": "application/json",
                 "User-Agent": "creaive-migrate/1"})
    try:
        with urllib.request.urlopen(req, timeout=120) as r:
            body = r.read().decode()
            return json.loads(body) if body else []
    except urllib.error.HTTPError as e:
        raise SystemExit(f"SQL failed ({e.code}): {e.read().decode()[:2000]}")


def migrations():
    out = []
    for p in sorted(ROOT.glob("[0-9][0-9][0-9][0-9]_*.sql")):
        version, name = p.stem.split("_", 1)
        text = p.read_text()
        out.append((version, name, text, hashlib.sha256(text.encode()).hexdigest()))
    return out


def applied() -> dict[str, str]:
    query("create table if not exists public.schema_migrations (version text primary key, name text not null, "
          "checksum text not null, applied_at timestamptz not null default now()); "
          "alter table public.schema_migrations enable row level security; "
          "revoke all on public.schema_migrations from anon, authenticated;")
    return {r["version"]: r["checksum"] for r in query("select version, checksum from public.schema_migrations")}


def main():
    args = sys.argv[1:]
    if args[:1] == ["--rollback"]:
        v = args[1]
        down = next(ROOT.joinpath("down").glob(f"{v}_*.down.sql"), None)
        if not down:
            sys.exit(f"no down file for {v}")
        query("begin;\n" + down.read_text() + "\ncommit;")
        print(f"rolled back {v}")
        return
    done = applied()
    for version, name, text, checksum in migrations():
        if version in done:
            if done[version] != checksum:
                print(f"WARNING {version} changed after it was applied; write a new migration instead")
            if args[:1] == ["--status"]:
                print(f"applied  {version} {name}")
            continue
        if args[:1] == ["--status"]:
            print(f"pending  {version} {name}")
            continue
        ledger = (f"insert into public.schema_migrations (version, name, checksum) "
                  f"values ('{version}', '{name}', '{checksum}');")
        query("begin;\n" + text + "\n" + ledger + "\ncommit;\nnotify pgrst, 'reload schema';")
        print(f"applied  {version} {name}")


if __name__ == "__main__":
    main()
