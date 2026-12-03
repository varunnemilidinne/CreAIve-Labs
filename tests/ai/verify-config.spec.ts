// Verifies a generated configuration in a real browser before publication:
// personas (owner, crew; manager/customer when the tenant has them), every
// enabled module page, console errors, failed network calls, load time,
// mobile layout. Results are posted back to the workflow.
import { test, expect, type Page } from "@playwright/test"
import fs from "node:fs"

const clean = (v?: string) => (v ?? "").replace(/\\n/g, "").trim()
const SB = clean(process.env.NEXT_PUBLIC_SUPABASE_URL)
const KEY = clean(process.env.SUPABASE_SERVICE_ROLE_KEY)
const APP = clean(process.env.APP_URL) || "https://app.creaivelabs.com"
const SECRET = clean(process.env.DISPATCH_SECRET)
const payload = JSON.parse(process.env.VERIFY_PAYLOAD || "{}") as { run_id: string; tenant_id: string; host: string; pages: string[]; blueprint_id?: string }
const IS_OS = payload.host === "os"
// Generated systems are verified before publishing: every URL opens the validated blueprint in preview mode.
const url = (p: string) => IS_OS ? `${p}${p.includes("?") ? "&" : "?"}preview=${payload.blueprint_id}` : p
const OUT = "ai-verify-results"

type Result = { scenario: string; persona: string; status: "PASS" | "FAIL" | "UNKNOWN" | "SKIPPED"; mandatory: boolean; details: Record<string, unknown>; latency_ms?: number; artifact_url?: string }
const results: Result[] = []

async function sb(path: string, init: RequestInit = {}) {
  const r = await fetch(`${SB}${path}`, { ...init, headers: { apikey: KEY, Authorization: `Bearer ${KEY}`, "Content-Type": "application/json", ...(init.headers || {}) } })
  if (!r.ok) throw new Error(`${path} ${r.status} ${await r.text()}`)
  return r.json()
}

async function personaUser(role: "owner" | "crew"): Promise<string | null> {
  const profiles: { id: string; role: string | null }[] = await sb(`/rest/v1/profiles?tenant_id=eq.${payload.tenant_id}&select=id,role`)
  const p = profiles.find((x) => (role === "crew" ? /staff|crew/ : /^(?!.*(staff|crew)).*$/).test(x.role ?? ""))
  if (!p) return null
  const u = await sb(`/auth/v1/admin/users/${p.id}`)
  return u.email ?? null
}

async function signIn(page: Page, email: string) {
  // One-time admin link exchanged for a session directly (no email, no redirect URL involved),
  // then installed where the app's Supabase client keeps it.
  const link = await sb(`/auth/v1/admin/generate_link`, { method: "POST", body: JSON.stringify({ type: "magiclink", email }) })
  const tokenHash = link.properties?.hashed_token ?? link.hashed_token
  const session = await sb(`/auth/v1/verify`, { method: "POST", body: JSON.stringify({ type: "magiclink", token_hash: tokenHash }) })
  if (!session?.access_token) throw new Error("could not create a session for the owner")
  const ref = new URL(SB).hostname.split(".")[0]
  // a same-origin page with no scripts: the login page would redirect underneath the next navigation
  await page.goto(`${APP}/api/intelligence/health`, { waitUntil: "domcontentloaded" })
  await page.evaluate(([k, v]) => localStorage.setItem(k, v), [`sb-${ref}-auth-token`, JSON.stringify(session)])
}

// One retry for a navigation aborted by a client-side redirect already in flight.
async function open(page: Page, url: string) {
  try { return await page.goto(url, { waitUntil: "domcontentloaded" }) } catch (e) {
    if (!String(e).includes("ERR_ABORTED")) throw e
    await page.waitForTimeout(1000)
    return await page.goto(url, { waitUntil: "domcontentloaded" })
  }
}

// A persona test that crashes records a mandatory FAIL instead of silently producing no evidence.
async function guarded(scenario: string, persona: string, fn: () => Promise<void>) {
  try { await fn() } catch (e) {
    results.push({ scenario, persona, status: "FAIL", mandatory: true, details: { error: String(e).slice(0, 400) } })
    throw e
  }
}

async function checkPage(page: Page, persona: string, path: string, mandatory: boolean) {
  const consoleErrors: string[] = []
  const failed: string[] = []
  page.on("console", (m) => { if (m.type() === "error") consoleErrors.push(m.text().slice(0, 300)) })
  page.on("response", (r) => { if (r.status() >= 400 && (r.url().includes("/rest/v1/") || r.url().includes("/api/"))) failed.push(`${r.status()} ${r.url().split("?")[0]}`) })
  const started = Date.now()
  let status: Result["status"] = "PASS"
  let error = ""
  try {
    const resp = await open(page, `${APP}${path}`)
    await page.waitForLoadState("networkidle", { timeout: 20_000 }).catch(() => {})
    const body = (await page.textContent("body")) ?? ""
    if (!resp || resp.status() >= 400) { status = "FAIL"; error = `HTTP ${resp?.status()}` }
    else if (/Dashboard Error|Failed to load|Application error|Something went wrong/i.test(body)) { status = "FAIL"; error = "error text on page" }
    else if (page.url().includes("/login")) { status = "FAIL"; error = "redirected to login" }
    else if (failed.length) { status = "FAIL"; error = "failed data requests" }
  } catch (e) { status = "FAIL"; error = String(e).slice(0, 300) }
  const shot = `${OUT}/${persona}-${path.replace(/\W+/g, "_")}.png`
  await page.screenshot({ path: shot, fullPage: false }).catch(() => {})
  results.push({ scenario: `page ${path}`, persona, status, mandatory, latency_ms: Date.now() - started,
    details: { error, console_errors: consoleErrors.slice(0, 10), failed_requests: failed.slice(0, 10), final_url: page.url(), screenshot: shot } })
  page.removeAllListeners("console")
  page.removeAllListeners("response")
}

test.beforeAll(() => { fs.mkdirSync(OUT, { recursive: true }) })

test("owner persona: every enabled module page", async ({ page }) => {
  const email = await personaUser("owner")
  if (!email) { results.push({ scenario: "owner sign-in", persona: "owner", status: "FAIL", mandatory: true, details: { error: "no owner login for tenant" } }); return }
  await guarded("owner sign-in", "owner", () => signIn(page, email))
  if (IS_OS) {
    for (const p of payload.pages) await checkPage(page, "owner", url(p), true)
    return
  }
  await checkPage(page, "owner", `/dashboard/${payload.host}`, true)
  for (const p of payload.pages) await checkPage(page, "owner", `/dashboard/${payload.host}/${p}`, true)
})

test("owner persona: mobile layout", async ({ browser }) => {
  const email = await personaUser("owner")
  if (!email) return
  const ctx = await browser.newContext({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true })
  const page = await ctx.newPage()
  await guarded("owner sign-in (mobile)", "owner-mobile", () => signIn(page, email))
  await checkPage(page, "owner-mobile", url(IS_OS ? "/dashboard/os" : `/dashboard/${payload.host}`), true)
  const overflow = await page.evaluate(() => document.documentElement.scrollWidth > window.innerWidth + 2)
  results.push({ scenario: "mobile no horizontal overflow", persona: "owner-mobile", status: overflow ? "FAIL" : "PASS", mandatory: false, details: {} })
  await ctx.close()
})

test("crew persona", async ({ page }) => {
  const email = await personaUser("crew")
  if (!email) { results.push({ scenario: "crew portal", persona: "crew", status: "SKIPPED", mandatory: false, details: { reason: "tenant has no crew login" } }); return }
  await guarded("crew sign-in", "crew", () => signIn(page, email))
  await checkPage(page, "crew", IS_OS ? url("/dashboard/os") : "/crew", false)
})

// Generated systems: add a record on every record type through the real forms, change a status, then clean up.
test("owner persona: create records through every form", async ({ page }) => {
  test.skip(!IS_OS, "hand-built dashboards are covered by their own suites")
  const email = await personaUser("owner")
  if (!email) return
  const [row] = await sb(`/rest/v1/os_blueprints?id=eq.${payload.blueprint_id}&select=blueprint`)
  const bp = row.blueprint as { entities: any[]; pages: any[] }
  const byId = new Map(bp.entities.map((e: any) => [e.id, e]))
  const order: any[] = []
  const visit = (e: any, stack: string[] = []) => {
    if (order.includes(e) || stack.includes(e.id)) return
    for (const f of e.fields) if (f.type === "reference" && f.required && byId.get(f.ref_entity)) visit(byId.get(f.ref_entity), [...stack, e.id])
    order.push(e)
  }
  bp.entities.forEach((e) => visit(e))
  const today = new Date().toISOString().slice(0, 10)
  await guarded("owner sign-in (forms)", "owner", () => signIn(page, email))
  for (const e of order) {
    const pg = bp.pages.find((p: any) => p.entity === e.id && p.view !== "calendar") ?? bp.pages.find((p: any) => p.entity === e.id)
    const started = Date.now()
    let status: Result["status"] = "PASS"
    let error = ""
    try {
      await open(page, `${APP}${url(`/dashboard/os/p/${pg.id}`)}`)
      await page.getByRole("button", { name: new RegExp(`^(Add|Log) ${e.label}$`, "i") }).first().click()
      const form = page.getByRole("form")
      for (const f of e.fields) {
        if (!f.required) continue
        const input = form.getByLabel(f.label, { exact: true }).first()
        error = `field ${f.label} (${f.type})`
        switch (f.type) {
          case "choice": await input.selectOption({ index: 1 }); break
          case "reference": {
            // options load from the API; wait for at least one real record to choose
            await expect(input.locator("option")).not.toHaveCount(1, { timeout: 15_000 })
            await input.selectOption({ index: 1 }); break
          }
          case "multi_choice": await form.getByRole("button", { name: f.choices[0] }).click(); break
          case "boolean": await input.check(); break
          case "date": await input.fill(today); break
          case "datetime": await input.fill(`${today}T09:30`); break
          case "time": await input.fill("09:30"); break
          case "phone": await input.fill("5125550188"); break
          case "email": await input.fill("verify@example.com"); break
          case "url": await input.fill("https://example.com"); break
          case "number": case "decimal": case "money": await input.fill(String(f.safe_min != null && f.safe_max != null ? (f.safe_min + f.safe_max) / 2 : 10)); break
          case "photo": await input.setInputFiles({ name: "v.png", mimeType: "image/png", buffer: Buffer.from("iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==", "base64") }); await page.waitForTimeout(1500); break
          default: await input.fill(`Verify ${f.label}`)
        }
      }
      error = "submit"
      await form.getByRole("button", { name: new RegExp(`^Add ${e.label}$`, "i") }).click()
      await expect(page.getByRole("form")).toHaveCount(0, { timeout: 15_000 })
      const rows = await sb(`/rest/v1/os_records?tenant_id=eq.${payload.tenant_id}&entity=eq.${e.id}&source=eq.verify&select=id,status`)
      error = ""
      if (!rows.length) { status = "FAIL"; error = "form closed but no record was saved" }
      else if (e.statuses?.length > 1) {
        await open(page, `${APP}${url(`/dashboard/os/r/${rows[0].id}`)}`)
        await page.getByLabel("Change status").selectOption(e.statuses[1].id)
        await page.waitForTimeout(2500)
        const [after] = await sb(`/rest/v1/os_records?id=eq.${rows[0].id}&select=status`)
        if (after?.status !== e.statuses[1].id) { status = "FAIL"; error = `status did not change to ${e.statuses[1].id}` }
      }
    } catch (err) {
      status = "FAIL"; error = `${error ? `${error}: ` : ""}${String(err).slice(0, 300)}`
      const alert = await page.getByRole("alert").allTextContents().catch(() => [])
      if (alert.length) error += ` | form said: ${alert.join("; ").slice(0, 300)}`
    }
    const shot = `${OUT}/crud-${e.id}.png`
    await page.screenshot({ path: shot }).catch(() => {})
    results.push({ scenario: `create ${e.label.toLowerCase()} through the form`, persona: "owner", status, mandatory: true, latency_ms: Date.now() - started,
      details: { error, screenshot: shot } })
  }
  await sb(`/rest/v1/os_records?tenant_id=eq.${payload.tenant_id}&source=eq.verify`, { method: "DELETE", headers: { Prefer: "return=minimal" } }).catch(() => {})
})

test("customer and manager personas", async () => {
  results.push({ scenario: "manager persona", persona: "manager", status: "SKIPPED", mandatory: false, details: { reason: "no manager role in the product yet" } })
  results.push({ scenario: "customer persona", persona: "customer", status: "SKIPPED", mandatory: false, details: { reason: "customers do not sign in to dashboards" } })
})

test.afterAll(async () => {
  fs.writeFileSync(`${OUT}/results.json`, JSON.stringify(results, null, 1))
  const r = await fetch(`${APP}/api/intelligence/v1/workflows/${payload.run_id}/browser-results`, {
    method: "POST", headers: { Authorization: `Bearer ${SECRET}`, "Content-Type": "application/json" }, body: JSON.stringify(results) })
  expect(r.status, await r.text()).toBe(200)
})
