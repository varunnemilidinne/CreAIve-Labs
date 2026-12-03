-- Gym dashboard tables
-- Run in Supabase SQL editor

CREATE TABLE IF NOT EXISTS gym_appointments (
  id              UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id         UUID NOT NULL,
  tenant_id       UUID,
  customer_name   TEXT NOT NULL,
  customer_phone  TEXT,
  customer_email  TEXT,
  service_type    TEXT,
  status          TEXT DEFAULT 'scheduled',
  scheduled_date  DATE,
  scheduled_time  TIME,
  duration_minutes INT,
  price           NUMERIC(10,2),
  notes           TEXT,
  created_at      TIMESTAMPTZ DEFAULT now()
);

CREATE TABLE IF NOT EXISTS gym_customers (
  id           UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id    UUID NOT NULL,
  name         TEXT NOT NULL,
  phone        TEXT,
  email        TEXT,
  membership   TEXT,
  notes        TEXT,
  tags         TEXT[],
  total_spent  NUMERIC(10,2) DEFAULT 0,
  visit_count  INT DEFAULT 0,
  last_visit   DATE,
  created_at   TIMESTAMPTZ DEFAULT now()
);

CREATE TABLE IF NOT EXISTS gym_invoices (
  id                  UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id             UUID NOT NULL,
  tenant_id           UUID,
  customer_name       TEXT,
  customer_phone      TEXT,
  customer_email      TEXT,
  line_items          JSONB DEFAULT '[]'::jsonb,
  subtotal            NUMERIC(10,2) DEFAULT 0,
  tax_rate            NUMERIC(5,2) DEFAULT 0,
  total               NUMERIC(10,2) DEFAULT 0,
  status              TEXT DEFAULT 'draft',
  stripe_payment_link TEXT,
  due_date            DATE,
  notes               TEXT,
  paid_at             TIMESTAMPTZ,
  created_at          TIMESTAMPTZ DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_gym_appt_user     ON gym_appointments(user_id);
CREATE INDEX IF NOT EXISTS idx_gym_appt_date     ON gym_appointments(scheduled_date);
CREATE INDEX IF NOT EXISTS idx_gym_cust_tenant   ON gym_customers(tenant_id);
CREATE INDEX IF NOT EXISTS idx_gym_invoice_user  ON gym_invoices(user_id);

ALTER TABLE gym_appointments ENABLE ROW LEVEL SECURITY;
ALTER TABLE gym_customers    ENABLE ROW LEVEL SECURITY;
ALTER TABLE gym_invoices     ENABLE ROW LEVEL SECURITY;

DO $$ BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_policies WHERE policyname = 'gym_appt_owner') THEN
    CREATE POLICY "gym_appt_owner" ON gym_appointments FOR ALL USING (auth.uid() = user_id);
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_policies WHERE policyname = 'gym_cust_tenant') THEN
    CREATE POLICY "gym_cust_tenant" ON gym_customers FOR ALL USING (
      tenant_id IN (SELECT tenant_id FROM profiles WHERE id = auth.uid())
    );
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_policies WHERE policyname = 'gym_invoice_owner') THEN
    CREATE POLICY "gym_invoice_owner" ON gym_invoices FOR ALL USING (auth.uid() = user_id);
  END IF;
END $$;
