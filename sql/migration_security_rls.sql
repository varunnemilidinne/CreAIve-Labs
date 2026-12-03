-- Tenant isolation for customer data.
--
-- Found by /dashboard/ops:
--   * calls and orders were readable with the public anon key (no login),
--     exposing call transcripts, customer names, phone numbers, addresses
--   * the daily tenant test (Ops tests workflow) could read 800 rows of OTHER
--     businesses from calls, orders, enquiries, loyalty_cards,
--     loyalty_transactions and customer_profiles while signed in as a business
--
-- After this runs:
--   * anonymous visitors (anon key) can read or write nothing in these tables
--   * a signed-in user can read/write only rows of their own business
--     (profiles.tenant_id), which is what every dashboard already filters on
--   * platform admins (profiles.role admin / superadmin / owner) see everything
--   * server routes are unaffected: they use the service role key, which
--     bypasses row-level security (order submit, Retell webhooks, crons)
--
-- Run once in the Supabase SQL editor. Safe to re-run.

-- 1. Helpers, resolved from the signed-in user's profile.
create or replace function public.current_tenant_id()
returns uuid
language sql stable security definer
set search_path = public
as $$
  select tenant_id from public.profiles where id = auth.uid()
$$;

create or replace function public.is_platform_admin()
returns boolean
language sql stable security definer
set search_path = public
as $$
  select exists (
    select 1 from public.profiles
    where id = auth.uid() and role in ('admin', 'superadmin', 'owner')
  )
$$;

revoke all on function public.current_tenant_id() from public, anon;
revoke all on function public.is_platform_admin() from public, anon;
grant execute on function public.current_tenant_id() to authenticated;
grant execute on function public.is_platform_admin() to authenticated;

-- 2. Show the policies that exist today on these tables.
select schemaname, tablename, policyname, roles, cmd, qual
from pg_policies
where schemaname = 'public'
  and tablename in ('calls', 'orders', 'enquiries', 'loyalty_cards', 'loyalty_transactions', 'customer_profiles');

-- 3. Replace them with one rule per table: your business, or platform admin.
do $$
declare
  t text;
  p record;
begin
  foreach t in array array['calls', 'orders', 'enquiries', 'loyalty_cards', 'loyalty_transactions', 'customer_profiles'] loop
    for p in select policyname from pg_policies where schemaname = 'public' and tablename = t loop
      execute format('drop policy %I on public.%I', p.policyname, t);
    end loop;
    execute format('alter table public.%I enable row level security', t);
    execute format(
      'create policy %I on public.%I for all to authenticated
         using (tenant_id = public.current_tenant_id() or public.is_platform_admin())
         with check (tenant_id = public.current_tenant_id() or public.is_platform_admin())',
      t || '_tenant_access', t);
    -- The public (anon) key gets nothing: server routes use the service key.
    execute format('revoke all on public.%I from anon', t);
  end loop;
end $$;

-- Verify on /dashboard/ops: "Tables readable without login" 0 of 7 now, and
-- "Cross-tenant violations" 0 after the next Ops tests run.

-- Rollback for one table (only if something breaks), e.g. calls:
--   drop policy calls_tenant_access on public.calls;
--   alter table public.calls disable row level security;
