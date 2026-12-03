"use client"

import { useEffect, useState } from "react"
import { supabase } from "@/lib/supabase"

interface ReviewRequest {
  id: string; job_id: string; customer_phone: string; customer_name: string
  pet_name: string; business_type: string; business_name: string; sent_at: string
}

const bizColor: Record<string, string> = {
  landscaping: "#50c8a0", contractor: "#e07030", restaurant: "#e05555", grooming: "#c47a2b"
}
const bizAbbr: Record<string, string> = {
  landscaping: "LS", contractor: "CT", restaurant: "RS", grooming: "WG"
}

export default function ReviewsPage() {
  const [reviews, setReviews] = useState<ReviewRequest[]>([])
  const [loading, setLoading] = useState(true)
  const [filter, setFilter] = useState("all")
  const [sending, setSending] = useState(false)
  const [form, setForm] = useState({ phone: "", customerName: "", petName: "", businessName: "", googleLink: "", businessType: "grooming" })
  const [showForm, setShowForm] = useState(false)
  const [sent, setSent] = useState(false)

  useEffect(() => {
    supabase.from("review_requests").select("*").order("sent_at", { ascending: false }).limit(200)
      .then(({ data }) => { setReviews(data ?? []); setLoading(false) })
  }, [])

  const filtered = filter === "all" ? reviews : reviews.filter(r => r.business_type === filter)

  async function sendManual(e: React.FormEvent) {
    e.preventDefault()
    setSending(true)
    try {
      await fetch("/api/reviews/send", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ phone: form.phone, customerName: form.customerName, petName: form.petName, businessName: form.businessName, googleReviewLink: form.googleLink, businessType: form.businessType }),
      })
      setReviews(prev => [{
        id: Date.now().toString(), job_id: "", customer_phone: form.phone,
        customer_name: form.customerName, pet_name: form.petName,
        business_type: form.businessType, business_name: form.businessName,
        sent_at: new Date().toISOString(),
      }, ...prev])
      setForm({ phone: "", customerName: "", petName: "", businessName: "", googleLink: "", businessType: "grooming" })
      setSent(true)
      setTimeout(() => { setSent(false); setShowForm(false) }, 2000)
    } finally { setSending(false) }
  }

  return (
    <div style={{ padding: 32 }}>
      <div style={{ display: "flex", justifyContent: "space-between", alignItems: "flex-start", marginBottom: 28, flexWrap: "wrap", gap: 12 }}>
        <div>
          <h1 style={{ fontSize: 24, fontWeight: 800, marginBottom: 4 }}> Review Requests</h1>
          <p style={{ color: "#555", fontSize: 14 }}>All Google review requests sent via SMS</p>
        </div>
        <button onClick={() => setShowForm(!showForm)} style={{ background: "#8060e0", border: "none", borderRadius: 10, padding: "10px 20px", color: "#fff", fontSize: 14, fontWeight: 700, cursor: "pointer" }}>
          + Send Manual Review Request
        </button>
      </div>

      {showForm && (
        <form onSubmit={sendManual} style={{ background: "#0a0a0a", border: "1px solid #8060e033", borderRadius: 14, padding: 24, marginBottom: 24 }}>
          <div style={{ fontSize: 14, fontWeight: 700, color: "#fff", marginBottom: 16 }}>Send Review Request SMS</div>
          <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr 1fr", gap: 12, marginBottom: 12 }}>
            <div>
              <label style={{ color: "#555", fontSize: 12, fontWeight: 600, display: "block", marginBottom: 6 }}>Phone *</label>
              <input required value={form.phone} onChange={e => setForm(p => ({ ...p, phone: e.target.value }))}
                style={{ background: "#111", border: "1px solid #222", borderRadius: 8, padding: "10px 12px", color: "#fff", fontSize: 14, width: "100%", outline: "none" }} placeholder="+1 (555) 000-0000" />
            </div>
            <div>
              <label style={{ color: "#555", fontSize: 12, fontWeight: 600, display: "block", marginBottom: 6 }}>Customer Name</label>
              <input value={form.customerName} onChange={e => setForm(p => ({ ...p, customerName: e.target.value }))}
                style={{ background: "#111", border: "1px solid #222", borderRadius: 8, padding: "10px 12px", color: "#fff", fontSize: 14, width: "100%", outline: "none" }} placeholder="Jane" />
            </div>
            <div>
              <label style={{ color: "#555", fontSize: 12, fontWeight: 600, display: "block", marginBottom: 6 }}>Pet Name (grooming)</label>
              <input value={form.petName} onChange={e => setForm(p => ({ ...p, petName: e.target.value }))}
                style={{ background: "#111", border: "1px solid #222", borderRadius: 8, padding: "10px 12px", color: "#fff", fontSize: 14, width: "100%", outline: "none" }} placeholder="Buddy" />
            </div>
            <div>
              <label style={{ color: "#555", fontSize: 12, fontWeight: 600, display: "block", marginBottom: 6 }}>Business Name</label>
              <input value={form.businessName} onChange={e => setForm(p => ({ ...p, businessName: e.target.value }))}
                style={{ background: "#111", border: "1px solid #222", borderRadius: 8, padding: "10px 12px", color: "#fff", fontSize: 14, width: "100%", outline: "none" }} placeholder="Woof Gang" />
            </div>
            <div>
              <label style={{ color: "#555", fontSize: 12, fontWeight: 600, display: "block", marginBottom: 6 }}>Google Review Link *</label>
              <input required value={form.googleLink} onChange={e => setForm(p => ({ ...p, googleLink: e.target.value }))}
                style={{ background: "#111", border: "1px solid #222", borderRadius: 8, padding: "10px 12px", color: "#fff", fontSize: 14, width: "100%", outline: "none" }} placeholder="https://g.page/r/..." />
            </div>
            <div>
              <label style={{ color: "#555", fontSize: 12, fontWeight: 600, display: "block", marginBottom: 6 }}>Business Type</label>
              <select value={form.businessType} onChange={e => setForm(p => ({ ...p, businessType: e.target.value }))}
                style={{ background: "#111", border: "1px solid #222", borderRadius: 8, padding: "10px 12px", color: "#fff", fontSize: 14, width: "100%", outline: "none" }}>
                <option value="grooming">Grooming</option>
                <option value="landscaping">Landscaping</option>
                <option value="contractor">Contractor</option>
                <option value="restaurant">Restaurant</option>
              </select>
            </div>
          </div>
          <div style={{ display: "flex", gap: 10 }}>
            <button type="submit" disabled={sending} style={{ background: sent ? "#50c8a0" : "#8060e0", border: "none", borderRadius: 8, padding: "10px 20px", color: "#fff", fontSize: 14, fontWeight: 700, cursor: "pointer" }}>
              {sent ? " Sent!" : sending ? "Sending..." : "Send SMS"}
            </button>
            <button type="button" onClick={() => setShowForm(false)} style={{ background: "#111", border: "1px solid #222", borderRadius: 8, padding: "10px 20px", color: "#888", fontSize: 14, cursor: "pointer" }}>Cancel</button>
          </div>
        </form>
      )}

      <div style={{ display: "flex", gap: 8, marginBottom: 20 }}>
        {["all", "grooming", "landscaping", "contractor", "restaurant"].map(f => (
          <button key={f} onClick={() => setFilter(f)} style={{
            padding: "6px 14px", borderRadius: 8, border: "1px solid",
            borderColor: filter === f ? (bizColor[f] ?? "#8060e0") : "#1a1a1a",
            background: filter === f ? (bizColor[f] ?? "#8060e0") + "22" : "transparent",
            color: filter === f ? (bizColor[f] ?? "#8060e0") : "#555",
            fontSize: 12, fontWeight: 600, cursor: "pointer", textTransform: "capitalize"
          }}>{f === "all" ? `All (${reviews.length})` : `${f} (${reviews.filter(r => r.business_type === f).length})`}</button>
        ))}
      </div>

      <div style={{ background: "#0a0a0a", border: "1px solid #1a1a1a", borderRadius: 14, overflow: "hidden" }}>
        {loading && <div style={{ padding: 24, color: "#555", fontSize: 14 }}>Loading...</div>}
        {!loading && filtered.length === 0 && <div style={{ padding: 24, color: "#333", fontSize: 14 }}>No review requests yet.</div>}
        {filtered.map((r, i) => (
          <div key={r.id} style={{ padding: "14px 20px", borderBottom: i < filtered.length - 1 ? "1px solid #111" : "none", display: "flex", justifyContent: "space-between", alignItems: "center" }}>
            <div style={{ display: "flex", alignItems: "center", gap: 14 }}>
              <div style={{ width: 32, height: 32, borderRadius: 8, background: (bizColor[r.business_type] ?? "#555") + "22", display: "flex", alignItems: "center", justifyContent: "center", flexShrink: 0 }}>
                <span style={{ fontSize: 10, fontWeight: 900, color: bizColor[r.business_type] ?? "#555" }}>{bizAbbr[r.business_type] ?? "RV"}</span>
              </div>
              <div>
                <div style={{ fontSize: 14, fontWeight: 600, color: "#fff" }}>{r.customer_name || r.customer_phone}</div>
                <div style={{ fontSize: 12, color: "#555" }}>
                  {r.customer_phone}{r.pet_name ? ` · ${r.pet_name}` : ""}{r.business_name ? ` · ${r.business_name}` : ""}
                </div>
              </div>
            </div>
            <div style={{ textAlign: "right" }}>
              <div style={{ fontSize: 11, color: bizColor[r.business_type] ?? "#555", fontWeight: 700, textTransform: "uppercase" }}>{r.business_type}</div>
              <div style={{ fontSize: 11, color: "#444" }}>{new Date(r.sent_at).toLocaleDateString()} {new Date(r.sent_at).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" })}</div>
            </div>
          </div>
        ))}
      </div>
    </div>
  )
}
