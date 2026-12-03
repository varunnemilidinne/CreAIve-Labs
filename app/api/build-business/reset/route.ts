import { NextRequest, NextResponse } from "next/server"
import { createClient } from "@supabase/supabase-js"

const GITHUB_REPO = "creAIveLabs-Test/DASHBOARD"

const supabase = createClient(
  process.env.NEXT_PUBLIC_SUPABASE_URL || "https://placeholder.supabase.co",
  process.env.SUPABASE_SERVICE_ROLE_KEY || "placeholder-key",
  { auth: { autoRefreshToken: false, persistSession: false } }
)

// POST /api/build-business/reset
// Body: { tenant_id }
// Auth: logged-in user must own the tenant
export async function POST(req: NextRequest) {
  const token = req.headers.get("authorization")?.replace("Bearer ", "")
  if (!token) return NextResponse.json({ error: "Unauthorized" }, { status: 401 })

  const { data: { user } } = await supabase.auth.getUser(token)
  if (!user) return NextResponse.json({ error: "Unauthorized" }, { status: 401 })

  const { tenant_id } = await req.json()
  if (!tenant_id) return NextResponse.json({ error: "tenant_id required" }, { status: 400 })

  // Verify the user owns this tenant
  const { data: profile } = await supabase
    .from("profiles")
    .select("tenant_id, role")
    .eq("id", user.id)
    .single()

  const isAdmin = profile?.role === "admin"
  if (!isAdmin && profile?.tenant_id !== tenant_id) {
    return NextResponse.json({ error: "Forbidden" }, { status: 403 })
  }

  // Get the latest build for this tenant
  const { data: build } = await supabase
    .from("business_build_queue")
    .select("id, business_type, business_name, business_description, status")
    .eq("tenant_id", tenant_id)
    .order("created_at", { ascending: false })
    .limit(1)
    .single()

  if (!build) return NextResponse.json({ error: "No build found for this tenant" }, { status: 404 })

  // Reset status to queued
  await supabase
    .from("business_build_queue")
    .update({ status: "queued", built_at: null, dashboard_url: null })
    .eq("id", build.id)

  // Re-dispatch GitHub Actions
  const res = await fetch(`https://api.github.com/repos/${GITHUB_REPO}/dispatches`, {
    method: "POST",
    headers: {
      "Authorization": `token ${process.env.GITHUB_ACCESS_TOKEN}`,
      "Accept": "application/vnd.github.v3+json",
      "Content-Type": "application/json",
    },
    body: JSON.stringify({
      event_type: "build-business",
      client_payload: {
        buildId: build.id,
        businessType: build.business_type,
        businessName: build.business_name,
        description: build.business_description ?? "",
      },
    }),
  })

  if (!res.ok) {
    const err = await res.text()
    await supabase
      .from("business_build_queue")
      .update({ status: "failed" })
      .eq("id", build.id)
    return NextResponse.json({ error: `GitHub dispatch failed: ${err}` }, { status: 500 })
  }

  return NextResponse.json({ ok: true, buildId: build.id })
}
