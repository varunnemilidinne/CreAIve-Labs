import { NextRequest, NextResponse } from "next/server"
import { createClient } from "@supabase/supabase-js"

const supabase = createClient(
  process.env.NEXT_PUBLIC_SUPABASE_URL || "https://placeholder.supabase.co",
  process.env.SUPABASE_SERVICE_ROLE_KEY || "placeholder-key",
  { auth: { autoRefreshToken: false, persistSession: false } }
)

// Vercel cron — runs every 5 minutes
// Picks up queued business builds and triggers them immediately
export async function GET(req: NextRequest) {
  const auth = req.headers.get("authorization")
  if (auth !== `Bearer ${process.env.CRON_SECRET}`) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 })
  }

  const { data: queuedBuilds } = await supabase
    .from("business_build_queue")
    .select("id,business_type,business_name,business_description,tenant_id")
    .eq("status", "queued")
    .limit(3)

  if (!queuedBuilds || queuedBuilds.length === 0) {
    return NextResponse.json({ ok: true, triggered: 0 })
  }

  const base = process.env.NEXT_PUBLIC_APP_URL ?? "https://app.creaivelabs.com"

  for (const build of queuedBuilds) {
    fetch(`${base}/api/build-business`, {
      method: "POST",
      headers: { Authorization: `Bearer ${process.env.CRON_SECRET?.replace(/\\n/g, "").trim() ?? ""}`,
        "Content-Type": "application/json",
        "x-build-secret": process.env.CRON_SECRET!,
      },
      body: JSON.stringify({
        buildId: build.id,
        businessType: build.business_type,
        businessName: build.business_name,
        description: build.business_description ?? "",
      }),
    }).catch(() => {})
  }

  return NextResponse.json({ ok: true, triggered: queuedBuilds.length })
}
