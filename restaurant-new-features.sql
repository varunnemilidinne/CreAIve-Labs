-- Suppliers table
CREATE TABLE IF NOT EXISTS suppliers (
  id uuid DEFAULT gen_random_uuid() PRIMARY KEY,
  tenant_id uuid REFERENCES tenants(id),
  name text NOT NULL,
  phone text,
  email text,
  category text,
  notes text,
  created_at timestamptz DEFAULT now()
);

ALTER TABLE suppliers ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "suppliers_tenant_isolation" ON suppliers;
CREATE POLICY "suppliers_tenant_isolation" ON suppliers FOR ALL
  USING (
    EXISTS (SELECT 1 FROM profiles WHERE id = auth.uid() AND role = 'admin')
    OR tenant_id = get_tenant_id()
  );

-- Inventory table
CREATE TABLE IF NOT EXISTS inventory (
  id uuid DEFAULT gen_random_uuid() PRIMARY KEY,
  tenant_id uuid REFERENCES tenants(id),
  item_name text NOT NULL,
  category text,
  current_stock numeric DEFAULT 0,
  unit text DEFAULT 'units',
  reorder_threshold numeric DEFAULT 5,
  cost_per_unit numeric,
  supplier_id uuid,
  created_at timestamptz DEFAULT now(),
  updated_at timestamptz DEFAULT now()
);

ALTER TABLE inventory ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "inventory_tenant_isolation" ON inventory;
CREATE POLICY "inventory_tenant_isolation" ON inventory FOR ALL
  USING (
    EXISTS (SELECT 1 FROM profiles WHERE id = auth.uid() AND role = 'admin')
    OR tenant_id = get_tenant_id()
  );
