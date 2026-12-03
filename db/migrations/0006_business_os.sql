-- 0006 Generated business operating systems: blueprints, one tenant-scoped
-- record store, automation event log, private file bucket.
-- Server-only: every read and write goes through /api/os/* (auth + validation).

set search_path = public, extensions;

create table if not exists public.os_blueprints (
  id uuid primary key default gen_random_uuid(),
  created_at timestamptz not null default now(),
  tenant_id uuid references public.tenants(id) on delete cascade,   -- null = reusable trade template
  trade text not null,
  version int not null,
  status text not null default 'draft'
    check (status in ('draft', 'validated', 'requires_review', 'published', 'superseded', 'rejected')),
  blueprint jsonb not null,
  validation jsonb,
  approved_automations text[] not null default '{}',
  workflow_id text,
  trace_id text,
  published_at timestamptz
);
create unique index if not exists os_blueprints_tenant_version on public.os_blueprints (coalesce(tenant_id, '00000000-0000-0000-0000-000000000000'::uuid), trade, version);
create index if not exists os_blueprints_published on public.os_blueprints (tenant_id) where status = 'published';
create index if not exists os_blueprints_templates on public.os_blueprints (trade, version desc) where tenant_id is null;

create table if not exists public.os_records (
  id uuid primary key default gen_random_uuid(),
  tenant_id uuid not null references public.tenants(id) on delete cascade,
  entity text not null,
  data jsonb not null default '{}'::jsonb,
  status text,
  repeat text check (repeat is null or repeat in ('none', 'weekly', 'biweekly', 'monthly')),
  customer_id uuid,                -- os_records.id of the customer record
  customer_profile_id uuid,        -- mirror in customer_profiles (SMS, loyalty, retention, brain)
  flags jsonb not null default '[]'::jsonb,
  source text not null default 'dashboard',
  created_by uuid,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  deleted_at timestamptz
);
create index if not exists os_records_list on public.os_records (tenant_id, entity, created_at desc) where deleted_at is null;
create index if not exists os_records_customer on public.os_records (tenant_id, customer_id) where deleted_at is null;
create index if not exists os_records_data on public.os_records using gin (data jsonb_path_ops);

create table if not exists public.os_events (
  id bigint generated always as identity primary key,
  created_at timestamptz not null default now(),
  tenant_id uuid not null references public.tenants(id) on delete cascade,
  record_id uuid,
  entity text,
  kind text not null,              -- automation | recurrence | intake | error
  automation_id text,
  status text not null check (status in ('done', 'sent', 'skipped', 'needs_approval', 'failed')),
  detail jsonb not null default '{}'::jsonb
);
create index if not exists os_events_tenant on public.os_events (tenant_id, created_at desc);

alter table public.os_blueprints enable row level security;
alter table public.os_records enable row level security;
alter table public.os_events enable row level security;
revoke all on public.os_blueprints, public.os_records, public.os_events from anon, authenticated;

insert into storage.buckets (id, name, public) values ('os-files', 'os-files', false) on conflict (id) do nothing;
