"""creaive-chat-api: the FastAPI AI gateway for the creaivelabs.com assistant.

POST /v1/chat/stream   Server-Sent Events: stage events, then the validated reply in chunks, then done
POST /v1/chat          same turn, one JSON response
GET  /v1/chat/session/{id}   conversation recovery
GET  /v1/signup-draft/{code} the business details a visitor entered in the ChatGPT card, read by the signup page
POST /v1/chat/feedback
/mcp                   the tool gateway over MCP (streamable HTTP)
/app                   the public CreAIve Labs app for ChatGPT (MCP Apps: card widget + demo form)
GET  /healthz /readyz"""
from __future__ import annotations

import asyncio
import hmac
import json
import re
import time
from typing import Any, AsyncIterator, Awaitable, Callable

from fastapi import FastAPI, Header, HTTPException, Request
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import JSONResponse, StreamingResponse
from opentelemetry.instrumentation.fastapi import FastAPIInstrumentor
from pydantic import BaseModel, Field, field_validator

from . import state, store, telemetry
from .graph import GRAPH, cached_answer, new_state, remember_answer
from .policy import FALLBACK_REPLY, LIMIT_REPLY, clean_text, hash_ip
from .prompt import PROMPT_ID, PROMPT_VERSION
from .settings import settings
from .tools.gateway import VisitContext

Emit = Callable[[dict], Awaitable[None]]
_SESSION_RE = re.compile(r"^[A-Za-z0-9_-]{8,80}$")
_DRAFT_RE = re.compile(r"^[A-Za-z0-9_-]{40,64}$")


class ChatIn(BaseModel):
    session_id: str
    message: str = Field(min_length=1, max_length=4000)
    page: str | None = Field(default=None, max_length=300)
    ip: str | None = Field(default=None, max_length=100)
    user_agent: str | None = Field(default=None, max_length=300)

    @field_validator("session_id")
    @classmethod
    def _sid(cls, v: str) -> str:
        if not _SESSION_RE.match(v):
            raise ValueError("invalid session id")
        return v


class FeedbackIn(BaseModel):
    session_id: str
    message_id: str = Field(min_length=10, max_length=60)
    value: int = Field(ge=-1, le=1)


def _auth(token: str | None) -> None:
    expected = settings().site_token
    if not expected or not token or not hmac.compare_digest(token, expected):
        raise HTTPException(401, "unauthorized")


def _sources(final: dict, evidence: list[dict]) -> list[dict]:
    by = {e["id"]: e for e in evidence}
    return [{"id": i, "title": by[i].get("title", ""), "url": by[i].get("url", "")} for i in final.get("sources", []) if i in by]


async def run_turn(body: ChatIn, emit: Emit) -> dict:
    started = time.perf_counter()
    with telemetry.tracer.start_as_current_span("chat.turn", attributes={"session_id": body.session_id}) as root:
        tid = telemetry.trace_id()
        timings: dict[str, int] = {}
        with telemetry.stage("gateway", timings):
            message = clean_text(body.message)
            ip_hash = hash_ip(body.ip)
        if not message:
            raise HTTPException(422, "empty message")
        async with state.session_lock(body.session_id) as got:
            if not got:
                raise HTTPException(409, "a reply is still in progress for this chat")
            session = await state.load_session(body.session_id)
            session.page = session.page or body.page
            vc = VisitContext(session=session, allowed=(), permissions=frozenset(), trace_id=tid)
            s = new_state(vc, message, timings)
            why = await state.rate_limited(session, ip_hash)
            if not why and await state.spent_today() >= settings().daily_cost_cap_usd:
                why = "cost_cap"
            try:
                await store.upsert_session(body.session_id, ip_hash=ip_hash, first_page=body.page if not session.turns else None,
                                           user_agent=body.user_agent if not session.turns else None)
                user_id = await store.add_message({"session_id": body.session_id, "turn": session.turns + 1, "role": "user",
                                                   "content": message, "page": body.page, "trace_id": tid})
            except Exception:
                user_id = None
            if why:
                s.update({"final": {"decision": "UNKNOWN", "reply": LIMIT_REPLY, "sources": [], "cta": "email", "intent": "general"},
                          "reply": LIMIT_REPLY, "outcome": "rate_limited", "flags": [why], "intent": "general"})
            else:
                hit = await cached_answer(message) if not session.history else None
                if hit:
                    vc.evidence = hit["evidence"]
                    s.update({"final": hit["final"], "reply": hit["final"]["reply"], "outcome": "answered", "intent": hit["final"].get("intent", "general")})
                    s["flags"] = ["cache_hit"]
                else:
                    try:
                        async for upd in GRAPH.astream(s, stream_mode="updates"):
                            for node, val in upd.items():
                                await emit({"type": "stage", "stage": node})
                                if isinstance(val, dict):
                                    s.update(val)  # type: ignore[typeddict-item]  (LangGraph returns partial state)
                        await remember_answer(s)
                    except Exception as e:
                        root.record_exception(e)
                        s.update({"final": {"decision": "UNKNOWN", "reply": FALLBACK_REPLY, "sources": [], "cta": "email",
                                            "intent": s["intent"] or "general"}, "reply": FALLBACK_REPLY, "outcome": "fallback"})
                        s["flags"] = s["flags"] + ["model_error"]
            # stream the validated reply
            ttft: int | None = None
            words = s["reply"].split(" ")
            for i in range(0, len(words), 4):
                if ttft is None:
                    ttft = int((time.perf_counter() - started) * 1000)
                await emit({"type": "delta", "text": " ".join(words[i:i + 4]) + (" " if i + 4 < len(words) else "")})
            final = s["final"]
            session.history += [{"role": "user", "content": message}, {"role": "assistant", "content": s["reply"]}]
            session.turns += 1
            await state.save_session(session)
            latency = int((time.perf_counter() - started) * 1000)
            u = s["usage"]
            cost = float(s["cost"])
            if cost:
                await state.add_spend(cost)
            msg_id = None
            try:
                msg_id = await store.add_message({
                    "session_id": body.session_id, "turn": session.turns, "role": "assistant", "content": s["reply"], "page": body.page,
                    "intent": s["intent"], "decision": final.get("decision"), "outcome": s["outcome"], "cta": final.get("cta"),
                    "sources": final.get("sources", []), "flags": s["flags"], "tools": [c["tool"] for c in vc.calls],
                    "timings": timings, "latency_ms": latency, "ttft_ms": ttft, "input_tokens": u.get("input_tokens"),
                    "output_tokens": u.get("output_tokens"), "cached_tokens": u.get("cached_tokens"), "cost_usd": round(cost, 6),
                    "model": s["model"], "prompt_version": PROMPT_VERSION, "trace_id": tid})
                if user_id:
                    await store.set_intent(user_id, s["intent"])
                await store.upsert_session(body.session_id, turns=session.turns, intents=session.intents, trade=session.trade,
                                           lead_id=session.lead_id, demo_requested=session.demo_requested)
                await store.record_trace({
                    "trace_id": tid, "feature": "site_chat", "task_type": s["intent"], "model": s["model"], "provider": "anthropic",
                    "prompt_id": PROMPT_ID, "prompt_version": int(PROMPT_VERSION), "input_tokens": u.get("input_tokens", 0),
                    "output_tokens": u.get("output_tokens", 0), "cached_input_tokens": u.get("cached_tokens", 0), "cost_usd": cost,
                    "latency_ms": latency, "status": "success" if s["outcome"] == "answered" else ("rejected" if s["outcome"] in ("blocked", "rate_limited") else "error"),
                    "session_id": body.session_id, "tools_invoked": [c["tool"] for c in vc.calls],
                    "retrieved_source_ids": store.uuid_ids([e["id"] for e in vc.evidence])[:40], "final_result": {"decision": final.get("decision"), "cta": final.get("cta"),
                    "sources": [e["id"] for e in vc.evidence][:40],
                    "flags": s["flags"], "outcome": s["outcome"]}, "versions": {"prompt.site_chat": PROMPT_VERSION}})
            except Exception as e:
                root.record_exception(e)
            attrs = {"outcome": s["outcome"], "intent": s["intent"], "decision": final.get("decision", "")}
            telemetry.turns.add(1, attrs)
            telemetry.latency_ms.record(latency, attrs)
            if ttft is not None:
                telemetry.ttft_ms.record(ttft, attrs)
            if cost:
                telemetry.cost_usd.add(cost, {"model": s["model"]})
            root.set_attributes({**attrs, "latency_ms": latency, "cost_usd": cost, "tools": ",".join(c["tool"] for c in vc.calls)})
            done = {"type": "done", "message_id": msg_id, "reply": s["reply"], "decision": final.get("decision"), "cta": final.get("cta", "none"),
                    "sources": _sources(final, vc.evidence), "trace_id": tid, "latency_ms": latency, "ttft_ms": ttft}
            await emit(done)
            return done


def create_app() -> FastAPI:
    telemetry.setup()
    from contextlib import asynccontextmanager

    from .chatgpt_app import app_app, mcp as public_mcp, read_signup_draft
    from .mcp_server import mcp_app, mcp_lifespan

    @asynccontextmanager
    async def lifespan(a: Any) -> AsyncIterator[None]:
        async with mcp_lifespan(a), public_mcp.session_manager.run():
            yield

    app = FastAPI(title="creaive-chat-api", version=settings().version, lifespan=lifespan)
    app.add_middleware(CORSMiddleware, allow_origins=list(settings().allowed_origins), allow_methods=["POST", "GET"],
                       allow_headers=["content-type", "x-site-token"])
    FastAPIInstrumentor.instrument_app(app)

    @app.get("/healthz")
    async def healthz() -> dict:
        return {"ok": True, "service": "creaive-chat-api", "version": settings().version}

    @app.get("/readyz")
    async def readyz() -> JSONResponse:
        try:
            await asyncio.wait_for(state.redis().ping(), 2)
            return JSONResponse({"ok": True})
        except Exception:
            return JSONResponse({"ok": False, "redis": "down"}, status_code=503)

    @app.post("/v1/chat")
    async def chat(body: ChatIn, x_site_token: str | None = Header(default=None)) -> dict:
        _auth(x_site_token)

        async def ignore(_: dict) -> None:
            return None
        return await run_turn(body, ignore)

    @app.post("/v1/chat/stream")
    async def chat_stream(body: ChatIn, x_site_token: str | None = Header(default=None)) -> StreamingResponse:
        _auth(x_site_token)
        q: asyncio.Queue[dict | None] = asyncio.Queue()

        async def emit(ev: dict) -> None:
            await q.put(ev)

        async def worker() -> None:
            try:
                await run_turn(body, emit)
            except HTTPException as e:
                await q.put({"type": "error", "status": e.status_code, "message": str(e.detail)})
            except Exception:
                await q.put({"type": "error", "status": 500, "message": FALLBACK_REPLY})
            finally:
                await q.put(None)

        async def events() -> AsyncIterator[str]:
            task = asyncio.create_task(worker())
            while (ev := await q.get()) is not None:
                yield f"event: {ev['type']}\ndata: {json.dumps(ev)}\n\n"
            await task
        return StreamingResponse(events(), media_type="text/event-stream",
                                 headers={"Cache-Control": "no-cache", "X-Accel-Buffering": "no"})

    @app.get("/v1/chat/session/{session_id}")
    async def session(session_id: str, x_site_token: str | None = Header(default=None)) -> dict:
        _auth(x_site_token)
        if not _SESSION_RE.match(session_id):
            raise HTTPException(422, "invalid session id")
        s = await state.load_session(session_id)
        return {"session_id": session_id, "messages": s.history, "turns": s.turns}

    @app.post("/v1/chat/feedback")
    async def feedback(body: FeedbackIn, x_site_token: str | None = Header(default=None)) -> dict:
        _auth(x_site_token)
        await store.set_feedback(body.message_id, body.value)
        return {"ok": True}

    @app.get("/v1/signup-draft/{code}")
    async def signup_draft(code: str) -> JSONResponse:
        # Public by design: the 256-bit code in the link is the key, it lives 30 minutes, and what it unlocks is
        # the store name, address and description the visitor typed. Readable only from the signup page's origin.
        headers = {"Access-Control-Allow-Origin": settings().signup_origin, "Vary": "Origin", "Cache-Control": "no-store"}
        if not _DRAFT_RE.match(code):
            return JSONResponse({"error": "not_found"}, status_code=404, headers=headers)
        try:
            draft = await read_signup_draft(code)
        except Exception:
            return JSONResponse({"error": "unavailable"}, status_code=503, headers=headers)
        if not draft:
            return JSONResponse({"error": "not_found"}, status_code=404, headers=headers)
        return JSONResponse(draft, headers=headers)

    app.mount("/mcp", mcp_app)
    app.mount("/app", app_app)   # public CreAIve Labs app for ChatGPT / MCP Apps hosts (no sign-in, see chatgpt_app.py)
    return app


app = create_app()
