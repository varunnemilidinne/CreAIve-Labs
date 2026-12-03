-- 0003 Durable workflows (Postgres engine standing in for Temporal),
-- verification results, and the evaluation framework.

set search_path = public, extensions;

create table if not exists public.wf_runs (
  id uuid primary key default gen_random_uuid(),
  workflow_type text not null,
  tenant_id uuid,
  status text not null default 'pending' check (status in ('pending', 'running', 'waiting', 'succeeded', 'failed', 'cancelled', 'requires_review')),
  input jsonb not null,
  state jsonb not null default '{}'::jsonb,
  current_step text,
  attempts int not null default 0,
  max_attempts int not null default 5,
  next_run_at timestamptz not null default now(),
  lease_owner text,
  lease_until timestamptz,
  trace_id text,
  idempotency_key text unique,
  error text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  finished_at timestamptz
);
create index if not exists wf_runs_due on public.wf_runs (status, next_run_at);
create index if not exists wf_runs_tenant on public.wf_runs (tenant_id, created_at desc);

create table if not exists public.wf_steps (
  run_id uuid not null references public.wf_runs(id) on delete cascade,
  step text not null,
  status text not null check (status in ('running', 'succeeded', 'failed', 'waiting', 'skipped')),
  attempt int not null default 1,
  input jsonb,
  output jsonb,
  error text,
  started_at timestamptz not null default now(),
  finished_at timestamptz,
  duration_ms int,
  primary key (run_id, step)
);

-- Lease the next due run (skip locked so concurrent dispatchers never collide).
create or replace function public.wf_lease_next(p_owner text, p_lease_seconds int, p_types text[])
returns setof public.wf_runs
language plpgsql security definer set search_path = public
as $$
declare r public.wf_runs;
begin
  select * into r from public.wf_runs
   where status in ('pending', 'running', 'waiting')
     and next_run_at <= now()
     and (lease_until is null or lease_until < now())
     and (p_types is null or workflow_type = any(p_types))
   order by next_run_at
   limit 1
   for update skip locked;
  if not found then return; end if;
  update public.wf_runs
     set lease_owner = p_owner, lease_until = now() + make_interval(secs => p_lease_seconds),
         status = case when status = 'pending' then 'running' else status end,
         attempts = attempts + 1, updated_at = now()
   where id = r.id
   returning * into r;
  return next r;
end $$;

create table if not exists public.wf_verifications (
  id uuid primary key default gen_random_uuid(),
  run_id uuid references public.wf_runs(id) on delete cascade,
  tenant_id uuid,
  kind text not null check (kind in ('simulation', 'browser')),
  scenario text not null,
  persona text,
  status text not null check (status in ('PASS', 'FAIL', 'UNKNOWN', 'REQUIRES_REVIEW', 'SKIPPED')),
  mandatory boolean not null default true,
  details jsonb not null default '{}'::jsonb,
  artifact_url text,
  latency_ms int,
  created_at timestamptz not null default now()
);
create index if not exists wf_verifications_run on public.wf_verifications (run_id);

-- Evaluation framework.
create table if not exists public.ai_eval_datasets (
  dataset_id text not null,
  version int not null,
  description text not null,
  synthetic boolean not null,
  eval_class text not null,
  created_at timestamptz not null default now(),
  primary key (dataset_id, version)
);

create table if not exists public.ai_eval_cases (
  id uuid primary key default gen_random_uuid(),
  dataset_id text not null,
  dataset_version int not null,
  case_key text not null,
  input jsonb not null,
  expected jsonb not null,
  labels jsonb not null default '{}'::jsonb,
  unique (dataset_id, dataset_version, case_key),
  foreign key (dataset_id, dataset_version) references public.ai_eval_datasets(dataset_id, version) on delete cascade
);

create table if not exists public.ai_eval_runs (
  id uuid primary key default gen_random_uuid(),
  dataset_id text not null,
  dataset_version int not null,
  candidate jsonb not null,
  baseline_run_id uuid references public.ai_eval_runs(id),
  status text not null default 'running' check (status in ('running', 'passed', 'failed', 'error')),
  metrics jsonb not null default '{}'::jsonb,
  gate jsonb,
  git_sha text,
  trigger text,
  created_at timestamptz not null default now(),
  finished_at timestamptz
);
create index if not exists ai_eval_runs_created on public.ai_eval_runs (dataset_id, created_at desc);

create table if not exists public.ai_eval_results (
  run_id uuid not null references public.ai_eval_runs(id) on delete cascade,
  case_id uuid not null references public.ai_eval_cases(id) on delete cascade,
  passed boolean not null,
  metrics jsonb not null default '{}'::jsonb,
  output jsonb,
  error text,
  trace_id text,
  primary key (run_id, case_id)
);

do $$
declare t text;
begin
  foreach t in array array['wf_runs','wf_steps','wf_verifications','ai_eval_datasets','ai_eval_cases','ai_eval_runs','ai_eval_results'] loop
    execute format('alter table public.%I enable row level security', t);
    execute format('revoke all on public.%I from anon, authenticated', t);
  end loop;
end $$;
revoke all on function public.wf_lease_next(text, int, text[]) from public, anon, authenticated;
