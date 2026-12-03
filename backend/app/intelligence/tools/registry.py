"""Central tool registry (section 17). Code is the source of truth; `sync()`
mirrors it into ai_tools for the Control Center.

Tools are domain-level business capabilities (booking.prepare, booking.create),
not raw endpoints. Handlers receive the verified RequestContext; tenant scope
always comes from the context, never from model-supplied arguments.
"""
from __future__ import annotations

from dataclasses import dataclass, field
from typing import Any, Awaitable, Callable, Literal

from pydantic import BaseModel

from ..observability.context import RequestContext

Risk = Literal["low", "medium", "high", "critical"]
AgentRole = Literal["assistant", "planner", "research", "verifier", "gap", "system"]

Handler = Callable[[RequestContext, Any], Awaitable[dict]]


@dataclass(frozen=True)
class ToolSpec:
    tool_id: str
    domain: str
    description: str
    input_model: type[BaseModel]
    handler: Handler
    required_permissions: tuple[str, ...]
    risk_level: Risk = "low"
    read_only: bool = True
    requires_confirmation: bool = False
    timeout_ms: int = 10_000
    retry_policy: dict = field(default_factory=lambda: {"max_attempts": 2, "backoff_ms": 300, "retry_on": ["timeout", "transient"]})
    cost_class: str = "db"
    schema_version: str = "1"
    keywords: tuple[str, ...] = ()
    roles: tuple[AgentRole, ...] = ("assistant", "planner", "system")
    output_schema: dict = field(default_factory=lambda: {"type": "object"})
    enabled: bool = True

    @property
    def name(self) -> str:
        return self.tool_id.replace(".", "_")

    @property
    def has_side_effect(self) -> bool:
        return not self.read_only

    def model_schema(self) -> dict:
        """Tool definition in the canonical (Anthropic) format."""
        schema = self.input_model.model_json_schema()
        schema.pop("title", None)
        return {"name": self.name, "description": self.description, "input_schema": schema}


_tools: dict[str, ToolSpec] = {}


def register(spec: ToolSpec) -> ToolSpec:
    if spec.tool_id in _tools:
        raise ValueError(f"duplicate tool {spec.tool_id}")
    if spec.risk_level == "critical" and not spec.requires_confirmation:
        raise ValueError(f"critical tool {spec.tool_id} must require confirmation")
    if "research" in spec.roles and not spec.read_only and spec.tool_id not in RESEARCH_WRITE_ALLOWLIST:
        raise ValueError(f"research agents may not receive side-effecting tool {spec.tool_id}")
    _tools[spec.tool_id] = spec
    return spec


# Research agents read the web and may only record sources and claims.
RESEARCH_WRITE_ALLOWLIST = {"knowledge.save_source", "knowledge.save_claim", "web.fetch"}


def get(tool_id: str) -> ToolSpec | None:
    _ensure_loaded()
    return _tools.get(tool_id)


def by_name(name: str) -> ToolSpec | None:
    _ensure_loaded()
    return next((t for t in _tools.values() if t.name == name), None)


def all_tools() -> list[ToolSpec]:
    _ensure_loaded()
    return list(_tools.values())


_loaded = False


def _ensure_loaded() -> None:
    global _loaded
    if not _loaded:
        _loaded = True
        from .capabilities import booking, config_tools, knowledge_tools, operations, web_tools  # noqa: F401  (register on import)


def db_rows() -> list[dict]:
    return [{"tool_id": t.tool_id, "name": t.name, "domain": t.domain, "description": t.description,
             "schema_version": t.schema_version, "input_schema": t.model_schema()["input_schema"], "output_schema": t.output_schema,
             "required_permissions": list(t.required_permissions), "risk_level": t.risk_level, "read_only": t.read_only,
             "has_side_effect": t.has_side_effect, "requires_confirmation": t.requires_confirmation, "timeout_ms": t.timeout_ms,
             "retry_policy": t.retry_policy, "cost_class": t.cost_class, "enabled": t.enabled} for t in all_tools()]
