-- 0013 Payment webhooks are processed once: every verified Stripe event id is recorded before it is handled,
-- so Stripe's retries cannot double-apply a payment, refund or subscription change. Server-only (RLS on, no policies).
set search_path = public, extensions;

create table if not exists public.stripe_events (
  id text primary key,                       -- Stripe event id (evt_...)
  type text not null,
  received_at timestamptz not null default now()
);
alter table public.stripe_events enable row level security;
revoke all on public.stripe_events from anon, authenticated;
