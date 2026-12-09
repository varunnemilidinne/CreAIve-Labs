import { NextRequest, NextResponse } from "next/server"
import { createClient } from "@supabase/supabase-js"
import { intelligence } from "@/lib/intelligence"
import { retell } from "@/lib/retell"

export const maxDuration = 60

const supabase = createClient(
  process.env.NEXT_PUBLIC_SUPABASE_URL || "https://placeholder.supabase.co",
  process.env.SUPABASE_SERVICE_ROLE_KEY || "placeholder-key",
  { auth: { autoRefreshToken: false, persistSession: false } }
)

const anthropic = intelligence("auto-onboard")

const VALID_TYPES = ["grooming", "restaurant", "landscaping", "contractor", "spa", "clinic"]

function genPassword() {
  const chars = "ABCDEFGHJKMNPQRSTUVWXYZabcdefghjkmnpqrstuvwxyz23456789!@#"
  return Array.from({ length: 12 }, () => chars[Math.floor(Math.random() * chars.length)]).join("")
}

// Step 1 — Claude extracts structured info from free-text description
export async function POST(req: NextRequest) {
  try {
    const { description, email } = await req.json()
    if (!description || !email) {
      return NextResponse.json({ error: "description and email required" }, { status: 400 })
    }

    //  1. Claude extracts business info 
    const extraction = await anthropic.messages.create({
      model: "claude-haiku-4-5-20251001",
      max_tokens: 400,
      messages: [{
        role: "user",
        content: `Extract business info from this description and return JSON only, no markdown:
{
  "businessName": "the business name (guess from description if not stated)",
  "businessType": one of exactly: grooming|restaurant|landscaping|contractor|spa|clinic,
  "services": ["service1","service2","service3"],
  "tone": "professional|friendly|luxury|casual",
  "hours": "business hours if mentioned, otherwise null",
  "tagline": "one sentence describing what makes this business special"
}

Description: ${description}`,
      }],
    })

    let extracted: any = {}
    try {
      const raw = (extraction.content[0] as any).text.trim()
      extracted = JSON.parse(raw.replace(/```json\n?|\n?```/g, ""))
    } catch {
      extracted = {
        businessName: "My Business",
        businessType: "restaurant",
        services: ["Our services"],
        tone: "friendly",
        hours: null,
        tagline: description.slice(0, 100),
      }
    }

    if (!VALID_TYPES.includes(extracted.businessType)) extracted.businessType = "restaurant"

    //  2. Build Retell AI agent prompt for their specific business 
    const servicesList = (extracted.services || []).join(", ")
    const agentPrompt = `You are a friendly AI phone receptionist for ${extracted.businessName}, a ${extracted.businessType} business.

ABOUT US:
${extracted.tagline || description}

OUR SERVICES:
${servicesList}

YOUR JOB:
- Answer calls warmly and professionally
- Book appointments and take service requests
- Collect: customer name, phone, service needed, preferred date/time
- Answer questions about our services
- If you cannot help, say "Let me have our team call you back" and note their details

RULES:
- Keep responses short — this is a phone call
- Be ${extracted.tone || "friendly"} and professional
- Always confirm booking details before ending
- Never quote exact prices — say "our team will confirm pricing"
${extracted.hours ? `- Our hours: ${extracted.hours}` : ""}`

    const llm = await retell.llm.create({
      model_config: { type: "cascading", primary: { model: "claude-4.5-haiku" } },
      general_prompt: agentPrompt,
      general_tools: [],
      begin_message: `Thank you for calling ${extracted.businessName}! I'm your AI assistant. How can I help you today?`,
    })

    const agent = await retell.agent.create({
      agent_name: `${extracted.businessName} AI`,
      response_engine: { type: "retell-llm", llm_id: llm.llm_id },
      voice_id: "11labs-Adrian",
      language: "en-US",
      responsiveness: 1,
      interruption_sensitivity: 1,
      enable_backchannel: true,
      backchannel_frequency: 0.8,
      webhook_url: `${process.env.NEXT_PUBLIC_APP_URL}/api/retell-webhook`,
    })

    //  3. Create tenant 
    const { data: tenant, error: tenantErr } = await supabase
      .from("tenants")
      .insert([{ name: extracted.businessName, business_type: extracted.businessType }])
      .select().single()

    if (tenantErr) return NextResponse.json({ error: tenantErr.message }, { status: 500 })

    //  4. Create user account 
    const password = genPassword()
    const { data: authData, error: authErr } = await supabase.auth.admin.createUser({
      email,
      password,
      email_confirm: true,
    })

    if (authErr) {
      await supabase.from("tenants").delete().eq("id", tenant.id)
      return NextResponse.json({ error: authErr.message }, { status: 500 })
    }

    //  5. Create profile 
    await supabase.from("profiles").insert([{
      id: authData.user.id,
      role: extracted.businessType,
      name: extracted.businessName,
      tenant_id: tenant.id,
    }])

    //  6. Create tenant_settings with AI enabled 
    await supabase.from("tenant_settings").upsert({
      tenant_id: tenant.id,
      feature_ai_calls: true,
      feature_brain: true,
      retell_agent_id: agent.agent_id,
      retell_llm_id: llm.llm_id,
      updated_at: new Date().toISOString(),
    }, { onConflict: "tenant_id" })

    return NextResponse.json({
      success: true,
      business: {
        name: extracted.businessName,
        type: extracted.businessType,
        services: extracted.services,
        tagline: extracted.tagline,
      },
      credentials: { email, password },
      agent: { agent_id: agent.agent_id, llm_id: llm.llm_id },
      dashboard: `/dashboard/${extracted.businessType}`,
    })
  } catch (err: any) {
    return NextResponse.json({ error: err.message }, { status: 500 })
  }
}
