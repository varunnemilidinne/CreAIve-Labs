import { NextRequest, NextResponse } from "next/server"
import { isPlatformAdmin, tenantFor } from "@/lib/api-session"
import { createClient } from "@supabase/supabase-js"
import sharp from "sharp"

export const maxDuration = 60

const FAL_API_KEY = process.env.FAL_API_KEY!
const supabase = createClient(
  process.env.NEXT_PUBLIC_SUPABASE_URL || "https://placeholder.supabase.co",
  process.env.SUPABASE_SERVICE_ROLE_KEY || "placeholder-key"
)

function fromOurStorage(url: string): boolean {
  try {
    const u = new URL(url)
    const ours = new URL(process.env.NEXT_PUBLIC_SUPABASE_URL || "https://placeholder.supabase.co")
    return u.protocol === "https:" && u.host === ours.host && u.pathname.startsWith("/storage/v1/object/")
  } catch {
    return false
  }
}

async function fetchBuffer(url: string): Promise<Buffer> {
  const res = await fetch(url)
  if (!res.ok) throw new Error(`Failed to fetch image: ${res.status}`)
  return Buffer.from(await res.arrayBuffer())
}

// AI enhancement via fal.ai Clarity Upscaler
// Low creativity + high resemblance = sharpens and improves the real photo
// without regenerating or changing the subject
async function aiEnhance(imageUrl: string): Promise<Buffer | null> {
  try {
    const res = await fetch("https://fal.run/fal-ai/clarity-upscaler", {
      method: "POST",
      headers: {
        "Authorization": `Key ${FAL_API_KEY}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({
        image_url: imageUrl,
        upscale_factor: 2,
        creativity: 0.35,
        resemblance: 0.9,
        prompt: "professional food photo, crisp sharp textures, vibrant natural colors, bright clean lighting, high detail, realistic",
        negative_prompt: "blurry, grainy, noisy, overexposed, washed out, dark, dull, artificial, cartoon, painting, AI art, watermark",
        num_inference_steps: 25,
      }),
    })
    if (!res.ok) {
      console.error("Clarity Upscaler error:", (await res.text()).slice(0, 200))
      return null
    }
    const data = await res.json()
    const url = data.image?.url
    if (!url) return null
    return fetchBuffer(url)
  } catch (err: any) {
    console.error("AI enhance failed:", err?.message)
    return null
  }
}

// Sharp fallback — used if fal.ai is unavailable
async function sharpEnhance(imageUrl: string): Promise<Buffer | null> {
  try {
    const origBuf = await fetchBuffer(imageUrl)
    const { width: w, height: h } = await sharp(origBuf).metadata()
    const graded = await sharp(origBuf)
      .recomb([[1.02, 0.00, 0.00], [0.00, 1.00, 0.00], [0.00, 0.00, 0.95]])
      .linear(1.04, 5)
      .modulate({ brightness: 1.03, saturation: 1.10 })
      .sharpen({ sigma: 0.8, m1: 1.5, m2: 0.5, x1: 2.5, y2: 10, y3: 20 })
      .toBuffer()

    const vigData = new Uint8Array(w! * h! * 4)
    for (let y = 0; y < h!; y++) {
      for (let x = 0; x < w!; x++) {
        const nx = (x / w!) * 2 - 1
        const ny = (y / h!) * 2 - 1
        const dist = Math.sqrt(nx * nx + ny * ny)
        const t = Math.max(0, (dist - 0.85) / 0.55)
        vigData[(y * w! + x) * 4 + 3] = Math.round(Math.pow(t, 2) * 80)
      }
    }
    const vignette = await sharp(Buffer.from(vigData.buffer), {
      raw: { width: w!, height: h!, channels: 4 },
    }).png().toBuffer()

    return sharp(graded)
      .composite([{ input: vignette, blend: "over" }])
      .jpeg({ quality: 93 })
      .toBuffer()
  } catch {
    return null
  }
}

export async function POST(req: NextRequest) {
  try {
    const { photoId, photoUrl, imageUrl } = await req.json()
    const url = photoUrl ?? imageUrl
    if (!url) return NextResponse.json({ error: "imageUrl required" }, { status: 400 })
    if (!fromOurStorage(url)) return NextResponse.json({ error: "Image must come from this app's storage" }, { status: 400 })
    if (photoId && !isPlatformAdmin(req)) {
      const { data: row } = await supabase.from("crew_photo_submissions").select("*").eq("id", photoId).maybeSingle()
      if (!row) return NextResponse.json({ error: "Photo not found" }, { status: 404 })
      if ("tenant_id" in row && row.tenant_id !== tenantFor(req)) return NextResponse.json({ error: "Forbidden" }, { status: 403 })
    }

    // Try AI enhancement first, fall back to sharp
    let buffer = await aiEnhance(url)
    if (!buffer) buffer = await sharpEnhance(url)
    if (!buffer) return NextResponse.json({ error: "Enhancement failed" }, { status: 500 })

    if (photoId) {
      const bucket = "restaurant-photos"
      const { data: buckets } = await supabase.storage.listBuckets()
      if (!buckets?.some(b => b.name === bucket)) {
        await supabase.storage.createBucket(bucket, { public: true })
      }
      const fileName = `enhanced/enhanced-${Date.now()}.jpg`
      await supabase.storage.from(bucket).upload(fileName, buffer, { contentType: "image/jpeg", upsert: true })
      const { data: { publicUrl } } = supabase.storage.from(bucket).getPublicUrl(fileName)
      await supabase.from("crew_photo_submissions").update({ enhanced_url: publicUrl }).eq("id", photoId)
      return NextResponse.json({ enhanced_url: publicUrl })
    }

    return new NextResponse(buffer as unknown as BodyInit, {
      status: 200,
      headers: {
        "Content-Type": "image/jpeg",
        "Content-Length": buffer.length.toString(),
        "Cache-Control": "no-store",
      },
    })
  } catch (err: any) {
    return NextResponse.json({ error: err.message }, { status: 500 })
  }
}
