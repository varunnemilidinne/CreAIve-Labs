import { NextRequest, NextResponse } from "next/server"
import { intelligence } from "@/lib/intelligence"
import { createClient } from "@supabase/supabase-js"
import { friendlyAIError } from "@/lib/ai-error"

export const maxDuration = 60

const anthropic = intelligence("smart-post.generate")
const supabaseAdmin = createClient(
  process.env.NEXT_PUBLIC_SUPABASE_URL || "https://placeholder.supabase.co",
  process.env.SUPABASE_SERVICE_ROLE_KEY || "placeholder-key",
  { auth: { autoRefreshToken: false, persistSession: false } }
)

const BIZ: Record<string, { promptHint: string }> = {
  restaurant:   { promptHint: "restaurant — food drives emotion, appetite, and social sharing" },
  grooming:     { promptHint: "pet grooming salon — pet owners are deeply emotional about their animals" },
  landscaping:  { promptHint: "landscaping business — transformation and curb appeal are the core values" },
  contractor:   { promptHint: "home improvement contractor — before/after results build massive trust" },
}

export async function POST(req: NextRequest) {
  try {
    const token = req.headers.get("authorization")?.replace("Bearer ", "")
    const body = await req.json()
    const { context, businessName: bodyBizName, businessType: bodyBizType } = body

    if (!context?.trim()) return NextResponse.json({ error: "context required" }, { status: 400 })

    let businessName = bodyBizName ?? ""
    let businessType = bodyBizType ?? "restaurant"

    if (token) {
      const { data: { user } } = await supabaseAdmin.auth.getUser(token)
      if (user) {
        const { data: profile } = await supabaseAdmin.from("profiles").select("tenant_id").eq("id", user.id).single()
        if (profile?.tenant_id) {
          const { data: tenant } = await supabaseAdmin.from("tenants").select("name, business_type").eq("id", profile.tenant_id).single()
          if (tenant?.name) businessName = tenant.name
          if (tenant?.business_type) businessType = tenant.business_type
        }
      }
    }

    const biz = BIZ[businessType] ?? BIZ.restaurant
    const now = new Date()
    const hour = now.getHours()
    const dow = now.getDay()
    const dayName = ["Sunday","Monday","Tuesday","Wednesday","Thursday","Friday","Saturday"][dow]
    const isWeekend = dow === 0 || dow === 6
    const timeSlot = hour < 11 ? "morning" : hour < 14 ? "lunch" : hour < 17 ? "afternoon" : hour < 20 ? "evening" : "late night"
    const isPrimeTime = (dow === 5 && hour >= 16) || (isWeekend && hour >= 10 && hour <= 20) || (hour >= 17 && hour <= 20)

    const prompt = `You are the world's best social media strategist for local small businesses. You understand psychology, scroll behavior, and what actually drives people through the door.

Business: ${businessName || "a local business"} — ${biz.promptHint}
Context: ${dayName} ${timeSlot}${isWeekend ? " (weekend — people browsing more)" : ""}${isPrimeTime ? " — PRIME posting window" : ""}
What they're sharing: ${context}

Generate 3 completely different psychological approaches to posting this. Not variations of the same angle — genuinely different strategies that target different motivations.

Return ONLY raw JSON (zero markdown, zero backticks):
{
  "timing": "Specific tactical advice: exact time to post + the psychology behind it (one sharp sentence, e.g. 'Post at 5:30 PM — that's when people are deciding where to eat dinner and your reach spikes 40%')",
  "isPrime": ${isPrimeTime},
  "variants": [
    {
      "id": "hype",
      "style": "Hype & FOMO",
      "emoji": "",
      "hook": "The exact 8 words that stop someone mid-scroll (bold, vivid, immediate)",
      "instagram": "1-2 punchy sentences that make someone hungry/curious + 5 hashtags mixing broad (#foodie) and niche (#${businessName ? businessName.toLowerCase().replace(/\s+/g, '') : 'localbusiness'})",
      "facebook": "2-3 casual sentences with a question at the end that invites comments (e.g. 'What would you pair this with?'). No hashtags.",
      "tiktok": "7-word pattern-interrupt hook designed for FYP (bold statement or surprising fact)"
    },
    {
      "id": "deal",
      "style": "Value & Urgency",
      "emoji": "",
      "hook": "Lead with the number/offer/saving in under 8 words",
      "instagram": "Price anchor + today-only urgency + clear CTA + hashtags",
      "facebook": "What it is + exactly how much + why they should come in today. Simple, direct, trustworthy.",
      "tiktok": "The deal in 7 words — make them feel they'd be stupid to miss it"
    },
    {
      "id": "story",
      "style": "Behind the Scenes",
      "emoji": "",
      "hook": "An emotionally curious opener — make them feel something",
      "instagram": "2 sentences about the craft, care, or person behind it + hashtags that build community",
      "facebook": "3-4 sentences: who made it, why they're proud of it, what it means to them. Ends warm, not salesy.",
      "tiktok": "Curiosity gap hook — something they didn't know + won't be able to ignore"
    }
  ]
}`

    const res = await anthropic.messages.create({
      model: "claude-haiku-4-5-20251001",
      max_tokens: 1200,
      messages: [{ role: "user", content: prompt }],
    })

    const raw = (res.content[0] as any).text?.trim()
    const cleaned = raw.replace(/^```(?:json)?\s*/i, "").replace(/\s*```$/, "").trim()
    return NextResponse.json(JSON.parse(cleaned))
  } catch (err: any) {
    return NextResponse.json({ error: friendlyAIError(err) }, { status: 500 })
  }
}
