import { NextRequest, NextResponse } from "next/server"
import { createClient } from "@supabase/supabase-js"
import { requireAuth } from "@/lib/api-auth"

const supabase = createClient(
  process.env.NEXT_PUBLIC_SUPABASE_URL || "https://placeholder.supabase.co",
  process.env.SUPABASE_SERVICE_ROLE_KEY || "placeholder-key"
)

export async function POST(req: NextRequest) {
  const auth = await requireAuth(req)
  if (!auth || !auth.tenantId) return NextResponse.json({ error: "Unauthorized" }, { status: 401 })

  const { tenantId, photoUrls, caption, platforms, scheduledAt } = await req.json()
  if (!photoUrls?.length || !caption) {
    return NextResponse.json({ error: "photoUrls and caption required" }, { status: 400 })
  }

  // Always use the authenticated user's tenant, ignore any tenantId in the body
  const { data, error } = await supabase.from("scheduled_posts").insert({
    tenant_id: auth.tenantId,
    photo_urls: photoUrls,
    caption,
    platforms: platforms ?? ["instagram", "facebook"],
    scheduled_at: scheduledAt ?? new Date().toISOString(),
    status: "pending",
  }).select().single()

  if (error) return NextResponse.json({ error: error.message }, { status: 500 })
  return NextResponse.json({ scheduled: true, post: data })
}

export async function GET(req: NextRequest) {
  const auth = await requireAuth(req)
  if (!auth || !auth.tenantId) return NextResponse.json({ error: "Unauthorized" }, { status: 401 })

  const { data } = await supabase.from("scheduled_posts").select("*")
    .eq("tenant_id", auth.tenantId).order("scheduled_at", { ascending: false }).limit(30)
  return NextResponse.json({ posts: data ?? [] })
}
