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
    .from("gym_membership_plans")
    .select("*")
    .eq("user_id", userId)
    .order("price", { ascending: true })

  if (error) return NextResponse.json({ error: error.message }, { status: 500 })
  return NextResponse.json(data)
}

export async function POST(req: NextRequest) {
  const body = pinIdentity(req, await req.json())
  const { user_id, tenant_id, name, price, billing_cycle, features, active } = body
  if (!user_id || !name) return NextResponse.json({ error: "user_id and name required" }, { status: 400 })

  const { data, error } = await supabase
    .from("gym_membership_plans")
    .insert({ user_id, tenant_id: tenant_id ?? user_id, name, price: price ?? 0, billing_cycle: billing_cycle ?? "monthly", features: features ?? [], active: active ?? true })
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
    .from("gym_membership_plans")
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

  const { error } = await supabase.from("gym_membership_plans").delete().eq("id", id).eq("user_id", userId)
  if (error) return NextResponse.json({ error: error.message }, { status: 500 })
  return NextResponse.json({ success: true })
}
