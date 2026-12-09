import { NextRequest, NextResponse } from "next/server"
import { withSpan } from "@/lib/ops-events"
import { createClient } from "@supabase/supabase-js"
import { intelligence, intelligencePost } from "@/lib/intelligence"
import twilio from "twilio"
import { retell } from "@/lib/retell"

export const maxDuration = 60

const supabase = createClient(
  process.env.NEXT_PUBLIC_SUPABASE_URL || "https://placeholder.supabase.co",
  process.env.SUPABASE_SERVICE_ROLE_KEY || "placeholder-key",
  { auth: { autoRefreshToken: false, persistSession: false } }
)

const anthropic = intelligence("signup")

// Types with dedicated dashboards
const DASHBOARD_TYPES = ["grooming", "restaurant", "landscaping", "contractor", "spa", "clinic", "gym", "auto", "foodtruck", "photography"]

// All supported types — extras route to /dashboard/universal
const ALL_TYPES = [
  ...DASHBOARD_TYPES,
  "cleaning", "realestate", "other"
]

function getDashboard(type: string) {
  if (DASHBOARD_TYPES.includes(type)) return `/dashboard/${type}`
  return "/dashboard/os" // new trades get their own generated operating system (shows build progress until it is published)
}

async function handlePOST(req: NextRequest) {
  try {
    const { email, password, businessType, businessName, phone, description } = await req.json()

    if (!email || !password || !businessType || !businessName) {
      return NextResponse.json({ error: "Missing required fields" }, { status: 400 })
    }

    const safeType = ALL_TYPES.includes(businessType) ? businessType : "other"
    // Sanitized slug for new business types (used in build queue + dashboard path)
    // When type="other", use businessName so each business gets a UNIQUE folder (no overwrites)
    const buildType = DASHBOARD_TYPES.includes(safeType)
      ? safeType
      : safeType === "other" || businessType.toLowerCase() === "other"
        ? businessName.toLowerCase().replace(/[^a-z0-9]+/g, "_").replace(/^_+|_+$/g, "").slice(0, 40) || "other"
        : businessType.toLowerCase().replace(/[^a-z0-9]+/g, "_").replace(/^_+|_+$/g, "") || "other"

    // 1. Claude extracts structured info from their description
    const descriptionText = description
      ? `Business name: ${businessName}. Type: ${safeType}. ${description}`
      : `Business name: ${businessName}. Type: ${safeType}.`

    let extracted: any = {
      businessName,
      businessType: safeType,
      tone: "friendly",
      hours: null,
      tagline: `${businessName} — your local ${safeType} business.`,
    }

    try {
      const extraction = await anthropic.messages.create({
        model: "claude-haiku-4-5-20251001",
        max_tokens: 300,
        messages: [{
          role: "user",
          content: `Extract business info and return JSON only, no markdown:
{
  "businessName": "${businessName}",
  "businessType": "${safeType}",
  "tone": "professional|friendly|luxury|casual",
  "hours": "hours if mentioned, otherwise null",
  "tagline": "one sentence describing what makes this business special",
  "trade": "the kind of business in 1-4 plain words, e.g. pool service, dog walking, hvac repair"
}

Description: ${descriptionText}`,
        }],
      })
      const raw = (extraction.content[0] as any).text.trim()
      const parsed = JSON.parse(raw.replace(/```json\n?|\n?```/g, ""))
      extracted = { ...extracted, ...parsed, businessName, businessType: safeType }
    } catch {
      // keep defaults above
    }

    // 2. Build Retell AI agent customized for this business
    // Services and prices are NOT predicted — the owner adds their own in the dashboard
    const landscapingExtra = safeType === "landscaping" ? `
WHEN A CALLER ASKS FOR PRICING OR A QUOTE:
- Say: "I can get you a quick ballpark estimate! A few quick questions:"
- Ask 1: "What service are you looking for? Lawn mowing, tree trimming, cleanup, or something else?"
- Ask 2: "And roughly how big is your yard — small, medium, or large?"
- Ask 3: "Is this a one-time job or would you like recurring service?"
- Then say: "Perfect! Our team will follow up with exact pricing shortly."
- NEVER make up a specific price.` : `
PRICING RULE:
- Never quote exact prices — say "our team will confirm pricing when they follow up"`

    const agentPrompt = `You are a friendly AI phone receptionist for ${extracted.businessName}, a ${safeType} business.

ABOUT US:
${extracted.tagline}

YOUR JOB:
- Answer calls warmly and professionally
- Book appointments and take service requests
- Collect: customer name, phone, service needed, preferred date/time
- If asked about specific services or prices, say "Our team will go over all the details with you — let me get your info"
- If you cannot help, say "Let me have our team call you back" and note their details

RULES:
- Keep responses short — this is a phone call
- Be ${extracted.tone || "friendly"} and professional
- Always confirm booking details before ending
- Do NOT list or guess specific services or prices — the owner configures those separately
${landscapingExtra}
${extracted.hours ? `- Our hours: ${extracted.hours}` : ""}`

    let llm: any = null
    let agent: any = { agent_id: null }
    try {
      llm = await retell.llm.create({
        model_config: { type: "cascading", primary: { model: "claude-4.5-haiku" } },
        general_prompt: agentPrompt,
        general_tools: [],
        begin_message: `Thank you for calling ${extracted.businessName}! I'm your AI assistant. How can I help you today?`,
      })
      agent = await retell.agent.create({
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
    } catch {
      // Retell unavailable — signup continues without AI phone agent
      // Owner can configure it later from their dashboard
    }

    // 3. Phone number provisioned separately as a last step
    // Owner calls us → we set up their number (new or forward existing) via /api/phone-setup
    const aiPhoneNumber: string | null = null

    // 4. Create tenant — persist everything extracted from description immediately
    // so the owner's dashboard shows their actual info, not placeholders
    const { data: tenant, error: tenantErr } = await supabase
      .from("tenants")
      .insert([{
        name: extracted.businessName,
        business_type: safeType,
        phone: phone || null,
        ai_phone_number: aiPhoneNumber,
      }])
      .select().single()

    if (tenantErr) return NextResponse.json({ error: tenantErr.message }, { status: 500 })

    // 5. Create auth user
    const { data: authData, error: authErr } = await supabase.auth.admin.createUser({
      email,
      password,
      email_confirm: true,
    })

    if (authErr) {
      await supabase.from("tenants").delete().eq("id", tenant.id)
      return NextResponse.json({ error: authErr.message }, { status: 500 })
    }

    // 6. Create profile
    await supabase.from("profiles").insert([{
      id: authData.user.id,
      role: DASHBOARD_TYPES.includes(safeType) ? safeType : "os",
      name: extracted.businessName,
      tenant_id: tenant.id,
    }])

    // 7. Set up tenant_settings with AI enabled + Retell agent (if provisioned)
    await supabase.from("tenant_settings").upsert({
      tenant_id: tenant.id,
      feature_ai_calls: true,
      feature_brain: true,
      ...(agent.agent_id ? { retell_agent_id: agent.agent_id } : {}),
      ...(llm?.llm_id ? { retell_llm_id: llm.llm_id } : {}),
      updated_at: new Date().toISOString(),
    }, { onConflict: "tenant_id" })

    const dashboardUrl = getDashboard(safeType)

    // 8. Send welcome SMS to the business owner
    if (phone && process.env.TWILIO_ACCOUNT_SID) {
      const tw = twilio(process.env.TWILIO_ACCOUNT_SID, process.env.TWILIO_AUTH_TOKEN)
      const appUrl = process.env.NEXT_PUBLIC_APP_URL ?? "https://app.creaivelabs.com"
      const lines = [
        `Your ${extracted.businessName} platform is live on CreAIveLabs.`,
        `Dashboard: ${appUrl}${dashboardUrl}`,
        `Login: ${email}`,
      ]
      if (aiPhoneNumber) lines.push(`AI phone line: ${aiPhoneNumber}`)
      lines.push(`Your AI receptionist answers calls 24/7. No setup needed.`)
      await tw.messages.create({
        body: lines.join("\n"),
        from: process.env.TWILIO_PHONE_NUMBER!,
        to: phone,
      }).catch(() => {})
    }

    // 9. New trade without a hand-built dashboard: the intelligence pipeline researches the trade and
    //    builds, validates, simulates and browser-verifies this business's own operating system.
    const hasDedicatedDashboard = DASHBOARD_TYPES.includes(safeType)
    if (!hasDedicatedDashboard) {
      const trade = String(extracted.trade || (safeType === "other" ? "" : businessType) || buildType).slice(0, 60)
      await intelligencePost("/ai/business/configure", {
        business_name: extracted.businessName, trade, description: description || extracted.tagline, hours: extracted.hours ?? null,
        tone: extracted.tone ?? "friendly", tenant_id: tenant.id, wait_seconds: 0,
      }, { tenantId: tenant.id, userId: authData.user.id }, 20_000).catch((e) => console.error("[signup] pipeline start failed", e))
      // Alert admin — look up admin phone from the master/first tenant in DB
      if (process.env.TWILIO_ACCOUNT_SID) {
        const { data: adminProfile } = await supabase
          .from("profiles")
          .select("phone")
          .eq("role", "admin")
          .limit(1)
          .single()
        const adminPhone = adminProfile?.phone ?? null
        if (adminPhone) {
          const tw = twilio(process.env.TWILIO_ACCOUNT_SID, process.env.TWILIO_AUTH_TOKEN)
          await tw.messages.create({
            body: `New signup: ${extracted.businessName} (${safeType}). Their operating system is being generated now.`,
            from: process.env.TWILIO_PHONE_NUMBER!,
            to: adminPhone,
          }).catch(() => {})
        }
      }
    }

    return NextResponse.json({
      success: true,
      dashboard: dashboardUrl,
      hasDedicatedDashboard,
      business: {
        name: extracted.businessName,
        type: safeType,
        tagline: extracted.tagline,
        aiPhoneNumber,
      },
    })
  } catch (err: any) {
    return NextResponse.json({ error: err.message }, { status: 500 })
  }
}

// Traced for /dashboard/ops (distributed tracing + trace coverage).
export async function POST(req: NextRequest) {
  return withSpan("signup", () => handlePOST(req))
}
