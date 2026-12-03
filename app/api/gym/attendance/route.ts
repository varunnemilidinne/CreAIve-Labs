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
  const memberId = searchParams.get("member_id")
  const since = searchParams.get("since")
  if (!userId) return NextResponse.json({ error: "user_id required" }, { status: 400 })

  let query = supabase
    .from("gym_attendance")
    .select("*, gym_members!inner(name, email, phone, user_id)")
    .eq("gym_members.user_id", userId)
    .order("check_in_at", { ascending: false })
    .limit(200)

  if (memberId) query = query.eq("member_id", memberId)
  if (since) query = query.gte("check_in_at", since)

  const { data, error } = await query
  if (error) return NextResponse.json({ error: error.message }, { status: 500 })
  return NextResponse.json(data)
}

export async function POST(req: NextRequest) {
  const body = pinIdentity(req, await req.json())
  const { tenant_id, user_id, member_id, notes } = body
  if (!member_id) return NextResponse.json({ error: "member_id required" }, { status: 400 })

  const { data, error } = await supabase
    .from("gym_attendance")
    .insert({ tenant_id: tenant_id ?? "", user_id: user_id ?? null, member_id, notes: notes ?? "", check_in_at: new Date().toISOString() })
    .select("*, gym_members(name)")
    .single()

  if (error) return NextResponse.json({ error: error.message }, { status: 500 })
  return NextResponse.json(data)
}
