# Implementation checkpoint: generated business operating systems

Checkpoint date: 2026-09-26. Production build: `6af4539` (runtime reports its version at `/api/intelligence/health`).
Start a new session from this file, not from conversation history. Architecture reference: `README.md` (runtime) and this file (business OS and reliability).

## 1. What exists and is live

| Area | State | Where |
| --- | --- | --- |
| Intelligence runtime (Python, FastAPI) | Live | `backend/app/intelligence`, Vercel fn `api/intelligence.py` |
| Generated business OS (new trades) | Live; 4 fixture businesses published | `backend/app/intelligence/os/*`, renderer `app/dashboard/os`, API `app/api/os/*`, `lib/os/*`, `components/os/*` |
| Multi-agent blueprint generation | Live | `os/agents.py`, `os/pipeline.py`, `os/merge.py`, prompts `prompts/versions/os_*` |
| Reliability + calibration layer | Live | `reliability/*`, migration 0007, Control Center `/ai/reliability` |
| Release gate | Enforced for every deploy | `.github/workflows/release-gate.yml`, `reliability/gate.py`, `scripts/release.sh` |
| Fixture isolation | Live | migration 0008, `reliability/fixtures.py` |

Database migrations applied in production: 0001 to 0008 (ledger `schema_migrations`; workflow "Database migrations" applies on push to `db/migrations`).

## 2. How a new U.S. business is onboarded (trade-agnostic)

Signup (`app/api/signup/route.ts`) creates tenant + owner login. Trades with a hand-built dashboard (restaurant, grooming, landscaping, contractor, spa, clinic and the other types in `DASHBOARD_TYPES`) route to that dashboard. Every other trade: profile role `os` (login routes to `/dashboard/os`, which shows build progress until published) and `POST /ai/business/configure` starts `business_onboarding`.

Workflow steps (`workflows/onboarding.py`, each durable and checkpointed in `wf_steps`):

intake, normalize_identity (skipped for fixtures), lookup_trade_profile, determine_gaps, research (flag `research.enabled`), retrieve_knowledge, choose_path (`os/pipeline.host_for`: only the six host trades stay on the host path; everything else is `os`), create_blueprint (host path only), os_intake (intake normalizer agent: atomic requirements), os_domain_model (domain modeler; adapts an approved trade template if one exists), os_specialists (operations, ui, growth, compliance in parallel), os_assemble (code merge, code validation, error router, at most 2 repair rounds, then prune only optional parts), os_review (independent reviewer v2; one routed repair in a second invocation), os_priors (trade priors, skipped for fixtures), validate, simulate (generated mandatory scenarios + scenario-generator scenarios), browser_verify (Playwright in GitHub Actions, preview mode, every page + a record through every form; requires evidence for every page and form), provision (code: publish, owner role `os`, feature flags, trade template unless fixture), publish, observe (7-day Perfect Provision Rate).

Agents exchange structured state only (`os/agents.py` models: IntakeOut, DomainModel, OperationsOut, UIOut, GrowthOut, ComplianceOut, ReviewOut, ScenariosOut). Merger, validator, simulator, provisioner are code.

Owner questions: merger groups licenses/permits/insurance/legal/tax into one `licenses_and_insurance` checklist, removes exact and near duplicates and anything similar to an answered question, asks at most 5 (blocking first). Only questions whose id contains hour/timezone/licen/permit/insurance/legal/deposit/refund/cancellation block publishing (`validation/compiler.is_blocking`). Answers: `POST /api/os/answers` (owner) or runtime `/v1/workflows/{id}/answers`; for generated systems they re-run from os_specialists.

## 3. Blueprint DSL (os.1)

`os/blueprint.py` (Python) mirrored in `lib/os/types.ts`. Entities with roles (customer, work, asset, log, estimate, invoice, catalog, other), 17 field types, statuses with tones and done flags, recurrence, safe ranges, sensitive fields (hidden from staff), pages (table, board, calendar, log), nav groups, home widgets (count, sum, today, alerts, recent), automations (created / status_changed / out_of_range -> sms_customer (owner approval required) / notify_owner / create_record with type-compatible `mapping`, `defaults`, `$id`, `$customer`), platform features (calls, brain, sms, marketing, reviews, loyalty, retention, staff, expenses, analytics), phone agent intake. Validation: `os/compiler.py` (about 175 checks on the pool fixture).

Record rules exist twice and must stay identical: `os/records.py` and `lib/os/records.ts`, both checked by `backend/tests/fixtures/os_record_vectors.json` (`tests/os/records-vectors.mjs` in CI and the gate).

Storage: `os_blueprints` (versioned per tenant; tenant_id null = trade template), `os_records` (one tenant-scoped jsonb store, validated writes only through `lib/os/server.ts writeRecord`), `os_events`, bucket `os-files`. Customers mirror into `customer_profiles` so texts, loyalty, retention and brain work.

## 4. Reliability layer (mandatory)

| Requirement | Implementation |
| --- | --- |
| Replay harness | `reliability/replay.py`; datasets `evaluation/replay/<task>.<trade>.v<N>.json` (trade, NAICS, jurisdiction tagged; label_source human/synthetic); scored on final outcome (decision + records written through the real rules). Current: phone_intake.pool_service (10), phone_intake.dog_walking (6), synthetic |
| Selective answering | `reliability/decisions.py` POLICIES per task; ANSWER/ABSTAIN/ESCALATE/RESEARCH_MORE; code applies evidence floor; metrics coverage (useful coverage in replay), selective accuracy, abstention, escalation, false confidence |
| Calibration | `reliability/calibration.py`; `ai_predictions`; Brier, ECE, reliability curve; numbers shown only after 200 resolved outcomes and ECE at or below 0.05, evidence bands before that; fixture predictions excluded |
| Shadow mode / earned autonomy | `reliability/autonomy.py`, `ai_autonomy`; default shadow; promotion earned from 20+ resolved predictions at policy thresholds, granted by owner (`/api/os/autonomy`) |
| Tenant learning | `reliability/learning.py`, `ai_tenant_learning` append-only versions, bias correction; `/v1/os/forecast` (read-only in preview) |
| Trade priors | `reliability/priors.py`, `ai_trade_priors` (trade, NAICS, parent_trade, jurisdiction, version, status hypothesis) |
| Voice SLO | Retell `call.latency` -> `voice_call_metrics`; `voice_latency()` SQL; budget p50 800 ms / p95 1500 ms |
| Audit | `ai_decisions` (signal, evidence, summary, tool, validation, outcome) from phone intake and automations; "Why the AI did this" on record pages; Control Center |
| Release rule | `reliability/gate.py`: unit tests, deterministic evals, security tests, replay + outcome, selective thresholds, calibration, voice latency, cost, regression vs last passing run; budgets `evaluation/replay/budgets.json` |

Phone intake is canonical in Python (`os/intake.py`, prompt `os_phone_intake` v3): every value needs a verbatim (punctuation-insensitive) transcript quote or must itself appear in the transcript; `plan_writes` returns the exact writes the TypeScript side applies.

## 5. Operating rules

- Deploy only with `./scripts/release.sh` after pushing: it waits for the Release gate on HEAD and deploys that exact commit from a clean worktree, stamping `VERCEL_GIT_COMMIT_SHA`. Never plain `vercel --prod`.
- Local `.env.local` has an empty `ANTHROPIC_API_KEY`; model replays run only in GitHub Actions.
- Prompt change = new `vN.md`, previous version `status: retired`; the gate replays it.
- Workflows advance by self-chaining (`engine.kick`, `CONTINUE_MIN_S`, `KICK_WITHIN_S`); the GitHub scheduled dispatcher is only a backstop (GitHub throttles it to hours).
- Re-running a step clears its evidence (`engine.reset_steps`, `STEP_EVIDENCE`). Do not delete verification rows by timestamp (the browser step's started_at moves forward while waiting; that deleted valid evidence once and it had to be regenerated).
- Fixture tenants (`tenants.is_fixture`): no owner-answer or intake claims, no trade templates, no priors, excluded from calibration and the gate.

## 6. Fixture businesses (validation only; never knowledge)

Logins in `~/Desktop/demo-logins.json` (not in the repo). All `is_fixture = true`, role `os`, published after full evidence:

| Business | Trade | Run | Blueprint v | Reviewer fit | Simulation (pass/total, mandatory fails) | Browser (pass/total, mandatory fails) | AI cost |
| --- | --- | --- | --- | --- | --- | --- | --- |
| Blue Pools Austin | pool service, Austin TX | e0deda06 | 6 | 0.91 | 40/44, 0 | 30/33, 0 (3 = personas not in product) | $1.86 |
| Happy Paws Walks | dog walking, Denver CO | 21cb10a0 | 7 | 0.88 | 32/35, 0 | 29/32, 0 | $1.55 |
| Bright and Clean Homes | home cleaning, Phoenix AZ | 896f4e72 | 7 | 0.82 | 36/37, 0 | 26/29, 0 | $1.98 |
| CoolAir Heating and Cooling | HVAC, Atlanta GA | 00e323cf | 11 | 0.82 | 40/44, 0 | 31/34, 0 | $3.20 |

All four were re-run from os_assemble on 2026-09-26 so marketing (now mandatory) is in every published blueprint; the marketing page passed the browser check for each. Reviewer fit and AI cost columns are from the original runs. Their demo owner answers live only in workflow state (`intake.answers`, prefixed "(Demo owner answer)"). Demo-derived claims (60), sources (9) and priors for pool_service, dog_walking, home_cleaning v1 were removed or retired. Screenshots: `~/Desktop/generated-systems/`.

## 7. Known issues (open)

1. Some owner questions are about field values ("technician name", "pool size gallons") instead of business facts; the modeler/compliance prompts need a rule that unknowns are business decisions only, plus a code filter.
2. Deferred questions surface after earlier ones are answered (by design, capped at 5), but CoolAir shows pricing questions that should have been in the first batch; order questions by business impact.
3. Supabase Auth Site URL appears to be `http://localhost:3000` (magic links redirected there). Password-reset emails for real users are likely affected. Owner must fix in Supabase dashboard (Authentication, URL configuration); not changed by the agent.
4. Replay datasets are small and synthetic (16 cases). Target is 300-500 human-labeled production interactions per mature trade: add production capture (`label_source = production_unlabeled`) and a labeling screen.
5. Brain answers, OS generation and knowledge answers have no replay runner yet (`RUNNERS` only has phone_intake).
6. Growth agent (Haiku) sometimes returns no features; merger uses the default set (reported in merge fixes).
7. Manager and customer personas do not exist; crew persona only runs when a staff login exists.
8. `/dashboard/os` feature pages reuse shared components; reviews page is read-only (review link settings live elsewhere).
9. Retell agent is not created for generated-system signups when Retell is unavailable; voice metrics only arrive for tenants with an agent.

## 8. Next work (in order)

1. Generalized business classification: NAICS taxonomy table + classifier agent (task `trade_classification` policy already defined) producing `{naics_code, trade slug, parent_trade, confidence evidence, decision}`; store on `os_blueprints.classification`; `Intake.naics_code`/`jurisdiction` already exist.
2. Dynamic trade discovery: unseen trade -> nearest existing trade templates (parent_trade) + research workers; template reuse already in `s_os_model`.
3. Hierarchical trade profiles: sector -> industry (NAICS 4-6) -> trade -> state -> city overlays; `ai_trade_priors` and `kb_trade_profiles` get parent/jurisdiction resolution (priors.latest already resolves city -> state -> national -> parent).
4. State/local regulatory research workers keyed by jurisdiction; claims scoped by jurisdiction; compliance agent consumes them.
5. Reusable module composition: extract approved entities/pages/automations from published non-fixture blueprints into a module library the modeler composes from.
6. Evaluation datasets across many trades: phone intake per trade family, os_generation runner (nightly, cost-capped), classification set; wire into the gate by change type.
7. Fix known issues 1, 2, 4, 5 above.

## 9. Verification commands

```
cd backend && ../.venv/bin/python -m pytest -q                  # 121 tests
node --experimental-strip-types tests/os/records-vectors.mjs    # 26 shared vectors
python -m backend.app.intelligence.evaluation.runner --suites deterministic --gate
python -m backend.app.intelligence.reliability.gate --datasets none   # local gate without model replay
./scripts/release.sh                                             # after push: gated production deploy
```

## 10. Website chat service (creaivelabs.com assistant "Reddy"), added 2026-09-26

Code: `services/chat` (package `creaive_chat`). Stack as requested: FastAPI + Pydantic gateway, LangGraph orchestrator with LangChain ChatAnthropic, tool gateway also exposed over MCP (`/mcp`, read-only tools, `CHAT_MCP_TOKEN`), Redis (session state, limits, caches, locks), Temporal (`BookDemoWorkflow`), Postgres + pgvector + FTS via the runtime's hybrid retrieval, OpenTelemetry, Pyright, pytest, Playwright, Docker, Kubernetes manifests (`services/chat/k8s`), GitHub Actions (`.github/workflows/chat.yml`).

- Graph: guard_input -> route (rules, `policy.py`) -> build_context (tools allowed per intent) -> retrieve (facts + product docs) -> llm -> tools (<= 3 rounds) -> validate (guardrails, citations). Output contract ANSWER | ASK_CLARIFICATION | ESCALATE | UNKNOWN.
- Consultant (`consult.py`): trade classified from the knowledge base (playbook aliases + hybrid search, cosine-reranked; thresholds TRADE_MIN_COS 0.84, margin 0.035, calibrated on gte-small); needs from playbooks (unverified, steering only); capabilities only from verified product docs (CAPABILITY_MIN_SCORE 0.815); unmatched needs are UNKNOWN. Draft/fixture trade profiles are excluded.
- Facts: `facts.py` (code-owned, FACTS_VERSION). Prompt: `prompt.py` (PROMPT_VERSION 3).
- Data: migration 0009 (`site_chat_sessions`, `site_chat_messages`, `site_chat_tool_calls`), leads (`source` site-chat / site-chat-demo / site-chat-support), `ai_traces` feature `site_chat`, monitor writes `ops_events` names `site_chat.*`.
- Evals: `services/chat/evals` (golden.v1.json, 120 synthetic cases; target 300-500 with production questions), `run.py --gate --record` -> `ai_eval_runs` dataset `site_chat`; thresholds.json.
- Local stack: `docker compose -f services/chat/docker-compose.yml --env-file .env.chat up` (Redis, Temporal dev, Jaeger :16686, api :8080, workers). `.env.chat` is gitignored.
- Website: LIVE 2026-09-26. my-company-site main `6a90f9f` (merged `chat-service-proxy`); Vercel prod has `CHAT_API_URL=https://chat.creaivelabs.com` + `SITE_CHAT_TOKEN`, so www.creaivelabs.com/api/chat proxies to Reddy (old OpenAI bot is only the fallback when those are unset). Verified: bakery/advertising question returned Marketing + SMS sources and book_demo CTA, row landed in `site_chat_messages` (test session deleted). New widget UI awaits mockup approval: https://claude.ai/artifact/686YvKJw813ctaY2Y4dLCZ
- LIVE at https://chat.creaivelabs.com (Oracle Always Free ARM VM 129.158.219.193, 4 OCPU/24 GB, k3s; Redis + Temporal in-cluster on PVCs; Let's Encrypt cert via cert-manager). Deployed by `.github/workflows/chat.yml` run 36284150254: multi-arch images to GHCR, SSH tunnel to the k3s API (6443 closed; secrets ORACLE_SSH_KEY/ORACLE_HOST/ORACLE_KNOWN_HOSTS), `chat-secrets` + pull secret, overlay `free` (repo var K8S_OVERLAY), canary -> smoke -> promote. DNS: Namecheap A record chat -> VM IP.
- Open: Playwright CI leaves ~60 `pw-` sessions in production chat tables; clean/filter before the chat admin page counts visitors. Chat admin page (conversations, transcripts, metrics) awaits mockup approval.

## 11. Notification pipeline (admin push), 2026-09-26

Campaign -> stage -> segment -> person/device -> provider event -> reason -> retry/fix/suppress -> business outcome. Migration 0010 (applied). Code: `lib/notifications.ts` (expansion with suppressed rows, dispatch with provider events and retry 1/5/15 min, outcome evaluation), `lib/push.ts` (`sendDetailed`), `lib/notification-analytics.ts`, `/api/admin/notifications` (draft -> test -> approve -> send), `/api/admin/notifications/[id]` (analytics, trace, retry/suppress), `/api/notify/event` (delivered, clicked, destination, complaint), `/dashboard/notifications/[id]`.

- `dispatch(budget, { campaignId })` and `evaluateOutcomes(s, campaignId)` accept a campaign scope; production calls are unscoped. Tests must always scope.
- iPhone "delivered" = accepted by Apple until the iOS app adds a Notification Service Extension that reports receipt; web is confirmed by the service worker.
- Not deployed yet: committed on main, awaiting the owner's go-ahead to run `scripts/release.sh`.

**Fixture owners.** A tenant's owner is its profile with `profiles.tenant_id = tenants.id` and a non-staff role (the rule `sendToTenantOwners` and the "owners" audience use; tenants have no owner column; profile id = auth user id). Each of the four fixtures has exactly one owner profile, role `os`, with a real login (for example happypaws.demo@creaivelabs.com); `profiles.email` is empty for them, the email lives on the auth user.

**E2E test** `tests/notifications/pipeline.e2e.ts` (run: `npx tsx --env-file=.env.local --tsconfig tsconfig.json tests/notifications/pipeline.e2e.ts`): refuses non-fixture tenants, resolves the owner as above, suppresses any device it did not create, scopes dispatch to its campaign, uses real provider responses (expired FCM 410, a local HTTPS push service answering 201 and 503-503-201, an unreachable host), checks 22 assertions and removes everything it created. Last run 2026-09-26: 22/22 passed.
