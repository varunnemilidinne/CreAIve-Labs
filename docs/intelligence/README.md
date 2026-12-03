# creAIve Intelligence Platform

Every AI call in the product goes through one Python runtime (`backend/app/intelligence`, FastAPI, deployed as the Vercel function `api/intelligence.py`, served at `/api/intelligence`). Next.js is the product experience; Python is intelligence and orchestration.

```mermaid
flowchart TD
  UI[Next.js routes / dashboards / iOS app] -->|lib/intelligence.ts service token| GW
  ADMIN[/ai Control Center/] -->|admin JWT + 2FA| GW
  GH[GitHub Actions: dispatch, browser verify, evals, build] --> GW
  subgraph Runtime[Intelligence Runtime - Python]
    GW[Gateway: auth, tenant, rate limit, budgets, trace ids] --> RT[Intent router: rules first, Haiku fallback]
    RT -->|DB_QUERY| SQL[Deterministic SQL answers - no LLM]
    RT -->|knowledge| RET[Hierarchical retrieval L1-L7]
    RET --> CC[Context compiler]
    RT -->|ACTION| DISC[Lazy tool discovery] --> AG[Agent harness]
    RT -->|COMPLEX_PLANNING| WF[Durable workflows]
    CC --> MR[Model router + cascade]
    AG --> MR
    MR --> PROV[Anthropic / OpenAI / Gemini adapters]
    AG --> EX[Tool executor: roles, permissions, approvals, idempotency]
    WF --> PLAN[Planner] --> VAL[Config compiler] --> SIM[Simulation] --> BRW[Browser verify] --> PUB[Provision + publish]
  end
  Runtime --> PG[(Supabase Postgres: traces, spans, claims, sources, docs + pgvector, configs, workflows, evals)]
  Runtime --> EMB[Supabase edge fn: gte-small embeddings]
  Runtime -. optional .-> RED[(Redis)] & CH[(ClickHouse)] & TMP[Temporal] & OTLP[OTLP collector] & SEN[Sentry]
```

## Services and where they run

| Piece | Code | Runs on |
| --- | --- | --- |
| Intelligence Runtime API | `backend/app/main.py`, `backend/app/intelligence/api/*` | Vercel Python function `api/intelligence.py` (300 s) |
| Runtime CLI (long jobs) | `backend/app/intelligence/cli.py` | GitHub Actions (build-business) |
| TypeScript client | `lib/intelligence.ts` | Next.js server routes (35 call sites) |
| Embeddings | `supabase/functions/embed` (gte-small, 384 d) | Supabase Edge Functions |
| Workflow dispatcher | `.github/workflows/intelligence-dispatch.yml` | GitHub Actions every 5 min |
| Browser verification | `tests/ai/verify-config.spec.ts` | GitHub Actions on `repository_dispatch` |
| Evals | `backend/app/intelligence/evaluation/*`, `.github/workflows/ai-evals.yml` | GitHub Actions |
| Temporal worker (optional) | `workflows/temporal/worker.py` | Any container, when `TEMPORAL_ADDRESS` is set |
| AI Control Center | `app/ai/*`, `components/ai/*` | Next.js |

## Data model (db/migrations 0001-0005)

| Area | Tables |
| --- | --- |
| Registries | `ai_models`, `ai_prompts`, `ai_tools`, `ai_feature_flags` |
| Observability | `ai_traces` (one per AI request), `ai_spans` (OpenTelemetry spans), `ai_usage_daily` |
| Budgets and safety | `ai_budgets`, `ai_approvals`, `ai_idempotency`, `ai_cache` |
| Knowledge | `kb_sources` (raw kept in Storage `kb-sources`), `kb_claims`, `kb_claim_sources`, `kb_documents` (FTS + pgvector), `kb_trade_profiles` (versioned), `kb_business_configs` (versioned DSL) |
| Workflows | `wf_runs`, `wf_steps`, `wf_verifications` |
| Learning | `ai_feedback`, `ai_outcomes`, `ai_gap_requests`, `ai_eval_datasets`, `ai_eval_cases`, `ai_eval_runs`, `ai_eval_results` |

All runtime tables are server-only: RLS on, `anon` and `authenticated` revoked. SQL functions: `kb_hybrid_search` (FTS + vector + RRF in one call), `ai_record_usage`, `ai_usage_today_total`, `ai_semantic_lookup`, `wf_lease_next` (SKIP LOCKED leases), `ai_metrics_timeseries`, `ai_metrics_breakdown`, `ai_span_stats`.

## Request flow

1. Gateway authenticates (service token + asserted tenant from server code, Supabase JWT with tenant from the profile, or cron), rate limits, and opens a trace (OpenTelemetry root span, `trace_id` = OTel trace id).
2. Intent router: regex rules (confidence ≥ 0.75) or a Haiku classification. Decision, method, confidence, latency and cost go on the trace.
3. `DB_QUERY` (and knowledge questions a handler can answer exactly) run a read-only tool and a template. No model, zero cost.
4. Knowledge intents run progressive retrieval, compile a context bundle, and ask for a structured answer whose citations must be ids that were in the context (validated in code; repaired once; escalated).
5. `ACTION` discovers 3-8 tools and runs the assistant agent; side effects go through the executor.
6. `COMPLEX_PLANNING` starts a durable workflow.

## Retrieval hierarchy

L0 structured data (router handlers) → L1 tenant claims → L2 customer memory → L3 trade profile + regulation → L4 playbooks + product docs → L5 approved configs → L6 expanded → L7 web research (only when allowed and flagged). Within a level: top 3, then 8. Stops at the first sufficient level. Candidates are reranked by Haiku (listwise, structured) with RRF as fallback. Cache keys include tenant, scope, knowledge version, permission hash and locale.

## Claims, evidence, confidence

A claim is an atomic fact (`subject, predicate, object`) with scope, status (`VERIFIED`, `OWNER_CONFIRMED`, `INFERRED`, `CONFLICTED`, `UNKNOWN`, `EXPIRED`), validity and evidence rows. Confidence is computed, never self-reported: authority (by question type and source class) × directness × freshness (half-life by policy), combined across independent domains (noisy-OR); trade norms need two independent sources to exceed 0.80; competitor pages never prove a business fact. Functional predicates (hours, phone, license...) with different values are both marked `CONFLICTED`; only owner confirmation supersedes. Research agents can only save a claim whose evidence quote appears verbatim in a fetched source.

## Tools and security

Tools are domain capabilities (`booking.prepare`, `booking.create`, `sms.send_bulk`, `config.publish`...). The executor enforces, in order: agent-role allowlist (research agents get read/record tools only), Pydantic input validation, permissions from the verified context, approval gates (`requires_confirmation` or critical risk, bound to the exact argument hash), idempotency keys for side effects, timeouts and read-only retries. Tenant scope always comes from the context. Web content is wrapped as untrusted data and scanned for injection; the fetcher refuses private networks and checks every redirect hop. Traces redact phone numbers, emails and card numbers.

## Models

Provider interface (`generate`, `generate_structured`, `embed`, `estimate_tokens`) with Anthropic (live), OpenAI and Gemini adapters (enabled by keys). Tier defaults: small `claude-haiku-4-5-20251001`, medium `claude-sonnet-4-6`, large `claude-opus-4-7`; changed only through `model.tier.<tier>` flags after evals. Upfront escalation only on explicit signals (novel industry, regulatory ambiguity, high-risk/value operation, complex planning, critical conflict); failure-only escalation on validation/grader failure. Retries once on retryable errors, circuit breaker per provider, fallback to another provider's same tier.

## Workflows

`business_onboarding`, `business_reconfigure`, `trade_research`. Steps are idempotent and checkpointed in `wf_steps`; a step returns succeeded, waiting (timer), failed (retry with backoff), or requires_review (stop for a person). Each step runs in its own trace linked by `workflow_id`. With `TEMPORAL_ADDRESS` set, runs are driven by the Temporal workflow in `workflows/temporal`.

Onboarding: intake → owner claims → trade profile → gaps → research (flagged) → retrieval → planner (BusinessBlueprint → DSL → compiler, repair + escalation) → validate (compiler + verifier grader, gap requests) → simulate (sandbox, real capability code) → browser verify (Playwright) → provision (tenant_settings + feature flags) → publish → observe (Perfect Provision Rate after 7 days).

## Evals

Labeled synthetic golden datasets (`evaluation/datasets`): router intents, tool selection, business configurations (12 trades), claim confidence, safety. Deterministic suites gate every backend change in CI (floors: router precision 1.0, zero privileged tool leaks, confidence accuracy 1.0, injection recall 1.0, simulation pass 1.0). The planner model suite runs nightly and on prompt changes, stored and compared with the last passing run.

## Operations

| Task | How |
| --- | --- |
| Apply migrations | push to `db/migrations` (workflow `Database migrations`) or run it manually; rollback with input `rollback=<version>` |
| Sync registries to DB | `POST /api/intelligence/v1/admin/sync` (admin or cron token) |
| Seed knowledge | `python -m backend.app.intelligence.knowledge.seed`; embed gaps with `...knowledge.backfill` |
| Advance workflows now | `/ai/workflows` → "Run due workflows now", or the dispatch workflow |
| Canary a model or prompt | `/ai/models` flags: `model.tier.medium` `{"model":"claude-sonnet-5"}` mode `percent` 10; roll back with mode `off` |
| Turn on web research | flag `research.enabled` mode `internal` or `full` |
| Local tests | `cd backend && ../.venv/bin/python -m pytest -q` |
| Local evals | `python -m backend.app.intelligence.evaluation.runner --suites deterministic --gate` |
| Load test | workflow `AI load test` (k6, token-free paths) |

## Troubleshooting

| Symptom | Check |
| --- | --- |
| 503 `setup_required` | a migration has not been applied |
| 429 `budget_exceeded` | `ai_usage_daily` vs `ai_budgets` (or platform default) |
| `provider_*` errors | `/ai/incidents` (circuit state) and the model span attributes |
| Answer says UNKNOWN | expected when knowledge is missing; see the trace's retrieval levels |
| Workflow stuck in running | lease expired? run the dispatcher; see `wf_steps` for the last output |
| Embeddings missing | run the backfill; the edge worker has a compute limit (batches of 8) |
