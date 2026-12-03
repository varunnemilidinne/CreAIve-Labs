import { pinIdentity, tenantFor, userFor } from "@/lib/api-session"
import { NextRequest, NextResponse } from "next/server"
import { createClient } from "@supabase/supabase-js"

const supabase = createClient(
  process.env.NEXT_PUBLIC_SUPABASE_URL || "https://placeholder.supabase.co",
  process.env.SUPABASE_SERVICE_ROLE_KEY || "placeholder-key"
)

export async function GET(req: NextRequest) {
  const tenantId = tenantFor(req, req.nextUrl.searchParams.get("tenant_id"))
  const from = req.nextUrl.searchParams.get("from")
  const to = req.nextUrl.searchParams.get("to")
  if (!tenantId) return NextResponse.json({ error: "Missing tenant_id" }, { status: 400 })

  let q = supabase.from("landscaping_chem_log").select("*").eq("tenant_id", tenantId).order("date", { ascending: false })
  if (from) q = q.gte("date", from)
  if (to) q = q.lte("date", to)

  const { data, error } = await q
  if (error) return NextResponse.json({ error: error.message }, { status: 500 })
  return NextResponse.json({ logs: data ?? [] })
}

export async function POST(req: NextRequest) {
  try {
    const body = pinIdentity(req, await req.json())
    const { tenant_id, user_id, job_id, property_address, date, applicator_name, product_name, epa_reg_number, application_rate, area_sqft, notes } = body
    if (!tenant_id || !date || !product_name) return NextResponse.json({ error: "tenant_id, date, product_name required" }, { status: 400 })

    const { data, error } = await supabase.from("landscaping_chem_log").insert({
      tenant_id, user_id: user_id ?? null, job_id: job_id ?? null,
      property_address: property_address ?? null, date,
      applicator_name: applicator_name ?? null, product_name,
      epa_reg_number: epa_reg_number ?? null,
      application_rate: application_rate ?? null,
      area_sqft: area_sqft ?? null,
      notes: notes ?? null,
      created_at: new Date().toISOString(),
    }).select().single()

    if (error) return NextResponse.json({ error: error.message }, { status: 500 })
    return NextResponse.json({ ok: true, log: data })
  } catch (err: any) {
    return NextResponse.json({ error: err.message }, { status: 500 })
  }
}

export async function DELETE(req: NextRequest) {
  const { id } = pinIdentity(req, await req.json())
  if (!id) return NextResponse.json({ error: "Missing id" }, { status: 400 })
  const { error } = await supabase.from("landscaping_chem_log").delete().eq("id", id)
  if (error) return NextResponse.json({ error: error.message }, { status: 500 })
  return NextResponse.json({ ok: true })
}
