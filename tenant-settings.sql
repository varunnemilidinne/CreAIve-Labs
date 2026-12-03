-- Run this in Supabase SQL Editor

create table if not exists tenant_settings (
  id                      uuid primary key default gen_random_uuid(),
  tenant_id               uuid not null unique references tenants(id) on delete cascade,

  -- Social Media
  instagram_access_token  text,
  instagram_user_id       text,
  facebook_access_token   text,
  facebook_page_id        text,
  tiktok_access_token     text,

  -- AI Phone (Retell)
  retell_api_key          text,
  retell_agent_id         text,

  -- Google Business
  google_profile_id       text,
  google_oauth_token      text,
  google_review_link      text,

  -- SMS / Twilio
  twilio_account_sid      text,
  twilio_auth_token       text,
  twilio_phone            text,

  -- Feature flags
  feature_ai_calls        boolean not null default false,
  feature_sms             boolean not null default false,
  feature_social          boolean not null default false,
  feature_reviews         boolean not null default false,
  feature_rebook          boolean not null default false,
  feature_brain           boolean not null default false,

  created_at              timestamptz not null default now(),
  updated_at              timestamptz not null default now()
);

-- Only service role (server-side) can access tenant_settings — no client access
alter table tenant_settings enable row level security;

create policy "Service role only" on tenant_settings
  using (false)
  with check (false);
