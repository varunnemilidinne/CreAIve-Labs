"""The public ChatGPT app: card widget wiring, trade fit, no prices, and demo requests only from the form."""
import re

import pytest
from mcp.shared.memory import create_connected_server_and_client_session

from creaive_chat import chatgpt_app, workflows
from creaive_chat.chatgpt_app import WIDGET_MIME, WIDGET_URI, mcp


@pytest.fixture
def demos(monkeypatch):
    started = []

    async def start_demo(req):
        started.append(req)
        return f"demo-{len(started)}"

    monkeypatch.setattr(workflows, "start_demo", start_demo)
    return started


def session():
    return create_connected_server_and_client_session(mcp._mcp_server)


async def test_tools_and_widget_are_wired():
    async with session() as s:
        tools = {t.name: t for t in (await s.list_tools()).tools}
        assert set(tools) == {"show_creaive_labs", "ask_creaive_labs", "request_demo", "save_signup_draft"}
        # Like the demo form, the signup form is never the model's to fill in and send.
        assert tools["save_signup_draft"].meta["ui"]["visibility"] == ["app"]
        show = tools["show_creaive_labs"]
        assert show.meta["ui"]["resourceUri"] == WIDGET_URI and show.meta["openai/outputTemplate"] == WIDGET_URI
        assert show.annotations.readOnlyHint is True
        # The model can never call the booking tool: only the card's form can.
        assert tools["request_demo"].meta["ui"]["visibility"] == ["app"]
        assert "ui" not in (tools["ask_creaive_labs"].meta or {})
        res = await s.read_resource(WIDGET_URI)
        html = res.contents[0]
        assert "domain" not in html.meta["ui"] and "openai/widgetDomain" not in html.meta
        assert html.mimeType == WIDGET_MIME and "request_demo" in html.text and "ui/initialize" in html.text
        assert "app.creaivelabs.com/signup" in html.text and "?describe=" in html.text   # build-my-OS hands off to signup
        assert "save_signup_draft" in html.text and 'name="store"' in html.text and "password" in html.text.lower()


async def test_card_without_trade_has_highlights_and_no_price():
    async with session() as s:
        r = await s.call_tool("show_creaive_labs", {})
    assert not r.isError
    data = r.structuredContent
    assert len(data["highlights"]) == 4 and "trade_label" not in data
    assert not re.search(r"\$\s?\d", r.content[0].text + data["pricing"])


async def test_card_for_a_trade_shows_matched_capabilities(monkeypatch):
    async def consult(trade):
        return {"classification": {"trade": "landscaping", "label": "Landscaping", "confidence": "high"},
                "matches": [{"need": "missed calls while on a job", "capabilities": [{"id": "fact:phone_agent", "title": "phone agent", "text": "..."}]}],
                "setup": []}

    import creaive_chat.consult as c
    monkeypatch.setattr(c, "consult", consult)
    async with session() as s:
        r = await s.call_tool("show_creaive_labs", {"trade": "I run a landscaping company"})
    data = r.structuredContent
    assert data["trade_label"] == "Landscaping"
    assert data["trade"] == "I run a landscaping company"
    assert data["fit"][0] == {"title": "Phone agent", "detail": "missed calls while on a job", "id": "fact:phone_agent"}
    assert "fact:phone_agent" in r.content[0].text


async def test_unclear_trade_falls_back_to_highlights(monkeypatch):
    async def consult(trade):
        return {"classification": {"trade": None, "confidence": "low"}, "matches": [], "setup": []}

    import creaive_chat.consult as c
    monkeypatch.setattr(c, "consult", consult)
    async with session() as s:
        r = await s.call_tool("show_creaive_labs", {"trade": "stuff"})
    assert "fit" not in r.structuredContent and "unclear" in r.content[0].text


async def test_demo_request_from_form(demos, env):
    async with session() as s:
        r = await s.call_tool("request_demo", {"email": "kim@kb.com", "name": "Kim", "business": "KB Lawns", "need": "phones"})
        again = await s.call_tool("request_demo", {"email": "kim@kb.com", "name": "Kim", "business": "KB Lawns", "need": "phones"})
    assert r.structuredContent["ok"] is True and "cal.com/creaivelabs" in r.structuredContent["booking_url"]
    assert again.structuredContent["ok"] is True
    assert len(demos) == 1 and demos[0].email == "kim@kb.com"   # the same request twice books once


async def test_demo_request_rejects_bad_email(demos):
    async with session() as s:
        r = await s.call_tool("request_demo", {"email": "not-an-email"})
    assert r.isError and r.structuredContent["ok"] is False and demos == []


async def test_public_budget_limits_calls(monkeypatch):
    monkeypatch.setattr(chatgpt_app, "CALLS_PER_MINUTE", 1)
    async with session() as s:
        first = await s.call_tool("show_creaive_labs", {})
        second = await s.call_tool("show_creaive_labs", {})
    assert not first.isError and second.isError


def test_public_host_is_allowed():
    sec = mcp.settings.transport_security
    assert sec is not None and sec.enable_dns_rebinding_protection
    assert "chat.creaivelabs.com" in sec.allowed_hosts and "https://chatgpt.com" in sec.allowed_origins


async def test_landscaping_card_leads_with_phone_to_quote(monkeypatch):
    from creaive_chat.facts import trade_facts
    assert [f.id for f in trade_facts("landscaping_service")] == ["landscaping_quote"]
    assert trade_facts("restaurant") == [] and trade_facts(None) == []
    feat = [{"id": "fact:landscaping_quote", "title": "landscaping quote", "text": trade_facts("landscaping")[0].text}]

    async def consult(trade):
        return {"classification": {"trade": "landscaping", "label": "Landscaping", "confidence": "high"},
                "matches": [{"need": f"need {i}", "capabilities": [{"id": f"doc:{i}", "title": f"cap {i}", "text": "..."}]} for i in range(4)],
                "setup": feat, "featured": feat}

    import creaive_chat.consult as c
    monkeypatch.setattr(c, "consult", consult)
    async with session() as s:
        r = await s.call_tool("show_creaive_labs", {"trade": "I run a landscaping company"})
    fit = r.structuredContent["fit"]
    assert fit[0]["title"] == "Phone-to-quote" and "satellite" in fit[0]["detail"] and len(fit) == 4
    assert "fact:landscaping_quote" in r.content[0].text


DRAFT = {"store_name": "Green Acres Lawn Care", "business_type": "landscaping", "street": "1428 Oakmont Dr",
         "city_state_zip": "Herndon, VA 20170", "phone": "(555) 123-4567", "website": "greenacres.example",
         "description": "We do lawn mowing and trimming in Herndon with 2 crews."}


async def test_signup_draft_is_saved_and_read_by_code_not_carried_in_the_link():
    import httpx
    from creaive_chat.app import app

    async with session() as s:
        r = await s.call_tool("save_signup_draft", DRAFT)
    out = r.structuredContent
    assert out["ok"] and out["url"].startswith("https://app.creaivelabs.com/signup?draft=")
    code = out["url"].split("draft=")[1]
    # Nothing the person typed is in the web address, and the link is not printed into the chat.
    assert not any(v.split()[0] in out["url"] for v in DRAFT.values()) and code not in r.content[0].text
    async with httpx.AsyncClient(transport=httpx.ASGITransport(app=app), base_url="http://t") as c:
        got = await c.get(f"/v1/signup-draft/{code}", headers={"Origin": "https://app.creaivelabs.com"})
        assert got.status_code == 200 and got.json() == DRAFT
        assert got.headers["access-control-allow-origin"] == "https://app.creaivelabs.com" and got.headers["cache-control"] == "no-store"
        assert (await c.get("/v1/signup-draft/" + "x" * 43)).status_code == 404      # unknown code
        assert (await c.get("/v1/signup-draft/short")).status_code == 404            # not a code at all


async def test_signup_draft_rejects_missing_fields_and_unknown_type():
    async with session() as s:
        bad = await s.call_tool("save_signup_draft", {**DRAFT, "street": ""})
        assert bad.isError and not bad.structuredContent["ok"]
        odd = await s.call_tool("save_signup_draft", {**DRAFT, "business_type": "spaceport"})
    import json
    from creaive_chat import state
    saved = json.loads(await state.redis().get(chatgpt_app.DRAFT_KEY + odd.structuredContent["url"].split("draft=")[1]))
    assert saved["business_type"] == "other"
    assert await state.redis().ttl(chatgpt_app.DRAFT_KEY + odd.structuredContent["url"].split("draft=")[1]) <= 30 * 60


async def test_card_prefills_only_what_the_person_stated():
    async with session() as s:
        r = await s.call_tool("show_creaive_labs", {"trade": "", "store_name": "Green Acres Lawn Care", "city_state_zip": "Herndon, VA 20170"})
    pre = r.structuredContent["prefill"]
    assert pre == {"store_name": "Green Acres Lawn Care", "city_state_zip": "Herndon, VA 20170", "business_type": "other"}
    assert chatgpt_app.guess_type("I run a landscaping company") == "landscaping"
    assert chatgpt_app.guess_type("mobile auto detailing") == "autodetail" and chatgpt_app.guess_type("auto repair shop") == "auto"
    assert "never ask for a password" in chatgpt_app.INSTRUCTIONS and "Do not design" in chatgpt_app.INSTRUCTIONS


async def test_card_shows_whole_product_without_repeats_or_cut_words(monkeypatch):
    long_need = ("Peak-hour phone lines overwhelmed (6-9pm dinner rush): Servers cannot answer incoming calls during "
                 "service, causing missed reservations, walk-ins turned away, and lost orders")

    async def consult(trade):
        cap = {"id": "doc:orders", "title": "Module: orders", "text": "..."}
        return {"classification": {"trade": "restaurant", "label": "Restaurant", "confidence": "high"},
                "matches": [{"need": long_need, "capabilities": [cap]}, {"need": long_need, "capabilities": [cap]},
                            {"need": "x" * 50 + " " + "y" * 90, "capabilities": [cap]}], "setup": []}

    import creaive_chat.consult as c
    monkeypatch.setattr(c, "consult", consult)
    async with session() as s:
        r = await s.call_tool("show_creaive_labs", {"trade": "I run a restaurant"})
    data = r.structuredContent
    titles = [b["title"] for b in data["blocks"]]
    for t in ("AI phone assistant", "Orders and reservations", "Expenses from a photo", "AI marketing and ads",
              "Social scheduler", "AI images", "AI Business Brain", "Your own dashboard"):
        assert t in titles
    assert len(set(titles)) == len(titles) and not any("Module" in t for t in titles)
    assert data["needs"][0] == "Peak-hour phone lines overwhelmed (6-9pm dinner rush)"
    assert len(data["needs"]) == 2 and data["needs"][1] == "x" * 50 + "..."     # cut at a word, never mid-word
    assert [f["title"] for f in data["fit"] if f["id"] == "doc:orders"] == ["Orders"]
    assert "Module" not in r.content[0].text
    assert "TikTok" in r.content[0].text and "fact:expenses" in r.content[0].text


async def test_landscaping_blocks_include_quotes_crew_and_fleet():
    blocks = chatgpt_app.product_blocks("landscaping", "Landscaping")
    ids = [b["id"] for b in blocks]
    assert "fact:landscaping_quote" in ids and "fact:crew_fleet" in ids
    from creaive_chat.facts import BY_ID
    assert all(i.removeprefix("fact:") in BY_ID for i in ids)            # every line restates an approved fact
    assert "fact:crew_fleet" not in [b["id"] for b in chatgpt_app.product_blocks("spa")]
