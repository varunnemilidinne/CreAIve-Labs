-- 0010 Notification pipeline: every person an audience resolves to gets a delivery row (sent or suppressed and why),
-- every provider call is an event with its HTTP status and reason, failures carry a retry/remove/suppress decision,
-- campaigns go draft -> test -> approval -> send, and outcomes (delivered, opened, clicked, destination, converted,
-- unsubscribed, complaint) are recorded per delivery. Server-only tables (RLS on, no policies).

set search_path = public, extensions;

alter table public.push_subscriptions add column if not exists platform text;       -- ios | web
alter table public.push_subscriptions add column if not exists device_label text;   -- "iPhone", "Chrome on macOS"
alter table public.push_subscriptions add column if not exists user_agent text;
alter table public.push_subscriptions add column if not exists created_at timestamptz default now();

alter table public.notification_campaigns drop constraint if exists notification_campaigns_status_check;
alter table public.notification_campaigns add constraint notification_campaigns_status_check
  check (status in ('draft', 'scheduled', 'sending', 'sent', 'cancelled', 'failed'));
alter table public.notification_campaigns add column if not exists test_sent_at timestamptz;
alter table public.notification_campaigns add column if not exists test_result jsonb;
alter table public.notification_campaigns add column if not exists approved_at timestamptz;
alter table public.notification_campaigns add column if not exists approved_by uuid;
alter table public.notification_campaigns add column if not exists approved_by_email text;
alter table public.notification_campaigns add column if not exists goal jsonb not null default '{"type":"destination","window_hours":72}'::jsonb;
alter table public.notification_campaigns add column if not exists cost_per_send_usd numeric not null default 0;   -- APNs and web push cost nothing per message
alter table public.notification_campaigns add column if not exists offer_cost_usd numeric not null default 0;     -- incentive cost per conversion, if any
alter table public.notification_campaigns add column if not exists stage_counts jsonb not null default '{}'::jsonb;

alter table public.notification_deliveries alter column endpoint drop not null;
alter table public.notification_deliveries alter column channel drop not null;
alter table public.notification_deliveries drop constraint if exists notification_deliveries_channel_check;
alter table public.notification_deliveries add constraint notification_deliveries_channel_check check (channel is null or channel in ('ios', 'web'));
alter table public.notification_deliveries drop constraint if exists notification_deliveries_status_check;
alter table public.notification_deliveries add constraint notification_deliveries_status_check
  check (status in ('pending', 'sent', 'failed', 'dead', 'cancelled', 'suppressed'));
alter table public.notification_deliveries add column if not exists stage text;             -- where a suppressed row stopped: opt_in | no_device | manual
alter table public.notification_deliveries add column if not exists tenant_id uuid;
alter table public.notification_deliveries add column if not exists trade text;
alter table public.notification_deliveries add column if not exists geo text;               -- "Austin, TX"
alter table public.notification_deliveries add column if not exists role text;              -- owner | staff | admin
alter table public.notification_deliveries add column if not exists platform text;
alter table public.notification_deliveries add column if not exists device_label text;
alter table public.notification_deliveries add column if not exists held_quiet boolean not null default false;
alter table public.notification_deliveries add column if not exists provider text;          -- apns | webpush
alter table public.notification_deliveries add column if not exists provider_status int;
alter table public.notification_deliveries add column if not exists provider_reason text;
alter table public.notification_deliveries add column if not exists provider_ref text;      -- apns-id
alter table public.notification_deliveries add column if not exists attempts int not null default 0;
alter table public.notification_deliveries add column if not exists decision text;          -- retry | remove_device | give_up | suppress | none
alter table public.notification_deliveries add column if not exists delivered_at timestamptz;
alter table public.notification_deliveries add column if not exists clicked_at timestamptz;
alter table public.notification_deliveries add column if not exists destination_at timestamptz;
alter table public.notification_deliveries add column if not exists converted_at timestamptz;
alter table public.notification_deliveries add column if not exists conversion_ref text;
alter table public.notification_deliveries add column if not exists unsubscribed_at timestamptz;
alter table public.notification_deliveries add column if not exists complained_at timestamptz;
create index if not exists notification_deliveries_user on public.notification_deliveries (user_id, sent_at desc);

create table if not exists public.notification_events (
  id          bigserial primary key,
  at          timestamptz not null default now(),
  campaign_id uuid not null references public.notification_campaigns(id) on delete cascade,
  delivery_id uuid references public.notification_deliveries(id) on delete cascade,
  user_id     uuid,
  type        text not null,     -- created | audience_resolved | test_sent | approved | scheduled | send_attempt | provider_accepted |
                                 -- provider_rejected | retry_scheduled | device_removed | suppressed | delivered | opened | clicked |
                                 -- destination_reached | converted | unsubscribed | complaint | retried_manually
  provider    text,
  http_status int,
  reason      text,
  provider_ref text,
  latency_ms  int,
  decision    text,
  actor       text,              -- system | admin email
  detail      jsonb not null default '{}'::jsonb
);
create index if not exists notification_events_campaign on public.notification_events (campaign_id, at);
create index if not exists notification_events_delivery on public.notification_events (delivery_id, at);

alter table public.notification_prefs add column if not exists promotions_updated_at timestamptz;

alter table public.notification_events enable row level security;
revoke all on public.notification_events from anon, authenticated;
notify pgrst, 'reload schema';
