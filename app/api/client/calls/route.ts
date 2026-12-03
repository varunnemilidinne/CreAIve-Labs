import { NextRequest, NextResponse } from "next/server"
import { createClient } from "@supabase/supabase-js"

const supabaseAdmin = createClient(
  process.env.NEXT_PUBLIC_SUPABASE_URL || "https://placeholder.supabase.co",
  process.env.SUPABASE_SERVICE_ROLE_KEY || "placeholder-key",
  { auth: { autoRefreshToken: false, persistSession: false } }
)

export async function GET(req: NextRequest) {
  try {
    const token = req.headers.get("authorization")?.replace("Bearer ", "")
    if (!token) return NextResponse.json({ error: "Unauthorized" }, { status: 401 })

    const { data: { user } } = await supabaseAdmin.auth.getUser(token)
    if (!user) return NextResponse.json({ error: "Unauthorized" }, { status: 401 })

    const { data: profile } = await supabaseAdmin
      .from("profiles")
      .select("tenant_id, role")
      .eq("id", user.id)
      .single()

    const params = req.nextUrl.searchParams
    const limit      = parseInt(params.get("limit") ?? "200")
    const since      = params.get("since")
    const countOnly  = params.get("countOnly") === "1"

    let query = supabaseAdmin.from("calls").select("*", countOnly ? { count: "exact", head: true } : undefined)

    if (!profile?.tenant_id) {
      if (countOnly) return NextResponse.json({ count: 0 })
      return NextResponse.json({ calls: [] })
    }
    query = query.eq("tenant_id", profile.tenant_id)

    if (since) query = query.gte("created_at", since)
    if (!countOnly) query = query.order("created_at", { ascending: false }).limit(limit)

    const { data, count, error } = await query
    if (error) return NextResponse.json({ error: error.message }, { status: 400 })

    if (countOnly) return NextResponse.json({ count: count ?? 0 })
    return NextResponse.json({ calls: data ?? [] })
  } catch (err: any) {
    return NextResponse.json({ error: err.message }, { status: 500 })
  }
}
