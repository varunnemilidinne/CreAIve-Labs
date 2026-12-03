import { NextRequest, NextResponse } from "next/server"
import { createClient } from "@supabase/supabase-js"

const supabaseAdmin = createClient(
  process.env.NEXT_PUBLIC_SUPABASE_URL || "https://placeholder.supabase.co",
  process.env.SUPABASE_SERVICE_ROLE_KEY || "placeholder-key",
  { auth: { autoRefreshToken: false, persistSession: false } }
)

async function getTenantId(userId: string): Promise<string | null> {
  const { data } = await supabaseAdmin.from("profiles").select("tenant_id").eq("id", userId).single()
  return data?.tenant_id ?? null
}

export async function GET(req: NextRequest) {
  try {
    const token = req.headers.get("authorization")?.replace("Bearer ", "")
    if (!token) return NextResponse.json({ error: "Unauthorized" }, { status: 401 })
    const { data: { user } } = await supabaseAdmin.auth.getUser(token)
    if (!user) return NextResponse.json({ error: "Unauthorized" }, { status: 401 })

    const tenantId = await getTenantId(user.id)
    if (!tenantId) return NextResponse.json({ prescriptions: [] })

    const url = new URL(req.url)
    const status = url.searchParams.get("status")

    let query = supabaseAdmin
      .from("prescriptions")
      .select("*")
      .eq("tenant_id", tenantId)
      .order("created_at", { ascending: false })
      .limit(500)

    if (status) query = query.eq("status", status)

    const { data, error } = await query
    if (error) return NextResponse.json({ error: error.message }, { status: 500 })
    return NextResponse.json({ prescriptions: data ?? [] })
  } catch (err: any) {
    return NextResponse.json({ error: err.message }, { status: 500 })
  }
}

export async function POST(req: NextRequest) {
  try {
    const token = req.headers.get("authorization")?.replace("Bearer ", "")
    if (!token) return NextResponse.json({ error: "Unauthorized" }, { status: 401 })
    const { data: { user } } = await supabaseAdmin.auth.getUser(token)
    if (!user) return NextResponse.json({ error: "Unauthorized" }, { status: 401 })

    const tenantId = await getTenantId(user.id)
    if (!tenantId) return NextResponse.json({ error: "No tenant" }, { status: 400 })

    const body = await req.json()
    const { action, prescriptionId, ...fields } = body

    // Handle actions on existing prescriptions
    if (action && prescriptionId) {
      if (action === "refill") {
        const { data: existing } = await supabaseAdmin.from("prescriptions").select("refills_remaining").eq("id", prescriptionId).single()
        const newRefills = (existing?.refills_remaining ?? 0) + 1
        const { data, error } = await supabaseAdmin.from("prescriptions").update({ refills_remaining: newRefills }).eq("id", prescriptionId).select().single()
        if (error) return NextResponse.json({ error: error.message }, { status: 500 })
        return NextResponse.json({ prescription: data })
      }
      if (action === "update_status") {
        const { data, error } = await supabaseAdmin.from("prescriptions").update({ status: fields.status }).eq("id", prescriptionId).select().single()
        if (error) return NextResponse.json({ error: error.message }, { status: 500 })
        return NextResponse.json({ prescription: data })
      }
    }

    // New prescription
    const { data, error } = await supabaseAdmin
      .from("prescriptions")
      .insert([{ ...fields, tenant_id: tenantId }])
      .select()
      .single()

    if (error) return NextResponse.json({ error: error.message }, { status: 500 })
    return NextResponse.json({ prescription: data })
  } catch (err: any) {
    return NextResponse.json({ error: err.message }, { status: 500 })
  }
}
