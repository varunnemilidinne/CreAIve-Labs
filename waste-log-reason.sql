-- Add reason column to waste_log table
ALTER TABLE waste_log ADD COLUMN IF NOT EXISTS reason text;

-- Enable RLS on waste_log (may already be enabled)
ALTER TABLE waste_log ENABLE ROW LEVEL SECURITY;

-- Allow authenticated users to read/write their own tenant's waste entries
DROP POLICY IF EXISTS "waste_log_tenant_isolation" ON waste_log;
CREATE POLICY "waste_log_tenant_isolation" ON waste_log FOR ALL
  USING (
    EXISTS (SELECT 1 FROM profiles WHERE id = auth.uid() AND role = 'admin')
    OR tenant_id = get_tenant_id()
  );
