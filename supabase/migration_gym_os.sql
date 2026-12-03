-- Gym AI OS Tables
-- Run this in Supabase SQL Editor

-- Membership Plans
CREATE TABLE IF NOT EXISTS gym_membership_plans (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id TEXT NOT NULL,
  user_id UUID NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  name TEXT NOT NULL,
  price NUMERIC(10,2) NOT NULL DEFAULT 0,
  billing_cycle TEXT NOT NULL DEFAULT 'monthly', -- monthly | quarterly | annual | drop_in
  features TEXT[] NOT NULL DEFAULT '{}',
  active BOOLEAN NOT NULL DEFAULT true,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- Members
CREATE TABLE IF NOT EXISTS gym_members (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id TEXT NOT NULL,
  user_id UUID NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  name TEXT NOT NULL,
  phone TEXT NOT NULL DEFAULT '',
  email TEXT NOT NULL DEFAULT '',
  plan_id UUID REFERENCES gym_membership_plans(id) ON DELETE SET NULL,
  join_date DATE NOT NULL DEFAULT CURRENT_DATE,
  status TEXT NOT NULL DEFAULT 'active', -- active | inactive | trial | cancelled
  notes TEXT NOT NULL DEFAULT '',
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- Leads (Lead → Trial → Member pipeline)
CREATE TABLE IF NOT EXISTS gym_leads (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id TEXT NOT NULL,
  user_id UUID NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  name TEXT NOT NULL,
  phone TEXT NOT NULL DEFAULT '',
  email TEXT NOT NULL DEFAULT '',
  source TEXT NOT NULL DEFAULT 'walk-in', -- walk-in | referral | social | google | phone | website
  status TEXT NOT NULL DEFAULT 'new', -- new | contacted | trial | converted | lost
  notes TEXT NOT NULL DEFAULT '',
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- Classes
CREATE TABLE IF NOT EXISTS gym_classes (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id TEXT NOT NULL,
  user_id UUID NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  name TEXT NOT NULL,
  instructor TEXT NOT NULL DEFAULT '',
  day_of_week INT NOT NULL DEFAULT 1, -- 0=Sun 1=Mon ... 6=Sat
  start_time TEXT NOT NULL DEFAULT '09:00', -- HH:MM 24h
  duration_min INT NOT NULL DEFAULT 60,
  max_capacity INT NOT NULL DEFAULT 20,
  active BOOLEAN NOT NULL DEFAULT true,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- Class Bookings
CREATE TABLE IF NOT EXISTS gym_class_bookings (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id TEXT NOT NULL,
  class_id UUID NOT NULL REFERENCES gym_classes(id) ON DELETE CASCADE,
  member_id UUID NOT NULL REFERENCES gym_members(id) ON DELETE CASCADE,
  booking_date DATE NOT NULL DEFAULT CURRENT_DATE,
  status TEXT NOT NULL DEFAULT 'confirmed', -- confirmed | cancelled
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- Attendance / Check-ins
CREATE TABLE IF NOT EXISTS gym_attendance (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id TEXT NOT NULL,
  user_id UUID REFERENCES auth.users(id) ON DELETE CASCADE,
  member_id UUID NOT NULL REFERENCES gym_members(id) ON DELETE CASCADE,
  check_in_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  notes TEXT NOT NULL DEFAULT '',
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- Indexes
CREATE INDEX IF NOT EXISTS idx_gym_members_user ON gym_members(user_id);
CREATE INDEX IF NOT EXISTS idx_gym_members_tenant ON gym_members(tenant_id);
CREATE INDEX IF NOT EXISTS idx_gym_members_status ON gym_members(status);
CREATE INDEX IF NOT EXISTS idx_gym_leads_user ON gym_leads(user_id);
CREATE INDEX IF NOT EXISTS idx_gym_leads_status ON gym_leads(status);
CREATE INDEX IF NOT EXISTS idx_gym_classes_tenant ON gym_classes(tenant_id);
CREATE INDEX IF NOT EXISTS idx_gym_attendance_member ON gym_attendance(member_id);
CREATE INDEX IF NOT EXISTS idx_gym_attendance_date ON gym_attendance(check_in_at);

-- RLS
ALTER TABLE gym_membership_plans ENABLE ROW LEVEL SECURITY;
ALTER TABLE gym_members ENABLE ROW LEVEL SECURITY;
ALTER TABLE gym_leads ENABLE ROW LEVEL SECURITY;
ALTER TABLE gym_classes ENABLE ROW LEVEL SECURITY;
ALTER TABLE gym_class_bookings ENABLE ROW LEVEL SECURITY;
ALTER TABLE gym_attendance ENABLE ROW LEVEL SECURITY;

CREATE POLICY "gym_plans_owner" ON gym_membership_plans FOR ALL USING (auth.uid() = user_id);
CREATE POLICY "gym_members_owner" ON gym_members FOR ALL USING (auth.uid() = user_id);
CREATE POLICY "gym_leads_owner" ON gym_leads FOR ALL USING (auth.uid() = user_id);
CREATE POLICY "gym_classes_owner" ON gym_classes FOR ALL USING (auth.uid() = user_id);
CREATE POLICY "gym_bookings_owner" ON gym_class_bookings FOR ALL USING (
  EXISTS (SELECT 1 FROM gym_classes gc WHERE gc.id = class_id AND gc.user_id = auth.uid())
);
CREATE POLICY "gym_attendance_owner" ON gym_attendance FOR ALL USING (
  auth.uid() = user_id OR
  EXISTS (SELECT 1 FROM gym_members gm WHERE gm.id = member_id AND gm.user_id = auth.uid())
);
