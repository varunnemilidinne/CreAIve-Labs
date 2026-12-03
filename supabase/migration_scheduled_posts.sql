-- Scheduled social media posts table
-- Run in Supabase SQL Editor

CREATE TABLE IF NOT EXISTS scheduled_posts (
  id               UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id        UUID NOT NULL,
  photo_urls       TEXT[] NOT NULL DEFAULT '{}',
  caption          TEXT,
  platforms        TEXT[] NOT NULL DEFAULT '{instagram,facebook}',
  scheduled_at     TIMESTAMPTZ NOT NULL DEFAULT now(),
  status           TEXT NOT NULL DEFAULT 'pending',
  posted_at        TIMESTAMPTZ,
  posted_platforms TEXT[],
  created_at       TIMESTAMPTZ DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_scheduled_posts_tenant   ON scheduled_posts(tenant_id);
CREATE INDEX IF NOT EXISTS idx_scheduled_posts_pending  ON scheduled_posts(status, scheduled_at) WHERE status = 'pending';

ALTER TABLE scheduled_posts ENABLE ROW LEVEL SECURITY;

DO $$ BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_policies WHERE policyname = 'scheduled_posts_tenant') THEN
    CREATE POLICY "scheduled_posts_tenant" ON scheduled_posts FOR ALL USING (
      tenant_id IN (SELECT tenant_id FROM profiles WHERE id = auth.uid())
    );
  END IF;
END $$;
