import os
import sys
import pathlib

ROOT = pathlib.Path(__file__).resolve().parents[3]
sys.path[:0] = [str(ROOT), str(ROOT / "services" / "chat")]
os.environ.setdefault("SITE_CHAT_TOKEN", "test-site-token")
os.environ.setdefault("CHAT_MCP_TOKEN", "test-mcp-token")
os.environ.setdefault("ANTHROPIC_API_KEY", "test")

import fakeredis.aioredis  # noqa: E402
import pytest  # noqa: E402
from langchain_core.messages import AIMessage  # noqa: E402

from creaive_chat import llm, state, store  # noqa: E402
from creaive_chat.tools import impl  # noqa: E402

REAL_PRODUCT_DOCS = impl.product_docs


class FakeModel:
    """Scripted LLM: each ainvoke pops the next list of tool calls."""

    def __init__(self, script):
        self.script, self.seen, self.tools = list(script), [], []

    def bind_tools(self, tools, tool_choice=None):
        self.tools.append([t["name"] for t in tools])
        return self

    async def ainvoke(self, messages):
        self.seen.append(messages)
        calls = self.script.pop(0)
        return AIMessage(content="", tool_calls=[{"name": n, "args": a, "id": f"t{i}"} for i, (n, a) in enumerate(calls)],
                         usage_metadata={"input_tokens": 900, "output_tokens": 60, "total_tokens": 960})


@pytest.fixture(autouse=True)
def env(monkeypatch):
    state.use_client(fakeredis.aioredis.FakeRedis(decode_responses=True))
    rows = {"messages": [], "sessions": [], "tools": [], "leads": [], "traces": []}

    async def add_message(row):
        rows["messages"].append(row)
        return f"00000000-0000-0000-0000-{len(rows['messages']):012d}"

    async def upsert_session(session_id, **f):
        rows["sessions"].append({"session_id": session_id, **f})

    async def add_tool_call(row):
        rows["tools"].append(row)

    async def create_lead(**kw):
        rows["leads"].append(kw)
        return "11111111-1111-1111-1111-111111111111"

    async def noop(*a, **k):
        rows["traces"].append(a or k)

    monkeypatch.setattr(store, "add_message", add_message)
    monkeypatch.setattr(store, "upsert_session", upsert_session)
    monkeypatch.setattr(store, "add_tool_call", add_tool_call)
    monkeypatch.setattr(store, "create_lead", create_lead)
    monkeypatch.setattr(store, "record_trace", noop)
    monkeypatch.setattr(store, "set_intent", noop)
    monkeypatch.setattr(store, "set_feedback", noop)

    async def docs(query, k=3):
        return [{"id": "doc:phone", "title": "Module: AI phone calls", "text": "The phone agent answers calls.", "url": "https://www.creaivelabs.com"}]

    monkeypatch.setattr(impl, "product_docs", docs)
    return rows


@pytest.fixture
def fake_model(monkeypatch):
    def install(script):
        m = FakeModel(script)
        monkeypatch.setattr(llm, "model", lambda name=None: m)
        return m
    return install
