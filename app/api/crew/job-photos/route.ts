import { NextRequest, NextResponse } from "next/server"
import { isPlatformAdmin, tenantFor } from "@/lib/api-session"
import { createClient } from "@supabase/supabase-js"

const supabase = createClient(
  process.env.NEXT_PUBLIC_SUPABASE_URL || "https://placeholder.supabase.co",
  process.env.SUPABASE_SERVICE_ROLE_KEY || "placeholder-key"
)

// GET /api/crew/job-photos?jobId=...
export async function GET(req: NextRequest) {
  const jobId = req.nextUrl.searchParams.get("jobId")
  if (!jobId) return NextResponse.json({ error: "jobId required" }, { status: 400 })

  let q = supabase.from("job_photos").select("*").eq("job_id", jobId)
  if (!isPlatformAdmin(req)) {
    const tenant = tenantFor(req)
    if (!tenant) return NextResponse.json({ error: "Sign in required" }, { status: 401 })
    q = q.eq("tenant_id", tenant)
  }
  const { data, error } = await q.order("created_at", { ascending: true })

  if (error) return NextResponse.json({ error: error.message }, { status: 400 })
  return NextResponse.json({ photos: data ?? [] })
}

// POST /api/crew/job-photos — multipart: file + jobId + type (before|after) + tenantId
export async function POST(req: NextRequest) {
  try {
    const token = req.headers.get("authorization")?.replace("Bearer ", "")
    if (!token) return NextResponse.json({ error: "Unauthorized" }, { status: 401 })

    const { data: { user } } = await supabase.auth.getUser(token)
    if (!user) return NextResponse.json({ error: "Unauthorized" }, { status: 401 })

    const form = await req.formData()
    const file     = form.get("file")     as File | null
    const jobId    = form.get("jobId")    as string | null
    const type     = form.get("type")     as string | null  // "before" | "after"
    const tenantId = tenantFor(req, form.get("tenantId") as string | null)
    if (!tenantId) return NextResponse.json({ error: "Sign in required" }, { status: 401 })

    if (!file || !jobId || !type) {
      return NextResponse.json({ error: "file, jobId, and type required" }, { status: 400 })
    }

    const bytes  = await file.arrayBuffer()
    const buffer = Buffer.from(bytes)
    const ext    = file.type.includes("png") ? "png" : "jpg"
    const path   = `job-photos/${tenantId ?? "shared"}/${jobId}/${type}-${Date.now()}.${ext}`

    // Ensure bucket exists
    const { data: buckets } = await supabase.storage.listBuckets()
    if (!buckets?.some(b => b.name === "social-posts")) {
      await supabase.storage.createBucket("social-posts", { public: true })
    }

    const { error: uploadErr } = await supabase.storage
      .from("social-posts")
      .upload(path, buffer, { contentType: file.type, upsert: true })

    if (uploadErr) return NextResponse.json({ error: uploadErr.message }, { status: 500 })

    const { data: { publicUrl } } = supabase.storage.from("social-posts").getPublicUrl(path)

    // Delete any existing photo of the same type for this job (only keep latest)
    await supabase.from("job_photos").delete().eq("job_id", jobId).eq("type", type).eq("tenant_id", tenantId)

    const { data: photo, error: dbErr } = await supabase
      .from("job_photos")
      .insert([{ job_id: jobId, tenant_id: tenantId, uploaded_by: user.id, type, url: publicUrl }])
      .select()
      .single()

    if (dbErr) return NextResponse.json({ error: dbErr.message }, { status: 400 })
    return NextResponse.json({ photo })
  } catch (err: any) {
    return NextResponse.json({ error: err.message }, { status: 500 })
  }
}
