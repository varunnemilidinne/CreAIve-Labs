-- 0012 Tenant isolation in the database (second boundary behind the application).
--
-- Verified 2026-09-27 with the public key and no login: calls (82 rows), sms_conversations (64), loyalty_transactions (36),
-- orders (28), customer_profiles (13) and loyalty_cards (6) were readable by anyone. This is sql/migration_security_rls.sql
-- (written 2026-09-24, never applied) as a tracked migration, plus sms_conversations and enquiries.
--
-- After this:
--   * anonymous visitors (anon key) can read or write nothing in these tables
--   * a signed-in user reads and writes only rows of their own business (profiles.tenant_id)
--   * platform admins (profiles.role admin / superadmin / owner) see everything
--   * server routes are unaffected: they use the service-role key, which bypasses row-level security

set search_path = public, extensions;

create or replace function public.current_tenant_id()
returns uuid language sql stable security definer set search_path = public
as $$ select tenant_id from public.profiles where id = auth.uid() $$;

create or replace function public.is_platform_admin()
returns boolean language sql stable security definer set search_path = public
as $$ select exists (select 1 from public.profiles where id = auth.uid() and role in ('admin', 'superadmin', 'owner')) $$;

revoke all on function public.current_tenant_id() from public, anon;
revoke all on function public.is_platform_admin() from public, anon;
grant execute on function public.current_tenant_id() to authenticated;
grant execute on function public.is_platform_admin() to authenticated;

do $$
declare
  t text;
  p record;
begin
  foreach t in array array['calls', 'orders', 'enquiries', 'loyalty_cards', 'loyalty_transactions', 'customer_profiles'] loop
    if to_regclass('public.' || t) is null then continue; end if;
    for p in select policyname from pg_policies where schemaname = 'public' and tablename = t loop
      execute format('drop policy %I on public.%I', p.policyname, t);
    end loop;
    execute format('alter table public.%I enable row level security', t);
    execute format(
      'create policy %I on public.%I for all to authenticated
         using (tenant_id = public.current_tenant_id() or public.is_platform_admin())
         with check (tenant_id = public.current_tenant_id() or public.is_platform_admin())',
      t || '_tenant_access', t);
    execute format('revoke all on public.%I from anon', t);
  end loop;

  -- Text-message threads have no business column and are only used by server code: server-only.
  if to_regclass('public.sms_conversations') is not null then
    for p in select policyname from pg_policies where schemaname = 'public' and tablename = 'sms_conversations' loop
      execute format('drop policy %I on public.sms_conversations', p.policyname);
    end loop;
    alter table public.sms_conversations enable row level security;
    revoke all on public.sms_conversations from anon, authenticated;
  end if;
end $$;
