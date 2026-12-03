import { NextRequest, NextResponse } from "next/server"
import { createClient } from "@supabase/supabase-js"

const supabase = createClient(
  process.env.NEXT_PUBLIC_SUPABASE_URL || "https://placeholder.supabase.co",
  process.env.SUPABASE_SERVICE_ROLE_KEY || "placeholder-key"
)

export async function GET(req: NextRequest) {
  const tenantId = req.nextUrl.searchParams.get("tenantId")
  if (!tenantId) return NextResponse.json({ error: "tenantId required" }, { status: 400 })

  const [{ data: tenant }, { data: items }] = await Promise.all([
    supabase.from("tenants").select("name").eq("id", tenantId).maybeSingle(),
    supabase.from("menu_items").select("id,name,category,price,description").eq("tenant_id", tenantId).eq("active", true).not("sold_out", "eq", true).order("category").order("name"),
  ])

  return NextResponse.json({ restaurantName: tenant?.name ?? "Restaurant", items: items ?? [] })
}
