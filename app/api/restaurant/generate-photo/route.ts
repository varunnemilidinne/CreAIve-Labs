import { NextRequest, NextResponse } from "next/server"
import { intelligence } from "@/lib/intelligence"
export const maxDuration = 60

const FAL_API_KEY = process.env.FAL_API_KEY!
const anthropic = intelligence("restaurant.generate-photo")

const STYLE_PROMPTS: Record<string, string> = {
  portrait: "photo taken at 45-degree angle, bright natural daylight, clean simple background, sharp focus on the dish, realistic colors, looks like a genuine restaurant photo, no dramatic effects",
  overhead: "photo taken directly from above, bright even lighting, clean surface, sharp and clear, natural colors, simple and clean composition, realistic everyday look",
  closeup: "close-up photo showing texture and detail, natural bright lighting, sharp focus, realistic colors, no filters, looks like a real photo taken up close",
  lifestyle: "natural candid photo, someone serving or presenting the dish, bright indoor lighting, realistic restaurant or kitchen setting, genuine moment, no staging",
}

const BASE_SUFFIX = "photorealistic, looks like a real photograph, natural lighting, sharp and clear, true-to-life colors, no smoke, no candles, no dramatic dark backgrounds, no moody effects, no AI art style, no watermarks, no text, shot on iPhone or DSLR camera, could be mistaken for a real photo"

async function identifyDish(imageUrl: string): Promise<string> {
  try {
    const res = await anthropic.messages.create({
      model: "claude-haiku-4-5-20251001",
      max_tokens: 120,
      messages: [{
        role: "user",
        content: [
          { type: "image", source: { type: "url", url: imageUrl } as any },
          { type: "text", text: "Describe this food for a professional food photographer to recreate. Include: the dish name, how it is presented/plated (bowl, plate, tray, platter, etc.), key visible ingredients, and any garnish. Be specific and concise — one sentence max. Example: 'fresh fruit platter with watermelon, pineapple, grapes and strawberries arranged on a large serving tray with a whole pineapple centerpiece'." },
        ],
      }],
    })
    return (res.content[0] as any).text?.trim() ?? ""
  } catch {
    return ""
  }
}

export async function POST(req: NextRequest) {
  try {
    const { dish, style = "portrait", imageUrl: inputImageUrl } = await req.json()

    let dishName = dish?.trim() ?? ""
    const stylePrompt = STYLE_PROMPTS[style] ?? STYLE_PROMPTS.portrait
    const imageSize = style === "overhead" ? "square_hd" : "portrait_4_3"

    let res: Response

    if (inputImageUrl && !dishName) {
      // Read the photo with Claude to identify the dish before generating
      dishName = await identifyDish(inputImageUrl)
    }

    if (!dishName) return NextResponse.json({ error: "dish description required" }, { status: 400 })

    // Always use FLUX Pro text-to-image — Claude identifies the dish from the photo,
    // then FLUX generates a brand-new professional food photo of that dish.
    // img2img only tweaks lighting/balance; text-to-image gives genuine studio quality.
    const prompt = `${dishName}, ${stylePrompt}, ${BASE_SUFFIX}`

    res = await fetch("https://fal.run/fal-ai/flux-pro/v1.1", {
      method: "POST",
      headers: {
        "Authorization": `Key ${FAL_API_KEY}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({
        prompt,
        image_size: imageSize,
        num_inference_steps: 30,
        guidance_scale: 3.0,
        num_images: 1,
        safety_tolerance: "2",
      }),
    })

    if (!res.ok) {
      const err = await res.text()
      console.error("FLUX generate error:", err.slice(0, 300))
      return NextResponse.json({ error: "Image generation failed — check FAL_API_KEY and credits" }, { status: 500 })
    }

    const data = await res.json()
    const url = data.images?.[0]?.url
    if (!url) return NextResponse.json({ error: "No image returned" }, { status: 500 })

    return NextResponse.json({ url, dish: dishName })
  } catch (err: any) {
    return NextResponse.json({ error: err.message }, { status: 500 })
  }
}
