import { NextRequest, NextResponse } from "next/server"
import { createClient } from "@supabase/supabase-js"
import { retell } from "@/lib/retell"

const supabase = createClient(
  process.env.NEXT_PUBLIC_SUPABASE_URL || "",
  process.env.SUPABASE_SERVICE_ROLE_KEY || "",
  { auth: { autoRefreshToken: false, persistSession: false } }
)

// POST /api/phone-setup
// Admin calls this when ready to set up a client's phone line
// Body: { tenant_id, mode: "new" | "forward", existing_number?: string }
export async function POST(req: NextRequest) {
  const secret = req.headers.get("x-build-secret")
  if (secret !== process.env.CRON_SECRET) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 })
  }

  try {
    const { tenant_id, mode } = await req.json()
    if (!tenant_id || !mode) {
      return NextResponse.json({ error: "tenant_id and mode required" }, { status: 400 })
    }

    // Get tenant + their Retell agent ID
    const { data: tenant } = await supabase.from("tenants").select("name").eq("id", tenant_id).single()
    const { data: settings } = await supabase.from("tenant_settings").select("retell_agent_id").eq("tenant_id", tenant_id).single()

    if (!settings?.retell_agent_id) {
      return NextResponse.json({ error: "No Retell agent found for this tenant" }, { status: 404 })
    }

    let aiPhoneNumber: string | null = null

    if (mode === "new") {
      // Provision a new AI phone number
      const phoneNum = await (retell.phoneNumber as any).buy({
        agentId: settings.retell_agent_id,
        nickname: `${tenant?.name ?? "Business"} AI Line`,
      })
      aiPhoneNumber = phoneNum?.phoneNumber ?? phoneNum?.phone_number ?? null
    } else if (mode === "forward") {
      // For existing number forwarding — just record it, owner configures their carrier to forward
      // Retell handles the call once it arrives at the agent
      aiPhoneNumber = null // owner sets up forwarding themselves on their carrier
    }

    // Save to tenant record
    await supabase.from("tenants").update({ ai_phone_number: aiPhoneNumber }).eq("id", tenant_id)

    return NextResponse.json({ ok: true, aiPhoneNumber, agentId: settings.retell_agent_id })
  } catch (err: any) {
    return NextResponse.json({ error: err.message }, { status: 500 })
  }
}

// GET /api/phone-setup?tenant_id=xxx — check setup status
export async function GET(req: NextRequest) {
  const secret = req.headers.get("x-build-secret")
  if (secret !== process.env.CRON_SECRET) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 })
  }

  const tenantId = req.nextUrl.searchParams.get("tenant_id")
  if (!tenantId) return NextResponse.json({ error: "Missing tenant_id" }, { status: 400 })

  const { data: tenant } = await supabase.from("tenants").select("ai_phone_number, name").eq("id", tenantId).single()
  const { data: settings } = await supabase.from("tenant_settings").select("retell_agent_id").eq("tenant_id", tenantId).single()

  return NextResponse.json({
    phoneSetupComplete: !!tenant?.ai_phone_number,
    aiPhoneNumber: tenant?.ai_phone_number ?? null,
    retellAgentId: settings?.retell_agent_id ?? null,
    businessName: tenant?.name ?? null,
  })
}
