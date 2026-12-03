"""The seven website tools. Handlers are deterministic Python; lookups return citable evidence
(fact ids, product-doc ids), actions only use contact details the visitor actually typed."""
from __future__ import annotations

import re

from pydantic import BaseModel, Field

from .. import state
from ..facts import BY_ID, CAL, EMAIL, FACTS, FACTS_VERSION, LOGIN, Fact, facts_for
from ..policy import verified_contact
from .gateway import ToolDef, VisitContext, register


def _ev(vc: VisitContext, items: list[dict]) -> list[dict]:
    known = {e["id"] for e in vc.evidence}
    vc.evidence.extend(i for i in items if i["id"] not in known)
    return items


def _fact(f: Fact) -> dict:
    return {"id": f"fact:{f.id}", "title": f.id.replace("_", " "), "text": f.text, "url": f.url}


def _score(f: Fact, words: set[str]) -> int:
    return sum(1 for w in words if len(w) > 2 and w in f.text.lower())


async def product_docs(query: str, k: int = 3) -> list[dict]:
    """Hybrid retrieval (Postgres FTS + pgvector + fusion) over product docs, cached in Redis."""
    cached = await state.cache_get("docs", FACTS_VERSION, query.lower().strip())
    if cached is not None:
        return cached
    try:
        from backend.app.intelligence.retrieval.hybrid import Scope, search
        hits = await search(query[:400], Scope(doc_types=["product"]), k=k + 6)
        # Only our own product documents. Research claims (often about other software) are never CreAIve capabilities.
        docs = [{"id": f"doc:{h.id}", "title": h.title, "text": h.content[:800], "url": "https://www.creaivelabs.com"}
                for h in hits if h.kind == "document"][:k]
    except Exception:
        docs = []
    await state.cache_set("docs", docs, FACTS_VERSION, query.lower().strip())
    return docs


class Query(BaseModel):
    query: str = Field(min_length=2, max_length=300)


async def faq_search(vc: VisitContext, a: Query) -> dict:
    words = set(re.findall(r"[a-z]+", a.query.lower()))
    facts = sorted(FACTS, key=lambda f: -_score(f, words))[:4]
    return {"results": _ev(vc, [_fact(f) for f in facts if _score(f, words)] + await product_docs(a.query, 2))}


class Feature(BaseModel):
    feature: str = Field(min_length=2, max_length=120, description="The capability asked about, e.g. 'ads', 'phone agent', 'receipts'")


async def product_lookup(vc: VisitContext, a: Feature) -> dict:
    words = set(re.findall(r"[a-z]+", a.feature.lower()))
    facts = [f for f in FACTS if "product" in f.topics and _score(f, words)] or facts_for({"product"}, 3)
    docs = await product_docs(a.feature, 2)
    return {"results": _ev(vc, [_fact(f) for f in facts[:3]] + docs),
            "note": "If the feature is not in these results, say it is not something you can confirm."}


class NoArgs(BaseModel):
    pass


async def pricing_lookup(vc: VisitContext, a: NoArgs) -> dict:
    return {"results": _ev(vc, [_fact(BY_ID[i]) for i in ("pricing", "ad_spend", "coming_next")]), "book_call": CAL,
            "rule": "Never state a price or plan name."}


class Trade(BaseModel):
    trade: str = Field(min_length=2, max_length=300, description="The visitor's own description of their business, in their words")


async def trade_lookup(vc: VisitContext, a: Trade) -> dict:
    """Consultant lookup: dynamic trade classification from the shared knowledge base, the trade's typical
    needs, and the approved capabilities that address each need (see consult.py)."""
    from ..consult import consult
    res = await consult(a.trade)
    cls = res["classification"]
    if cls.get("trade"):
        vc.session.trade = cls["trade"]
    ev = list(res["setup"]) + [c for m in res["matches"] for c in m["capabilities"]]
    _ev(vc, ev)
    return res


class LeadArgs(BaseModel):
    name: str | None = Field(default=None, max_length=120)
    email: str | None = Field(default=None, max_length=200)
    phone: str | None = Field(default=None, max_length=40)
    business: str | None = Field(default=None, max_length=160)
    need: str | None = Field(default=None, max_length=400)


async def create_lead(vc: VisitContext, a: LeadArgs) -> dict:
    from .. import store
    email, phone = verified_contact(a.email, a.phone, vc.visitor_text())
    if not (email or phone):
        return {"_status": "invalid", "error": "The visitor has not typed an email or phone number yet. Ask for one."}
    if vc.session.lead_id:
        return {"lead_saved": True, "note": "Already saved earlier in this chat."}
    name = a.name if a.name and a.name.lower() in vc.visitor_text().lower() else ""
    msg = "; ".join(x for x in [f"phone {phone}" if phone else "", a.need or "", f"chat session {vc.session.session_id}"] if x)
    vc.session.lead_id = await store.create_lead(name=name, email=email or "", company=a.business or "", message=msg, source="site-chat")
    return {"lead_saved": bool(vc.session.lead_id), "next": "Tell the visitor the team will follow up."}


class DemoArgs(BaseModel):
    email: str = Field(max_length=200)
    name: str | None = Field(default=None, max_length=120)
    phone: str | None = Field(default=None, max_length=40)
    business: str | None = Field(default=None, max_length=160)
    need: str | None = Field(default=None, max_length=400)
    confirmed: bool = Field(default=False, description="True only after the visitor clearly said yes to booking")


async def book_demo(vc: VisitContext, a: DemoArgs) -> dict:
    from ..workflows import DemoRequest, booking_url, start_demo
    email, phone = verified_contact(a.email, a.phone, vc.visitor_text())
    if not email:
        return {"_status": "invalid", "error": "Ask the visitor for their email first; it must be one they typed."}
    name = a.name if a.name and a.name.lower() in vc.visitor_text().lower() else ""
    req = DemoRequest(session_id=vc.session.session_id, email=email, name=name, phone=phone or "",
                      business=a.business or "", need=a.need or "", page=vc.session.page or "")
    workflow_id = await start_demo(req)
    vc.session.demo_requested = True
    return {"booking_url": booking_url(name, email, a.business or ""), "workflow_id": workflow_id,
            "next": "Give the visitor the booking link to pick a time; a copy is emailed to them."}


class SupportArgs(BaseModel):
    issue: str = Field(min_length=2, max_length=400)
    email: str | None = Field(default=None, max_length=200)


async def support_route(vc: VisitContext, a: SupportArgs) -> dict:
    from .. import store
    email, _ = verified_contact(a.email, None, vc.visitor_text())
    saved = False
    if email:
        saved = bool(await store.create_lead(name="", email=email, company="", message=f"support: {a.issue}; chat session {vc.session.session_id}",
                                             source="site-chat-support"))
    return {"login": LOGIN, "email": EMAIL, "ticket_saved": saved,
            "results": _ev(vc, [_fact(BY_ID["contact"])]), "note": "Existing customers get help by email; the assistant cannot see accounts."}


register(ToolDef("faq.search", "Search verified CreAIve Labs facts and product docs for a general question.", Query, faq_search, "chat.read"))
register(ToolDef("product.lookup", "Look up whether and how the product does something.", Feature, product_lookup, "chat.read"))
register(ToolDef("pricing.lookup", "Get the approved pricing statement. Call for any price, cost, plan, free or trial question.", NoArgs, pricing_lookup, "chat.read"))
register(ToolDef("trade.lookup", "Consult for the visitor's business: classifies their trade from the knowledge base and returns their typical needs matched to approved CreAIve capabilities. Call whenever the visitor describes their business.", Trade, trade_lookup, "chat.read", timeout_s=15))
register(ToolDef("sales.create_lead", "Save the visitor as a lead once they typed an email or phone number and want follow-up.", LeadArgs, create_lead,
                 "chat.lead", side_effect=True))
register(ToolDef("sales.book_demo", "Start a demo booking. Requires an email the visitor typed and their explicit yes (confirmed=true).",
                 DemoArgs, book_demo, "chat.demo", side_effect=True, needs_confirmation=True, timeout_s=10))
register(ToolDef("support.route", "Route an existing customer's account or technical issue to support.", SupportArgs, support_route,
                 "chat.support", side_effect=True))
