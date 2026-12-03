// Unit tests + deterministic AI evals for /dashboard/ops.
// Run: node --experimental-strip-types scripts/ops/unit.mjs  (prints JSON)
import fs from "node:fs"
import assert from "node:assert/strict"

const results = []
async function test(name, fn) {
  const t0 = performance.now()
  try { await fn(); results.push({ name, ok: true, ms: Math.round(performance.now() - t0) }) }
  catch (e) { results.push({ name, ok: false, error: String(e?.message || e).slice(0, 300) }) }
}

const { rateLimit } = await import("../../lib/rate-limit.ts")
const { guessBizType, readSignupPrefill } = await import("../../lib/signup-prefill.ts")

await test("rate limit allows up to the limit", () => {
  const k = "t:" + Math.random(), now = 1_000_000
  for (let i = 0; i < 5; i++) assert.equal(rateLimit(k, 5, 60_000, now).ok, true)
})
await test("rate limit blocks the next request", () => {
  const k = "t:" + Math.random(), now = 2_000_000
  for (let i = 0; i < 5; i++) rateLimit(k, 5, 60_000, now)
  const r = rateLimit(k, 5, 60_000, now)
  assert.equal(r.ok, false); assert.ok(r.retryAfter > 0)
})
await test("rate limit resets after the window", () => {
  const k = "t:" + Math.random(), now = 3_000_000
  for (let i = 0; i < 6; i++) rateLimit(k, 5, 60_000, now)
  assert.equal(rateLimit(k, 5, 60_000, now + 60_001).ok, true)
})
await test("prefill ignores empty describe", () => { assert.equal(readSignupPrefill("?describe=%20"), null) })
await test("prefill caps length at 1000", () => { assert.equal(readSignupPrefill("?describe=" + "a".repeat(1500)).description.length, 1000) })

// Routing accuracy: does the signup pick the right business type from free text?
const LABELED = [
  ["mobile dog wash, Tulsa OK", "grooming"], ["We do lawn mowing and trimming", "landscaping"],
  ["Food truck selling tacos", "foodtruck"], ["Family pizza restaurant", "restaurant"],
  ["Nail salon and lash studio", "nailsalon"], ["Day spa with massage", "spa"],
  ["Car wash and detailing", "autodetail"], ["Mechanic shop, brakes and oil change", "auto"],
  ["HVAC and plumbing repair", "plumber"], ["House cleaning service", "cleaning"],
  ["Chiropractic clinic", "clinic"], ["Barber shop", "barbershop"], ["Yoga studio", "gym"],
  ["Wedding photographer", "photography"], ["Math tutoring for kids", "tutoring"],
  ["Local bakery and cafe", "restaurant"], ["Roofing and remodeling contractor", "contractor"],
  ["Dentist office", "dental"], ["Realtor and property management", "realestate"],
  ["Wedding catering company", "catering"], ["Boutique clothing store", "retail"],
  ["Spacious event venue", "other"],
]
let routed = 0
for (const [text, want] of LABELED) if (guessBizType(text) === want) routed++
await test("routing accuracy is at least 90%", () => assert.ok(routed / LABELED.length >= 0.9, `${routed}/${LABELED.length}`))

// Bot sanitizer: invisible characters and missing "use client" are fixed.
const bot = fs.readFileSync(new URL("../build-business.mjs", import.meta.url), "utf8")
const sanitize = new Function(bot.match(/function sanitizeGenerated[\s\S]*?\n}\n/)[0] + "; return sanitizeGenerated")()
await test("bot strips soft hyphens", () => assert.equal(sanitize("a/page.tsx", "fetchCa­llouts").includes("­"), false))
await test("bot adds use client to hook pages", () => assert.ok(sanitize("app/x/page.tsx", "import { useState } from 'react'").startsWith('"use client"')))
await test("bot leaves non-code files alone", () => assert.equal(sanitize("sql/x.sql", "a­b"), "a­b"))

// Retrieval recall: common trades should resolve to a specific industry
// knowledge entry (not the generic default) in the build bot.
const kBlock = bot.slice(bot.indexOf("const INDUSTRY_KNOWLEDGE = {"), bot.indexOf("const KNOWLEDGE_ALIASES"))
const keys = new Set([...kBlock.matchAll(/^  ([a-z_]+):\s*`/gm)].map((m) => m[1]))
const aBlock = bot.slice(bot.indexOf("const KNOWLEDGE_ALIASES = {"), bot.indexOf("const normalizedType"))
const aliases = Object.fromEntries([...aBlock.matchAll(/([a-z_]+):\s*"([a-z_]+)"/g)].map((m) => [m[1], m[2]]))
// Trades without a dedicated dashboard: these are the ones the build bot
// researches, so these are the lookups that must hit a specific entry.
const TRADES = ["cafe", "bakery", "catering", "tree_service", "pool_service", "towing", "barbershop", "nail_salon",
  "yoga", "veterinary", "dental", "chiropractic", "plumbing", "hvac", "cleaning", "moving", "photography",
  "tutoring", "retail", "tattoo", "roofing", "electrician", "auto_detailing", "pest_control", "pressure_washing",
  "daycare", "law_firm", "accounting", "florist", "music_lessons"]
const hits = TRADES.filter((t) => keys.has(aliases[t] || t))
await test("knowledge recall@1 is at least 80%", () => assert.ok(hits.length / TRADES.length >= 0.8, `${hits.length}/${TRADES.length}`))

console.log(JSON.stringify({
  passed: results.filter((r) => r.ok).length, failed: results.filter((r) => !r.ok).length, total: results.length, results,
  metrics: {
    routing_accuracy: Math.round(1000 * routed / LABELED.length) / 10,
    recall_at_1: Math.round(1000 * hits.length / TRADES.length) / 10,
    recall_misses: TRADES.filter((t) => !hits.includes(t)),
    knowledge_entries: keys.size,
  },
}))
