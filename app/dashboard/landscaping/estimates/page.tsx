"use client"

import { useEffect, useState } from "react"
import { supabase } from "@/lib/supabase"

const ACCENT = "#50c8a0"
const ACCENT_BG = "#1a3a1a"

interface LineItem { description: string; qty: number; unit_price: number }
interface Estimate {
  id: string; user_id: string; client_name: string; client_phone: string; client_email: string
  property_address: string; property_notes: string; service_type: string
  line_items: LineItem[]; tax_rate: number; status: string; valid_until: string; notes: string; created_at: string
}
interface PendingQuote {
  id: string; token: string; tenant_id: string; business_name: string
  customer_name: string | null; customer_phone: string | null; customer_email: string | null
  address: string; area_sqft: number | null; services: any[]; total: number
  notes: string | null; map_image_url: string | null; created_at: string
}
const QUICK_SERVICES = [
  { id: "mowing", label: "Lawn Mowing", rate: 0.025 },
  { id: "cleanup", label: "Leaf / Debris Cleanup", rate: 0.05 },
  { id: "trimming", label: "Bush & Hedge Trimming", rate: 0.04 },
  { id: "mulching", label: "Mulching", rate: 0.06 },
  { id: "fert", label: "Fertilization", rate: 0.03 },
]

const statusColor: Record<string, string> = {
  draft: "#555", sent: "#4a9edd", approved: "#50c8a0", declined: "#e05555", invoiced: "#c47a2b"
}
const SERVICE_TYPES = ["Lawn Mowing", "Landscaping", "Tree Trimming", "Cleanup", "Irrigation", "Fertilization", "Mulching", "Snow Removal", "Other"]

const inputStyle: React.CSSProperties = {
  background: "#111", border: "1px solid #222", borderRadius: 8,
  padding: "9px 12px", color: "#fff", fontSize: 13, width: "100%",
  outline: "none", boxSizing: "border-box",
}

function subtotal(items: LineItem[]) {
  return items.reduce((s, i) => s + (i.qty || 0) * (i.unit_price || 0), 0)
}
function totalWithTax(items: LineItem[], tax: number) {
  const sub = subtotal(items)
  return sub + sub * (tax / 100)
}

export default function LandscapingEstimatesPage() {
  const [estimates, setEstimates] = useState<Estimate[]>([])
  const [pendingQuotes, setPendingQuotes] = useState<PendingQuote[]>([])
  const [tenantId, setTenantId] = useState("")
  const [tenantName, setTenantName] = useState("")
  const [userId, setUserId] = useState("")
  const [loading, setLoading] = useState(true)
  const [showForm, setShowForm] = useState(false)
  const [editEst, setEditEst] = useState<Estimate | null>(null)
  const [saving, setSaving] = useState(false)
  const [filterStatus, setFilterStatus] = useState("all")
  // Pending quote send modal
  const [sendModal, setSendModal] = useState<PendingQuote | null>(null)
  const [sendSqft, setSendSqft] = useState(0)
  const [sendSelected, setSendSelected] = useState(new Set(["mowing"]))
  const [sendContact, setSendContact] = useState("")
  const [sendName, setSendName] = useState("")
  const [sending, setSending] = useState(false)
  const [sendErr, setSendErr] = useState("")

  const [form, setForm] = useState({
    client_name: "", client_phone: "", client_email: "", property_address: "",
    property_notes: "", service_type: SERVICE_TYPES[0], tax_rate: "0",
    valid_until: "", notes: "", status: "draft",
  })
  const [lineItems, setLineItems] = useState<{ description: string; qty: string; unit_price: string }[]>([{ description: "", qty: "1", unit_price: "" }])

  useEffect(() => {
    supabase.auth.getUser().then(async ({ data: { user } }) => {
      if (!user) return
      setUserId(user.id)
      const { data: p } = await supabase.from("profiles").select("tenant_id,name").eq("id", user.id).single()
      if (p?.tenant_id) setTenantId(p.tenant_id)
      if (p?.name) setTenantName(p.name)
      const { data } = await supabase.from("landscaping_estimates").select("*").eq("user_id", user.id).order("created_at", { ascending: false })
      setEstimates(data ?? [])
      if (p?.tenant_id) {
        const { data: pq } = await supabase.from("contractor_quotes").select("*")
          .eq("tenant_id", p.tenant_id).eq("status", "pending_review")
          .order("created_at", { ascending: false })
        setPendingQuotes(pq ?? [])
      }
      setLoading(false)
    })
  }, [])

  function openSendModal(q: PendingQuote) {
    setSendModal(q)
    setSendSqft(q.area_sqft ?? 0)
    setSendSelected(new Set(["mowing"]))
    setSendContact(q.customer_phone ?? q.customer_email ?? "")
    setSendName(q.customer_name ?? "")
    setSendErr("")
  }

  async function sendPendingEstimate() {
    if (!sendModal) return
    if (!sendContact.trim()) { setSendErr("Enter customer phone or email"); return }
    setSending(true); setSendErr("")
    const isEmail = sendContact.includes("@")
    const services = QUICK_SERVICES.filter(s => sendSelected.has(s.id))
      .map(s => ({ service: s.label, sqft: sendSqft, ratePerSqft: s.rate }))
    const total = services.reduce((t, s) => t + s.sqft * s.ratePerSqft, 0)
    const res = await fetch("/api/landscaping/send-estimate", {
      method: "POST", headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        tenant_id: tenantId, business_name: tenantName,
        address: sendModal.address, area_sqft: sendSqft,
        services, total,
        customer: { name: sendName, email: isEmail ? sendContact : "", phone: isEmail ? "" : sendContact },
        notes: sendModal.notes,
        map_image_url: sendModal.map_image_url,
      }),
    })
    const data = await res.json()
    if (data.token) {
      // Mark original pending quote as sent
      await supabase.from("contractor_quotes").update({ status: "sent" }).eq("id", sendModal.id)
      setPendingQuotes(prev => prev.filter(q => q.id !== sendModal.id))
      setSendModal(null)
    } else {
      setSendErr(data.error || "Failed to send")
    }
    setSending(false)
  }

  function openNew() {
    setEditEst(null)
    setForm({ client_name: "", client_phone: "", client_email: "", property_address: "", property_notes: "", service_type: SERVICE_TYPES[0], tax_rate: "0", valid_until: "", notes: "", status: "draft" })
    setLineItems([{ description: "", qty: "1", unit_price: "" }])
    setShowForm(true)
  }

  function openEdit(est: Estimate) {
    setEditEst(est)
    setForm({ client_name: est.client_name, client_phone: est.client_phone, client_email: est.client_email, property_address: est.property_address, property_notes: est.property_notes, service_type: est.service_type, tax_rate: String(est.tax_rate), valid_until: est.valid_until ?? "", notes: est.notes ?? "", status: est.status })
    setLineItems((est.line_items ?? []).map(li => ({ description: li.description, qty: String(li.qty), unit_price: String(li.unit_price) })))
    setShowForm(true)
  }

  async function saveEstimate(e: React.FormEvent) {
    e.preventDefault()
    setSaving(true)
    const items = lineItems.filter(li => li.description).map(li => ({ description: li.description, qty: parseFloat(li.qty) || 1, unit_price: parseFloat(li.unit_price) || 0 }))
    const payload = { ...form, tax_rate: parseFloat(form.tax_rate) || 0, line_items: items, user_id: userId }
    if (editEst) {
      const { data } = await supabase.from("landscaping_estimates").update(payload).eq("id", editEst.id).select().single()
      if (data) setEstimates(prev => prev.map(e => e.id === editEst.id ? data as Estimate : e))
    } else {
      const { data } = await supabase.from("landscaping_estimates").insert(payload).select().single()
      if (data) setEstimates(prev => [data as Estimate, ...prev])
    }
    setSaving(false)
    setShowForm(false)
  }

  async function updateStatus(id: string, status: string) {
    await supabase.from("landscaping_estimates").update({ status }).eq("id", id)
    setEstimates(prev => prev.map(e => e.id === id ? { ...e, status } : e))
  }

  async function deleteEstimate(id: string) {
    if (!confirm("Delete this estimate?")) return
    await supabase.from("landscaping_estimates").delete().eq("id", id)
    setEstimates(prev => prev.filter(e => e.id !== id))
    setShowForm(false)
  }

  function printEstimate(est: Estimate) {
    const sub = subtotal(est.line_items)
    const tax = sub * (est.tax_rate / 100)
    const tot = sub + tax
    const w = window.open("", "_blank")
    w?.document.write(`<html><head><title>Estimate</title><style>body{font-family:Arial;padding:40px;color:#111}h1{color:#1a4a2a}.items{width:100%;border-collapse:collapse;margin:20px 0}.items td,.items th{border:1px solid #ddd;padding:10px;text-align:left}.total{text-align:right;margin-top:20px;font-size:18px;font-weight:bold}</style></head><body>
      <h1>Estimate</h1>
      <p><strong>Client:</strong> ${est.client_name}</p>
      ${est.client_phone ? `<p><strong>Phone:</strong> ${est.client_phone}</p>` : ""}
      ${est.property_address ? `<p><strong>Property:</strong> ${est.property_address}</p>` : ""}
      ${est.property_notes ? `<p><strong>Notes:</strong> ${est.property_notes}</p>` : ""}
      <p><strong>Service:</strong> ${est.service_type}</p>
      <p><strong>Date:</strong> ${new Date(est.created_at).toLocaleDateString()}</p>
      ${est.valid_until ? `<p><strong>Valid Until:</strong> ${est.valid_until}</p>` : ""}
      <table class="items"><tr><th>Description</th><th>Qty</th><th>Unit Price</th><th>Total</th></tr>
      ${(est.line_items ?? []).map(i => `<tr><td>${i.description}</td><td>${i.qty}</td><td>$${i.unit_price.toFixed(2)}</td><td>$${(i.qty * i.unit_price).toFixed(2)}</td></tr>`).join("")}
      </table>
      <p style="text-align:right">Subtotal: $${sub.toFixed(2)}</p>
      ${est.tax_rate > 0 ? `<p style="text-align:right">Tax (${est.tax_rate}%): $${tax.toFixed(2)}</p>` : ""}
      <div class="total">Total: $${tot.toFixed(2)}</div>
      ${est.notes ? `<p style="margin-top:20px;color:#666">${est.notes}</p>` : ""}
      </body></html>`)
    w?.document.close()
    w?.print()
  }

  const filtered = filterStatus === "all" ? estimates : estimates.filter(e => e.status === filterStatus)
  const pending = estimates.filter(e => e.status === "sent").length
  const approved = estimates.filter(e => e.status === "approved").length
  const totalValue = estimates.filter(e => ["sent", "approved"].includes(e.status)).reduce((s, e) => s + totalWithTax(e.line_items ?? [], e.tax_rate), 0)

  return (
    <div style={{ padding: 32, maxWidth: 900, margin: "0 auto" }}>
      <div style={{ display: "flex", justifyContent: "space-between", alignItems: "flex-start", marginBottom: 8 }}>
        <div>
          <h1 style={{ fontSize: 24, fontWeight: 800, marginBottom: 4 }}>Estimates</h1>
          <p style={{ color: "#555", fontSize: 14 }}>Create quotes and track approvals</p>
        </div>
        <button onClick={openNew}
          style={{ background: ACCENT_BG, border: `1px solid ${ACCENT}`, borderRadius: 8, padding: "10px 18px", color: ACCENT, fontSize: 13, fontWeight: 700, cursor: "pointer", marginTop: 4 }}>
          + New Estimate
        </button>
      </div>

      {/* Summary */}
      <div style={{ display: "flex", gap: 12, margin: "20px 0" }}>
        {[
          { label: "Pending Approval", value: pending, color: "#4a9edd" },
          { label: "Approved", value: approved, color: ACCENT },
          { label: "Pipeline Value", value: `$${totalValue.toFixed(0)}`, color: "#e07030" },
        ].map(s => (
          <div key={s.label} style={{ background: "#0a0a0a", border: "1px solid #111", borderRadius: 12, padding: "12px 20px", flex: 1, textAlign: "center" }}>
            <div style={{ fontSize: 22, fontWeight: 900, color: s.color }}>{s.value}</div>
            <div style={{ fontSize: 10, color: "#444", fontWeight: 700, textTransform: "uppercase", letterSpacing: 0.5, marginTop: 2 }}>{s.label}</div>
          </div>
        ))}
      </div>

      {/*  PENDING FROM CALLS  */}
      {pendingQuotes.length > 0 && (
        <div style={{ marginBottom: 28 }}>
          <div style={{ display: "flex", alignItems: "center", gap: 10, marginBottom: 12 }}>
            <div style={{ width: 8, height: 8, background: "#e07030", borderRadius: "50%", animation: "pulse 1.5s ease-in-out infinite" }} />
            <div style={{ fontSize: 13, fontWeight: 700, color: "#e07030", textTransform: "uppercase", letterSpacing: 0.5 }}>
              From Calls — Needs Review ({pendingQuotes.length})
            </div>
          </div>
          <div style={{ display: "flex", flexDirection: "column", gap: 10 }}>
            {pendingQuotes.map(q => (
              <div key={q.id} style={{ background: "#0e0e0e", border: "1px solid #e0703033", borderRadius: 14, overflow: "hidden", display: "flex" }}>
                {q.map_image_url && (
                  // eslint-disable-next-line @next/next/no-img-element
                  <img src={q.map_image_url} alt="property" style={{ width: 100, objectFit: "cover", flexShrink: 0 }} />
                )}
                <div style={{ flex: 1, padding: "14px 16px", display: "flex", justifyContent: "space-between", alignItems: "center", gap: 12, flexWrap: "wrap" }}>
                  <div>
                    <div style={{ fontSize: 14, fontWeight: 700, color: "#fff", marginBottom: 3 }}>
                       {q.customer_name ?? "Phone Caller"}
                      {(q.customer_phone ?? q.customer_email) && <span style={{ color: "#555", fontWeight: 400, fontSize: 12 }}> · {q.customer_phone ?? q.customer_email}</span>}
                    </div>
                    <div style={{ fontSize: 12, color: "#666", marginBottom: 3 }}> {q.address}</div>
                    {q.area_sqft && <div style={{ fontSize: 12, color: ACCENT, fontWeight: 700 }}> AI measured: ~{Number(q.area_sqft).toLocaleString()} sq ft</div>}
                    {q.notes && <div style={{ fontSize: 11, color: "#444", marginTop: 3 }}>{q.notes}</div>}
                    <div style={{ fontSize: 11, color: "#333", marginTop: 4 }}>{new Date(q.created_at).toLocaleString()}</div>
                  </div>
                  <div style={{ display: "flex", gap: 8, flexShrink: 0 }}>
                    <button onClick={() => openSendModal(q)}
                      style={{ background: ACCENT, border: "none", borderRadius: 10, padding: "10px 18px", color: "#000", fontSize: 13, fontWeight: 800, cursor: "pointer", whiteSpace: "nowrap" }}>
                      Review & Send →
                    </button>
                    <button onClick={async () => {
                      await supabase.from("contractor_quotes").update({ status: "dismissed" }).eq("id", q.id)
                      setPendingQuotes(prev => prev.filter(x => x.id !== q.id))
                    }} style={{ background: "#111", border: "1px solid #222", borderRadius: 10, padding: "10px 12px", color: "#555", fontSize: 12, cursor: "pointer" }}>Dismiss</button>
                  </div>
                </div>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* Send modal for pending quote */}
      {sendModal && (
        <div style={{ position: "fixed", inset: 0, background: "rgba(0,0,0,0.85)", zIndex: 1000, display: "flex", alignItems: "flex-start", justifyContent: "center", padding: "20px 16px", overflowY: "auto" }}>
          <div style={{ background: "#0a0a0a", border: "1px solid #1a3a1a", borderRadius: 16, width: "100%", maxWidth: 520, padding: 24 }}>
            <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: 16 }}>
              <div style={{ fontSize: 16, fontWeight: 800 }}>Review & Send Estimate</div>
              <button onClick={() => setSendModal(null)} style={{ background: "none", border: "none", color: "#555", fontSize: 20, cursor: "pointer" }}>×</button>
            </div>

            {/* Satellite thumbnail */}
            {sendModal.map_image_url && (
              // eslint-disable-next-line @next/next/no-img-element
              <img src={sendModal.map_image_url} alt="property" style={{ width: "100%", borderRadius: 10, marginBottom: 14, maxHeight: 200, objectFit: "cover" }} />
            )}

            <div style={{ fontSize: 13, color: "#888", marginBottom: 14 }}> {sendModal.address}</div>

            {/* Sq ft */}
            <div style={{ display: "flex", alignItems: "center", gap: 10, marginBottom: 14 }}>
              <div style={{ fontSize: 12, color: "#555", fontWeight: 700, textTransform: "uppercase" as const, letterSpacing: 0.5 }}>Lawn sq ft:</div>
              <button onClick={() => setSendSqft(Math.max(100, sendSqft - 500))} style={{ background: "#1a1a1a", border: "none", borderRadius: 8, width: 32, height: 32, color: "#fff", fontSize: 18, cursor: "pointer" }}>−</button>
              <input type="number" value={sendSqft} onChange={e => setSendSqft(Number(e.target.value) || 0)}
                style={{ background: "#111", border: "1px solid #222", borderRadius: 8, padding: "6px 10px", color: ACCENT, fontSize: 16, fontWeight: 800, width: 100, outline: "none", textAlign: "center" as const }} />
              <button onClick={() => setSendSqft(sendSqft + 500)} style={{ background: "#1a1a1a", border: "none", borderRadius: 8, width: 32, height: 32, color: "#fff", fontSize: 18, cursor: "pointer" }}>+</button>
            </div>

            {/* Services */}
            <div style={{ marginBottom: 14 }}>
              <div style={{ fontSize: 11, color: "#555", fontWeight: 700, textTransform: "uppercase" as const, marginBottom: 8 }}>Services</div>
              <div style={{ display: "flex", flexDirection: "column" as const, gap: 6 }}>
                {QUICK_SERVICES.map(s => {
                  const on = sendSelected.has(s.id)
                  return (
                    <button key={s.id} onClick={() => { const n = new Set(sendSelected); on ? n.delete(s.id) : n.add(s.id); setSendSelected(n) }}
                      style={{ display: "flex", justifyContent: "space-between", alignItems: "center", background: on ? "#0a2a1a" : "#111", border: `1px solid ${on ? ACCENT : "#1a1a1a"}`, borderRadius: 8, padding: "10px 14px", cursor: "pointer", textAlign: "left" as const }}>
                      <span style={{ fontSize: 13, color: on ? "#fff" : "#666" }}>{s.label}</span>
                      <span style={{ fontSize: 13, fontWeight: 700, color: on ? ACCENT : "#333" }}>${(sendSqft * s.rate).toFixed(0)}</span>
                    </button>
                  )
                })}
              </div>
            </div>

            {/* Customer contact */}
            <div style={{ marginBottom: 14 }}>
              <div style={{ fontSize: 11, color: "#555", fontWeight: 700, textTransform: "uppercase" as const, marginBottom: 8 }}>Send To</div>
              <input value={sendName} onChange={e => setSendName(e.target.value)} placeholder="Customer name"
                style={{ background: "#111", border: "1px solid #222", borderRadius: 8, padding: "10px 12px", color: "#fff", fontSize: 13, width: "100%", outline: "none", marginBottom: 8, boxSizing: "border-box" as const }} />
              <input value={sendContact} onChange={e => setSendContact(e.target.value)} placeholder="Phone or email"
                style={{ background: "#111", border: "1px solid #222", borderRadius: 8, padding: "10px 12px", color: "#fff", fontSize: 13, width: "100%", outline: "none", boxSizing: "border-box" as const }} />
            </div>

            {sendErr && <div style={{ color: "#e05555", fontSize: 13, marginBottom: 12 }}>{sendErr}</div>}

            <div style={{ display: "flex", gap: 8 }}>
              <button onClick={sendPendingEstimate} disabled={sending || sendSelected.size === 0}
                style={{ flex: 1, background: ACCENT, border: "none", borderRadius: 10, padding: "13px 0", color: "#000", fontSize: 14, fontWeight: 800, cursor: "pointer", opacity: sending ? 0.7 : 1 }}>
                {sending ? "Sending..." : `Send Estimate — $${QUICK_SERVICES.filter(s => sendSelected.has(s.id)).reduce((t, s) => t + sendSqft * s.rate, 0).toFixed(0)}`}
              </button>
              <button onClick={() => setSendModal(null)} style={{ background: "#111", border: "1px solid #222", borderRadius: 10, padding: "13px 16px", color: "#666", fontSize: 13, cursor: "pointer" }}>Cancel</button>
            </div>
          </div>
        </div>
      )}

      <style>{`@keyframes pulse { 0%,100%{opacity:1} 50%{opacity:0.3} }`}</style>

      {/* Form modal */}
      {showForm && (
        <div style={{ position: "fixed", inset: 0, background: "rgba(0,0,0,0.8)", zIndex: 1000, display: "flex", alignItems: "flex-start", justifyContent: "center", padding: "20px 16px", paddingTop: "calc(env(safe-area-inset-top) + 20px)", overflowY: "auto" }}>
          <div style={{ background: "#0a0a0a", border: "1px solid #1a3a1a", borderRadius: 14, width: "100%", maxWidth: 600, maxHeight: "calc(100vh - env(safe-area-inset-top) - env(safe-area-inset-bottom) - 40px)", overflowY: "auto", padding: 28 }}>
            <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: 20 }}>
              <h2 style={{ fontSize: 16, fontWeight: 800 }}>{editEst ? "Edit Estimate" : "New Estimate"}</h2>
              <button onClick={() => setShowForm(false)} style={{ background: "none", border: "none", color: "#555", fontSize: 20, cursor: "pointer" }}>×</button>
            </div>
            <form onSubmit={saveEstimate} style={{ display: "flex", flexDirection: "column", gap: 14 }}>
              <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 12 }}>
                <div>
                  <div style={{ fontSize: 11, color: "#555", fontWeight: 700, textTransform: "uppercase" as const, marginBottom: 5 }}>Client Name *</div>
                  <input required value={form.client_name} onChange={e => setForm(f => ({ ...f, client_name: e.target.value }))} placeholder="Jane Smith" style={inputStyle} />
                </div>
                <div>
                  <div style={{ fontSize: 11, color: "#555", fontWeight: 700, textTransform: "uppercase" as const, marginBottom: 5 }}>Phone</div>
                  <input value={form.client_phone} onChange={e => setForm(f => ({ ...f, client_phone: e.target.value }))} placeholder="(555) 000-0000" style={inputStyle} />
                </div>
              </div>
              <div>
                <div style={{ fontSize: 11, color: "#555", fontWeight: 700, textTransform: "uppercase" as const, marginBottom: 5 }}>Property Address</div>
                <input value={form.property_address} onChange={e => setForm(f => ({ ...f, property_address: e.target.value }))} placeholder="123 Main St" style={inputStyle} />
              </div>
              <div>
                <div style={{ fontSize: 11, color: "#555", fontWeight: 700, textTransform: "uppercase" as const, marginBottom: 5 }}>Property Notes (gate codes, dogs, HOA, etc.)</div>
                <input value={form.property_notes} onChange={e => setForm(f => ({ ...f, property_notes: e.target.value }))} placeholder="e.g. Gate code #1234, large dog in backyard" style={inputStyle} />
              </div>
              <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr 1fr", gap: 12 }}>
                <div>
                  <div style={{ fontSize: 11, color: "#555", fontWeight: 700, textTransform: "uppercase" as const, marginBottom: 5 }}>Service Type</div>
                  <select value={form.service_type} onChange={e => setForm(f => ({ ...f, service_type: e.target.value }))} style={inputStyle}>
                    {SERVICE_TYPES.map(t => <option key={t} value={t}>{t}</option>)}
                  </select>
                </div>
                <div>
                  <div style={{ fontSize: 11, color: "#555", fontWeight: 700, textTransform: "uppercase" as const, marginBottom: 5 }}>Tax Rate (%)</div>
                  <input type="number" min="0" step="0.1" value={form.tax_rate} onChange={e => setForm(f => ({ ...f, tax_rate: e.target.value }))} placeholder="0" style={inputStyle} />
                </div>
                <div>
                  <div style={{ fontSize: 11, color: "#555", fontWeight: 700, textTransform: "uppercase" as const, marginBottom: 5 }}>Valid Until</div>
                  <input type="date" value={form.valid_until} onChange={e => setForm(f => ({ ...f, valid_until: e.target.value }))} style={inputStyle} />
                </div>
              </div>

              {/* Line items */}
              <div>
                <div style={{ fontSize: 11, color: "#555", fontWeight: 700, textTransform: "uppercase" as const, marginBottom: 8 }}>Line Items</div>
                {lineItems.map((li, i) => (
                  <div key={i} style={{ display: "grid", gridTemplateColumns: "2fr 80px 100px auto", gap: 8, marginBottom: 8, alignItems: "center" }}>
                    <input placeholder="Description (e.g. Lawn mowing, front + back)" style={inputStyle} value={li.description}
                      onChange={e => setLineItems(prev => prev.map((x, idx) => idx === i ? { ...x, description: e.target.value } : x))} />
                    <input type="number" min="0" step="0.1" placeholder="Qty" style={inputStyle} value={li.qty}
                      onChange={e => setLineItems(prev => prev.map((x, idx) => idx === i ? { ...x, qty: e.target.value } : x))} />
                    <input type="number" min="0" step="0.01" placeholder="Unit $" style={inputStyle} value={li.unit_price}
                      onChange={e => setLineItems(prev => prev.map((x, idx) => idx === i ? { ...x, unit_price: e.target.value } : x))} />
                    <button type="button" onClick={() => setLineItems(prev => prev.filter((_, idx) => idx !== i))}
                      style={{ background: "none", border: "1px solid #333", borderRadius: 8, padding: "0 10px", color: "#555", cursor: "pointer", fontSize: 16, height: 38 }}>×</button>
                  </div>
                ))}
                <button type="button" onClick={() => setLineItems(prev => [...prev, { description: "", qty: "1", unit_price: "" }])}
                  style={{ background: "transparent", border: "1px dashed #333", borderRadius: 8, padding: "7px 16px", color: "#555", fontSize: 12, cursor: "pointer" }}>+ Add Line</button>
                <div style={{ textAlign: "right", marginTop: 10 }}>
                  <div style={{ fontSize: 13, color: "#555", marginBottom: 2 }}>
                    Subtotal: ${lineItems.reduce((s, li) => s + (parseFloat(li.qty) || 0) * (parseFloat(li.unit_price) || 0), 0).toFixed(2)}
                  </div>
                  <div style={{ fontSize: 16, fontWeight: 700, color: ACCENT }}>
                    Total: ${(lineItems.reduce((s, li) => s + (parseFloat(li.qty) || 0) * (parseFloat(li.unit_price) || 0), 0) * (1 + (parseFloat(form.tax_rate) || 0) / 100)).toFixed(2)}
                  </div>
                </div>
              </div>

              <div>
                <div style={{ fontSize: 11, color: "#555", fontWeight: 700, textTransform: "uppercase" as const, marginBottom: 5 }}>Notes</div>
                <input value={form.notes} onChange={e => setForm(f => ({ ...f, notes: e.target.value }))} placeholder="Payment terms, conditions, etc." style={inputStyle} />
              </div>

              <div style={{ display: "flex", gap: 8, justifyContent: "space-between" }}>
                <div style={{ display: "flex", gap: 8 }}>
                  <button type="submit" disabled={saving}
                    style={{ background: ACCENT_BG, border: `1px solid ${ACCENT}`, borderRadius: 8, padding: "10px 20px", color: ACCENT, fontSize: 13, fontWeight: 700, cursor: "pointer", opacity: saving ? 0.6 : 1 }}>
                    {saving ? "Saving..." : editEst ? "Update Estimate" : "Create Estimate"}
                  </button>
                  <button type="button" onClick={() => setShowForm(false)}
                    style={{ background: "#111", border: "1px solid #222", borderRadius: 8, padding: "10px 16px", color: "#666", fontSize: 13, cursor: "pointer" }}>Cancel</button>
                </div>
                {editEst && (
                  <button type="button" onClick={() => deleteEstimate(editEst.id)}
                    style={{ background: "#1a0a0a", border: "1px solid #e05555", borderRadius: 8, padding: "10px 16px", color: "#e05555", fontSize: 13, cursor: "pointer" }}>Delete</button>
                )}
              </div>
            </form>
          </div>
        </div>
      )}

      {loading && <p style={{ color: "#555", fontSize: 14 }}>Loading...</p>}

      {!loading && estimates.length === 0 && (
        <div style={{ background: "#0a0a0a", border: "1px solid #111", borderRadius: 14, padding: 48, textAlign: "center" }}>
          <p style={{ color: "#555", fontSize: 14, marginBottom: 8 }}>No estimates yet.</p>
          <p style={{ color: "#333", fontSize: 13 }}>Create quotes for new clients before scheduling work.</p>
        </div>
      )}

      {estimates.length > 0 && (
        <>
          <div style={{ display: "flex", gap: 6, flexWrap: "wrap", marginBottom: 16 }}>
            {["all", "draft", "sent", "approved", "declined", "invoiced"].map(s => (
              <button key={s} onClick={() => setFilterStatus(s)} style={{
                padding: "5px 12px", borderRadius: 20, fontSize: 12, fontWeight: 600, cursor: "pointer",
                background: filterStatus === s ? ACCENT_BG : "#111",
                border: `1px solid ${filterStatus === s ? ACCENT : "#222"}`,
                color: filterStatus === s ? ACCENT : "#666", textTransform: "capitalize",
              }}>{s}</button>
            ))}
          </div>

          <div style={{ display: "flex", flexDirection: "column", gap: 10 }}>
            {filtered.map(est => {
              const tot = totalWithTax(est.line_items ?? [], est.tax_rate)
              const col = statusColor[est.status] ?? "#555"
              return (
                <div key={est.id} onClick={() => openEdit(est)}
                  style={{ background: "#0a0a0a", border: "1px solid #111", borderRadius: 12, padding: 20, display: "flex", justifyContent: "space-between", alignItems: "center", cursor: "pointer" }}
                  onMouseEnter={e => (e.currentTarget.style.borderColor = "#1a3a1a")}
                  onMouseLeave={e => (e.currentTarget.style.borderColor = "#111")}
                >
                  <div style={{ flex: 1 }}>
                    <div style={{ display: "flex", alignItems: "center", gap: 10, marginBottom: 6 }}>
                      <span style={{ fontSize: 15, fontWeight: 700, color: "#fff" }}>{est.client_name}</span>
                      <span style={{ background: col + "22", color: col, padding: "2px 8px", borderRadius: 12, fontSize: 11, fontWeight: 700, textTransform: "capitalize" }}>{est.status}</span>
                      <span style={{ background: "#1a1a1a", color: "#555", padding: "2px 8px", borderRadius: 12, fontSize: 11 }}>{est.service_type}</span>
                    </div>
                    {est.property_address && <div style={{ color: "#555", fontSize: 13, marginBottom: 2 }}>{est.property_address}</div>}
                    <div style={{ color: "#444", fontSize: 12 }}>
                      {new Date(est.created_at).toLocaleDateString()}
                      {est.valid_until ? ` · valid until ${est.valid_until}` : ""}
                      {(est.line_items ?? []).length > 0 && ` · ${(est.line_items ?? []).length} line items`}
                    </div>
                  </div>
                  <div style={{ display: "flex", flexDirection: "column", alignItems: "flex-end", gap: 8, marginLeft: 20 }}>
                    <span style={{ fontSize: 20, fontWeight: 800, color: ACCENT }}>${tot.toFixed(2)}</span>
                    <div style={{ display: "flex", gap: 6 }}>
                      {est.status === "draft" && <button onClick={ev => { ev.stopPropagation(); updateStatus(est.id, "sent") }} style={{ background: "#4a9edd22", border: "1px solid #4a9edd", borderRadius: 7, padding: "4px 10px", color: "#4a9edd", fontSize: 11, fontWeight: 700, cursor: "pointer" }}>Mark Sent</button>}
                      {est.status === "sent" && <>
                        <button onClick={ev => { ev.stopPropagation(); updateStatus(est.id, "approved") }} style={{ background: "#50c8a022", border: "1px solid #50c8a0", borderRadius: 7, padding: "4px 10px", color: "#50c8a0", fontSize: 11, fontWeight: 700, cursor: "pointer" }}>Approve</button>
                        <button onClick={ev => { ev.stopPropagation(); updateStatus(est.id, "declined") }} style={{ background: "#e0555522", border: "1px solid #e05555", borderRadius: 7, padding: "4px 10px", color: "#e05555", fontSize: 11, fontWeight: 700, cursor: "pointer" }}>Decline</button>
                      </>}
                      {est.status === "approved" && <button onClick={ev => { ev.stopPropagation(); updateStatus(est.id, "invoiced") }} style={{ background: "#c47a2b22", border: "1px solid #c47a2b", borderRadius: 7, padding: "4px 10px", color: "#c47a2b", fontSize: 11, fontWeight: 700, cursor: "pointer" }}>Invoice</button>}
                      <button onClick={ev => { ev.stopPropagation(); printEstimate(est) }} style={{ background: "#111", border: "1px solid #333", borderRadius: 7, padding: "4px 10px", color: "#888", fontSize: 11, cursor: "pointer" }}>Print</button>
                    </div>
                  </div>
                </div>
              )
            })}
          </div>
        </>
      )}
    </div>
  )
}
