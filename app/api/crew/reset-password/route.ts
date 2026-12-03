import { NextRequest, NextResponse } from "next/server"
import { createClient } from "@supabase/supabase-js"

const supabaseAdmin = createClient(
  process.env.NEXT_PUBLIC_SUPABASE_URL || "https://placeholder.supabase.co",
  process.env.SUPABASE_SERVICE_ROLE_KEY || "placeholder-key",
  { auth: { autoRefreshToken: false, persistSession: false } }
)

const PRIVILEGED = new Set(["admin", "superadmin", "owner"])

async function verifyOwner(req: NextRequest) {
  const token = req.headers.get("authorization")?.replace("Bearer ", "")
  if (!token) return null
  const { data: { user } } = await supabaseAdmin.auth.getUser(token)
  if (!user) return null
  const { data: profile } = await supabaseAdmin.from("profiles").select("role, tenant_id").eq("id", user.id).single()
  return profile?.role === "landscaping" || profile?.role === "admin" ? profile : null
}

export async function POST(req: NextRequest) {
  try {
    const owner = await verifyOwner(req)
    if (!owner) return NextResponse.json({ error: "Unauthorized" }, { status: 401 })
    const { userId, password } = await req.json()
    if (!userId || !password) return NextResponse.json({ error: "userId and password required" }, { status: 400 })
    // A business owner may only reset their own crew: same business, never an admin or owner account.
    if (owner.role !== "admin") {
      const { data: target } = await supabaseAdmin.from("profiles").select("role, tenant_id").eq("id", userId).maybeSingle()
      if (!target || !owner.tenant_id || target.tenant_id !== owner.tenant_id || PRIVILEGED.has(target.role ?? "")) {
        return NextResponse.json({ error: "Not found" }, { status: 404 })
      }
    }
    if (password.length < 6) return NextResponse.json({ error: "Password must be at least 6 characters" }, { status: 400 })
    const { error } = await supabaseAdmin.auth.admin.updateUserById(userId, { password })
    if (error) return NextResponse.json({ error: error.message }, { status: 400 })
    return NextResponse.json({ success: true })
  } catch (err: any) {
    return NextResponse.json({ error: err.message }, { status: 500 })
  }
}
