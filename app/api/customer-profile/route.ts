import { NextRequest, NextResponse } from "next/server"
import { createClient } from "@supabase/supabase-js"

const supabase = createClient(
  process.env.NEXT_PUBLIC_SUPABASE_URL || "https://placeholder.supabase.co",
  process.env.SUPABASE_SERVICE_ROLE_KEY || "placeholder-key"
)

// Called by Retell agent at the start of each call to look up customer history
export async function POST(req: NextRequest) {
  try {
    const secret = req.headers.get("x-retell-secret")
    if (process.env.RETELL_TOOL_SECRET && secret !== process.env.RETELL_TOOL_SECRET) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 })
    }

    const body = await req.json()
    const customerPhone: string = body.customer_phone ?? body.from_number ?? ""
    const toNumber: string = body.to_number ?? ""

    if (!customerPhone) {
      return NextResponse.json({ found: false, summary: "New customer — no previous history." })
    }

    // Resolve tenant from the shop's phone number (normalize +1 variants)
    function normalizePhone(p: string) {
      const d = p.replace(/\D/g, "")
      if (d.length === 11 && d.startsWith("1")) return `+${d}`
      if (d.length === 10) return `+1${d}`
      return `+${d}`
    }
    let tenantId: string | null = null
    if (toNumber) {
      const normalized = normalizePhone(toNumber)
      const { data: tenant } = await supabase.from("tenants").select("id")
        .or(`phone.eq.${toNumber},phone.eq.${normalized}`).limit(1).maybeSingle()
      tenantId = tenant?.id ?? null
    }

    let query = supabase.from("customer_profiles").select("*").eq("phone", customerPhone)
    if (tenantId) query = query.eq("tenant_id", tenantId)
    const { data: profile } = await query.maybeSingle()

    if (!profile) {
      return NextResponse.json({ found: false, summary: "New customer — no previous history." })
    }

    const pets: any[] = profile.pets ?? []
    const petLines = pets
      .filter((p: any) => p.name)
      .map((p: any) => {
        let line = p.name
        if (p.breed) line += ` (${p.breed})`
        if (p.notes) line += ` — ${p.notes}`
        return line
      })
      .join("; ")

    const visits = profile.visit_count ?? 1
    const parts: string[] = []
    parts.push(`Returning customer — ${visits} call${visits === 1 ? "" : "s"}.`)
    if (profile.name) parts.push(`Name: ${profile.name}.`)
    if (petLines) parts.push(`Pets: ${petLines}.`)
    if (profile.last_service) parts.push(`Last service: ${profile.last_service}.`)
    if (profile.last_call_date) parts.push(`Last call: ${profile.last_call_date}.`)
    if (profile.preferences) parts.push(`Preferences: ${profile.preferences}.`)
    if (profile.notes) parts.push(`Notes: ${profile.notes}.`)

    return NextResponse.json({ found: true, summary: parts.join(" ") })
  } catch (err: any) {
    return NextResponse.json({ found: false, summary: "Could not retrieve customer history." })
  }
}
