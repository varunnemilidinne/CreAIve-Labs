import { NextRequest, NextResponse } from "next/server"
import { intelligence } from "@/lib/intelligence"
import { friendlyAIError } from "@/lib/ai-error"

export const maxDuration = 60

const anthropic = intelligence("restaurant.generate-caption")

export async function POST(req: NextRequest) {
  try {
    const body = await req.json()
    const mediaType = body.mediaType || "image/jpeg"

    // Support both single imageBase64 (legacy) and images array (multi-photo)
    const imageList: string[] = body.images ?? (body.imageBase64 ? [body.imageBase64] : [])

    const content: any[] = []

    for (const data of imageList) {
      content.push({
        type: "image",
        source: { type: "base64", media_type: mediaType, data },
      })
    }

    const multiNote = imageList.length > 1
      ? `There are ${imageList.length} photos for this post — write one caption that covers what you see across all of them.`
      : ""

    content.push({
      type: "text",
      text: `Write an Instagram caption for this restaurant post. Look at the photo${imageList.length > 1 ? "s" : ""} and describe what you actually see — food, drinks, atmosphere, people eating, kitchen action, whatever is there. ${multiNote}

Sound like a real person who works or eats there — casual, honest, not a marketing department.

Rules:
- 1-3 short sentences based on what's actually in the photo${imageList.length > 1 ? "s" : ""}.
- No clichés: "mouthwatering" "indulge" "treat yourself" "foodie heaven" "culinary journey".
- Pick one specific sensory detail that feels real.
- 2-3 hashtags only, lowercase. Relevant to what's in the image${imageList.length > 1 ? "s" : ""}.
- No emojis unless one actually fits (max 1).
- Do NOT start with "Craving" or "Indulge" or "Come in and".
- Just write the caption. No quotes, no explanation.`,
    })

    const res = await anthropic.messages.create({
      model: "claude-haiku-4-5-20251001",
      max_tokens: 300,
      messages: [{ role: "user", content }],
    })

    const caption = (res.content[0] as any).text?.trim()
    return NextResponse.json({ caption })
  } catch (err: any) {
    return NextResponse.json({ error: friendlyAIError(err) }, { status: 500 })
  }
}
