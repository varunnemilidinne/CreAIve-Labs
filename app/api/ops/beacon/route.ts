import { NextRequest, NextResponse } from "next/server"
import { recordEvents, type OpsEvent } from "@/lib/ops-events"

// Public beacon for real-user monitoring from creaivelabs.com and
// app.creaivelabs.com: page views, Core Web Vitals and browser errors.
// Accepts text/plain JSON (navigator.sendBeacon, no CORS preflight).
// Rate-limited in proxy.ts. Stores no personal data.

const ORIGINS = new Set(["https://creaivelabs.com", "https://www.creaivelabs.com", "https://app.creaivelabs.com", "http://localhost:3000", "http://localhost:3001"])
const KINDS = new Set(["page", "vital", "js_error"])
const VITALS = new Set(["LCP", "INP", "CLS", "FCP", "TTFB"])
const clip = (v: unknown, n: number) => (typeof v === "string" ? v.slice(0, n) : null)

export async function POST(req: NextRequest) {
  const origin = req.headers.get("origin") || ""
  if (origin && !ORIGINS.has(origin)) return NextResponse.json({ error: "Origin not allowed" }, { status: 403 })
  let body: unknown
  try {
    body = JSON.parse(await req.text())
  } catch {
    return NextResponse.json({ error: "Invalid JSON" }, { status: 400 })
  }
  const list = (Array.isArray(body) ? body : [body]).slice(0, 20)
  const site = origin.includes("app.") ? "app" : origin ? "site" : "unknown"
  const events: OpsEvent[] = []
  for (const raw of list) {
    if (!raw || typeof raw !== "object") continue
    const e = raw as Record<string, unknown>
    if (!KINDS.has(e.kind as string)) continue
    if (e.kind === "vital" && !VITALS.has(e.name as string)) continue
    const value = typeof e.value === "number" && Number.isFinite(e.value) ? e.value : null
    events.push({
      kind: e.kind as OpsEvent["kind"],
      name: clip(e.name, 200),
      path: clip(e.path, 200),
      session: clip(e.session, 64),
      value,
      ok: e.kind !== "js_error",
      meta: { site },
    })
  }
  if (events.length === 0) return NextResponse.json({ error: "No valid events" }, { status: 400 })
  await recordEvents(events)
  return new NextResponse(null, { status: 204, headers: origin ? { "Access-Control-Allow-Origin": origin } : {} })
}
