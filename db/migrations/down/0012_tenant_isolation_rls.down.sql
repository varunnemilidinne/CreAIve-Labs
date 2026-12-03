-- Emergency rollback only: removes the tenant policies (re-opens the tables to signed-in users of any business).
do $$
declare t text;
begin
  foreach t in array array['calls', 'orders', 'enquiries', 'loyalty_cards', 'loyalty_transactions', 'customer_profiles'] loop
    if to_regclass('public.' || t) is null then continue; end if;
    execute format('drop policy if exists %I on public.%I', t || '_tenant_access', t);
    execute format('create policy %I on public.%I for all to authenticated using (true) with check (true)', t || '_open', t);
  end loop;
end $$;
