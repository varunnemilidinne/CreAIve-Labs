import { NextRequest, NextResponse } from "next/server"
import { createClient } from "@supabase/supabase-js"
import { intelligence } from "@/lib/intelligence"
import { friendlyAIError } from "@/lib/ai-error"

export const maxDuration = 60

const ai = intelligence("ads.creative")
const clean = (v?: string) => (v ?? "").replace(/\\n/g, "").trim()
const supabase = createClient(clean(process.env.NEXT_PUBLIC_SUPABASE_URL) || "https://placeholder.supabase.co", clean(process.env.SUPABASE_SERVICE_ROLE_KEY) || "placeholder-key",
  { auth: { autoRefreshToken: false, persistSession: false } })

// POST /api/ads/creative {goal, platform, offer?, audience?} - ad copy for the signed-in business
// (any trade), written from its own name, trade and services. The business comes from the login, never the body.
export async function POST(req: NextRequest) {
  try {
    const token = req.headers.get("authorization")?.replace(/^Bearer\s+/i, "")
    const { data: { user } } = token ? await supabase.auth.getUser(token) : { data: { user: null } }
    if (!user) return NextResponse.json({ error: "Sign in required" }, { status: 401 })
    const { data: profile } = await supabase.from("profiles").select("tenant_id").eq("id", user.id).single()
    if (!profile?.tenant_id) return NextResponse.json({ error: "No business is linked to this login" }, { status: 403 })
    const tenantId = profile.tenant_id as string
    const { goal, offer, platform, audience } = await req.json()

    const { data: tenant } = await supabase.from("tenants").select("name, business_type").eq("id", tenantId).single()
    const { data: bp } = await supabase.from("os_blueprints").select("blueprint").eq("tenant_id", tenantId).eq("status", "published").limit(1).maybeSingle()
    const blueprint = bp?.blueprint as { trade_label?: string; services?: string[]; brand?: { tagline?: string } } | undefined
    const trade = blueprint?.trade_label ?? String(tenant?.business_type ?? "local business").replace(/_/g, " ")
    const services = (blueprint?.services ?? []).slice(0, 8).join(", ")
    const name = tenant?.name ?? "Our business"

    const res = await ai.messages.create({
      model: "claude-haiku-4-5-20251001",
      max_tokens: 1200,
      messages: [{
        role: "user",
        content: `Generate 3 social media ad copy variations for ${name}, a local ${trade} business.
${blueprint?.brand?.tagline ? `About: ${blueprint.brand.tagline}\n` : ""}Goal: ${String(goal ?? "brand awareness").slice(0, 60)}
Platform: ${String(platform ?? "facebook").slice(0, 20)}
Special offer: ${String(offer || "none").slice(0, 200)}
Target audience: ${String(audience || "local customers").slice(0, 200)}
Services: ${services || trade}

Rules: never invent prices, guarantees, licenses or awards; only mention an offer if one is given. No emojis.

Write 3 variations:
1. Urgency: a timely reason to book now
2. Trust: reliability, care and results customers get
3. Value: the offer or the everyday value of the service

Each variation needs:
- hook: one punchy opening line (max 10 words)
- body: 2 sentences max
- cta: one clear call to action
- hashtags: 6 relevant hashtags as one string

Return ONLY a valid JSON array:
[{"variation":1,"angle":"Urgency","hook":"...","body":"...","cta":"...","hashtags":"#a #b #c #d #e #f"},
 {"variation":2,"angle":"Trust","hook":"...","body":"...","cta":"...","hashtags":"..."},
 {"variation":3,"angle":"Value","hook":"...","body":"...","cta":"...","hashtags":"..."}]`,
      }],
    }, { tenantId, userId: user.id })
    const text = res.content.filter((c) => c.type === "text").map((c) => (c as { text: string }).text).join("").trim()
    const match = text.match(/\[[\s\S]*\]/)
    if (match) {
      try { return NextResponse.json({ variations: JSON.parse(match[0]) }) } catch { /* fall through */ }
    }
    return NextResponse.json({ variations: [], error: "Could not generate ads right now. Try again." })
  } catch (err) {
    return NextResponse.json({ error: friendlyAIError(err) }, { status: 500 })
  }
}
