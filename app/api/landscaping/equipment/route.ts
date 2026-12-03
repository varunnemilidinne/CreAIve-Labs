import { pinIdentity, tenantFor, userFor } from "@/lib/api-session"
import { NextRequest, NextResponse } from "next/server"
import { createClient } from "@supabase/supabase-js"

const supabase = createClient(
  process.env.NEXT_PUBLIC_SUPABASE_URL || "https://placeholder.supabase.co",
  process.env.SUPABASE_SERVICE_ROLE_KEY || "placeholder-key"
)

// GET equipment list + maintenance log
export async function GET(req: NextRequest) {
  const tenantId = tenantFor(req, req.nextUrl.searchParams.get("tenant_id"))
  const equipmentId = req.nextUrl.searchParams.get("equipment_id")
  if (!tenantId) return NextResponse.json({ error: "Missing tenant_id" }, { status: 400 })

  const { data: equipment, error } = await supabase
    .from("landscaping_equipment")
    .select("*")
    .eq("tenant_id", tenantId)
    .order("name")

  if (error) return NextResponse.json({ error: error.message }, { status: 500 })

  if (equipmentId) {
    const { data: logs } = await supabase
      .from("landscaping_equipment_log")
      .select("*")
      .eq("equipment_id", equipmentId)
      .order("date", { ascending: false })
    return NextResponse.json({ equipment: equipment ?? [], logs: logs ?? [] })
  }

  return NextResponse.json({ equipment: equipment ?? [] })
}

// POST — create equipment or log a maintenance event
export async function POST(req: NextRequest) {
  try {
    const body = pinIdentity(req, await req.json())

    if (body.action === "log") {
      const { equipment_id, tenant_id, date, service_type, description, cost, performed_by, notes, next_service_date } = body
      if (!equipment_id || !date || !service_type) return NextResponse.json({ error: "equipment_id, date, service_type required" }, { status: 400 })

      const { data: logData, error: logErr } = await supabase.from("landscaping_equipment_log").insert({
        equipment_id, tenant_id, date, service_type, description: description ?? null,
        cost: cost ?? null, performed_by: performed_by ?? null, notes: notes ?? null,
        created_at: new Date().toISOString(),
      }).select().single()

      if (logErr) return NextResponse.json({ error: logErr.message }, { status: 500 })

      // Update last_service_date and next_service_date on equipment
      const updates: any = { last_service_date: date }
      if (next_service_date) updates.next_service_date = next_service_date
      await supabase.from("landscaping_equipment").update(updates).eq("id", equipment_id)

      return NextResponse.json({ ok: true, log: logData })
    }

    // Create new equipment
    const { tenant_id, name, type, serial_number, purchase_date, last_service_date, next_service_date, notes } = body
    if (!tenant_id || !name) return NextResponse.json({ error: "tenant_id and name required" }, { status: 400 })

    const { data, error } = await supabase.from("landscaping_equipment").insert({
      tenant_id, name, type: type ?? null, serial_number: serial_number ?? null,
      purchase_date: purchase_date ?? null, last_service_date: last_service_date ?? null,
      next_service_date: next_service_date ?? null, notes: notes ?? null,
      created_at: new Date().toISOString(),
    }).select().single()

    if (error) return NextResponse.json({ error: error.message }, { status: 500 })
    return NextResponse.json({ ok: true, equipment: data })
  } catch (err: any) {
    return NextResponse.json({ error: err.message }, { status: 500 })
  }
}

export async function PATCH(req: NextRequest) {
  try {
    const { id, ...updates } = pinIdentity(req, await req.json())
    if (!id) return NextResponse.json({ error: "Missing id" }, { status: 400 })
    const { data, error } = await supabase.from("landscaping_equipment").update(updates).eq("id", id).select().single()
    if (error) return NextResponse.json({ error: error.message }, { status: 500 })
    return NextResponse.json({ ok: true, equipment: data })
  } catch (err: any) {
    return NextResponse.json({ error: err.message }, { status: 500 })
  }
}

export async function DELETE(req: NextRequest) {
  const { id } = pinIdentity(req, await req.json())
  if (!id) return NextResponse.json({ error: "Missing id" }, { status: 400 })
  await supabase.from("landscaping_equipment_log").delete().eq("equipment_id", id)
  const { error } = await supabase.from("landscaping_equipment").delete().eq("id", id)
  if (error) return NextResponse.json({ error: error.message }, { status: 500 })
  return NextResponse.json({ ok: true })
}
