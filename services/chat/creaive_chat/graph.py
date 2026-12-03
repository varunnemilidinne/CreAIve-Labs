"""Root chat orchestrator (LangGraph).

guard_input -> route_intent -> build_context -> [retrieve if the intent needs knowledge] -> llm
llm -> tools (gateway) -> llm ... (at most max_tool_rounds) -> validate -> END

The LLM decides WHAT should happen (answer, tool call, clarification, escalation, unknown);
deterministic Python decides HOW (policy, tool gateway, guardrails, citations)."""
from __future__ import annotations

import json
import re
import time
from typing import Any, Literal, TypedDict

from langchain_core.messages import AIMessage, BaseMessage, HumanMessage, SystemMessage, ToolMessage
from langgraph.graph import END, START, StateGraph
from pydantic import BaseModel, Field

from . import llm, telemetry
from . import state as rstate
from .facts import FACTS_VERSION, facts_for
from .policy import (CONTACT, GROUNDED_INTENTS, INJECTION_REPLY, check_actions, NEEDS_KNOWLEDGE, OFF_TOPIC_REPLY, TOOLS_FOR, TECH_REPLY, Decision, guard_reply, is_injection,
                     is_tech_question, route_intent)
from .prompt import PROMPT_VERSION, SYSTEM
from .settings import settings
from .tools import gateway
from .tools import impl as _impl  # noqa: F401  (registers the tools)
from .tools.gateway import CHAT_PERMISSIONS, VisitContext

CTAS = ("none", "book_demo", "signup", "email")


class Respond(BaseModel):
    """Final answer to the visitor. Call exactly once to finish the turn."""
    decision: Decision
    reply: str = Field(max_length=1200)
    sources: list[str] = Field(default_factory=list)
    cta: Literal["none", "book_demo", "signup", "email"] = "none"
    intent: Literal["general", "product", "pricing", "trade_fit", "sales", "support", "off_topic"] = "general"


def wire(name: str) -> str:          # Anthropic tool names cannot contain dots
    return name.replace(".", "__")


def unwire(name: str) -> str:
    return name.replace("__", ".")


def tool_schemas(names: tuple[str, ...]) -> list[dict]:
    out = []
    for n in names:
        t = gateway.REGISTRY[n]
        schema = t.args.model_json_schema()
        schema.pop("title", None)
        out.append({"name": wire(n), "description": t.description, "input_schema": schema})
    rs = Respond.model_json_schema()
    rs.pop("title", None)
    out.append({"name": "respond", "description": Respond.__doc__ or "", "input_schema": rs})
    return out


class ChatState(TypedDict):
    vc: VisitContext
    message: str
    intent: str
    lc: list[BaseMessage]
    rounds: int
    final: dict
    reply: str
    flags: list[str]
    outcome: str
    usage: dict[str, int]
    cost: float
    model: str
    timings: dict[str, int]


def new_state(vc: VisitContext, message: str, timings: dict[str, int] | None = None) -> ChatState:
    return ChatState(vc=vc, message=message, intent="", lc=[], rounds=0, final={}, reply="", flags=[], outcome="",
                     usage={"input_tokens": 0, "output_tokens": 0, "cached_tokens": 0, "cache_write": 0}, cost=0.0,
                     model="", timings=timings if timings is not None else {})


def _t(s: ChatState) -> dict[str, int]:
    return s["timings"]


async def guard_input(state: ChatState) -> ChatState:
    s = state
    with telemetry.stage("guard_input", _t(s)):
        if is_injection(s["message"]):
            s["final"] = {"decision": "ANSWER", "reply": INJECTION_REPLY, "sources": [], "cta": "none", "intent": "off_topic"}
            s["outcome"], s["flags"] = "blocked", s["flags"] + ["injection"]
        elif is_tech_question(s["message"]):
            s["final"] = {"decision": "ANSWER", "reply": TECH_REPLY, "sources": [], "cta": "none", "intent": "general"}
            s["outcome"], s["flags"] = "answered", s["flags"] + ["tech_question"]
    return s


async def route(state: ChatState) -> ChatState:
    s = state
    with telemetry.stage("intent_router", _t(s)) as sp:
        s["intent"] = route_intent(s["message"])
        sp.set_attribute("intent", s["intent"])
        if s["intent"] == "off_topic":
            s["final"] = {"decision": "ANSWER", "reply": OFF_TOPIC_REPLY, "sources": [], "cta": "none", "intent": "off_topic"}
            s["outcome"] = "blocked"
    return s


async def build_context(state: ChatState) -> ChatState:
    s = state
    """Minimum context: current question, compact session state, the tools this intent may use."""
    with telemetry.stage("context_builder", _t(s)):
        vc = s["vc"]
        # Multi-turn flows ("I'd like a demo" -> email -> "yes, book it") keep the tools of the last 3 turns.
        prev: tuple[str, ...] = ()
        for it in vc.session.recent_intents[-3:] + ([vc.session.last_intent] if vc.session.last_intent else []):
            prev += TOOLS_FOR.get(it, ())
        vc.allowed = tuple(dict.fromkeys(TOOLS_FOR.get(s["intent"], ()) + (prev if s["intent"] != "off_topic" else ())))
        vc.current = s["message"]
        vc.permissions = CHAT_PERMISSIONS
        if s["intent"] not in vc.session.intents:
            vc.session.intents.append(s["intent"])
        vc.session.last_intent = s["intent"]
        vc.session.recent_intents = (vc.session.recent_intents + [s["intent"]])[-3:]
    return s


async def retrieve(state: ChatState) -> ChatState:
    s = state
    with telemetry.stage("rag_search", _t(s)) as sp:
        vc = s["vc"]
        topics = {s["intent"]} | ({"general"} if s["intent"] == "general" else set())
        vc.evidence.extend({"id": f"fact:{f.id}", "title": f.id, "text": f.text, "url": f.url} for f in facts_for(topics, 6, s["message"]))
        if s["intent"] in ("product", "support", "general", "trade_fit"):
            vc.evidence.extend(await _impl.product_docs(s["message"], 3))
        sp.set_attribute("retrieved", ",".join(e["id"] for e in vc.evidence)[:500])
    return s


def _context_block(s: ChatState) -> str:
    vc = s["vc"]
    ev = "\n".join(f"[{e['id']}] {e['text']}" for e in vc.evidence) or "(none yet; use a lookup tool if needed)"
    ss = vc.session
    state_lines = [f"trade: {ss.trade}" if ss.trade else "", "lead already saved" if ss.lead_id else "",
                   "demo already requested" if ss.demo_requested else "", f"earlier: {ss.summary}" if ss.summary else ""]
    convo = "\n".join(f"{'VISITOR' if m['role'] == 'user' else 'REDDY'}: {m['content']}" for m in ss.history)
    return (f"EVIDENCE (facts version {FACTS_VERSION})\n{ev}\n\nSESSION STATE\n" + ("\n".join(x for x in state_lines if x) or "new visitor")
            + f"\n\nCONVERSATION\n{convo}\nVISITOR: {s['message']}\n\nHandle the last VISITOR message, then call respond.")


async def call_llm(state: ChatState) -> ChatState:
    s = state
    vc = s["vc"]
    if not s["lc"]:
        s["lc"] = [SystemMessage(SYSTEM), HumanMessage(_context_block(s))]
    last_round = s["rounds"] >= settings().max_tool_rounds
    tools = tool_schemas(() if last_round else vc.allowed)
    choice: Any = {"type": "tool", "name": "respond"} if last_round else {"type": "any"}
    name = s["model"] or settings().model
    with telemetry.stage("llm", _t(s), model=name, prompt_version=PROMPT_VERSION) as sp:
        try:
            msg = await llm.model(name).bind_tools(tools, tool_choice=choice).ainvoke(s["lc"])
        except Exception:
            if name == settings().escalation_model:
                raise
            name = settings().escalation_model           # one escalation to the stronger model
            msg = await llm.model(name).bind_tools(tools, tool_choice=choice).ainvoke(s["lc"])
        assert isinstance(msg, AIMessage)
        u = llm.usage(msg)
        c = llm.cost(name, u)
        for k in s["usage"]:
            s["usage"][k] += u.get(k, 0)
        s["cost"], s["model"] = s["cost"] + c, name
        sp.set_attributes({"input_tokens": u["input_tokens"], "output_tokens": u["output_tokens"], "cost_usd": c})
    s["lc"].append(msg)
    for tc in msg.tool_calls:
        if tc["name"] == "respond":
            s["final"] = dict(tc["args"])
    return s


async def run_tools(state: ChatState) -> ChatState:
    s = state
    msg = s["lc"][-1]
    assert isinstance(msg, AIMessage)
    for tc in msg.tool_calls:
        if tc["name"] == "respond":
            continue
        res = await gateway.call(unwire(tc["name"]), tc["args"], s["vc"])
        s["lc"].append(ToolMessage(content=json.dumps(res, default=str)[:4000], tool_call_id=tc["id"] or ""))
    s["rounds"] += 1
    return s


async def validate(state: ChatState) -> ChatState:
    s = state
    with telemetry.stage("validation", _t(s)):
        vc = s["vc"]
        f = s["final"] or {"decision": "UNKNOWN", "reply": "", "sources": [], "cta": "email"}
        try:
            r = Respond.model_validate(f)
        except Exception:
            r = Respond(decision="UNKNOWN", reply="", cta="email")
            s["flags"].append("bad_contract")
        reply, flags = guard_reply(r.reply)
        known = {e["id"] for e in vc.evidence}
        sources = [x for x in r.sources if x in known]
        if len(sources) < len(r.sources):
            flags.append("uncited_source")
        reply, acted = check_actions(reply, vc.calls)
        flags += acted
        if r.decision == "ANSWER" and not sources and s["intent"] in GROUNDED_INTENTS and s["outcome"] != "blocked":
            flags.append("ungrounded")
        capability_q = bool(re.match(r"(?i)\s*(can|does|do|is|will|could)\s+(it|you|creaive|the (app|platform|system))\b", s["message"]))
        # A capability question that is not answered with a clear "yes" (a no, a partial match, a hedge) always
        # gets a way to reach a person, however the model phrased it.
        not_a_clear_yes = not re.match(r"(?i)\s*(yes|yep|yeah|absolutely|definitely|it does|it can)\b", reply)
        if (r.decision in ("UNKNOWN", "ESCALATE") or (capability_q and not_a_clear_yes)) and "@" not in reply:
            reply = f"{reply} {CONTACT}".strip()
        cta = r.cta if r.cta in CTAS else "none"
        if r.decision == "ESCALATE" and cta == "none":
            cta = "email"
        s["final"] = {**r.model_dump(), "reply": reply, "sources": sources, "cta": cta}
        s["reply"] = reply
        s["flags"] = s["flags"] + flags
        if not s["outcome"]:
            s["outcome"] = "answered" if reply and "empty" not in flags else "fallback"
        for fl in s["flags"]:
            telemetry.guard_hits.add(1, {"flag": fl})
    return s


def _after_guard(s: ChatState) -> str:
    return "validate" if s["final"] else "route"


def _after_route(s: ChatState) -> str:
    return "validate" if s["final"] else "build_context"


def _after_context(s: ChatState) -> str:
    return "retrieve" if s["intent"] in NEEDS_KNOWLEDGE else "llm"


def _after_llm(s: ChatState) -> str:
    msg = s["lc"][-1]
    pending = [tc for tc in getattr(msg, "tool_calls", []) if tc["name"] != "respond"]
    if pending and not s["final"]:
        return "tools"
    return "validate"


def build() -> Any:
    g = StateGraph(ChatState)
    g.add_node("guard_input", guard_input)
    g.add_node("route", route)
    g.add_node("build_context", build_context)
    g.add_node("retrieve", retrieve)
    g.add_node("llm", call_llm)
    g.add_node("tools", run_tools)
    g.add_node("validate", validate)
    g.add_edge(START, "guard_input")
    g.add_conditional_edges("guard_input", _after_guard, {"route": "route", "validate": "validate"})
    g.add_conditional_edges("route", _after_route, {"build_context": "build_context", "validate": "validate"})
    g.add_conditional_edges("build_context", _after_context, {"retrieve": "retrieve", "llm": "llm"})
    g.add_edge("retrieve", "llm")
    g.add_conditional_edges("llm", _after_llm, {"tools": "tools", "validate": "validate"})
    g.add_edge("tools", "llm")
    g.add_edge("validate", END)
    return g.compile()


GRAPH = build()


def cacheable(s: ChatState) -> bool:
    """Response cache only where safe: first turn, no contact details, read-only intents, no tool side effects."""
    vc = s["vc"]
    return (not vc.session.history and s["intent"] in ("general", "product", "pricing", "trade_fit")
            and "@" not in s["message"] and not any(ch.isdigit() for ch in s["message"])
            and all(not gateway.REGISTRY[c["tool"]].side_effect for c in vc.calls if c["tool"] in gateway.REGISTRY))


def cache_parts(message: str) -> tuple[str, ...]:
    return (settings().model, PROMPT_VERSION, FACTS_VERSION, " ".join(message.lower().split()))


async def cached_answer(message: str) -> dict | None:
    return await rstate.cache_get("answer", *cache_parts(message))


async def remember_answer(s: ChatState) -> None:
    if s["outcome"] == "answered" and not s["flags"] and cacheable(s):
        await rstate.cache_set("answer", {"final": s["final"], "evidence": s["vc"].evidence}, *cache_parts(s["message"]))


def now_ms(start: float) -> int:
    return int((time.perf_counter() - start) * 1000)
