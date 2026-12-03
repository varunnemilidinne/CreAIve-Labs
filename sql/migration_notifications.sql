-- Admin notifications (/dashboard/notifications).
-- New tables only; no business table is altered. Safe to re-run.
-- Applied automatically by the "Notifications dispatch" workflow.

-- One row per message an admin sends or schedules.
create table if not exists public.notification_campaigns (
  id uuid primary key default gen_random_uuid(),
  created_at timestamptz not null default now(),
  created_by uuid,
  created_by_email text,
  kind text not null check (kind in ('service', 'promotion')),
  audience jsonb not null,            -- {"type":"everyone|owners|staff|trade|business","trade"?,"tenant_id"?,"label"}
  channels text[] not null,           -- {'ios','web'}
  title text not null,
  body text not null,
  url text,
  send_at timestamptz not null default now(),
  status text not null default 'scheduled' check (status in ('scheduled', 'sending', 'sent', 'cancelled', 'failed')),
  expanded_at timestamptz,
  finished_at timestamptz,
  audience_users int not null default 0,  -- people matched by the audience
  reached int not null default 0,         -- people with at least one device on a chosen channel
  devices int not null default 0,
  sent_count int not null default 0,
  failed_count int not null default 0,
  opened_count int not null default 0
);
alter table public.notification_campaigns add column if not exists sent_count int not null default 0;
alter table public.notification_campaigns add column if not exists failed_count int not null default 0;
alter table public.notification_campaigns add column if not exists opened_count int not null default 0;
create index if not exists notification_campaigns_due on public.notification_campaigns (status, send_at);

-- One row per device per campaign. The id travels in the notification so a
-- tap can be counted without a login.
create table if not exists public.notification_deliveries (
  id uuid primary key default gen_random_uuid(),
  campaign_id uuid not null references public.notification_campaigns(id) on delete cascade,
  user_id uuid not null,
  endpoint text not null,
  channel text not null check (channel in ('ios', 'web')),
  due_at timestamptz not null,           -- held to 8 AM local during quiet hours
  status text not null default 'pending' check (status in ('pending', 'sent', 'failed', 'dead', 'cancelled')),
  sent_at timestamptz,
  opened_at timestamptz,
  error text
);
create index if not exists notification_deliveries_due on public.notification_deliveries (status, due_at);
create index if not exists notification_deliveries_campaign on public.notification_deliveries (campaign_id);

-- Per-user preferences: promotion opt-in (Apple guideline 4.5.4) and time
-- zone for quiet hours (reported by the user's device).
create table if not exists public.notification_prefs (
  user_id uuid primary key,
  promotions boolean not null default false,
  tz text,
  updated_at timestamptz not null default now()
);

-- Server-only: every read and write goes through API routes with the
-- service key. The public anon key gets nothing.
alter table public.notification_campaigns enable row level security;
alter table public.notification_deliveries enable row level security;
alter table public.notification_prefs enable row level security;
revoke all on public.notification_campaigns from anon, authenticated;
revoke all on public.notification_deliveries from anon, authenticated;
revoke all on public.notification_prefs from anon, authenticated;

notify pgrst, 'reload schema';
