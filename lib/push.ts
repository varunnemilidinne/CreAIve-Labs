// Server-side push delivery for both the browser (Web Push, VAPID) and the
// iOS app (Apple Push Notification service). Tokens from the iOS app are
// stored in push_subscriptions with endpoint "apns:<device token>".
//
// Env for iOS: APNS_KEY (contents of the .p8 key, \n allowed), APNS_KEY_ID,
// APNS_TEAM_ID. Without them iOS delivery is skipped, nothing throws.

import http2 from "node:http2"
import { sign } from "node:crypto"
import webpush from "web-push"
import { createClient } from "@supabase/supabase-js"

const TOPIC = "com.creaivelabs.app"
const HOSTS = { production: "https://api.push.apple.com", sandbox: "https://api.sandbox.push.apple.com" } as const

export type PushMessage = { title: string; body: string; url?: string; tag?: string; d?: string; k?: string }
export type SendResult = "sent" | "dead" | "failed" | "skipped"

function admin() {
  return createClient(
    process.env.NEXT_PUBLIC_SUPABASE_URL || "https://placeholder.supabase.co",
    process.env.SUPABASE_SERVICE_ROLE_KEY || "placeholder-key",
    { auth: { autoRefreshToken: false, persistSession: false } },
  )
}

let jwtCache: { token: string; at: number } | null = null
function apnsJwt(): string | null {
  const key = process.env.APNS_KEY?.replace(/\\n/g, "\n").trim()
  const keyId = process.env.APNS_KEY_ID?.trim()
  const teamId = process.env.APNS_TEAM_ID?.trim()
  if (!key || !keyId || !teamId) return null
  const now = Math.floor(Date.now() / 1000)
  if (jwtCache && now - jwtCache.at < 50 * 60) return jwtCache.token
  const b64 = (o: object) => Buffer.from(JSON.stringify(o)).toString("base64url")
  const input = `${b64({ alg: "ES256", kid: keyId })}.${b64({ iss: teamId, iat: now })}`
  const sig = sign("sha256", Buffer.from(input), { key, dsaEncoding: "ieee-p1363" }).toString("base64url")
  jwtCache = { token: `${input}.${sig}`, at: now }
  return jwtCache.token
}

function apnsSend(host: string, jwt: string, device: string, msg: PushMessage): Promise<{ status: number; reason?: string; ref?: string }> {
  return new Promise((resolve) => {
    const client = http2.connect(host)
    client.on("error", () => resolve({ status: 0, reason: "connect" }))
    const req = client.request({
      ":method": "POST",
      ":path": `/3/device/${device}`,
      authorization: `bearer ${jwt}`,
      "apns-topic": TOPIC,
      "apns-push-type": "alert",
      "apns-priority": "10",
      ...(msg.tag ? { "apns-collapse-id": msg.tag.slice(0, 64) } : {}),
    })
    let status = 0
    let ref: string | undefined
    let data = ""
    req.on("response", (h) => { status = Number(h[":status"]); ref = (h["apns-id"] as string | undefined) ?? undefined })
    req.on("data", (c) => { data += c })
    req.on("end", () => {
      client.close()
      let reason: string | undefined
      try { reason = data ? JSON.parse(data).reason : undefined } catch {}
      resolve({ status, reason, ref })
    })
    req.on("error", () => { client.close(); resolve({ status: 0, reason: "request" }) })
    req.setTimeout(10_000, () => { req.close(); client.close(); resolve({ status: 0, reason: "timeout" }) })
    req.end(JSON.stringify({ aps: { alert: { title: msg.title, body: msg.body }, sound: "default" }, url: msg.url ?? null, d: msg.d ?? null }))
  })
}

// Returns true when delivered, false when the token is dead (caller removes it).
async function sendIos(device: string, msg: PushMessage): Promise<boolean | null> {
  const jwt = apnsJwt()
  if (!jwt) return null
  let r = await apnsSend(HOSTS.production, jwt, device, msg)
  // Builds run straight from Xcode register sandbox tokens.
  if (r.status === 400 && r.reason === "BadDeviceToken") r = await apnsSend(HOSTS.sandbox, jwt, device, msg)
  if (r.status === 200) return true
  if (r.status === 410 || r.reason === "BadDeviceToken" || r.reason === "Unregistered") return false
  return null
}

let vapidReady: boolean | null = null
const clean = (v: string | undefined) => (v ?? "").replace(/\\n/g, "").trim()
function webReady() {
  if (vapidReady !== null) return vapidReady
  const subject = clean(process.env.VAPID_SUBJECT), pub = clean(process.env.VAPID_PUBLIC_KEY), priv = clean(process.env.VAPID_PRIVATE_KEY)
  vapidReady = !!(subject && pub && priv)
  if (vapidReady) {
    try { webpush.setVapidDetails(subject, pub, priv) } catch { vapidReady = false }   // a malformed key disables web push, never crashes a send batch
  }
  return vapidReady
}

// One provider call with everything the notification pipeline records about it.
export type Attempt = {
  result: SendResult                 // sent | dead (permanent: remove the device) | failed (temporary: retry) | skipped
  provider: "apns" | "webpush"
  httpStatus: number | null          // 0 = no response (timeout, connection)
  reason: string | null              // provider reason code, e.g. Unregistered, BadDeviceToken, TooManyRequests
  ref: string | null                 // apns-id for Apple support lookups
  latencyMs: number
}

const PERMANENT_APNS = new Set(["BadDeviceToken", "Unregistered", "DeviceTokenNotForTopic", "TopicDisallowed"])

export async function sendDetailed(endpoint: string, keys: any, msg: PushMessage): Promise<Attempt> {
  const started = Date.now()
  if (endpoint.startsWith("apns:")) {
    const jwt = apnsJwt()
    if (!jwt) return { result: "skipped", provider: "apns", httpStatus: null, reason: "APNs key not configured", ref: null, latencyMs: 0 }
    const device = endpoint.slice(5)
    let r = await apnsSend(HOSTS.production, jwt, device, msg)
    if (r.status === 400 && r.reason === "BadDeviceToken") r = await apnsSend(HOSTS.sandbox, jwt, device, msg)
    const result: SendResult = r.status === 200 ? "sent"
      : (r.status === 410 || PERMANENT_APNS.has(r.reason ?? "")) ? "dead" : "failed"
    return { result, provider: "apns", httpStatus: r.status || 0, reason: r.reason ?? (r.status === 200 ? null : `HTTP ${r.status}`), ref: r.ref ?? null, latencyMs: Date.now() - started }
  }
  if (!webReady()) return { result: "skipped", provider: "webpush", httpStatus: null, reason: "VAPID keys not configured", ref: null, latencyMs: 0 }
  try {
    const res: any = await webpush.sendNotification({ endpoint, keys }, JSON.stringify(msg), { TTL: 86400 })
    return { result: "sent", provider: "webpush", httpStatus: res?.statusCode ?? 201, reason: null, ref: res?.headers?.location ?? null, latencyMs: Date.now() - started }
  } catch (e: any) {
    const code = Number(e?.statusCode ?? 0)
    const body = typeof e?.body === "string" ? e.body.trim().slice(0, 160) : ""
    return { result: code === 410 || code === 404 ? "dead" : "failed", provider: "webpush", httpStatus: code,
             reason: body || (code ? `HTTP ${code}` : String(e?.code ?? e?.message ?? "error").slice(0, 80)), ref: null, latencyMs: Date.now() - started }
  }
}

// Deliver one message to one stored subscription.
export async function sendToEndpoint(endpoint: string, keys: any, msg: PushMessage): Promise<SendResult> {
  if (endpoint.startsWith("apns:")) {
    const ok = await sendIos(endpoint.slice(5), msg)
    return ok === true ? "sent" : ok === false ? "dead" : apnsJwt() ? "failed" : "skipped"
  }
  if (!webReady()) return "skipped"
  try {
    await webpush.sendNotification({ endpoint, keys }, JSON.stringify(msg))
    return "sent"
  } catch (e: any) {
    return e?.statusCode === 410 || e?.statusCode === 404 ? "dead" : "failed"
  }
}

export async function sendToUsers(userIds: string[], msg: PushMessage): Promise<number> {
  if (userIds.length === 0) return 0
  const db = admin()
  const { data: subs } = await db.from("push_subscriptions").select("endpoint, keys").in("user_id", userIds)
  if (!subs?.length) return 0
  const dead: string[] = []
  let sent = 0
  await Promise.all(subs.map(async (s: { endpoint: string; keys: any }) => {
    const r = await sendToEndpoint(s.endpoint, s.keys, msg)
    if (r === "sent") sent++
    if (r === "dead") dead.push(s.endpoint)
  }))
  if (dead.length) await db.from("push_subscriptions").delete().in("endpoint", dead)
  return sent
}

// Owners and managers of a business (not crew or staff logins).
export async function sendToTenantOwners(tenantId: string | null | undefined, msg: PushMessage): Promise<number> {
  if (!tenantId) return 0
  try {
    const { data } = await admin().from("profiles").select("id, role").eq("tenant_id", tenantId)
    const ids = (data ?? []).filter((p: { role: string | null }) => !/staff|crew/.test(p.role ?? "")).map((p: { id: string }) => p.id)
    return await sendToUsers(ids, msg)
  } catch {
    return 0
  }
}
