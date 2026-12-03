"use client"
import { useState, useEffect } from "react"

const GOOGLE_BLUE = "#4285f4"

export default function GoogleAdsPanel({ tenantId, token }: { tenantId: string; token: string }) {
  const [state, setState] = useState<{ connected: boolean; needsCustomerId?: boolean; campaigns: any[]; error?: string }>({ connected: false, campaigns: [] })
  const [loading, setLoading] = useState(true)
  const [customerId, setCustomerId] = useState("")
  const [savingId, setSavingId] = useState(false)
  const [disconnecting, setDisconnecting] = useState(false)
  const [toast, setToast] = useState<string | null>(null)
  const [isMobile, setIsMobile] = useState(false)
  useEffect(() => {
    const check = () => setIsMobile(window.innerWidth < 500)
    check()
    window.addEventListener("resize", check)
    return () => window.removeEventListener("resize", check)
  }, [])

  useEffect(() => { load() }, [tenantId])

  async function load() {
    setLoading(true)
    try {
      const res = await fetch("/api/google-ads/campaigns", { headers: { Authorization: `Bearer ${token}` } })
      setState(await res.json())
    } catch { setState({ connected: false, campaigns: [] }) }
    setLoading(false)
  }

  async function saveCustomerId() {
    if (!customerId.trim()) return
    setSavingId(true)
    const res = await fetch("/api/google-ads/campaigns", {
      method: "POST",
      headers: { "Content-Type": "application/json", Authorization: `Bearer ${token}` },
      body: JSON.stringify({ customerId }),
    })
    if (res.ok) { setToast("Customer ID saved"); await load() }
    setSavingId(false)
    setTimeout(() => setToast(null), 3000)
  }

  async function disconnect() {
    if (!confirm("Disconnect Google Ads?")) return
    setDisconnecting(true)
    await fetch("/api/google-ads/campaigns", { method: "DELETE", headers: { Authorization: `Bearer ${token}` } })
    setState({ connected: false, campaigns: [] })
    setDisconnecting(false)
  }

  const inp = { width: "100%", background: "var(--c-surface)", border: "1px solid var(--c-border)", borderRadius: 10, padding: "10px 14px", color: "var(--c-text)", fontSize: 13, outline: "none", boxSizing: "border-box" as const }

  const campaigns = state.campaigns ?? []
  const totalSpend = campaigns.reduce((s, c) => s + (c.costMicros / 1_000_000), 0)
  const totalImpressions = campaigns.reduce((s, c) => s + Number(c.impressions), 0)
  const totalClicks = campaigns.reduce((s, c) => s + Number(c.clicks), 0)
  const totalConversions = campaigns.reduce((s, c) => s + Number(c.conversions), 0)

  return (
    <div>
      <div style={{ display: "flex", justifyContent: "space-between", alignItems: "flex-start", marginBottom: 20 }}>
        <div>
          <div style={{ fontSize: 15, fontWeight: 800, color: "var(--c-text)", marginBottom: 4 }}>Google Ads</div>
          <div style={{ fontSize: 12, color: "var(--c-dim)" }}>Last 30 days · live data from Google Ads API</div>
        </div>
        <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
          {state.connected && (
            <button onClick={disconnect} disabled={disconnecting} style={{ background: "transparent", border: "1px solid var(--c-border)", borderRadius: 8, padding: "6px 12px", color: "var(--c-faint)", fontSize: 11, cursor: "pointer" }}>
              {disconnecting ? "..." : "Disconnect"}
            </button>
          )}
          <div style={{ display: "flex", alignItems: "center", gap: 8, background: state.connected ? "#1a3a1a" : "var(--c-subtle)", border: `1px solid ${state.connected ? "#2d6a2d" : "var(--c-faint)"}`, borderRadius: 10, padding: "8px 14px" }}>
            <div style={{ width: 8, height: 8, borderRadius: "50%", background: state.connected ? "#4ade80" : "var(--c-faint)" }} />
            <span style={{ fontSize: 12, fontWeight: 700, color: state.connected ? "#4ade80" : "var(--c-dim)" }}>{state.connected ? "Connected" : "Not Connected"}</span>
          </div>
        </div>
      </div>

      {toast && <div style={{ background: "#1a3a1a", border: "1px solid #2d6a2d", borderRadius: 10, padding: "10px 16px", marginBottom: 16, fontSize: 13, color: "#4ade80" }}>{toast}</div>}

      {!state.connected && !loading && (
        <div style={{ background: "var(--c-surface)", border: "1px solid var(--c-border)", borderRadius: 16, padding: 32, textAlign: "center", marginBottom: 24 }}>
          <div style={{ width: 56, height: 56, borderRadius: "50%", background: `${GOOGLE_BLUE}15`, border: `1.5px solid ${GOOGLE_BLUE}30`, display: "flex", alignItems: "center", justifyContent: "center", margin: "0 auto 16px", fontSize: 24 }}>G</div>
          <div style={{ fontSize: 15, fontWeight: 800, color: "var(--c-text)", marginBottom: 8 }}>Connect Google Ads</div>
          <div style={{ fontSize: 12, color: "var(--c-dim)", marginBottom: 24, lineHeight: 1.7 }}>Connect your Google Ads account to see campaign performance, track spend, and manage ads from this dashboard.</div>
          <a href={`/api/google-ads/connect?tenantId=${tenantId}`} style={{ display: "inline-block", background: GOOGLE_BLUE, border: "none", borderRadius: 10, padding: "12px 28px", color: "#fff", fontSize: 13, fontWeight: 700, textDecoration: "none" }}>
            Connect Google Ads →
          </a>
        </div>
      )}

      {loading && <div style={{ padding: "40px 0", textAlign: "center", color: "var(--c-dim)", fontSize: 13 }}>Loading...</div>}

      {state.connected && state.needsCustomerId && !loading && (
        <div style={{ background: "var(--c-surface)", border: "1px solid var(--c-border)", borderRadius: 16, padding: 24, marginBottom: 24 }}>
          <div style={{ fontSize: 14, fontWeight: 700, color: "var(--c-text)", marginBottom: 8 }}>Enter your Google Ads Customer ID</div>
          <div style={{ fontSize: 12, color: "var(--c-dim)", marginBottom: 16, lineHeight: 1.6 }}>Find your Customer ID in Google Ads — top right corner. Format: 123-456-7890</div>
          <div style={{ display: "flex", gap: 10 }}>
            <input value={customerId} onChange={e => setCustomerId(e.target.value)} placeholder="123-456-7890" style={{ ...inp, flex: 1 }} />
            <button onClick={saveCustomerId} disabled={savingId || !customerId.trim()} style={{ background: GOOGLE_BLUE, border: "none", borderRadius: 10, padding: "10px 20px", color: "#fff", fontSize: 13, fontWeight: 700, cursor: "pointer" }}>
              {savingId ? "Saving..." : "Save"}
            </button>
          </div>
        </div>
      )}

      {state.error && (
        <div style={{ background: "#3a1a1a", border: "1px solid #e05555", borderRadius: 12, padding: "12px 16px", marginBottom: 20, fontSize: 12, color: "#f87171" }}>
          API Error: {state.error}
        </div>
      )}

      {state.connected && !state.needsCustomerId && !loading && (
        <>
          <div style={{ display: "grid", gridTemplateColumns: isMobile ? "repeat(2, 1fr)" : "repeat(4, 1fr)", gap: 10, marginBottom: 24 }}>
            {[
              { label: "Total Spend", value: `$${totalSpend.toFixed(2)}`, color: GOOGLE_BLUE },
              { label: "Impressions", value: totalImpressions > 999 ? `${(totalImpressions / 1000).toFixed(1)}k` : String(totalImpressions), color: "#f59e0b" },
              { label: "Clicks", value: String(totalClicks), color: "#50c8a0" },
              { label: "Conversions", value: totalConversions.toFixed(1), color: "#e07030" },
            ].map(s => (
              <div key={s.label} style={{ background: "var(--c-surface)", border: "1px solid var(--c-subtle)", borderRadius: 14, padding: "14px 12px", textAlign: "center" }}>
                <div style={{ fontSize: 20, fontWeight: 900, color: s.color, marginBottom: 4 }}>{s.value}</div>
                <div style={{ fontSize: 10, color: "var(--c-dim)", fontWeight: 600, textTransform: "uppercase", letterSpacing: 0.4 }}>{s.label}</div>
              </div>
            ))}
          </div>

          {campaigns.length === 0 ? (
            <div style={{ background: "var(--c-surface)", border: "1px solid var(--c-subtle)", borderRadius: 16, padding: 40, textAlign: "center" }}>
              <div style={{ fontSize: 32, marginBottom: 12 }}></div>
              <div style={{ fontSize: 14, fontWeight: 700, color: "var(--c-text)", marginBottom: 8 }}>No campaigns found</div>
              <div style={{ fontSize: 12, color: "var(--c-faint)" }}>Create a campaign in Google Ads to see it here.</div>
            </div>
          ) : (
            <div style={{ display: "flex", flexDirection: "column", gap: 10 }}>
              {campaigns.map(c => {
                const spend = (c.costMicros / 1_000_000).toFixed(2)
                const budget = (c.budgetMicros / 1_000_000).toFixed(0)
                const ctr = (c.ctr * 100).toFixed(2)
                const statusColor = c.status === "ENABLED" ? "#4ade80" : c.status === "PAUSED" ? "#f59e0b" : "var(--c-faint)"
                const pct = c.budgetMicros > 0 ? Math.min(100, Math.round((c.costMicros / c.budgetMicros) * 100)) : 0
                return (
                  <div key={c.id} style={{ background: "var(--c-surface)", border: "1px solid var(--c-subtle)", borderRadius: 14, padding: 16 }}>
                    <div style={{ display: "flex", justifyContent: "space-between", alignItems: "flex-start", marginBottom: 12 }}>
                      <div style={{ flex: 1, minWidth: 0 }}>
                        <div style={{ fontSize: 14, fontWeight: 800, color: "var(--c-text)", marginBottom: 6, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>{c.name}</div>
                        <div style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
                          <span style={{ fontSize: 10, fontWeight: 700, color: statusColor, background: statusColor + "18", borderRadius: 5, padding: "2px 8px" }}>{c.status}</span>
                          {budget !== "0" && <span style={{ fontSize: 10, color: "var(--c-faint)" }}>${budget}/day</span>}
                        </div>
                      </div>
                    </div>
                    {c.budgetMicros > 0 && (
                      <div style={{ marginBottom: 12 }}>
                        <div style={{ display: "flex", justifyContent: "space-between", marginBottom: 4 }}>
                          <span style={{ fontSize: 11, color: "var(--c-dim)" }}>Spent ${spend} of ${budget}/day</span>
                          <span style={{ fontSize: 11, color: pct >= 90 ? "#f87171" : "var(--c-dim)" }}>{pct}%</span>
                        </div>
                        <div style={{ height: 4, background: "var(--c-subtle)", borderRadius: 4 }}>
                          <div style={{ height: "100%", width: `${pct}%`, background: pct >= 90 ? "#f87171" : GOOGLE_BLUE, borderRadius: 4 }} />
                        </div>
                      </div>
                    )}
                    <div style={{ display: "grid", gridTemplateColumns: isMobile ? "repeat(2, 1fr)" : "repeat(4, 1fr)", gap: 8 }}>
                      {[
                        { label: "Impressions", value: Number(c.impressions) > 999 ? `${(Number(c.impressions)/1000).toFixed(1)}k` : String(c.impressions) },
                        { label: "Clicks", value: String(c.clicks) },
                        { label: "CTR", value: `${ctr}%` },
                        { label: "Conversions", value: Number(c.conversions).toFixed(1) },
                      ].map(s => (
                        <div key={s.label} style={{ background: "var(--c-raised)", borderRadius: 8, padding: "8px 6px", textAlign: "center" }}>
                          <div style={{ fontSize: 14, fontWeight: 800, color: "var(--c-text)" }}>{s.value}</div>
                          <div style={{ fontSize: 9, color: "var(--c-faint)", textTransform: "uppercase", fontWeight: 600 }}>{s.label}</div>
                        </div>
                      ))}
                    </div>
                  </div>
                )
              })}
            </div>
          )}
          <button onClick={load} disabled={loading} style={{ marginTop: 16, background: "transparent", border: "1px solid var(--c-border)", borderRadius: 8, padding: "8px 18px", color: "var(--c-dim)", fontSize: 12, cursor: "pointer", display: "block", width: "100%" }}>Refresh</button>
        </>
      )}
    </div>
  )
}
