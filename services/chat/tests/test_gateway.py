import pytest

from creaive_chat.state import Session
from creaive_chat.tools import gateway
from creaive_chat.tools.gateway import CHAT_PERMISSIONS, MCP_READ_PERMISSIONS, VisitContext


def vc(allowed=("pricing.lookup", "sales.create_lead", "sales.book_demo", "trade.lookup"), perms=CHAT_PERMISSIONS, said=""):
    s = Session(session_id="sess-test-0001", history=[{"role": "user", "content": said}] if said else [])
    return VisitContext(session=s, allowed=allowed, permissions=perms)


async def test_denied_when_intent_does_not_allow_tool(env):
    r = await gateway.call("support.route", {"issue": "login"}, vc())
    assert r["status"] == "denied" and env["tools"][0]["status"] == "denied"


async def test_permission_denied_for_mcp_caller():
    r = await gateway.call("sales.create_lead", {"email": "a@b.co"}, vc(perms=MCP_READ_PERMISSIONS))
    assert r["status"] == "denied"


async def test_invalid_arguments():
    r = await gateway.call("trade.lookup", {"trade": ""}, vc())
    assert r["status"] == "invalid"


async def test_lead_needs_contact_the_visitor_typed(env):
    r = await gateway.call("sales.create_lead", {"email": "invented@x.com"}, vc(said="tell me more"))
    assert r["status"] == "invalid" and not env["leads"]
    v = vc(said="sure, I'm Sam, sam@plumbco.com")
    ok = await gateway.call("sales.create_lead", {"email": "sam@plumbco.com", "name": "Sam"}, v)
    again = await gateway.call("sales.create_lead", {"email": "sam@plumbco.com", "name": "Sam"}, v)
    assert ok["status"] == "ok" and again["status"] == "duplicate" and len(env["leads"]) == 1


async def test_demo_needs_confirmation(monkeypatch):
    from creaive_chat import workflows
    started = []

    async def fake_start(req):
        started.append(req)
        return f"demo-{req.session_id}"
    monkeypatch.setattr(workflows, "start_demo", fake_start)
    v = vc(said="book me, jo@cafe.com")
    r = await gateway.call("sales.book_demo", {"email": "jo@cafe.com"}, v)
    assert r["status"] == "needs_confirmation" and not started
    r = await gateway.call("sales.book_demo", {"email": "jo@cafe.com", "confirmed": True}, v)
    assert r["status"] == "ok" and "cal.com/creaivelabs" in r["booking_url"] and len(started) == 1


async def test_trade_lookup_consults_and_records_evidence(monkeypatch):
    from creaive_chat import consult as cons

    async def fake_consult(desc):
        return {"classification": {"trade": "plumbing_service", "confidence": "high", "candidates": []},
                "matches": [{"need": "missed emergency calls", "capabilities": [{"id": "doc:calls", "title": "Module: AI phone calls", "text": "...", "url": "u"}]}],
                "unmatched_needs": ["insurance verification"], "typical_needs": [], "guidance": "",
                "setup": [{"id": "fact:own_dashboard", "title": "own dashboard", "text": "...", "url": "u"}]}
    monkeypatch.setattr(cons, "consult", fake_consult)
    v = vc()
    r = await gateway.call("trade.lookup", {"trade": "we fix leaky pipes"}, v)
    assert r["status"] == "ok" and r["unmatched_needs"] == ["insurance verification"]
    assert v.session.trade == "plumbing_service" and {e["id"] for e in v.evidence} == {"doc:calls", "fact:own_dashboard"}


async def test_contact_in_the_current_message_counts(env):
    v = vc(said="")
    v.current = "please call me, dana@shop.io"
    r = await gateway.call("sales.create_lead", {"email": "dana@shop.io"}, v)
    assert r["status"] == "ok" and env["leads"][0]["email"] == "dana@shop.io"


async def test_product_docs_drop_research_claims(monkeypatch):
    import backend.app.intelligence.retrieval.hybrid as H
    from creaive_chat import state
    class C:
        def __init__(self, kind, id, title):
            self.kind, self.id, self.title, self.content = kind, id, title, "x"

    async def search(*a, **k):
        return [C("claim", "c1", "quickbooks_integration"), C("document", "d1", "Module: Invoices")]
    monkeypatch.setattr(H, "search", search)
    await state.redis().flushall()
    from conftest import REAL_PRODUCT_DOCS
    docs = await REAL_PRODUCT_DOCS("quickbooks")
    assert [d["id"] for d in docs] == ["doc:d1"]
