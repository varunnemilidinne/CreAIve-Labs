"""Working memory and context editing (sections 31 and 32).

Long-running agents keep a structured TaskState instead of an ever-growing
chat history. After each step the state is updated and the raw transcript is
stored separately (for audit) but never resent. Large tool outputs are kept by
reference (`ref:<id>`) with a compact summary.
"""
from __future__ import annotations

import json
from dataclasses import asdict, dataclass, field
from typing import Any


@dataclass
class TaskState:
    goal: str
    known: dict[str, Any] = field(default_factory=dict)
    decisions: list[str] = field(default_factory=list)
    failed: list[str] = field(default_factory=list)
    unknown: list[str] = field(default_factory=list)
    next: str = ""
    refs: dict[str, str] = field(default_factory=dict)   # ref id -> one-line summary of a large object

    def to_dict(self) -> dict:
        return asdict(self)

    @classmethod
    def from_dict(cls, d: dict | None, goal: str = "") -> "TaskState":
        d = d or {}
        return cls(goal=d.get("goal", goal), known=dict(d.get("known") or {}), decisions=list(d.get("decisions") or []),
                   failed=list(d.get("failed") or []), unknown=list(d.get("unknown") or []), next=d.get("next", ""),
                   refs=dict(d.get("refs") or {}))

    def remember(self, key: str, value: Any) -> None:
        self.known[key] = value
        if key in self.unknown:
            self.unknown.remove(key)

    def decide(self, text: str) -> None:
        if text not in self.decisions:
            self.decisions.append(text)
        self.decisions = self.decisions[-20:]

    def fail(self, text: str) -> None:
        self.failed.append(text)
        self.failed = self.failed[-10:]

    def keep_ref(self, ref_id: str, obj: Any, summary: str) -> str:
        """Store a large object by reference; the model sees only the summary."""
        self.refs[ref_id] = summary[:200]
        return f"ref:{ref_id}"

    def render(self) -> str:
        return json.dumps({"goal": self.goal, "known": self.known, "decisions": self.decisions, "failed": self.failed,
                           "unknown": self.unknown, "next": self.next, "references": self.refs}, default=str)


MAX_TOOL_RESULT_CHARS = 1500


def compact_tool_result(result: Any) -> str:
    """Tool outputs go back to the model compacted; full output stays in the trace."""
    text = json.dumps(result, default=str)
    if len(text) <= MAX_TOOL_RESULT_CHARS:
        return text
    if isinstance(result, dict):
        keep = {k: v for k, v in result.items() if not isinstance(v, (list, dict))}
        lists = {k: f"{len(v)} items" for k, v in result.items() if isinstance(v, list)}
        return json.dumps({**keep, **lists, "_truncated": True}, default=str)[:MAX_TOOL_RESULT_CHARS]
    return text[:MAX_TOOL_RESULT_CHARS] + "...[truncated]"


def edit_history(messages: list[dict], state: TaskState) -> list[dict]:
    """Replace earlier turns with one structured state message, keeping the
    latest assistant turn and its tool results together (a tool_result must
    always follow its tool_use)."""
    if len(messages) <= 5:
        return messages
    header = {"role": "user", "content": f"CURRENT TASK STATE (replaces earlier conversation)\n{state.render()}"}
    if messages[-2]["role"] == "assistant" and messages[-1]["role"] == "user":
        return [header, messages[-2], messages[-1]]
    if messages[-1]["role"] == "assistant":
        return [header, messages[-1]]
    last = messages[-1]["content"]
    text = last if isinstance(last, str) else json.dumps(last, default=str)[:4000]
    return [{"role": "user", "content": header["content"] + "\n\n" + text}]
