"""Runtime settings, read once from the environment.

Every optional backend (OpenAI, Gemini, Redis, ClickHouse, Temporal, Sentry,
OTLP, direct Postgres) switches on when its variable is present and stays off
otherwise, so the runtime always starts with only Supabase + Anthropic.
"""
from __future__ import annotations

import os
from dataclasses import dataclass, field
from functools import lru_cache


def env(name: str, default: str = "") -> str:
    # `vercel env pull` can leave a literal "\n" on values.
    return (os.environ.get(name) or default).replace("\\n", "").strip()


@dataclass(frozen=True)
class Settings:
    environment: str = field(default_factory=lambda: env("VERCEL_ENV", "development"))
    git_sha: str = field(default_factory=lambda: env("VERCEL_GIT_COMMIT_SHA", "local")[:12])

    supabase_url: str = field(default_factory=lambda: env("NEXT_PUBLIC_SUPABASE_URL").rstrip("/"))
    supabase_service_key: str = field(default_factory=lambda: env("SUPABASE_SERVICE_ROLE_KEY"))
    database_url: str = field(default_factory=lambda: env("DATABASE_URL"))

    anthropic_api_key: str = field(default_factory=lambda: env("ANTHROPIC_API_KEY"))
    openai_api_key: str = field(default_factory=lambda: env("OPENAI_API_KEY"))
    gemini_api_key: str = field(default_factory=lambda: env("GEMINI_API_KEY") or env("GOOGLE_API_KEY"))

    # Service-to-service token for Next.js routes calling the runtime.
    service_token: str = field(default_factory=lambda: env("INTELLIGENCE_SERVICE_TOKEN"))
    cron_secret: str = field(default_factory=lambda: env("CRON_SECRET"))

    redis_url: str = field(default_factory=lambda: env("REDIS_URL") or env("KV_URL"))
    clickhouse_url: str = field(default_factory=lambda: env("CLICKHOUSE_URL"))
    temporal_address: str = field(default_factory=lambda: env("TEMPORAL_ADDRESS"))
    temporal_namespace: str = field(default_factory=lambda: env("TEMPORAL_NAMESPACE", "default"))
    temporal_api_key: str = field(default_factory=lambda: env("TEMPORAL_API_KEY"))
    sentry_dsn: str = field(default_factory=lambda: env("SENTRY_DSN"))
    otlp_endpoint: str = field(default_factory=lambda: env("OTEL_EXPORTER_OTLP_ENDPOINT"))

    embed_url: str = field(default_factory=lambda: env("EMBED_FUNCTION_URL"))
    embed_secret: str = field(default_factory=lambda: env("EMBED_FUNCTION_SECRET"))
    app_url: str = field(default_factory=lambda: env("NEXT_PUBLIC_APP_URL", "https://app.creaivelabs.com").rstrip("/"))
    github_token: str = field(default_factory=lambda: env("GITHUB_ACCESS_TOKEN"))
    github_repo: str = field(default_factory=lambda: env("GITHUB_REPOSITORY", "creAIveLabs-Test/CreAIve_Labs"))

    # Platform defaults when a tenant has no ai_budgets row.
    default_daily_token_limit: int = field(default_factory=lambda: int(env("AI_DEFAULT_DAILY_TOKENS", "2000000")))
    default_daily_cost_limit_usd: float = field(default_factory=lambda: float(env("AI_DEFAULT_DAILY_COST_USD", "10")))
    platform_daily_cost_limit_usd: float = field(default_factory=lambda: float(env("AI_PLATFORM_DAILY_COST_USD", "150")))

    owner_emails: tuple[str, ...] = ("hello@creaivelabs.com", "admin@example.com")

    @property
    def embed_endpoint(self) -> str:
        return self.embed_url or f"{self.supabase_url}/functions/v1/embed"

    @property
    def is_production(self) -> bool:
        return self.environment == "production"


@lru_cache(maxsize=1)
def settings() -> Settings:
    return Settings()


PLATFORM_TENANT = "00000000-0000-0000-0000-000000000000"
