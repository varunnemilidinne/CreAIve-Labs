// Signed OAuth "state" for the Meta / Google / TikTok / Business Profile connect flows.
// The callback trusts the business id inside the state, so the state must be signed by us
// and short-lived; otherwise anyone could craft a state that links their own ad account
// (or overwrites tokens) on another business.
import { createHmac, timingSafeEqual } from "crypto"

const TTL_MS = 15 * 60_000

function key(): string {
  const k = (process.env.OAUTH_STATE_SECRET || process.env.CRON_SECRET || "").replace(/\\n/g, "").trim()
  if (!k) throw new Error("OAUTH_STATE_SECRET (or CRON_SECRET) is not set")
  return k
}

const mac = (payload: string) => createHmac("sha256", key()).update(payload).digest("base64url")

export function signState(data: Record<string, unknown>): string {
  const payload = Buffer.from(JSON.stringify({ ...data, exp: Date.now() + TTL_MS })).toString("base64url")
  return `${payload}.${mac(payload)}`
}

// Throws on a missing, unsigned, tampered or expired state; callers already catch and redirect with an error.
export function readState(state: string | null | undefined): { tenantId: string; userId?: string } {
  const [payload, sig] = (state ?? "").split(".")
  if (!payload || !sig) throw new Error("unsigned state")
  const want = Buffer.from(mac(payload))
  const got = Buffer.from(sig)
  if (want.length !== got.length || !timingSafeEqual(want, got)) throw new Error("bad state signature")
  const data = JSON.parse(Buffer.from(payload, "base64url").toString())
  if (typeof data.exp !== "number" || data.exp < Date.now()) throw new Error("state expired")
  if (typeof data.tenantId !== "string" || !data.tenantId) throw new Error("state has no business")
  return data
}
