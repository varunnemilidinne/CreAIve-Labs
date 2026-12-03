import { NextRequest, NextResponse } from "next/server"
import { createClient } from "@supabase/supabase-js"
import { intelligence } from "@/lib/intelligence"
export const maxDuration = 60

const supabase = createClient(
  process.env.NEXT_PUBLIC_SUPABASE_URL!,
  process.env.SUPABASE_SERVICE_ROLE_KEY!
)
const anthropic = intelligence("admin.seed-knowledge-base")

// Every significant small business type in the United States
const US_BUSINESS_TYPES = [
  // Food & Beverage
  { type: "restaurant", aliases: ["diner", "eatery", "bistro", "cafe", "family restaurant", "casual dining"] },
  { type: "coffee shop", aliases: ["cafe", "coffee bar", "espresso bar", "coffeehouse", "tea house"] },
  { type: "food truck", aliases: ["mobile food", "food cart", "mobile kitchen", "street food"] },
  { type: "bakery", aliases: ["pastry shop", "bread shop", "cake shop", "patisserie", "bake shop"] },
  { type: "bar and nightclub", aliases: ["bar", "pub", "tavern", "nightclub", "sports bar", "lounge", "cocktail bar"] },
  { type: "catering service", aliases: ["catering company", "event catering", "food catering", "corporate catering"] },
  { type: "pizza shop", aliases: ["pizzeria", "pizza restaurant", "pizza delivery", "pizza place"] },

  // Auto & Transportation
  { type: "auto repair shop", aliases: ["car repair", "mechanic", "auto shop", "automotive repair", "car mechanic", "garage"] },
  { type: "auto body shop", aliases: ["body shop", "collision repair", "auto collision", "car body repair", "paint and body"] },
  { type: "car wash and detailing", aliases: ["car wash", "auto detailing", "detailing shop", "mobile detailing", "hand car wash"] },
  { type: "towing service", aliases: ["tow truck", "roadside assistance", "tow company", "roadside help"] },
  { type: "tire shop", aliases: ["tire service", "tire dealer", "tire center", "wheel and tire", "tire installation"] },

  // Health & Medical
  { type: "dental clinic", aliases: ["dentist", "dental office", "dental practice", "orthodontist", "family dentist"] },
  { type: "optometry practice", aliases: ["eye doctor", "optometrist", "eye care", "vision center", "eye clinic"] },
  { type: "chiropractic office", aliases: ["chiropractor", "chiro clinic", "spinal care", "chiropractic clinic"] },
  { type: "physical therapy clinic", aliases: ["physical therapist", "PT clinic", "sports rehab", "rehab clinic", "occupational therapy"] },
  { type: "medical spa", aliases: ["medspa", "med spa", "aesthetic clinic", "laser clinic", "cosmetic clinic", "botox clinic"] },
  { type: "veterinary clinic", aliases: ["vet", "animal hospital", "animal clinic", "pet hospital", "veterinarian"] },
  { type: "urgent care clinic", aliases: ["urgent care", "walk-in clinic", "immediate care", "express care"] },

  // Beauty & Personal Care
  { type: "hair salon", aliases: ["salon", "beauty salon", "hair studio", "hair stylist", "hairdresser", "blow dry bar"] },
  { type: "barbershop", aliases: ["barber", "barber shop", "mens haircut", "fade shop", "hair cutting"] },
  { type: "nail salon", aliases: ["nail studio", "nail art", "manicure salon", "pedicure salon", "nail spa"] },
  { type: "day spa and massage", aliases: ["massage therapy", "massage spa", "day spa", "wellness spa", "relaxation spa", "massage studio"] },
  { type: "tattoo studio", aliases: ["tattoo shop", "tattoo parlor", "tattoo artist", "body art studio", "piercing studio"] },
  { type: "lash and brow studio", aliases: ["lash studio", "eyelash extensions", "lash lift", "brow bar", "eyebrow studio"] },

  // Home Services
  { type: "plumbing service", aliases: ["plumber", "plumbing company", "plumbing contractor", "drain service", "pipe repair"] },
  { type: "HVAC service", aliases: ["heating and cooling", "air conditioning repair", "furnace repair", "AC service", "HVAC company", "heating contractor"] },
  { type: "electrical contractor", aliases: ["electrician", "electrical service", "electric company", "wiring service"] },
  { type: "landscaping and lawn care", aliases: ["lawn service", "landscaper", "lawn care", "lawn mowing", "yard care", "lawn maintenance"] },
  { type: "house cleaning service", aliases: ["maid service", "cleaning service", "home cleaning", "housekeeping", "residential cleaning", "janitorial"] },
  { type: "painting contractor", aliases: ["painter", "painting service", "house painter", "interior painting", "exterior painting"] },
  { type: "roofing contractor", aliases: ["roofer", "roofing service", "roof repair", "roof replacement", "roofing company"] },
  { type: "pest control service", aliases: ["exterminator", "pest exterminator", "termite control", "bug control", "rodent control"] },
  { type: "pool service", aliases: ["pool cleaning", "pool maintenance", "pool repair", "swimming pool service"] },
  { type: "moving company", aliases: ["movers", "moving service", "relocation service", "residential movers", "commercial movers"] },

  // Fitness & Wellness
  { type: "gym and fitness center", aliases: ["gym", "fitness center", "health club", "workout gym", "recreation center"] },
  { type: "yoga studio", aliases: ["yoga class", "yoga center", "hot yoga", "bikram yoga", "pilates studio"] },
  { type: "personal training studio", aliases: ["personal trainer", "private training", "fitness coaching", "strength training"] },
  { type: "martial arts school", aliases: ["karate school", "MMA gym", "jiu-jitsu", "taekwondo", "boxing gym", "kickboxing"] },

  // Professional Services
  { type: "law firm", aliases: ["attorney", "lawyer", "legal services", "law office", "legal office"] },
  { type: "accounting and CPA firm", aliases: ["accountant", "CPA", "tax preparer", "bookkeeper", "tax service", "financial accounting"] },
  { type: "real estate agency", aliases: ["realtor", "real estate agent", "property sales", "real estate broker", "realty"] },
  { type: "insurance agency", aliases: ["insurance agent", "insurance broker", "insurance office", "independent insurance"] },

  // Pet Services
  { type: "pet grooming salon", aliases: ["dog groomer", "pet groomer", "dog grooming", "cat grooming", "pet salon"] },
  { type: "dog boarding and daycare", aliases: ["dog daycare", "pet boarding", "dog kennel", "pet hotel", "dog sitting"] },

  // Other Services
  { type: "photography studio", aliases: ["photographer", "photo studio", "portrait studio", "wedding photographer", "event photographer"] },
  { type: "event venue", aliases: ["event space", "banquet hall", "wedding venue", "party venue", "event center"] },
  { type: "tutoring center", aliases: ["tutor", "learning center", "academic tutoring", "test prep", "education center"] },
  { type: "child care center", aliases: ["daycare", "preschool", "childcare", "after school care", "nursery school"] },
  { type: "dry cleaning and laundry", aliases: ["dry cleaner", "laundromat", "laundry service", "clothing alterations", "tailor"] },
]

function parseJSON(raw: string, fallback: any) {
  try {
    const cleaned = raw.replace(/```json\n?|\n?```/g, "").trim()
    return JSON.parse(cleaned)
  } catch {
    const match = raw.match(/\{[\s\S]*\}/)
    if (match) {
      try { return JSON.parse(match[0]) } catch {}
    }
    return fallback
  }
}

async function generateKnowledge(businessType: string, aliases: string[]) {
  // Color map for industries
  const colorHint = businessType.includes("auto") || businessType.includes("repair") || businessType.includes("mechanic") ? "#374151"
    : businessType.includes("restaurant") || businessType.includes("food") || businessType.includes("pizza") || businessType.includes("bakery") || businessType.includes("bar") || businessType.includes("coffee") || businessType.includes("cafe") || businessType.includes("catering") ? "#ea580c"
    : businessType.includes("dental") || businessType.includes("medical") || businessType.includes("optom") || businessType.includes("chiro") || businessType.includes("therapy") || businessType.includes("urgent") ? "#2563eb"
    : businessType.includes("spa") || businessType.includes("salon") || businessType.includes("nail") || businessType.includes("lash") || businessType.includes("tattoo") ? "#db2777"
    : businessType.includes("gym") || businessType.includes("fitness") || businessType.includes("yoga") || businessType.includes("training") || businessType.includes("martial") ? "#16a34a"
    : businessType.includes("law") || businessType.includes("account") || businessType.includes("insurance") || businessType.includes("real estate") ? "#1e3a5f"
    : businessType.includes("vet") || businessType.includes("pet") || businessType.includes("dog") ? "#15803d"
    : businessType.includes("tutor") || businessType.includes("school") || businessType.includes("child care") || businessType.includes("daycare") ? "#0891b2"
    : businessType.includes("plumb") || businessType.includes("hvac") || businessType.includes("electric") || businessType.includes("landscap") || businessType.includes("clean") || businessType.includes("paint") || businessType.includes("roof") || businessType.includes("pest") || businessType.includes("pool") || businessType.includes("moving") ? "#92400e"
    : "#6366f1"

  const msg = await anthropic.messages.create({
    model: "claude-haiku-4-5-20251001",
    max_tokens: 1800,
    messages: [{
      role: "user",
      content: `Generate a business knowledge JSON for a "${businessType}" in the US. Return ONLY valid JSON, no markdown, no explanation.

The JSON must have exactly these keys:
- key_services: array of 5-7 real service names
- domain_workflow: array of 10-14 workflow steps from first contact to follow-up
- domain_knowledge: string paragraph (150-200 words) about daily operations, terminology, bottlenecks, metrics, and what to automate
- caller_scenarios: array of 5 strings, each formatted as "Scenario type → What AI should do: [specific steps]"
- pain_points: array of 3 specific pain points AI phone automation solves
- ai_prompt_context: string of 2 sentences: what to always ask, and what terminology to use
- dashboard_config: object with these exact fields:
  - color: "${colorHint}"
  - terminology: object with keys customer, customers, appointment, appointments, job, jobs, inventory, staff — use real industry terms
  - sections: array of exactly 11 objects with id, label, show. IDs must be: overview, calls, customers, inventory, appointments, jobs, staff, expenses, analytics, reviews, sms. Set show to true for sections this business uses daily.
  - overviewCards: array of 4 objects with label, metric, color. Metric must be one of: calls_today, customers_today, inventory_low, appointments_today, jobs_active

Use real industry terminology. Be specific to "${businessType}". Return only the JSON object.`
    }]
  })

  const text = (msg.content[0] as any).text
  // Try standard parse first, then try to extract JSON from response
  const result = parseJSON(text, null)
  if (result && result.key_services && result.dashboard_config) return result
  return null
}

export async function POST(req: NextRequest) {
  const secret = req.headers.get("x-admin-secret")
  if (secret !== process.env.CRON_SECRET) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 })
  }

  const body = await req.json().catch(() => ({}))
  const specificType = body.type // optional: seed just one type
  const startAt = body.startAt ?? 0  // chunk start index
  const chunkSize = body.chunkSize ?? 8 // how many to process in this call

  let types = specificType
    ? US_BUSINESS_TYPES.filter(t => t.type === specificType)
    : US_BUSINESS_TYPES.slice(startAt, startAt + chunkSize)

  // Check which types already exist to skip them
  const { data: existingRows } = await supabase
    .from("business_knowledge_base")
    .select("business_type")
  const existingSet = new Set((existingRows ?? []).map((r: any) => r.business_type))

  const toSeed = types.filter(t => !existingSet.has(t.type) || body.overwrite)
  const skippedTypes = types.filter(t => existingSet.has(t.type) && !body.overwrite)

  // Run in parallel batches of 8 to stay well within rate limits and timeout
  const BATCH = 8
  const results: { type: string; status: string; error?: string }[] = [
    ...skippedTypes.map(t => ({ type: t.type, status: "skipped (exists)" }))
  ]

  for (let i = 0; i < toSeed.length; i += BATCH) {
    const batch = toSeed.slice(i, i + BATCH)
    const batchResults = await Promise.all(
      batch.map(async ({ type, aliases }) => {
        try {
          const knowledge = await generateKnowledge(type, aliases)
          if (!knowledge) return { type, status: "error", error: "Failed to parse knowledge" }

          const row = {
            business_type: type,
            aliases,
            key_services: knowledge.key_services ?? [],
            domain_workflow: knowledge.domain_workflow ?? [],
            domain_knowledge: knowledge.domain_knowledge ?? "",
            caller_scenarios: knowledge.caller_scenarios ?? [],
            pain_points: knowledge.pain_points ?? [],
            dashboard_config: knowledge.dashboard_config ?? {},
            ai_prompt_context: knowledge.ai_prompt_context ?? "",
            generated_by: "seed",
            updated_at: new Date().toISOString(),
          }

          await supabase.from("business_knowledge_base").upsert(row, { onConflict: "business_type" })
          return { type, status: "seeded" }
        } catch (err: any) {
          return { type, status: "error", error: err.message }
        }
      })
    )
    results.push(...batchResults)
  }

  const seeded = results.filter(r => r.status === "seeded").length
  const skipped = results.filter(r => r.status.startsWith("skipped")).length
  const errors = results.filter(r => r.status === "error").length

  return NextResponse.json({ seeded, skipped, errors, results })
}

// GET: check what's in the knowledge base
export async function GET(req: NextRequest) {
  const secret = req.headers.get("x-admin-secret")
  if (secret !== process.env.CRON_SECRET) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 })
  }

  const { data, count } = await supabase
    .from("business_knowledge_base")
    .select("business_type, aliases, use_count, generated_by, created_at", { count: "exact" })
    .order("use_count", { ascending: false })

  return NextResponse.json({ total: count, types: data })
}
