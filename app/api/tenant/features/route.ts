// GET/POST /api/tenant/features: which AI-team helpers this business has hidden from its menu.
// Stored in tenant_settings.dashboard_config.hidden_features. The business always comes from the
// signed-in session, never from the request; only owners (not staff or crew logins) can change it.
import { NextRequest, NextResponse } from "next/server"
import { createClient } from "@supabase/supabase-js"
import { HELPER_KEYS } from "@/lib/ai-team"

export const dynamic = "force-dynamic"

const supabase = createClient(
  process.env.NEXT_PUBLIC_SUPABASE_URL || "https://placeholder.supabase.co",
  process.env.SUPABASE_SERVICE_ROLE_KEY || "placeholder-key",
  { auth: { autoRefreshToken: false, persistSession: false } },
)

async function session(req: NextRequest) {
  const token = req.headers.get("authorization")?.replace(/^Bearer\s+/i, "")
  if (!token) return null
  const { data: { user } } = await supabase.auth.getUser(token)
  if (!user) return null
  const { data: profile } = await supabase.from("profiles").select("tenant_id, role").eq("id", user.id).single()
  if (!profile?.tenant_id) return null
  return { tenantId: profile.tenant_id as string, isOwner: !/staff|crew/.test(profile.role ?? "") }
}

async function readConfig(tenantId: string): Promise<Record<string, unknown>> {
  const { data } = await supabase.from("tenant_settings").select("dashboard_config").eq("tenant_id", tenantId).maybeSingle()
  const cfg = data?.dashboard_config
  return cfg && typeof cfg === "object" && !Array.isArray(cfg) ? (cfg as Record<string, unknown>) : {}
}

export async function GET(req: NextRequest) {
  const s = await session(req)
  if (!s) return NextResponse.json({ error: "Unauthorized" }, { status: 401 })
  const cfg = await readConfig(s.tenantId)
  const hidden = Array.isArray(cfg.hidden_features) ? cfg.hidden_features.filter((k) => HELPER_KEYS.includes(k as never)) : []
  return NextResponse.json({ hidden, isOwner: s.isOwner })
}

export async function POST(req: NextRequest) {
  const s = await session(req)
  if (!s) return NextResponse.json({ error: "Unauthorized" }, { status: 401 })
  if (!s.isOwner) return NextResponse.json({ error: "Only the business owner can change features" }, { status: 403 })
  const body = await req.json().catch(() => null)
  if (!body || !Array.isArray(body.hidden)) return NextResponse.json({ error: "hidden must be a list" }, { status: 400 })
  const hidden = [...new Set((body.hidden as unknown[]).filter((k): k is string => typeof k === "string" && HELPER_KEYS.includes(k as never)))]

  // Keep the rest of dashboard_config (sections, colours, terminology) exactly as it is.
  const cfg = await readConfig(s.tenantId)
  const { error } = await supabase.from("tenant_settings").upsert(
    { tenant_id: s.tenantId, dashboard_config: { ...cfg, hidden_features: hidden }, updated_at: new Date().toISOString() },
    { onConflict: "tenant_id" },
  )
  if (error) return NextResponse.json({ error: error.message }, { status: 500 })
  return NextResponse.json({ hidden })
}
