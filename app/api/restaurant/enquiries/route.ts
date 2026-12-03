import { NextRequest, NextResponse } from "next/server"
import { createClient } from "@supabase/supabase-js"

const supabaseAdmin = createClient(
  process.env.NEXT_PUBLIC_SUPABASE_URL || "https://placeholder.supabase.co",
  process.env.SUPABASE_SERVICE_ROLE_KEY || "placeholder-key",
  { auth: { autoRefreshToken: false, persistSession: false } }
)

async function getTenantId(token: string): Promise<string | null> {
  const { data: { user } } = await supabaseAdmin.auth.getUser(token)
  if (!user) return null
  const { data: profile } = await supabaseAdmin.from("profiles").select("tenant_id").eq("id", user.id).single()
  return profile?.tenant_id ?? null
}

export async function GET(req: NextRequest) {
  try {
    const token = req.headers.get("authorization")?.replace("Bearer ", "")
    if (!token) return NextResponse.json({ error: "Unauthorized" }, { status: 401 })
    const tenantId = await getTenantId(token)
    if (!tenantId) return NextResponse.json({ error: "Unauthorized" }, { status: 401 })

    const { data } = await supabaseAdmin
      .from("enquiries")
      .select("*")
      .eq("tenant_id", tenantId)
      .order("created_at", { ascending: false })
      .limit(200)

    return NextResponse.json({ enquiries: data ?? [] })
  } catch (err: any) {
    return NextResponse.json({ error: err.message }, { status: 500 })
  }
}

export async function PATCH(req: NextRequest) {
  try {
    const token = req.headers.get("authorization")?.replace("Bearer ", "")
    if (!token) return NextResponse.json({ error: "Unauthorized" }, { status: 401 })
    const tenantId = await getTenantId(token)
    if (!tenantId) return NextResponse.json({ error: "Unauthorized" }, { status: 401 })

    const { id, status, notes } = await req.json()
    const updates: Record<string, string> = {}
    if (status) updates.status = status
    if (notes !== undefined) updates.notes = notes

    // Scope the update to the caller's tenant so they can't modify other tenants' enquiries
    const { error } = await supabaseAdmin.from("enquiries").update(updates).eq("id", id).eq("tenant_id", tenantId)
    if (error) throw new Error(error.message)

    return NextResponse.json({ success: true })
  } catch (err: any) {
    return NextResponse.json({ error: err.message }, { status: 500 })
  }
}
