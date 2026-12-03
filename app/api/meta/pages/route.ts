import { NextRequest, NextResponse } from "next/server"
import { createClient } from "@supabase/supabase-js"
import { requireAuth } from "@/lib/api-auth"

const supabase = createClient(
  process.env.NEXT_PUBLIC_SUPABASE_URL || "https://placeholder.supabase.co",
  process.env.SUPABASE_SERVICE_ROLE_KEY || "placeholder-key"
)

export async function GET(req: NextRequest) {
  const auth = await requireAuth(req)
  if (!auth?.tenantId) return NextResponse.json({ error: "Unauthorized" }, { status: 401 })

  const { data } = await supabase.from("tenants")
    .select("meta_access_token")
    .eq("id", auth.tenantId).single()

  if (!data?.meta_access_token) return NextResponse.json({ pages: [] })

  const res = await fetch(
    `https://graph.facebook.com/v19.0/me/accounts?fields=id,name&access_token=${data.meta_access_token}`
  )
  const json = await res.json()
  if (json.error) return NextResponse.json({ pages: [] })

  return NextResponse.json({ pages: json.data ?? [] })
}
