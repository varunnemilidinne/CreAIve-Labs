"""Model registry: capabilities, prices and enablement for every model.

Defaults live in code; rows in `ai_models` override them (prices, enabled,
eval scores) without a deploy. Prices are USD per million tokens.
`pricing_verified=False` marks estimates that must be checked against the
provider's pricing page before cost reports are treated as exact.
"""
from __future__ import annotations

import time
from dataclasses import dataclass, field, replace

from ..db.client import DBError, db
from .types import Usage

WEB_SEARCH_USD_PER_REQUEST = 10.0 / 1000  # Anthropic web search: $10 per 1,000 searches


@dataclass(frozen=True)
class ModelSpec:
    model_id: str
    provider: str
    display_name: str
    reasoning_class: str          # small | medium | large
    latency_class: str            # fast | standard | slow
    context_limit: int
    max_output_tokens: int
    input_cost: float
    output_cost: float
    cached_input_cost: float | None = None
    cache_write_cost: float | None = None
    structured_output: bool = True
    tool_support: bool = True
    vision_support: bool = True
    audio_support: bool = False
    pricing_verified: bool = False
    enabled: bool = True
    eval_score: float | None = None
    task_scores: dict = field(default_factory=dict)

    def cost(self, usage: Usage) -> float:
        uncached = max(0, usage.input_tokens - usage.cache_read_tokens - usage.cache_write_tokens)
        c = uncached * self.input_cost
        c += usage.cache_read_tokens * (self.cached_input_cost if self.cached_input_cost is not None else self.input_cost)
        c += usage.cache_write_tokens * (self.cache_write_cost if self.cache_write_cost is not None else self.input_cost)
        c += usage.output_tokens * self.output_cost
        return c / 1_000_000 + usage.web_search_requests * WEB_SEARCH_USD_PER_REQUEST


DEFAULT_MODELS: tuple[ModelSpec, ...] = (
    # Anthropic (live: ANTHROPIC_API_KEY is configured)
    ModelSpec("claude-haiku-4-5-20251001", "anthropic", "Claude Haiku 4.5", "small", "fast", 200_000, 64_000,
              1.0, 5.0, 0.10, 1.25, pricing_verified=True),
    ModelSpec("claude-sonnet-4-6", "anthropic", "Claude Sonnet 4.6", "medium", "standard", 200_000, 64_000,
              3.0, 15.0, 0.30, 3.75),
    ModelSpec("claude-sonnet-5", "anthropic", "Claude Sonnet 5", "medium", "standard", 200_000, 64_000,
              3.0, 15.0, 0.30, 3.75),
    ModelSpec("claude-opus-4-7", "anthropic", "Claude Opus 4.7", "large", "slow", 200_000, 32_000,
              5.0, 25.0, 0.50, 6.25),
    ModelSpec("claude-opus-5-5", "anthropic", "Claude Opus 5.5", "large", "slow", 200_000, 32_000,
              5.0, 25.0, 0.50, 6.25),
    # OpenAI (adapter ready; enabled only when OPENAI_API_KEY is set)
    ModelSpec("gpt-4.1-mini", "openai", "GPT-4.1 mini", "small", "fast", 1_000_000, 32_768, 0.40, 1.60, 0.10),
    ModelSpec("gpt-4.1", "openai", "GPT-4.1", "medium", "standard", 1_000_000, 32_768, 2.0, 8.0, 0.50),
    # Google (adapter ready; enabled only when GEMINI_API_KEY is set)
    ModelSpec("gemini-2.5-flash", "gemini", "Gemini 2.5 Flash", "small", "fast", 1_000_000, 65_536, 0.30, 2.50, 0.075),
    ModelSpec("gemini-2.5-pro", "gemini", "Gemini 2.5 Pro", "large", "slow", 1_000_000, 65_536, 1.25, 10.0, 0.31),
)

# Aliases used by existing call sites and the Retell configuration.
ALIASES = {"claude-4.5-haiku": "claude-haiku-4-5-20251001", "claude-haiku-4-5": "claude-haiku-4-5-20251001"}


class ModelRegistry:
    TTL_S = 60

    def __init__(self, defaults: tuple[ModelSpec, ...] = DEFAULT_MODELS):
        self._defaults = {m.model_id: m for m in defaults}
        self._models = dict(self._defaults)
        self._loaded_at = 0.0

    async def refresh(self, force: bool = False) -> None:
        if not force and time.monotonic() - self._loaded_at < self.TTL_S:
            return
        self._loaded_at = time.monotonic()
        try:
            rows = await db().select("ai_models")
        except DBError:
            return  # table missing or DB down: keep code defaults
        merged = dict(self._defaults)
        for r in rows:
            base = merged.get(r["model_id"])
            spec = ModelSpec(
                model_id=r["model_id"], provider=r["provider"], display_name=r["display_name"],
                reasoning_class=r["reasoning_class"], latency_class=r["latency_class"],
                context_limit=r["context_limit"], max_output_tokens=r["max_output_tokens"],
                input_cost=float(r["input_cost_per_mtok"]), output_cost=float(r["output_cost_per_mtok"]),
                cached_input_cost=float(r["cached_input_cost_per_mtok"]) if r.get("cached_input_cost_per_mtok") is not None else None,
                cache_write_cost=float(r["cache_write_cost_per_mtok"]) if r.get("cache_write_cost_per_mtok") is not None else None,
                structured_output=r["structured_output"], tool_support=r["tool_support"],
                vision_support=r["vision_support"], audio_support=r["audio_support"],
                pricing_verified=r["pricing_verified"], enabled=r["enabled"],
                eval_score=float(r["eval_score"]) if r.get("eval_score") is not None else None,
                task_scores=r.get("task_scores") or {},
            )
            merged[spec.model_id] = spec if base is None else replace(base, **{k: getattr(spec, k) for k in spec.__dataclass_fields__})
        self._models = merged

    def resolve(self, model_id: str) -> str:
        return ALIASES.get(model_id, model_id)

    def get(self, model_id: str) -> ModelSpec | None:
        return self._models.get(self.resolve(model_id))

    def all(self) -> list[ModelSpec]:
        return list(self._models.values())

    def by_class(self, reasoning_class: str, provider: str | None = None) -> list[ModelSpec]:
        return [m for m in self._models.values() if m.reasoning_class == reasoning_class and m.enabled
                and (provider is None or m.provider == provider)]

    def cost(self, model_id: str, usage: Usage) -> float:
        spec = self.get(model_id)
        return spec.cost(usage) if spec else 0.0

    def seed_rows(self) -> list[dict]:
        return [{
            "model_id": m.model_id, "provider": m.provider, "display_name": m.display_name,
            "reasoning_class": m.reasoning_class, "latency_class": m.latency_class, "context_limit": m.context_limit,
            "max_output_tokens": m.max_output_tokens, "structured_output": m.structured_output, "tool_support": m.tool_support,
            "vision_support": m.vision_support, "audio_support": m.audio_support, "input_cost_per_mtok": m.input_cost,
            "output_cost_per_mtok": m.output_cost, "cached_input_cost_per_mtok": m.cached_input_cost,
            "cache_write_cost_per_mtok": m.cache_write_cost, "pricing_verified": m.pricing_verified, "enabled": m.enabled,
        } for m in self._defaults.values()]


registry = ModelRegistry()
