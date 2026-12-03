-- ============================================================
-- SPA & CLINIC TABLES SETUP
-- Run this in Supabase SQL Editor
-- ============================================================

-- ── ROLES ────────────────────────────────────────────────────
-- Drop and recreate the role check constraint to include spa/clinic
ALTER TABLE profiles DROP CONSTRAINT IF EXISTS profiles_role_check;
ALTER TABLE profiles ADD CONSTRAINT profiles_role_check CHECK (
  role IN (
    'admin',
    'restaurant', 'restaurant_staff',
    'grooming', 'grooming_staff',
    'landscaping', 'landscaping_staff',
    'contractor', 'contractor_staff',
    'spa', 'spa_staff',
    'clinic', 'clinic_staff'
  )
);

-- ── SPA APPOINTMENTS ─────────────────────────────────────────
CREATE TABLE IF NOT EXISTS spa_appointments (
  id             uuid DEFAULT gen_random_uuid() PRIMARY KEY,
  tenant_id      uuid REFERENCES tenants(id) ON DELETE CASCADE,
  call_id        text,
  customer_phone text,
  customer_name  text,
  service_type   text,
  requested_date text,
  requested_time text,
  notes          text,
  status         text DEFAULT 'new',
  created_at     timestamptz DEFAULT now()
);

ALTER TABLE spa_appointments ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "spa_tenant_isolation" ON spa_appointments;
CREATE POLICY "spa_tenant_isolation" ON spa_appointments FOR ALL
  USING (
    EXISTS (SELECT 1 FROM profiles WHERE id = auth.uid() AND role = 'admin')
    OR tenant_id = get_tenant_id()
  );

CREATE INDEX IF NOT EXISTS idx_spa_appts_tenant ON spa_appointments(tenant_id);
CREATE INDEX IF NOT EXISTS idx_spa_appts_status ON spa_appointments(tenant_id, status);

-- ── SPA INVENTORY ─────────────────────────────────────────────
CREATE TABLE IF NOT EXISTS spa_inventory (
  id           uuid DEFAULT gen_random_uuid() PRIMARY KEY,
  tenant_id    uuid REFERENCES tenants(id) ON DELETE CASCADE,
  name         text NOT NULL,
  category     text,
  quantity     numeric DEFAULT 0,
  min_quantity numeric DEFAULT 0,
  unit         text DEFAULT 'unit',
  created_at   timestamptz DEFAULT now(),
  updated_at   timestamptz DEFAULT now()
);

ALTER TABLE spa_inventory ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "spa_inventory_tenant_isolation" ON spa_inventory;
CREATE POLICY "spa_inventory_tenant_isolation" ON spa_inventory FOR ALL
  USING (
    EXISTS (SELECT 1 FROM profiles WHERE id = auth.uid() AND role = 'admin')
    OR tenant_id = get_tenant_id()
  );

CREATE INDEX IF NOT EXISTS idx_spa_inv_tenant ON spa_inventory(tenant_id);

-- ── CLINIC APPOINTMENTS ───────────────────────────────────────
CREATE TABLE IF NOT EXISTS clinic_appointments (
  id            uuid DEFAULT gen_random_uuid() PRIMARY KEY,
  tenant_id     uuid REFERENCES tenants(id) ON DELETE CASCADE,
  call_id       text,
  patient_phone text,
  patient_name  text,
  service_type  text,
  requested_date text,
  requested_time text,
  notes         text,
  status        text DEFAULT 'new',
  created_at    timestamptz DEFAULT now()
);

ALTER TABLE clinic_appointments ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "clinic_appts_tenant_isolation" ON clinic_appointments;
CREATE POLICY "clinic_appts_tenant_isolation" ON clinic_appointments FOR ALL
  USING (
    EXISTS (SELECT 1 FROM profiles WHERE id = auth.uid() AND role = 'admin')
    OR tenant_id = get_tenant_id()
  );

CREATE INDEX IF NOT EXISTS idx_clinic_appts_tenant ON clinic_appointments(tenant_id);
CREATE INDEX IF NOT EXISTS idx_clinic_appts_status ON clinic_appointments(tenant_id, status);

-- ── VACCINATION RECORDS ───────────────────────────────────────
CREATE TABLE IF NOT EXISTS vaccination_records (
  id                uuid DEFAULT gen_random_uuid() PRIMARY KEY,
  tenant_id         uuid REFERENCES tenants(id) ON DELETE CASCADE,
  patient_name      text NOT NULL,
  patient_phone     text,
  vaccine_name      text NOT NULL,
  dose_number       int DEFAULT 1,
  administered_date text,
  next_due_date     text,
  batch_number      text,
  administered_by   text,
  status            text DEFAULT 'completed',
  notes             text,
  created_at        timestamptz DEFAULT now()
);

ALTER TABLE vaccination_records ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "vaccinations_tenant_isolation" ON vaccination_records;
CREATE POLICY "vaccinations_tenant_isolation" ON vaccination_records FOR ALL
  USING (
    EXISTS (SELECT 1 FROM profiles WHERE id = auth.uid() AND role = 'admin')
    OR tenant_id = get_tenant_id()
  );

CREATE INDEX IF NOT EXISTS idx_vacc_tenant ON vaccination_records(tenant_id);

-- ── PRESCRIPTIONS ─────────────────────────────────────────────
CREATE TABLE IF NOT EXISTS prescriptions (
  id               uuid DEFAULT gen_random_uuid() PRIMARY KEY,
  tenant_id        uuid REFERENCES tenants(id) ON DELETE CASCADE,
  patient_name     text NOT NULL,
  patient_phone    text,
  medication_name  text NOT NULL,
  dosage           text,
  frequency        text,
  start_date       text,
  end_date         text,
  refills_remaining int DEFAULT 0,
  status           text DEFAULT 'active',
  notes            text,
  prescribed_by    text,
  created_at       timestamptz DEFAULT now()
);

ALTER TABLE prescriptions ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "prescriptions_tenant_isolation" ON prescriptions;
CREATE POLICY "prescriptions_tenant_isolation" ON prescriptions FOR ALL
  USING (
    EXISTS (SELECT 1 FROM profiles WHERE id = auth.uid() AND role = 'admin')
    OR tenant_id = get_tenant_id()
  );

CREATE INDEX IF NOT EXISTS idx_rx_tenant ON prescriptions(tenant_id);

-- ── PATIENT PROFILES ──────────────────────────────────────────
CREATE TABLE IF NOT EXISTS patient_profiles (
  id                 uuid DEFAULT gen_random_uuid() PRIMARY KEY,
  tenant_id          uuid REFERENCES tenants(id) ON DELETE CASCADE,
  phone              text NOT NULL,
  name               text,
  date_of_birth      text,
  blood_type         text,
  allergies          text,
  insurance_provider text,
  insurance_id       text,
  emergency_contact  text,
  medical_conditions text,
  notes              text,
  created_at         timestamptz DEFAULT now(),
  updated_at         timestamptz DEFAULT now(),
  UNIQUE(tenant_id, phone)
);

ALTER TABLE patient_profiles ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "patient_profiles_tenant_isolation" ON patient_profiles;
CREATE POLICY "patient_profiles_tenant_isolation" ON patient_profiles FOR ALL
  USING (
    EXISTS (SELECT 1 FROM profiles WHERE id = auth.uid() AND role = 'admin')
    OR tenant_id = get_tenant_id()
  );

CREATE INDEX IF NOT EXISTS idx_patients_tenant ON patient_profiles(tenant_id);

-- ── CLINIC BILLING ────────────────────────────────────────────
CREATE TABLE IF NOT EXISTS clinic_billing (
  id               uuid DEFAULT gen_random_uuid() PRIMARY KEY,
  tenant_id        uuid REFERENCES tenants(id) ON DELETE CASCADE,
  patient_name     text,
  patient_phone    text,
  service_type     text,
  amount           numeric DEFAULT 0,
  insurance_covered numeric DEFAULT 0,
  patient_owes     numeric DEFAULT 0,
  status           text DEFAULT 'pending',
  appointment_id   uuid REFERENCES clinic_appointments(id) ON DELETE SET NULL,
  notes            text,
  created_at       timestamptz DEFAULT now()
);

ALTER TABLE clinic_billing ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "clinic_billing_tenant_isolation" ON clinic_billing;
CREATE POLICY "clinic_billing_tenant_isolation" ON clinic_billing FOR ALL
  USING (
    EXISTS (SELECT 1 FROM profiles WHERE id = auth.uid() AND role = 'admin')
    OR tenant_id = get_tenant_id()
  );

CREATE INDEX IF NOT EXISTS idx_billing_tenant ON clinic_billing(tenant_id);

-- ── CLINIC INVENTORY ──────────────────────────────────────────
CREATE TABLE IF NOT EXISTS clinic_inventory (
  id           uuid DEFAULT gen_random_uuid() PRIMARY KEY,
  tenant_id    uuid REFERENCES tenants(id) ON DELETE CASCADE,
  name         text NOT NULL,
  category     text,
  quantity     numeric DEFAULT 0,
  min_quantity numeric DEFAULT 0,
  unit         text DEFAULT 'unit',
  created_at   timestamptz DEFAULT now(),
  updated_at   timestamptz DEFAULT now()
);

ALTER TABLE clinic_inventory ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "clinic_inv_tenant_isolation" ON clinic_inventory;
CREATE POLICY "clinic_inv_tenant_isolation" ON clinic_inventory FOR ALL
  USING (
    EXISTS (SELECT 1 FROM profiles WHERE id = auth.uid() AND role = 'admin')
    OR tenant_id = get_tenant_id()
  );

CREATE INDEX IF NOT EXISTS idx_clinic_inv_tenant ON clinic_inventory(tenant_id);
