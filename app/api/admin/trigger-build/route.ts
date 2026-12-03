import { NextRequest, NextResponse } from "next/server"
import { requireAdmin } from "@/lib/admin-auth"
import { createClient } from "@supabase/supabase-js"

const GITHUB_REPO = "creAIveLabs-Test/DASHBOARD"

// POST /api/admin/trigger-build
// Auth: Supabase JWT in Authorization header — admin role only
export async function POST(req: NextRequest) {
  const auth = await requireAdmin(req)
  if (!auth.ok) return NextResponse.json({ error: auth.error }, { status: auth.status })

  const admin = createClient(
    process.env.NEXT_PUBLIC_SUPABASE_URL || "",
    process.env.SUPABASE_SERVICE_ROLE_KEY || "",
    { auth: { autoRefreshToken: false, persistSession: false } }
  )

  const { buildId } = await req.json()
  if (!buildId) return NextResponse.json({ error: "buildId required" }, { status: 400 })

  const { data: build } = await admin
    .from("business_build_queue")
    .select("id,business_type,business_name,business_description")
    .eq("id", buildId)
    .single()

  if (!build) return NextResponse.json({ error: "Build not found" }, { status: 404 })

  await admin.from("business_build_queue").update({ status: "queued" }).eq("id", buildId)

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
    return NextResponse.json({ error: `GitHub dispatch failed: ${err}` }, { status: 500 })
  }

  return NextResponse.json({ ok: true })
}
