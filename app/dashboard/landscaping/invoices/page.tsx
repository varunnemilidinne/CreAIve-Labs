"use client"

import { useEffect, useState } from "react"
import { supabase } from "@/lib/supabase"
import { Plus, Send, CheckCircle, ExternalLink, Trash2, X, DollarSign } from "lucide-react"

const ACCENT = "#50c8a0"
const ACCENT_BG = "#1a3a1a"

const STATUS_STYLE: Record<string, { bg: string; color: string; label: string }> = {
  draft:   { bg: "#111",    color: "#555",    label: "Draft" },
  sent:    { bg: "#1a2a3a", color: "#4a9edd", label: "Sent" },
  paid:    { bg: "#1a3a1a", color: ACCENT,    label: "Paid" },
  overdue: { bg: "#2a1500", color: "#f59e0b", label: "Overdue" },
}

interface LineItem { description: string; qty: number; unit_price: number }
interface Invoice {
  id: string; client_name: string; client_email: string | null; client_phone: string | null
  address: string | null; line_items: LineItem[]; subtotal: number; tax_rate: number; total: number
  status: string; stripe_payment_link: string | null; paid_at: string | null
  due_date: string | null; notes: string | null; created_at: string; job_id: string | null
}

const blank = {
  client_name: "", client_email: "", client_phone: "", address: "",
  tax_rate: 0, notes: "", due_date: "", send_now: false,
  line_items: [{ description: "Lawn Mowing", qty: 1, unit_price: 0 }] as LineItem[],
}

export default function LandscapingInvoices() {
  const [invoices, setInvoices] = useState<Invoice[]>([])
  const [tab, setTab] = useState<"all" | "draft" | "sent" | "paid" | "overdue">("all")
  const [loading, setLoading] = useState(true)
  const [userId, setUserId] = useState("")
  const [tenantId, setTenantId] = useState("")
  const [showModal, setShowModal] = useState(false)
  const [saving, setSaving] = useState(false)
  const [form, setForm] = useState(blank)

  useEffect(() => { load() }, [])

  async function load() {
    setLoading(true)
    const { data: { user } } = await supabase.auth.getUser()
    if (!user) return
    setUserId(user.id)
    const { data: profile } = await supabase.from("profiles").select("tenant_id").eq("id", user.id).single()
    setTenantId(profile?.tenant_id ?? "")
    const res = await fetch(`/api/landscaping/invoice?user_id=${user.id}`)
    const json = await res.json()
    setInvoices(json.invoices ?? [])
    setLoading(false)
  }

  const displayed = tab === "all" ? invoices : invoices.filter(i => i.status === tab)

  const totalRevenue = invoices.filter(i => i.status === "paid").reduce((s, i) => s + i.total, 0)
  const totalOutstanding = invoices.filter(i => i.status === "sent" || i.status === "overdue").reduce((s, i) => s + i.total, 0)

  function updateItem(idx: number, field: keyof LineItem, val: string) {
    const items = [...form.line_items]
    items[idx] = { ...items[idx], [field]: field === "description" ? val : parseFloat(val) || 0 }
    setForm(f => ({ ...f, line_items: items }))
  }
  function addItem() { setForm(f => ({ ...f, line_items: [...f.line_items, { description: "", qty: 1, unit_price: 0 }] })) }
  function removeItem(idx: number) { setForm(f => ({ ...f, line_items: f.line_items.filter((_, i) => i !== idx) })) }

  async function save(sendNow: boolean) {
    if (!form.client_name) return
    setSaving(true)
    const res = await fetch("/api/landscaping/invoice", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ ...form, user_id: userId, tenant_id: tenantId, send_now: sendNow }),
    })
    if (res.ok) { setShowModal(false); setForm(blank); await load() }
    setSaving(false)
  }

  async function markPaid(id: string) {
    await fetch("/api/landscaping/invoice", {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ id, status: "paid" }),
    })
    setInvoices(prev => prev.map(i => i.id === id ? { ...i, status: "paid", paid_at: new Date().toISOString() } : i))
  }

  async function deleteInvoice(id: string) {
    await fetch("/api/landscaping/invoice", {
      method: "DELETE",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ id }),
    })
    setInvoices(prev => prev.filter(i => i.id !== id))
  }

  const inp = { background: "#111", border: "1px solid #222", borderRadius: 8, padding: "9px 12px", color: "#fff", fontSize: 14, outline: "none" } as const
  const subtotal = form.line_items.reduce((s, i) => s + i.qty * i.unit_price, 0)
  const total = subtotal * (1 + form.tax_rate / 100)

  return (
    <div style={{ padding: 24, maxWidth: 900, margin: "0 auto" }}>
      {/* Header */}
      <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", marginBottom: 24 }}>
        <div>
          <h1 style={{ fontSize: 22, fontWeight: 700, margin: 0 }}>Invoices</h1>
          <p style={{ color: "#555", fontSize: 13, margin: "4px 0 0" }}>Auto-created when jobs complete. Customers pay via Stripe link.</p>
        </div>
        <button onClick={() => setShowModal(true)} style={{ display: "flex", alignItems: "center", gap: 8, background: ACCENT, border: "none", borderRadius: 10, padding: "10px 18px", color: "#000", fontWeight: 700, fontSize: 14, cursor: "pointer" }}>
          <Plus size={16} /> New Invoice
        </button>
      </div>

      {/* Summary cards */}
      <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(160px, 1fr))", gap: 12, marginBottom: 24 }}>
        {[
          { label: "Total Collected", val: `$${totalRevenue.toLocaleString(undefined, { minimumFractionDigits: 2 })}`, color: ACCENT },
          { label: "Outstanding", val: `$${totalOutstanding.toLocaleString(undefined, { minimumFractionDigits: 2 })}`, color: "#f59e0b" },
          { label: "Total Invoices", val: invoices.length, color: "#4a9edd" },
          { label: "Paid", val: invoices.filter(i => i.status === "paid").length, color: ACCENT },
        ].map(c => (
          <div key={c.label} style={{ background: "#0d0d0d", border: "1px solid #1a1a1a", borderRadius: 12, padding: 16 }}>
            <div style={{ fontSize: 12, color: "#555", marginBottom: 4 }}>{c.label}</div>
            <div style={{ fontSize: 22, fontWeight: 700, color: c.color }}>{c.val}</div>
          </div>
        ))}
      </div>

      {/* Tabs */}
      <div style={{ display: "flex", gap: 4, marginBottom: 16 }}>
        {(["all", "draft", "sent", "paid", "overdue"] as const).map(t => (
          <button key={t} onClick={() => setTab(t)} style={{ background: tab === t ? ACCENT_BG : "#111", border: `1px solid ${tab === t ? ACCENT : "#222"}`, borderRadius: 8, padding: "6px 14px", color: tab === t ? ACCENT : "#555", fontSize: 13, fontWeight: tab === t ? 600 : 400, cursor: "pointer", textTransform: "capitalize" }}>
            {t}
          </button>
        ))}
      </div>

      {/* Invoice list */}
      {loading ? (
        <div style={{ color: "#555", fontSize: 14, padding: 32 }}>Loading invoices...</div>
      ) : displayed.length === 0 ? (
        <div style={{ background: "#0d0d0d", border: "1px solid #1a1a1a", borderRadius: 12, padding: 48, textAlign: "center", color: "#555" }}>
          No invoices yet. Jobs that are marked complete will auto-create invoices.
        </div>
      ) : (
        <div style={{ display: "flex", flexDirection: "column", gap: 10 }}>
          {displayed.map(inv => {
            const st = STATUS_STYLE[inv.status] ?? STATUS_STYLE.draft
            return (
              <div key={inv.id} style={{ background: "#0d0d0d", border: "1px solid #1a1a1a", borderRadius: 12, padding: 16 }}>
                <div style={{ display: "flex", alignItems: "flex-start", justifyContent: "space-between", gap: 12 }}>
                  <div style={{ flex: 1 }}>
                    <div style={{ display: "flex", alignItems: "center", gap: 10, marginBottom: 4 }}>
                      <span style={{ fontWeight: 600, fontSize: 15 }}>{inv.client_name}</span>
                      <span style={{ background: st.bg, color: st.color, border: `1px solid ${st.color}`, borderRadius: 6, padding: "2px 8px", fontSize: 11, fontWeight: 600 }}>{st.label}</span>
                    </div>
                    {inv.address && <div style={{ color: "#555", fontSize: 12, marginBottom: 4 }}>{inv.address}</div>}
                    <div style={{ color: "#888", fontSize: 13 }}>
                      {inv.line_items.map((li, i) => (
                        <span key={i}>{li.description}{i < inv.line_items.length - 1 ? ", " : ""}</span>
                      ))}
                    </div>
                    <div style={{ fontSize: 12, color: "#444", marginTop: 4 }}>
                      Created {new Date(inv.created_at).toLocaleDateString()}
                      {inv.due_date && ` · Due ${new Date(inv.due_date).toLocaleDateString()}`}
                      {inv.paid_at && ` · Paid ${new Date(inv.paid_at).toLocaleDateString()}`}
                    </div>
                  </div>
                  <div style={{ textAlign: "right" }}>
                    <div style={{ fontSize: 20, fontWeight: 700, color: inv.status === "paid" ? ACCENT : "#fff" }}>${inv.total.toFixed(2)}</div>
                    <div style={{ display: "flex", gap: 6, marginTop: 8, justifyContent: "flex-end" }}>
                      {inv.stripe_payment_link && (
                        <a href={inv.stripe_payment_link} target="_blank" rel="noreferrer" style={{ display: "flex", alignItems: "center", gap: 5, background: "#1a2a3a", border: "1px solid #4a9edd", borderRadius: 7, padding: "5px 10px", color: "#4a9edd", fontSize: 12, textDecoration: "none" }}>
                          <ExternalLink size={12} /> Pay Link
                        </a>
                      )}
                      {inv.status !== "paid" && (
                        <button onClick={() => markPaid(inv.id)} style={{ display: "flex", alignItems: "center", gap: 5, background: ACCENT_BG, border: `1px solid ${ACCENT}`, borderRadius: 7, padding: "5px 10px", color: ACCENT, fontSize: 12, cursor: "pointer" }}>
                          <CheckCircle size={12} /> Mark Paid
                        </button>
                      )}
                      <button onClick={() => deleteInvoice(inv.id)} style={{ background: "#1a1a1a", border: "1px solid #2a2a2a", borderRadius: 7, padding: "5px 8px", color: "#555", cursor: "pointer" }}>
                        <Trash2 size={12} />
                      </button>
                    </div>
                  </div>
                </div>
              </div>
            )
          })}
        </div>
      )}

      {/* Create Invoice Modal */}
      {showModal && (
        <div style={{ position: "fixed", inset: 0, background: "rgba(0,0,0,0.8)", zIndex: 200, display: "flex", alignItems: "center", justifyContent: "center", padding: 16 }}>
          <div style={{ background: "#0d0d0d", border: "1px solid #1a1a1a", borderRadius: 16, padding: 24, width: "100%", maxWidth: 560, maxHeight: "90vh", overflowY: "auto" }}>
            <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", marginBottom: 20 }}>
              <h2 style={{ margin: 0, fontSize: 18, fontWeight: 700 }}>New Invoice</h2>
              <button onClick={() => setShowModal(false)} style={{ background: "none", border: "none", color: "#555", cursor: "pointer" }}><X size={20} /></button>
            </div>

            <div style={{ display: "flex", flexDirection: "column", gap: 12 }}>
              <input placeholder="Client name *" value={form.client_name} onChange={e => setForm(f => ({ ...f, client_name: e.target.value }))} style={{ ...inp, width: "100%" }} />
              <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 10 }}>
                <input placeholder="Email" value={form.client_email} onChange={e => setForm(f => ({ ...f, client_email: e.target.value }))} style={{ ...inp, width: "100%" }} />
                <input placeholder="Phone" value={form.client_phone} onChange={e => setForm(f => ({ ...f, client_phone: e.target.value }))} style={{ ...inp, width: "100%" }} />
              </div>
              <input placeholder="Property address" value={form.address} onChange={e => setForm(f => ({ ...f, address: e.target.value }))} style={{ ...inp, width: "100%" }} />
              <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 10 }}>
                <input type="date" placeholder="Due date" value={form.due_date} onChange={e => setForm(f => ({ ...f, due_date: e.target.value }))} style={{ ...inp, width: "100%", colorScheme: "dark" }} />
                <input type="number" placeholder="Tax %" min={0} max={30} value={form.tax_rate} onChange={e => setForm(f => ({ ...f, tax_rate: parseFloat(e.target.value) || 0 }))} style={{ ...inp, width: "100%" }} />
              </div>

              {/* Line items */}
              <div style={{ marginTop: 4 }}>
                <div style={{ fontSize: 13, color: "#888", marginBottom: 8 }}>Line Items</div>
                {form.line_items.map((li, idx) => (
                  <div key={idx} style={{ display: "grid", gridTemplateColumns: "1fr 60px 90px 32px", gap: 6, marginBottom: 6 }}>
                    <input placeholder="Description" value={li.description} onChange={e => updateItem(idx, "description", e.target.value)} style={{ ...inp }} />
                    <input type="number" placeholder="Qty" min={1} value={li.qty} onChange={e => updateItem(idx, "qty", e.target.value)} style={{ ...inp, textAlign: "center" }} />
                    <input type="number" placeholder="Price" min={0} step={0.01} value={li.unit_price} onChange={e => updateItem(idx, "unit_price", e.target.value)} style={{ ...inp }} />
                    <button onClick={() => removeItem(idx)} style={{ background: "#1a1a1a", border: "1px solid #2a2a2a", borderRadius: 8, color: "#555", cursor: "pointer" }}><X size={12} /></button>
                  </div>
                ))}
                <button onClick={addItem} style={{ background: "#111", border: "1px dashed #333", borderRadius: 8, padding: "7px 14px", color: "#555", fontSize: 13, cursor: "pointer", width: "100%", marginTop: 4 }}>+ Add Line</button>
              </div>

              <div style={{ background: "#111", border: "1px solid #1a1a1a", borderRadius: 10, padding: 14, marginTop: 4 }}>
                <div style={{ display: "flex", justifyContent: "space-between", fontSize: 13, color: "#888", marginBottom: 4 }}><span>Subtotal</span><span>${subtotal.toFixed(2)}</span></div>
                {form.tax_rate > 0 && <div style={{ display: "flex", justifyContent: "space-between", fontSize: 13, color: "#888", marginBottom: 4 }}><span>Tax ({form.tax_rate}%)</span><span>${(subtotal * form.tax_rate / 100).toFixed(2)}</span></div>}
                <div style={{ display: "flex", justifyContent: "space-between", fontSize: 16, fontWeight: 700, color: ACCENT }}><span>Total</span><span>${total.toFixed(2)}</span></div>
              </div>

              <textarea placeholder="Notes (optional)" value={form.notes} onChange={e => setForm(f => ({ ...f, notes: e.target.value }))} rows={2} style={{ ...inp, width: "100%", resize: "vertical" }} />

              <div style={{ display: "flex", gap: 10, marginTop: 8 }}>
                <button onClick={() => save(false)} disabled={saving} style={{ flex: 1, background: "#111", border: "1px solid #333", borderRadius: 10, padding: "12px 0", color: "#888", fontWeight: 600, fontSize: 14, cursor: "pointer" }}>
                  Save Draft
                </button>
                <button onClick={() => save(true)} disabled={saving || !form.client_email} style={{ flex: 2, display: "flex", alignItems: "center", justifyContent: "center", gap: 8, background: ACCENT, border: "none", borderRadius: 10, padding: "12px 0", color: "#000", fontWeight: 700, fontSize: 14, cursor: form.client_email ? "pointer" : "not-allowed", opacity: form.client_email ? 1 : 0.5 }}>
                  <Send size={16} /> {saving ? "Sending..." : "Send Invoice + Stripe Link"}
                </button>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  )
}
