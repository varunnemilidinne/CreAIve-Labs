"use client"

import { useEffect, useState } from "react"
import { supabase } from "@/lib/supabase"
import { Star, Send, Check, Phone } from "lucide-react"

const COLOR = "#FF6B00"

interface Customer {
  id: string
  name: string
  phone?: string
  last_visit?: string
  review_status?: string
}

export default function ReviewsPage() {
  const [customers, setCustomers] = useState<Customer[]>([])
  const [tenantId, setTenantId] = useState("")
  const [sending, setSending] = useState<string | null>(null)
  const [loading, setLoading] = useState(true)

  useEffect(() => {
    supabase.auth.getUser().then(async ({ data }) => {
      if (!data.user) return
      const { data: profile } = await supabase.from("profiles").select("tenant_id").eq("id", data.user.id).single()
      if (!profile?.tenant_id) { setLoading(false); return }
      setTenantId(profile.tenant_id)
      const { data: rows } = await supabase
        .from("indiabazar_customers")
        .select("id, name, phone, last_visit, review_status")
        .eq("tenant_id", profile.tenant_id)
        .order("last_visit", { ascending: false, nullsFirst: false })
        .limit(50)
      setCustomers(rows ?? [])
      setLoading(false)
    })
  }, [])

  async function sendReviewRequest(c: Customer) {
    if (!c.phone) return
    setSending(c.id)
    try {
      const res = await fetch("/api/send-review-sms", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ phone: c.phone, customerName: c.name, tenantId }),
      })
      if (res.ok) {
        await supabase.from("indiabazar_customers").update({ review_status: "sent" }).eq("id", c.id)
        setCustomers(prev => prev.map(x => x.id === c.id ? { ...x, review_status: "sent" } : x))
      }
    } finally {
      setSending(null)
    }
  }

  if (loading) return <div style={{ padding: 48, textAlign: "center", color: "#555", fontSize: 14 }}>Loading...</div>

  return (
    <div style={{ padding: "24px 20px", maxWidth: 900, margin: "0 auto" }}>
      <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", marginBottom: 24 }}>
        <div>
          <h2 style={{ fontSize: 20, fontWeight: 800, margin: 0 }}>Review Requests</h2>
          <p style={{ fontSize: 13, color: "#555", margin: "4px 0 0" }}>Send review requests to recent customers via SMS</p>
        </div>
        <div style={{ display: "flex", alignItems: "center", gap: 6, fontSize: 12, color: "#555" }}>
          <Star size={14} color={COLOR} />
          {customers.filter(c => c.review_status === "sent").length} sent
        </div>
      </div>
      {customers.length === 0 ? (
        <div style={{ textAlign: "center", padding: "60px 0" }}>
          <Star size={32} style={{ marginBottom: 12, opacity: 0.15, display: "block", margin: "0 auto 12px" }} />
          <p style={{ fontSize: 14, color: "#444" }}>No customers yet. Complete a job to see customers here.</p>
        </div>
      ) : (
        <div style={{ display: "flex", flexDirection: "column", gap: 8 }}>
          {customers.map(c => (
            <div key={c.id} style={{ background: "#080808", border: "1px solid #111", borderRadius: 12, padding: "14px 16px", display: "flex", alignItems: "center", gap: 14 }}>
              <div style={{ width: 38, height: 38, borderRadius: 10, background: COLOR + "15", display: "flex", alignItems: "center", justifyContent: "center", flexShrink: 0 }}>
                <Star size={15} color={COLOR} />
              </div>
              <div style={{ flex: 1 }}>
                <div style={{ fontSize: 14, fontWeight: 700 }}>{c.name}</div>
                <div style={{ fontSize: 12, color: "#555", marginTop: 2, display: "flex", alignItems: "center", gap: 8 }}>
                  {c.phone && <span style={{ display: "inline-flex", alignItems: "center", gap: 3 }}><Phone size={10} /> {c.phone}</span>}
                  {c.last_visit && <span>Last visit: {new Date(c.last_visit + "T12:00:00").toLocaleDateString("en-US", { month: "short", day: "numeric", year: "numeric" })}</span>}
                </div>
              </div>
              {c.review_status === "sent" ? (
                <span style={{ display: "flex", alignItems: "center", gap: 4, fontSize: 11, color: "#50c8a0", background: "#50c8a015", border: "1px solid #50c8a030", borderRadius: 6, padding: "4px 10px" }}>
                  <Check size={10} /> Sent
                </span>
              ) : (
                <button
                  onClick={() => sendReviewRequest(c)}
                  disabled={sending === c.id || !c.phone}
                  style={{ display: "flex", alignItems: "center", gap: 4, fontSize: 11, color: "#fff", background: COLOR, border: "none", borderRadius: 6, padding: "6px 12px", cursor: c.phone ? "pointer" : "not-allowed", opacity: sending === c.id ? 0.6 : 1, fontWeight: 600 }}
                >
                  <Send size={10} />
                  {sending === c.id ? "Sending..." : "Request Review"}
                </button>
              )}
            </div>
          ))}
        </div>
      )}
    </div>
  )
}
