import { pinIdentity, tenantFor, userFor } from "@/lib/api-session"
import { NextRequest, NextResponse } from "next/server"
import { createClient } from "@supabase/supabase-js"
const supabase = createClient(process.env.NEXT_PUBLIC_SUPABASE_URL!, process.env.SUPABASE_SERVICE_ROLE_KEY!)

export async function GET(req: NextRequest) {
  const { searchParams } = new URL(req.url)
  const uid = userFor(req, searchParams.get("user_id"))
  const customerId = searchParams.get("customer_id")
  if (!uid) return NextResponse.json({ error: "user_id required" }, { status: 400 })
  let q = supabase.from("auto_vehicles").select("*, auto_customers(name, phone)").eq("user_id", uid).order("created_at", { ascending: false })
  if (customerId) q = q.eq("customer_id", customerId)
  const { data, error } = await q
  if (error) return NextResponse.json({ error: error.message }, { status: 500 })
  return NextResponse.json(data)
}
export async function POST(req: NextRequest) {
  const body = pinIdentity(req, await req.json())
  const { data, error } = await supabase.from("auto_vehicles").insert({ ...body, tenant_id: body.tenant_id ?? body.user_id }).select("*, auto_customers(name, phone)").single()
  if (error) return NextResponse.json({ error: error.message }, { status: 500 })
  return NextResponse.json(data)
}
export async function PATCH(req: NextRequest) {
  const { id, user_id, ...updates } = pinIdentity(req, await req.json())
  const { data, error } = await supabase.from("auto_vehicles").update(updates).eq("id", id).eq("user_id", user_id).select("*, auto_customers(name, phone)").single()
  if (error) return NextResponse.json({ error: error.message }, { status: 500 })
  return NextResponse.json(data)
}
export async function DELETE(req: NextRequest) {
  const { searchParams } = new URL(req.url)
  const { error } = await supabase.from("auto_vehicles").delete().eq("id", searchParams.get("id")!).eq("user_id", userFor(req, searchParams.get("user_id"))!)
  if (error) return NextResponse.json({ error: error.message }, { status: 500 })
  return NextResponse.json({ success: true })
}
