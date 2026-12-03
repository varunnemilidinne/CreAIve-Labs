"use client"

import { useEffect, useState } from "react"

const ACCENT = "#4a9edd"

interface Insight {
  type: "opportunity" | "gap" | "trend" | "warning"
  title: string
  description: string
  frequency: string
  value: string
  action: string
}

interface VoiceData {
  insights: Insight[]
  topRequests: string[]
  complaints: string[]
  summary: string
  totalCalls: number
  message?: string
}

const typeColor: Record<string, string> = {
  opportunity: "#50c8a0",
  gap: "#e07030",
  trend: "#4a9edd",
  warning: "#e05555",
}

const typeAbbr: Record<string, string> = {
  opportunity: "UP",
  gap: "GAP",
  trend: "TRD",
  warning: "!",
}

const bizTypes = [
  { value: "", label: "All Services" },
  { value: "grooming", label: "Grooming" },
  { value: "restaurant", label: "Restaurant" },
  { value: "landscaping", label: "Landscaping" },
  { value: "contractor", label: "Contractor" },
]

export default function VoiceOfMarketPage() {
  const [data, setData] = useState<VoiceData | null>(null)
  const [loading, setLoading] = useState(false)
  const [businessType, setBusinessType] = useState("")
  const [error, setError] = useState("")

  useEffect(() => { load() }, [businessType])

  async function load() {
    setLoading(true)
    setError("")
    try {
      const res = await fetch("/api/brain/voice-of-market", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ businessType: businessType || undefined }),
      })
      const json = await res.json()
      if (json.error) { setError(json.error); setLoading(false); return }
      setData(json)
    } catch (e: any) {
      setError(e.message)
    }
    setLoading(false)
  }

  return (
    <div style={{ padding: "20px 16px", maxWidth: 900, margin: "0 auto" }}>
      {/* Header */}
      <div style={{ marginBottom: 24 }}>
        <div style={{ display: "flex", alignItems: "center", gap: 10, marginBottom: 6 }}>
          <h1 style={{ fontSize: 22, fontWeight: 900, margin: 0 }}>Voice of the Market</h1>
        </div>
        <p style={{ color: "#444", fontSize: 13, margin: 0 }}>
          AI analysis of real customer calls — what people want, what they complain about, what you should do about it
        </p>
      </div>

      {/* Filter */}
      <div style={{ display: "flex", gap: 8, marginBottom: 20, flexWrap: "wrap" }}>
        {bizTypes.map(b => (
          <button key={b.value} onClick={() => setBusinessType(b.value)} style={{
            background: businessType === b.value ? ACCENT + "22" : "#0a0a0a",
            border: `1px solid ${businessType === b.value ? ACCENT + "66" : "#222"}`,
            borderRadius: 20, padding: "7px 16px", color: businessType === b.value ? ACCENT : "#555",
            fontSize: 12, fontWeight: 600, cursor: "pointer",
          }}>
            {b.label}
          </button>
        ))}
      </div>

      {loading && (
        <div style={{ padding: 60, display: "flex", alignItems: "center", justifyContent: "center", color: "#555", fontSize: 14 }}>
          <div style={{ textAlign: "center" }}>
            <div style={{ width: 28, height: 28, border: `2px solid ${ACCENT}`, borderTopColor: "transparent", borderRadius: "50%", animation: "spin 0.8s linear infinite", margin: "0 auto 12px" }} />
            Analyzing {data?.totalCalls ?? ""} calls...
          </div>
        </div>
      )}

      {error && <div style={{ color: "#e05555", fontSize: 13, marginBottom: 16 }}>{error}</div>}

      {!loading && data && (
        <>
          {/* Summary bar */}
          <div style={{ background: "#0a0a0a", border: "1px solid #111", borderRadius: 14, padding: "14px 18px", marginBottom: 16, display: "flex", alignItems: "center", gap: 16 }}>
            <div style={{ background: ACCENT + "22", color: ACCENT, fontSize: 20, fontWeight: 900, padding: "8px 16px", borderRadius: 10, minWidth: 60, textAlign: "center" }}>
              {data.totalCalls}
            </div>
            <div>
              <div style={{ fontSize: 11, color: "#444", fontWeight: 700, textTransform: "uppercase", letterSpacing: 0.5, marginBottom: 4 }}>calls analyzed (last 30 days)</div>
              <p style={{ fontSize: 13, color: "#ccc", margin: 0 }}>{data.summary || data.message}</p>
            </div>
          </div>

          {data.message && data.insights.length === 0 && (
            <div style={{ background: "#0a0a0a", border: "1px solid #222", borderRadius: 14, padding: 40, textAlign: "center", color: "#444", fontSize: 14 }}>
              {data.message}
            </div>
          )}

          {/* Insights grid */}
          {data.insights.length > 0 && (
            <>
              <div style={{ fontSize: 11, color: "#444", fontWeight: 700, textTransform: "uppercase", letterSpacing: 0.5, marginBottom: 12 }}>AI Insights</div>
              <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fill, minmax(280px, 1fr))", gap: 12, marginBottom: 20 }}>
                {data.insights.map((ins, i) => (
                  <div key={i} style={{ background: "#0a0a0a", border: `1px solid ${typeColor[ins.type]}33`, borderRadius: 14, padding: "16px 18px" }}>
                    <div style={{ display: "flex", alignItems: "center", gap: 8, marginBottom: 10 }}>
                      <span style={{ fontSize: 10, fontWeight: 900, color: typeColor[ins.type], background: typeColor[ins.type] + "22", border: `1px solid ${typeColor[ins.type]}44`, borderRadius: 6, padding: "2px 6px" }}>{typeAbbr[ins.type]}</span>
                      <div>
                        <div style={{ background: typeColor[ins.type] + "22", color: typeColor[ins.type], fontSize: 9, fontWeight: 700, padding: "2px 7px", borderRadius: 20, textTransform: "uppercase", letterSpacing: 0.5, display: "inline-block" }}>
                          {ins.type}
                        </div>
                      </div>
                    </div>
                    <div style={{ fontSize: 14, fontWeight: 700, color: "#fff", marginBottom: 8 }}>{ins.title}</div>
                    <p style={{ fontSize: 12, color: "#888", margin: "0 0 10px", lineHeight: 1.6 }}>{ins.description}</p>
                    <div style={{ display: "flex", gap: 8, flexWrap: "wrap", marginBottom: 10 }}>
                      <span style={{ background: "#111", borderRadius: 6, padding: "3px 8px", fontSize: 11, color: "#555" }}>{ins.frequency}</span>
                      {ins.value && <span style={{ background: "#50c8a022", borderRadius: 6, padding: "3px 8px", fontSize: 11, color: "#50c8a0" }}>{ins.value}</span>}
                    </div>
                    <div style={{ fontSize: 12, color: typeColor[ins.type], fontWeight: 600, borderTop: "1px solid #111", paddingTop: 10 }}>
                      → {ins.action}
                    </div>
                  </div>
                ))}
              </div>
            </>
          )}

          {/* Top requests + complaints */}
          {(data.topRequests?.length > 0 || data.complaints?.length > 0) && (
            <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 12 }}>
              {data.topRequests?.length > 0 && (
                <div style={{ background: "#0a0a0a", border: "1px solid #111", borderRadius: 14, padding: "16px 18px" }}>
                  <div style={{ fontSize: 11, color: "#444", fontWeight: 700, textTransform: "uppercase", letterSpacing: 0.5, marginBottom: 12 }}>Most Requested</div>
                  {data.topRequests.map((r, i) => (
                    <div key={i} style={{ display: "flex", gap: 8, marginBottom: 8, fontSize: 13, color: "#ccc" }}>
                      <span style={{ color: "#50c8a0", flexShrink: 0 }}>{i + 1}.</span> {r}
                    </div>
                  ))}
                </div>
              )}
              {data.complaints?.length > 0 && (
                <div style={{ background: "#0a0a0a", border: "1px solid #e0555533", borderRadius: 14, padding: "16px 18px" }}>
                  <div style={{ fontSize: 11, color: "#e05555", fontWeight: 700, textTransform: "uppercase", letterSpacing: 0.5, marginBottom: 12 }}>Common Complaints</div>
                  {data.complaints.map((c, i) => (
                    <div key={i} style={{ display: "flex", gap: 8, marginBottom: 8, fontSize: 13, color: "#ccc" }}>
                      <span style={{ color: "#e05555", flexShrink: 0 }}>!</span> {c}
                    </div>
                  ))}
                </div>
              )}
            </div>
          )}

          <button onClick={load} style={{
            marginTop: 16, background: "none", border: "1px solid #1a1a1a", borderRadius: 10,
            padding: "10px 20px", color: "#555", fontSize: 13, cursor: "pointer", fontWeight: 600,
          }}>
            Refresh Analysis
          </button>
        </>
      )}

      <style>{`@keyframes spin { to { transform: rotate(360deg); } }`}</style>
    </div>
  )
}
