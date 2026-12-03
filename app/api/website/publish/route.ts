import { NextRequest, NextResponse } from "next/server"
import { createClient } from "@supabase/supabase-js"
import { requireAuth } from "@/lib/api-auth"

const supabase = createClient(
  process.env.NEXT_PUBLIC_SUPABASE_URL || "https://placeholder.supabase.co",
  process.env.SUPABASE_SERVICE_ROLE_KEY || "placeholder-key"
)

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

  const { siteData } = await req.json()
  if (!siteData) return NextResponse.json({ error: "No site data" }, { status: 400 })

  let slug = slugify(siteData.slug || siteData.businessName || "my-business")

  // Ensure slug uniqueness — check existing, append suffix if taken
  const { data: existing } = await supabase
    .from("tenant_websites")
    .select("slug")
    .eq("slug", slug)
    .neq("tenant_id", auth.tenantId)
    .maybeSingle()

  if (existing) {
    slug = `${slug}-${Math.floor(Math.random() * 900) + 100}`
  }

  const finalData = { ...siteData, slug }

  // Upsert — one website per tenant
  const { error } = await supabase
    .from("tenant_websites")
    .upsert(
      { tenant_id: auth.tenantId, slug, site_data: finalData, published: true, updated_at: new Date().toISOString() },
      { onConflict: "tenant_id" }
    )

  if (error) {
    console.error("publish error:", error)
    return NextResponse.json({ error: error.message }, { status: 500 })
  }

  return NextResponse.json({ slug, url: `/sites/${slug}` })
}

export async function GET(req: NextRequest) {
  const auth = await requireAuth(req)
  if (!auth?.tenantId) return NextResponse.json({ error: "Unauthorized" }, { status: 401 })

  const { data } = await supabase
    .from("tenant_websites")
    .select("slug, site_data, published, updated_at")
    .eq("tenant_id", auth.tenantId)
    .maybeSingle()

  return NextResponse.json({ website: data ?? null })
}
