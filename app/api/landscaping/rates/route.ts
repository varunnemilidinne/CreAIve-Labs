import { pinIdentity, tenantFor, userFor } from "@/lib/api-session"
import { NextRequest, NextResponse } from "next/server"
import { createClient } from "@supabase/supabase-js"

const supabase = createClient(
  process.env.NEXT_PUBLIC_SUPABASE_URL || "https://placeholder.supabase.co",
  process.env.SUPABASE_SERVICE_ROLE_KEY || "placeholder-key"
)

export async function GET(req: NextRequest) {
  const tenantId = tenantFor(req, req.nextUrl.searchParams.get("tenant_id"))
  if (!tenantId) return NextResponse.json({ error: "Missing tenant_id" }, { status: 400 })
  const { data, error } = await supabase
    .from("landscaping_quote_rates")
    .select("*")
    .eq("tenant_id", tenantId)
    .order("service_type")
  if (error) return NextResponse.json({ error: error.message }, { status: 500 })
  return NextResponse.json({ rates: data ?? [] })
}

export async function POST(req: NextRequest) {
  const { tenant_id, service_type, yard_size, price_min, price_max } = pinIdentity(req, await req.json())
  if (!tenant_id || !service_type || !yard_size) {
    return NextResponse.json({ error: "Missing fields" }, { status: 400 })
  }
  const { data, error } = await supabase
    .from("landscaping_quote_rates")
    .upsert(
      { tenant_id, service_type, yard_size, price_min: Number(price_min) || 0, price_max: Number(price_max) || 0 },
      { onConflict: "tenant_id,service_type,yard_size" }
    )
    .select()
    .single()
  if (error) return NextResponse.json({ error: error.message }, { status: 500 })
  return NextResponse.json({ rate: data })
}

export async function DELETE(req: NextRequest) {
  const { id } = pinIdentity(req, await req.json())
  if (!id) return NextResponse.json({ error: "Missing id" }, { status: 400 })
  await supabase.from("landscaping_quote_rates").delete().eq("id", id)
  return NextResponse.json({ ok: true })
}
