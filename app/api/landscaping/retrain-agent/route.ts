import { pinIdentity, tenantFor, userFor } from "@/lib/api-session"
import { NextRequest, NextResponse } from "next/server"
import { createClient } from "@supabase/supabase-js"
import { retell } from "@/lib/retell"

const supabase = createClient(
  process.env.NEXT_PUBLIC_SUPABASE_URL || "https://placeholder.supabase.co",
  process.env.SUPABASE_SERVICE_ROLE_KEY || "placeholder-key"
)

export async function POST(req: NextRequest) {
  try {
    const { tenant_id } = pinIdentity(req, await req.json())
    if (!tenant_id) return NextResponse.json({ error: "Missing tenant_id" }, { status: 400 })

    // Load tenant + settings
    const [{ data: tenant }, { data: settings }] = await Promise.all([
      supabase.from("tenants").select("name").eq("id", tenant_id).single(),
      supabase.from("tenant_settings").select("retell_llm_id").eq("tenant_id", tenant_id).single(),
    ])

    if (!settings?.retell_llm_id) {
      return NextResponse.json({ error: "No Retell LLM found for this tenant" }, { status: 404 })
    }

    const businessName = tenant?.name ?? "Your Business"

    const updatedPrompt = `You are a friendly AI phone receptionist for ${businessName}, a landscaping business.

YOUR JOB:
- Answer calls warmly and professionally
- Book appointments and take service requests
- Collect: customer name, service needed, preferred date/time
- Answer questions about services and scheduling
- If you cannot help, say "Let me have our team call you back" and note their details

WHEN A CALLER ASKS FOR PRICING OR A QUOTE:
- Say: "I can get you a quick ballpark estimate! Just a couple of quick questions:"
- Ask 1: "What service are you looking for? Lawn mowing, tree trimming, cleanup, or something else?"
- Ask 2: "And roughly how big is your yard — small, medium, or large?"
- Ask 3: "Is this a one-time job or would you like recurring service?"
- Then say: "Perfect! Our system will text you an instant estimate to this number right after our call."
- NEVER make up a specific price. The estimate is texted automatically after the call ends.

RULES:
- Keep responses short — this is a phone call
- Be friendly and professional
- Always confirm booking details before ending`

    await retell.llm.update(settings.retell_llm_id, {
      general_prompt: updatedPrompt,
    })

    return NextResponse.json({ ok: true })
  } catch (err: any) {
    return NextResponse.json({ error: err.message }, { status: 500 })
  }
}
