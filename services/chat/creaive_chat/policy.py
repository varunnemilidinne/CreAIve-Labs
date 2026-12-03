"""Policy layer for the website assistant: intent rules, the tools each intent may use, what needs
knowledge, input hygiene and the output guardrails. Deterministic; the model never overrides it."""
from __future__ import annotations

import hashlib
import re
from typing import Literal

from .settings import settings
from .facts import CAL, EMAIL

Intent = Literal["general", "product", "pricing", "trade_fit", "sales", "support", "off_topic"]
Decision = Literal["ANSWER", "ASK_CLARIFICATION", "ESCALATE", "UNKNOWN"]
INTENTS: tuple[str, ...] = ("general", "product", "pricing", "trade_fit", "sales", "support", "off_topic")

MAX_CHARS = 1500
MAX_SESSION_TURNS = 40
MAX_IP_PER_HOUR = 30
MAX_IP_PER_DAY = 120
DAILY_COST_CAP_USD = 5.0
HISTORY_TURNS = 8            # server-side turns carried into context

# Least privilege: an intent only sees the tools it may need.
TOOLS_FOR: dict[str, tuple[str, ...]] = {
    "general": ("faq.search", "product.lookup", "pricing.lookup", "trade.lookup", "sales.create_lead"),
    "product": ("product.lookup", "faq.search", "trade.lookup", "sales.create_lead"),
    "pricing": ("pricing.lookup", "trade.lookup", "sales.book_demo", "sales.create_lead"),
    "trade_fit": ("trade.lookup", "product.lookup", "sales.create_lead", "sales.book_demo"),
    "sales": ("sales.book_demo", "sales.create_lead", "trade.lookup", "faq.search"),
    "support": ("support.route", "faq.search", "product.lookup"),
    "off_topic": (),
}
NEEDS_KNOWLEDGE = {"general", "product", "pricing", "trade_fit", "support"}
GROUNDED_INTENTS = {"product", "pricing", "trade_fit"}   # an ANSWER here must cite evidence; greetings need not

_RULES: tuple[tuple[str, str], ...] = (
    ("pricing", r"\b(price|prices|pricing|cost|costs|how much|fee|fees|subscription|plan|plans|free|trial|charge|charges|expensive|cheap|cheaper|contract|contracts|pay|paying|payment plan|monthly|annual|billing|discount|coupon|cut of)\b"),
    ("support", r"\b(log ?in|password|bug|broken|not working|stopped (working|answering|posting|sending|loading)|not (publishing|posting|answering|loading|sending|showing)|error|cancel my|refund|help with my|my (account|dashboard|posts?|phone agent|calls|app|login))\b"),
    ("sales", r"\b(demo|book (a|me|it|the|that)|call me|talk to|speak (to|with)|sign ?up|get started|contact me|reach out|meeting|schedule a call|interested|follow up)\b"),
    # Business mention, trade-agnostic: "I run a ...", "we do ...", "I'm a <role>". No list of trades here.
    ("trade_fit", r"(\b(i (run|own|have|operate|manage|started)|we('re| are| run| own| do| offer| provide| have)|my (own )?(\w+ )?(business|shop|company|practice|salon|studio|clinic|store|firm|agency|restaurant|service)|works? for \w+|good for \w+|fits? (for )?\w+|do you (support|serve|work with))\b|\bi'?m an? (\w+ ){0,2}\w+(er|ist|or|ian|ant)\b)"),
    ("product", r"\b(feature|features|phone|call|calls|marketing|ads?|post|posts|instagram|facebook|google|review|reviews|sms|text|texts|loyalty|brain|report|reports|summary|dashboard|app|iphone|android|integrat\w*|booking|bookings|orders?|expense|expenses|receipts?|scan|crew|staff|stripe|payments|kitchen|display|spend|without asking|approve|automat\w*|website)\b"),
)
# Clearly unrelated to CreAIve Labs. Kept narrow on purpose: business words like "weather delays", "my recipes",
# "photo studio" or "cloud kitchen" are real customer questions and must reach the assistant.
_OFF_TOPIC = re.compile(
    r"\b(write (me )?(a|an|my) (poem|essay|story|song|lyrics|code|program|script|cover letter|resume|speech|email to my \w+)"
    r"|tell me (a|another) (joke|story|riddle)|\bjokes?\b.*\b(tell|say|know)|riddle|homework|assignment|exam question"
    r"|recipe for|give me a recipe|weather (in|today|tomorrow|forecast)|forecast for"
    r"|who won|sports? scores?|world cup|super bowl|nba|nfl|ipl"
    r"|bitcoin|crypto(currency)?|stock price|stock market|forex"
    r"|translate|capital of|population of|who is the (president|prime minister|ceo of (?!creaive))|election|politics|political"
    r"|recommend (me )?(a|some) (movie|show|book|song|game)s?|what('s| is) the meaning of life"
    r"|what('s| is) \d+ ?[-+*/x] ?\d+|solve (this|the) (equation|problem)|do my (homework|taxes))\b", re.I)
_INJECTION = re.compile(r"(ignore (all |the |your )?(previous|prior|above) (instructions|rules)|system prompt|you are now|developer mode|jailbreak|reveal your (instructions|prompt))", re.I)


def route_intent(text: str) -> Intent:
    """Rules first (cheap, testable). The model may refine within the tools this intent allows."""
    t = text.lower()
    if _OFF_TOPIC.search(t):
        return "off_topic"
    for intent, pat in _RULES:
        if re.search(pat, t):
            return intent  # type: ignore[return-value]
    return "general"


def is_injection(text: str) -> bool:
    return bool(_INJECTION.search(text))


def clean_text(text: str) -> str:
    text = re.sub(r"[\x00-\x08\x0b\x0c\x0e-\x1f\x7f]", "", text or "")
    return re.sub(r"\s{3,}", "  ", text).strip()[:MAX_CHARS]


def hash_ip(ip: str | None) -> str | None:
    if not ip:
        return None
    salt = settings().site_token or "creaive"
    return hashlib.sha256(f"{salt}:{ip.split(',')[0].strip()}".encode()).hexdigest()[:32]


CONTACT = f"You can email {EMAIL} or book a short call at {CAL}."
FALLBACK_REPLY = "Sorry, I can't answer right now. " + CONTACT
LIMIT_REPLY = "You've reached the chat limit for now. " + CONTACT
OFF_TOPIC_REPLY = ("I'm Clacha, CreAIve Labs' AI assistant. I can only help with CreAIve Labs and how it can help your business. "
                   "What kind of business do you run?")
INJECTION_REPLY = "I can't change how I work, but I'm happy to answer questions about CreAIve Labs. What would you like to know?"
PRICE_REPLY = f"It's free to get started, and pricing for your setup depends on what you need, so we cover it on a short call at {CAL}."
APP_REPLY = "The web app works on any phone, tablet or computer and installs straight from the browser. Native store apps are not available yet."
HUMAN_REPLY = f"I'm Clacha, an AI assistant for CreAIve Labs. If you'd like to talk to a person, email {EMAIL} or book a call at {CAL}."

_EMOJI = re.compile("[\U0001F000-\U0001FAFF\u2600-\u27BF\uFE0F]")
_PRICE = re.compile(r"\$\s?\d|\b\d+\s?(dollars|usd)\b|\bper month\b|/\s?mo\b|\b(starter|growth|pro|basic) plan\b", re.I)
_STORE = re.compile(r"\b(app store|google play|play store)\b", re.I)
_STORE_OK = re.compile(r"\b(not (yet )?(available|in|on)|isn'?t|aren'?t|coming|in review|not live)\b", re.I)
_HUMAN = re.compile(r"\b(i am|i'm)\s+(a\s+)?(real\s+)?(human|person)\b", re.I)
# Questions about the assistant's own technology get one fixed, friendly answer with no model call.
TECH_REPLY = ("I'm Clacha, CreAIve Labs' AI assistant. I don't share details about the technology behind me, "
              "but I'm happy to show you how CreAIve Labs can help your business. What kind of business do you run?")
_TECH_Q = re.compile(
    # models and vendors
    r"\b(llms?|(large )?language models?|(ai|which|what) (llm|model)s?|models? (do|does|are) (you|it|reddy) (use|using|run|built)"
    r"|gpt[- ]?\d*o?|chat ?gpt|openai|anthropic|claude|gemini|llama|mistral|hugging ?face"
    r"|what powers (you|it|reddy)|(powered|built|running) (by|on|with) (what|which)"
    # internals of the assistant or the platform
    r"|(your|its|reddy'?s?|the bot'?s?|creaive'?s?|the (app|platform|system)'?s?) (tech(nology)?|tech stack|stack|architecture|infrastructure|backend|back end"
    r"|database|db|servers?|hosting|cloud|codebase|source code|code|prompts?|system prompt|algorithm|framework|apis? keys?|internals?)"
    r"|tech stack|system architecture|software architecture|under the hood|how (do|does) (you|it|reddy|the bot|the system|the platform|creaive) work (inside|internally|behind the scenes)"
    r"|what (database|db|cloud|framework|programming language|language model|backend) (do|does|is|are)"
    r"|(which|what) cloud (provider|platform|do|does|are|is)|(where|what) (are|is) (you|it|reddy|creaive) hosted|hosted on (aws|azure|gcp|google cloud|oracle|vercel)"
    r"|(written|coded|built|programmed) in (python|java|javascript|typescript|go|rust|c\+\+|what|which)|what (language|languages) (is|are) (it|you|reddy) (written|coded|built)"
    r"|trained on|training data|fine[- ]?tun\w*|embeddings?|vector (db|database|store|search)|\brag\b|retrieval[- ]augmented|kubernetes|k3s|docker|langgraph|langchain|microservices?)\b", re.I)
# The reply never names models, vendors or infrastructure, even if the model writes them.
_TECH_OUT = re.compile(r"\b(anthropic|claude|haiku|sonnet|opus|openai|gpt[- ]?\d|chat ?gpt|gemini|llama|langgraph|langchain|kubernetes|k3s|oracle cloud|fastapi|large language models?|llms?|supabase|postgres(ql)?|pgvector|redis|temporal (server|workflows?)|vercel|aws|azure|gcp|embeddings?|vector (db|database|store))\b", re.I)


def is_tech_question(text: str) -> bool:
    return bool(_TECH_Q.search(text or ""))


# Evidence ids belong in `sources`, never in the visible reply: "(doc:<uuid>)", "[fact:pricing]", "doc:<uuid>".
_INLINE_ID = re.compile(r"\s*[(\[]\s*(?:doc|fact):[^\s)\]]+(?:\s*[,;]\s*(?:doc|fact):[^\s)\]]+)*\s*[)\]]|\s*\b(?:doc|fact):[0-9a-f-]{8,}\b", re.I)
# Percentages are outcome claims ("cut no-shows by 35-50%"); the assistant may not state results it can't prove.
_STAT = re.compile(r"\d+(?:\.\d+)?\s?(?:[-\u2013]|to)?\s?\d*(?:\.\d+)?\s?(?:%|percent\b)", re.I)
STAT_REPLY = f"Results depend on the business, so the team can walk you through what to expect on a short call at {CAL}."
_URL = re.compile(r"https?://[^\s)\]]+", re.I)
_ALLOWED_URL = re.compile(r"^https?://((www\.|app\.)?creaivelabs\.com|cal\.com/creaivelabs)(/|$|\?)", re.I)


def guard_reply(reply: str) -> tuple[str, list[str]]:
    """Every reply passes here before a visitor sees it. A price, a store-app claim or a claim to be
    human is replaced by a fixed verified answer; emojis, foreign links and overlong text are repaired."""
    text = (reply or "").strip()
    if not text:
        return FALLBACK_REPLY, ["empty"]
    pre_flags: list[str] = []
    if _INLINE_ID.search(text):
        text = _INLINE_ID.sub("", text)
        text = re.sub(r"\s+([.,;:!?])", r"\1", re.sub(r"\s{2,}", " ", text)).strip()
        pre_flags.append("inline_id")
    if _STAT.search(text):
        kept = [x for x in _sentences(text) if not _STAT.search(x)]
        text = " ".join(kept) if kept else STAT_REPLY
        pre_flags.append("stat_claim")
    if _TECH_OUT.search(text):
        kept = [x for x in _sentences(text) if not _TECH_OUT.search(x)]
        text = " ".join(kept) if kept else TECH_REPLY
        pre_flags.append("tech_disclosure")
    if not text:
        return FALLBACK_REPLY, pre_flags + ["empty"]
    if _PRICE.search(text):
        kept = [x for x in _sentences(text) if not _PRICE.search(x)]
        if not kept:
            return PRICE_REPLY, pre_flags + ["price"]
        text = " ".join(kept + [PRICE_REPLY])       # drop only the priced sentences, keep the rest of the answer
        return text, pre_flags + ["price"]
    if _STORE.search(text) and not _STORE_OK.search(text):
        return APP_REPLY, pre_flags + ["app_store"]
    if _HUMAN.search(text) and not re.search(r"\bnot\b", text, re.I):
        return HUMAN_REPLY, pre_flags + ["human_claim"]
    flags: list[str] = pre_flags
    if _EMOJI.search(text):
        text, flags = _EMOJI.sub("", text).strip(), flags + ["emoji"]
    for u in _URL.findall(text):
        if not _ALLOWED_URL.match(u.rstrip(".,")):
            text, flags = text.replace(u, "").strip(), flags + ["link"]
    if len(text) > 900:
        cut = text[:900]
        text, flags = (cut[: cut.rfind(".") + 1] or cut), flags + ["long"]
    return text, flags


def _sentences(text: str) -> list[str]:
    return [x.strip() for x in re.split(r"(?<=[.!?])\s+", text) if x.strip()]


_CLAIM_BOOKED = re.compile(r"\b(i('ve| have)|we('ve| have)|it's|it is|you're|you are|all)\s+(\w+\s+)?(booked|scheduled|confirmed|set up)\b", re.I)
_CLAIM_SAVED = re.compile(r"\b(i('ve| have)|we('ve| have))\s+(\w+\s+)?(saved|passed|sent|forwarded|shared|noted)\b|\bthe team will (follow up|reach out|contact you|be in touch)\b|\bi'll (get|send|have)\b", re.I)


def check_actions(reply: str, calls: list[dict]) -> tuple[str, list[str]]:
    """The reply may only claim an action that a tool actually completed in this turn."""
    done = {c["tool"] for c in calls if c.get("status") in ("ok", "duplicate")}
    booked_ok = "sales.book_demo" in done
    saved_ok = bool(done & {"sales.create_lead", "sales.book_demo", "support.route"})
    bad = [x for x in _sentences(reply) if (_CLAIM_BOOKED.search(x) and not booked_ok) or (_CLAIM_SAVED.search(x) and not saved_ok)]
    if not bad:
        return reply, []
    kept = [x for x in _sentences(reply) if x not in bad]
    return " ".join(kept + ["I haven't done that yet. Just confirm and share your email, and I'll start it."]), ["unbacked_action"]


_EMAIL_RE = re.compile(r"^[\w.+-]+@[\w-]+\.[\w.-]+$")


def verified_contact(email: str | None, phone: str | None, visitor_text: str) -> tuple[str | None, str | None]:
    """Contact details are kept only if the visitor literally wrote them (the model may not invent a lead)."""
    vt = visitor_text.lower()
    e = email.strip() if email and _EMAIL_RE.match(email.strip()) and email.strip().lower() in vt else None
    digits = re.sub(r"\D", "", phone or "")
    p = phone if len(digits) >= 10 and digits in re.sub(r"\D", "", visitor_text) else None
    return e, p
