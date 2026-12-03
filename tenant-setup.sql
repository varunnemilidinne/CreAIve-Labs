-- ============================================================
-- STEP 1: Tenants table
-- ============================================================
create table if not exists tenants (
  id uuid default gen_random_uuid() primary key,
  name text not null,
  business_type text not null,
  phone text unique,
  google_review_link text,
  created_at timestamptz default now()
);

alter table tenants enable row level security;

drop policy if exists "admin_manages_tenants" on tenants;
create policy "admin_manages_tenants" on tenants for all
  using (exists (select 1 from profiles where id = auth.uid() and role = 'admin'));

-- ============================================================
-- STEP 2: Add tenant_id to profiles
-- ============================================================
alter table profiles add column if not exists tenant_id uuid references tenants(id);

-- ============================================================
-- STEP 3: Add tenant_id to shared data tables + enable RLS
-- ============================================================

alter table calls add column if not exists tenant_id uuid references tenants(id);
alter table calls enable row level security;

alter table review_requests add column if not exists tenant_id uuid references tenants(id);
alter table review_requests enable row level security;

alter table rebook_requests add column if not exists tenant_id uuid references tenants(id);
alter table rebook_requests enable row level security;

alter table grooming_appointments add column if not exists tenant_id uuid references tenants(id);
alter table grooming_appointments enable row level security;

do $$ begin
  alter table orders add column if not exists tenant_id uuid references tenants(id);
  alter table orders enable row level security;
exception when undefined_table then null;
end $$;

-- ============================================================
-- STEP 4: Helper function
-- ============================================================
create or replace function get_tenant_id()
returns uuid
language sql
security definer
stable
as $$
  select tenant_id from profiles where id = auth.uid();
$$;

-- ============================================================
-- STEP 5: RLS policies
-- ============================================================

drop policy if exists "calls_tenant_isolation" on calls;
create policy "calls_tenant_isolation" on calls for all
  using (
    exists (select 1 from profiles where id = auth.uid() and role = 'admin')
    or tenant_id = get_tenant_id()
  );

drop policy if exists "review_requests_tenant_isolation" on review_requests;
create policy "review_requests_tenant_isolation" on review_requests for all
  using (
    exists (select 1 from profiles where id = auth.uid() and role = 'admin')
    or tenant_id = get_tenant_id()
  );

drop policy if exists "rebook_requests_tenant_isolation" on rebook_requests;
create policy "rebook_requests_tenant_isolation" on rebook_requests for all
  using (
    exists (select 1 from profiles where id = auth.uid() and role = 'admin')
    or tenant_id = get_tenant_id()
  );

drop policy if exists "allow all for authenticated" on grooming_appointments;
drop policy if exists "grooming_tenant_isolation" on grooming_appointments;
create policy "grooming_tenant_isolation" on grooming_appointments for all
  using (
    exists (select 1 from profiles where id = auth.uid() and role = 'admin')
    or tenant_id = get_tenant_id()
  );

do $$ begin
  execute $pol$
    drop policy if exists "orders_tenant_isolation" on orders;
    create policy "orders_tenant_isolation" on orders for all
      using (
        exists (select 1 from profiles where id = auth.uid() and role = 'admin')
        or tenant_id = get_tenant_id()
      );
  $pol$;
exception when undefined_table then null;
end $$;

-- ============================================================
-- STEP 6: Indexes
-- ============================================================
create index if not exists idx_tenants_phone on tenants(phone);
create index if not exists idx_profiles_tenant on profiles(tenant_id);
create index if not exists idx_calls_tenant on calls(tenant_id);
