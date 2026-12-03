import { pinIdentity, tenantFor, userFor } from "@/lib/api-session"
import { NextRequest, NextResponse } from "next/server"
import { createClient } from "@supabase/supabase-js"

const supabase = createClient(
  process.env.NEXT_PUBLIC_SUPABASE_URL || "https://placeholder.supabase.co",
  process.env.SUPABASE_SERVICE_ROLE_KEY || "placeholder-key"
)

export const DEFAULT_SERVICES = [
  { id: "mowing",   label: "Lawn Mowing",          icon: "", active: true, pricing_type: "per_sqft",       rate: 0.025, min_price: 65, custom: false },
  { id: "trimming", label: "Tree & Hedge Trimming", icon: "", active: true, pricing_type: "per_tree_hedge", tree_rate: 175, hedge_rate: 2.5, custom: false },
  { id: "mulching", label: "Mulching",              icon: "", active: true, pricing_type: "per_bed",        bed_rate: 85, rate: 0.015, custom: false },
  { id: "cleanup",  label: "Leaf & Debris Cleanup", icon: "", active: true, pricing_type: "per_sqft",       rate: 0.05, min_price: 75, custom: false },
  { id: "fert",     label: "Fertilization",         icon: "", active: true, pricing_type: "per_sqft",       rate: 0.03, min_price: 55, custom: false },
  { id: "edging",   label: "Driveway Edging",       icon: "", active: true, pricing_type: "flat",           flat_rate: 75, custom: false },
]

export async function GET(req: NextRequest) {
  try {
    const userId = userFor(req, req.nextUrl.searchParams.get("user_id"))
    if (!userId) return NextResponse.json({ services: DEFAULT_SERVICES })

    const { data: profile } = await supabase
      .from("profiles")
      .select("measure_services")
      .eq("id", userId)
      .single()

    const saved = profile?.measure_services
    if (!saved || !Array.isArray(saved) || saved.length === 0) {
      return NextResponse.json({ services: DEFAULT_SERVICES })
    }
    return NextResponse.json({ services: saved })
  } catch {
    return NextResponse.json({ services: DEFAULT_SERVICES })
  }
}

export async function POST(req: NextRequest) {
  try {
    const { user_id, services } = pinIdentity(req, await req.json())
    if (!user_id || !services) return NextResponse.json({ error: "user_id and services required" }, { status: 400 })

    const { error } = await supabase
      .from("profiles")
      .update({ measure_services: services })
      .eq("id", user_id)

    if (error) return NextResponse.json({ error: error.message }, { status: 500 })
    return NextResponse.json({ ok: true })
  } catch (err: any) {
    return NextResponse.json({ error: err.message }, { status: 500 })
  }
}
