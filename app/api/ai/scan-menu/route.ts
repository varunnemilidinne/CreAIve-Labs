import { NextRequest, NextResponse } from "next/server"
import { intelligence } from "@/lib/intelligence"
const anthropic = intelligence("ai.scan-menu")

// Fields returned per business type
const MENU_TYPES = ["restaurant", "foodtruck"]
const CATEGORIES_HINT = "Appetizer, Main, Side, Drink, Dessert, Specials, Other"

export async function POST(req: NextRequest) {
  try {
    const { imageBase64, mimeType, businessType } = await req.json()

    if (!imageBase64 || !mimeType || !businessType) {
      return NextResponse.json({ error: "Missing imageBase64, mimeType, or businessType" }, { status: 400 })
    }

    const isMenu = MENU_TYPES.includes(businessType)

    const systemPrompt = isMenu
      ? `You extract menu items from photos of menus, menu boards, or menu cards.
Return ONLY valid JSON — no markdown, no explanation.
Format: { "items": [ { "name": "...", "category": "...", "price": number_or_null, "description": "..." }, ... ] }
- category must be one of: ${CATEGORIES_HINT}
- price is a number (e.g. 12.99) or null if not visible
- description is a short sentence or "" if not on the menu
- Extract EVERY item you can read — be thorough`
      : `You extract services and prices from photos of service menus, price lists, service boards, or brochures.
Return ONLY valid JSON — no markdown, no explanation.
Format: { "items": [ { "name": "...", "price": number_or_null, "duration_mins": number_or_null, "description": "..." }, ... ] }
- price is a number (e.g. 85.00) or null if not visible
- duration_mins is a number (e.g. 60) or null if not visible
- description is a short sentence or ""
- Extract EVERY service you can read — be thorough`

    const response = await anthropic.messages.create({
      model: "claude-sonnet-4-6",
      max_tokens: 2000,
      system: systemPrompt,
      messages: [{
        role: "user",
        content: [
          {
            type: "image",
            source: {
              type: "base64",
              media_type: mimeType as "image/jpeg" | "image/png" | "image/gif" | "image/webp",
              data: imageBase64,
            },
          },
          {
            type: "text",
            text: `This is a ${businessType} business. Extract all items visible in this image.`,
          },
        ],
      }],
    })

    const raw = (response.content[0] as any).text.trim()
    let parsed: { items: any[] }
    try {
      parsed = JSON.parse(raw.replace(/```json\n?|\n?```/g, ""))
    } catch {
      return NextResponse.json({ error: "Could not parse AI response", raw }, { status: 422 })
    }

    return NextResponse.json({ items: parsed.items ?? [] })
  } catch (err: any) {
    return NextResponse.json({ error: err.message }, { status: 500 })
  }
}
