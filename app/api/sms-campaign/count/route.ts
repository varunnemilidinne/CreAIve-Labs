import { NextRequest, NextResponse } from "next/server"
import { createClient } from "@supabase/supabase-js"
import { requireAuth } from "@/lib/api-auth"

const supabase = createClient(
  process.env.NEXT_PUBLIC_SUPABASE_URL || "https://placeholder.supabase.co",
  process.env.SUPABASE_SERVICE_ROLE_KEY || "placeholder-key"
)

export async function GET(req: NextRequest) {
  const tenantId = req.nextUrl.searchParams.get("tenantId")
  const filter = req.nextUrl.searchParams.get("filter") ?? "all"

  if (!tenantId) return NextResponse.json({ count: 0 })
  const auth = await requireAuth(req)
  if (!auth?.tenantId || auth.tenantId !== tenantId) return NextResponse.json({ count: 0 })

  const now = new Date()
  const sixWeeksAgo = new Date(now.getTime() - 42 * 24 * 60 * 60 * 1000).toISOString().split("T")[0]
  const twoWeeksAgo = new Date(now.getTime() - 14 * 24 * 60 * 60 * 1000).toISOString().split("T")[0]

  let query = supabase
    .from("customer_profiles")
    .select("id", { count: "exact", head: true })
    .eq("tenant_id", tenantId)
    .not("phone", "is", null)

  if (filter === "inactive") query = query.lt("last_call_date", sixWeeksAgo)
  else if (filter === "vip") query = query.gte("visit_count", 3)
  else if (filter === "recent") query = query.gte("last_call_date", twoWeeksAgo)

  const { count } = await query
  return NextResponse.json({ count: count ?? 0 })
}
