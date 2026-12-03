-- Add meta token expiry tracking to tenants table
-- Run in Supabase SQL Editor

ALTER TABLE tenants ADD COLUMN IF NOT EXISTS meta_token_expires_at TIMESTAMPTZ;
