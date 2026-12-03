import { pinIdentity, tenantFor, userFor } from "@/lib/api-session"
import { NextRequest, NextResponse } from "next/server"
import { createClient } from "@supabase/supabase-js"
import Retell from "retell-sdk"

const supabase = createClient(
  process.env.NEXT_PUBLIC_SUPABASE_URL || "https://placeholder.supabase.co",
  process.env.SUPABASE_SERVICE_ROLE_KEY || "placeholder-key"
)
const retell = new Retell({ apiKey: process.env.RETELL_API_KEY || "placeholder-key" })

// Always use the Retell phone number as from — must be a number registered in Retell account
const RETELL_FROM_NUMBER = process.env.RETELL_FROM_NUMBER ?? "+15715172805"

export async function POST(req: NextRequest) {
  try {
    const { tenantId, tableNumber, seats } = pinIdentity(req, await req.json())
    if (!tenantId) return NextResponse.json({ error: "Missing tenantId" }, { status: 400 })

    const { data: tenant } = await supabase.from("tenants").select("name").eq("id", tenantId).single()
    const businessName = tenant?.name ?? "The restaurant"

    // Best-fit: largest party that fits the table first, then oldest in queue on tie
    // e.g. 4-seat table frees → party of 4 beats party of 2 even if party of 2 waited longer
    const { data: waiting } = await supabase
      .from("restaurant_waitlist")
      .select("*")
      .eq("tenant_id", tenantId)
      .eq("status", "waiting")
      .lte("party_size", seats)
      .order("party_size", { ascending: false })
      .order("added_at", { ascending: true })
      .limit(1)

    if (!waiting || waiting.length === 0) {
      return NextResponse.json({ notified: false, message: "No one waiting" })
    }

    const customer = waiting[0]

    // Make outbound call via Retell agent
    try {
      const call = await retell.call.createPhoneCall({
        from_number: RETELL_FROM_NUMBER,
        to_number: customer.customer_phone,
        override_agent_id: "agent_9b49950b1c4101dac4ddd91aea",
        retell_llm_dynamic_variables: {
          restaurant_name: businessName,
          table_number: String(tableNumber),
          party_size: String(customer.party_size),
        },
      })
      console.log("Retell call started:", call.call_id)
    } catch (retellErr: any) {
      console.error("Retell call failed:", retellErr)
      const msg = retellErr?.message ?? retellErr?.error?.message ?? JSON.stringify(retellErr)
      return NextResponse.json({ error: `Retell error: ${msg}` }, { status: 500 })
    }

    // Mark as notified
    await supabase.from("restaurant_waitlist")
      .update({
        status: "notified",
        notified_at: new Date().toISOString(),
        table_number: tableNumber,
      })
      .eq("id", customer.id)

    return NextResponse.json({
      notified: true,
      customer_phone: customer.customer_phone,
      party_size: customer.party_size,
    })
  } catch (err: any) {
    return NextResponse.json({ error: err.message }, { status: 500 })
  }
}
