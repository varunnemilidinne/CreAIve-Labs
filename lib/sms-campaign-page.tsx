"use client"

import { useEffect, useState } from "react"
import { supabase } from "@/lib/supabase"

interface Props { accent: string }

const FILTERS = [
  { id: "all", label: "All Customers", desc: "Everyone in your list" },
  { id: "inactive", label: "Inactive 6+ wks", desc: "Win them back" },
  { id: "vip", label: "VIP (3+ visits)", desc: "Your best customers" },
  { id: "recent", label: "Recent (2 wks)", desc: "Follow up while fresh" },
]

const TEMPLATES = [
  { label: "Win-back", text: "Hey {name}! We miss you — book this week for priority scheduling. Reply STOP to opt out." },
  { label: "Promo", text: "Hi {name}! Special offer this week only. Mention this text when you call to book. Reply STOP to opt out." },
  { label: "Seasonal", text: "Hi {name}! Spring is here — time to get on the schedule. Give us a call anytime. Reply STOP to opt out." },
  { label: "Check-in", text: "Hey {name}, it's been a while! We'd love to see you again. Call us or reply to book. Reply STOP to opt out." },
  { label: "Holiday", text: "Happy holidays {name}! Spots are filling fast — book now before we're full. Reply STOP to opt out." },
]

const WEEKDAYS = ["Sunday", "Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday"]

const STATUS_COLOR: Record<string, string> = {
  sent: "#50c8a0",
  pending: "#e0a030",
  active: "#4a9edd",
  cancelled: "#555",
  recurring_run: "#50c8a0",
}

const STATUS_LABEL: Record<string, string> = {
  sent: "Sent",
  pending: "Scheduled",
  active: "Auto-running",
  cancelled: "Cancelled",
  recurring_run: "Sent (auto)",
}

export default function SmsCampaignPage({ accent }: Props) {
  const [tenantId, setTenantId] = useState<string | null>(null)
  const [autoReview, setAutoReview] = useState(false)
  const [googleLink, setGoogleLink] = useState<string | null>(null)
  const [togglingReview, setTogglingReview] = useState(false)
  const [tab, setTab] = useState<"now" | "scheduled" | "recurring">("now")
  const [filter, setFilter] = useState("all")
  const [message, setMessage] = useState("")
  const [customerCount, setCustomerCount] = useState<number | null>(null)
  const [customLimit, setCustomLimit] = useState<string>("")

  // Scheduled
  const [schedDate, setSchedDate] = useState("")
  const [schedTime, setSchedTime] = useState("09:00")

  // Recurring
  const [recurring, setRecurring] = useState<"daily" | "weekly" | "monthly">("weekly")
  const [recurringDay, setRecurringDay] = useState(1)
  const [recurringTime, setRecurringTime] = useState("09:00")

  const [sending, setSending] = useState(false)
  const [confirm, setConfirm] = useState(false)
  const [result, setResult] = useState<{ sent?: number; failed?: number; scheduled?: boolean; automated?: boolean } | null>(null)
  const [error, setError] = useState("")
  const [campaigns, setCampaigns] = useState<any[]>([])

  useEffect(() => { init() }, [])

  async function init() {
    const { data: { user } } = await supabase.auth.getUser()
    if (!user) return
    const { data: prof } = await supabase.from("profiles").select("tenant_id").eq("id", user.id).single()
    const tid = prof?.tenant_id
    if (!tid) return
    setTenantId(tid)
    fetchCount(tid, "all")
    loadCampaigns(tid)

    // Load review automation toggle + google link
    const [settingsRes, tenantRes] = await Promise.all([
      supabase.from("tenant_settings").select("feature_reviews").eq("tenant_id", tid).maybeSingle(),
      supabase.from("tenants").select("google_review_link").eq("id", tid).maybeSingle(),
    ])
    setAutoReview(settingsRes.data?.feature_reviews ?? false)
    setGoogleLink(tenantRes.data?.google_review_link ?? null)

    // Default schedule date to tomorrow
    const tomorrow = new Date()
    tomorrow.setDate(tomorrow.getDate() + 1)
    setSchedDate(tomorrow.toISOString().split("T")[0])
  }

  async function fetchCount(tid: string, f: string) {
    setCustomerCount(null)
    const res = await fetch(`/api/sms-campaign/count?tenantId=${tid}&filter=${f}`)
    const data = await res.json()
    setCustomerCount(data.count ?? 0)
  }

  function selectFilter(f: string) {
    setFilter(f)
    if (tenantId) fetchCount(tenantId, f)
  }

  async function loadCampaigns(tid: string) {
    const res = await fetch(`/api/sms-campaign?tenantId=${tid}`)
    const data = await res.json()
    setCampaigns(data.campaigns ?? [])
  }

  async function handleSend() {
    if (!tenantId || !message.trim()) return
    setSending(true)
    setError("")
    setResult(null)
    setConfirm(false)

    const body: any = { tenantId, message, filter, mode: tab, limit: customLimit ? Number(customLimit) : undefined }

    if (tab === "scheduled") {
      body.scheduledAt = new Date(`${schedDate}T${schedTime}:00`).toISOString()
    }
    if (tab === "recurring") {
      body.recurring = recurring
      body.recurringDay = recurringDay
      body.recurringTime = recurringTime
    }

    const res = await fetch("/api/sms-campaign", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(body),
    })
    const data = await res.json()
    setSending(false)

    if (data.error) {
      setError(data.error)
    } else {
      setResult(data)
      setMessage("")
      if (tenantId) loadCampaigns(tenantId)
    }
  }

  async function toggleReviewAuto() {
    if (!tenantId) return
    setTogglingReview(true)
    const next = !autoReview
    await supabase.from("tenant_settings").upsert(
      { tenant_id: tenantId, feature_reviews: next, updated_at: new Date().toISOString() },
      { onConflict: "tenant_id" }
    )
    setAutoReview(next)
    setTogglingReview(false)
  }

  async function cancelCampaign(id: string) {
    await fetch("/api/sms-campaign/cancel", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ id }),
    })
    if (tenantId) loadCampaigns(tenantId)
  }

  const activeCampaigns = campaigns.filter(c => c.status === "pending" || c.status === "active")
  const historyCampaigns = campaigns.filter(c => c.status === "sent" || c.status === "cancelled" || c.status === "recurring_run")

  const canSend = message.trim().length > 0 && (customerCount ?? 0) > 0

  return (
    <div style={{ padding: "20px 16px", maxWidth: 860, margin: "0 auto" }}>

      {/* Header */}
      <div style={{ marginBottom: 24 }}>
        <div style={{ display: "flex", alignItems: "center", gap: 10, marginBottom: 4 }}>
          <h1 style={{ fontSize: 22, fontWeight: 900, margin: 0 }}>SMS Campaigns</h1>
        </div>
        <p style={{ color: "#444", fontSize: 13, margin: 0 }}>Text your customers — send now, schedule for later, or automate on a schedule.</p>
      </div>

      {/* Trigger Automations */}
      <div style={{ background: "#0a0a0a", border: `1px solid ${autoReview ? "#50c8a044" : "#111"}`, borderRadius: 14, padding: 16, marginBottom: 16 }}>
        <div style={{ fontSize: 11, color: "#444", fontWeight: 700, textTransform: "uppercase", letterSpacing: 0.5, marginBottom: 12 }}>
          Trigger Automations
        </div>

        {/* After appointment → Google review */}
        <div style={{
          background: autoReview ? "#50c8a010" : "#111",
          border: `1px solid ${autoReview ? "#50c8a044" : "#1a1a1a"}`,
          borderRadius: 12, padding: "14px 16px",
          display: "flex", alignItems: "center", gap: 14,
        }}>
          <div style={{
            width: 44, height: 44, borderRadius: 12, flexShrink: 0,
            background: autoReview ? "#50c8a018" : "#0a0a0a",
            border: `1px solid ${autoReview ? "#50c8a044" : "#222"}`,
            display: "flex", alignItems: "center", justifyContent: "center", fontSize: 13, fontWeight: 900, color: "#50c8a0",
          }}>
            RV
          </div>
          <div style={{ flex: 1, minWidth: 0 }}>
            <div style={{ fontSize: 14, fontWeight: 800, color: "#fff", marginBottom: 3 }}>
              After Appointment Done → Google Review
            </div>
            <div style={{ fontSize: 12, color: "#555", lineHeight: 1.5 }}>
              {autoReview
                ? googleLink
                  ? `ON — customers get your review link automatically when marked done`
                  : `ON but no Google review link set — go to Reviews page to add one`
                : "OFF — customers won't receive a review request automatically"}
            </div>
            {autoReview && !googleLink && (
              <div style={{ fontSize: 11, color: "#e0a030", marginTop: 4 }}>
                Set your Google review link in the Reviews page to activate
              </div>
            )}
            {autoReview && googleLink && (
              <div style={{ fontSize: 11, color: "#50c8a0", marginTop: 4 }}>
                 Sending to: <span style={{ color: "#888" }}>{googleLink.length > 45 ? googleLink.slice(0, 45) + "…" : googleLink}</span>
              </div>
            )}
          </div>
          {/* Toggle switch */}
          <button
            onClick={toggleReviewAuto}
            disabled={togglingReview}
            style={{
              flexShrink: 0, width: 48, height: 26, borderRadius: 13,
              background: autoReview ? "#50c8a0" : "#333",
              border: "none", cursor: "pointer", position: "relative",
              transition: "background 0.2s", opacity: togglingReview ? 0.6 : 1,
            }}>
            <span style={{
              position: "absolute", top: 3,
              left: autoReview ? 25 : 3,
              width: 20, height: 20, borderRadius: "50%",
              background: "#fff", transition: "left 0.2s",
              boxShadow: "0 1px 3px rgba(0,0,0,0.4)",
            }} />
          </button>
        </div>
      </div>

      {/* Active / recurring campaigns banner */}
      {activeCampaigns.length > 0 && (
        <div style={{ background: "#0a0a0a", border: "1px solid #111", borderRadius: 14, marginBottom: 16, overflow: "hidden" }}>
          <div style={{ padding: "12px 16px", borderBottom: "1px solid #111" }}>
            <span style={{ fontSize: 12, fontWeight: 700, color: "#444", textTransform: "uppercase", letterSpacing: 0.5 }}>
              Active — {activeCampaigns.length} Running
            </span>
          </div>
          {activeCampaigns.map((c, i) => (
            <div key={c.id} style={{ padding: "14px 16px", borderBottom: i < activeCampaigns.length - 1 ? "1px solid #0f0f0f" : "none", display: "flex", justifyContent: "space-between", alignItems: "center", gap: 12 }}>
              <div style={{ flex: 1 }}>
                <div style={{ display: "flex", alignItems: "center", gap: 8, marginBottom: 4 }}>
                  <span style={{ fontSize: 10, fontWeight: 700, color: STATUS_COLOR[c.status] ?? "#555", background: (STATUS_COLOR[c.status] ?? "#555") + "22", padding: "2px 8px", borderRadius: 20, textTransform: "uppercase" }}>
                    {c.mode === "recurring" ? `Auto · ${c.recurring}` : "Scheduled"}
                  </span>
                  <span style={{ fontSize: 11, color: "#333" }}>
                    {c.mode === "recurring"
                      ? `Next: ${c.next_run_at ? new Date(c.next_run_at).toLocaleString() : "—"}`
                      : `Sends: ${c.scheduled_at ? new Date(c.scheduled_at).toLocaleString() : "—"}`}
                  </span>
                </div>
                <div style={{ fontSize: 13, color: "#888", lineHeight: 1.5 }}>{c.message}</div>
                <div style={{ fontSize: 11, color: "#333", marginTop: 4 }}>Audience: {c.filter ?? "all"}</div>
              </div>
              <button onClick={() => cancelCampaign(c.id)}
                style={{ background: "none", border: "1px solid #e0555533", borderRadius: 8, padding: "6px 12px", color: "#e05555", fontSize: 11, fontWeight: 600, cursor: "pointer", flexShrink: 0 }}>
                Cancel
              </button>
            </div>
          ))}
        </div>
      )}

      {/* Mode tabs */}
      <div style={{ display: "flex", gap: 6, marginBottom: 16, background: "#0a0a0a", padding: 6, borderRadius: 12, border: "1px solid #111" }}>
        {([
          ["now", "Send Now"],
          ["scheduled", "Schedule"],
          ["recurring", "Automate"],
        ] as const).map(([key, label]) => (
          <button key={key} onClick={() => { setTab(key); setResult(null); setConfirm(false) }}
            style={{
              flex: 1, padding: "10px", borderRadius: 8,
              background: tab === key ? accent + "22" : "transparent",
              border: `1px solid ${tab === key ? accent + "55" : "transparent"}`,
              color: tab === key ? accent : "#555",
              fontSize: 13, fontWeight: 700, cursor: "pointer",
            }}>
            {label}
          </button>
        ))}
      </div>

      {/* Audience */}
      <div style={{ background: "#0a0a0a", border: "1px solid #111", borderRadius: 14, padding: 16, marginBottom: 14 }}>
        <div style={{ fontSize: 11, color: "#444", fontWeight: 700, textTransform: "uppercase", letterSpacing: 0.5, marginBottom: 12 }}>Audience</div>
        <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(150px, 1fr))", gap: 8 }}>
          {FILTERS.map(f => (
            <div key={f.id} onClick={() => selectFilter(f.id)}
              style={{
                background: filter === f.id ? accent + "15" : "#111",
                border: `1px solid ${filter === f.id ? accent + "55" : "#1a1a1a"}`,
                borderRadius: 10, padding: "10px 12px", cursor: "pointer",
              }}>
              <div style={{ fontSize: 12, fontWeight: 700, color: filter === f.id ? accent : "#bbb", marginBottom: 2 }}>{f.label}</div>
              <div style={{ fontSize: 11, color: "#444" }}>{f.desc}</div>
            </div>
          ))}
        </div>
        <div style={{ marginTop: 10, padding: "10px 12px", background: "#111", borderRadius: 8 }}>
          <div style={{ display: "flex", gap: 16, alignItems: "center", flexWrap: "wrap" }}>
            <span style={{ fontSize: 13, color: "#555" }}>
              Recipients: <strong style={{ color: accent }}>{customerCount === null ? "..." : customerCount}</strong>
            </span>
            {(customerCount ?? 0) > 0 && (
              <span style={{ fontSize: 13, color: "#555" }}>
                Est. cost: <strong style={{ color: "#888" }}>${((customLimit ? Math.min(Number(customLimit), customerCount!) : customerCount!) * 0.01).toFixed(2)}</strong>
              </span>
            )}
          </div>
          {(customerCount ?? 0) > 0 && (
            <div style={{ display: "flex", alignItems: "center", gap: 8, marginTop: 8 }}>
              <span style={{ fontSize: 12, color: "#444" }}>Send to:</span>
              <input
                type="number"
                min={1}
                max={customerCount ?? 999}
                value={customLimit}
                onChange={e => setCustomLimit(e.target.value)}
                placeholder={String(customerCount ?? "")}
                style={{ width: 80, background: "#0a0a0a", border: `1px solid ${customLimit ? accent + "66" : "#222"}`, borderRadius: 8, padding: "5px 10px", color: "#fff", fontSize: 13, outline: "none" }}
              />
              <span style={{ fontSize: 12, color: "#444" }}>
                {customLimit && Number(customLimit) < (customerCount ?? 0)
                  ? `of ${customerCount} eligible`
                  : "customers (leave blank for all)"}
              </span>
              {customLimit && (
                <button onClick={() => setCustomLimit("")}
                  style={{ background: "none", border: "none", color: "#555", fontSize: 13, cursor: "pointer", padding: "0 4px" }}>×</button>
              )}
            </div>
          )}
        </div>
      </div>

      {/* Message */}
      <div style={{ background: "#0a0a0a", border: "1px solid #111", borderRadius: 14, padding: 16, marginBottom: 14 }}>
        <div style={{ fontSize: 11, color: "#444", fontWeight: 700, textTransform: "uppercase", letterSpacing: 0.5, marginBottom: 10 }}>Message</div>
        <div style={{ display: "flex", gap: 6, flexWrap: "wrap", marginBottom: 10 }}>
          {TEMPLATES.map(t => (
            <button key={t.label} onClick={() => setMessage(t.text)}
              style={{ background: "#111", border: "1px solid #1a1a1a", borderRadius: 8, padding: "5px 11px", color: "#555", fontSize: 11, fontWeight: 600, cursor: "pointer" }}>
              {t.label}
            </button>
          ))}
        </div>
        <textarea value={message} onChange={e => setMessage(e.target.value)}
          placeholder="Type your message or pick a template above... Use {name} to personalize."
          maxLength={320} rows={4}
          style={{ width: "100%", background: "#111", border: "1px solid #222", borderRadius: 10, padding: "12px 14px", color: "#fff", fontSize: 13, lineHeight: 1.6, resize: "vertical", outline: "none", fontFamily: "inherit", boxSizing: "border-box" }}
        />
        <div style={{ display: "flex", justifyContent: "space-between", marginTop: 4 }}>
          <span style={{ fontSize: 11, color: "#333" }}>{"{name}"} = customer first name</span>
          <span style={{ fontSize: 11, color: message.length > 140 ? "#e07030" : "#444" }}>{message.length}/160</span>
        </div>
      </div>

      {/* Timing options */}
      {tab === "scheduled" && (
        <div style={{ background: "#0a0a0a", border: "1px solid #111", borderRadius: 14, padding: 16, marginBottom: 14 }}>
          <div style={{ fontSize: 11, color: "#444", fontWeight: 700, textTransform: "uppercase", letterSpacing: 0.5, marginBottom: 12 }}>Send Date & Time</div>
          <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 12 }}>
            <div>
              <div style={{ fontSize: 11, color: "#555", marginBottom: 6 }}>Date</div>
              <input type="date" value={schedDate} onChange={e => setSchedDate(e.target.value)}
                style={{ width: "100%", background: "#111", border: "1px solid #222", borderRadius: 8, padding: "10px 12px", color: "#fff", fontSize: 13, outline: "none", boxSizing: "border-box" }} />
            </div>
            <div>
              <div style={{ fontSize: 11, color: "#555", marginBottom: 6 }}>Time</div>
              <input type="time" value={schedTime} onChange={e => setSchedTime(e.target.value)}
                style={{ width: "100%", background: "#111", border: "1px solid #222", borderRadius: 8, padding: "10px 12px", color: "#fff", fontSize: 13, outline: "none", boxSizing: "border-box" }} />
            </div>
          </div>
          {schedDate && schedTime && (
            <div style={{ marginTop: 10, fontSize: 12, color: "#555" }}>
              Will send: <strong style={{ color: "#ccc" }}>{new Date(`${schedDate}T${schedTime}`).toLocaleString()}</strong>
            </div>
          )}
        </div>
      )}

      {tab === "recurring" && (
        <div style={{ background: "#0a0a0a", border: "1px solid #111", borderRadius: 14, padding: 16, marginBottom: 14 }}>
          <div style={{ fontSize: 11, color: "#444", fontWeight: 700, textTransform: "uppercase", letterSpacing: 0.5, marginBottom: 12 }}>Automation Schedule</div>
          <div style={{ display: "grid", gridTemplateColumns: "repeat(3, 1fr)", gap: 8, marginBottom: 14 }}>
            {(["daily", "weekly", "monthly"] as const).map(r => (
              <div key={r} onClick={() => setRecurring(r)}
                style={{ background: recurring === r ? accent + "15" : "#111", border: `1px solid ${recurring === r ? accent + "55" : "#1a1a1a"}`, borderRadius: 10, padding: "12px", cursor: "pointer", textAlign: "center" }}>
                <div style={{ fontSize: 13, fontWeight: 700, color: recurring === r ? accent : "#bbb", textTransform: "capitalize" }}>{r}</div>
              </div>
            ))}
          </div>

          <div style={{ display: "grid", gridTemplateColumns: recurring === "daily" ? "1fr" : "1fr 1fr", gap: 12 }}>
            {recurring === "weekly" && (
              <div>
                <div style={{ fontSize: 11, color: "#555", marginBottom: 6 }}>Day of week</div>
                <select value={recurringDay} onChange={e => setRecurringDay(Number(e.target.value))}
                  style={{ width: "100%", background: "#111", border: "1px solid #222", borderRadius: 8, padding: "10px 12px", color: "#fff", fontSize: 13, outline: "none" }}>
                  {WEEKDAYS.map((d, i) => <option key={d} value={i}>{d}</option>)}
                </select>
              </div>
            )}
            {recurring === "monthly" && (
              <div>
                <div style={{ fontSize: 11, color: "#555", marginBottom: 6 }}>Day of month</div>
                <select value={recurringDay} onChange={e => setRecurringDay(Number(e.target.value))}
                  style={{ width: "100%", background: "#111", border: "1px solid #222", borderRadius: 8, padding: "10px 12px", color: "#fff", fontSize: 13, outline: "none" }}>
                  {Array.from({ length: 28 }, (_, i) => i + 1).map(d => <option key={d} value={d}>{d}{d === 1 ? "st" : d === 2 ? "nd" : d === 3 ? "rd" : "th"}</option>)}
                </select>
              </div>
            )}
            <div>
              <div style={{ fontSize: 11, color: "#555", marginBottom: 6 }}>Time (your local time)</div>
              <input type="time" value={recurringTime} onChange={e => setRecurringTime(e.target.value)}
                style={{ width: "100%", background: "#111", border: "1px solid #222", borderRadius: 8, padding: "10px 12px", color: "#fff", fontSize: 13, outline: "none", boxSizing: "border-box" }} />
            </div>
          </div>

          <div style={{ marginTop: 12, padding: "10px 12px", background: "#111", borderRadius: 8 }}>
            <div style={{ fontSize: 12, color: "#555" }}>
              This will automatically text <strong style={{ color: accent }}>{customerCount ?? "..."}</strong> customers{" "}
              <strong style={{ color: "#ccc" }}>
                {recurring === "daily" ? `every day at ${recurringTime}` :
                  recurring === "weekly" ? `every ${WEEKDAYS[recurringDay]} at ${recurringTime}` :
                    `on the ${recurringDay}th of every month at ${recurringTime}`}
              </strong>
              {" "}— until you cancel it.
            </div>
          </div>
        </div>
      )}

      {/* Result / error */}
      {result && (
        <div style={{ background: "#50c8a022", border: "1px solid #50c8a044", borderRadius: 12, padding: "14px 16px", marginBottom: 14 }}>
          <div style={{ fontSize: 15, fontWeight: 800, color: "#50c8a0", marginBottom: 4 }}>
            {result.scheduled ? "Campaign scheduled!" : result.automated ? "Automation created!" : `Sent to ${result.sent} customers!`}
          </div>
          {result.sent !== undefined && <div style={{ fontSize: 13, color: "#888" }}>{result.sent} delivered · {result.failed} failed</div>}
        </div>
      )}
      {error && (
        <div style={{ background: "#e0555522", border: "1px solid #e0555544", borderRadius: 12, padding: "12px 16px", marginBottom: 14 }}>
          <div style={{ fontSize: 13, color: "#e05555" }}>{error}</div>
        </div>
      )}

      {/* Send button */}
      {!confirm ? (
        <button onClick={() => setConfirm(true)} disabled={!canSend || sending}
          style={{
            width: "100%", padding: "14px", borderRadius: 12,
            background: canSend ? accent + "22" : "#0a0a0a",
            border: `1px solid ${canSend ? accent + "66" : "#111"}`,
            color: canSend ? accent : "#333",
            fontSize: 14, fontWeight: 700, cursor: canSend ? "pointer" : "not-allowed",
            marginBottom: 24,
          }}>
          {tab === "now" && `Send to ${customerCount ?? "..."} customers now →`}
          {tab === "scheduled" && `Schedule for ${schedDate ? new Date(`${schedDate}T${schedTime}`).toLocaleDateString() : "..."} →`}
          {tab === "recurring" && `Activate ${recurring} automation →`}
        </button>
      ) : (
        <div style={{ display: "flex", gap: 10, marginBottom: 24 }}>
          <button onClick={() => setConfirm(false)}
            style={{ flex: 1, padding: "12px", borderRadius: 12, background: "#0a0a0a", border: "1px solid #111", color: "#555", fontSize: 13, fontWeight: 600, cursor: "pointer" }}>
            Cancel
          </button>
          <button onClick={handleSend} disabled={sending}
            style={{ flex: 2, padding: "12px", borderRadius: 12, background: accent + "22", border: `1px solid ${accent}55`, color: accent, fontSize: 13, fontWeight: 700, cursor: "pointer" }}>
            {sending ? "Processing..." :
              tab === "now" ? `Confirm — Send ${customerCount} texts` :
                tab === "scheduled" ? "Confirm — Schedule campaign" :
                  "Confirm — Start automation"}
          </button>
        </div>
      )}

      {/* History */}
      {historyCampaigns.length > 0 && (
        <div style={{ background: "#0a0a0a", border: "1px solid #111", borderRadius: 14, overflow: "hidden" }}>
          <div style={{ padding: "12px 16px", borderBottom: "1px solid #111" }}>
            <span style={{ fontSize: 12, fontWeight: 700, color: "#444", textTransform: "uppercase", letterSpacing: 0.5 }}>Campaign History</span>
          </div>
          {historyCampaigns.map((c, i) => (
            <div key={c.id ?? i} style={{ padding: "14px 16px", borderBottom: i < historyCampaigns.length - 1 ? "1px solid #0f0f0f" : "none" }}>
              <div style={{ display: "flex", justifyContent: "space-between", alignItems: "flex-start", gap: 12, marginBottom: 6 }}>
                <div style={{ fontSize: 13, color: "#888", flex: 1, lineHeight: 1.5 }}>{c.message}</div>
                <div style={{ textAlign: "right", flexShrink: 0 }}>
                  <div style={{ fontSize: 13, fontWeight: 800, color: STATUS_COLOR[c.status] ?? "#555" }}>{c.sent ?? 0} sent</div>
                  {(c.failed ?? 0) > 0 && <div style={{ fontSize: 11, color: "#e05555" }}>{c.failed} failed</div>}
                </div>
              </div>
              <div style={{ display: "flex", gap: 10, flexWrap: "wrap" }}>
                <span style={{ fontSize: 10, color: STATUS_COLOR[c.status] ?? "#555", background: (STATUS_COLOR[c.status] ?? "#555") + "22", padding: "2px 8px", borderRadius: 20, fontWeight: 700, textTransform: "uppercase" }}>
                  {STATUS_LABEL[c.status] ?? c.status}
                </span>
                <span style={{ fontSize: 11, color: "#333" }}>{c.filter ?? "all"}</span>
                <span style={{ fontSize: 11, color: "#333" }}>{new Date(c.sent_at ?? c.created_at).toLocaleDateString()}</span>
              </div>
            </div>
          ))}
        </div>
      )}
    </div>
  )
}
