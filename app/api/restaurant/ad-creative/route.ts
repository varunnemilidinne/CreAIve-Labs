import { NextRequest, NextResponse } from "next/server"
import { tenantFor } from "@/lib/api-session"
import { intelligence } from "@/lib/intelligence"
import { createClient } from "@supabase/supabase-js"
import { friendlyAIError } from "@/lib/ai-error"

export const maxDuration = 60

const anthropic = intelligence("restaurant.ad-creative")
const supabase = createClient(process.env.NEXT_PUBLIC_SUPABASE_URL || "https://placeholder.supabase.co", process.env.SUPABASE_SERVICE_ROLE_KEY || "placeholder-key")

export async function POST(req: NextRequest) {
  try {
    const { tenantId: requested, goal, offer, platform, audience } = await req.json()
    const tenantId = tenantFor(req, requested)
    if (!tenantId) return NextResponse.json({ error: "Sign in required" }, { status: 401 })

    const { data: tenant } = await supabase.from("tenants").select("name").eq("id", tenantId).single()
    const { data: menuItems } = await supabase.from("menu_items").select("name,price").eq("tenant_id", tenantId).eq("active", true).limit(6)

    const businessName = tenant?.name ?? "Our Restaurant"
    const menuList = menuItems?.map(m => m.name).join(", ") ?? ""

    const res = await anthropic.messages.create({
      model: "claude-haiku-4-5-20251001",
      max_tokens: 1200,
      messages: [{
        role: "user",
        content: `Generate 3 social media ad copy variations for ${businessName}, an authentic restaurant.

Goal: ${goal}
Platform: ${platform}
Special offer: ${offer || "none"}
Target audience: ${audience || "local food lovers"}
Menu highlights: ${menuList}

Write 3 variations:
1. Urgency/FOMO — creates fear of missing out
2. Sensory/Emotional — describes taste, aroma, experience
3. Value/Offer — highlights deal or value

Each variation needs:
- hook: one punchy opening line (max 10 words)
- body: 2 sentences max
- cta: one clear call to action
- hashtags: 6 relevant hashtags as one string

Return ONLY valid JSON array:
[
  {"variation":1,"angle":"Urgency","hook":"...","body":"...","cta":"...","hashtags":"#tag1 #tag2 #tag3 #tag4 #tag5 #tag6"},
  {"variation":2,"angle":"Sensory","hook":"...","body":"...","cta":"...","hashtags":"..."},
  {"variation":3,"angle":"Value","hook":"...","body":"...","cta":"...","hashtags":"..."}
]`
      }]
    })

    const text = (res.content[0] as any).text?.trim()
    const match = text.match(/\[[\s\S]*\]/)
    if (match) {
      try {
        return NextResponse.json({ variations: JSON.parse(match[0]) })
      } catch {}
    }
    return NextResponse.json({ variations: [], raw: text })
  } catch (err: any) {
    return NextResponse.json({ error: friendlyAIError(err) }, { status: 500 })
  }
}
