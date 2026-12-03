"use client"

import { useEffect, useState } from "react"
import { supabase } from "@/lib/supabase"
import Link from "next/link"

interface BrainPageProps {
  businessType: "grooming" | "restaurant" | "landscaping" | "contractor" | "spa" | "clinic"
  accent: string
  retentionHref: string
  scheduleHref: string
}

interface Briefing {
  greeting: string
  highlights: string[]
  watchlist: string[]
  risks: string[]
  insight: string
  actions: { label: string; type: string; count: number }[]
}

export default function BrainPage({ businessType, accent, retentionHref, scheduleHref }: BrainPageProps) {
  const [briefing, setBriefing] = useState<Briefing | null>(null)
  const [stats, setStats] = useState<any>(null)
  const [loading, setLoading] = useState(true)
  const [tenantId, setTenantId] = useState<string | null>(null)
  const [error, setError] = useState("")

  useEffect(() => { load() }, [])

  async function load() {
    setLoading(true)
    const { data: { user } } = await supabase.auth.getUser()
    if (!user) return
    const { data: prof } = await supabase.from("profiles").select("tenant_id").eq("id", user.id).single()
    const tid = prof?.tenant_id
    if (!tid) { setError("No tenant configured for this account."); setLoading(false); return }
    setTenantId(tid)

    const res = await fetch("/api/brain/briefing", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ tenantId: tid, businessType, localHour: new Date().getHours() }),
    })
    const data = await res.json()
    if (data.error) { setError(data.error); setLoading(false); return }
    setBriefing(data.briefing)
    setStats(data.stats)
    setLoading(false)
  }

  const dim = "#333"
  const cardStyle: React.CSSProperties = {
    background: "#0a0a0a", border: "1px solid #111", borderRadius: 14, padding: "18px 20px",
  }

  if (loading) return (
    <div style={{ padding: 40, display: "flex", alignItems: "center", justifyContent: "center", color: "#555", fontSize: 14 }}>
      <div style={{ textAlign: "center" }}>
        <div style={{ width: 28, height: 28, border: `2px solid ${accent}`, borderTopColor: "transparent", borderRadius: "50%", animation: "spin 0.8s linear infinite", margin: "0 auto 12px" }} />
        Analyzing your business...
      </div>
    </div>
  )

  if (error) return (
    <div style={{ padding: 40, color: "#555", fontSize: 14, textAlign: "center" }}>{error}</div>
  )

  if (!briefing) return null

  return (
    <div style={{ padding: "20px 16px", maxWidth: 800, margin: "0 auto" }}>

      {/* Header */}
      <div style={{ marginBottom: 24 }}>
        <div style={{ display: "flex", alignItems: "center", gap: 10, marginBottom: 6 }}>
          <h1 style={{ fontSize: 22, fontWeight: 900, margin: 0 }}>Business Brain</h1>
        </div>
        <p style={{ color: dim, fontSize: 13, margin: 0 }}>
          {new Date().toLocaleDateString("en-US", { weekday: "long", month: "long", day: "numeric" })}
        </p>
      </div>

      {/* Greeting card */}
      <div style={{ ...cardStyle, borderColor: accent + "33", marginBottom: 16 }}>
        <p style={{ fontSize: 16, fontWeight: 700, color: "#fff", margin: "0 0 14px" }}>{briefing.greeting}</p>
        <div style={{ display: "flex", gap: 12, flexWrap: "wrap" }}>
          {[
            { label: "Today", value: stats?.todayAppts ?? 0, unit: "appts" },
            { label: "At Risk", value: stats?.atRiskCount ?? 0, unit: "customers" },
            { label: "Watchlist", value: stats?.watchlistCount ?? 0, unit: "pets" },
            { label: "Call Trend", value: `${stats?.callTrend > 0 ? "+" : ""}${stats?.callTrend ?? 0}%`, unit: "vs last month" },
          ].map(s => (
            <div key={s.label} style={{ background: "#111", borderRadius: 10, padding: "10px 16px", flex: 1, minWidth: 80 }}>
              <div style={{ fontSize: 11, color: "#555", fontWeight: 600, textTransform: "uppercase", letterSpacing: 0.5, marginBottom: 4 }}>{s.label}</div>
              <div style={{ fontSize: 20, fontWeight: 900, color: accent }}>{s.value}</div>
              <div style={{ fontSize: 10, color: "#444" }}>{s.unit}</div>
            </div>
          ))}
        </div>
      </div>

      <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 12, marginBottom: 12 }}>

        {/* Highlights */}
        <div style={cardStyle}>
          <div style={{ fontSize: 11, color: "#444", fontWeight: 700, textTransform: "uppercase", letterSpacing: 0.5, marginBottom: 12 }}>Today's Highlights</div>
          {briefing.highlights.length === 0
            ? <div style={{ color: "#333", fontSize: 13 }}>All clear — no urgent items.</div>
            : briefing.highlights.map((h, i) => (
              <div key={i} style={{ display: "flex", gap: 8, marginBottom: 8, fontSize: 13, color: "#ccc" }}>
                <span style={{ color: accent, flexShrink: 0 }}>→</span> {h}
              </div>
            ))
          }
        </div>

        {/* Watchlist */}
        <div style={cardStyle}>
          <div style={{ fontSize: 11, color: "#444", fontWeight: 700, textTransform: "uppercase", letterSpacing: 0.5, marginBottom: 12 }}>Watchlist</div>
          {briefing.watchlist.length === 0
            ? <div style={{ color: "#333", fontSize: 13 }}>No behavioral flags for today.</div>
            : briefing.watchlist.map((w, i) => (
              <div key={i} style={{ display: "flex", gap: 8, marginBottom: 8, fontSize: 13, color: "#ccc" }}>
                <span style={{ color: "#e07030", flexShrink: 0 }}></span> {w}
              </div>
            ))
          }
        </div>
      </div>

      {/* Risks */}
      {briefing.risks.length > 0 && (
        <div style={{ ...cardStyle, borderColor: "#e0555533", marginBottom: 12 }}>
          <div style={{ fontSize: 11, color: "#e05555", fontWeight: 700, textTransform: "uppercase", letterSpacing: 0.5, marginBottom: 12 }}>Risks to Address</div>
          {briefing.risks.map((r, i) => (
            <div key={i} style={{ display: "flex", gap: 8, marginBottom: 8, fontSize: 13, color: "#ccc" }}>
              <span style={{ color: "#e05555", flexShrink: 0 }}>!</span> {r}
            </div>
          ))}
        </div>
      )}

      {/* Insight */}
      {briefing.insight && (
        <div style={{ ...cardStyle, borderColor: "#4a9edd33", marginBottom: 12 }}>
          <div style={{ fontSize: 11, color: "#4a9edd", fontWeight: 700, textTransform: "uppercase", letterSpacing: 0.5, marginBottom: 8 }}>Smart Insight</div>
          <p style={{ fontSize: 14, color: "#ccc", margin: 0, lineHeight: 1.6 }}>{briefing.insight}</p>
        </div>
      )}

      {/* Action buttons */}
      <div style={{ ...cardStyle }}>
        <div style={{ fontSize: 11, color: "#444", fontWeight: 700, textTransform: "uppercase", letterSpacing: 0.5, marginBottom: 14 }}>Recommended Actions</div>
        <div style={{ display: "flex", flexDirection: "column", gap: 10 }}>
          {briefing.actions.map((action, i) => (
            <Link key={i}
              href={action.type === "retention" ? retentionHref : action.type === "schedule" ? scheduleHref : "#"}
              style={{
                display: "flex", alignItems: "center", justifyContent: "space-between",
                background: "#111", border: "1px solid #1a1a1a", borderRadius: 10,
                padding: "12px 16px", textDecoration: "none", color: "#fff",
              }}>
              <span style={{ fontSize: 14, fontWeight: 600 }}>{action.label}</span>
              <span style={{ background: accent + "22", color: accent, fontSize: 11, fontWeight: 700, padding: "3px 10px", borderRadius: 20 }}>
                {action.count > 0 ? action.count : "→"}
              </span>
            </Link>
          ))}

          {/* Always show retention link */}
          <Link href={retentionHref} style={{
            display: "flex", alignItems: "center", justifyContent: "space-between",
            background: "#111", border: "1px solid #1a1a1a", borderRadius: 10,
            padding: "12px 16px", textDecoration: "none", color: "#fff",
          }}>
            <span style={{ fontSize: 14, fontWeight: 600 }}>Send personalized re-engagement SMS to at-risk customers</span>
            <span style={{ background: "#e0555522", color: "#e05555", fontSize: 11, fontWeight: 700, padding: "3px 10px", borderRadius: 20 }}>
              {stats?.atRiskCount ?? 0}
            </span>
          </Link>

          <button onClick={load} style={{
            background: "none", border: "1px solid #1a1a1a", borderRadius: 10, padding: "10px 16px",
            color: "#555", fontSize: 13, cursor: "pointer", fontWeight: 600,
          }}>
            Refresh Briefing
          </button>
        </div>
      </div>

      <style>{`@keyframes spin { to { transform: rotate(360deg); } }`}</style>
    </div>
  )
}
