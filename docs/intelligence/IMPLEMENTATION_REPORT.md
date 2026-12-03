# Implementation report (2026-09-26)

Status of every acceptance criterion in section 72 of the build prompt. "Live" means exercised in production and visible in traces; "tested" means covered by the pytest suite (49 tests) or the deterministic eval gate.

| Criterion | Status | Evidence |
| --- | --- | --- |
| Product AI calls route through the runtime | Done, with one exception | 35 route/lib files use `lib/intelligence.ts`; `scripts/build-business.mjs` uses the runtime CLI. Exception: Retell's voice LLM runs inside Retell's platform and cannot be proxied; its calls are observed through the webhook |
| Provider abstraction | Done | Anthropic live; OpenAI and Gemini adapters implemented, enabled by keys, not exercised (no keys) |
| Model routing | Done, live, tested | tier routing, flags, aliases |
| Model cascading | Done, tested, live | validation repair then escalation; upfront escalation seen live (novel industry to Opus) |
| Structured outputs validated | Done, live | Pydantic models for answers, routes, planner, verifier, gaps, workers |
| SQL-first routing | Done, live | "How many reservations tomorrow" answered with cost $0 |
| Hierarchical RAG | Done, live | stop levels L1-L7 visible per trace |
| Hybrid lexical + vector retrieval | Done, live | `kb_hybrid_search` (FTS + pgvector + RRF); 276 chunks embedded |
| Claim-level retrieval with provenance | Done, live | claims with evidence quotes and sources; research saved 4 VERIFIED regulator claims |
| Conflicts and UNKNOWN represented | Done, tested, live | conflict tests; live answers return UNKNOWN when knowledge is missing |
| Progressive retrieval | Done, tested | top 3, widen to 8, next level |
| Web research as escalation path | Done, live | only with flag `research.enabled` (now `internal`) and when allowed |
| Research agents cannot run privileged tools | Done, tested, gated | registry rule + eval `privileged_leaks = 0` |
| Tool registry, lazy discovery | Done, tested, gated | 23 tools; 3-8 exposed per request |
| Permissions outside models; side effects protected | Done, tested, live in simulation | roles, permissions, approvals bound to argument hash, idempotency |
| Context compiler, budgets, compression | Done, tested, live | bundle token estimates on traces (e.g. 650 tokens) |
| Prompt versioning | Done | 7 prompts, versions recorded on traces |
| Prompt caching | Done, measured | rolling breakpoint: 72% of research input tokens cached |
| Retrieval caching | Done, tested | tenant/permission/version-scoped keys |
| Model fallback | Done, tested | provider fallback + circuit breaker (only one provider has keys, so not live) |
| Durable workflows | Done, live | Postgres engine resumed a run cut off by the 300 s limit; Temporal SDK workflow/worker written, not run (no Temporal server) |
| Versioned configuration DSL + deterministic validation | Done, tested, live | 10 check groups; PASS/FAIL/UNKNOWN/REQUIRES_REVIEW |
| Workflow simulation | Done, live, gated | 52 scenarios across 12 golden configs pass |
| Browser verification | Built, not yet run live | runs when an onboarding workflow has a real tenant; the live test used no tenant, so it was skipped by design |
| OpenTelemetry tracing | Done, live | spans in `ai_spans`; OTLP export ready but untested (no collector) |
| Token and cost tracking | Done, live | per trace, per tenant per day, per outcome |
| RAG, agent, tool metrics | Done, live | `/ai/rag`, `/ai/agents`, `/ai/tools` |
| AI Control Center, trace explorer, RAG health, model comparison | Done, live | 15 pages; overview, traces and trace waterfall verified with production data |
| Evaluation framework, golden datasets, automatic regression | Done, live | deterministic gate on every backend change; planner suite nightly; datasets labeled synthetic |
| User corrections captured | Partial | `/v1/feedback` endpoint and storage exist; dashboards do not yet show accept/reject controls |
| Business outcomes linked to traces | Partial | onboarding records outcomes; product flows (bookings, calls) do not emit outcomes yet |
| Tenant isolation tests | Done | cross-tenant simulation scenario, cache key tests, RLS on all runtime tables |
| Prompt-injection, cache isolation, idempotency, provider outage tests | Done | pytest + safety eval |
| Existing functionality intact | Done | CI green; one regression (Anthropic SDK dropped `temperature`) caught by live traces and fixed within the hour; the two affected routes had no traffic |

## Measured results

| Measure | Value |
| --- | --- |
| Planner eval, first baseline | validation 25%, host 75%, recall 0.88, $0.34/case |
| Planner eval after contract fix (gated) | validation 100%, host 100%, recall 0.92, precision 0.84, $0.12/case |
| Knowledge answer (grounded, cited) | about $0.01-0.02, 7-12 s |
| SQL-first answer | $0, under 400 ms |
| Trade research run | $2.41 before context editing, $1.16 after (72% cached) |
| Onboarding workflow (no research) | about 3 minutes; stops for owner review when hours, prices or licenses are unknown |

## Not available, and what stands in

| Named in the prompt | Stand-in | To switch |
| --- | --- | --- |
| Temporal | Postgres durable engine | set `TEMPORAL_ADDRESS` (+ `TEMPORAL_API_KEY`), run the worker |
| Redis | in-process LRU + Postgres `ai_cache` | set `REDIS_URL` |
| ClickHouse | Postgres analytics functions | set `CLICKHOUSE_URL` |
| Sentry, OTLP | traces in Postgres | set `SENTRY_DSN`, `OTEL_EXPORTER_OTLP_ENDPOINT` |
| OpenAI, Gemini | Anthropic only | set `OPENAI_API_KEY`, `GEMINI_API_KEY` |

## Remaining work

1. Run one onboarding workflow for a real tenant to exercise browser verification and provisioning end to end.
2. Add accept/reject/correct controls to AI outputs in the dashboards, and emit business outcomes from bookings, orders and calls.
3. Planner field recall is 0.5: improve through the eval-gated prompt process (new version as canary).
4. Reduce knowledge-answer cost: rerank once per level instead of per widening step.
5. Product documentation in the knowledge base is thin (one paragraph per module).
6. Provision the optional backends above when volume justifies them.
