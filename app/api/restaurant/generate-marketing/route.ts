import { NextRequest, NextResponse } from "next/server"
import { intelligence } from "@/lib/intelligence"
import { friendlyAIError } from "@/lib/ai-error"

export const maxDuration = 60

const anthropic = intelligence("restaurant.generate-marketing")

export async function POST(req: NextRequest) {
  try {
    const body = await req.json()
    const { type, restaurantName } = body

    if (type === "daily_special") {
      const { dishName, description, price, cuisine } = body

      const res = await anthropic.messages.create({
        model: "claude-haiku-4-5-20251001",
        max_tokens: 500,
        messages: [{
          role: "user",
          content: `You are a restaurant marketing expert. Generate two things for a daily special social media post.

Restaurant: ${restaurantName || "our restaurant"}
Dish: ${dishName}
${description ? `Description: ${description}` : ""}
${price ? `Price: ${price}` : ""}
${cuisine ? `Cuisine: ${cuisine}` : ""}

Respond with valid JSON only (no markdown):
{
  "post": "A full social media post (3-4 sentences, enthusiastic, includes price if provided, ends with 3-4 hashtags)",
  "caption": "A shorter Instagram caption version (1-2 sentences + 3 hashtags)"
}`
        }]
      })

      const raw = (res.content[0] as any).text?.trim()
      try {
        const cleaned = raw.replace(/^```(?:json)?\s*/i, "").replace(/\s*```$/, "").trim()
        const parsed = JSON.parse(cleaned)
        return NextResponse.json(parsed)
      } catch {
        return NextResponse.json({ post: raw, caption: raw })
      }
    }

    if (type === "sms_promo") {
      const { promoType, offer, expiresIn } = body

      const res = await anthropic.messages.create({
        model: "claude-haiku-4-5-20251001",
        max_tokens: 200,
        messages: [{
          role: "user",
          content: `Write a short, compelling SMS marketing message for a restaurant.

Restaurant: ${restaurantName || "our restaurant"}
Promo type: ${promoType || "Special offer"}
Offer: ${offer}
${expiresIn ? `Expires: ${expiresIn}` : ""}

Requirements:
- Under 160 characters (one SMS)
- Friendly and urgent
- Include restaurant name
- No emojis
- Do not include quotes around the message`
        }]
      })

      const message = (res.content[0] as any).text?.trim()
      return NextResponse.json({ message })
    }

    if (type === "happy_hour") {
      const { startTime, endTime, deals } = body

      const res = await anthropic.messages.create({
        model: "claude-haiku-4-5-20251001",
        max_tokens: 300,
        messages: [{
          role: "user",
          content: `Write a fun, energetic social media post for a restaurant's happy hour.

Restaurant: ${restaurantName || "our restaurant"}
Time: ${startTime} – ${endTime}
Deals: ${deals}

Requirements:
- 2-3 sentences, fun and inviting
- Clearly mention the time window and key deals
- End with 3-4 hashtags like #happyhour #drinks #restaurant
- Under 150 words
- No quotes around the post, just write it directly`
        }]
      })

      const post = (res.content[0] as any).text?.trim()
      return NextResponse.json({ post })
    }

    return NextResponse.json({ error: "Unknown type" }, { status: 400 })
  } catch (err: any) {
    return NextResponse.json({ error: friendlyAIError(err) }, { status: 500 })
  }
}
