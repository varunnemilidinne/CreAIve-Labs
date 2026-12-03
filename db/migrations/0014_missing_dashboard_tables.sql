-- 0014 Tables the gym, auto, photography and food truck dashboards read and write but that were never created
-- (found 2026-09-25 and re-verified 2026-09-27). Columns follow exactly what the dashboard code sends and reads.
-- Each table is isolated from the start: a signed-in user sees only their own rows (their login for tables keyed by
-- user, their business for tables keyed by business); platform admins see all; the public key gets nothing.

set search_path = public, extensions;

create table if not exists public.gym_membership_plans (
  id uuid primary key default gen_random_uuid(), user_id uuid, tenant_id uuid, name text not null, price numeric not null default 0,
  billing_cycle text not null default 'monthly', features jsonb not null default '[]'::jsonb, active boolean not null default true,
  created_at timestamptz not null default now());
create table if not exists public.gym_leads (
  id uuid primary key default gen_random_uuid(), user_id uuid, tenant_id uuid, name text, customer_name text, phone text default '',
  email text default '', source text default 'walk-in', status text default 'new', notes text default '', created_at timestamptz not null default now());
create table if not exists public.gym_attendance (
  id uuid primary key default gen_random_uuid(), user_id uuid, tenant_id uuid, member_id uuid references public.gym_members(id) on delete cascade,
  notes text default '', check_in_at timestamptz not null default now(), created_at timestamptz not null default now());

create table if not exists public.auto_services (
  id uuid primary key default gen_random_uuid(), user_id uuid, tenant_id uuid, name text not null, category text not null default 'Other',
  base_price numeric, estimated_hours numeric, description text default '', active boolean not null default true, created_at timestamptz not null default now());
create table if not exists public.auto_team (
  id uuid primary key default gen_random_uuid(), user_id uuid, tenant_id uuid, name text not null, role text default 'Technician', phone text default '',
  email text default '', hourly_rate numeric, certifications text default '', notes text default '', active boolean not null default true,
  created_at timestamptz not null default now());
create table if not exists public.auto_repair_orders (
  id uuid primary key default gen_random_uuid(), user_id uuid, tenant_id uuid, ro_number text,
  customer_id uuid references public.auto_customers(id) on delete set null, vehicle_id uuid references public.auto_vehicles(id) on delete set null,
  description text default '', status text not null default 'open', technician text, labor_hours numeric default 0, labor_rate numeric default 0,
  parts_cost numeric default 0, total numeric default 0, promised_date date, notes text default '', created_at timestamptz not null default now(),
  updated_at timestamptz not null default now());

create table if not exists public.photography_customers (
  id uuid primary key default gen_random_uuid(), user_id uuid, tenant_id uuid, name text not null, phone text default '', email text default '',
  type text default 'general', status text default 'active', notes text default '', created_at timestamptz not null default now());
create table if not exists public.photography_invoices (
  id uuid primary key default gen_random_uuid(), user_id uuid, tenant_id uuid, invoice_number text, customer_name text, total numeric not null default 0,
  status text not null default 'draft', due_date date, notes text default '', created_at timestamptz not null default now());
create table if not exists public.photography_appointments (
  id uuid primary key default gen_random_uuid(), user_id uuid, tenant_id uuid, customer_name text, customer_phone text, service_type text,
  requested_date date, scheduled_date date, scheduled_time text, status text not null default 'scheduled', notes text,
  created_at timestamptz not null default now());

create table if not exists public.foodtruck_settings (
  id uuid primary key default gen_random_uuid(), user_id uuid not null unique, tenant_id uuid, truck_name text default '', owner_name text default '',
  phone text default '', email text default '', cuisine_type text default '', description text default '', opening_time text default '10:00',
  closing_time text default '20:00', operating_days jsonb not null default '[]'::jsonb, tax_rate numeric default 0, accept_cash boolean default true,
  accept_card boolean default true, accept_digital boolean default true, order_notifications_sms boolean default true,
  order_notifications_email boolean default false, updated_at timestamptz not null default now());

do $$
declare t text;
begin
  foreach t in array array['gym_membership_plans', 'gym_leads', 'gym_attendance', 'auto_services', 'auto_team', 'auto_repair_orders',
                           'photography_customers', 'photography_invoices', 'photography_appointments', 'foodtruck_settings'] loop
    execute format('create index if not exists %I on public.%I (user_id)', t || '_user', t);
    execute format('create index if not exists %I on public.%I (tenant_id)', t || '_tenant', t);
    execute format('alter table public.%I enable row level security', t);
    execute format('drop policy if exists %I on public.%I', t || '_owner_access', t);
    execute format(
      'create policy %I on public.%I for all to authenticated
         using (user_id = auth.uid() or tenant_id = public.current_tenant_id() or public.is_platform_admin())
         with check (user_id = auth.uid() or tenant_id = public.current_tenant_id() or public.is_platform_admin())',
      t || '_owner_access', t);
    execute format('revoke all on public.%I from anon', t);
    execute format('grant select, insert, update, delete on public.%I to authenticated', t);
  end loop;
end $$;
