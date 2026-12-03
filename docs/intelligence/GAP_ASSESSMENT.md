# creAIve Intelligence Platform — architecture gap assessment

Audit date: 2026-09-25. Based only on what the repository and production configuration contain.

## What exists

| Area | Current state |
| --- | --- |
| Frontend | Next.js 16 App Router, React, TypeScript, inline-style design, lucide icons. No charting library. Capacitor iOS/Android shell loads app.creaivelabs.com |
| Backend | Next.js route handlers (TypeScript) on Vercel Hobby. Python serverless functions already deployed: `api/ops_metrics.py`, `api/cv_measure.py`, `api/cnn_measure.py` |
| Database | Supabase Postgres (project ref wsomjwuiikueipempfiv), PostgREST, Auth with TOTP. RLS on some tables; `sql/migration_security_rls.sql` pending for six tables |
| Migrations | Ad-hoc SQL files in `sql/` and `supabase/`, applied by hand or by workflow steps. No migration ledger |
| AI calls | About 60 calls in 36 files, all `@anthropic-ai/sdk` directly. Models hard-coded: claude-haiku-4-5-20251001 (36 refs), claude-sonnet-4-6 (12), claude-4.5-haiku (Retell LLM, 4), claude-opus-4-7 (2). No shared wrapper, no retries policy, no budgets |
| Agents | Retell voice agents (83) configured at signup; `scripts/build-business.mjs` code-generation pipeline (GitHub Actions); `agent/` is an undeployed OpenAI-Agents prototype with fake data |
| Knowledge | `business_knowledge_base` (per trade type, seeded by `/api/admin/seed-knowledge-base`); `customer_profiles` (caller memory). No embeddings, no pgvector, no full-text search, no claims, no provenance |
| Tools | None as a registry. Business actions are individual API routes |
| Workflows | Vercel daily crons, GitHub Actions (ops tests daily, notifications every 10 min, build-business on dispatch). No durable workflow engine |
| Observability | `/dashboard/ops` (Python collector), `ops_events` (page views, vitals, API timings, spans). No AI traces, token counts or cost |
| Tests | Playwright specs in `tests/` and `tests/ops/`, `scripts/ops/unit.mjs`, `agent/` pytest (prototype). CI: type-check, npm audit, Python compile |
| Config per tenant | `tenant_settings.feature_*` flags (reviews, ai_calls, brain, sms, social, rebook) and `tenant_settings.dashboard_config` jsonb (used by one generated dashboard) |

## Gaps against the target architecture

Every item in section 72 of the build prompt is absent today, except these partial foundations:

- Tenant isolation: RLS migration written but not applied; admin checks exist (`lib/admin-auth.ts`).
- Rate limiting: in-memory per-instance limits in `proxy.ts` for AI routes.
- Observability: request spans and page telemetry exist in `ops_events`, not linked to AI calls.
- Browser verification: Playwright exists and runs daily against production.

## Infrastructure that is not available, and what replaces it

The prompt says to respect the existing repository first. These substitutions keep the design and interfaces of the prompt while running on infrastructure that exists today. Each is behind an interface so the named product can replace it without touching callers.

| Prompt names | Available today | Decision |
| --- | --- | --- |
| FastAPI + Pydantic backend | Vercel Python functions | The Intelligence Runtime is a FastAPI app in `backend/app/intelligence`, deployed as the Vercel function `api/intelligence.py` |
| Temporal | Not provisioned | Postgres-backed durable workflow engine (checkpointed, idempotent, leased, resumable steps) in `workflows/engine.py`. Same workflow/activity model; a Temporal adapter can replace it |
| Redis | Not provisioned | L1 in-process LRU per instance + L2–L5 caches in Postgres (`ai_cache`), tenant-scoped keys |
| ClickHouse | Not justified | Telemetry volume is small; `ai_spans` in Postgres with indexes. Revisit above ~5M spans/month |
| OpenAI, Gemini | No API keys | Adapters implemented against their REST APIs, disabled until keys are set, tested with mocked HTTP |
| Embeddings | No embeddings key; Anthropic has no embeddings API | Supabase Edge Function `embed` using the built-in gte-small model (384 dimensions), no new vendor or key |
| Reranker service | None | Claude Haiku listwise reranker with structured output; reciprocal rank fusion when the reranker is unavailable |
| OpenTelemetry collector | None | OpenTelemetry SDK spans exported to Postgres (`ai_spans`); OTLP export added automatically when `OTEL_EXPORTER_OTLP_ENDPOINT` is set |
| k6 / Locust | Not installed in CI | k6 scripts in `backend/loadtests`, run from GitHub Actions on demand against non-LLM endpoints |

## Conflicts and migration risk

| Conflict | Risk | Migration |
| --- | --- | --- |
| 60 direct Claude calls | High: phone agent webhooks, signup, marketing all depend on them | Drop-in `lib/intelligence.ts` client with the same request shape; call sites move one by one; runtime returns Anthropic-shaped responses; behavior parity by keeping each call site's current model as its route default |
| Code-generating onboarding (`build-business`) | Produces broken dashboards | New onboarding workflow produces a validated config stored in `tenant_settings.dashboard_config`; old pipeline kept until the new one is verified |
| No migration ledger | Medium | `db/migrations` with a `schema_migrations` ledger and down files, applied by a GitHub workflow |
