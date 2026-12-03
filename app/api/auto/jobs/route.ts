import { pinIdentity, tenantFor, userFor } from "@/lib/api-session"
import { NextRequest, NextResponse } from "next/server"
import { createClient } from "@supabase/supabase-js"
const supabase = createClient(process.env.NEXT_PUBLIC_SUPABASE_URL!, process.env.SUPABASE_SERVICE_ROLE_KEY!)

export async function GET(req: NextRequest) {
  const { searchParams } = new URL(req.url)
  const uid = userFor(req, searchParams.get("user_id"))
  const status = searchParams.get("status")
  if (!uid) return NextResponse.json({ error: "user_id required" }, { status: 400 })
  let q = supabase.from("auto_repair_orders").select("*, auto_vehicles(year,make,model,license_plate), auto_customers(name,phone)").eq("user_id", uid).order("created_at", { ascending: false })
  if (status) q = q.eq("status", status)
  const { data, error } = await q
  if (error) return NextResponse.json({ error: error.message }, { status: 500 })
  return NextResponse.json(data)
}
export async function POST(req: NextRequest) {
  const body = pinIdentity(req, await req.json())
  const total = (body.labor_hours ?? 0) * (body.labor_rate ?? 85) + (body.parts_cost ?? 0)
  const count = await supabase.from("auto_repair_orders").select("id", { count: "exact", head: true }).eq("user_id", body.user_id)
  const roNumber = `RO-${String((count.count ?? 0) + 1).padStart(4, "0")}`
  const { data, error } = await supabase.from("auto_repair_orders").insert({ ...body, total, ro_number: roNumber, tenant_id: body.tenant_id ?? body.user_id }).select("*, auto_vehicles(year,make,model,license_plate), auto_customers(name,phone)").single()
  if (error) return NextResponse.json({ error: error.message }, { status: 500 })
  return NextResponse.json(data)
}
export async function PATCH(req: NextRequest) {
  const { id, user_id, ...updates } = pinIdentity(req, await req.json())
  if (updates.labor_hours !== undefined || updates.labor_rate !== undefined || updates.parts_cost !== undefined) {
    const existing = await supabase.from("auto_repair_orders").select("labor_hours,labor_rate,parts_cost").eq("id", id).single()
    const lh = updates.labor_hours ?? existing.data?.labor_hours ?? 0
    const lr = updates.labor_rate ?? existing.data?.labor_rate ?? 85
    const pc = updates.parts_cost ?? existing.data?.parts_cost ?? 0
    updates.total = lh * lr + pc
  }
  const { data, error } = await supabase.from("auto_repair_orders").update(updates).eq("id", id).eq("user_id", user_id).select("*, auto_vehicles(year,make,model,license_plate), auto_customers(name,phone)").single()
  if (error) return NextResponse.json({ error: error.message }, { status: 500 })
  return NextResponse.json(data)
}
export async function DELETE(req: NextRequest) {
  const { searchParams } = new URL(req.url)
  const { error } = await supabase.from("auto_repair_orders").delete().eq("id", searchParams.get("id")!).eq("user_id", userFor(req, searchParams.get("user_id"))!)
  if (error) return NextResponse.json({ error: error.message }, { status: 500 })
  return NextResponse.json({ success: true })
}
