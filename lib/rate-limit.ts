// Best-effort fixed-window rate limiter, kept in memory per server instance.
// It stops bursts from one address (bot signups, runaway AI calls) without
// any new infrastructure. For a hard global limit, add a Vercel Firewall
// rate-limit rule or a shared store such as Upstash Redis.

type Bucket = { count: number; resetAt: number }

const buckets = new Map<string, Bucket>()
let lastSweep = 0

export function rateLimit(key: string, limit: number, windowMs: number, now = Date.now()) {
  if (now - lastSweep > 60_000) {
    for (const [k, b] of buckets) if (b.resetAt <= now) buckets.delete(k)
    lastSweep = now
  }
  const b = buckets.get(key)
  if (!b || b.resetAt <= now) {
    buckets.set(key, { count: 1, resetAt: now + windowMs })
    return { ok: true, remaining: limit - 1, retryAfter: 0 }
  }
  b.count += 1
  if (b.count > limit) return { ok: false, remaining: 0, retryAfter: Math.ceil((b.resetAt - now) / 1000) }
  return { ok: true, remaining: limit - b.count, retryAfter: 0 }
}
