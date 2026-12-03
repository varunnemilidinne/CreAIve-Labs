# Implementation plan (ordered by dependency and lowest migration risk)

Each unit ships behind the runtime's feature flags, with tests, and is verified in production before the next depends on it.

| Unit | Delivers | Depends on |
| --- | --- | --- |
| 1. Migration ledger | `db/migrations`, `schema_migrations`, `db-migrate` workflow with down files | — |
| 2. Runtime skeleton | FastAPI app on Vercel, config, Supabase client, health, pytest in CI | 1 |
| 3. Observability core | trace/request/workflow ids, OpenTelemetry spans to `ai_spans`, `ai_traces` | 2 |
| 4. Providers + model registry | Anthropic adapter (live), OpenAI/Gemini adapters (off until keys), pricing, `ai_models` | 3 |
| 5. Gateway + budgets | Auth (service token and user JWT), tenant resolution, rate limits, token/cost budgets, `/v1/messages` passthrough | 4 |
| 6. TypeScript client + call-site migration | `lib/intelligence.ts`; all 36 files routed through the runtime | 5 |
| 7. Prompt registry + flags | Versioned prompts, `ai_feature_flags` (internal, tenant, percent, canary, rollback) | 5 |
| 8. Knowledge store | sources, claims, claim_sources, documents (FTS + pgvector), trade profiles, confidence, conflicts | 1 |
| 9. Embeddings + hybrid retrieval | Edge function, hybrid SQL search, RRF, reranker, progressive retrieval, retrieval cache | 8 |
| 10. Context compiler | ContextBundle, budgets, compression, context editing, working memory | 9 |
| 11. Tool platform | Registry, lazy discovery, permissions, idempotency, approvals, capability tools | 5 |
| 12. Router + cascade | Intent router (rules first), SQL-first answers, model cascade with escalation | 10, 11 |
| 13. Agents | Agent loop, research orchestrator + workers (web search/fetch), planner, verifier, gap agent | 12 |
| 14. Config DSL + compiler | Module catalog, versioned DSL, deterministic validation pipeline | 8 |
| 15. Durable workflows | Engine, onboarding / research / provisioning workflows, dispatcher | 13, 14 |
| 16. Simulation + browser verification | Workflow simulation, Playwright verifier workflow | 15 |
| 17. Evals | Golden datasets (labeled synthetic), graders, regression gate in CI | 13, 14 |
| 18. Feedback + outcomes | Feedback capture, outcome linking, Perfect Provision Rate | 3, 15 |
| 19. AI Control Center | `/ai/*` pages with drill-down to traces | 3–18 |
| 20. Hardening | Injection, isolation, cache isolation, idempotency, outage tests; load tests | all |
