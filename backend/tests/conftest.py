"""Test harness: in-memory database and scriptable model providers.

Nothing in the test suite touches production or spends tokens.
"""
from __future__ import annotations

import copy
import json
import os
import sys
import uuid
from datetime import datetime, timezone

import pytest

ROOT = os.path.dirname(os.path.dirname(os.path.dirname(os.path.abspath(__file__))))
sys.path.insert(0, ROOT)
os.environ.setdefault("NEXT_PUBLIC_SUPABASE_URL", "https://test.supabase.co")
os.environ.setdefault("SUPABASE_SERVICE_ROLE_KEY", "test-service-key")
os.environ.setdefault("INTELLIGENCE_SERVICE_TOKEN", "test-service-token")
os.environ.setdefault("CRON_SECRET", "test-cron")

from backend.app.intelligence.db import client as dbmod  # noqa: E402
from backend.app.intelligence.db.client import DBError  # noqa: E402
from backend.app.intelligence.models import providers as provmod  # noqa: E402
from backend.app.intelligence.models.base import ModelProvider  # noqa: E402
from backend.app.intelligence.models.types import ModelRequest, ModelResponse, ProviderError, Usage  # noqa: E402


from backend.app.intelligence.db.sandbox import SandboxDatabase, match as _match  # noqa: E402


class FakeDB(SandboxDatabase):
    """Production sandbox semantics plus call logging, injectable RPCs and missing tables."""

    def __init__(self):
        super().__init__()
        self.rpcs: dict[str, callable] = {}
        self.missing: set[str] = set()
        self.calls: list[tuple] = []

    def _t(self, name: str) -> list[dict]:
        if name in self.missing:
            raise DBError(404, "PGRST205 relation does not exist", name)
        return super()._t(name)

    async def select(self, table, columns="*", filters=None, order=None, limit=None, offset=None):
        self.calls.append(("select", table, filters))
        return await super().select(table, columns, filters, order, limit, offset)

    async def insert(self, table, rows, returning=True):
        self.calls.append(("insert", table, rows))
        return await super().insert(table, rows, returning)

    async def upsert(self, table, rows, on_conflict, returning=False):
        self.calls.append(("upsert", table, rows))
        return await super().upsert(table, rows, on_conflict, returning)

    async def update(self, table, patch, filters, returning=True):
        self.calls.append(("update", table, filters))
        return await super().update(table, patch, filters, returning)

    async def rpc(self, fn, args=None):
        self.calls.append(("rpc", fn, args))
        if fn in self.rpcs:
            res = self.rpcs[fn](self, args or {})
            return await res if hasattr(res, "__await__") else res
        if fn == "ai_record_usage":
            return None
        if fn == "ai_usage_today_total":
            return [{"tokens": 0, "cost_usd": 0, "requests": 0}]
        if fn == "wf_lease_next":
            due = [r for r in self._t("wf_runs") if r["status"] in ("pending", "running", "waiting")
                   and str(r.get("next_run_at", "")) <= datetime.now(timezone.utc).isoformat() and not r.get("lease_owner")]
            if not due:
                return []
            due[0].update({"lease_owner": args["p_owner"], "status": "running" if due[0]["status"] == "pending" else due[0]["status"]})
            return [copy.deepcopy(due[0])]
        raise DBError(404, f"PGRST202 function {fn} not found", fn)


class FakeProvider(ModelProvider):
    """Returns scripted responses in order; entries may be ModelResponse,
    ProviderError (raised), or a callable(model, request) -> ModelResponse."""

    def __init__(self, name: str, script: list | None = None, available: bool = True):
        self.name = name
        self.script = list(script or [])
        self._available = available
        self.requests: list[tuple[str, ModelRequest]] = []

    @property
    def available(self) -> bool:
        return self._available

    async def generate(self, model, request):
        self.requests.append((model, request))
        if not self.script:
            return text_response(self.name, model, "ok")
        item = self.script.pop(0)
        if isinstance(item, Exception):
            raise item
        if callable(item):
            return item(model, request)
        return item

    async def embed(self, texts, dimensions=384):
        return [[(hash(t) % 100) / 100.0] * dimensions for t in texts]


def text_response(provider: str, model: str, text: str, inp: int = 100, out: int = 20, structured=None) -> ModelResponse:
    return ModelResponse(id="msg_test", provider=provider, model=model, content=[{"type": "text", "text": text}],
                         stop_reason="end_turn", usage=Usage(input_tokens=inp, output_tokens=out), structured=structured)


def tool_response(provider: str, model: str, name: str, args: dict, tool_id: str = "tu_1") -> ModelResponse:
    return ModelResponse(id="msg_tool", provider=provider, model=model,
                         content=[{"type": "tool_use", "id": tool_id, "name": name, "input": args}],
                         stop_reason="tool_use", usage=Usage(input_tokens=120, output_tokens=30))


@pytest.fixture
def fake_db():
    fdb = FakeDB()
    dbmod.set_db(fdb)
    from backend.app.intelligence import flags
    from backend.app.intelligence.budgets import budget
    from backend.app.intelligence.caching import store
    flags.reset_cache()
    budget._usage_cache.clear()
    budget._limit_cache.clear()
    budget._platform_cache = None
    store.l1.clear()
    yield fdb
    dbmod.set_db(dbmod.Database())


@pytest.fixture
def anthropic_fake(fake_db):
    p = FakeProvider("anthropic")
    provmod.providers()
    provmod.set_provider("anthropic", p)
    provmod.set_provider("openai", FakeProvider("openai", available=False))
    provmod.set_provider("gemini", FakeProvider("gemini", available=False))
    from backend.app.intelligence.runtime import breaker
    breaker.failures.clear()
    breaker.open_until.clear()
    yield p
    provmod._providers.clear()


@pytest.fixture
def ctx():
    from backend.app.intelligence.observability.context import RequestContext
    return RequestContext(auth_kind="service", feature="test", tenant_id="11111111-1111-1111-1111-111111111111",
                          user_id="22222222-2222-2222-2222-222222222222", permissions=frozenset({"*"}))
