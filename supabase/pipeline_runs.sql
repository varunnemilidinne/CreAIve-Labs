create table if not exists pipeline_runs (
  id                   uuid primary key default gen_random_uuid(),
  email                text not null,
  description          text,
  status               text not null default 'running', -- running | done | error | exists
  business_name        text,
  business_type        text,
  error_message        text,
  agents               jsonb not null default '{}'::jsonb,
  token_usage          jsonb default '{}'::jsonb,  -- per-agent breakdown
  total_input_tokens   int default 0,
  total_output_tokens  int default 0,
  total_cost_usd       numeric(10,6) default 0,
  created_at           timestamptz not null default now(),
  completed_at         timestamptz
);

-- Run this in Supabase SQL editor to add columns to existing table:
-- alter table pipeline_runs add column if not exists token_usage jsonb default '{}'::jsonb;
-- alter table pipeline_runs add column if not exists total_input_tokens int default 0;
-- alter table pipeline_runs add column if not exists total_output_tokens int default 0;
-- alter table pipeline_runs add column if not exists total_cost_usd numeric(10,6) default 0;

create index if not exists pipeline_runs_created_at_idx on pipeline_runs(created_at desc);
