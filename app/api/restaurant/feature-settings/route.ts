import { NextRequest, NextResponse } from "next/server"
import { createClient } from "@supabase/supabase-js"

const supabase = createClient(
  process.env.NEXT_PUBLIC_SUPABASE_URL || "https://placeholder.supabase.co",
  process.env.SUPABASE_SERVICE_ROLE_KEY || "placeholder-key"
)

async function getTenantId(token: string): Promise<string | null> {
  const { data: { user } } = await supabase.auth.getUser(token)
  if (!user) return null
  const { data: profile } = await supabase.from("profiles").select("tenant_id").eq("id", user.id).single()
  return profile?.tenant_id ?? null
}

export async function GET(req: NextRequest) {
  const token = req.headers.get("authorization")?.replace("Bearer ", "")
  if (!token) return NextResponse.json({ error: "Unauthorized" }, { status: 401 })

  const tenantId = await getTenantId(token)
  if (!tenantId) return NextResponse.json({ error: "No tenant" }, { status: 401 })

  const { data } = await supabase.from("tenant_settings")
    .select("feature_reviews, feature_sms, feature_social, feature_ai_calls, feature_rebook, feature_brain")
    .eq("tenant_id", tenantId)
    .maybeSingle()

  return NextResponse.json(data ?? {
    feature_reviews: false,
    feature_sms: false,
    feature_social: false,
    feature_ai_calls: false,
    feature_rebook: false,
    feature_brain: false,
  })
}

export async function POST(req: NextRequest) {
  const token = req.headers.get("authorization")?.replace("Bearer ", "")
  if (!token) return NextResponse.json({ error: "Unauthorized" }, { status: 401 })

  const tenantId = await getTenantId(token)
  if (!tenantId) return NextResponse.json({ error: "No tenant" }, { status: 401 })

  const body = await req.json()

  const { error } = await supabase.from("tenant_settings").upsert(
    { tenant_id: tenantId, ...body, updated_at: new Date().toISOString() },
    { onConflict: "tenant_id" }
  )

  if (error) return NextResponse.json({ error: error.message }, { status: 500 })
  return NextResponse.json({ ok: true })
}
