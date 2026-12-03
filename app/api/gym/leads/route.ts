import { pinIdentity, tenantFor, userFor } from "@/lib/api-session"
import { NextRequest, NextResponse } from "next/server"
import { createClient } from "@supabase/supabase-js"

const supabase = createClient(
  process.env.NEXT_PUBLIC_SUPABASE_URL!,
  process.env.SUPABASE_SERVICE_ROLE_KEY!
)

export async function GET(req: NextRequest) {
  const { searchParams } = new URL(req.url)
  const userId = userFor(req, searchParams.get("user_id"))
  if (!userId) return NextResponse.json({ error: "user_id required" }, { status: 400 })

  const { data, error } = await supabase
    .from("gym_leads")
    .select("*")
    .eq("user_id", userId)
    .order("created_at", { ascending: false })

  if (error) return NextResponse.json({ error: error.message }, { status: 500 })
  return NextResponse.json(data)
}

export async function POST(req: NextRequest) {
  const body = pinIdentity(req, await req.json())
  const { user_id, tenant_id, name, phone, email, source, status, notes } = body
  if (!user_id || !name) return NextResponse.json({ error: "user_id and name required" }, { status: 400 })

  const { data, error } = await supabase
    .from("gym_leads")
    .insert({ user_id, tenant_id: tenant_id ?? user_id, name, phone: phone ?? "", email: email ?? "", source: source ?? "walk-in", status: status ?? "new", notes: notes ?? "" })
    .select()
    .single()

  if (error) return NextResponse.json({ error: error.message }, { status: 500 })
  return NextResponse.json(data)
}

export async function PATCH(req: NextRequest) {
  const body = pinIdentity(req, await req.json())
  const { id, user_id, ...updates } = body
  if (!id || !user_id) return NextResponse.json({ error: "id and user_id required" }, { status: 400 })

  const { data, error } = await supabase
    .from("gym_leads")
    .update(updates)
    .eq("id", id)
    .eq("user_id", user_id)
    .select()
    .single()

  if (error) return NextResponse.json({ error: error.message }, { status: 500 })
  return NextResponse.json(data)
}

export async function DELETE(req: NextRequest) {
  const { searchParams } = new URL(req.url)
  const id = searchParams.get("id")
  const userId = userFor(req, searchParams.get("user_id"))
  if (!id || !userId) return NextResponse.json({ error: "id and user_id required" }, { status: 400 })

  const { error } = await supabase.from("gym_leads").delete().eq("id", id).eq("user_id", userId)
  if (error) return NextResponse.json({ error: error.message }, { status: 500 })
  return NextResponse.json({ success: true })
}
