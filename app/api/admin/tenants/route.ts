import { requireAdmin, requireAdminToken } from "@/lib/admin-auth"
import { NextRequest, NextResponse } from "next/server"
import { createClient } from "@supabase/supabase-js"

const supabaseAdmin = createClient(
  process.env.NEXT_PUBLIC_SUPABASE_URL || "https://placeholder.supabase.co",
  process.env.SUPABASE_SERVICE_ROLE_KEY || "placeholder-key",
  { auth: { autoRefreshToken: false, persistSession: false } }
)

async function verifyAdmin(req: NextRequest) {
  return (await requireAdmin(req)).ok
}

export async function GET(req: NextRequest) {
  try {
    if (!await verifyAdmin(req)) {
      return NextResponse.json({ error: "Admin access required" }, { status: 401 })
    }

    const { data: tenants, error } = await supabaseAdmin
      .from("tenants")
      .select("id, name, business_type, phone, google_review_link, created_at")
      .eq("status", "active")
      .order("created_at", { ascending: false })

    if (error) return NextResponse.json({ error: error.message }, { status: 400 })

    // Attach login email from profiles → auth
    const enriched = await Promise.all(
      (tenants ?? []).map(async (t) => {
        const { data: profile } = await supabaseAdmin
          .from("profiles")
          .select("id")
          .eq("tenant_id", t.id)
          .single()
        if (!profile?.id) return { ...t, email: null }
        const { data: { user } } = await supabaseAdmin.auth.admin.getUserById(profile.id)
        return { ...t, email: user?.email ?? null }
      })
    )

    return NextResponse.json({ tenants: enriched })
  } catch (err: any) {
    return NextResponse.json({ error: err.message }, { status: 500 })
  }
}
