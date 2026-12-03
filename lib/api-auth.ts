import { createClient } from "@supabase/supabase-js"
import { NextRequest } from "next/server"

const admin = createClient(
  process.env.NEXT_PUBLIC_SUPABASE_URL || "https://placeholder.supabase.co",
  process.env.SUPABASE_SERVICE_ROLE_KEY || "placeholder-key",
  { auth: { autoRefreshToken: false, persistSession: false } }
)

export async function requireAuth(req: NextRequest): Promise<{ userId: string; tenantId: string | null } | null> {
  const token = req.headers.get("authorization")?.replace("Bearer ", "")
  if (!token) return null
  const { data: { user } } = await admin.auth.getUser(token)
  if (!user) return null
  const { data: profile } = await admin.from("profiles").select("tenant_id").eq("id", user.id).maybeSingle()
  return { userId: user.id, tenantId: profile?.tenant_id ?? null }
}
