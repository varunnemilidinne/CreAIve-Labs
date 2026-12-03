import { NextRequest, NextResponse } from "next/server"
import { createClient } from "@supabase/supabase-js"
import { requireAuth } from "@/lib/api-auth"

const supabase = createClient(
  process.env.NEXT_PUBLIC_SUPABASE_URL || "https://placeholder.supabase.co",
  process.env.SUPABASE_SERVICE_ROLE_KEY || "placeholder-key"
)

export async function POST(req: NextRequest) {
  const auth = await requireAuth(req)
  if (!auth) return NextResponse.json({ error: "Unauthorized" }, { status: 401 })
  if (!auth.tenantId) return NextResponse.json({ error: "Unauthorized" }, { status: 401 })

  const { id } = await req.json()
  if (!id) return NextResponse.json({ error: "id required" }, { status: 400 })

  await supabase.from("sms_campaigns")
    .update({ status: "cancelled" })
    .eq("id", id)
    .eq("tenant_id", auth.tenantId)
    .in("status", ["pending", "active"])

  return NextResponse.json({ cancelled: true })
}
