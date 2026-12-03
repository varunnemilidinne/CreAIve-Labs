-- Services & Pricing table for universal dashboard
-- Run in Supabase SQL Editor

CREATE TABLE IF NOT EXISTS services (
  id              UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id       UUID NOT NULL,
  name            TEXT NOT NULL,
  description     TEXT,
  category        TEXT,
  price           NUMERIC(10,2),
  duration_minutes INT,
  is_active       BOOLEAN DEFAULT true,
  created_at      TIMESTAMPTZ DEFAULT now(),
  updated_at      TIMESTAMPTZ DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_services_tenant ON services(tenant_id);
CREATE INDEX IF NOT EXISTS idx_services_active ON services(tenant_id, is_active);

ALTER TABLE services ENABLE ROW LEVEL SECURITY;

DO $$ BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_policies WHERE policyname = 'services_tenant_access') THEN
    CREATE POLICY "services_tenant_access" ON services FOR ALL USING (
      tenant_id IN (SELECT tenant_id FROM profiles WHERE id = auth.uid())
    );
  END IF;
END $$;
