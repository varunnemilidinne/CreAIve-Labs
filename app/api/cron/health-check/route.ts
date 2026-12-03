import { NextRequest, NextResponse } from "next/server"
import { createClient } from "@supabase/supabase-js"
import twilio from "twilio"

const supabase = createClient(
  process.env.NEXT_PUBLIC_SUPABASE_URL || "https://placeholder.supabase.co",
  process.env.SUPABASE_SERVICE_ROLE_KEY || "placeholder-key"
)

// 
// ADD NEW AGENT CHECKS HERE.
// Each check returns { ok: boolean, detail: string }
// Anything with ok: false triggers an SMS alert.
// 
async function runChecks() {
  const results: { name: string; ok: boolean; detail: string }[] = []

  // Check 1 — Supabase DB reachable
  try {
    const { error } = await supabase.from("tenants").select("id", { count: "exact", head: true })
    results.push(error
      ? { name: "Database", ok: false, detail: error.message }
      : { name: "Database", ok: true, detail: "OK" }
    )
  } catch (e: any) {
    results.push({ name: "Database", ok: false, detail: e.message })
  }

  // Check 2 — Retell API reachable
  try {
    const key = process.env.RETELL_API_KEY?.trim()
    const res = await fetch("https://api.retellai.com/list-agents", {
      method: "GET",
      headers: { Authorization: `Bearer ${key}` },
      signal: AbortSignal.timeout(5000),
    })
    results.push(res.ok
      ? { name: "Retell API", ok: true, detail: "OK" }
      : { name: "Retell API", ok: false, detail: `HTTP ${res.status}` }
    )
  } catch (e: any) {
    results.push({ name: "Retell API", ok: false, detail: e.message })
  }

  // Check 3 — Every AI-enabled tenant has a phone number
  try {
    const { data } = await supabase
      .from("tenant_settings")
      .select("tenant_id, tenants!inner(name, phone)")
      .eq("feature_ai_calls", true)
    const missing = (data ?? []).filter((r: any) => !r.tenants?.phone)
    results.push(missing.length === 0
      ? { name: "AI tenants have phone", ok: true, detail: "All assigned" }
      : { name: "AI tenants have phone", ok: false, detail: `Missing: ${missing.map((r: any) => r.tenants?.name ?? r.tenant_id).join(", ")}` }
    )
  } catch (e: any) {
    results.push({ name: "AI tenants have phone", ok: false, detail: e.message })
  }

  // Check 4 — No calls have been received in 48h for AI-active tenants (possible agent down)
  try {
    const cutoff = new Date(Date.now() - 48 * 60 * 60 * 1000).toISOString()
    const { data: activeSettings } = await supabase
      .from("tenant_settings")
      .select("tenant_id, tenants!inner(name, phone)")
      .eq("feature_ai_calls", true)
      .not("tenants.phone", "is", null)

    const silent: string[] = []
    for (const s of activeSettings ?? []) {
      const { count } = await supabase
        .from("call_logs")
        .select("id", { count: "exact", head: true })
        .eq("tenant_id", s.tenant_id)
        .gte("created_at", cutoff)
      if ((count ?? 0) === 0) silent.push((s as any).tenants?.name ?? s.tenant_id)
    }
    results.push(silent.length === 0
      ? { name: "Call activity (48h)", ok: true, detail: "All active tenants have recent calls" }
      : { name: "Call activity (48h)", ok: false, detail: `No calls in 48h: ${silent.join(", ")}` }
    )
  } catch (e: any) {
    results.push({ name: "Call activity (48h)", ok: false, detail: e.message })
  }

  //  ADD MORE CHECKS ABOVE THIS LINE 
  // Example new check:
  // results.push(await checkSomething())

  return results
}
// 

async function sendAlert(message: string) {
  // Reads alert phone from the admin profile in the database — no env var needed.
  // To set it: update your phone number in your admin profile.
  const { data: adminProfile } = await supabase
    .from("profiles")
    .select("phone")
    .eq("role", "admin")
    .not("phone", "is", null)
    .limit(1)
    .maybeSingle()

  const alertPhone = adminProfile?.phone?.trim()
  const fromPhone = process.env.TWILIO_PHONE_NUMBER?.trim()
  if (!alertPhone || !fromPhone) return

  const client = twilio(process.env.TWILIO_ACCOUNT_SID || "ACplaceholder000000000000000000000", process.env.TWILIO_AUTH_TOKEN || "placeholder-token")
  await client.messages.create({ body: message, from: fromPhone, to: alertPhone })
}

export async function GET(req: NextRequest) {
  if (req.headers.get("authorization") !== `Bearer ${process.env.CRON_SECRET}`) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 })
  }

  const results = await runChecks()
  const failures = results.filter((r) => !r.ok)

  if (failures.length > 0) {
    const lines = failures.map((f) => `• ${f.name}: ${f.detail}`).join("\n")
    await sendAlert(` CreAIveLabs Health Alert\n\n${lines}\n\n${new Date().toUTCString()}`)
  }

  return NextResponse.json({
    checked: results.length,
    passed: results.filter((r) => r.ok).length,
    failed: failures.length,
    results,
    alerted: failures.length > 0,
    ts: new Date().toISOString(),
  })
}
