"""Lazy tool discovery (section 19): never expose every tool.

request -> domain router (keywords) -> tool search within the matched domains
-> 3-8 tools, filtered by the agent's role and the caller's permissions.
"Book Sarah Friday" loads booking + customer + staff tools only.
"""
from __future__ import annotations

import re

from ..observability.context import RequestContext
from ..observability.tracing import set_output, span
from . import registry
from .registry import AgentRole, ToolSpec

DOMAIN_TERMS: dict[str, tuple[str, ...]] = {
    "booking": ("book", "booking", "appointment", "reservation", "reserve", "schedule", "reschedule", "cancel", "slot", "available", "friday",
                "monday", "tuesday", "wednesday", "thursday", "saturday", "sunday", "tomorrow", "tonight", "table for"),
    "customer": ("customer", "client", "caller", "patient", "guest", "who is", "history", "preferences"),
    "staff": ("staff", "crew", "employee", "groomer", "technician", "assign", "team", "stylist"),
    "calls": ("call", "calls", "voicemail", "rang", "missed call", "phone agent"),
    "orders": ("order", "orders", "kitchen", "pickup", "delivery", "ticket"),
    "sms": ("text", "sms", "message", "remind", "blast", "notify"),
    "review": ("review", "rating", "stars", "google review"),
    "analytics": ("how many", "revenue", "stats", "summary", "busy", "count", "trend", "this week", "today's"),
    "knowledge": ("policy", "hours", "what is", "why", "how do", "services", "trade", "industry", "license", "regulation"),
    "research": ("research", "look up", "find out", "sources", "web", "search online", "rules", "licensing"),
    "config": ("configure", "configuration", "setup", "set up", "module", "dashboard", "enable", "disable"),
}
# Domains that usually travel together (booking needs the customer and staff).
COMPANIONS = {"booking": ("customer", "staff"), "review": ("customer",), "sms": ("customer",), "research": ("knowledge",)}
MAX_TOOLS, MIN_TOOLS = 8, 3


def route_domains(text: str) -> list[str]:
    t = text.lower()
    scores = {d: sum(1 for term in terms if term in t) for d, terms in DOMAIN_TERMS.items()}
    hits = [d for d, s in sorted(scores.items(), key=lambda kv: -kv[1]) if s > 0]
    for d in list(hits):
        hits += [c for c in COMPANIONS.get(d, ()) if c not in hits]
    return hits


def _score(tool: ToolSpec, text: str, domains: list[str]) -> float:
    words = set(re.findall(r"[a-z]{3,}", text.lower()))
    kw = sum(1 for k in tool.keywords if k in text.lower() or k in words)
    domain_bonus = 3 - min(domains.index(tool.domain), 2) if tool.domain in domains else 0
    prepare_bonus = 0.5 if tool.tool_id.endswith(".prepare") else 0
    return domain_bonus + kw * 0.5 + prepare_bonus - (0.3 if not tool.read_only else 0)


def discover(ctx: RequestContext, text: str, role: AgentRole = "assistant", limit: int = MAX_TOOLS) -> list[ToolSpec]:
    with span("tool discovery", "tool", input={"text": text[:300], "role": role}) as s:
        domains = route_domains(text)
        candidates = [t for t in registry.all_tools() if t.enabled and role in t.roles
                      and all(ctx.can(p) for p in t.required_permissions)]
        if domains:
            in_domain = [t for t in candidates if t.domain in domains]
            ranked = sorted(in_domain, key=lambda t: -_score(t, text, domains))
        else:
            ranked = sorted(candidates, key=lambda t: -_score(t, text, []))[:MIN_TOOLS]
        chosen = ranked[:limit]
        s.set_attribute("domains", ",".join(domains))
        set_output(s, [t.tool_id for t in chosen])
        return chosen
