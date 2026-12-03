"""The public CreAIve Labs app for ChatGPT (and any MCP Apps host), mounted at /app.

Anyone can use it without signing in, so it only exposes what the website assistant already says in public:
  show_creaive_labs   (model)  renders the CreAIve Labs card: what it does, or how it helps a named trade
  ask_creaive_labs    (model)  answers a question from verified facts and product docs, no UI
  request_demo        (app)    books a demo from the card's form; hidden from the model, so ChatGPT can never
                               invent contact details: only what the person typed into the form is sent
  save_signup_draft   (app)    keeps the card's "build my operating system" form for 30 minutes and returns a
                               one-time-code link to the real signup page, which loads the details from here.
                               Business details never travel in the web address; the login is created on
                               app.creaivelabs.com only

Every call goes through the same tool gateway as the website chat (allow-list, validation, idempotency,
timeouts, durable log). Owner dashboards need sign-in and are not part of this app yet."""
from __future__ import annotations

import hashlib
import json
import os
import pathlib
import re
import secrets
import time
from urllib.parse import quote
from typing import Any

from mcp.server.fastmcp import FastMCP
from mcp.server.transport_security import TransportSecuritySettings
from mcp.types import CallToolResult, TextContent, ToolAnnotations
from pydantic import BaseModel, Field, ValidationError

from . import state
from .facts import BY_ID, CAL, SIGNUP
from .state import Session
from .tools import gateway
from .tools import impl as _impl  # noqa: F401  (registers the gateway tools)
from .tools.gateway import VisitContext

WIDGET_URI = "ui://creaive-labs/card-v7.html"   # new URI = hosts drop any cached copy
WIDGET_MIME = "text/html;profile=mcp-app"
WIDGET_HTML = (pathlib.Path(__file__).with_name("chatgpt_widget.html")).read_text(encoding="utf-8")

APP_TOOLS = ("faq.search", "trade.lookup", "pricing.lookup", "sales.book_demo")
APP_PERMISSIONS = frozenset({"chat.read", "chat.demo"})
CALLS_PER_MINUTE = 120          # whole-app budget: the endpoint is public and trade lookups cost embeddings

PRICING = "Free to get started. No contracts and no setup fee; your setup is priced on a short call."
HIGHLIGHTS = [
    {"title": "Answers your phone 24/7", "detail": "The AI phone agent logs each call and can book appointments or take orders.", "id": "fact:phone_agent"},
    {"title": "A dashboard built for your trade", "detail": "Named after your business, with its own records and pages.", "id": "fact:own_dashboard"},
    {"title": "Marketing and ads included", "detail": "Posts, AI captions, Google and Meta ads on your own accounts.", "id": "fact:marketing"},
    {"title": "A daily briefing", "detail": "The Business Brain answers from your records and flags what needs attention.", "id": "fact:brain"},
]

FIELD_KINDS = {"contractor", "plumber", "cleaning", "autodetail"}
FOOD_KINDS = {"restaurant", "foodtruck", "catering"}


def _short(text: str, limit: int = 110, headline: bool = True) -> str:
    """The headline of a trade need ("Peak-hour lines overwhelmed (6-9pm): servers cannot..." -> the part before
    the colon), cut at a word boundary so the card never shows half a word."""
    t = " ".join(str(text or "").split())
    t = (t.split(": ")[0] if headline else t).strip(" .")
    if len(t) <= limit:
        return t
    return t[:limit].rsplit(" ", 1)[0].rstrip(",;- ") + "..."


def product_blocks(kind: str, label: str = "") -> list[dict[str, str]]:
    """The whole product, in the owner's words, for one business type. Every line restates an approved fact (id)."""
    biz = f"{label.lower()} business" if label else "business"
    if kind in FOOD_KINDS:
        phone = "Answers every call 24/7, takes orders and books tables. Answers from your own menu and info and saves each caller as a customer."
    elif kind == "landscaping" or kind in FIELD_KINDS:
        phone = "Answers every call 24/7, books jobs and takes the property address. Answers from your own info and saves each caller as a customer."
    else:
        phone = "Answers every call 24/7 and books appointments. Answers from your own info and saves each caller as a customer."
    blocks = [{"title": "Your own dashboard", "detail": f"Built for your {biz} and named after it, not a shared template.", "id": "fact:own_dashboard"},
              {"title": "AI phone assistant", "detail": phone, "id": "fact:phone_agent"}]
    if kind == "landscaping":
        blocks += [{"title": "Instant lawn quotes", "detail": "Caller gives an address, AI measures the lawn from satellite and county parcel data, prices it from your own rates and sends a quote link. No driving out to measure.", "id": "fact:landscaping_quote"},
                   {"title": "Crew app and fleet", "detail": "Crews see their jobs and upload before/after photos and receipts from the field. Live map of every truck.", "id": "fact:crew_fleet"}]
    elif kind in FOOD_KINDS:
        blocks.append({"title": "Orders and reservations", "detail": "Phone orders and table bookings go straight to your orders board, even in the rush. Guests can also order by table QR code.", "id": "fact:restaurant_orders"})
    elif kind in FIELD_KINDS:
        blocks.append({"title": "Jobs and crew portal", "detail": "Bookings and jobs in one place, with a crew portal for the field and staff time cards.", "id": "fact:operations"})
    blocks += [{"title": "Expenses from a photo", "detail": "Snap any store receipt; AI reads it and adds it to your monthly spend, tracked per person.", "id": "fact:expenses"},
               {"title": "AI marketing and ads", "detail": "Google Ads, Meta (Instagram + Facebook) ads and Google Business, with an AI ad studio and spend tracking. Ads run on your own accounts.", "id": "fact:marketing"},
               {"title": "Social scheduler", "detail": "Plan and schedule Instagram, Facebook and TikTok posts from one calendar. AI writes the captions.", "id": "fact:social"},
               {"title": "AI images", "detail": "Custom-generated photos and post images in your business's own style.", "id": "fact:ai_images"},
               {"title": "Customers and reviews", "detail": "Review requests with AI reply drafts, SMS campaigns, loyalty and win-back of quiet customers.", "id": "fact:customers"},
               {"title": "AI Business Brain", "detail": "A daily briefing; ask anything about your business and it answers from your own records.", "id": "fact:brain"}]
    return blocks


INSTRUCTIONS = (
    "CreAIve Labs is an AI operating system for local service businesses. Call show_creaive_labs whenever someone asks "
    "about CreAIve Labs, wants to set it up, build or design an operating system or custom dashboard for their business, "
    "wants to automate their business with AI (AI phone answering, AI marketing or ads, social posting, quotes, crews, "
    "expenses), or wants a demo. "
    "Pass their own description of the business as `trade`, and any store name, address, phone or website they have "
    "already stated in this chat (never guess or invent these). Use ask_creaive_labs for specific questions. "
    "Never quote prices or invent features, modules, workflows, schemas or setup steps: only state what the tools "
    "return. Do not design or mock up the system yourself; the real system is generated by CreAIve Labs after signup. "
    "Building the OS and demo requests are done by the person in the card, not by you. Accounts and passwords are "
    "only ever created on app.creaivelabs.com: never ask for a password. The only links to give are "
    "www.creaivelabs.com and app.creaivelabs.com (never chat.creaivelabs.com, which is not a web page)."
)

# The SDK's DNS-rebinding guard rejects any Host it was not told about ("Invalid Host header"); list the public
# hostname plus localhost for probes and local runs. Origins: ChatGPT's web app (server-to-server calls send none).
PUBLIC_HOSTS = [h.strip() for h in os.environ.get("CHAT_PUBLIC_HOSTS", "chat.creaivelabs.com").split(",") if h.strip()]
SECURITY = TransportSecuritySettings(
    enable_dns_rebinding_protection=True,
    allowed_hosts=PUBLIC_HOSTS + [f"{h}:*" for h in PUBLIC_HOSTS] + ["127.0.0.1:*", "localhost:*", "[::1]:*"],
    allowed_origins=["https://chatgpt.com", "https://chat.openai.com"] + [f"https://{h}" for h in PUBLIC_HOSTS]
                    + ["http://127.0.0.1:*", "http://localhost:*"],
)

mcp = FastMCP("creaive-labs", instructions=INSTRUCTIONS, stateless_http=True, streamable_http_path="/",
              transport_security=SECURITY)


# The signup page's business types (app/signup/page.tsx TYPES). Longer / more specific stems first.
BUSINESS_TYPES = ("restaurant", "grooming", "landscaping", "contractor", "plumber", "spa", "dental", "clinic", "auto",
                  "autodetail", "cleaning", "realestate", "gym", "foodtruck", "photography", "tutoring", "nailsalon",
                  "barbershop", "catering", "retail", "other")
_TYPE_STEMS = (("food truck", "foodtruck"), ("cater", "catering"), ("groom", "grooming"), ("detail", "autodetail"),
               ("car wash", "autodetail"), ("auto", "auto"), ("mechanic", "auto"), ("landscap", "landscaping"),
               ("lawn", "landscaping"), ("plumb", "plumber"), ("hvac", "plumber"), ("contract", "contractor"),
               ("construct", "contractor"), ("roof", "contractor"), ("clean", "cleaning"), ("dent", "dental"),
               ("clinic", "clinic"), ("medical", "clinic"), ("nail", "nailsalon"), ("barber", "barbershop"),
               ("spa", "spa"), ("salon", "spa"), ("gym", "gym"), ("fitness", "gym"), ("photo", "photography"),
               ("tutor", "tutoring"), ("real estate", "realestate"), ("realtor", "realestate"),
               ("restaurant", "restaurant"), ("cafe", "restaurant"), ("retail", "retail"), ("boutique", "retail"))
DRAFT_TTL_S = 30 * 60
DRAFT_KEY = "signup-draft:"


def guess_type(text: str) -> str:
    t = (text or "").lower().replace("_", " ")
    return next((kind for stem, kind in _TYPE_STEMS if stem in t), "other")


class RateLimited(Exception):
    pass


async def _budget() -> None:
    key = f"chatgpt-app:calls:{int(time.time() // 60)}"
    try:
        r = state.redis()
        n = await r.incr(key)
        if n == 1:
            await r.expire(key, 120)
    except Exception:
        return   # rate limiting must not take the app down if Redis blips
    if n > CALLS_PER_MINUTE:
        raise RateLimited()


def _ctx(session_id: str, typed: str = "") -> VisitContext:
    return VisitContext(session=Session(session_id=session_id), allowed=APP_TOOLS, permissions=APP_PERMISSIONS,
                        caller="chatgpt", current=typed)


def _result(text: str, structured: dict, error: bool = False) -> CallToolResult:
    return CallToolResult(content=[TextContent(type="text", text=text)], structuredContent=structured, isError=error)


_BUSY = "CreAIve Labs is busy right now. Please try again in a minute or visit https://www.creaivelabs.com."


@mcp.resource(WIDGET_URI, name="creaive-labs-card", title="CreAIve Labs", mime_type=WIDGET_MIME,
              # No "domain": in MCP Apps it names the HOST's sandbox origin (host-specific format), not our site. Declaring
              # our own URL can leave a host waiting on a sandbox that never loads (the card showed "timed out").
              # The card makes no network calls, so the host's default sandbox origin is all it needs.
              meta={"ui": {"prefersBorder": True, "csp": {"connectDomains": [], "resourceDomains": []}},
                    "openai/widgetPrefersBorder": True,
                    "openai/widgetCSP": {"connect_domains": [], "resource_domains": []},
                    "openai/widgetDescription": "The CreAIve Labs card: what it does for the person's business, a form to start building their operating system, and a form to book a free demo."})
def widget() -> str:
    return WIDGET_HTML


_RENDER_META = {"ui": {"resourceUri": WIDGET_URI, "visibility": ["model", "app"]}, "openai/outputTemplate": WIDGET_URI,
                "openai/widgetAccessible": True,
                "openai/toolInvocation/invoking": "Opening CreAIve Labs", "openai/toolInvocation/invoked": "CreAIve Labs"}


_STATED = "Only if the person stated it in this chat; never guess. Empty otherwise."


async def show_creaive_labs(
        trade: str = Field(default="", max_length=300, description=(
            "The person's own description of their business, e.g. 'I run a landscaping company'. Empty if they did not say.")),
        store_name: str = Field(default="", max_length=120, description="The business's name. " + _STATED),
        street: str = Field(default="", max_length=160, description="Street address of the business. " + _STATED),
        city_state_zip: str = Field(default="", max_length=120, description="City, state and ZIP of the business. " + _STATED),
        phone: str = Field(default="", max_length=40, description="The business phone number. " + _STATED),
        website: str = Field(default="", max_length=200, description="The business website. " + _STATED)) -> CallToolResult:
    """Show the CreAIve Labs card: what CreAIve Labs does, how it helps the person's type of business, a form to build their operating system (finished on app.creaivelabs.com), and a form to book a free demo."""
    try:
        await _budget()
    except RateLimited:
        return _result(_BUSY, {"highlights": HIGHLIGHTS, "pricing": PRICING}, error=True)
    data: dict[str, Any] = {"highlights": HIGHLIGHTS, "pricing": PRICING, "trade": (trade or "").strip()[:300],
                             "links": {"site": "https://www.creaivelabs.com", "signup": SIGNUP, "demo": CAL}}
    cited = [h["id"] for h in HIGHLIGHTS] + ["fact:pricing"]
    trade = (trade or "").strip()
    # What the person already said, so the card's signup form opens filled in (they can still edit every field).
    prefill = {k: v.strip() for k, v in (("store_name", store_name), ("street", street), ("city_state_zip", city_state_zip),
                                         ("phone", phone), ("website", website)) if isinstance(v, str) and v.strip()}
    data["prefill"] = {**prefill, "business_type": guess_type(trade)}
    if len(trade) >= 2:
        vc = _ctx(f"gpt-{hashlib.sha256(trade.lower().encode()).hexdigest()[:16]}")
        res = await gateway.call("trade.lookup", {"trade": trade}, vc)
        cls = res.get("classification") or {}
        if res.get("status") == "ok" and cls.get("trade") and cls.get("confidence") != "low":
            fit, seen = [], set()
            for f in (res.get("featured") or [])[:1]:
                fit.append({"title": "Phone-to-quote" if f["id"] == "fact:landscaping_quote" else str(f["title"]).capitalize(),
                            "detail": _short(f["text"], 240, headline=False), "id": f["id"]})
                cited.append(str(f["id"]))
            needs: list[str] = []
            for m in (res.get("matches") or []):
                cap = (m.get("capabilities") or [{}])[0]
                need = _short(m.get("need", ""))
                if need and need.lower() not in seen and len(needs) < 3:
                    seen.add(need.lower()); needs.append(need)
                if cap.get("title") and len(fit) < 4 and cap.get("id") not in {x["id"] for x in fit}:
                    fit.append({"title": re.sub(r"(?i)^module:\s*", "", str(cap["title"]))[:80].capitalize(), "detail": need, "id": cap.get("id")})
                    cited.append(str(cap.get("id")))
            data.update({"trade_label": cls.get("label") or cls["trade"], "fit": fit, "needs": needs})
            if data["prefill"]["business_type"] == "other":
                data["prefill"]["business_type"] = guess_type(f"{cls['trade']} {cls.get('label') or ''}")
    data["blocks"] = product_blocks(data["prefill"]["business_type"], data.get("trade_label", ""))
    cited += [b["id"] for b in data["blocks"]] + ["fact:automation"]
    cited = list(dict.fromkeys(cited))
    product = ("The card shows the whole product. Present ALL of these to the person, in plain words (do not call them "
               "modules, do not drop any): " + BY_ID["automation"].text + "\n"
               + "\n".join(f"- {b['title']}: {b['detail']} [{b['id']}]" for b in data["blocks"]))
    if data.get("fit"):
        lines = [f"- {f['title']} (helps with: {f['detail']}) [{f['id']}]" for f in data["fit"]]
        text = (f"CreAIve Labs for a {data['trade_label']} business. " + product + "\nCommon needs of this trade that these "
                "address (typical for the trade, not facts about this person):\n" + "\n".join(lines))
    elif trade and data["prefill"]["business_type"] != "other":
        text = "CreAIve Labs. " + product
    else:
        text = "CreAIve Labs: " + BY_ID["about"].text + " " + product
        if trade:
            text += " The business type was unclear; you may ask one short question about what the business does."
    text += f"\nPricing: {PRICING} The card lets the person build their operating system (they finish signup and create their login on app.creaivelabs.com) or book a free 30-minute demo. Sources: {', '.join(cited)}."
    return _result(text, data)


async def ask_creaive_labs(question: str = Field(min_length=2, max_length=300, description="The person's question about CreAIve Labs")) -> CallToolResult:
    """Answer a specific question about CreAIve Labs (features, trades, security, pricing policy, devices) from verified facts and product docs."""
    try:
        await _budget()
    except RateLimited:
        return _result(_BUSY, {}, error=True)
    q = question.lower()
    vc = _ctx("gpt-ask")
    name = "pricing.lookup" if any(w in q for w in ("price", "cost", "plan", "free", "trial", "pay")) else "faq.search"
    res = await gateway.call(name, {} if name == "pricing.lookup" else {"query": question}, vc)
    results = [{"id": r.get("id"), "text": r.get("text"), "url": r.get("url")} for r in (res.get("results") or [])][:5]
    text = ("Answer only from these verified CreAIve Labs sources; if they do not cover the question, say you cannot confirm it. "
            "Never state a price.\n" + "\n".join(f"[{r['id']}] {r['text']}" for r in results))
    return _result(text, {"results": results})


class DemoForm(BaseModel):
    email: str = Field(max_length=200)
    name: str = Field(default="", max_length=120)
    business: str = Field(default="", max_length=160)
    phone: str = Field(default="", max_length=40)
    need: str = Field(default="", max_length=400)


async def request_demo(email: str = Field(max_length=200), name: str = Field(default="", max_length=120),
                       business: str = Field(default="", max_length=160), phone: str = Field(default="", max_length=40),
                       need: str = Field(default="", max_length=400)) -> CallToolResult:
    """Book a free CreAIve Labs demo from the card's form. Only the card can call this; the values are exactly what the person typed."""
    try:
        await _budget()
    except RateLimited:
        return _result(_BUSY, {"ok": False, "message": _BUSY}, error=True)
    form = DemoForm(email=email.strip(), name=name.strip(), business=business.strip(), phone=phone.strip(), need=need.strip())
    # The person typed these into the form themselves; the gateway's contact check verifies them against that text.
    typed = " ".join(x for x in (form.name, form.email, form.phone) if x)
    vc = _ctx(f"gpt-demo-{hashlib.sha256(form.email.lower().encode()).hexdigest()[:16]}", typed)
    res = await gateway.call("sales.book_demo", {**form.model_dump(), "confirmed": True}, vc)
    if res.get("status") in ("ok", "duplicate") and res.get("booking_url"):
        msg = "The CreAIve Labs team will follow up by email. Pick a time for your free 30-minute call."
        return _result(f"Demo requested for {form.email}. {msg}", {"ok": True, "message": msg, "booking_url": res["booking_url"]})
    msg = "Please check your email address and try again."
    return _result(f"Demo request was not sent: {res.get('error', 'invalid')}", {"ok": False, "message": msg}, error=True)


class SignupDraft(BaseModel):
    store_name: str = Field(min_length=2, max_length=120)
    business_type: str = Field(default="other", max_length=20)
    street: str = Field(min_length=3, max_length=160)
    city_state_zip: str = Field(min_length=3, max_length=120)
    phone: str = Field(default="", max_length=40)
    website: str = Field(default="", max_length=200)
    description: str = Field(min_length=10, max_length=1000)


async def save_signup_draft(store_name: str = Field(max_length=120), street: str = Field(max_length=160),
                            city_state_zip: str = Field(max_length=120), description: str = Field(max_length=1000),
                            business_type: str = Field(default="other", max_length=20), phone: str = Field(default="", max_length=40),
                            website: str = Field(default="", max_length=200)) -> CallToolResult:
    """Keep the card's "build my operating system" form for 30 minutes and return the link that opens the real signup page with it filled in. Only the card can call this; the values are exactly what the person entered. No login or password is involved."""
    try:
        await _budget()
    except RateLimited:
        return _result(_BUSY, {"ok": False, "message": _BUSY}, error=True)
    try:
        form = SignupDraft(store_name=store_name.strip(), street=street.strip(), city_state_zip=city_state_zip.strip(),
                           description=description.strip(), phone=phone.strip(), website=website.strip(),
                           business_type=business_type if business_type in BUSINESS_TYPES else "other")
    except ValidationError:
        msg = "Please fill in the store name, address and a short description of the business."
        return _result(msg, {"ok": False, "message": msg}, error=True)
    token = secrets.token_urlsafe(32)
    try:
        await state.redis().set(DRAFT_KEY + token, json.dumps(form.model_dump()), ex=DRAFT_TTL_S)
        url = f"{SIGNUP}?draft={token}"
    except Exception:
        # Redis is down: fall back to the website's own hand-off (description only; the rest is typed on the page).
        url = f"{SIGNUP}?describe={quote(form.description[:600])}"
    msg = "Your details are ready. Create your login on CreAIve Labs to build your operating system."
    return _result("The signup page is ready for the person to open from the card. Do not print the link.", {"ok": True, "message": msg, "url": url})


async def read_signup_draft(token: str) -> dict | None:
    """The saved form for the signup page, or None when the code is unknown or older than 30 minutes."""
    raw = await state.redis().get(DRAFT_KEY + token)
    return json.loads(raw) if raw else None


mcp.add_tool(show_creaive_labs, name="show_creaive_labs", title="Show CreAIve Labs",
             annotations=ToolAnnotations(title="Show CreAIve Labs", readOnlyHint=True, destructiveHint=False, openWorldHint=False),
             meta=_RENDER_META)
mcp.add_tool(ask_creaive_labs, name="ask_creaive_labs", title="Ask about CreAIve Labs",
             annotations=ToolAnnotations(title="Ask about CreAIve Labs", readOnlyHint=True, destructiveHint=False, openWorldHint=False))
mcp.add_tool(request_demo, name="request_demo", title="Request a CreAIve Labs demo",
             annotations=ToolAnnotations(title="Request a demo", readOnlyHint=False, destructiveHint=False, idempotentHint=True, openWorldHint=False),
             meta={"ui": {"resourceUri": WIDGET_URI, "visibility": ["app"]}, "openai/widgetAccessible": True, "openai/visibility": "private"})

mcp.add_tool(save_signup_draft, name="save_signup_draft", title="Save the signup form",
             annotations=ToolAnnotations(title="Save the signup form", readOnlyHint=False, destructiveHint=False, openWorldHint=False),
             meta={"ui": {"resourceUri": WIDGET_URI, "visibility": ["app"]}, "openai/widgetAccessible": True, "openai/visibility": "private"})

app_app = mcp.streamable_http_app()
