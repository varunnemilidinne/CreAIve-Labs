import { NextRequest, NextResponse } from "next/server"
import { createClient } from "@supabase/supabase-js"
import { requireAuth } from "@/lib/api-auth"

const supabase = createClient(
  process.env.NEXT_PUBLIC_SUPABASE_URL || "https://placeholder.supabase.co",
  process.env.SUPABASE_SERVICE_ROLE_KEY || "placeholder-key"
)

function sanitizeBucketName(name: string): string {
  return name
    .toLowerCase()
    .replace(/[^a-z0-9-]/g, "-")
    .replace(/-+/g, "-")
    .replace(/^-|-$/g, "")
    .slice(0, 50)
}

async function ensureBucket(bucketName: string): Promise<void> {
  const { data: buckets } = await supabase.storage.listBuckets()
  if (!buckets?.some(b => b.name === bucketName)) {
    await supabase.storage.createBucket(bucketName, { public: true })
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
    const form     = await req.formData()
    const file     = form.get("file")     as File | null
    const tenantId = form.get("tenantId") as string | null

    if (!file || !tenantId) {
      return NextResponse.json({ error: "file and tenantId required" }, { status: 400 })
    }

    if (auth.tenantId && tenantId !== auth.tenantId) {
      return NextResponse.json({ error: "Forbidden" }, { status: 403 })
    }

    // Look up the tenant's business name to use as bucket name
    const { data: tenant } = await supabase.from("tenants").select("name").eq("id", tenantId).single()
    const bucketName = tenant?.name ? sanitizeBucketName(tenant.name) : "social-posts"

    await ensureBucket(bucketName)

    const bytes  = await file.arrayBuffer()
    const buffer = Buffer.from(bytes)
    const path   = `posts/${Date.now()}-${Math.random().toString(36).slice(2)}.jpg`

    const { error } = await supabase.storage
      .from(bucketName)
      .upload(path, buffer, { contentType: "image/jpeg", upsert: false })

    if (error) return NextResponse.json({ error: error.message }, { status: 500 })

    const { data: { publicUrl } } = supabase.storage.from(bucketName).getPublicUrl(path)
    return NextResponse.json({ url: publicUrl })
  } catch (err: any) {
    return NextResponse.json({ error: err.message }, { status: 500 })
  }
}
