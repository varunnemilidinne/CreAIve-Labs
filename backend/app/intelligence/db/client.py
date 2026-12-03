"""Database access for the runtime.

Two interchangeable backends:
  * PostgREST (Supabase REST, service key)  — always available
  * asyncpg (direct Postgres)                — when DATABASE_URL is set

All runtime tables are server-only (RLS on, anon/authenticated revoked), so the
service key is the only path in. Filters use PostgREST operator syntax
("eq.value", "in.(a,b)", "gte.2026-01-01"), which the asyncpg backend does not
need: callers that require raw SQL use `sql()` and fall back to an RPC.
"""
from __future__ import annotations

import json
from typing import Any, Iterable, Mapping

import httpx

from ..config import settings


class DBError(RuntimeError):
    def __init__(self, status: int, message: str, table: str = ""):
        super().__init__(f"{table} {status}: {message}".strip())
        self.status = status
        self.table = table
        self.message = message

    @property
    def missing_table(self) -> bool:
        return self.status in (404, 400) and ("PGRST205" in self.message or "does not exist" in self.message or "schema cache" in self.message)


class Database:
    def __init__(self, base_url: str | None = None, service_key: str | None = None, transport: httpx.AsyncBaseTransport | None = None):
        s = settings()
        self.base = (base_url or s.supabase_url).rstrip("/")
        self.key = service_key or s.supabase_service_key
        self._transport = transport
        self._client: httpx.AsyncClient | None = None
        self._pg = None

    # -- plumbing -----------------------------------------------------------
    @property
    def client(self) -> httpx.AsyncClient:
        if self._client is None or self._client.is_closed:
            self._client = httpx.AsyncClient(
                base_url=f"{self.base}/rest/v1",
                headers={"apikey": self.key, "Authorization": f"Bearer {self.key}", "Content-Type": "application/json"},
                timeout=httpx.Timeout(20.0, connect=5.0),
                transport=self._transport,
            )
        return self._client

    async def aclose(self) -> None:
        if self._client is not None:
            await self._client.aclose()
        if self._pg is not None:
            await self._pg.close()

    @staticmethod
    def _raise(r: httpx.Response, table: str) -> None:
        if r.status_code >= 400:
            raise DBError(r.status_code, r.text[:800], table)

    # -- CRUD ---------------------------------------------------------------
    async def select(self, table: str, columns: str = "*", filters: Mapping[str, str] | None = None,
                     order: str | None = None, limit: int | None = None, offset: int | None = None) -> list[dict]:
        params: dict[str, Any] = {"select": columns, **(filters or {})}
        if order:
            params["order"] = order
        if limit is not None:
            params["limit"] = str(limit)
        if offset:
            params["offset"] = str(offset)
        r = await self.client.get(f"/{table}", params=params)
        self._raise(r, table)
        return r.json()

    async def one(self, table: str, columns: str = "*", filters: Mapping[str, str] | None = None) -> dict | None:
        rows = await self.select(table, columns, filters, limit=1)
        return rows[0] if rows else None

    async def count(self, table: str, filters: Mapping[str, str] | None = None) -> int:
        r = await self.client.get(f"/{table}", params={"select": "*", **(filters or {})},
                                  headers={"Prefer": "count=exact", "Range": "0-0"})
        self._raise(r, table)
        cr = r.headers.get("content-range", "*/0")
        return int(cr.split("/")[-1]) if cr.split("/")[-1].isdigit() else 0

    async def insert(self, table: str, rows: dict | Iterable[dict], returning: bool = True) -> list[dict]:
        body = rows if isinstance(rows, list) else ([rows] if isinstance(rows, dict) else list(rows))
        r = await self.client.post(f"/{table}", content=json.dumps(body, default=str),
                                   headers={"Prefer": "return=representation" if returning else "return=minimal"})
        self._raise(r, table)
        return r.json() if returning and r.content else []

    async def upsert(self, table: str, rows: dict | list[dict], on_conflict: str, returning: bool = False) -> list[dict]:
        body = rows if isinstance(rows, list) else [rows]
        r = await self.client.post(f"/{table}", params={"on_conflict": on_conflict}, content=json.dumps(body, default=str),
                                   headers={"Prefer": ("return=representation" if returning else "return=minimal") + ",resolution=merge-duplicates"})
        self._raise(r, table)
        return r.json() if returning and r.content else []

    async def update(self, table: str, patch: dict, filters: Mapping[str, str], returning: bool = True) -> list[dict]:
        if not filters:
            raise ValueError("update without filters is not allowed")
        r = await self.client.patch(f"/{table}", params=dict(filters), content=json.dumps(patch, default=str),
                                    headers={"Prefer": "return=representation" if returning else "return=minimal"})
        self._raise(r, table)
        return r.json() if returning and r.content else []

    async def delete(self, table: str, filters: Mapping[str, str]) -> None:
        if not filters:
            raise ValueError("delete without filters is not allowed")
        r = await self.client.delete(f"/{table}", params=dict(filters))
        self._raise(r, table)

    async def rpc(self, fn: str, args: dict | None = None) -> Any:
        r = await self.client.post(f"/rpc/{fn}", content=json.dumps(args or {}, default=str))
        self._raise(r, f"rpc:{fn}")
        return r.json() if r.content else None

    # -- direct SQL (optional) ---------------------------------------------
    async def sql(self, query: str, *args: Any) -> list[dict] | None:
        """Raw SQL when DATABASE_URL is configured; None otherwise (caller uses an RPC)."""
        if not settings().database_url:
            return None
        if self._pg is None:
            import asyncpg  # imported lazily: optional backend
            self._pg = await asyncpg.create_pool(settings().database_url, min_size=0, max_size=4, command_timeout=20)
        async with self._pg.acquire() as conn:
            rows = await conn.fetch(query, *args)
            return [dict(r) for r in rows]


_db: Database | None = None
_override: "contextvars.ContextVar[object | None]" = __import__("contextvars").ContextVar("creaive_db_override", default=None)


def db() -> Database:
    """The active database: a per-task override (simulation sandbox) or the real one."""
    o = _override.get()
    if o is not None:
        return o  # type: ignore[return-value]
    global _db
    if _db is None:
        _db = Database()
    return _db


def use(database) -> "contextvars.Token":
    """Route db() calls in this task (and its children) to `database`."""
    return _override.set(database)


def release(token) -> None:
    _override.reset(token)


def set_db(instance: Database) -> None:
    """Tests inject a Database bound to a mock transport."""
    global _db
    _db = instance


def in_list(values: Iterable[Any]) -> str:
    vals = ",".join(json.dumps(str(v)) for v in values)
    return f"in.({vals})"
