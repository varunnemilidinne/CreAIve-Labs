import { NextRequest, NextResponse } from "next/server"
import { createClient } from "@supabase/supabase-js"

const supabaseAdmin = createClient(
  process.env.NEXT_PUBLIC_SUPABASE_URL || "https://placeholder.supabase.co",
  process.env.SUPABASE_SERVICE_ROLE_KEY || "placeholder-key",
  { auth: { autoRefreshToken: false, persistSession: false } }
)

// Business owners who can manage staff logins for their own business. Every business has Staff and crew
// tools, so every owner role is here (spa and clinic screens already called this API but were refused).
const OWNER_ROLES = ["landscaping", "restaurant", "grooming", "contractor", "admin", "os",
  "spa", "clinic", "gym", "fitness", "auto", "foodtruck", "photography", "plumb", "indiabazar", "r22", "other",
  "universal", "cleaning", "realestate", "dental", "plumber", "autodetail", "tutoring", "nailsalon", "catering", "retail"]
// Roles an owner may give a new login. Staff roles only: an owner must never be able to mint an
// owner, admin or platform role (e.g. role: "admin" in the request body).
const STAFF_ROLES = ["crew", "os_staff", "grooming_staff", "restaurant_staff", "landscaping_staff", "contractor_staff",
  "landscaping_crew", "contractor_crew", "spa_staff", "clinic_staff"]

async function getOwnerProfile(req: NextRequest) {
  const token = req.headers.get("authorization")?.replace("Bearer ", "")
  if (!token) return null
  const { data: { user } } = await supabaseAdmin.auth.getUser(token)
  if (!user) return null
  const { data: profile } = await supabaseAdmin.from("profiles").select("*").eq("id", user.id).single()
  if (!OWNER_ROLES.includes(profile?.role ?? "")) return null
  return profile
}

// POST /api/crew — create staff member linked to owner's tenant
export async function POST(req: NextRequest) {
  try {
    const owner = await getOwnerProfile(req)
    if (!owner) return NextResponse.json({ error: "Unauthorized" }, { status: 401 })

    const { name, email, password, role: bodyRole, jobRole, payRate, availability } = await req.json()
    const role = bodyRole || "crew"
    if (!STAFF_ROLES.includes(role)) return NextResponse.json({ error: "That role cannot be given to a staff login" }, { status: 400 })

    if (!name || !email || !password)
      return NextResponse.json({ error: "Name, email and password are required" }, { status: 400 })
    if (password.length < 6)
      return NextResponse.json({ error: "Password must be at least 6 characters" }, { status: 400 })

    const { data: authData, error: authError } = await supabaseAdmin.auth.admin.createUser({
      email, password, email_confirm: true,
    })
    if (authError) return NextResponse.json({ error: authError.message }, { status: 400 })

    const userId = authData.user.id

    const { error: profileError } = await supabaseAdmin.from("profiles").insert([{
      id: userId,
      role,
      name,
      tenant_id: owner.tenant_id ?? null,
      job_role: jobRole || null,
      pay_rate: payRate ? parseFloat(payRate) : null,
      availability: availability ?? null,
    }])

    if (profileError) {
      await supabaseAdmin.auth.admin.deleteUser(userId)
      return NextResponse.json({ error: profileError.message }, { status: 400 })
    }

    return NextResponse.json({ id: userId, name, email })
  } catch (err: any) {
    return NextResponse.json({ error: err.message }, { status: 500 })
  }
}

// DELETE /api/crew
export async function DELETE(req: NextRequest) {
  try {
    const owner = await getOwnerProfile(req)
    if (!owner) return NextResponse.json({ error: "Unauthorized" }, { status: 401 })

    const { userId } = await req.json()
    if (!userId) return NextResponse.json({ error: "userId required" }, { status: 400 })

    // Verify the target crew member belongs to the same tenant
    const { data: target } = await supabaseAdmin.from("profiles").select("tenant_id").eq("id", userId).maybeSingle()
    if (!target || target.tenant_id !== owner.tenant_id) {
      return NextResponse.json({ error: "Forbidden" }, { status: 403 })
    }

    await supabaseAdmin.from("profiles").delete().eq("id", userId)
    const { error } = await supabaseAdmin.auth.admin.deleteUser(userId)
    if (error) return NextResponse.json({ error: error.message }, { status: 400 })

    return NextResponse.json({ success: true })
  } catch (err: any) {
    return NextResponse.json({ error: err.message }, { status: 500 })
  }
}

// GET /api/crew — list staff scoped to owner's tenant
export async function GET(req: NextRequest) {
  try {
    const { searchParams } = new URL(req.url)
    const role = searchParams.get("role") || "crew"

    // Auth required — always scope to caller's tenant
    const token = req.headers.get("authorization")?.replace("Bearer ", "")
    if (!token) return NextResponse.json({ error: "Unauthorized" }, { status: 401 })
    const { data: { user } } = await supabaseAdmin.auth.getUser(token)
    if (!user) return NextResponse.json({ error: "Unauthorized" }, { status: 401 })
    const { data: p } = await supabaseAdmin.from("profiles").select("tenant_id").eq("id", user.id).single()
    const tenantId = p?.tenant_id ?? null
    if (!tenantId) return NextResponse.json({ error: "Unauthorized" }, { status: 401 })

    const { data, error } = await supabaseAdmin
      .from("profiles")
      .select("id, name, role, tenant_id, photo_url, job_role, pay_rate")
      .eq("role", role)
      .eq("tenant_id", tenantId)
      .order("name", { ascending: true })

    if (error) return NextResponse.json({ error: error.message }, { status: 400 })

    const { data: usersData } = await supabaseAdmin.auth.admin.listUsers()
    const emailMap: Record<string, string> = {}
    usersData?.users.forEach(u => { emailMap[u.id] = u.email ?? "" })

    const crew = (data ?? []).map(p => ({
      id: p.id,
      name: p.name ?? emailMap[p.id]?.split("@")[0] ?? "Staff Member",
      email: emailMap[p.id] ?? "",
      role: p.role,
      photo_url: (p as any).photo_url ?? null,
      job_role: (p as any).job_role ?? null,
      pay_rate: (p as any).pay_rate ?? null,
    }))

    return NextResponse.json({ crew })
  } catch (err: any) {
    return NextResponse.json({ error: err.message }, { status: 500 })
  }
}
