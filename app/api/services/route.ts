import { NextRequest, NextResponse } from "next/server"
import { createClient } from "@supabase/supabase-js"
import { isPlatformAdmin, sessionUser, tenantFor } from "@/lib/api-session"

const supabase = createClient(
  process.env.NEXT_PUBLIC_SUPABASE_URL!,
  process.env.SUPABASE_SERVICE_ROLE_KEY!,
  { auth: { autoRefreshToken: false, persistSession: false } }
)

export async function GET(req: NextRequest) {
  const tenantId = req.nextUrl.searchParams.get("tenant_id")
  if (!tenantId) return NextResponse.json({ error: "tenant_id required" }, { status: 400 })

  const { data, error } = await supabase
    .from("services")
    .select("*")
    .eq("tenant_id", tenantId)
    .order("is_active", { ascending: false })
    .order("name")

  if (error) return NextResponse.json({ error: error.message }, { status: 500 })
  return NextResponse.json(data)
}

// Reading services is public (booking pages). Changing them needs the signed-in owner of that business:
// /api/services is on the PUBLIC list, so the proxy does not block anonymous writes here.
const signInRequired = () => NextResponse.json({ error: "Sign in required" }, { status: 401 })

// Platform admins may act on any business; everyone else only on their own.
function scoped<T extends { eq: (c: string, v: string) => T }>(req: NextRequest, q: T): T | null {
  if (isPlatformAdmin(req)) return q
  const tenant = tenantFor(req)
  return tenant ? q.eq("tenant_id", tenant) : null
}

export async function POST(req: NextRequest) {
  if (!sessionUser(req)) return signInRequired()
  const body = await req.json()
  const { name, description, category, price, duration_minutes } = body
  const tenant_id = tenantFor(req, body.tenant_id)
  if (!tenant_id || !name) return NextResponse.json({ error: "tenant_id and name required" }, { status: 400 })

  const { data, error } = await supabase
    .from("services")
    .insert([{ tenant_id, name, description, category, price: price ?? null, duration_minutes: duration_minutes ?? null, is_active: true }])
    .select()
    .single()

  if (error) return NextResponse.json({ error: error.message }, { status: 500 })
  return NextResponse.json(data)
}

export async function PATCH(req: NextRequest) {
  if (!sessionUser(req)) return signInRequired()
  const body = await req.json()
  // id and tenant_id can never be changed through an update
  const { id, tenant_id: _ignored, ...updates } = body
  void _ignored
  if (!id) return NextResponse.json({ error: "id required" }, { status: 400 })

  const q = scoped(req, supabase.from("services").update({ ...updates, updated_at: new Date().toISOString() }).eq("id", id))
  if (!q) return signInRequired()
  const { data, error } = await q.select().single()

  if (error) return NextResponse.json({ error: error.message }, { status: 500 })
  return NextResponse.json(data)
}

export async function DELETE(req: NextRequest) {
  if (!sessionUser(req)) return signInRequired()
  const id = req.nextUrl.searchParams.get("id")
  if (!id) return NextResponse.json({ error: "id required" }, { status: 400 })

  const q = scoped(req, supabase.from("services").delete().eq("id", id))
  if (!q) return signInRequired()
  const { error } = await q
  if (error) return NextResponse.json({ error: error.message }, { status: 500 })
  return NextResponse.json({ ok: true })
}
