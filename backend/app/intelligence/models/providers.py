"""Provider instances, keyed by name. Tests replace them with fakes."""
from __future__ import annotations

from .anthropic_provider import AnthropicProvider
from .base import ModelProvider
from .gemini_provider import GeminiProvider
from .openai_provider import OpenAIProvider

_providers: dict[str, ModelProvider] = {}


def providers() -> dict[str, ModelProvider]:
    if not _providers:
        _providers.update({"anthropic": AnthropicProvider(), "openai": OpenAIProvider(), "gemini": GeminiProvider()})
    return _providers


def set_provider(name: str, provider: ModelProvider) -> None:
    providers()[name] = provider


def available(name: str) -> bool:
    p = providers().get(name)
    return bool(p and p.available)
