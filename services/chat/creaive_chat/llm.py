"""Model access through LangChain (ChatAnthropic). Cost is priced with the runtime's model registry
so website chat spend is comparable with every other AI feature."""
from __future__ import annotations

from typing import Any

from langchain_anthropic import ChatAnthropic
from langchain_core.messages import AIMessage

from .settings import settings

_models: dict[str, ChatAnthropic] = {}


def model(name: str | None = None) -> ChatAnthropic:
    n = name or settings().model
    if n not in _models:
        _models[n] = ChatAnthropic(model_name=n, max_tokens_to_sample=700, timeout=30, max_retries=2,
                                   api_key=settings().anthropic_api_key or None)  # type: ignore[arg-type]
    return _models[n]


def usage(msg: AIMessage) -> dict[str, int]:
    u: Any = msg.usage_metadata or {}
    details = u.get("input_token_details") or {}
    return {"input_tokens": int(u.get("input_tokens", 0)), "output_tokens": int(u.get("output_tokens", 0)),
            "cached_tokens": int(details.get("cache_read", 0) or 0), "cache_write": int(details.get("cache_creation", 0) or 0)}


def cost(model_id: str, u: dict[str, int]) -> float:
    try:
        from backend.app.intelligence.models.registry import registry
        from backend.app.intelligence.models.types import Usage
        return registry.cost(model_id, Usage(input_tokens=u["input_tokens"] - u["cached_tokens"], output_tokens=u["output_tokens"],
                                             cache_read_tokens=u["cached_tokens"], cache_write_tokens=u["cache_write"]))
    except Exception:
        return 0.0
