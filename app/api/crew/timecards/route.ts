import { NextRequest, NextResponse } from "next/server"
import { createClient } from "@supabase/supabase-js"

const supabaseAdmin = createClient(
  process.env.NEXT_PUBLIC_SUPABASE_URL || "https://placeholder.supabase.co",
  process.env.SUPABASE_SERVICE_ROLE_KEY || "placeholder-key",
  { auth: { autoRefreshToken: false, persistSession: false } }
)

const ALLOWED_ROLES = [
  "crew", "grooming_staff", "restaurant_staff",
  "landscaping_crew", "landscaping_staff",
  "contractor_crew", "contractor_staff",
]

export async function GET(req: NextRequest) {
  try {
    const token = req.headers.get("authorization")?.replace("Bearer ", "")
    if (!token) return NextResponse.json({ error: "Unauthorized" }, { status: 401 })

    const { data: { user } } = await supabaseAdmin.auth.getUser(token)
    if (!user) return NextResponse.json({ error: "Unauthorized" }, { status: 401 })

    const { data: profile } = await supabaseAdmin.from("profiles").select("role").eq("id", user.id).single()
    if (!ALLOWED_ROLES.includes(profile?.role ?? "")) return NextResponse.json({ error: "Unauthorized" }, { status: 401 })

    const month = req.nextUrl.searchParams.get("month")
    const from = month ? `${month}-01` : (() => {
      const d = new Date(); d.setDate(d.getDate() - 30)
      return d.toISOString().split("T")[0]
    })()
    const to = month
      ? `${month}-${new Date(parseInt(month.split("-")[0]), parseInt(month.split("-")[1]), 0).getDate()}`
      : new Date().toISOString().split("T")[0]

    const { data, error } = await supabaseAdmin
      .from("crew_timecards")
      .select("*")
      .eq("user_id", user.id)
      .gte("date", from)
      .lte("date", to)
      .order("date", { ascending: false })

    if (error) return NextResponse.json({ error: error.message }, { status: 400 })
    return NextResponse.json({ timecards: data ?? [] })
  } catch (err: any) {
    return NextResponse.json({ error: err.message }, { status: 500 })
  }
}
