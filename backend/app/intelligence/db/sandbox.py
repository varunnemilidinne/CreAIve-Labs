"""In-memory database with PostgREST filter semantics, used to simulate a
generated configuration's workflows with the real capability code and zero
effect on production data (section 28)."""
from __future__ import annotations

import copy
import fnmatch
import json
import uuid
from datetime import datetime, timezone
from typing import Any

from .client import DBError


def _cell(row: dict, col: str) -> Any:
    if "->>" in col:
        base, key = col.split("->>", 1)
        return (row.get(base) or {}).get(key)
    return row.get(col)


def _cmp(op: str, cell: Any, val: str) -> bool:
    if op == "eq":
        return (str(cell).lower() == val.lower()) if isinstance(cell, bool) else str(cell) == val
    if op == "neq":
        return str(cell) != val
    if op == "in":
        return str(cell) in [x.strip().strip('"') for x in val.strip("()").split(",")]
    if op == "is":
        return cell is None if val == "null" else str(cell).lower() == val
    if op in ("gt", "gte", "lt", "lte"):
        if cell is None:
            return False
        a, b = str(cell), val
        try:
            a, b = float(a), float(b)  # type: ignore[assignment]
        except ValueError:
            pass
        return {"gt": a > b, "gte": a >= b, "lt": a < b, "lte": a <= b}[op]
    if op in ("ilike", "like"):
        return fnmatch.fnmatch(str(cell or "").lower() if op == "ilike" else str(cell or ""), val.replace("%", "*").lower() if op == "ilike" else val.replace("%", "*"))
    raise DBError(400, f"unsupported operator {op}")


def match(row: dict, filters: dict | None) -> bool:
    for col, expr in (filters or {}).items():
        if col in ("select", "order", "limit", "offset", "on_conflict"):
            continue
        if col == "or":
            parts = [p for p in expr.strip("()").split(",")]
            if not any(match(row, {p.split(".", 1)[0]: p.split(".", 1)[1]}) for p in parts):
                return False
            continue
        neg = expr.startswith("not.")
        body = expr[4:] if neg else expr
        op, _, val = body.partition(".")
        if _cmp(op, _cell(row, col), val) == neg:
            return False
    return True


class SandboxDatabase:
    def __init__(self, seed: dict[str, list[dict]] | None = None):
        self.tables: dict[str, list[dict]] = copy.deepcopy(seed or {})
        self.writes: list[tuple[str, str]] = []

    def _t(self, name: str) -> list[dict]:
        return self.tables.setdefault(name, [])

    async def select(self, table, columns="*", filters=None, order=None, limit=None, offset=None):
        rows = [r for r in self._t(table) if match(r, filters)]
        if order:
            for part in reversed(order.split(",")):
                col, _, direction = part.partition(".")
                rows.sort(key=lambda r: (r.get(col) is None, str(r.get(col))), reverse=direction.startswith("desc"))
        rows = rows[offset or 0:]
        if limit is not None:
            rows = rows[:limit]
        cols = None if columns == "*" else [c.strip() for c in columns.split(",")]
        return [copy.deepcopy({k: v for k, v in r.items() if cols is None or k in cols}) for r in rows]

    async def one(self, table, columns="*", filters=None):
        rows = await self.select(table, columns, filters, limit=1)
        return rows[0] if rows else None

    async def count(self, table, filters=None):
        return len([r for r in self._t(table) if match(r, filters)])

    async def insert(self, table, rows, returning=True):
        rows = rows if isinstance(rows, list) else [rows]
        out = []
        for r in rows:
            nr = {"id": str(uuid.uuid4()), "created_at": datetime.now(timezone.utc).isoformat(), **copy.deepcopy(r)}
            self._t(table).append(nr)
            out.append(copy.deepcopy(nr))
            self.writes.append(("insert", table))
        return out if returning else []

    async def upsert(self, table, rows, on_conflict, returning=False):
        rows = rows if isinstance(rows, list) else [rows]
        keys = on_conflict.split(",")
        out = []
        for r in rows:
            ex = next((x for x in self._t(table) if all(str(x.get(k)) == str(r.get(k)) for k in keys)), None)
            if ex:
                ex.update(copy.deepcopy(r))
                out.append(copy.deepcopy(ex))
            else:
                out += await self.insert(table, r)
            self.writes.append(("upsert", table))
        return out if returning else []

    async def update(self, table, patch, filters, returning=True):
        out = []
        for r in self._t(table):
            if match(r, filters):
                r.update(copy.deepcopy(patch))
                out.append(copy.deepcopy(r))
        self.writes.append(("update", table))
        return out if returning else []

    async def delete(self, table, filters):
        self.tables[table] = [r for r in self._t(table) if not match(r, filters)]
        self.writes.append(("delete", table))

    async def rpc(self, fn, args=None):
        if fn == "ai_record_usage":
            return None
        raise DBError(404, f"rpc {fn} is not available in the sandbox", fn)

    async def sql(self, query, *args):
        return None

    async def aclose(self):
        return None
