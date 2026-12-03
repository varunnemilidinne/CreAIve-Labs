"use client"

import { useEffect, useState } from "react"
import { supabase } from "@/lib/supabase"

const ACCENT = "#c47a2b"

interface Customer {
  id: string
  name: string
  phone: string
  last_service: string
  last_call_date: string
  visit_count: number
  daysAgo: number
  risk: "warning" | "high" | "critical"
  pets?: { name: string; breed?: string }[]
}

export default function GroomingRetentionPage() {
  const [customers, setCustomers] = useState<Customer[]>([])
  const [loading, setLoading] = useState(true)
  const [tenantId, setTenantId] = useState<string | null>(null)
  const [sending, setSending] = useState<string | null>(null)
  const [results, setResults] = useState<Record<string, { sent: boolean; preview: string }>>({})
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

    const res = await fetch(`/api/brain/retention?tenantId=${tid}&businessType=grooming`)
    const data = await res.json()
    setCustomers(data.customers ?? [])
    setLoading(false)
  }

  async function sendSMS(customer: Customer) {
    if (!tenantId) return
    setSending(customer.id)
    const res = await fetch("/api/brain/retention", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ customerId: customer.id, tenantId, businessType: "grooming" }),
    })
    const data = await res.json()
    setResults(r => ({ ...r, [customer.id]: data }))
    setSending(null)
  }

  const riskColor = (r: string) => r === "critical" ? "#e05555" : r === "high" ? "#e07030" : "#c47a2b"
  const riskLabel = (r: string) => r === "critical" ? "Critical (60+ days)" : r === "high" ? "High (45+ days)" : "Watch (30+ days)"

  if (loading) return (
    <div style={{ padding: 40, display: "flex", alignItems: "center", justifyContent: "center", color: "#555", fontSize: 14 }}>
      <div style={{ textAlign: "center" }}>
        <div style={{ width: 28, height: 28, border: `2px solid ${ACCENT}`, borderTopColor: "transparent", borderRadius: "50%", animation: "spin 0.8s linear infinite", margin: "0 auto 12px" }} />
        Loading at-risk customers...
      </div>
      <style>{`@keyframes spin { to { transform: rotate(360deg); } }`}</style>
    </div>
  )

  return (
    <div style={{ padding: "20px 16px", maxWidth: 800, margin: "0 auto" }}>
      <div style={{ marginBottom: 24 }}>
        <div style={{ display: "flex", alignItems: "center", gap: 10, marginBottom: 6 }}>
          <h1 style={{ fontSize: 22, fontWeight: 900, margin: 0 }}>Retention Engine</h1>
        </div>
        <p style={{ color: "#444", fontSize: 13, margin: 0 }}>
          {customers.length} customers haven't visited in 30+ days — re-engage them with personalized SMS
        </p>
      </div>

      {error && <div style={{ color: "#e05555", fontSize: 13, marginBottom: 16 }}>{error}</div>}

      {customers.length === 0 && !loading && (
        <div style={{ background: "#0a0a0a", border: "1px solid #111", borderRadius: 14, padding: 40, textAlign: "center", color: "#444", fontSize: 14 }}>
          No at-risk customers right now. Keep up the great work!
        </div>
      )}

      <div style={{ display: "flex", flexDirection: "column", gap: 10 }}>
        {customers.map(c => {
          const result = results[c.id]
          const petNames = c.pets?.filter(p => p.name).map(p => p.name).join(", ")
          return (
            <div key={c.id} style={{ background: "#0a0a0a", border: `1px solid ${riskColor(c.risk)}22`, borderRadius: 14, padding: "16px 18px" }}>
              <div style={{ display: "flex", alignItems: "flex-start", justifyContent: "space-between", gap: 12 }}>
                <div style={{ flex: 1 }}>
                  <div style={{ display: "flex", alignItems: "center", gap: 8, marginBottom: 4 }}>
                    <span style={{ fontSize: 15, fontWeight: 700 }}>{c.name || "Unknown"}</span>
                    <span style={{ background: riskColor(c.risk) + "22", color: riskColor(c.risk), fontSize: 10, fontWeight: 700, padding: "2px 8px", borderRadius: 20, textTransform: "uppercase", letterSpacing: 0.5 }}>
                      {riskLabel(c.risk)}
                    </span>
                  </div>
                  <div style={{ fontSize: 12, color: "#555", lineHeight: 1.7 }}>
                    <div>Last visit: {c.daysAgo} days ago · {c.visit_count ?? 1} total visits</div>
                    {c.last_service && <div>Last service: {c.last_service}</div>}
                    {petNames && <div>{petNames}</div>}
                    <div>{c.phone}</div>
                  </div>
                </div>
                <div style={{ flexShrink: 0 }}>
                  {result ? (
                    <div style={{ fontSize: 11, color: result.sent ? "#50c8a0" : "#e07030", fontWeight: 600 }}>
                      {result.sent ? " Sent" : "Preview only"}
                    </div>
                  ) : (
                    <button
                      onClick={() => sendSMS(c)}
                      disabled={sending === c.id}
                      style={{
                        background: sending === c.id ? "#111" : ACCENT + "22",
                        border: `1px solid ${ACCENT}44`,
                        borderRadius: 8, padding: "8px 14px",
                        color: sending === c.id ? "#555" : ACCENT,
                        fontSize: 12, fontWeight: 700, cursor: sending === c.id ? "not-allowed" : "pointer",
                      }}>
                      {sending === c.id ? "Sending..." : "Send SMS"}
                    </button>
                  )}
                </div>
              </div>
              {result?.preview && (
                <div style={{ marginTop: 12, background: "#111", borderRadius: 8, padding: "10px 12px", fontSize: 12, color: "#bbb", lineHeight: 1.6, borderLeft: `3px solid ${ACCENT}` }}>
                  <div style={{ fontSize: 10, color: "#555", fontWeight: 700, marginBottom: 4, textTransform: "uppercase" }}>Message sent</div>
                  {result.preview}
                </div>
              )}
            </div>
          )
        })}
      </div>
    </div>
  )
}
