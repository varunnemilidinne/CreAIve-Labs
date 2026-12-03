import { NextRequest, NextResponse } from "next/server"
import { createClient } from "@supabase/supabase-js"
import twilio from "twilio"
import { recordEvent } from "@/lib/ops-events"

const supabase = createClient(
  process.env.NEXT_PUBLIC_SUPABASE_URL || "https://placeholder.supabase.co",
  process.env.SUPABASE_SERVICE_ROLE_KEY || "placeholder-key",
  { auth: { autoRefreshToken: false, persistSession: false } }
)

const STOP_WORDS  = new Set(["stop", "unsubscribe", "cancel", "end", "quit", "optout", "opt out", "opt-out"])
const START_WORDS = new Set(["start", "unstop", "yes"])

const TWIML_EMPTY = `<?xml version="1.0" encoding="UTF-8"?><Response></Response>`

// Twilio signs every webhook with the account auth token over the exact URL it called plus the form fields.
function twilioSignatureOk(req: NextRequest, params: Record<string, string>): boolean {
  const token = (process.env.TWILIO_AUTH_TOKEN ?? "").replace(/\\n/g, "").trim()
  const signature = req.headers.get("x-twilio-signature") ?? ""
  if (!token || !signature) return false
  const app = (process.env.NEXT_PUBLIC_APP_URL ?? "").replace(/\\n/g, "").trim().replace(/\/$/, "")
  const urls = new Set([req.url, `https://${req.headers.get("host")}${req.nextUrl.pathname}${req.nextUrl.search}`, app ? `${app}${req.nextUrl.pathname}${req.nextUrl.search}` : ""])
  return [...urls].some((u) => u && twilio.validateRequest(token, signature, u, params))
}

export async function POST(req: NextRequest) {
  try {
    const form = await req.formData()
    const params: Record<string, string> = {}
    form.forEach((v, k) => { params[k] = String(v) })
    const signed = twilioSignatureOk(req, params)
    await recordEvent({ kind: "webhook_sig", name: "twilio", ok: signed, meta: { hasSignature: !!req.headers.get("x-twilio-signature") } })
    if (!signed) return new NextResponse("Invalid signature", { status: 403 })
    const from = (form.get("From") as string ?? "").replace(/[\s\-\(\)\+]/g, "")
    const body = (form.get("Body") as string ?? "").trim().toLowerCase()

    if (!from) return new NextResponse(TWIML_EMPTY, { headers: { "Content-Type": "text/xml" } })

    if (STOP_WORDS.has(body)) {
      await supabase.from("opt_outs").upsert([{ phone: from }], { onConflict: "phone" })
    } else if (START_WORDS.has(body)) {
      await supabase.from("opt_outs").delete().eq("phone", from)
    }
  } catch { /* always return valid TwiML */ }

  return new NextResponse(TWIML_EMPTY, { headers: { "Content-Type": "text/xml" } })
}
