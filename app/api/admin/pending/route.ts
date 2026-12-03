import { requireAdmin, requireAdminToken } from "@/lib/admin-auth"
import { NextRequest, NextResponse } from "next/server"
import { createClient } from "@supabase/supabase-js"

const supabase = createClient(
  process.env.NEXT_PUBLIC_SUPABASE_URL || "https://placeholder.supabase.co",
  process.env.SUPABASE_SERVICE_ROLE_KEY || "placeholder-key",
  { auth: { autoRefreshToken: false, persistSession: false } }
)

async function verifyAdmin(req: NextRequest) {
  return (await requireAdmin(req)).ok
}

// GET — list pending tenants
export async function GET(req: NextRequest) {
  if (!await verifyAdmin(req)) return NextResponse.json({ error: "Unauthorized" }, { status: 401 })

  const { data: tenants } = await supabase
    .from("tenants")
    .select("id, name, business_type, description, needs_custom, created_at")
    .eq("status", "pending")
    .order("created_at", { ascending: false })

  const enriched = await Promise.all(
    (tenants ?? []).map(async (t) => {
      const { data: profile } = await supabase.from("profiles").select("id").eq("tenant_id", t.id).single()
      const email = profile?.id
        ? (await supabase.auth.admin.getUserById(profile.id)).data.user?.email ?? null
        : null
      return { ...t, email }
    })
  )

  return NextResponse.json({ tenants: enriched })
}

// POST — approve or reject
export async function POST(req: NextRequest) {
  if (!await verifyAdmin(req)) return NextResponse.json({ error: "Unauthorized" }, { status: 401 })

  const { tenantId, action } = await req.json()
  if (!tenantId || !["approve", "reject"].includes(action)) {
    return NextResponse.json({ error: "tenantId and action (approve|reject) required" }, { status: 400 })
  }

  if (action === "approve") {
    const { error } = await supabase.from("tenants").update({ status: "active" }).eq("id", tenantId)
    if (error) return NextResponse.json({ error: error.message }, { status: 500 })
    return NextResponse.json({ ok: true })
  }

  // Reject — delete user, profile, tenant_settings, tenant
  const { data: profile } = await supabase.from("profiles").select("id").eq("tenant_id", tenantId).single()
  if (profile?.id) {
    await supabase.auth.admin.deleteUser(profile.id)
    await supabase.from("profiles").delete().eq("id", profile.id)
  }
  await supabase.from("tenant_settings").delete().eq("tenant_id", tenantId)
  await supabase.from("tenants").delete().eq("id", tenantId)

  return NextResponse.json({ ok: true })
}
