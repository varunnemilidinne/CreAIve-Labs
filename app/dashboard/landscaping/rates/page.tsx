"use client"

import { useEffect, useState } from "react"
import { supabase } from "@/lib/supabase"

const ACCENT = "#50c8a0"
const ACCENT_BG = "#1a3a1a"

const SERVICES = [
  "lawn mowing",
  "tree trimming",
  "cleanup",
  "landscaping",
  "irrigation",
  "fertilization",
  "mulching",
  "snow removal",
]

const SIZES = [
  { key: "small", label: "Small", sub: "< ¼ acre" },
  { key: "medium", label: "Medium", sub: "¼–½ acre" },
  { key: "large", label: "Large", sub: "> ½ acre" },
]

interface Rate {
  id: string
  service_type: string
  yard_size: string
  price_min: number
  price_max: number
}

interface CellEdit {
  service: string
  size: string
  min: string
  max: string
}

type RateGrid = Record<string, Record<string, Rate | null>>

export default function RateCardPage() {
  const [tenantId, setTenantId] = useState("")
  const [rates, setRates] = useState<Rate[]>([])
  const [recentQuotes, setRecentQuotes] = useState<any[]>([])
  const [loading, setLoading] = useState(true)
  const [editing, setEditing] = useState<CellEdit | null>(null)
  const [saving, setSaving] = useState(false)
  const [retraining, setRetraining] = useState(false)
  const [msg, setMsg] = useState<{ text: string; ok: boolean } | null>(null)

  useEffect(() => {
    supabase.auth.getUser().then(async ({ data: { user } }) => {
      if (!user) return
      const { data: profile } = await supabase.from("profiles").select("tenant_id").eq("id", user.id).single()
      if (!profile?.tenant_id) return
      setTenantId(profile.tenant_id)
      const [{ data: ratesData }, { data: quotesData }] = await Promise.all([
        supabase.from("landscaping_quote_rates").select("*").eq("tenant_id", profile.tenant_id),
        supabase.from("landscaping_call_quotes").select("*").eq("tenant_id", profile.tenant_id).order("created_at", { ascending: false }).limit(10),
      ])
      setRates(ratesData ?? [])
      setRecentQuotes(quotesData ?? [])
      setLoading(false)
    })
  }, [])

  async function retrainAgent() {
    if (!tenantId) return
    setRetraining(true)
    setMsg(null)
    const res = await fetch("/api/landscaping/retrain-agent", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ tenant_id: tenantId }),
    })
    const data = await res.json()
    if (data.ok) {
      setMsg({ text: "Agent retrained — it will now ask quote questions on calls.", ok: true })
    } else {
      setMsg({ text: data.error || "Retrain failed", ok: false })
    }
    setRetraining(false)
    setTimeout(() => setMsg(null), 4000)
  }

  const grid: RateGrid = {}
  for (const svc of SERVICES) {
    grid[svc] = {}
    for (const sz of SIZES) {
      grid[svc][sz.key] = rates.find(r => r.service_type === svc && r.yard_size === sz.key) ?? null
    }
  }

  function openEdit(service: string, size: string) {
    const existing = grid[service]?.[size]
    setEditing({
      service,
      size,
      min: existing ? String(existing.price_min) : "",
      max: existing ? String(existing.price_max) : "",
    })
  }

  async function saveRate() {
    if (!editing || !tenantId) return
    setSaving(true)
    setMsg(null)
    const res = await fetch("/api/landscaping/rates", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        tenant_id: tenantId,
        service_type: editing.service,
        yard_size: editing.size,
        price_min: parseFloat(editing.min) || 0,
        price_max: parseFloat(editing.max) || 0,
      }),
    })
    const data = await res.json()
    if (data.rate) {
      setRates(prev => {
        const filtered = prev.filter(r => !(r.service_type === editing.service && r.yard_size === editing.size))
        return [...filtered, data.rate]
      })
      setMsg({ text: "Rate saved", ok: true })
      setTimeout(() => setMsg(null), 2000)
      setEditing(null)
    } else {
      setMsg({ text: data.error || "Failed to save", ok: false })
    }
    setSaving(false)
  }

  async function deleteRate(service: string, size: string) {
    const rate = grid[service]?.[size]
    if (!rate) return
    await fetch("/api/landscaping/rates", {
      method: "DELETE",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ id: rate.id }),
    })
    setRates(prev => prev.filter(r => r.id !== rate.id))
    setEditing(null)
  }

  if (loading) return (
    <div style={{ padding: 32, color: "#555", fontSize: 14 }}>Loading...</div>
  )

  return (
    <div style={{ padding: "24px 20px", maxWidth: 900, margin: "0 auto" }}>
      <div style={{ display: "flex", justifyContent: "space-between", alignItems: "flex-start", marginBottom: 24 }}>
        <div>
          <h1 style={{ fontSize: 22, fontWeight: 800, marginBottom: 4 }}>Quick Quote Rate Card</h1>
          <p style={{ color: "#555", fontSize: 13, margin: 0 }}>
            Set your price ranges. When a customer calls asking for a quote, the AI asks what service and yard size,
            then automatically texts them an instant estimate.
          </p>
        </div>
        <button
          onClick={retrainAgent}
          disabled={retraining}
          style={{
            background: "#0a1a1a", border: "1px solid #4a9edd44", borderRadius: 8,
            padding: "9px 16px", color: "#4a9edd", fontSize: 12, fontWeight: 700,
            cursor: "pointer", flexShrink: 0, marginLeft: 16, opacity: retraining ? 0.6 : 1
          }}
        >
          {retraining ? "Retraining..." : "Retrain AI Agent"}
        </button>
      </div>

      {/* How it works banner */}
      <div style={{ background: "#0a1a0a", border: "1px solid #1a3a1a", borderRadius: 12, padding: "14px 18px", marginBottom: 24, display: "flex", gap: 16, alignItems: "flex-start" }}>
        <div style={{ fontSize: 20, flexShrink: 0 }}></div>
        <div>
          <div style={{ fontSize: 13, fontWeight: 700, color: ACCENT, marginBottom: 4 }}>How instant quotes work</div>
          <div style={{ fontSize: 12, color: "#555", lineHeight: 1.7 }}>
            Customer calls → AI asks what service they need + describes their yard →
            Call ends → AI reads transcript → matches service + yard size to your rate card →
            texts customer: <em style={{ color: "#777" }}>"Lawn mowing (medium yard): $75–$100. Reply YES to book."</em>
          </div>
        </div>
      </div>

      {msg && (
        <div style={{ marginBottom: 16, background: msg.ok ? "#0a1a0a" : "#1a0a0a", border: `1px solid ${msg.ok ? ACCENT : "#e05555"}`, borderRadius: 8, padding: "10px 14px", color: msg.ok ? ACCENT : "#e05555", fontSize: 13 }}>
          {msg.text}
        </div>
      )}

      {/* Grid */}
      <div style={{ overflowX: "auto" }}>
        <table style={{ width: "100%", borderCollapse: "collapse" }}>
          <thead>
            <tr>
              <th style={{ textAlign: "left", padding: "10px 14px", fontSize: 11, fontWeight: 700, color: "#444", textTransform: "uppercase", letterSpacing: 1 }}>
                Service
              </th>
              {SIZES.map(sz => (
                <th key={sz.key} style={{ textAlign: "center", padding: "10px 14px", fontSize: 11, fontWeight: 700, color: "#444", textTransform: "uppercase", letterSpacing: 1 }}>
                  {sz.label}
                  <div style={{ fontWeight: 400, color: "#333", fontSize: 10, textTransform: "none", letterSpacing: 0, marginTop: 2 }}>{sz.sub}</div>
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {SERVICES.map((svc, si) => (
              <tr key={svc} style={{ borderTop: "1px solid #111" }}>
                <td style={{ padding: "12px 14px", fontSize: 13, fontWeight: 600, color: "#ccc", textTransform: "capitalize" }}>
                  {svc}
                </td>
                {SIZES.map(sz => {
                  const rate = grid[svc]?.[sz.key]
                  const hasRate = rate && (rate.price_min > 0 || rate.price_max > 0)
                  return (
                    <td key={sz.key} style={{ padding: "10px 14px", textAlign: "center" }}>
                      <button
                        onClick={() => openEdit(svc, sz.key)}
                        style={{
                          background: hasRate ? ACCENT_BG : "#0f0f0f",
                          border: `1px solid ${hasRate ? ACCENT + "44" : "#1a1a1a"}`,
                          borderRadius: 8,
                          padding: "8px 14px",
                          cursor: "pointer",
                          minWidth: 100,
                        }}
                      >
                        {hasRate ? (
                          <>
                            <div style={{ fontSize: 14, fontWeight: 700, color: ACCENT }}>
                              ${rate.price_min}–${rate.price_max}
                            </div>
                            <div style={{ fontSize: 10, color: "#50c8a080", marginTop: 1 }}>click to edit</div>
                          </>
                        ) : (
                          <div style={{ fontSize: 12, color: "#333" }}>+ Set price</div>
                        )}
                      </button>
                    </td>
                  )
                })}
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      <div style={{ marginTop: 20, padding: "12px 16px", background: "#0a0a0a", border: "1px solid #111", borderRadius: 10, marginBottom: 32 }}>
        <div style={{ fontSize: 11, color: "#333", lineHeight: 1.8 }}>
          <strong style={{ color: "#444" }}>Tip:</strong> Leave a cell empty if you don't offer that service/size combination — the AI will skip sending a quote for those calls and just log them for you to follow up manually. Click <strong style={{ color: "#444" }}>Retrain AI Agent</strong> whenever you change rates so the agent knows to ask quote questions on calls.
        </div>
      </div>

      {/* Recent call quotes */}
      {recentQuotes.length > 0 && (
        <div>
          <h2 style={{ fontSize: 16, fontWeight: 700, marginBottom: 14 }}>Recent Call Quotes Sent</h2>
          <div style={{ display: "flex", flexDirection: "column", gap: 8 }}>
            {recentQuotes.map((q: any) => (
              <div key={q.id} style={{ background: "#0a0a0a", border: "1px solid #111", borderRadius: 10, padding: "12px 16px", display: "flex", justifyContent: "space-between", alignItems: "center" }}>
                <div>
                  <div style={{ fontSize: 13, fontWeight: 600, color: "#ccc", textTransform: "capitalize" }}>
                    {q.service_type} · {q.yard_size} yard
                    {q.frequency && q.frequency !== "one-time" && <span style={{ color: "#555", fontWeight: 400 }}> · {q.frequency}</span>}
                  </div>
                  <div style={{ fontSize: 12, color: "#555", marginTop: 2 }}>
                    {q.customer_name ? `${q.customer_name} · ` : ""}{q.customer_phone}
                  </div>
                  <div style={{ fontSize: 11, color: "#333", marginTop: 2 }}>{new Date(q.created_at).toLocaleString()}</div>
                </div>
                <div style={{ textAlign: "right" }}>
                  <div style={{ fontSize: 16, fontWeight: 800, color: ACCENT }}>{q.price_range}</div>
                  {q.sms_sent && <div style={{ fontSize: 10, color: "#50c8a060", marginTop: 2 }}>SMS sent</div>}
                </div>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* Edit modal */}
      {editing && (
        <div style={{ position: "fixed", inset: 0, background: "rgba(0,0,0,0.85)", zIndex: 1000, display: "flex", alignItems: "center", justifyContent: "center", padding: 20 }}>
          <div style={{ background: "#0a0a0a", border: "1px solid #1a3a1a", borderRadius: 16, padding: 28, width: "100%", maxWidth: 380 }}>
            <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: 20 }}>
              <div>
                <div style={{ fontSize: 16, fontWeight: 800, textTransform: "capitalize" }}>{editing.service}</div>
                <div style={{ fontSize: 12, color: "#555", marginTop: 2, textTransform: "capitalize" }}>
                  {SIZES.find(s => s.key === editing.size)?.label} yard ({SIZES.find(s => s.key === editing.size)?.sub})
                </div>
              </div>
              <button onClick={() => setEditing(null)} style={{ background: "none", border: "none", color: "#555", fontSize: 22, cursor: "pointer" }}>×</button>
            </div>

            <div style={{ display: "flex", gap: 12, marginBottom: 18 }}>
              <div style={{ flex: 1 }}>
                <div style={{ fontSize: 11, color: "#555", fontWeight: 700, textTransform: "uppercase", marginBottom: 6 }}>Min Price ($)</div>
                <input
                  type="number"
                  min="0"
                  step="5"
                  placeholder="e.g. 60"
                  value={editing.min}
                  onChange={e => setEditing(prev => prev ? { ...prev, min: e.target.value } : null)}
                  style={{ background: "#111", border: "1px solid #222", borderRadius: 8, padding: "10px 12px", color: "#fff", fontSize: 15, width: "100%", outline: "none", boxSizing: "border-box" }}
                  autoFocus
                />
              </div>
              <div style={{ flex: 1 }}>
                <div style={{ fontSize: 11, color: "#555", fontWeight: 700, textTransform: "uppercase", marginBottom: 6 }}>Max Price ($)</div>
                <input
                  type="number"
                  min="0"
                  step="5"
                  placeholder="e.g. 90"
                  value={editing.max}
                  onChange={e => setEditing(prev => prev ? { ...prev, max: e.target.value } : null)}
                  style={{ background: "#111", border: "1px solid #222", borderRadius: 8, padding: "10px 12px", color: "#fff", fontSize: 15, width: "100%", outline: "none", boxSizing: "border-box" }}
                />
              </div>
            </div>

            {editing.min && editing.max && (
              <div style={{ background: "#1a3a1a", border: "1px solid #50c8a030", borderRadius: 8, padding: "10px 14px", marginBottom: 16, fontSize: 13, color: "#50c8a0" }}>
                SMS preview: <em>"Lawn mowing (medium yard) — ${editing.min}–${editing.max}. Reply YES to book."</em>
              </div>
            )}

            <div style={{ display: "flex", gap: 8 }}>
              <button
                onClick={saveRate}
                disabled={saving}
                style={{ flex: 1, background: ACCENT_BG, border: `1px solid ${ACCENT}`, borderRadius: 8, padding: "11px 0", color: ACCENT, fontSize: 14, fontWeight: 700, cursor: "pointer", opacity: saving ? 0.6 : 1 }}
              >
                {saving ? "Saving..." : "Save Rate"}
              </button>
              {grid[editing.service]?.[editing.size] && (
                <button
                  onClick={() => deleteRate(editing.service, editing.size)}
                  style={{ background: "#1a0a0a", border: "1px solid #e05555", borderRadius: 8, padding: "11px 14px", color: "#e05555", fontSize: 14, cursor: "pointer" }}
                >
                  Remove
                </button>
              )}
            </div>
          </div>
        </div>
      )}
    </div>
  )
}
