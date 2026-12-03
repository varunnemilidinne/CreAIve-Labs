"""Gateway, model routing, cascade, budgets, tracing, flags, caching."""
from __future__ import annotations

import pytest
from fastapi.testclient import TestClient

from backend.app.intelligence import flags
from backend.app.intelligence.budgets import budget
from backend.app.intelligence.caching.store import cache_key
from backend.app.intelligence.models.types import ModelRequest, ProviderError
from backend.app.intelligence.observability.context import RequestContext
from backend.app.intelligence.router.model_router import TaskClass, plan
from backend.app.intelligence.runtime import ValidationFailed, runtime

from .conftest import FakeProvider, text_response

REQ = ModelRequest(messages=[{"role": "user", "content": "hi"}], max_tokens=50)


async def test_route_small_task_uses_small_tier(anthropic_fake, ctx):
    p = await plan(TaskClass.SIMPLE_ACTION, ctx)
    assert p.tier == "small" and p.primary == "claude-haiku-4-5-20251001"
    assert p.escalation_chain == ["claude-sonnet-4-6", "claude-opus-4-7"]


async def test_route_upfront_escalation_on_signal_not_length(anthropic_fake, ctx):
    p = await plan(TaskClass.PLANNING, ctx, signals=["novel_industry"])
    assert p.tier == "large" and "novel_industry" in p.reasons[0]
    p2 = await plan(TaskClass.PLANNING, ctx, signals=["retrieval_conflict"])
    assert p2.tier == "medium"  # failure-only signal does not start higher


async def test_route_hint_model_alias_and_flag_override(anthropic_fake, fake_db, ctx):
    p = await plan(TaskClass.PASSTHROUGH, ctx, hint_model="claude-4.5-haiku", allow_escalation=False)
    assert p.primary == "claude-haiku-4-5-20251001" and p.escalation_chain == []
    fake_db.tables["ai_feature_flags"] = [{"key": "model.override.claude-sonnet-4-6", "mode": "full",
                                           "variant": {"model": "claude-sonnet-5"}, "tenant_ids": [], "percent": 0}]
    flags.reset_cache()
    p = await plan(TaskClass.PASSTHROUGH, ctx, hint_model="claude-sonnet-4-6")
    assert p.primary == "claude-sonnet-5"


async def test_retry_then_success_records_retry(anthropic_fake, ctx):
    anthropic_fake.script = [ProviderError("anthropic", "overloaded", 529, True, "overloaded"),
                             text_response("anthropic", "claude-haiku-4-5-20251001", "done")]
    async with runtime.traced(ctx, "t") as rec:
        route = await plan(TaskClass.SIMPLE_ACTION, ctx)
        resp = await runtime.call_model(ctx, rec, route, REQ)
    assert resp.text == "done" and rec.retries == 1 and rec.fallbacks == 0


async def test_provider_outage_falls_back_to_other_provider(anthropic_fake, ctx):
    from backend.app.intelligence.models import providers as prov
    openai = FakeProvider("openai", [text_response("openai", "gpt-4.1-mini", "from openai")])
    prov.set_provider("openai", openai)
    anthropic_fake.script = [ProviderError("anthropic", "down", None, True, "unavailable")] * 2
    async with runtime.traced(ctx, "t") as rec:
        route = await plan(TaskClass.SIMPLE_ACTION, ctx)
        assert route.fallbacks[route.primary] == ["gpt-4.1-mini"]
        resp = await runtime.call_model(ctx, rec, route, REQ)
    assert resp.text == "from openai" and rec.fallbacks == 1


async def test_invalid_request_is_not_retried_elsewhere(anthropic_fake, ctx):
    anthropic_fake.script = [ProviderError("anthropic", "bad", 400, False, "invalid")]
    with pytest.raises(ProviderError):
        async with runtime.traced(ctx, "t") as rec:
            await runtime.call_model(ctx, rec, await plan(TaskClass.SIMPLE_ACTION, ctx), REQ)
    assert len(anthropic_fake.requests) == 1


async def test_validation_repair_then_escalation(anthropic_fake, ctx):
    bad = text_response("anthropic", "m", "bad")
    good = text_response("anthropic", "m", "good")
    anthropic_fake.script = [bad, bad, good]  # small: first + repair fail -> escalate to medium
    def validate(r):
        return (r.text == "good", "must say good")
    async with runtime.traced(ctx, "t") as rec:
        resp = await runtime.call_model(ctx, rec, await plan(TaskClass.SIMPLE_ACTION, ctx), REQ, validate=validate)
    assert resp.text == "good" and rec.escalations == 1 and rec.retries == 1
    assert [m for m, _ in anthropic_fake.requests] == ["claude-haiku-4-5-20251001"] * 2 + ["claude-sonnet-4-6"]


async def test_validation_failure_everywhere_raises(anthropic_fake, ctx):
    anthropic_fake.script = [text_response("anthropic", "m", "bad")] * 10
    with pytest.raises(ValidationFailed):
        async with runtime.traced(ctx, "t") as rec:
            await runtime.call_model(ctx, rec, await plan(TaskClass.SIMPLE_ACTION, ctx), REQ, validate=lambda r: (False, "no"))


async def test_budget_blocks_before_calling_model(anthropic_fake, fake_db, ctx):
    fake_db.tables["ai_budgets"] = [{"tenant_id": ctx.tenant_id, "daily_token_limit": 10, "daily_cost_limit_usd": 1}]
    with pytest.raises(budget.BudgetExceeded):
        async with runtime.traced(ctx, "t") as rec:
            await runtime.call_model(ctx, rec, await plan(TaskClass.SIMPLE_ACTION, ctx), REQ)
    assert anthropic_fake.requests == []
    assert fake_db.tables["ai_traces"][0]["status"] == "rejected"


async def test_trace_records_usage_cost_and_spans(anthropic_fake, fake_db, ctx):
    anthropic_fake.script = [text_response("anthropic", "claude-haiku-4-5-20251001", "x", inp=1000, out=200)]
    async with runtime.traced(ctx, "t", "SIMPLE_ACTION") as rec:
        await runtime.call_model(ctx, rec, await plan(TaskClass.SIMPLE_ACTION, ctx), REQ)
    t = fake_db.tables["ai_traces"][0]
    assert t["input_tokens"] == 1000 and t["output_tokens"] == 200 and t["status"] == "success"
    assert t["cost_usd"] == pytest.approx((1000 * 1 + 200 * 5) / 1e6)
    spans = fake_db.tables["ai_spans"]
    assert {s["kind"] for s in spans} >= {"request", "model"} and all(s["trace_id"] == t["trace_id"] for s in spans)
    assert any(c[0] == "rpc" and c[1] == "ai_record_usage" for c in fake_db.calls)


def test_flags_modes():
    ctx = RequestContext(auth_kind="user", feature="f", tenant_id="t1")
    assert flags.evaluate({"key": "k", "mode": "full"}, ctx)
    assert not flags.evaluate({"key": "k", "mode": "off"}, ctx)
    assert flags.evaluate({"key": "k", "mode": "tenants", "tenant_ids": ["t1"]}, ctx)
    assert not flags.evaluate({"key": "k", "mode": "internal", "tenant_ids": []}, ctx)
    assert flags.evaluate({"key": "k", "mode": "internal"}, ctx.child(is_admin=True))
    on = sum(flags.evaluate({"key": "k", "mode": "percent", "percent": 30}, ctx.child(tenant_id=f"t{i}")) for i in range(1000))
    assert 230 < on < 370
    assert flags.evaluate({"key": "k", "mode": "percent", "percent": 30}, ctx) == flags.evaluate({"key": "k", "mode": "percent", "percent": 30}, ctx)


def test_cache_keys_isolate_tenants_permissions_and_versions():
    base = dict(scope="rag", parts={"q": "hours"}, knowledge_version=1)
    a = cache_key("retrieval", tenant_id="t1", permissions=frozenset({"x"}), **base)
    assert a != cache_key("retrieval", tenant_id="t2", permissions=frozenset({"x"}), **base)
    assert a != cache_key("retrieval", tenant_id="t1", permissions=frozenset({"y"}), **base)
    assert a != cache_key("retrieval", tenant_id="t1", permissions=frozenset({"x"}), **{**base, "knowledge_version": 2})


def test_gateway_requires_auth_and_accepts_service_token(anthropic_fake):
    from backend.app.main import app
    c = TestClient(app)
    assert c.post("/api/intelligence/v1/messages", json={"feature": "f", "messages": []}).status_code == 401
    assert c.post("/api/intelligence/v1/messages", json={"feature": "f", "messages": []},
                  headers={"x-intelligence-token": "wrong"}).status_code == 401
    anthropic_fake.script = [text_response("anthropic", "claude-haiku-4-5-20251001", "hello")]
    r = c.post("/api/intelligence/v1/messages",
               json={"feature": "unit", "model": "claude-haiku-4-5-20251001", "max_tokens": 20,
                     "messages": [{"role": "user", "content": "hi"}]},
               headers={"x-intelligence-token": "test-service-token", "x-tenant-id": "t-1"})
    assert r.status_code == 200, r.text
    body = r.json()
    assert body["content"][0]["text"] == "hello" and body["type"] == "message"
    assert len(body["_intelligence"]["trace_id"]) == 32


async def test_spend_alert_is_sent_once_per_day(fake_db, monkeypatch):
    from backend.app.intelligence.budgets import budget
    from backend.app.intelligence.observability import alerts
    sent = []

    async def fake_send(key, subject, body):
        sent.append(key)
        return True
    monkeypatch.setenv("AI_SPEND_ALERT_USD", "5")
    alerts._sent.clear()
    monkeypatch.setattr(alerts, "once_per_day", fake_send)
    await budget._spend_alerts(4.0, 150)
    assert sent == []
    await budget._spend_alerts(6.0, 150)
    assert sent == ["ai_spend_warn"]
    await budget._spend_alerts(130.0, 150)
    assert "ai_spend_80" in sent and "ai_spend_cap" not in sent
