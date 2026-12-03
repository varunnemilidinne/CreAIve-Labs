// Server-side event recorder for /dashboard/ops (tracing, API counts,
// webhook checks). Writes go straight to Supabase REST with the service key
// and never throw: monitoring must not break the request it observes.

const URL_ = (process.env.NEXT_PUBLIC_SUPABASE_URL || "").replace(/\\n/g, "").trim()
const KEY = (process.env.SUPABASE_SERVICE_ROLE_KEY || "").replace(/\\n/g, "").trim()

export type OpsEvent = {
  kind: "page" | "vital" | "js_error" | "api" | "span" | "webhook_sig" | "security"
  name?: string | null
  path?: string | null
  session?: string | null
  value?: number | null
  ok?: boolean | null
  meta?: Record<string, unknown> | null
}

export function recordEvents(events: OpsEvent[]): Promise<void> {
  if (!URL_ || !KEY || events.length === 0) return Promise.resolve()
  return fetch(`${URL_}/rest/v1/ops_events`, {
    method: "POST",
    headers: { apikey: KEY, Authorization: `Bearer ${KEY}`, "Content-Type": "application/json", Prefer: "return=minimal" },
    body: JSON.stringify(events),
    keepalive: true,
  })
    .then(() => undefined)
    .catch(() => undefined)
}

export function recordEvent(e: OpsEvent) {
  return recordEvents([e])
}

// Minimal tracing: time a server operation and record it as a span.
// Every span in one request shares a trace id so the path can be followed.
export async function withSpan<T>(name: string, fn: () => Promise<T>, meta?: Record<string, unknown>): Promise<T> {
  const start = performance.now()
  const traceId = (meta?.traceId as string) || crypto.randomUUID()
  try {
    const result = await fn()
    const status = result instanceof Response ? result.status : 200
    await recordEvent({ kind: "span", name, value: Math.round(performance.now() - start), ok: status < 500, meta: { ...meta, traceId, status } })
    return result
  } catch (err) {
    await recordEvent({ kind: "span", name, value: Math.round(performance.now() - start), ok: false, meta: { ...meta, traceId, error: String(err).slice(0, 200) } })
    throw err
  }
}
