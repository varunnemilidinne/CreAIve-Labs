// End-to-end test of the notification pipeline against the real database, isolated to one demo (fixture) business.
//
//   npx tsx --env-file=.env.local --tsconfig tsconfig.json tests/notifications/pipeline.e2e.ts
//
// Isolation guarantees:
//  - the business is looked up by name and must have tenants.is_fixture = true, or the run stops
//  - its owner is resolved the way production does (profiles.tenant_id, a non-staff role; see sendToTenantOwners
//    and the "owners" audience) and must be a real login; nothing is fabricated
//  - only devices this test registers receive anything: any other device of the fixture owner (for example a phone
//    someone signed in on with the demo login) is suppressed before sending, and the run aborts if one would be sent
//  - dispatch and outcome evaluation are scoped to the test campaign; production queues are never touched
//  - provider responses are real: an expired Google (FCM) subscription, a local HTTPS push service that answers
//    201 / 503, and an unreachable host; everything created is removed at the end and the owner's prefs restored
import { createECDH, randomBytes } from "node:crypto"
import { execFileSync } from "node:child_process"
import { mkdtempSync, readFileSync, rmSync } from "node:fs"
import { createServer } from "node:https"
import { tmpdir } from "node:os"
import { join } from "node:path"
import { NextRequest } from "next/server"
import { db, expandCampaign, dispatch, logEvents } from "@/lib/notifications"
import { campaignAnalytics, deliveryAction } from "@/lib/notification-analytics"
import { POST as eventPOST } from "@/app/api/notify/event/route"
import { POST as openedPOST } from "@/app/api/notify/opened/route"

const FIXTURE_NAME = "Happy Paws Walks"
const post = (h: (r: NextRequest) => Promise<Response>, body: object) =>
  h(new NextRequest("http://local/x", { method: "POST", body: JSON.stringify(body), headers: { "content-type": "application/json" } }))
const check = (ok: boolean, what: string) => { console.log(`${ok ? "PASS" : "FAIL"}  ${what}`); if (!ok) failures++ }
let failures = 0

// A local HTTPS push service with a throwaway self-signed certificate (trusted only inside this process).
function pushService(): Promise<{ port: number; close: () => void; hits: Map<string, number> }> {
  const dir = mkdtempSync(join(tmpdir(), "pushsvc-"))
  execFileSync("openssl", ["req", "-x509", "-newkey", "rsa:2048", "-nodes", "-days", "1", "-subj", "/CN=127.0.0.1",
    "-keyout", join(dir, "k.pem"), "-out", join(dir, "c.pem")], { stdio: "ignore" })
  const hits = new Map<string, number>()
  const srv = createServer({ key: readFileSync(join(dir, "k.pem")), cert: readFileSync(join(dir, "c.pem")) }, (req, res) => {
    const path = req.url ?? ""
    const n = (hits.get(path) ?? 0) + 1
    hits.set(path, n)
    req.resume()
    if (path.startsWith("/flaky-") && n <= 2) { res.writeHead(503); res.end("try again later"); return }
    res.writeHead(201, { location: `https://127.0.0.1/msg/${n}` }); res.end()
  })
  process.env.NODE_TLS_REJECT_UNAUTHORIZED = "0"
  return new Promise((resolve) => srv.listen(0, "127.0.0.1", () => {
    resolve({ port: (srv.address() as { port: number }).port, hits, close: () => { srv.close(); rmSync(dir, { recursive: true, force: true }) } })
  }))
}

async function main() {
  const s = db()
  // 1. The fixture business and its owner, resolved like production.
  const { data: tenant } = await s.from("tenants").select("id, name, is_fixture").eq("name", FIXTURE_NAME).maybeSingle()
  if (!tenant?.is_fixture) throw new Error(`${FIXTURE_NAME} is missing or not flagged is_fixture; refusing to run against real data`)
  const { data: profiles } = await s.from("profiles").select("id, role").eq("tenant_id", tenant.id)
  const owners = (profiles ?? []).filter((p) => !/staff|crew/.test(p.role ?? "") && !["admin", "superadmin"].includes(p.role ?? ""))
  if (owners.length !== 1) throw new Error(`expected exactly one owner profile for the fixture, found ${owners.length}`)
  const owner = owners[0]
  const { data: authUser } = await s.auth.admin.getUserById(owner.id)
  if (!authUser?.user) throw new Error("the fixture owner profile has no login (auth user)")
  console.log(`fixture: ${tenant.name} (${tenant.id}); owner profile ${owner.id} role=${owner.role}, login ${authUser.user.email}`)
  const { data: prefsBefore } = await s.from("notification_prefs").select("*").eq("user_id", owner.id).maybeSingle()

  // 2. Test devices on the owner's login.
  const svc = await pushService()
  const keys = (() => { const e = createECDH("prime256v1"); e.generateKeys(); return { p256dh: e.getPublicKey("base64url"), auth: randomBytes(16).toString("base64url") } })()
  const tag = randomBytes(6).toString("hex")
  const dev = {
    expired: `https://fcm.googleapis.com/fcm/send/e2e-${tag}`,                 // real provider, expired subscription
    accepted: `https://127.0.0.1:${svc.port}/accepted-${tag}`,               // local push service: 201
    flaky: `https://127.0.0.1:${svc.port}/flaky-${tag}`,                     // 503, 503, then 201
    unreachable: `https://127.0.0.1:9/e2e-${tag}`,                           // nothing listening
  }
  const labels: Record<string, string> = { expired: "Chrome on macOS (e2e)", accepted: "Safari on macOS (e2e)", flaky: "Edge on Windows (e2e)", unreachable: "Firefox on Linux (e2e)" }
  await s.from("push_subscriptions").insert(Object.entries(dev).map(([k, endpoint]) => ({ user_id: owner.id, endpoint, platform: "web", device_label: labels[k], keys })))
  const testEndpoints = new Set(Object.values(dev))

  let campaignId = ""
  try {
    // 3. Campaign: draft -> approved -> scheduled -> expanded, scoped to the fixture business.
    const { data: c, error } = await s.from("notification_campaigns").insert({
      kind: "service", audience: { type: "business", tenant_id: tenant.id, label: `${tenant.name} (e2e)` }, channels: ["web"],
      title: "[E2E] pipeline check", body: "End-to-end test of the notification pipeline", url: "/dashboard/os",
      status: "draft", created_by_email: "e2e", approved_at: new Date().toISOString(), approved_by_email: "e2e", goal: { type: "destination", window_hours: 72 },
    }).select("*").single()
    if (error) throw new Error(error.message)
    campaignId = c.id
    await logEvents(s, [{ campaign_id: c.id, type: "created", actor: "e2e" }, { campaign_id: c.id, type: "approved", actor: "e2e", detail: { skipped_test: "automated e2e run" } }])
    const { data: sc } = await s.from("notification_campaigns").update({ status: "scheduled" }).eq("id", c.id).select("*").single()
    await expandCampaign(s, sc)

    // 4. Isolation: only this run's devices may be sent to.
    const { data: rows } = await s.from("notification_deliveries").select("id, user_id, endpoint, status").eq("campaign_id", c.id)
    const foreign = (rows ?? []).filter((r) => r.endpoint && !testEndpoints.has(r.endpoint))
    if (foreign.length) {
      await s.from("notification_deliveries").update({ status: "suppressed", stage: "manual", decision: "suppress" }).in("id", foreign.map((r) => r.id))
      console.log(`isolation: suppressed ${foreign.length} delivery(ies) to devices not created by this test`)
    }
    const { data: sendable } = await s.from("notification_deliveries").select("endpoint, user_id").eq("campaign_id", c.id).eq("status", "pending")
    if ((sendable ?? []).some((r) => !testEndpoints.has(r.endpoint!) || r.user_id !== owner.id)) throw new Error("isolation violated: a non-test device is queued")
    check((sendable ?? []).length === 4, "only the 4 test devices are queued")
    await s.from("notification_deliveries").update({ due_at: new Date().toISOString() }).eq("campaign_id", c.id).eq("status", "pending")   // ignore quiet hours for the test

    // 5. Send, walking the retry schedule without waiting (scoped to this campaign).
    for (let i = 0; i < 4; i++) {
      await dispatch(15000, { campaignId: c.id })
      await s.from("notification_deliveries").update({ due_at: new Date().toISOString() }).eq("campaign_id", c.id).eq("status", "pending")
    }
    const { data: ds } = await s.from("notification_deliveries").select("*").eq("campaign_id", c.id).not("endpoint", "is", null)
    const by = (e: string) => ds!.find((d) => d.endpoint === e)!
    const ex = by(dev.expired), ac = by(dev.accepted), fl = by(dev.flaky), un = by(dev.unreachable)
    check(ex.status === "dead" && ex.provider_status === 410 && ex.decision === "remove_device", `expired device removed: HTTP ${ex.provider_status} "${ex.provider_reason}"`)
    check(ac.status === "sent" && ac.provider_status === 201 && ac.attempts === 1, `accepted device sent on attempt ${ac.attempts} (HTTP ${ac.provider_status})`)
    check(fl.status === "sent" && fl.attempts === 3, `flaky device retried and sent on attempt ${fl.attempts}`)
    check(un.status === "failed" && un.attempts === 4 && un.decision === "give_up", `unreachable device gave up after ${un.attempts} attempts (${un.provider_reason})`)
    const { data: stillThere } = await s.from("push_subscriptions").select("endpoint").eq("endpoint", dev.expired)
    check(!stillThere?.length, "expired subscription deleted")
    check(svc.hits.get(`/flaky-${tag}`) === 3 && svc.hits.get(`/accepted-${tag}`) === 1, "push service saw exactly the expected requests")

    // 6. Outcome signals through the real endpoints, on the accepted device.
    for (const t of ["delivered"]) await post(eventPOST, { d: ac.id, type: t })
    await post(openedPOST, { d: ac.id })
    await post(eventPOST, { d: ac.id, type: "clicked" })
    await post(eventPOST, { d: ac.id, type: "destination" })
    const dup = await (await post(eventPOST, { d: ac.id, type: "destination" })).json()
    check(dup.duplicate === true, "a repeated signal is recorded once")
    await post(eventPOST, { d: fl.id, type: "complaint" })   // "Stop offers" from the flaky device
    const { data: prefsNow } = await s.from("notification_prefs").select("promotions").eq("user_id", owner.id).maybeSingle()
    check(prefsNow?.promotions === false, "complaint turned the owner's offers off")
    await dispatch(5000, { campaignId: c.id })                 // evaluates the goal (destination)

    // 7. Analytics exactly as the admin page reads them.
    const ov: any = await campaignAnalytics(s, c.id, new URLSearchParams())
    const stage = (k: string) => ov.pipeline.find((p: any) => p.key === k)
    console.log("pipeline:", ov.pipeline.map((p: any) => `${p.key}=${p.count}${p.dropped ? `(-${p.dropped})` : ""}`).join(" "))
    check(stage("send").count === 4 && stage("delivered").count === 1 && stage("delivered").dropped === 3, "pipeline: 4 sent, 1 delivered (browser receipt), 3 not")
    check(stage("opened").count === 1 && stage("clicked").count === 1 && stage("destination").count === 1 && stage("converted").count === 1, "pipeline: opened, clicked, destination, converted = 1")
    check(ov.kpis.complaints === 1, "kpis: 1 complaint")
    check(ov.cost.send_attempts === 9, `cost: ${ov.cost.send_attempts} provider calls recorded (1 + 1 + 3 + 4)`)
    check(ov.series.points.reduce((a: number, p: any) => a + p.sent, 0) === 2, "time series: 2 accepted sends")
    const br: any = await campaignAnalytics(s, c.id, new URLSearchParams({ stage: "delivered", by: "trade" }))
    check(br.rows.length === 1 && br.rows[0].value === "dog_walking", `segment breakdown by trade: ${JSON.stringify(br.rows)}`)
    const ls: any = await campaignAnalytics(s, c.id, new URLSearchParams({ list: "delivered", mode: "dropped" }))
    console.log("stopped at delivery:", ls.rows.map((r: any) => `${r.device}: ${r.reason} [${r.decision}]`).join(" | "))
    check(ls.total === 3, "person/device list shows the 3 undelivered devices with reasons")
    const tr: any = await campaignAnalytics(s, c.id, new URLSearchParams({ delivery: fl.id }))
    console.log("flaky trace:", tr.events.map((e: any) => `${e.type}${e.http_status != null ? `[${e.http_status}]` : ""}${e.decision && e.decision !== "none" ? `{${e.decision}}` : ""}`).join(" > "))
    check(tr.events.filter((e: any) => e.type === "retry_scheduled").length === 2, "flaky trace shows 2 scheduled retries before success")

    // 8. Admin actions on the failed delivery.
    check((await deliveryAction(s, c.id, "retry", un.id, "e2e")).ok, "manual retry accepted for a temporary failure")
    check((await deliveryAction(s, c.id, "suppress", un.id, "e2e")).ok, "manual suppress accepted")
    check(!(await deliveryAction(s, c.id, "retry", ex.id, "e2e")).ok, "retry refused for a removed device")
  } finally {
    // 9. Remove everything this run created and restore the owner's preferences.
    if (campaignId) await s.from("notification_campaigns").delete().eq("id", campaignId)
    await s.from("push_subscriptions").delete().in("endpoint", Object.values(dev))
    if (prefsBefore) await s.from("notification_prefs").upsert(prefsBefore, { onConflict: "user_id" })
    else await s.from("notification_prefs").delete().eq("user_id", owner.id)
    svc.close()
    console.log("cleaned up: campaign, deliveries, events, test devices; owner prefs restored")
  }
  console.log(failures ? `\n${failures} CHECK(S) FAILED` : "\nALL CHECKS PASSED")
  process.exit(failures ? 1 : 0)
}
main().catch((e) => { console.error("E2E ERROR", e); process.exit(1) })
