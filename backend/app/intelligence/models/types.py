"""Provider-neutral request/response types.

The canonical message format is the Anthropic Messages format (role + content
blocks: text, image, tool_use, tool_result), because every existing call site
already speaks it. Other providers translate to and from it.
"""
from __future__ import annotations

from typing import Any, Literal

from pydantic import BaseModel, Field


class ModelRequest(BaseModel):
    model: str | None = None                    # explicit model, else routed
    system: str | list[dict] | None = None
    messages: list[dict]
    max_tokens: int = 1024
    temperature: float | None = None
    tools: list[dict] = Field(default_factory=list)       # custom tools and provider server tools
    tool_choice: dict | None = None
    stop_sequences: list[str] | None = None
    response_schema: dict | None = None         # JSON schema -> structured output
    response_schema_name: str = "emit_result"
    cache_system: bool = True                   # mark stable system prefix cacheable
    timeout_s: float = 90.0


class Usage(BaseModel):
    input_tokens: int = 0
    output_tokens: int = 0
    cache_read_tokens: int = 0
    cache_write_tokens: int = 0
    web_search_requests: int = 0


class ModelResponse(BaseModel):
    id: str = ""
    provider: str
    model: str
    content: list[dict]
    stop_reason: str | None = None
    usage: Usage = Field(default_factory=Usage)
    structured: Any = None
    latency_ms: int = 0

    @property
    def text(self) -> str:
        return "".join(b.get("text", "") for b in self.content if b.get("type") == "text")

    @property
    def tool_uses(self) -> list[dict]:
        return [b for b in self.content if b.get("type") == "tool_use"]

    def anthropic_shape(self) -> dict:
        """Response shaped like the Anthropic SDK's Message, for drop-in callers."""
        return {
            "id": self.id, "type": "message", "role": "assistant", "model": self.model,
            "content": self.content, "stop_reason": self.stop_reason, "stop_sequence": None,
            "usage": {"input_tokens": self.usage.input_tokens, "output_tokens": self.usage.output_tokens,
                      "cache_read_input_tokens": self.usage.cache_read_tokens,
                      "cache_creation_input_tokens": self.usage.cache_write_tokens},
        }


class ProviderError(Exception):
    def __init__(self, provider: str, message: str, status: int | None = None, retryable: bool = False,
                 kind: Literal["rate_limit", "overloaded", "timeout", "auth", "invalid", "server", "unavailable"] = "server"):
        super().__init__(f"{provider}: {message}")
        self.provider = provider
        self.status = status
        self.retryable = retryable
        self.kind = kind
