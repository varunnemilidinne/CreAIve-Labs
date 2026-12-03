"""Intent + complexity router (sections 6 and 7). Deterministic rules first; a
small model only when rules are not confident. Decision, confidence, latency
and cost are stored on the trace; corrections arrive as ai_feedback
(kind=corrected, target=router)."""
from __future__ import annotations

import re
import time
from dataclasses import dataclass
from enum import Enum

from pydantic import BaseModel, Field

from ..models.types import ModelRequest
from ..observability.context import RequestContext
from ..observability.traces import TraceRecorder
from ..observability.tracing import set_output, span
from ..prompts import registry as prompts
from .model_router import TaskClass, plan


class Intent(str, Enum):
    DB_QUERY = "DB_QUERY"
    BUSINESS_KNOWLEDGE = "BUSINESS_KNOWLEDGE"
    CUSTOMER_KNOWLEDGE = "CUSTOMER_KNOWLEDGE"
    TRADE_KNOWLEDGE = "TRADE_KNOWLEDGE"
    PRODUCT_KNOWLEDGE = "PRODUCT_KNOWLEDGE"
    ANALYSIS = "ANALYSIS"
    ACTION = "ACTION"
    WEB_RESEARCH = "WEB_RESEARCH"
    COMPLEX_PLANNING = "COMPLEX_PLANNING"
    GENERAL_CHAT = "GENERAL_CHAT"


RULES: list[tuple[Intent, float, re.Pattern]] = [
    (Intent.COMPLEX_PLANNING, 0.95, re.compile(r"\b(configure|set ?up|redesign|rebuild)\b.*\b(business|dashboard|account|everything)\b", re.I)),
    (Intent.DB_QUERY, 0.9, re.compile(r"\b(how many|number of|count|list|show( me)?)\b.*\b(appointments?|bookings?|reservations?|orders?|calls?|customers?)\b", re.I)),
    (Intent.ACTION, 0.9, re.compile(r"^\s*(please\s+)?(book|schedule|reschedule|cancel|text|send|remind|mark|assign|create|add|request a review)\b", re.I)),
    (Intent.ACTION, 0.8, re.compile(r"\b(book|reschedule|cancel)\b.*\b(for|at|on|tomorrow|today|monday|tuesday|wednesday|thursday|friday|saturday|sunday)\b", re.I)),
    (Intent.WEB_RESEARCH, 0.85, re.compile(r"\b(licen[cs]e|permit|regulation|law|legal requirement|certification|insurance requirement)s?\b", re.I)),
    (Intent.ANALYSIS, 0.8, re.compile(r"\b(why|trend|dropping|declin|compare|forecast|what should i do)\b", re.I)),
    (Intent.PRODUCT_KNOWLEDGE, 0.85, re.compile(r"\bhow (does|do i use) (the )?(creaive|app|dashboard|\w+ module|reviews module|crew portal)\b", re.I)),
    (Intent.CUSTOMER_KNOWLEDGE, 0.8, re.compile(r"\bwhat does \w+ (usually|normally|always)\b|\b(customer|client|caller)'?s? (history|preferences)\b", re.I)),
    (Intent.BUSINESS_KNOWLEDGE, 0.8, re.compile(r"\b(our|my|your) (hours|services|prices|address|service area|policy|menu)\b|\bdo (we|you) (offer|open|deliver)\b", re.I)),
    (Intent.TRADE_KNOWLEDGE, 0.75, re.compile(r"\b(what should a|how do .* (businesses|companies)|industry|typical(ly)?|best practice)\b", re.I)),
    (Intent.GENERAL_CHAT, 0.9, re.compile(r"^\s*(hi|hello|hey|thanks|thank you|good (morning|afternoon|evening))( there| team| all| so much)?\b[\s!.]*$", re.I)),
]
THRESHOLD = 0.75

TASK_FOR_INTENT = {
    Intent.DB_QUERY: TaskClass.SIMPLE_ACTION, Intent.BUSINESS_KNOWLEDGE: TaskClass.TENANT_QA,
    Intent.CUSTOMER_KNOWLEDGE: TaskClass.CUSTOMER_KNOWLEDGE, Intent.TRADE_KNOWLEDGE: TaskClass.RAG_QA,
    Intent.PRODUCT_KNOWLEDGE: TaskClass.RAG_QA, Intent.ANALYSIS: TaskClass.ANALYSIS, Intent.ACTION: TaskClass.SIMPLE_ACTION,
    Intent.WEB_RESEARCH: TaskClass.RESEARCH, Intent.COMPLEX_PLANNING: TaskClass.COMPLEX_PLANNING, Intent.GENERAL_CHAT: TaskClass.SIMPLE_ACTION,
}


@dataclass
class RouteDecision:
    intent: Intent
    confidence: float
    method: str          # rule | model | fallback
    latency_ms: float
    cost_usd: float = 0.0
    rule: str | None = None

    def as_dict(self) -> dict:
        return {"intent": self.intent.value, "confidence": self.confidence, "method": self.method,
                "latency_ms": round(self.latency_ms, 1), "cost_usd": round(self.cost_usd, 6), "rule": self.rule}


class ModelRoute(BaseModel):
    intent: Intent
    confidence: float = Field(ge=0, le=1)


def rule_route(text: str) -> tuple[Intent, float, str] | None:
    best = None
    for intent, conf, pat in RULES:
        if pat.search(text) and (best is None or conf > best[1]):
            best = (intent, conf, pat.pattern[:60])
    return best


async def route(ctx: RequestContext, rec: TraceRecorder, text: str) -> RouteDecision:
    from ..runtime import runtime
    started = time.perf_counter()
    with span("intent router", "router", input={"text": text[:300]}) as s:
        hit = rule_route(text)
        if hit and hit[1] >= THRESHOLD:
            d = RouteDecision(hit[0], hit[1], "rule", (time.perf_counter() - started) * 1000, rule=hit[2])
        else:
            cost_before = rec.cost_usd
            prompt = await prompts.get("router", ctx)
            try:
                resp = await runtime.call_model(ctx, rec, await plan(TaskClass.ROUTING, ctx, allow_escalation=False), ModelRequest(
                    system=prompt.body, messages=[{"role": "user", "content": text[:2000]}], max_tokens=100, temperature=0,
                    response_schema=ModelRoute.model_json_schema(), response_schema_name="route"),
                    validate=lambda r: (_valid(r.structured), "intent and confidence required"))
                m = ModelRoute.model_validate(resp.structured)
                d = RouteDecision(m.intent, m.confidence, "model", (time.perf_counter() - started) * 1000, rec.cost_usd - cost_before)
            except Exception:
                intent = hit[0] if hit else Intent.GENERAL_CHAT
                d = RouteDecision(intent, hit[1] if hit else 0.3, "fallback", (time.perf_counter() - started) * 1000, rec.cost_usd - cost_before)
        s.set_attribute("intent", d.intent.value)
        s.set_attribute("confidence", d.confidence)
        set_output(s, d.as_dict())
        rec.router_result = {**(rec.router_result or {}), "intent": d.as_dict()}
        return d


def _valid(x) -> bool:
    try:
        ModelRoute.model_validate(x)
        return True
    except Exception:
        return False
