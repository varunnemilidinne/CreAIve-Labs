"use client"

// Admin: compose and send push notifications to app users.
// Server: /api/admin/notifications (admin + two-factor), lib/notifications.ts.

import { AdminMfaGate } from "@/lib/admin-mfa-gate"
import { useCallback, useEffect, useMemo, useState } from "react"
import { supabase } from "@/lib/supabase"
import { ArrowLeft, Activity, Loader2, Send, Smartphone } from "lucide-react"

type Kind = "service" | "promotion"
type Channel = "ios" | "web"
type AudienceType = "everyone" | "owners" | "staff" | "trade" | "business"
type Campaign = {
  id: string; created_at: string; send_at: string; kind: Kind; audience: { type: AudienceType; label?: string }
  channels: Channel[]; title: string; body: string; url: string | null; status: string
  audience_users: number; reached: number; devices: number; sent_count: number; failed_count: number; opened_count: number
  created_by_email: string | null
}
type Data = {
  stats: { iphones: number; browsers: number; opted_in: number; sent_30d: number; opened_30d: number; open_rate_30d: number | null }
  trades: { trade: string; businesses: number }[]
  businesses: { id: string; name: string; trade: string | null }[]
  history: Campaign[]
  limits: { title: number; body: number }
}

const C = { bg: "#f6f8fa", card: "#ffffff", line: "#d0d7de", soft: "#eaeef2", text: "#1f2328", muted: "#57606a", faint: "#6e7781", red: "#cc2020" }
const PAGES = [
  { label: "Their dashboard", value: "/login" },
  { label: "Notification settings", value: "/settings/notifications" },
  { label: "Custom page", value: "custom" },
]

async function authed(path: string, init?: RequestInit) {
  const { data: { session } } = await supabase.auth.getSession()
  if (!session) { window.location.href = "/login"; throw new Error("Not signed in") }
  const res = await fetch(path, { ...init, headers: { "Content-Type": "application/json", Authorization: `Bearer ${session.access_token}`, ...(init?.headers ?? {}) }, cache: "no-store" })
  const data = await res.json().catch(() => ({ error: `Unexpected response (${res.status})` }))
  return { ok: res.ok, status: res.status, data }
}

function Chip({ on, children, onClick, disabled }: { on: boolean; children: React.ReactNode; onClick: () => void; disabled?: boolean }) {
  return (
    <button type="button" onClick={onClick} disabled={disabled}
      style={{ border: `1px solid ${on ? C.text : C.line}`, background: on ? C.text : C.card, color: on ? "#fff" : C.text, borderRadius: 20, padding: "6px 12px", fontSize: 13, cursor: disabled ? "default" : "pointer", opacity: disabled ? 0.5 : 1 }}>
      {children}
    </button>
  )
}

const Label = ({ children }: { children: React.ReactNode }) => (
  <div style={{ fontWeight: 700, fontSize: 11, color: C.muted, margin: "16px 0 6px", textTransform: "uppercase", letterSpacing: 0.5 }}>{children}</div>
)
const input: React.CSSProperties = { border: `1px solid ${C.line}`, borderRadius: 8, padding: "9px 11px", background: C.card, width: "100%", fontSize: 14, color: C.text, fontFamily: "inherit" }
function btn(primary: boolean, disabled = false): React.CSSProperties {
  return { opacity: disabled ? 0.45 : 1, display: "inline-flex", alignItems: "center", gap: 7, padding: "9px 16px", borderRadius: 10, fontSize: 13, fontWeight: 700, cursor: disabled ? "default" : "pointer",
    background: primary ? C.red : C.card, color: primary ? "#fff" : C.text, border: primary ? "none" : `1px solid ${C.line}` }
}
const STATUS: Record<string, { bg: string; fg: string; label: string }> = {
  draft: { bg: C.soft, fg: C.muted, label: "Draft" },
  scheduled: { bg: "#ddf4ff", fg: "#0969da", label: "Scheduled" },
  sending: { bg: "#fff8c5", fg: "#9a6700", label: "Sending" },
  sent: { bg: "#dafbe1", fg: "#1a7f37", label: "Sent" },
  cancelled: { bg: C.soft, fg: C.muted, label: "Cancelled" },
  failed: { bg: "#ffebe9", fg: "#cf222e", label: "Failed" },
}

function NotificationsPage() {
  const [data, setData] = useState<Data | null>(null)
  const [error, setError] = useState("")
  const [setup, setSetup] = useState(false)

  const [kind, setKind] = useState<Kind>("service")
  const [aType, setAType] = useState<AudienceType>("everyone")
  const [trade, setTrade] = useState("")
  const [tenantId, setTenantId] = useState("")
  const [bizQuery, setBizQuery] = useState("")
  const [channels, setChannels] = useState<Channel[]>(["ios", "web"])
  const [title, setTitle] = useState("")
  const [body, setBody] = useState("")
  const [page, setPage] = useState("/login")
  const [customPath, setCustomPath] = useState("/")
  const [when, setWhen] = useState<"now" | "later">("now")
  const [goal, setGoal] = useState<"destination" | "tenant_activity">("destination")
  const [offerCost, setOfferCost] = useState("")
  const [draft, setDraft] = useState<{ id: string; key: string; tested: boolean } | null>(null)
  const [skipReason, setSkipReason] = useState("")
  const [sendAt, setSendAt] = useState("")

  const [count, setCount] = useState<{ audience_users: number; reached: number; devices: number } | null>(null)
  const [counting, setCounting] = useState(false)
  const [confirming, setConfirming] = useState(false)
  const [busy, setBusy] = useState<"" | "test" | "send">("")
  const [notice, setNotice] = useState("")

  const load = useCallback(async () => {
    try {
      const r = await authed("/api/admin/notifications")
      if (!r.ok) { setSetup(!!r.data.setup); throw new Error(r.data.error || `Request failed (${r.status})`) }
      setSetup(false); setError(""); setData(r.data)
    } catch (e) { setError(e instanceof Error ? e.message : "Could not load") }
  }, [])
  useEffect(() => { load() }, [load])

  const audience = useMemo(() => {
    if (aType === "trade") return trade ? { type: "trade", trade } : null
    if (aType === "business") return tenantId ? { type: "business", tenant_id: tenantId } : null
    return { type: aType }
  }, [aType, trade, tenantId])
  const url = page === "custom" ? customPath : page
  const limits = data?.limits ?? { title: 50, body: 150 }
  const valid = !!audience && channels.length > 0 && title.trim().length > 0 && title.length <= limits.title && body.trim().length > 0 && body.length <= limits.body
    && (page !== "custom" || /^\/[A-Za-z0-9/_\-?=&.%]*$/.test(customPath)) && (when === "now" || !!sendAt)

  const payload = useCallback(() => ({
    kind, audience, channels, title: title.trim(), body: body.trim(), url,
    send_at: when === "later" && sendAt ? new Date(sendAt).toISOString() : null,
    goal: { type: goal, window_hours: 72 }, offer_cost_usd: Number(offerCost) || 0,
  }), [kind, audience, channels, title, body, url, when, sendAt, goal, offerCost])

  // A draft is tied to the exact message; editing the message makes a new draft (the old one is cancelled).
  const draftKey = JSON.stringify({ kind, audience, channels, title: title.trim(), body: body.trim(), url, goal, offerCost })
  async function ensureDraft(): Promise<{ id: string; tested: boolean } | null> {
    if (draft && draft.key === draftKey) return draft
    if (draft) await authed("/api/admin/notifications", { method: "POST", body: JSON.stringify({ action: "cancel", id: draft.id }) })
    const r = await authed("/api/admin/notifications", { method: "POST", body: JSON.stringify({ action: "draft", ...payload() }) })
    if (!r.ok) { setNotice(r.data.error); return null }
    const d = { id: r.data.campaign.id as string, key: draftKey, tested: false }
    setDraft(d)
    return d
  }

  // Live audience count.
  useEffect(() => {
    setConfirming(false)
    if (!audience || channels.length === 0 || setup) { setCount(null); return }
    const t = setTimeout(async () => {
      setCounting(true)
      const r = await authed("/api/admin/notifications", { method: "POST", body: JSON.stringify({ action: "preview", kind, audience, channels, title: "x", body: "x" }) }).catch(() => null)
      setCounting(false)
      if (r?.ok) setCount(r.data)
    }, 350)
    return () => clearTimeout(t)
  }, [audience, channels, kind, setup])

  async function sendTest() {
    setBusy("test"); setNotice("")
    const d = await ensureDraft()
    if (!d) { setBusy(""); return }
    const r = await authed("/api/admin/notifications", { method: "POST", body: JSON.stringify({ action: "test", id: d.id }) })
    setBusy("")
    if (!r.ok) { setNotice(r.data.error); return }
    const t = r.data.test_result
    setDraft({ ...d, key: draftKey, tested: true })
    setNotice(t.devices ? `Test sent to ${t.accepted} of your ${t.devices} devices.${t.accepted < t.devices ? " " + t.results.filter((x: any) => x.result !== "sent").map((x: any) => `${x.device}: ${x.reason ?? x.result}`).join("; ") : ""}` : r.data.note)
    load()
  }

  async function send() {
    setBusy("send"); setNotice("")
    const d = await ensureDraft()
    if (!d) { setBusy(""); return }
    const ap = await authed("/api/admin/notifications", { method: "POST", body: JSON.stringify({ action: "approve", id: d.id, skip_test_reason: d.tested ? undefined : skipReason }) })
    if (!ap.ok) { setBusy(""); setNotice(ap.data.error); return }
    const r = await authed("/api/admin/notifications", { method: "POST", body: JSON.stringify({ action: "send", id: d.id, send_at: payload().send_at }) })
    setBusy(""); setConfirming(false)
    if (!r.ok) { setNotice(r.data.error); return }
    setDraft(null); setSkipReason(""); setTitle(""); setBody("")
    window.location.href = `/dashboard/notifications/${d.id}`
  }

  async function cancel(id: string) {
    const r = await authed("/api/admin/notifications", { method: "POST", body: JSON.stringify({ action: "cancel", id }) })
    setNotice(r.ok ? "Cancelled." : r.data.error)
    load()
  }

  const toggleChannel = (ch: Channel) => setChannels((cs) => cs.includes(ch) ? cs.filter((x) => x !== ch) : [...cs, ch])
  const bizMatches = (data?.businesses ?? []).filter((b) => bizQuery && b.name?.toLowerCase().includes(bizQuery.toLowerCase())).slice(0, 8)
  const chosenBiz = data?.businesses.find((b) => b.id === tenantId)
  const s = data?.stats

  return (
    <div style={{ minHeight: "100vh", background: C.bg, color: C.text, fontFamily: "var(--font-geist-sans), system-ui, -apple-system, sans-serif" }}>
      <style>{`@keyframes spin{to{transform:rotate(360deg)}} .nt-grid{display:grid;grid-template-columns:minmax(0,1fr) 320px;gap:16px}
        .nt-stats{display:grid;grid-template-columns:repeat(4,minmax(0,1fr));gap:12px}
        @media (max-width:900px){.nt-grid{grid-template-columns:1fr}.nt-stats{grid-template-columns:repeat(2,minmax(0,1fr))}}
        .nt-table td,.nt-table th{padding:9px 8px;text-align:left;font-size:13px}.nt-table th{color:${C.muted};font-weight:600;border-bottom:1px solid ${C.line}}.nt-table td{border-bottom:1px solid ${C.soft}}`}</style>

      <header style={{ borderBottom: `1px solid ${C.line}`, background: C.card, padding: "16px 24px", display: "flex", alignItems: "center", justifyContent: "space-between", gap: 12, flexWrap: "wrap" }}>
        <a href="/dashboard" style={{ display: "flex", alignItems: "center", gap: 8, color: C.muted, fontSize: 13, textDecoration: "none" }}><ArrowLeft size={14} /> Admin dashboard</a>
        <a href="/dashboard/ops" style={{ ...btn(false), textDecoration: "none" }}><Activity size={14} /> Production health</a>
      </header>

      <main style={{ maxWidth: 1200, margin: "0 auto", padding: "32px 24px 80px" }}>
        <h1 style={{ fontSize: 26, fontWeight: 900, margin: 0, letterSpacing: -0.6 }}>Notifications</h1>
        <p style={{ color: C.muted, fontSize: 13, margin: "6px 0 24px" }}>Send a push notification to every signed-in user, a group, or one business. Messages sent between 9 PM and 8 AM are held until 8 AM in each person&apos;s time zone.</p>

        {error && <div style={{ background: "#ffebe9", border: "1px solid #ff818266", borderRadius: 10, padding: "12px 16px", color: "#cf222e", fontSize: 13, marginBottom: 20 }}>{error}</div>}
        {setup && <div style={{ background: "#fff8c5", border: "1px solid #d4a72c55", borderRadius: 10, padding: "12px 16px", color: "#6b4f00", fontSize: 13, marginBottom: 20 }}>Run <code>sql/migration_notifications.sql</code> in the Supabase SQL editor, or run the &quot;Notifications dispatch&quot; workflow in GitHub Actions once, then reload.</div>}
        {!data && !error && <p style={{ color: C.muted }}><Loader2 size={14} style={{ animation: "spin 1s linear infinite", verticalAlign: -2 }} /> Loading</p>}

        {data && s && (
          <>
            <div className="nt-stats" style={{ marginBottom: 18 }}>
              {[
                [s.iphones, "iPhones reachable"],
                [s.browsers, "Browsers reachable"],
                [s.opted_in, "Opted in to offers and tips"],
                [s.open_rate_30d === null ? "-" : `${Math.round(s.open_rate_30d * 100)}%`, `Open rate, last 30 days (${s.opened_30d} of ${s.sent_30d})`],
              ].map(([n, l]) => (
                <div key={String(l)} style={{ background: C.card, border: `1px solid ${C.line}`, borderRadius: 10, padding: 16 }}>
                  <div style={{ fontSize: 24, fontWeight: 800 }}>{n}</div>
                  <div style={{ color: C.muted, fontSize: 12, marginTop: 2 }}>{l}</div>
                </div>
              ))}
            </div>

            <div className="nt-grid">
              <section style={{ background: C.card, border: `1px solid ${C.line}`, borderRadius: 10, padding: "4px 18px 18px" }}>
                <Label>Type</Label>
                <div style={{ display: "flex", gap: 6 }}>
                  <Chip on={kind === "service"} onClick={() => setKind("service")}>Service update</Chip>
                  <Chip on={kind === "promotion"} onClick={() => setKind("promotion")}>Promotion</Chip>
                </div>
                <div style={{ color: C.faint, fontSize: 12, marginTop: 5 }}>
                  {kind === "promotion" ? `Promotions go only to people who turned on "Offers and tips" (${s.opted_in} so far). Apple requires that opt-in.` : "Product changes, service notices and account messages. Goes to everyone in the audience."}
                </div>

                <Label>Audience</Label>
                <div style={{ display: "flex", gap: 6, flexWrap: "wrap" }}>
                  {([["everyone", "Everyone"], ["owners", "Business owners"], ["staff", "Staff and crew"], ["trade", "By trade"], ["business", "One business"]] as [AudienceType, string][]).map(([v, l]) => (
                    <Chip key={v} on={aType === v} onClick={() => setAType(v)}>{l}</Chip>
                  ))}
                </div>
                {aType === "trade" && (
                  <div style={{ display: "flex", gap: 6, flexWrap: "wrap", marginTop: 8 }}>
                    {data.trades.map((t) => <Chip key={t.trade} on={trade === t.trade} onClick={() => setTrade(t.trade)}>{t.trade} ({t.businesses})</Chip>)}
                  </div>
                )}
                {aType === "business" && (
                  <div style={{ marginTop: 8 }}>
                    {chosenBiz
                      ? <div style={{ display: "flex", alignItems: "center", gap: 8 }}><Chip on onClick={() => {}}>{chosenBiz.name}</Chip><button type="button" onClick={() => { setTenantId(""); setBizQuery("") }} style={{ ...btn(false), padding: "5px 10px" }}>Change</button></div>
                      : <>
                          <input style={input} placeholder="Search businesses by name" value={bizQuery} onChange={(e) => setBizQuery(e.target.value)} />
                          {bizMatches.length > 0 && (
                            <div style={{ border: `1px solid ${C.line}`, borderRadius: 8, marginTop: 4 }}>
                              {bizMatches.map((b) => (
                                <button key={b.id} type="button" onClick={() => setTenantId(b.id)} style={{ display: "block", width: "100%", textAlign: "left", padding: "8px 11px", background: "none", border: "none", borderBottom: `1px solid ${C.soft}`, cursor: "pointer", fontSize: 13 }}>
                                  {b.name} <span style={{ color: C.faint }}>{b.trade}</span>
                                </button>
                              ))}
                            </div>
                          )}
                        </>}
                  </div>
                )}

                <Label>Send to</Label>
                <div style={{ display: "flex", gap: 6 }}>
                  <Chip on={channels.includes("ios")} onClick={() => toggleChannel("ios")}>iPhone app</Chip>
                  <Chip on={channels.includes("web")} onClick={() => toggleChannel("web")}>Browser</Chip>
                </div>

                <Label>Title</Label>
                <input style={input} value={title} maxLength={limits.title} onChange={(e) => setTitle(e.target.value)} placeholder="New: AI answers calls in Spanish" />
                <div style={{ color: title.length > limits.title ? "#cf222e" : C.faint, fontSize: 12, marginTop: 5 }}>{title.length} / {limits.title} characters</div>

                <Label>Message</Label>
                <textarea style={{ ...input, resize: "vertical" }} rows={3} value={body} maxLength={limits.body} onChange={(e) => setBody(e.target.value)} placeholder="Your phone agent now speaks Spanish. Turn it on in Settings." />
                <div style={{ color: C.faint, fontSize: 12, marginTop: 5 }}>{body.length} / {limits.body} characters</div>

                <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit,minmax(220px,1fr))", gap: 12 }}>
                  <div>
                    <Label>Opens when tapped</Label>
                    <select style={input} value={page} onChange={(e) => setPage(e.target.value)}>
                      {PAGES.map((p) => <option key={p.value} value={p.value}>{p.label}</option>)}
                    </select>
                    {page === "custom" && <input style={{ ...input, marginTop: 6 }} value={customPath} onChange={(e) => setCustomPath(e.target.value)} placeholder="/dashboard/restaurant/orders" />}
                  </div>
                  <div>
                    <Label>When</Label>
                    <div style={{ display: "flex", gap: 6 }}>
                      <Chip on={when === "now"} onClick={() => setWhen("now")}>Send now</Chip>
                      <Chip on={when === "later"} onClick={() => setWhen("later")}>Schedule</Chip>
                    </div>
                    {when === "later" && <input type="datetime-local" style={{ ...input, marginTop: 6 }} value={sendAt} onChange={(e) => setSendAt(e.target.value)} />}
                  </div>
                </div>

                <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit,minmax(220px,1fr))", gap: 12 }}>
                  <div>
                    <Label>Success means</Label>
                    <select style={input} value={goal} onChange={(e) => setGoal(e.target.value as "destination" | "tenant_activity")}>
                      <option value="destination">They reach the page it opens</option>
                      <option value="tenant_activity">A new order, booking or job in their business</option>
                    </select>
                    <div style={{ color: C.faint, fontSize: 12, marginTop: 5 }}>Counted within 72 hours of opening it.</div>
                  </div>
                  <div>
                    <Label>Offer cost per conversion (optional)</Label>
                    <input style={input} inputMode="decimal" value={offerCost} onChange={(e) => setOfferCost(e.target.value.replace(/[^0-9.]/g, ""))} placeholder="0.00" />
                    <div style={{ color: C.faint, fontSize: 12, marginTop: 5 }}>For discounts or credits. Push itself costs nothing per message.</div>
                  </div>
                </div>

                {notice && <div style={{ background: C.bg, border: `1px solid ${C.line}`, borderRadius: 8, padding: "9px 11px", fontSize: 13, marginTop: 14 }}>{notice}</div>}

                {confirming && count ? (
                  <div style={{ border: `1px solid ${C.red}55`, background: "#fff5f5", borderRadius: 10, padding: 14, marginTop: 16 }}>
                    <div style={{ fontWeight: 800, marginBottom: 6 }}>Send this {kind === "promotion" ? "promotion" : "service update"}?</div>
                    <div style={{ fontSize: 13, color: C.muted, lineHeight: 1.6 }}>
                      &quot;{title}&quot; goes to {count.reached} people on {count.devices} devices{when === "later" && sendAt ? `, on ${new Date(sendAt).toLocaleString()}` : ", now"}.
                      {count.audience_users > count.reached && ` ${count.audience_users - count.reached} people in this audience have no device set up and will not get it.`}
                      {" "}This cannot be unsent.
                    </div>
                    <div style={{ fontSize: 13, marginTop: 10, lineHeight: 1.6 }}>
                      {draft?.tested && draft.key === draftKey
                        ? <span style={{ color: "#1a7f37", fontWeight: 600 }}>Test sent to your devices. Sending records your approval.</span>
                        : <>
                            <span style={{ color: "#9a6700", fontWeight: 600 }}>No test was sent for this exact message.</span>
                            <input style={{ ...input, marginTop: 6 }} value={skipReason} onChange={(e) => setSkipReason(e.target.value)} placeholder="Reason for sending without a test (recorded with your approval)" />
                          </>}
                    </div>
                    <div style={{ display: "flex", gap: 8, justifyContent: "flex-end", marginTop: 12 }}>
                      <button type="button" onClick={() => setConfirming(false)} style={btn(false)}>Back</button>
                      <button type="button" onClick={send} disabled={busy !== "" || (!(draft?.tested && draft.key === draftKey) && skipReason.trim().length < 5)} style={btn(true, busy !== "" || (!(draft?.tested && draft.key === draftKey) && skipReason.trim().length < 5))}>
                        {busy === "send" ? <Loader2 size={14} style={{ animation: "spin 1s linear infinite" }} /> : <Send size={14} />} {when === "later" ? "Approve and schedule" : "Approve and send"}
                      </button>
                    </div>
                  </div>
                ) : (
                  <div style={{ display: "flex", gap: 8, justifyContent: "flex-end", flexWrap: "wrap", marginTop: 18 }}>
                    <button type="button" onClick={sendTest} disabled={!valid || busy !== ""} style={btn(false, !valid || busy !== "")}>
                      {busy === "test" ? <Loader2 size={14} style={{ animation: "spin 1s linear infinite" }} /> : <Smartphone size={14} />} Send test to my devices
                    </button>
                    <button type="button" onClick={() => setConfirming(true)} disabled={!valid || !count || count.reached === 0 || busy !== ""} style={btn(true, !valid || !count || count.reached === 0 || busy !== "")}>
                      {counting ? "Counting..." : count ? (count.reached === 0 ? "Nobody reachable in this audience" : `Review and send to ${count.reached} ${count.reached === 1 ? "person" : "people"}`) : "Review and send"}
                    </button>
                  </div>
                )}
              </section>

              <aside>
                <div style={{ background: "linear-gradient(160deg,#2b3a55,#6d4f7a)", borderRadius: 34, padding: "22px 14px", minHeight: 420, color: "#fff" }}>
                  <div style={{ textAlign: "center", fontSize: 52, fontWeight: 300, margin: "10px 0 2px" }}>9:41</div>
                  <div style={{ textAlign: "center", fontSize: 13, opacity: 0.85, marginBottom: 22 }}>{new Date().toLocaleDateString(undefined, { weekday: "long", month: "long", day: "numeric" })}</div>
                  <div style={{ background: "rgba(255,255,255,.9)", color: "#111", borderRadius: 16, padding: "10px 12px", display: "flex", gap: 10 }}>
                    <div style={{ width: 34, height: 34, flexShrink: 0, borderRadius: 8, background: "#111", display: "flex", alignItems: "center", justifyContent: "center", color: "#e05555", fontWeight: 900 }}>C</div>
                    <div style={{ flex: 1, minWidth: 0 }}>
                      <div style={{ display: "flex", gap: 6 }}><span style={{ fontWeight: 700, fontSize: 13, flex: 1, overflowWrap: "anywhere" }}>{title || "Your title"}</span><span style={{ fontSize: 11, color: "#555" }}>now</span></div>
                      <div style={{ fontSize: 13, lineHeight: 1.3, overflowWrap: "anywhere" }}>{body || "Your message appears here."}</div>
                    </div>
                  </div>
                </div>
                <div style={{ color: C.faint, fontSize: 12, textAlign: "center", marginTop: 6 }}>Preview on an iPhone lock screen</div>
                {count && <div style={{ color: C.muted, fontSize: 12, textAlign: "center", marginTop: 10 }}>Audience: {count.audience_users} people, {count.reached} reachable on {count.devices} devices</div>}
              </aside>
            </div>

            <section style={{ background: C.card, border: `1px solid ${C.line}`, borderRadius: 10, padding: 18, marginTop: 16, overflowX: "auto" }}>
              <div style={{ fontWeight: 800, fontSize: 16, marginBottom: 6 }}>History</div>
              {data.history.length === 0 ? <p style={{ color: C.muted, fontSize: 13 }}>Nothing sent yet.</p> : (
                <table className="nt-table" style={{ width: "100%", borderCollapse: "collapse", minWidth: 760 }}>
                  <thead><tr><th>When</th><th>Title</th><th>Type</th><th>Audience</th><th>Reached</th><th>Delivered</th><th>Opened</th><th>Status</th><th></th></tr></thead>
                  <tbody>
                    {data.history.map((c) => {
                      const st = STATUS[c.status] ?? STATUS.sent
                      const expanded = c.status !== "scheduled" && c.status !== "draft"
                      return (
                        <tr key={c.id}>
                          <td style={{ whiteSpace: "nowrap" }}>{new Date(c.send_at).toLocaleString(undefined, { month: "short", day: "numeric", hour: "numeric", minute: "2-digit" })}</td>
                          <td title={c.body}>{c.status === "draft" ? c.title : <a href={`/dashboard/notifications/${c.id}`} style={{ color: C.text, fontWeight: 600 }}>{c.title}</a>}</td>
                          <td>{c.kind === "promotion" ? "Promotion" : "Service update"}</td>
                          <td>{c.audience?.label ?? c.audience?.type}</td>
                          <td>{expanded ? c.reached : "-"}</td>
                          <td>{expanded ? `${c.sent_count} of ${c.devices}` : "-"}</td>
                          <td>{expanded && c.sent_count ? `${c.opened_count} (${Math.round((c.opened_count / c.sent_count) * 100)}%)` : "-"}</td>
                          <td><span style={{ background: st.bg, color: st.fg, borderRadius: 20, padding: "2px 8px", fontSize: 11, fontWeight: 700 }}>{st.label}</span></td>
                          <td>{(c.status === "scheduled" || c.status === "sending") && <button type="button" onClick={() => cancel(c.id)} style={{ ...btn(false), padding: "4px 10px", fontSize: 12 }}>Cancel</button>}</td>
                        </tr>
                      )
                    })}
                  </tbody>
                </table>
              )}
            </section>
          </>
        )}
      </main>
    </div>
  )
}

export default function Page() {
  return <AdminMfaGate><NotificationsPage /></AdminMfaGate>
}
