-- 0007 Reliability and calibration layer: production replay harness, predictions for
-- calibration and selective answering, tenant learning state (versioned, append-only),
-- earned autonomy (shadow -> assisted -> autonomous), trade priors, voice latency SLOs,
-- auditable decisions. Server-only like every runtime table.

set search_path = public, extensions;

-- Replay datasets: versioned per trade and task; every case has an expected final outcome.
create table if not exists public.ai_replay_cases (
  id uuid primary key default gen_random_uuid(),
  created_at timestamptz not null default now(),
  dataset text not null,                         -- e.g. phone_intake.pool_service
  version int not null default 1,
  task_type text not null,                       -- phone_intake | brain_answer | os_generation | ...
  trade text,                                    -- trade slug; classification keys below are optional
  naics_code text,
  jurisdiction jsonb not null default '{}'::jsonb,   -- {country, state, county, city}
  input jsonb not null,                          -- the original interaction
  context jsonb not null default '{}'::jsonb,    -- tenant/trade context (blueprint, existing records, today)
  expected jsonb not null,                       -- decision, tool calls, state transition, final outcome
  label_source text not null default 'synthetic' check (label_source in ('human', 'synthetic', 'production_unlabeled')),
  labeled_by text,
  labeled_at timestamptz,
  source_trace_id text,
  status text not null default 'active' check (status in ('active', 'retired'))
);
create index if not exists ai_replay_cases_dataset on public.ai_replay_cases (dataset, status);

create table if not exists public.ai_replay_runs (
  id uuid primary key default gen_random_uuid(),
  created_at timestamptz not null default now(),
  git_sha text,
  change_kind text,                              -- prompt | model | agent | rag | tool | workflow | trade_profile | routing | code
  datasets text[] not null default '{}',
  metrics jsonb not null default '{}'::jsonb,
  gates jsonb not null default '{}'::jsonb,
  passed boolean not null
);

create table if not exists public.ai_replay_results (
  id bigint generated always as identity primary key,
  run_id uuid not null references public.ai_replay_runs(id) on delete cascade,
  case_id uuid,
  dataset text not null,
  passed boolean not null,
  decision text,
  expected_decision text,
  failures jsonb not null default '[]'::jsonb,
  actual jsonb,
  cost_usd numeric not null default 0,
  latency_ms int
);

-- Every prediction the system makes, resolved later against what actually happened.
create table if not exists public.ai_predictions (
  id uuid primary key default gen_random_uuid(),
  created_at timestamptz not null default now(),
  tenant_id uuid,
  task_type text not null,
  trade text,
  naics_code text,
  jurisdiction jsonb not null default '{}'::jsonb,
  subject text,                                  -- record id, call id, week key
  decision text not null default 'ANSWER' check (decision in ('ANSWER', 'ABSTAIN', 'ESCALATE', 'RESEARCH_MORE')),
  prediction jsonb not null,
  predicted_probability numeric check (predicted_probability is null or (predicted_probability >= 0 and predicted_probability <= 1)),
  evidence_band text check (evidence_band is null or evidence_band in ('HIGH', 'MEDIUM', 'LOW')),
  actual_outcome jsonb,
  correct boolean,
  error jsonb,
  resolved_at timestamptz,
  model text,
  model_version text,
  prompt_id text,
  prompt_version int,
  policy_version text,
  trace_id text
);
create index if not exists ai_predictions_task on public.ai_predictions (task_type, created_at desc);
create index if not exists ai_predictions_tenant on public.ai_predictions (tenant_id, task_type, created_at desc);
create index if not exists ai_predictions_open on public.ai_predictions (task_type) where resolved_at is null;

-- Tenant learned state: append-only versions (history is never overwritten).
create table if not exists public.ai_tenant_learning (
  id bigint generated always as identity primary key,
  created_at timestamptz not null default now(),
  tenant_id uuid not null,
  key text not null,                             -- e.g. weekly_volume:visit
  version int not null,
  state jsonb not null,                          -- bias, n, mae, last observation
  unique (tenant_id, key, version)
);

-- Earned autonomy per tenant and action.
create table if not exists public.ai_autonomy (
  tenant_id uuid not null,
  action text not null,                          -- phone_intake | automation:<id> | brain
  mode text not null default 'shadow' check (mode in ('shadow', 'assisted', 'autonomous')),
  updated_at timestamptz not null default now(),
  updated_by text,
  evidence jsonb not null default '{}'::jsonb,   -- n, selective accuracy, window
  primary key (tenant_id, action)
);

-- Versioned trade priors: starting hypotheses, never tenant facts. Hierarchical: a
-- trade may inherit from a parent (sector/industry) and be narrowed by jurisdiction.
create table if not exists public.ai_trade_priors (
  id uuid primary key default gen_random_uuid(),
  created_at timestamptz not null default now(),
  trade text not null,
  naics_code text,
  parent_trade text,
  jurisdiction jsonb not null default '{}'::jsonb,   -- {} = national
  version int not null,
  priors jsonb not null,
  evidence_ids text[] not null default '{}',
  status text not null default 'hypothesis' check (status in ('hypothesis', 'validated', 'retired'))
);
create unique index if not exists ai_trade_priors_version on public.ai_trade_priors (trade, (jurisdiction::text), version);

-- Classification of generated systems (trade-agnostic; NAICS and jurisdiction plug in here).
alter table public.os_blueprints add column if not exists naics_code text;
alter table public.os_blueprints add column if not exists classification jsonb not null default '{}'::jsonb;

-- Voice latency per call (Retell reports per-stage percentiles).
create table if not exists public.voice_call_metrics (
  call_id text primary key,
  created_at timestamptz not null default now(),
  tenant_id uuid,
  agent_id text,
  model text,
  region text,
  turns int,
  e2e_p50 int, e2e_p90 int, e2e_p95 int, e2e_p99 int,
  llm_p50 int, llm_p95 int, tts_p50 int, tts_p95 int, asr_p50 int, asr_p95 int, kb_p50 int, kb_p95 int,
  interruptions int,
  raw jsonb not null default '{}'::jsonb
);
create index if not exists voice_call_metrics_tenant on public.voice_call_metrics (tenant_id, created_at desc);

-- Auditable decisions: signal -> evidence -> decision summary -> tool/action -> validation -> outcome.
create table if not exists public.ai_decisions (
  id uuid primary key default gen_random_uuid(),
  created_at timestamptz not null default now(),
  tenant_id uuid,
  actor text not null,                           -- phone_intake | automation:<id> | os_generation | brain
  action text not null,
  mode text,                                     -- shadow | assisted | autonomous
  decision text,                                 -- ANSWER | ABSTAIN | ESCALATE | RESEARCH_MORE
  signal jsonb not null default '{}'::jsonb,
  evidence jsonb not null default '[]'::jsonb,
  summary text,
  tool text,
  validation jsonb not null default '{}'::jsonb,
  outcome jsonb not null default '{}'::jsonb,
  record_id uuid,
  prediction_id uuid,
  trace_id text
);
create index if not exists ai_decisions_tenant on public.ai_decisions (tenant_id, created_at desc);
create index if not exists ai_decisions_record on public.ai_decisions (record_id);

alter table public.ai_replay_cases enable row level security;
alter table public.ai_replay_runs enable row level security;
alter table public.ai_replay_results enable row level security;
alter table public.ai_predictions enable row level security;
alter table public.ai_tenant_learning enable row level security;
alter table public.ai_autonomy enable row level security;
alter table public.ai_trade_priors enable row level security;
alter table public.voice_call_metrics enable row level security;
alter table public.ai_decisions enable row level security;
revoke all on public.ai_replay_cases, public.ai_replay_runs, public.ai_replay_results, public.ai_predictions, public.ai_tenant_learning,
  public.ai_autonomy, public.ai_trade_priors, public.voice_call_metrics, public.ai_decisions from anon, authenticated;

-- Voice latency percentiles over a window, grouped by a dimension.
create or replace function public.voice_latency(p_from timestamptz, p_group text default 'tenant')
returns table (grp text, calls bigint, p50 numeric, p95 numeric, p99 numeric, llm_p95 numeric, tts_p95 numeric, over_budget bigint)
language sql stable security definer set search_path = public
as $$
  select case p_group when 'agent' then agent_id when 'model' then model when 'region' then region else tenant_id::text end,
         count(*),
         percentile_cont(0.5) within group (order by e2e_p50)::numeric,
         percentile_cont(0.95) within group (order by e2e_p95)::numeric,
         percentile_cont(0.99) within group (order by coalesce(e2e_p99, e2e_p95))::numeric,
         percentile_cont(0.95) within group (order by llm_p95)::numeric,
         percentile_cont(0.95) within group (order by tts_p95)::numeric,
         count(*) filter (where e2e_p50 > 800)
  from public.voice_call_metrics where created_at >= p_from
  group by 1 order by 2 desc
$$;
revoke all on function public.voice_latency(timestamptz, text) from anon, authenticated;
