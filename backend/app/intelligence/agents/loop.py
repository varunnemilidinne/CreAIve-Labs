"""Agent harness (section 23): one loop for every reasoning agent.

Agents reason; tools act. The loop exposes only the tools it is given (lazy
discovery happens before), executes tool calls through the guarded executor,
feeds back compact results, replaces long history with structured state, and
ends with a structured result validated by Pydantic (bounded repairs), or
fails honestly after max_steps.
"""
from __future__ import annotations

import json
from dataclasses import dataclass, field
from typing import Any

from pydantic import BaseModel, ValidationError

from ..context.compiler import CORE_POLICY
from ..memory.working import TaskState, compact_tool_result, edit_history
from ..models.types import ModelRequest
from ..observability.context import RequestContext
from ..observability.traces import TraceRecorder
from ..observability.tracing import set_output, span
from ..prompts import registry as prompts
from ..router.model_router import TaskClass, plan
from ..tools import executor
from ..tools.registry import AgentRole, ToolSpec

EMIT = "emit_result"
KEEP_RECENT_TOOL_TURNS = 1


def with_rolling_cache(messages: list[dict]) -> list[dict]:
    """Prompt caching for multi-step agents: mark the latest message as a cache
    breakpoint so the next step re-reads the whole earlier conversation from the
    provider cache. Only one message breakpoint is kept (system uses up to 2)."""
    out = []
    for i, m in enumerate(messages):
        content = m["content"]
        blocks = [{"type": "text", "text": content}] if isinstance(content, str) else [dict(b) for b in content]
        blocks = [{k: v for k, v in b.items() if k != "cache_control"} for b in blocks]
        if i == len(messages) - 1 and blocks and blocks[-1].get("type") in ("text", "tool_result"):
            blocks[-1]["cache_control"] = {"type": "ephemeral"}
        out.append({**m, "content": blocks})
    return out


def clear_stale_tool_outputs(messages: list[dict]) -> int:
    """Context editing: tool results older than the latest turn are replaced by
    a short reference (their full content stays in the trace). Returns chars saved."""
    saved = 0
    idx = [i for i, m in enumerate(messages) if m["role"] == "user" and isinstance(m["content"], list)
           and any(b.get("type") == "tool_result" for b in m["content"])]
    for i in idx[:-KEEP_RECENT_TOOL_TURNS]:
        new = []
        for b in messages[i]["content"]:
            if b.get("type") == "tool_result" and isinstance(b.get("content"), str) and len(b["content"]) > 400 \
                    and not b["content"].startswith("[earlier result"):
                saved += len(b["content"]) - 300
                b = {**b, "content": "[earlier result, already used; key facts]: " + b["content"][:240]}
            new.append(b)
        messages[i] = {**messages[i], "content": new}
    return saved


@dataclass
class AgentResult:
    structured: Any = None
    text: str = ""
    steps: int = 0
    tool_calls: list[dict] = field(default_factory=list)
    approvals: list[dict] = field(default_factory=list)
    stop_reason: str | None = None
    completed: bool = False
    error: str | None = None


def web_search_tool(max_uses: int = 4, allowed_domains: list[str] | None = None) -> dict:
    t: dict = {"type": "web_search_20250305", "name": "web_search", "max_uses": max_uses}
    if allowed_domains:
        t["allowed_domains"] = allowed_domains
    return t


async def run_agent(ctx: RequestContext, rec: TraceRecorder, *, role: AgentRole, prompt_id: str, task: TaskClass,
                    user_content: str | list, tools: list[ToolSpec] = (), server_tools: list[dict] = (),
                    response_model: type[BaseModel] | None = None, semi_stable: str | None = None, max_steps: int = 8,
                    max_tokens: int = 2048, signals: tuple = (), state: TaskState | None = None,
                    temperature: float | None = 0.2) -> AgentResult:
    from ..runtime import runtime
    prompt = await prompts.get(prompt_id, ctx)
    rec.prompt_id, rec.prompt_version = prompt.prompt_id, prompt.version
    rec.versions = {**rec.versions, f"prompt.{prompt.prompt_id}": prompt.version}
    system = [{"type": "text", "text": CORE_POLICY + "\n\n" + prompt.body, "cache_control": {"type": "ephemeral"}}]
    if semi_stable:
        system.append({"type": "text", "text": semi_stable, "cache_control": {"type": "ephemeral"}})
    tool_defs = [t.model_schema() for t in tools] + list(server_tools)
    if response_model is not None:
        schema = response_model.model_json_schema()
        tool_defs.append({"name": EMIT, "description": "Call exactly once when finished, with the final structured result.",
                          "input_schema": schema})
    rec.tools_exposed = sorted({*rec.tools_exposed, *[t.tool_id for t in tools], *[s.get("name", "") for s in server_tools]})
    route = await plan(task, ctx, signals=signals, needs_tools=bool(tool_defs))
    messages: list[dict] = [{"role": "user", "content": user_content}]
    state = state or TaskState(goal=prompt.purpose)
    # The original request must survive context editing (compaction keeps state, not raw history).
    state.remember("original_request", user_content[:3000] if isinstance(user_content, str) else "see first message")
    result = AgentResult()
    repairs = 0
    for step in range(max_steps):
        result.steps = step + 1
        last_step = step == max_steps - 1
        with span(f"agent {role} step {step + 1}", "agent", role=role, step=step + 1) as s:
            s.set_attribute("context_chars_cleared", clear_stale_tool_outputs(messages))
            req = ModelRequest(system=system, messages=with_rolling_cache(messages), tools=tool_defs, max_tokens=max_tokens, temperature=temperature,
                               tool_choice={"type": "tool", "name": EMIT} if (last_step and response_model) else None,
                               cache_system=True)
            resp = await runtime.call_model(ctx, rec, route, req)
            result.stop_reason = resp.stop_reason
            messages.append({"role": "assistant", "content": resp.content})
            if resp.stop_reason == "pause_turn":  # provider server tool (web search) needs another turn
                continue
            tool_uses = resp.tool_uses
            if not tool_uses:
                result.text = resp.text
                if response_model is None:
                    result.completed = True
                    set_output(s, {"text": resp.text[:500]})
                    return result
                messages.append({"role": "user", "content": f"Call {EMIT} with the final structured result now."})
                continue
            results = []
            for tu in tool_uses:
                if tu["name"] == EMIT and response_model is not None:
                    try:
                        result.structured = response_model.model_validate(tu.get("input") or {})
                        result.completed = True
                        set_output(s, {"emitted": True})
                        return result
                    except ValidationError as e:
                        repairs += 1
                        rec.retries += 1
                        msg = "; ".join(f"{'.'.join(map(str, er['loc']))}: {er['msg']}" for er in e.errors()[:8])
                        results.append({"type": "tool_result", "tool_use_id": tu["id"], "is_error": True,
                                        "content": f"Invalid result: {msg}. Fix and call {EMIT} again."})
                        if repairs > 2:
                            result.error = f"structured output invalid after repairs: {msg}"
                            return result
                        continue
                try:
                    out = await executor.execute(ctx, rec, tu["name"], tu.get("input") or {}, role=role)
                except executor.ToolDenied as e:
                    out = {"status": "denied", "reason": str(e)}
                except Exception as e:  # tool failure is reported to the model, not hidden
                    out = {"status": "error", "reason": f"{type(e).__name__}: {str(e)[:200]}"}
                call = {"tool": tu["name"], "status": out.get("status", "ok") if isinstance(out, dict) else "ok"}
                if isinstance(out, dict):
                    call.update({k: out[k] for k in ("claim_id", "source_id", "config_id", "booking_id", "approval_id") if k in out})
                result.tool_calls.append(call)
                if isinstance(out, dict) and out.get("status") == "approval_required":
                    result.approvals.append(out)
                state.decide(f"{tu['name']} -> {out.get('status', 'ok') if isinstance(out, dict) else 'ok'}")
                results.append({"type": "tool_result", "tool_use_id": tu["id"], "content": compact_tool_result(out)})
            messages.append({"role": "user", "content": results})
            if len(messages) > 14:
                messages = edit_history(messages, state)
    result.error = result.error or f"agent did not finish within {max_steps} steps"
    return result


def as_json(obj: Any) -> str:
    return json.dumps(obj, default=str, ensure_ascii=False)
