"use client"

import { useEffect, useState } from "react"
import { supabase } from "@/lib/supabase"

const ACCENT = "#c47a2b"

interface CustomerPrediction {
  id: string
  name: string
  phone: string
  pets: { name: string; breed?: string }[]
  last_call_date: string
  predicted_next_visit: string
  avg_interval_days: number
  visit_count: number
  last_service: string
  daysUntil: number
}

interface OutreachResult {
  name: string
  phone: string
  message: string
  sent: boolean
}

export default function PredictPage() {
  const [predictions, setPredictions] = useState<CustomerPrediction[]>([])
  const [tenantId, setTenantId] = useState<string | null>(null)
  const [loading, setLoading] = useState(true)
  const [calculating, setCalculating] = useState(false)
  const [sending, setSending] = useState(false)
  const [outreachResults, setOutreachResults] = useState<OutreachResult[]>([])
  const [calcResult, setCalcResult] = useState<any>(null)
  const [tab, setTab] = useState<"upcoming" | "insights">("upcoming")
  const [error, setError] = useState("")

  useEffect(() => { load() }, [])

  async function load() {
    setLoading(true)
    const { data: { user } } = await supabase.auth.getUser()
    if (!user) return
    const { data: prof } = await supabase.from("profiles").select("tenant_id").eq("id", user.id).single()
    const tid = prof?.tenant_id
    if (!tid) { setError("No tenant configured."); setLoading(false); return }
    setTenantId(tid)

    const today = new Date().toISOString().split("T")[0]
    const in30 = new Date(Date.now() + 30 * 86400000).toISOString().split("T")[0]

    const { data } = await supabase.from("customer_profiles")
      .select("*")
      .eq("tenant_id", tid)
      .eq("business_type", "grooming")
      .not("predicted_next_visit", "is", null)
      .gte("predicted_next_visit", today)
      .lte("predicted_next_visit", in30)
      .order("predicted_next_visit")
      .limit(100)

    const now = new Date()
    const mapped = (data ?? []).map((c: any) => ({
      ...c,
      daysUntil: Math.round((new Date(c.predicted_next_visit).getTime() - now.getTime()) / 86400000),
    }))
    setPredictions(mapped)
    setLoading(false)
  }

  async function recalculate() {
    if (!tenantId) return
    setCalculating(true)
    const res = await fetch("/api/brain/predict-intervals", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ tenantId, businessType: "grooming" }),
    })
    const data = await res.json()
    setCalcResult(data)
    setCalculating(false)
    load()
  }

  async function sendOutreach() {
    if (!tenantId) return
    setSending(true)
    const res = await fetch("/api/brain/proactive-outreach", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ tenantId, businessType: "grooming", dryRun: false }),
    })
    const data = await res.json()
    setOutreachResults(data.results ?? [])
    setSending(false)
  }

  async function previewOutreach() {
    if (!tenantId) return
    setSending(true)
    const res = await fetch("/api/brain/proactive-outreach", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ tenantId, businessType: "grooming", dryRun: true }),
    })
    const data = await res.json()
    setOutreachResults(data.results ?? [])
    setSending(false)
  }

  const urgencyColor = (days: number) => days <= 3 ? "#50c8a0" : days <= 7 ? ACCENT : "#555"
  const urgencyLabel = (days: number) => days <= 0 ? "Today" : days === 1 ? "Tomorrow" : `In ${days} days`

  const dueThisWeek = predictions.filter(p => p.daysUntil <= 7)
  const dueNextWeek = predictions.filter(p => p.daysUntil > 7 && p.daysUntil <= 14)
  const dueLater = predictions.filter(p => p.daysUntil > 14)

  if (loading) return (
    <div style={{ padding: 40, display: "flex", alignItems: "center", justifyContent: "center", color: "#555", fontSize: 14 }}>
      <div style={{ textAlign: "center" }}>
        <div style={{ width: 28, height: 28, border: `2px solid ${ACCENT}`, borderTopColor: "transparent", borderRadius: "50%", animation: "spin 0.8s linear infinite", margin: "0 auto 12px" }} />
        Loading predictions...
      </div>
      <style>{`@keyframes spin { to { transform: rotate(360deg); } }`}</style>
    </div>
  )

  return (
    <div style={{ padding: "20px 16px", maxWidth: 860, margin: "0 auto" }}>
      {/* Header */}
      <div style={{ marginBottom: 20 }}>
        <div style={{ display: "flex", alignItems: "center", gap: 10, marginBottom: 6 }}>
          <h1 style={{ fontSize: 22, fontWeight: 900, margin: 0 }}>Predict & Prevent</h1>
        </div>
        <p style={{ color: "#444", fontSize: 13, margin: 0 }}>
          AI learns each dog's personal grooming rhythm — reach out before they think to call
        </p>
      </div>

      {/* Action bar */}
      <div style={{ display: "flex", gap: 10, marginBottom: 20, flexWrap: "wrap" }}>
        <button onClick={recalculate} disabled={calculating} style={{
          background: calculating ? "#111" : ACCENT + "22",
          border: `1px solid ${ACCENT}44`, borderRadius: 8,
          padding: "9px 16px", color: calculating ? "#555" : ACCENT,
          fontSize: 12, fontWeight: 700, cursor: calculating ? "not-allowed" : "pointer",
        }}>
          {calculating ? "Calculating..." : "Recalculate Predictions"}
        </button>
        <button onClick={previewOutreach} disabled={sending} style={{
          background: "#111", border: "1px solid #222", borderRadius: 8,
          padding: "9px 16px", color: "#888",
          fontSize: 12, fontWeight: 700, cursor: sending ? "not-allowed" : "pointer",
        }}>
          {sending ? "Loading..." : "Preview Messages"}
        </button>
        <button onClick={sendOutreach} disabled={sending} style={{
          background: "#0a0a0a", border: "1px solid #50c8a044", borderRadius: 8,
          padding: "9px 16px", color: "#50c8a0",
          fontSize: 12, fontWeight: 700, cursor: sending ? "not-allowed" : "pointer",
        }}>
          {sending ? "Sending..." : `Send to Due This Week (${dueThisWeek.length})`}
        </button>
      </div>

      {calcResult && (
        <div style={{ background: "#0a0a0a", border: "1px solid #50c8a033", borderRadius: 10, padding: "12px 16px", marginBottom: 16, fontSize: 13, color: "#50c8a0" }}>
          Updated {calcResult.updated} predictions · Learned intervals for {Object.keys(calcResult.breedIntervals ?? {}).length} breeds
          {calcResult.breedIntervals && Object.keys(calcResult.breedIntervals).length > 0 && (
            <div style={{ marginTop: 8, color: "#555", fontSize: 11 }}>
              {Object.entries(calcResult.breedIntervals as Record<string, number>).slice(0, 8).map(([breed, days]) => (
                <span key={breed} style={{ marginRight: 12 }}>{breed}: {days}d avg</span>
              ))}
            </div>
          )}
        </div>
      )}

      {error && <div style={{ color: "#e05555", fontSize: 13, marginBottom: 16 }}>{error}</div>}

      {/* Outreach previews */}
      {outreachResults.length > 0 && (
        <div style={{ background: "#0a0a0a", border: "1px solid #111", borderRadius: 14, padding: "16px 18px", marginBottom: 20 }}>
          <div style={{ fontSize: 11, color: "#444", fontWeight: 700, textTransform: "uppercase", letterSpacing: 0.5, marginBottom: 14 }}>
            Messages ({outreachResults.filter(r => r.sent).length} sent)
          </div>
          {outreachResults.map((r, i) => (
            <div key={i} style={{ borderBottom: i < outreachResults.length - 1 ? "1px solid #111" : "none", paddingBottom: 12, marginBottom: 12 }}>
              <div style={{ display: "flex", justifyContent: "space-between", marginBottom: 4 }}>
                <span style={{ fontSize: 13, fontWeight: 600, color: "#ccc" }}>{r.name}</span>
                <span style={{ fontSize: 11, color: r.sent ? "#50c8a0" : "#555", fontWeight: 600 }}>
                  {r.sent ? " Sent" : "Preview"}
                </span>
              </div>
              <div style={{ fontSize: 12, color: "#888", lineHeight: 1.6, borderLeft: `3px solid ${ACCENT}`, paddingLeft: 10 }}>
                {r.message}
              </div>
            </div>
          ))}
        </div>
      )}

      {/* Prediction groups */}
      {predictions.length === 0 ? (
        <div style={{ background: "#0a0a0a", border: "1px solid #111", borderRadius: 14, padding: 40, textAlign: "center" }}>
          <div style={{ fontSize: 32, marginBottom: 12, color: "#444" }}>—</div>
          <div style={{ color: "#444", fontSize: 14, marginBottom: 8 }}>No predictions yet</div>
          <div style={{ color: "#333", fontSize: 12 }}>Click "Recalculate Predictions" to learn your customers' booking rhythms</div>
        </div>
      ) : (
        <>
          {dueThisWeek.length > 0 && (
            <Section title="Due This Week" color="#50c8a0" customers={dueThisWeek} urgencyColor={urgencyColor} urgencyLabel={urgencyLabel} accent={ACCENT} />
          )}
          {dueNextWeek.length > 0 && (
            <Section title="Due Next Week" color={ACCENT} customers={dueNextWeek} urgencyColor={urgencyColor} urgencyLabel={urgencyLabel} accent={ACCENT} />
          )}
          {dueLater.length > 0 && (
            <Section title="Coming Up (2–4 weeks)" color="#333" customers={dueLater} urgencyColor={urgencyColor} urgencyLabel={urgencyLabel} accent={ACCENT} />
          )}
        </>
      )}

      <style>{`@keyframes spin { to { transform: rotate(360deg); } }`}</style>
    </div>
  )
}

function Section({ title, color, customers, urgencyColor, urgencyLabel, accent }: any) {
  return (
    <div style={{ marginBottom: 24 }}>
      <div style={{ fontSize: 11, color, fontWeight: 700, textTransform: "uppercase", letterSpacing: 0.5, marginBottom: 10 }}>
        {title} · {customers.length}
      </div>
      <div style={{ display: "flex", flexDirection: "column", gap: 8 }}>
        {customers.map((c: CustomerPrediction) => {
          const petName = c.pets?.[0]?.name
          const breed = c.pets?.[0]?.breed
          return (
            <div key={c.id} style={{ background: "#0a0a0a", border: "1px solid #111", borderRadius: 12, padding: "14px 16px", display: "flex", alignItems: "center", justifyContent: "space-between" }}>
              <div>
                <div style={{ display: "flex", alignItems: "center", gap: 8, marginBottom: 3 }}>
                  <span style={{ fontSize: 14, fontWeight: 700 }}>{c.name || "Unknown"}</span>
                  {petName && <span style={{ fontSize: 12, color: "#555" }}>· {petName}{breed ? ` (${breed})` : ""}</span>}
                </div>
                <div style={{ fontSize: 11, color: "#444", lineHeight: 1.6 }}>
                  <span>Every {c.avg_interval_days}d avg</span>
                  <span style={{ margin: "0 8px", color: "#222" }}>·</span>
                  <span>{c.visit_count} visits</span>
                  {c.last_service && <><span style={{ margin: "0 8px", color: "#222" }}>·</span><span>{c.last_service}</span></>}
                </div>
              </div>
              <div style={{ textAlign: "right", flexShrink: 0 }}>
                <div style={{ fontSize: 15, fontWeight: 900, color: urgencyColor(c.daysUntil) }}>{urgencyLabel(c.daysUntil)}</div>
                <div style={{ fontSize: 10, color: "#333" }}>{c.predicted_next_visit}</div>
              </div>
            </div>
          )
        })}
      </div>
    </div>
  )
}
