import { NextRequest, NextResponse } from "next/server"
import { createClient } from "@supabase/supabase-js"

const supabase = createClient(
  process.env.NEXT_PUBLIC_SUPABASE_URL || "https://placeholder.supabase.co",
  process.env.SUPABASE_SERVICE_ROLE_KEY || "placeholder-key",
  { auth: { autoRefreshToken: false, persistSession: false } }
)

const STATUS_LABELS: Record<string, string> = {
  queued:      "Queued — waiting to start",
  researching: "Researching your business...",
  building:    "Building your dashboard...",
  deploying:   "Deploying to production...",
  complete:                "Ready",
  complete_with_warnings: "Ready",
  failed:                  "Build failed — contact support",
}

// GET /api/build-business/status?tenant_id=xxx
export async function GET(req: NextRequest) {
  const tenantId = req.nextUrl.searchParams.get("tenant_id")
  if (!tenantId) return NextResponse.json({ error: "Missing tenant_id" }, { status: 400 })

  const { data } = await supabase
    .from("business_build_queue")
    .select("id,status,business_type,business_name,dashboard_url,built_at,created_at")
    .eq("tenant_id", tenantId)
    .order("created_at", { ascending: false })
    .limit(1)
    .single()

  if (!data) return NextResponse.json({ status: null })

  const isDone = ["complete", "complete_with_warnings"].includes(data.status ?? "")

  return NextResponse.json({
    status: data.status,
    label: STATUS_LABELS[data.status] ?? data.status,
    isDone,
    dashboardUrl: data.dashboard_url,
    businessType: data.business_type,
    businessName: data.business_name,
    builtAt: data.built_at,
  })
}
