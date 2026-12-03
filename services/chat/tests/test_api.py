import json

import httpx
import pytest

from creaive_chat import state
from creaive_chat.app import app

H = {"x-site-token": "test-site-token"}


def client():
    return httpx.AsyncClient(transport=httpx.ASGITransport(app=app), base_url="http://t")


def events(text):
    return [json.loads(line[6:]) for line in text.splitlines() if line.startswith("data: ")]


async def test_requires_token():
    async with client() as c:
        r = await c.post("/v1/chat", json={"session_id": "sess-api-0001", "message": "hi"})
    assert r.status_code == 401


async def test_rejects_bad_input():
    async with client() as c:
        r = await c.post("/v1/chat", headers=H, json={"session_id": "bad id!", "message": "hi"})
    assert r.status_code == 422


async def test_stream_order_and_persistence(fake_model, env):
    fake_model([[("respond", {"decision": "ANSWER", "reply": "Yes, the phone agent answers every call day and night.",
                              "sources": ["fact:phone_agent"], "cta": "none", "intent": "product"})]])
    async with client() as c:
        r = await c.post("/v1/chat/stream", headers=H, json={"session_id": "sess-api-0002", "message": "Does it answer calls?", "ip": "1.2.3.4"})
    ev = events(r.text)
    kinds = [e["type"] for e in ev]
    assert kinds[0] == "stage" and "delta" in kinds and kinds[-1] == "done"
    assert kinds.index("delta") > max(i for i, k in enumerate(kinds) if k == "stage")
    done = ev[-1]
    assert done["decision"] == "ANSWER" and done["sources"][0]["id"] == "fact:phone_agent" and done["ttft_ms"] is not None
    assistant = [m for m in env["messages"] if m["role"] == "assistant"][0]
    assert assistant["intent"] == "product" and assistant["prompt_version"] and assistant["timings"].get("llm") is not None
    async with client() as c:
        hist = (await c.get("/v1/chat/session/sess-api-0002", headers=H)).json()
    assert len(hist["messages"]) == 2   # conversation recovery


async def test_second_turn_uses_server_history(fake_model):
    m = fake_model([[("respond", {"decision": "ASK_CLARIFICATION", "reply": "What kind of business do you run?", "sources": [], "cta": "none", "intent": "general"})],
                    [("respond", {"decision": "ANSWER", "reply": "Great, bakeries get the restaurant dashboard.", "sources": ["fact:trades_dedicated"], "cta": "signup", "intent": "trade_fit"})]])
    async with client() as c:
        await c.post("/v1/chat", headers=H, json={"session_id": "sess-api-0003", "message": "hey there"})
        r = await c.post("/v1/chat", headers=H, json={"session_id": "sess-api-0003", "message": "I own a bakery, does it fit?"})
    assert r.json()["cta"] == "signup"
    assert "VISITOR: hey there" in m.seen[-1][1].content


async def test_rate_limit_per_ip(fake_model, monkeypatch):
    from creaive_chat import state as st
    monkeypatch.setattr(st, "MAX_IP_PER_HOUR", 1)
    fake_model([[("respond", {"decision": "ANSWER", "reply": "Hi, how can I help?", "sources": [], "cta": "none", "intent": "general"})]])
    async with client() as c:
        await c.post("/v1/chat", headers=H, json={"session_id": "sess-api-0004", "message": "hello", "ip": "9.9.9.9"})
        r = await c.post("/v1/chat", headers=H, json={"session_id": "sess-api-0005", "message": "hello", "ip": "9.9.9.9"})
    assert "chat limit" in r.json()["reply"]


async def test_cost_cap(fake_model):
    await state.add_spend(100.0)
    fake_model([])
    async with client() as c:
        r = await c.post("/v1/chat", headers=H, json={"session_id": "sess-api-0006", "message": "hello"})
    assert "chat limit" in r.json()["reply"]


async def test_concurrent_turn_is_rejected():
    async with state.session_lock("sess-api-0007"):
        async with client() as c:
            r = await c.post("/v1/chat", headers=H, json={"session_id": "sess-api-0007", "message": "hello"})
    assert r.status_code == 409


async def test_model_failure_falls_back(monkeypatch):
    from creaive_chat import llm

    class Boom:
        def bind_tools(self, *a, **k):
            return self

        async def ainvoke(self, *a):
            raise RuntimeError("provider down")
    monkeypatch.setattr(llm, "model", lambda name=None: Boom())
    async with client() as c:
        r = await c.post("/v1/chat", headers=H, json={"session_id": "sess-api-0008", "message": "Does it do SMS?"})
    assert "hello@creaivelabs.com" in r.json()["reply"]


async def test_mcp_requires_token():
    async with client() as c:
        r = await c.post("/mcp/", json={})
    assert r.status_code == 401


async def test_demo_flow_keeps_booking_tool_across_three_turns(fake_model):
    r = lambda text: [("respond", {"decision": "ASK_CLARIFICATION", "reply": text, "sources": [], "cta": "none", "intent": "sales"})]
    m = fake_model([r("Sure, what's your email?"), r("Shall I book it for kim@kb.com?"), r("Starting it now.")])
    async with client() as c:
        for msg in ["I'd like a demo", "it's kim@kb.com", "yes please"]:
            await c.post("/v1/chat", headers=H, json={"session_id": "sess-api-demo1", "message": msg})
    assert "sales__book_demo" in m.tools[-1]
