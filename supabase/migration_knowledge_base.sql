-- Business Knowledge Base: pre-trained domain expertise for every US business type
-- Run this in Supabase SQL Editor

CREATE TABLE IF NOT EXISTS business_knowledge_base (
  id                UUID        PRIMARY KEY DEFAULT gen_random_uuid(),
  business_type     TEXT        NOT NULL UNIQUE,
  aliases           TEXT[]      NOT NULL DEFAULT '{}',
  key_services      TEXT[]      NOT NULL DEFAULT '{}',
  domain_workflow   TEXT[]      NOT NULL DEFAULT '{}',
  domain_knowledge  TEXT        NOT NULL DEFAULT '',
  caller_scenarios  TEXT[]      NOT NULL DEFAULT '{}',
  pain_points       TEXT[]      NOT NULL DEFAULT '{}',
  dashboard_config  JSONB       NOT NULL DEFAULT '{}',
  ai_prompt_context TEXT        NOT NULL DEFAULT '',
  generated_by      TEXT        NOT NULL DEFAULT 'seed',
  use_count         INT         NOT NULL DEFAULT 0,
  created_at        TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at        TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS bkb_type_idx ON business_knowledge_base (business_type);
CREATE INDEX IF NOT EXISTS bkb_aliases_idx ON business_knowledge_base USING GIN (aliases);
