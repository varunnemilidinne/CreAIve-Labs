-- Auto Repair AI OS Tables

CREATE TABLE IF NOT EXISTS auto_customers (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id TEXT NOT NULL,
  user_id UUID NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  name TEXT NOT NULL,
  phone TEXT NOT NULL DEFAULT '',
  email TEXT NOT NULL DEFAULT '',
  notes TEXT NOT NULL DEFAULT '',
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS auto_vehicles (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id TEXT NOT NULL,
  user_id UUID NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  customer_id UUID REFERENCES auto_customers(id) ON DELETE SET NULL,
  year INT,
  make TEXT NOT NULL DEFAULT '',
  model TEXT NOT NULL DEFAULT '',
  vin TEXT NOT NULL DEFAULT '',
  license_plate TEXT NOT NULL DEFAULT '',
  color TEXT NOT NULL DEFAULT '',
  mileage INT NOT NULL DEFAULT 0,
  notes TEXT NOT NULL DEFAULT '',
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS auto_repair_orders (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id TEXT NOT NULL,
  user_id UUID NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  vehicle_id UUID REFERENCES auto_vehicles(id) ON DELETE SET NULL,
  customer_id UUID REFERENCES auto_customers(id) ON DELETE SET NULL,
  ro_number TEXT NOT NULL DEFAULT '',
  description TEXT NOT NULL DEFAULT '',
  status TEXT NOT NULL DEFAULT 'open', -- open | in_progress | complete | invoiced
  technician TEXT NOT NULL DEFAULT '',
  labor_hours NUMERIC(6,2) NOT NULL DEFAULT 0,
  labor_rate NUMERIC(8,2) NOT NULL DEFAULT 85,
  parts_cost NUMERIC(10,2) NOT NULL DEFAULT 0,
  total NUMERIC(10,2) NOT NULL DEFAULT 0,
  promised_date DATE,
  notes TEXT NOT NULL DEFAULT '',
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS auto_invoices (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id TEXT NOT NULL,
  user_id UUID NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  repair_order_id UUID REFERENCES auto_repair_orders(id) ON DELETE SET NULL,
  customer_id UUID REFERENCES auto_customers(id) ON DELETE SET NULL,
  customer_name TEXT NOT NULL DEFAULT '',
  vehicle_info TEXT NOT NULL DEFAULT '',
  subtotal NUMERIC(10,2) NOT NULL DEFAULT 0,
  tax_rate NUMERIC(5,4) NOT NULL DEFAULT 0.0875,
  total NUMERIC(10,2) NOT NULL DEFAULT 0,
  status TEXT NOT NULL DEFAULT 'draft', -- draft | sent | paid | overdue
  due_date DATE,
  paid_at TIMESTAMPTZ,
  notes TEXT NOT NULL DEFAULT '',
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_auto_customers_user ON auto_customers(user_id);
CREATE INDEX IF NOT EXISTS idx_auto_vehicles_user ON auto_vehicles(user_id);
CREATE INDEX IF NOT EXISTS idx_auto_vehicles_customer ON auto_vehicles(customer_id);
CREATE INDEX IF NOT EXISTS idx_auto_ro_user ON auto_repair_orders(user_id);
CREATE INDEX IF NOT EXISTS idx_auto_ro_status ON auto_repair_orders(status);
CREATE INDEX IF NOT EXISTS idx_auto_invoices_user ON auto_invoices(user_id);

ALTER TABLE auto_customers ENABLE ROW LEVEL SECURITY;
ALTER TABLE auto_vehicles ENABLE ROW LEVEL SECURITY;
ALTER TABLE auto_repair_orders ENABLE ROW LEVEL SECURITY;
ALTER TABLE auto_invoices ENABLE ROW LEVEL SECURITY;

CREATE POLICY "auto_customers_owner" ON auto_customers FOR ALL USING (auth.uid() = user_id);
CREATE POLICY "auto_vehicles_owner" ON auto_vehicles FOR ALL USING (auth.uid() = user_id);
CREATE POLICY "auto_ro_owner" ON auto_repair_orders FOR ALL USING (auth.uid() = user_id);
CREATE POLICY "auto_invoices_owner" ON auto_invoices FOR ALL USING (auth.uid() = user_id);

-- Photography tables (if not already created)
CREATE TABLE IF NOT EXISTS photography_customers (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  tenant_id TEXT NOT NULL DEFAULT '',
  name TEXT NOT NULL,
  phone TEXT NOT NULL DEFAULT '',
  email TEXT NOT NULL DEFAULT '',
  type TEXT NOT NULL DEFAULT 'general', -- wedding | portrait | event | commercial | general
  notes TEXT NOT NULL DEFAULT '',
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS photography_appointments (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  customer_name TEXT NOT NULL,
  customer_id UUID REFERENCES photography_customers(id) ON DELETE SET NULL,
  service_type TEXT NOT NULL DEFAULT 'Portrait Session',
  scheduled_date DATE NOT NULL,
  scheduled_time TEXT NOT NULL DEFAULT '10:00',
  location TEXT NOT NULL DEFAULT '',
  price NUMERIC(10,2) NOT NULL DEFAULT 0,
  status TEXT NOT NULL DEFAULT 'scheduled', -- scheduled | completed | cancelled
  notes TEXT NOT NULL DEFAULT '',
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS photography_invoices (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  customer_name TEXT NOT NULL,
  invoice_number TEXT NOT NULL DEFAULT '',
  total NUMERIC(10,2) NOT NULL DEFAULT 0,
  status TEXT NOT NULL DEFAULT 'draft', -- draft | sent | paid | overdue
  due_date DATE,
  paid_at TIMESTAMPTZ,
  notes TEXT NOT NULL DEFAULT '',
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- Food truck tables
CREATE TABLE IF NOT EXISTS foodtruck_customers (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  tenant_id TEXT NOT NULL DEFAULT '',
  name TEXT NOT NULL,
  phone TEXT NOT NULL DEFAULT '',
  email TEXT NOT NULL DEFAULT '',
  company TEXT NOT NULL DEFAULT '',
  notes TEXT NOT NULL DEFAULT '',
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS foodtruck_appointments (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  customer_name TEXT NOT NULL,
  customer_id UUID REFERENCES foodtruck_customers(id) ON DELETE SET NULL,
  service_type TEXT NOT NULL DEFAULT 'Catering Event',
  location TEXT NOT NULL DEFAULT '',
  scheduled_date DATE NOT NULL,
  start_time TEXT NOT NULL DEFAULT '11:00',
  end_time TEXT NOT NULL DEFAULT '14:00',
  price NUMERIC(10,2) NOT NULL DEFAULT 0,
  expected_guests INT NOT NULL DEFAULT 0,
  status TEXT NOT NULL DEFAULT 'pending', -- pending | confirmed | completed | cancelled
  notes TEXT NOT NULL DEFAULT '',
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS foodtruck_invoices (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  customer_name TEXT NOT NULL,
  appointment_id UUID REFERENCES foodtruck_appointments(id) ON DELETE SET NULL,
  total NUMERIC(10,2) NOT NULL DEFAULT 0,
  status TEXT NOT NULL DEFAULT 'draft',
  due_date DATE,
  notes TEXT NOT NULL DEFAULT '',
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

ALTER TABLE photography_customers ENABLE ROW LEVEL SECURITY;
ALTER TABLE photography_appointments ENABLE ROW LEVEL SECURITY;
ALTER TABLE photography_invoices ENABLE ROW LEVEL SECURITY;
ALTER TABLE foodtruck_customers ENABLE ROW LEVEL SECURITY;
ALTER TABLE foodtruck_appointments ENABLE ROW LEVEL SECURITY;
ALTER TABLE foodtruck_invoices ENABLE ROW LEVEL SECURITY;

CREATE POLICY "photo_customers_owner" ON photography_customers FOR ALL USING (auth.uid() = user_id);
CREATE POLICY "photo_appts_owner" ON photography_appointments FOR ALL USING (auth.uid() = user_id);
CREATE POLICY "photo_invoices_owner" ON photography_invoices FOR ALL USING (auth.uid() = user_id);
CREATE POLICY "ft_customers_owner" ON foodtruck_customers FOR ALL USING (auth.uid() = user_id);
CREATE POLICY "ft_appts_owner" ON foodtruck_appointments FOR ALL USING (auth.uid() = user_id);
CREATE POLICY "ft_invoices_owner" ON foodtruck_invoices FOR ALL USING (auth.uid() = user_id);
