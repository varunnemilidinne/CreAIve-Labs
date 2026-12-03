import { NextRequest, NextResponse } from "next/server"
import { intelligence } from "@/lib/intelligence"
import { requireAuth } from "@/lib/api-auth"

export const maxDuration = 60

const anthropic = intelligence("website.agent")

async function scrapeUrl(url: string): Promise<string> {
  try {
    const normalized = url.startsWith("http") ? url : `https://${url}`
    const res = await fetch(normalized, {
      headers: { "User-Agent": "Mozilla/5.0 (compatible; creAIveLabs/1.0)" },
      signal: AbortSignal.timeout(8000),
    })
    const html = await res.text()
    const text = html
      .replace(/<script\b[^<]*(?:(?!<\/script>)<[^<]*)*<\/script>/gi, " ")
      .replace(/<style\b[^<]*(?:(?!<\/style>)<[^<]*)*<\/style>/gi, " ")
      .replace(/<[^>]+>/g, " ")
      .replace(/\s+/g, " ")
      .trim()
      .slice(0, 3500)
    return text
  } catch {
    return ""
  }
}

function looksLikeUrl(s: string) {
  const t = s.trim().toLowerCase()
  return t.startsWith("http") || /\.[a-z]{2,}(\/|$)/.test(t)
}

function slugify(name: string) {
  return name
    .toLowerCase()
    .replace(/[^a-z0-9\s-]/g, "")
    .trim()
    .replace(/\s+/g, "-")
    .replace(/-+/g, "-")
    .slice(0, 40)
}

export async function POST(req: NextRequest) {
  const auth = await requireAuth(req)
  if (!auth?.tenantId) return NextResponse.json({ error: "Unauthorized" }, { status: 401 })

  const { step, message, data } = await req.json()
  const acc = { ...(data || {}) }

  //  INIT 
  if (step === "init") {
    return NextResponse.json({
      reply: "Hi! I'm your website builder. Answer a few quick questions and I'll have your business website live in minutes.\n\nWhat's the name of your business?",
      nextStep: "ask_desc",
      data: acc,
    })
  }

  //  GOT NAME → ask description 
  if (step === "ask_desc") {
    acc.businessName = message.trim()
    return NextResponse.json({
      reply: `Got it — **${acc.businessName}**.\n\nNow tell me what you do. What do you sell or offer? Who are your customers? What makes you different? A few sentences is enough.`,
      nextStep: "ask_hours",
      data: acc,
    })
  }

  //  GOT DESCRIPTION → ask hours 
  if (step === "ask_hours") {
    acc.description = message.trim()
    return NextResponse.json({
      reply: `Perfect. What are your business hours?\n\nExample: *Mon–Fri 9am–6pm, Sat 10am–4pm, Closed Sunday*`,
      nextStep: "ask_web",
      data: acc,
    })
  }

  //  GOT HOURS → ask for existing website 
  if (step === "ask_web") {
    acc.hours = message.trim()
    return NextResponse.json({
      reply: `Got it. Do you already have a website?\n\n— If **yes**, paste the link and I'll pull your content from it automatically.\n— If **no**, just say "no" and I'll write everything from scratch.`,
      nextStep: "check_web",
      data: acc,
    })
  }

  //  PROCESS WEBSITE ANSWER 
  if (step === "check_web") {
    const raw = message.trim()
    if (looksLikeUrl(raw)) {
      acc.existingUrl = raw
      const scraped = await scrapeUrl(raw)
      if (scraped && scraped.length > 100) {
        acc.scrapedContent = scraped
        return NextResponse.json({
          reply: `Got your existing site — I can see your content.\n\nLast thing: what's your **phone number** and **address**? (These go on your website so customers can reach you.)`,
          nextStep: "ask_contact",
          data: acc,
        })
      } else {
        return NextResponse.json({
          reply: `I tried to reach that URL but couldn't pull the content. No problem — what are your main menu items or services? List them with prices if you have them.\n\nExample:\n• Haircut: $35\n• Color: $75\n• Blowout: $45`,
          nextStep: "ask_menu",
          data: acc,
        })
      }
    } else {
      return NextResponse.json({
        reply: `No problem — I'll build everything from scratch.\n\nWhat are your main menu items, services, or products? List them with prices if you have them.\n\nExample:\n• Margherita Pizza: $12\n• Pepperoni Pizza: $14\n• Caesar Salad: $9`,
        nextStep: "ask_menu",
        data: acc,
      })
    }
  }

  //  GOT MENU/SERVICES (no-website path) → ask contact 
  if (step === "ask_menu") {
    acc.menu = message.trim()
    return NextResponse.json({
      reply: `Got it. Last thing — what's your **phone number** and **address**? This goes on your website so customers can find and contact you.`,
      nextStep: "ask_contact",
      data: acc,
    })
  }

  //  GOT CONTACT → GENERATE WEBSITE 
  if (step === "ask_contact") {
    acc.contact = message.trim()

    const contextParts = [
      `Business Name: ${acc.businessName}`,
      `Description: ${acc.description}`,
      `Hours: ${acc.hours}`,
      `Contact: ${acc.contact}`,
    ]
    if (acc.menu) contextParts.push(`Menu / Services: ${acc.menu}`)
    if (acc.scrapedContent) contextParts.push(`Existing website content (scraped):\n${acc.scrapedContent.slice(0, 2500)}`)

    const msg = await anthropic.messages.create({
      model: "claude-haiku-4-5-20251001",
      max_tokens: 1800,
      messages: [
        {
          role: "user",
          content: `You are a website content generator for local businesses. Based on the info below, generate a complete website JSON.

${contextParts.join("\n")}

Return ONLY valid JSON — no markdown, no code fences, no explanation. Use this exact structure:
{
  "businessName": "exact business name",
  "slug": "url-slug-from-name-lowercase-hyphens-only",
  "tagline": "Short punchy tagline (max 8 words)",
  "heroHeadline": "Main hero headline (max 10 words)",
  "heroSubheadline": "Supporting line that explains what they do (max 15 words)",
  "about": "2-3 warm sentences about the business",
  "cta": "Order Now OR Book an Appointment OR Get a Quote OR Call Us (pick the best fit)",
  "items": [
    { "name": "Item or service name", "price": "$XX or empty string", "desc": "One line description" }
  ],
  "hours": "Formatted hours string",
  "phone": "phone number or empty string",
  "address": "address or empty string",
  "color": "#hex color fitting the business (restaurant=#e05555, salon/spa=#9b6edc, contractor=#4a9edd, landscaping=#50c8a0, grooming=#f59e0b, clinic=#0ea5e9, auto=#e07030, cleaning=#22c55e, other=#6366f1)",
  "businessType": "restaurant|salon|contractor|landscaping|grooming|clinic|auto|cleaning|other"
}

Rules:
- slug: only lowercase letters, numbers, hyphens. Example: "joes-pizza" from "Joe's Pizza"
- items: extract from menu/services text. If none provided, generate 4 realistic examples for this business type
- phone/address: extract from the contact field
- Make the copy warm, specific to this business, and compelling`,
        },
      ],
    })

    const raw = (msg.content[0] as any).text.trim()
    let siteData: any = null
    try {
      siteData = JSON.parse(raw)
    } catch {
      const match = raw.match(/\{[\s\S]*\}/)
      if (match) {
        try { siteData = JSON.parse(match[0]) } catch { /* fall through */ }
      }
    }

    if (!siteData) {
      return NextResponse.json({ error: "Generation failed — please try again" }, { status: 500 })
    }

    // Ensure slug is set and clean
    if (!siteData.slug) siteData.slug = slugify(acc.businessName || "my-business")
    siteData.slug = slugify(siteData.slug || acc.businessName)

    return NextResponse.json({
      reply: `Your website is ready! Preview it below.\n\nHit **Publish** to make it live — you'll get a shareable link instantly.`,
      nextStep: "done",
      data: acc,
      website: siteData,
    })
  }

  return NextResponse.json({ error: "Unknown step" }, { status: 400 })
}
