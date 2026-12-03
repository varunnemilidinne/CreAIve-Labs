-- 0001 Intelligence core: registries, traces, budgets, caches, tools, approvals,
-- feedback and outcomes. New tables only. Server-only access (RLS on, anon and
-- authenticated revoked): everything is read and written by the Intelligence
-- Runtime with the service key.

set search_path = public, extensions;

-- pgvector (Supabase installs extensions into the extensions schema).
create extension if not exists vector with schema extensions;

create table if not exists public.schema_migrations (
  version text primary key,
  name text not null,
  checksum text not null,
  applied_at timestamptz not null default now()
);

-- Model registry. Prices are per million tokens (USD). pricing_verified=false
-- marks estimates that must be confirmed against the provider's price page.
create table if not exists public.ai_models (
  model_id text primary key,
  provider text not null check (provider in ('anthropic', 'openai', 'gemini')),
  display_name text not null,
  reasoning_class text not null check (reasoning_class in ('small', 'medium', 'large')),
  latency_class text not null check (latency_class in ('fast', 'standard', 'slow')),
  context_limit int not null,
  max_output_tokens int not null,
  structured_output boolean not null default true,
  tool_support boolean not null default true,
  vision_support boolean not null default false,
  audio_support boolean not null default false,
  input_cost_per_mtok numeric not null,
  output_cost_per_mtok numeric not null,
  cached_input_cost_per_mtok numeric,
  cache_write_cost_per_mtok numeric,
  pricing_verified boolean not null default false,
  enabled boolean not null default true,
  eval_score numeric,
  task_scores jsonb not null default '{}'::jsonb,
  updated_at timestamptz not null default now()
);

-- Prompt registry (versioned). Stable system text lives here so it can be
-- cached by the provider and evaluated before rollout.
create table if not exists public.ai_prompts (
  prompt_id text not null,
  version int not null,
  purpose text not null,
  body text not null,
  model_compatibility text[] not null default '{}',
  status text not null default 'draft' check (status in ('draft', 'canary', 'active', 'retired')),
  eval_results jsonb,
  created_at timestamptz not null default now(),
  primary key (prompt_id, version)
);

-- Feature flags for prompts, models, agents, retrieval strategies, modules.
create table if not exists public.ai_feature_flags (
  key text primary key,
  description text not null default '',
  mode text not null default 'off' check (mode in ('off', 'internal', 'tenants', 'percent', 'full')),
  tenant_ids uuid[] not null default '{}',
  percent int not null default 0 check (percent between 0 and 100),
  variant jsonb not null default '{}'::jsonb,
  updated_by text,
  updated_at timestamptz not null default now()
);

-- Budgets per tenant (null limits = platform default from runtime config).
create table if not exists public.ai_budgets (
  tenant_id uuid primary key,
  daily_token_limit bigint,
  daily_cost_limit_usd numeric,
  monthly_cost_limit_usd numeric,
  updated_at timestamptz not null default now()
);

-- Usage rollup. tenant_id 00000000-0000-0000-0000-000000000000 = platform.
create table if not exists public.ai_usage_daily (
  tenant_id uuid not null,
  day date not null,
  requests int not null default 0,
  input_tokens bigint not null default 0,
  cached_input_tokens bigint not null default 0,
  output_tokens bigint not null default 0,
  cost_usd numeric not null default 0,
  primary key (tenant_id, day)
);

create or replace function public.ai_record_usage(
  p_tenant uuid, p_input bigint, p_cached bigint, p_output bigint, p_cost numeric
) returns void language sql security definer set search_path = public as $$
  insert into public.ai_usage_daily as u (tenant_id, day, requests, input_tokens, cached_input_tokens, output_tokens, cost_usd)
  values (coalesce(p_tenant, '00000000-0000-0000-0000-000000000000'), (now() at time zone 'utc')::date, 1, p_input, p_cached, p_output, p_cost)
  on conflict (tenant_id, day) do update set
    requests = u.requests + 1,
    input_tokens = u.input_tokens + excluded.input_tokens,
    cached_input_tokens = u.cached_input_tokens + excluded.cached_input_tokens,
    output_tokens = u.output_tokens + excluded.output_tokens,
    cost_usd = u.cost_usd + excluded.cost_usd;
$$;

-- One row per AI request (the trace model in section 39 of the build prompt).
create table if not exists public.ai_traces (
  trace_id text primary key,
  created_at timestamptz not null default now(),
  tenant_id uuid,
  user_id uuid,
  request_id text,
  session_id text,
  workflow_id text,
  agent_run_id text,
  feature text not null,
  task_type text,
  router_result jsonb,
  prompt_id text,
  prompt_version int,
  provider text,
  model text,
  retrieval_query text,
  retrieved_claim_ids uuid[],
  retrieved_source_ids uuid[],
  retrieval_scores jsonb,
  reranker_scores jsonb,
  tools_discovered text[],
  tools_exposed text[],
  tools_invoked text[],
  input_tokens int not null default 0,
  cached_input_tokens int not null default 0,
  cache_write_tokens int not null default 0,
  output_tokens int not null default 0,
  latency_ms int,
  cost_usd numeric not null default 0,
  validation jsonb,
  retries int not null default 0,
  fallbacks int not null default 0,
  escalations int not null default 0,
  status text not null default 'running' check (status in ('running', 'success', 'error', 'rejected', 'unknown', 'requires_review')),
  error text,
  final_result jsonb,
  user_feedback text,
  business_outcome text,
  versions jsonb not null default '{}'::jsonb
);
create index if not exists ai_traces_created on public.ai_traces (created_at desc);
create index if not exists ai_traces_tenant on public.ai_traces (tenant_id, created_at desc);
create index if not exists ai_traces_feature on public.ai_traces (feature, created_at desc);
create index if not exists ai_traces_workflow on public.ai_traces (workflow_id);

-- OpenTelemetry-compatible spans (trace_id 32 hex, span_id 16 hex).
create table if not exists public.ai_spans (
  span_id text primary key,
  trace_id text not null,
  parent_span_id text,
  name text not null,
  kind text not null,
  started_at timestamptz not null,
  duration_ms numeric not null,
  status text not null default 'ok' check (status in ('ok', 'error')),
  tenant_id uuid,
  attributes jsonb not null default '{}'::jsonb,
  input jsonb,
  output jsonb
);
create index if not exists ai_spans_trace on public.ai_spans (trace_id, started_at);
create index if not exists ai_spans_kind on public.ai_spans (kind, started_at desc);

-- Caches L2-L5 (L1 is in-process). Keys always embed tenant scope.
create table if not exists public.ai_cache (
  cache_key text primary key,
  layer text not null check (layer in ('retrieval', 'semantic', 'tool', 'app')),
  tenant_id uuid,
  scope text not null,
  knowledge_version int not null default 0,
  value jsonb not null,
  embedding vector(384),
  hits int not null default 0,
  expires_at timestamptz not null,
  created_at timestamptz not null default now()
);
create index if not exists ai_cache_expiry on public.ai_cache (expires_at);
create index if not exists ai_cache_scope on public.ai_cache (layer, tenant_id, scope);

-- Tool registry mirror (code is the source of truth; synced for the UI).
create table if not exists public.ai_tools (
  tool_id text primary key,
  name text not null,
  domain text not null,
  description text not null,
  schema_version text not null,
  input_schema jsonb not null,
  output_schema jsonb not null,
  required_permissions text[] not null default '{}',
  risk_level text not null check (risk_level in ('low', 'medium', 'high', 'critical')),
  read_only boolean not null,
  has_side_effect boolean not null,
  requires_confirmation boolean not null,
  timeout_ms int not null,
  retry_policy jsonb not null,
  cost_class text not null,
  enabled boolean not null default true,
  updated_at timestamptz not null default now()
);

-- Idempotency for state-changing tools and workflow steps.
create table if not exists public.ai_idempotency (
  key text primary key,
  tenant_id uuid,
  tool_id text not null,
  request_hash text not null,
  status text not null check (status in ('in_progress', 'succeeded', 'failed')),
  response jsonb,
  created_at timestamptz not null default now(),
  expires_at timestamptz not null default now() + interval '7 days'
);

-- Human approval gates (decided outside the model).
create table if not exists public.ai_approvals (
  id uuid primary key default gen_random_uuid(),
  created_at timestamptz not null default now(),
  tenant_id uuid,
  requested_by text,
  tool_id text not null,
  arguments jsonb not null,
  risk_level text not null,
  reason text not null,
  status text not null default 'pending' check (status in ('pending', 'approved', 'rejected', 'expired', 'executed')),
  decided_by text,
  decided_at timestamptz,
  trace_id text,
  workflow_id text,
  result jsonb
);
create index if not exists ai_approvals_pending on public.ai_approvals (status, created_at desc);

-- Feedback and business outcomes, linked to traces.
create table if not exists public.ai_feedback (
  id uuid primary key default gen_random_uuid(),
  created_at timestamptz not null default now(),
  trace_id text,
  workflow_id text,
  tenant_id uuid,
  user_id uuid,
  kind text not null check (kind in ('accepted', 'modified', 'rejected', 'corrected', 'workflow_succeeded', 'workflow_failed', 'customer_converted', 'customer_dropped', 'module_disabled')),
  target text,
  reason text,
  before jsonb,
  after jsonb
);
create index if not exists ai_feedback_trace on public.ai_feedback (trace_id);
create index if not exists ai_feedback_created on public.ai_feedback (created_at desc);

create table if not exists public.ai_outcomes (
  id uuid primary key default gen_random_uuid(),
  created_at timestamptz not null default now(),
  trace_id text,
  workflow_id text,
  tenant_id uuid,
  outcome text not null,
  success boolean not null,
  value numeric,
  attributes jsonb not null default '{}'::jsonb
);
create index if not exists ai_outcomes_created on public.ai_outcomes (outcome, created_at desc);

do $$
declare t text;
begin
  foreach t in array array['schema_migrations','ai_models','ai_prompts','ai_feature_flags','ai_budgets','ai_usage_daily','ai_traces','ai_spans','ai_cache','ai_tools','ai_idempotency','ai_approvals','ai_feedback','ai_outcomes'] loop
    execute format('alter table public.%I enable row level security', t);
    execute format('revoke all on public.%I from anon, authenticated', t);
  end loop;
end $$;
revoke all on function public.ai_record_usage(uuid, bigint, bigint, bigint, numeric) from public, anon, authenticated;
