import { NextRequest, NextResponse } from "next/server"
import { createClient } from "@supabase/supabase-js"
import { requireAuth } from "@/lib/api-auth"

const supabaseAdmin = createClient(
  process.env.NEXT_PUBLIC_SUPABASE_URL || "https://placeholder.supabase.co",
  process.env.SUPABASE_SERVICE_ROLE_KEY || "placeholder-key",
  { auth: { autoRefreshToken: false, persistSession: false } }
)

const BUCKET = "restaurants"

async function ensureBucket(): Promise<void> {
  const { data: buckets } = await supabaseAdmin.storage.listBuckets()
  if (!buckets?.some(b => b.name === BUCKET)) {
    await supabaseAdmin.storage.createBucket(BUCKET, { public: true })
  }
}

export async function POST(req: NextRequest) {
  try {
    const auth = await requireAuth(req)
    if (!auth) return NextResponse.json({ error: "Unauthorized" }, { status: 401 })

    const ct = req.headers.get("content-type") ?? ""
    if (!ct.includes("multipart/form-data") && !ct.includes("application/x-www-form-urlencoded")) {
      return NextResponse.json({ error: "Expected multipart/form-data" }, { status: 400 })
    }
    const formData = await req.formData()
    const file = formData.get("file") as File
    if (!file) return NextResponse.json({ error: "No file provided" }, { status: 400 })

    const tenantId = (formData.get("tenantId") as string | null) ?? auth.tenantId
    if (formData.get("tenantId") && auth.tenantId && formData.get("tenantId") !== auth.tenantId) {
      return NextResponse.json({ error: "Forbidden" }, { status: 403 })
    }
    const ts = Date.now()
    const isVideo = file.type.startsWith("video/")
    const ext = isVideo ? (file.name.split(".").pop() ?? "mp4") : "jpg"
    const folder = tenantId ? `${tenantId}` : "uncategorized"
    const path = `${folder}/${ts}.${ext}`

    const buffer = Buffer.from(await file.arrayBuffer())

    await ensureBucket()

    const { error } = await supabaseAdmin.storage
      .from(BUCKET)
      .upload(path, buffer, { contentType: file.type, upsert: true })

    if (error) throw new Error(error.message)

    const { data } = supabaseAdmin.storage.from(BUCKET).getPublicUrl(path)
    return NextResponse.json({ url: data.publicUrl })
  } catch (err: any) {
    return NextResponse.json({ error: err.message }, { status: 500 })
  }
}
