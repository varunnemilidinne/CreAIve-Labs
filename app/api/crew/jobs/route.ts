import { NextRequest, NextResponse } from "next/server"
import { createClient } from "@supabase/supabase-js"

const supabaseAdmin = createClient(
  process.env.NEXT_PUBLIC_SUPABASE_URL || "https://placeholder.supabase.co",
  process.env.SUPABASE_SERVICE_ROLE_KEY || "placeholder-key",
  { auth: { autoRefreshToken: false, persistSession: false } }
)

const ALLOWED_ROLES = ["crew", "landscaping_crew", "landscaping_staff", "contractor_crew", "contractor_staff"]

async function authUser(req: NextRequest) {
  const token = req.headers.get("authorization")?.replace("Bearer ", "")
  if (!token) return null
  const { data: { user } } = await supabaseAdmin.auth.getUser(token)
  if (!user) return null
  const { data: profile } = await supabaseAdmin.from("profiles").select("role").eq("id", user.id).single()
  const role = profile?.role ?? ""
  if (!ALLOWED_ROLES.includes(role)) return null
  return { user, role }
}

async function queryJobs(table: string, userId: string, filters: { date?: string; month?: string }) {
  // Try matching crew_member_id OR the legacy crew_id column
  let baseQuery = supabaseAdmin.from(table).select("*")

  const applyDateFilter = (q: any) => {
    if (filters.date) return q.eq("scheduled_date", filters.date)
    if (filters.month) {
      const [y, m] = filters.month.split("-").map(Number)
      const from = `${filters.month}-01`
      const to = `${filters.month}-${String(new Date(y, m, 0).getDate()).padStart(2, "0")}`
      return q.gte("scheduled_date", from).lte("scheduled_date", to)
    }
    return q
  }

  // First try: crew_member_id OR crew_id (handles legacy landscaping_projects that used crew_id)
  const q1 = applyDateFilter(baseQuery.or(`crew_member_id.eq.${userId},crew_id.eq.${userId}`))
  const { data, error } = await q1.order("scheduled_date", { ascending: true })

  if (!error) return data ?? []

  // Fallback: crew_member_id only (for tables without crew_id column)
  const q2 = applyDateFilter(supabaseAdmin.from(table).select("*").eq("crew_member_id", userId))
  const { data: data2, error: e2 } = await q2.order("scheduled_date", { ascending: true })
  if (e2) throw new Error(e2.message)
  return data2 ?? []
}

export async function GET(req: NextRequest) {
  try {
    const auth = await authUser(req)
    if (!auth) return NextResponse.json({ error: "Unauthorized" }, { status: 401 })
    const { user, role } = auth

    const date = req.nextUrl.searchParams.get("date") ?? undefined
    const month = req.nextUrl.searchParams.get("month") ?? undefined
    const table = role.includes("contractor") ? "contractor_jobs" : "landscaping_projects"

    const jobs = await queryJobs(table, user.id, { date, month })
    return NextResponse.json({ jobs })
  } catch (err: any) {
    return NextResponse.json({ error: err.message }, { status: 500 })
  }
}

export async function PATCH(req: NextRequest) {
  try {
    const auth = await authUser(req)
    if (!auth) return NextResponse.json({ error: "Unauthorized" }, { status: 401 })
    const { user, role } = auth

    const { jobId, status } = await req.json()
    const table = role.includes("contractor") ? "contractor_jobs" : "landscaping_projects"

    // Try updating by crew_member_id first, then fallback to crew_id
    const { data } = await supabaseAdmin.from(table).update({ status }).eq("id", jobId).eq("crew_member_id", user.id).select().single()
    if (!data) {
      // Legacy: try crew_id
      await supabaseAdmin.from(table).update({ status }).eq("id", jobId).eq("crew_id", user.id)
    }
    return NextResponse.json({ ok: true })
  } catch (err: any) {
    return NextResponse.json({ error: err.message }, { status: 500 })
  }
}
