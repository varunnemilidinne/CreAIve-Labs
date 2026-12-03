-- 0005 Module gap requests and analytics functions for the AI Control Center.

set search_path = public, extensions;

create table if not exists public.ai_gap_requests (
  id uuid primary key default gen_random_uuid(),
  created_at timestamptz not null default now(),
  tenant_id uuid,
  need text not null,
  spec jsonb not null,
  status text not null default 'open' check (status in ('open', 'accepted', 'in_progress', 'shipped', 'rejected')),
  trace_id text,
  workflow_id text,
  github_issue_url text
);
alter table public.ai_gap_requests enable row level security;
revoke all on public.ai_gap_requests from anon, authenticated;

-- Time series for any window. Bucket: minute | hour | day.
create or replace function public.ai_metrics_timeseries(
  p_from timestamptz, p_to timestamptz, p_bucket text default 'hour',
  p_feature text default null, p_model text default null, p_tenant uuid default null
) returns table (
  bucket timestamptz, requests bigint, successes bigint, errors bigint, rejected bigint,
  p50_ms numeric, p95_ms numeric, p99_ms numeric,
  input_tokens bigint, cached_tokens bigint, output_tokens bigint, cost_usd numeric
)
language sql stable security definer set search_path = public
as $$
  select date_trunc(p_bucket, created_at) as bucket,
         count(*), count(*) filter (where status = 'success'), count(*) filter (where status = 'error'),
         count(*) filter (where status = 'rejected'),
         percentile_cont(0.5) within group (order by latency_ms)::numeric,
         percentile_cont(0.95) within group (order by latency_ms)::numeric,
         percentile_cont(0.99) within group (order by latency_ms)::numeric,
         coalesce(sum(input_tokens), 0), coalesce(sum(cached_input_tokens), 0), coalesce(sum(output_tokens), 0),
         coalesce(sum(cost_usd), 0)
  from public.ai_traces
  where created_at >= p_from and created_at < p_to
    and (p_feature is null or feature = p_feature)
    and (p_model is null or model = p_model)
    and (p_tenant is null or tenant_id = p_tenant)
  group by 1 order by 1;
$$;

-- Breakdown by one dimension: model | provider | feature | task_type | tenant | status | prompt.
create or replace function public.ai_metrics_breakdown(p_from timestamptz, p_to timestamptz, p_dim text)
returns table (
  key text, requests bigint, successes bigint, p50_ms numeric, p95_ms numeric, input_tokens bigint, cached_tokens bigint,
  output_tokens bigint, cost_usd numeric, retries bigint, fallbacks bigint, escalations bigint
)
language sql stable security definer set search_path = public
as $$
  select coalesce(case p_dim
           when 'model' then model when 'provider' then provider when 'feature' then feature
           when 'task_type' then task_type when 'tenant' then tenant_id::text when 'status' then status
           when 'prompt' then prompt_id || ' v' || prompt_version::text end, '(none)') as key,
         count(*), count(*) filter (where status = 'success'),
         percentile_cont(0.5) within group (order by latency_ms)::numeric,
         percentile_cont(0.95) within group (order by latency_ms)::numeric,
         coalesce(sum(input_tokens), 0), coalesce(sum(cached_input_tokens), 0), coalesce(sum(output_tokens), 0),
         coalesce(sum(cost_usd), 0), coalesce(sum(retries), 0), coalesce(sum(fallbacks), 0), coalesce(sum(escalations), 0)
  from public.ai_traces
  where created_at >= p_from and created_at < p_to
  group by 1 order by 2 desc limit 200;
$$;

-- Span statistics by kind (tool, agent, retrieval, model, validator, workflow, browser).
create or replace function public.ai_span_stats(p_from timestamptz, p_to timestamptz, p_kind text)
returns table (name text, calls bigint, errors bigint, p50_ms numeric, p95_ms numeric, avg_ms numeric)
language sql stable security definer set search_path = public
as $$
  select regexp_replace(name, ' step [0-9]+$', '') as name, count(*), count(*) filter (where status = 'error'),
         percentile_cont(0.5) within group (order by duration_ms)::numeric,
         percentile_cont(0.95) within group (order by duration_ms)::numeric,
         avg(duration_ms)::numeric
  from public.ai_spans
  where started_at >= p_from and started_at < p_to and kind = p_kind
  group by 1 order by 2 desc limit 200;
$$;

revoke all on function public.ai_metrics_timeseries(timestamptz, timestamptz, text, text, text, uuid) from public, anon, authenticated;
revoke all on function public.ai_metrics_breakdown(timestamptz, timestamptz, text) from public, anon, authenticated;
revoke all on function public.ai_span_stats(timestamptz, timestamptz, text) from public, anon, authenticated;
