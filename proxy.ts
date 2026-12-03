import { NextResponse, type NextFetchEvent, type NextRequest } from "next/server"
import { rateLimit } from "@/lib/rate-limit"
import { recordEvent } from "@/lib/ops-events"
import { AUTH_ROLE, AUTH_TENANT, AUTH_USER, isMachine, isPublic } from "@/lib/api-policy"
import { verifyAccessToken } from "@/lib/auth-verify"

// Rate limits for abuse and cost protection. Auth is still handled by each
// layout and API route; this only throttles repeated calls from one address.
// Webhooks (Retell, Stripe, contractor, landscaping) and Vercel crons are not
// matched, so phone calls, payments and scheduled jobs are never throttled.

const WINDOW = 60_000
const RULES: { test: (p: string) => boolean; name: string; limit: number; windowMs: number }[] = [
  { name: "signup", test: (p) => p === "/api/signup", limit: 5, windowMs: 10 * WINDOW },
  { name: "build", test: (p) => p.startsWith("/api/build-business") || p.startsWith("/api/pipeline") || p.startsWith("/api/auto-onboard"), limit: 5, windowMs: 10 * WINDOW },
  { name: "order", test: (p) => p.startsWith("/api/order/"), limit: 20, windowMs: WINDOW },
  { name: "beacon", test: (p) => p === "/api/ops/beacon", limit: 120, windowMs: WINDOW },
  {
    name: "ai",
    test: (p) =>
      p.startsWith("/api/ai/") || p.startsWith("/api/brain/") || p.includes("/generate") || p.includes("caption") ||
      p.startsWith("/api/expenses/scan") || p.startsWith("/api/prep/sheet") || p.startsWith("/api/landscaping/analyze-property") ||
      p.startsWith("/api/landscaping/auto-measure") || p.startsWith("/api/landscaping/quote-sms") || p.startsWith("/api/restaurant/ad-creative"),
    limit: 30,
    windowMs: WINDOW,
  },
]

function clientIp(req: NextRequest) {
  return (req.headers.get("x-forwarded-for")?.split(",")[0] || req.headers.get("x-real-ip") || "unknown").trim()
}

// Paths not counted as API traffic (monitoring itself and load-test pings).
const UNCOUNTED = new Set(["/api/ops/beacon", "/api/ops/ping", "/api/ops_metrics"])

const clean = (v?: string) => (v ?? "").replace(/\\n/g, "").trim()

// API safety contract: every /api request is either public (lib/api-policy PUBLIC), machine traffic with its own
// secret, or carries a verified login. The verified user, business and role are passed to the route as headers;
// any copy of those headers sent by a client is removed. API_AUTH_MODE=report logs violations without blocking.
export async function proxy(req: NextRequest, event: NextFetchEvent) {
  const path = req.nextUrl.pathname
  const auth = req.headers.get("authorization") ?? ""
  const bearer = auth.replace(/^Bearer\s+/i, "").trim()
  const machine = !!bearer && [clean(process.env.CRON_SECRET), clean(process.env.NOTIFY_DISPATCH_SECRET)].some((s) => s && bearer === s)
  const rule = RULES.find((r) => r.test(path))
  const limited = rule && !machine ? rateLimit(`${rule.name}:${clientIp(req)}`, rule.limit, rule.windowMs) : null
  // Count API traffic for the Traffic metrics (requests/day, peak RPS).
  if (!UNCOUNTED.has(path)) {
    event.waitUntil(recordEvent({ kind: "api", path: path.slice(0, 200), ok: !limited || limited.ok, meta: { method: req.method, limited: limited ? !limited.ok : false } }))
  }
  if (limited && !limited.ok) {
    return NextResponse.json({ error: "Too many requests. Please wait a moment and try again." },
      { status: 429, headers: { "Retry-After": String(limited.retryAfter) } })
  }

  const headers = new Headers(req.headers)
  headers.delete(AUTH_USER); headers.delete(AUTH_TENANT); headers.delete(AUTH_ROLE)
  // Request ID: kept from the caller if well-formed, otherwise generated; returned on the response for tracing.
  const incoming = req.headers.get("x-request-id") ?? ""
  const requestId = /^[A-Za-z0-9-]{8,64}$/.test(incoming) ? incoming : crypto.randomUUID()
  headers.set("x-request-id", requestId)
  const who = bearer && !machine ? await verifyAccessToken(bearer).catch(() => null) : null
  if (who) {
    headers.set(AUTH_USER, who.userId)
    if (who.tenantId) headers.set(AUTH_TENANT, who.tenantId)
    if (who.role) headers.set(AUTH_ROLE, who.role)
  } else if (!machine && !isPublic(path) && !isMachine(path) && req.method !== "OPTIONS") {
    const enforce = clean(process.env.API_AUTH_MODE) !== "report"
    event.waitUntil(recordEvent({ kind: "security", name: "unauthenticated_api", path: path.slice(0, 200), ok: false,
      meta: { method: req.method, had_token: !!bearer, blocked: enforce, request_id: requestId, ip: clientIp(req) } }))
    if (enforce) return NextResponse.json({ error: "Sign in required", request_id: requestId }, { status: 401, headers: { "x-request-id": requestId } })
  }
  const res = NextResponse.next({ request: { headers } })
  res.headers.set("x-request-id", requestId)
  return res
}

export const config = {
  matcher: ["/api/:path*"],
}
