-- Landscaping Feature Tables: Invoices, Chem Log, Equipment
-- Run this in Supabase SQL Editor

-- Landscaping Invoices (with Stripe payment links)
CREATE TABLE IF NOT EXISTS landscaping_invoices (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  tenant_id TEXT,
  job_id UUID,
  client_name TEXT NOT NULL,
  client_email TEXT,
  client_phone TEXT,
  address TEXT,
  line_items JSONB NOT NULL DEFAULT '[]',
  subtotal NUMERIC(10,2) NOT NULL DEFAULT 0,
  tax_rate NUMERIC(5,2) NOT NULL DEFAULT 0,
  total NUMERIC(10,2) NOT NULL DEFAULT 0,
  status TEXT NOT NULL DEFAULT 'draft', -- draft | sent | paid | overdue
  stripe_payment_link TEXT,
  stripe_session_id TEXT,
  paid_at TIMESTAMPTZ,
  due_date DATE,
  notes TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_landscaping_invoices_user ON landscaping_invoices(user_id);
CREATE INDEX IF NOT EXISTS idx_landscaping_invoices_status ON landscaping_invoices(status);
CREATE INDEX IF NOT EXISTS idx_landscaping_invoices_tenant ON landscaping_invoices(tenant_id);

ALTER TABLE landscaping_invoices ENABLE ROW LEVEL SECURITY;
CREATE POLICY "landscaping_invoices_owner" ON landscaping_invoices FOR ALL USING (auth.uid() = user_id);

-- Chemical / Fertilization Application Log (state compliance)
CREATE TABLE IF NOT EXISTS landscaping_chem_log (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id TEXT NOT NULL,
  user_id UUID REFERENCES auth.users(id) ON DELETE CASCADE,
  job_id UUID,
  property_address TEXT,
  date DATE NOT NULL DEFAULT CURRENT_DATE,
  applicator_name TEXT,
  product_name TEXT NOT NULL,
  epa_reg_number TEXT,
  application_rate TEXT,
  area_sqft NUMERIC(10,2),
  notes TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_landscaping_chem_log_tenant ON landscaping_chem_log(tenant_id);
CREATE INDEX IF NOT EXISTS idx_landscaping_chem_log_date ON landscaping_chem_log(date);

ALTER TABLE landscaping_chem_log ENABLE ROW LEVEL SECURITY;
CREATE POLICY "landscaping_chem_log_owner" ON landscaping_chem_log FOR ALL USING (auth.uid() = user_id);

-- Equipment Registry
CREATE TABLE IF NOT EXISTS landscaping_equipment (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id TEXT NOT NULL,
  name TEXT NOT NULL,
  type TEXT,
  serial_number TEXT,
  purchase_date DATE,
  last_service_date DATE,
  next_service_date DATE,
  notes TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_landscaping_equipment_tenant ON landscaping_equipment(tenant_id);
CREATE INDEX IF NOT EXISTS idx_landscaping_equipment_service ON landscaping_equipment(next_service_date);

ALTER TABLE landscaping_equipment ENABLE ROW LEVEL SECURITY;
CREATE POLICY "landscaping_equipment_owner" ON landscaping_equipment FOR ALL USING (
  EXISTS (
    SELECT 1 FROM profiles p
    WHERE p.tenant_id = landscaping_equipment.tenant_id
    AND p.id = auth.uid()
  )
);

-- Equipment Maintenance Log
CREATE TABLE IF NOT EXISTS landscaping_equipment_log (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  equipment_id UUID NOT NULL REFERENCES landscaping_equipment(id) ON DELETE CASCADE,
  tenant_id TEXT NOT NULL,
  date DATE NOT NULL DEFAULT CURRENT_DATE,
  service_type TEXT NOT NULL, -- Oil Change | Blade Sharpening | Air Filter | Full Service | Repair | Other
  description TEXT,
  cost NUMERIC(8,2),
  performed_by TEXT,
  notes TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_landscaping_equip_log_equip ON landscaping_equipment_log(equipment_id);
CREATE INDEX IF NOT EXISTS idx_landscaping_equip_log_tenant ON landscaping_equipment_log(tenant_id);

ALTER TABLE landscaping_equipment_log ENABLE ROW LEVEL SECURITY;
CREATE POLICY "landscaping_equip_log_owner" ON landscaping_equipment_log FOR ALL USING (
  EXISTS (
    SELECT 1 FROM profiles p
    WHERE p.tenant_id = landscaping_equipment_log.tenant_id
    AND p.id = auth.uid()
  )
);
