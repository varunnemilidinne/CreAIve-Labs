-- Run this in Supabase SQL editor

alter table tenants
  add column if not exists stripe_customer_id      text,
  add column if not exists stripe_subscription_id  text,
  add column if not exists subscription_status     text default 'trialing',
  add column if not exists subscription_plan       text,
  add column if not exists trial_ends_at           timestamptz,
  add column if not exists onboarding_complete     boolean default false;

create index if not exists idx_tenants_stripe_customer on tenants(stripe_customer_id);
create index if not exists idx_tenants_stripe_sub     on tenants(stripe_subscription_id);
