-- History for the admin "Production health" page (/dashboard/ops).
-- Written by api/ops_metrics.py with the service role key only.
create table if not exists public.ops_metrics_snapshots (
  id uuid primary key default gen_random_uuid(),
  created_at timestamptz not null default now(),
  summary jsonb not null,
  groups jsonb not null
);

create index if not exists ops_metrics_snapshots_created_at_idx
  on public.ops_metrics_snapshots (created_at desc);

-- No policies: only the service role (server side) can read or write.
alter table public.ops_metrics_snapshots enable row level security;

-- Real-user and server events for /dashboard/ops: page views, web vitals,
-- browser errors, API requests, server spans (tracing), webhook checks.
create table if not exists public.ops_events (
  id bigserial primary key,
  ts timestamptz not null default now(),
  kind text not null,            -- page | vital | js_error | api | span | webhook_sig
  name text,                     -- vital name, span name, error message (trimmed)
  path text,
  session text,                  -- random per browser tab, no personal data
  value double precision,        -- vital value or span duration in ms
  ok boolean,
  meta jsonb
);
create index if not exists ops_events_kind_ts_idx on public.ops_events (kind, ts desc);
alter table public.ops_events enable row level security;

-- Results written by the daily GitHub Actions run (.github/workflows/ops-tests.yml).
create table if not exists public.ops_test_results (
  id bigserial primary key,
  ts timestamptz not null default now(),
  suite text not null,           -- unit | e2e | a11y | load | db | tenant | ci | deploy | ...
  passed integer,
  failed integer,
  total integer,
  duration_ms integer,
  details jsonb
);
create index if not exists ops_test_results_suite_ts_idx on public.ops_test_results (suite, ts desc);
alter table public.ops_test_results enable row level security;

-- Keep 90 days of events.
create or replace function public.ops_events_prune() returns void
language sql security definer set search_path = public as $$
  delete from public.ops_events where ts < now() - interval '90 days'
$$;

-- Make the new tables visible to the REST API immediately.
notify pgrst, 'reload schema';
