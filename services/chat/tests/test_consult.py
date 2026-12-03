"""Classification and matching logic with stored-vector fixtures (no network)."""
import pytest

from creaive_chat import consult as c


def unit(i, n=8, w=1.0):
    v = [0.0] * n
    v[i] = w
    return v


@pytest.fixture
def kb(monkeypatch):
    trades = {"plumbing_service": [1, 0.1, 0, 0, 0, 0, 0, 0], "hvac_service": [0.6, 0.8, 0, 0, 0, 0, 0, 0], "barbershop": unit(3)}

    async def vectors(kind):
        return trades

    async def aliases():
        return {"plumbing_service": ["plumber", "plumbing service"], "barbershop": ["barber", "barbershop"], "hvac_service": ["hvac service"]}

    async def embed_one(text):
        return {"we fix pipes": [1, 0.12, 0, 0, 0, 0, 0, 0], "bounce houses": [0.1, 0.1, 0.1, 0.1, 0.1, 0.1, 0.9, 0.9],
                "I am a barber": [0, 0, 0, 0.9, 0, 0, 0, 0.3]}[text]

    async def search(*a, **k):
        return []
    monkeypatch.setattr(c, "vectors", vectors)
    monkeypatch.setattr(c, "aliases", aliases)
    import backend.app.intelligence.retrieval.embeddings as E
    import backend.app.intelligence.retrieval.hybrid as H
    monkeypatch.setattr(E, "embed_one", embed_one)
    monkeypatch.setattr(H, "search", search)


async def test_confident_trade(kb):
    r = await c.classify("we fix pipes")
    assert r["trade"] == "plumbing_service" and r["confidence"] == "high"


async def test_unknown_business_is_low_confidence(kb):
    assert (await c.classify("bounce houses"))["confidence"] == "low"


async def test_alias_named_by_visitor(kb):
    r = await c.classify("I am a barber")
    assert r["trade"] == "barbershop" and r["confidence"] in ("high", "medium")


def test_alias_hits_are_word_bounded():
    table = {"auto_repair_shop": ["auto repair", "mechanic"], "plumbing_service": ["plumber"]}
    assert c.alias_hits("we're plumbers in Ohio", table) == {"plumbing_service": 7}
    assert c.alias_hits("marketing automation agency", {"x": ["auto"]}) == {}


def test_bullets_parse_playbook_sections():
    text = "Pain points:\n- Missed calls at night\n- No-shows\n\nBackground:\nx"
    assert c._bullets(text, "Pain points", 5) == ["Missed calls at night", "No-shows"]


async def test_low_confidence_asks_instead_of_guessing(kb, monkeypatch):
    r = await c.consult("bounce houses")
    assert r["matches"] == [] and "Ask one short question" in r["guidance"]
