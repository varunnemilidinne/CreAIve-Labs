"""Chat service settings (12-factor: everything from the environment)."""
from __future__ import annotations

import os
from dataclasses import dataclass, field
from functools import lru_cache


def env(name: str, default: str = "") -> str:
    return os.environ.get(name, default).strip()


@dataclass(frozen=True)
class Settings:
    environment: str = field(default_factory=lambda: env("CHAT_ENV", "development"))
    version: str = field(default_factory=lambda: env("GIT_SHA", "local")[:12])
    site_token: str = field(default_factory=lambda: env("SITE_CHAT_TOKEN"))            # website server -> chat API
    mcp_token: str = field(default_factory=lambda: env("CHAT_MCP_TOKEN"))              # MCP clients -> tool gateway
    anthropic_api_key: str = field(default_factory=lambda: env("ANTHROPIC_API_KEY"))
    model: str = field(default_factory=lambda: env("CHAT_MODEL", "claude-haiku-4-5-20251001"))
    escalation_model: str = field(default_factory=lambda: env("CHAT_ESCALATION_MODEL", "claude-sonnet-4-6"))
    redis_url: str = field(default_factory=lambda: env("REDIS_URL", "redis://localhost:6379/0"))
    temporal_address: str = field(default_factory=lambda: env("TEMPORAL_ADDRESS", "localhost:7233"))
    temporal_namespace: str = field(default_factory=lambda: env("TEMPORAL_NAMESPACE", "default"))
    temporal_api_key: str = field(default_factory=lambda: env("TEMPORAL_API_KEY"))
    task_queue: str = field(default_factory=lambda: env("CHAT_TASK_QUEUE", "creaive-chat"))
    otlp_endpoint: str = field(default_factory=lambda: env("OTEL_EXPORTER_OTLP_ENDPOINT"))
    resend_api_key: str = field(default_factory=lambda: env("RESEND_API_KEY"))
    team_email: str = field(default_factory=lambda: env("CHAT_TEAM_EMAIL", "hello@creaivelabs.com"))
    from_email: str = field(default_factory=lambda: env("CHAT_FROM_EMAIL", "CreAIve Labs <hello@creaivelabs.com>"))
    allowed_origins: tuple[str, ...] = field(default_factory=lambda: tuple(
        o for o in env("CHAT_ALLOWED_ORIGINS", "https://www.creaivelabs.com,https://creaivelabs.com").split(",") if o))
    signup_origin: str = field(default_factory=lambda: env("CHAT_SIGNUP_ORIGIN", "https://app.creaivelabs.com"))
    daily_cost_cap_usd: float = field(default_factory=lambda: float(env("CHAT_DAILY_COST_CAP_USD", "5")))
    max_tool_rounds: int = 3


@lru_cache
def settings() -> Settings:
    return Settings()
