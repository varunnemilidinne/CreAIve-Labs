import { NextRequest, NextResponse } from "next/server"
import { tenantFor } from "@/lib/api-session"
import { createClient } from "@supabase/supabase-js"
import { intelligence } from "@/lib/intelligence"
import { friendlyAIError } from "@/lib/ai-error"

export const maxDuration = 60

const supabase = createClient(
  process.env.NEXT_PUBLIC_SUPABASE_URL || "https://placeholder.supabase.co",
  process.env.SUPABASE_SERVICE_ROLE_KEY || "placeholder-key"
)
const anthropic = intelligence("listings.generate")

export async function POST(req: NextRequest) {
  try {
    const { tenantId: requested, businessType, businessName, phone, address, website } = await req.json()
    // Call summaries are private to a business: only the signed-in business (or a platform admin) can use them
    const tenantId = tenantFor(req, requested)
    if (!tenantId) return NextResponse.json({ error: "Sign in required" }, { status: 401 })

    // Pull real call data to know what customers actually search for
    const ninetyAgo = new Date(); ninetyAgo.setDate(ninetyAgo.getDate() - 90)
    const { data: calls } = await supabase.from("calls")
      .select("summary")
      .eq("tenant_id", tenantId)
      .gte("created_at", ninetyAgo.toISOString())
      .not("summary", "is", null)
      .limit(60)

    const callContext = (calls ?? []).map((c: any) => c.summary).filter(Boolean).join("\n").slice(0, 2000)

    const serviceDefaults: Record<string, any> = {
      grooming: {
        categories: { google: "Pet Groomer", yelp: "Pet Groomers", apple: "Pet Grooming", bing: "Pet Grooming", facebook: "Pet Groomer" },
        services: ["Dog grooming", "Cat grooming", "Bath & brush", "Nail trimming", "De-shedding", "Teeth brushing", "Puppy first groom"],
        keywords: ["dog grooming near me", "pet groomer", "puppy grooming", "mobile pet grooming", "cat grooming"],
      },
      restaurant: {
        categories: { google: "Restaurant", yelp: "Restaurants", apple: "Restaurant", bing: "Restaurant", facebook: "Restaurant" },
        services: ["Dine-in", "Takeout", "Delivery", "Catering", "Private events", "Online ordering"],
        keywords: ["restaurant near me", "food delivery", "best restaurant", "takeout near me", "catering"],
      },
      landscaping: {
        categories: { google: "Landscaper", yelp: "Landscaping", apple: "Landscaping", bing: "Landscaping", facebook: "Landscaping Company" },
        services: ["Lawn mowing", "Landscape design", "Tree trimming", "Leaf removal", "Irrigation", "Snow removal", "Fertilization"],
        keywords: ["landscaping near me", "lawn care service", "lawn mowing", "landscape design", "yard cleanup"],
      },
      contractor: {
        categories: { google: "General Contractor", yelp: "General Contractors", apple: "General Contractor", bing: "General Contractor", facebook: "Home Improvement" },
        services: ["Kitchen remodeling", "Bathroom renovation", "Roofing", "Flooring", "Painting", "Deck building", "Additions"],
        keywords: ["contractor near me", "home remodeling", "general contractor", "home renovation", "construction"],
      },
    }

    const defaults = serviceDefaults[businessType] ?? serviceDefaults.grooming

    const res = await anthropic.messages.create({
      model: "claude-haiku-4-5-20251001",
      max_tokens: 1500,
      messages: [{
        role: "user",
        content: `You are a local SEO expert creating perfect business listings for "${businessName}" — a ${businessType} business.

What customers actually call about:
${callContext || "Standard " + businessType + " services"}

Create optimized listing content for EVERY major search platform. Return JSON only:
{
  "shortDescription": "Under 80 chars. Punchy. For platforms with character limits.",
  "googleDescription": "Under 750 chars. Keyword-rich. Use phrases like '${defaults.keywords[0]}', '${defaults.keywords[1]}'. Mention specific services. End with location hint.",
  "yelpDescription": "Under 1500 chars. More personal and story-driven. Mention what makes them special. Reviews-friendly tone.",
  "facebookDescription": "Under 255 chars. Friendly, community-feel. Perfect for a Facebook page About section.",
  "nextdoorPitch": "Under 100 chars. Hyper-local. Sounds like a neighbor recommendation.",
  "appleDescription": "Under 200 chars. Factual, clean. What Apple Maps shows.",
  "keywords": ["top keyword 1", "keyword 2", "keyword 3", "keyword 4", "keyword 5", "keyword 6"],
  "services": ${JSON.stringify(defaults.services)},
  "categories": ${JSON.stringify(defaults.categories)},
  "angiPitch": "Under 150 chars. Project-focused. For Angi/HomeAdvisor leads.",
  "thumbtackBio": "Under 200 chars. Trust-building. What makes them reliable?",
  "napStatement": "Exact same Name, Address, Phone formatted consistently for citation sites",
  "topCitationSites": ["most important citation site for this business type", "second", "third", "fourth", "fifth"]
}

Make each platform description sound native to that platform. Be specific, not generic.`
      }]
    })

    const text = (res.content[0] as any).text?.trim()
    const match = text.match(/\{[\s\S]*\}/)
    const result = match ? JSON.parse(match[0]) : {}

    return NextResponse.json({
      ...result,
      businessName,
      phone,
      address,
      website,
      businessType,
    })
  } catch (err: any) {
    return NextResponse.json({ error: friendlyAIError(err) }, { status: 500 })
  }
}
