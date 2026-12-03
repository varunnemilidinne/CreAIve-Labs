"use client"

import { useEffect, useState } from "react"
import { useRouter } from "next/navigation"
import { supabase } from "@/lib/supabase"

interface LineItem { description: string; qty: number; unit_price: number }
interface Invoice {
  id: string
  tenant_id: string
  client_name: string
  phone: string
  description: string
  amount: number
  status: string
  created_at: string
  paid_at: string | null
  due_date: string
  notes: string
  tax_percent: number
  line_items: LineItem[]
  stripe_link: string
}

type TabType = "all" | "sent" | "paid" | "overdue"

export default function InvoicesPage() {
  const router = useRouter()
  const [tenantId, setTenantId] = useState<string | null>(null)
  const [invoices, setInvoices] = useState<Invoice[]>([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState("")
  const [activeTab, setActiveTab] = useState<TabType>("all")
  const [modalOpen, setModalOpen] = useState(false)
  const [saving, setSaving] = useState(false)
  const [saveError, setSaveError] = useState("")
  const [copiedId, setCopiedId] = useState<string | null>(null)

  const [form, setForm] = useState({
    client_name: "", phone: "", line_items: [{ description: "", qty: 1, unit_price: 0 }] as LineItem[],
    tax_percent: 0, due_date: "", notes: ""
  })
  const [formErrors, setFormErrors] = useState<Record<string, string>>({})

  const now = new Date()
  const monthStart = new Date(now.getFullYear(), now.getMonth(), 1).toISOString()

  useEffect(() => {
    async function init() {
      const { data: { user } } = await supabase.auth.getUser()
      if (!user) { router.push("/login"); return }
      const { data: profile } = await supabase.from("tenant_settings").select("tenant_id").eq("user_id", user.id).single()
      if (!profile) { setError("Tenant not found"); setLoading(false); return }
      setTenantId(profile.tenant_id)
      await fetchInvoices(profile.tenant_id)
      setLoading(false)
    }
    init()
  }, [])

  async function fetchInvoices(tId: string) {
    const { data, error: e } = await supabase.from("other_invoices").select("*").eq("tenant_id", tId).order("created_at", { ascending: false })
    if (e) { setError(e.message); return }
    setInvoices(data || [])
  }

  function isOverdue(inv: Invoice) {
    return inv.status === "sent" && new Date(inv.created_at) < new Date(now.getTime() - 14 * 86400000)
  }

  const tabInvoices = {
    all: invoices,
    sent: invoices.filter(i => i.status === "sent" && !isOverdue(i)),
    paid: invoices.filter(i => i.status === "paid"),
    overdue: invoices.filter(i => isOverdue(i)),
  }

  const paidThisMonth = invoices.filter(i => i.status === "paid" && i.paid_at && i.paid_at >= monthStart).reduce((s, i) => s + i.amount, 0)
  const outstanding = invoices.filter(i => i.status === "sent").reduce((s, i) => s + i.amount, 0)
  const overdueTot = invoices.filter(i => isOverdue(i)).reduce((s, i) => s + i.amount, 0)

  function calcTotal(items: LineItem[], tax: number) {
    const sub = items.reduce((s, l) => s + l.qty * l.unit_price, 0)
    return sub + sub * (tax / 100)
  }

  function validate() {
    const errs: Record<string, string> = {}
    if (!form.client_name.trim()) errs.client_name = "Required"
    if (!form.due_date) errs.due_date = "Required"
    if (form.line_items.some(l => !l.description.trim())) errs.line_items = "All items need a description"
    setFormErrors(errs)
    return Object.keys(errs).length === 0
  }

  async function handleSend() {
    if (!validate() || !tenantId) return
    setSaving(true); setSaveError("")
    try {
      const total = calcTotal(form.line_items, form.tax_percent)
      const res = await fetch("/api/other/invoices", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ ...form, amount: total, tenant_id: tenantId }),
      })
      const json = await res.json()
      if (!res.ok) throw new Error(json.error || "Failed")
      await fetchInvoices(tenantId)
      setModalOpen(false)
      setForm({ client_name: "", phone: "", line_items: [{ description: "", qty: 1, unit_price: 0 }], tax_percent: 0, due_date: "", notes: "" })
    } catch (e: any) {
      setSaveError(e.message)
    } finally { setSaving(false) }
  }

  async function markPaid(inv: Invoice) {
    if (!tenantId) return
    await supabase.from("other_invoices").update({ status: "paid", paid_at: new Date().toISOString() }).eq("id", inv.id).eq("tenant_id", tenantId)
    await fetchInvoices(tenantId)
  }

  async function deleteDraft(inv: Invoice) {
    if (!tenantId || inv.status !== "draft") return
    await supabase.from("other_invoices").delete().eq("id", inv.id).eq("tenant_id", tenantId)
    await fetchInvoices(tenantId)
  }

  function formatCurrency(v: number) { return "$" + (v || 0).toFixed(2).replace(/\B(?=(\d{3})+(?!\d))/g, ",") }
  function formatDate(d: string) {
    if (!d) return "—"
    return new Date(d).toLocaleDateString("en-US", { month: "short", day: "numeric", year: "numeric" })
  }

  function statusBadge(inv: Invoice) {
    if (isOverdue(inv)) return { bg: "#EF444418", border: "#EF444440", text: "#EF4444", label: "Overdue" }
    const m: Record<string, any> = {
      paid: { bg: "#10B98118", border: "#10B98140", text: "#10B981", label: "Paid" },
      sent: { bg: "#3B82F618", border: "#3B82F640", text: "#3B82F6", label: "Sent" },
      draft: { bg: "#55555518", border: "#55555540", text: "#888", label: "Draft" },
    }
    return m[inv.status] || m.draft
  }

  if (loading) return <div style={{ background: "#030303", minHeight: "100vh", display: "flex", alignItems: "center", justifyContent: "center", color: "#555" }}>Loading invoices…</div>

  return (
    <div style={{ background: "#030303", minHeight: "100vh", padding: "32px 24px", fontFamily: "system-ui, -apple-system, sans-serif" }}>
      <div style={{ maxWidth: 1100, margin: "0 auto" }}>
        {error && <div style={{ background: "#D32F2F18", border: "1px solid #D32F2F40", color: "#D32F2F", borderRadius: 8, padding: "12px 16px", marginBottom: 16 }}>{error}</div>}

        <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", marginBottom: 28 }}>
          <h1 style={{ color: "#fff", fontSize: 24, fontWeight: 700, margin: 0 }}>Invoices</h1>
          <button onClick={() => setModalOpen(true)} style={{ background: "#D32F2F", color: "#fff", border: "none", borderRadius: 8, padding: "10px 20px", cursor: "pointer", fontWeight: 600, fontSize: 14 }}>+ Create Invoice</button>
        </div>

        {/* Summary strip */}
        <div style={{ display: "grid", gridTemplateColumns: "repeat(3, 1fr)", gap: 16, marginBottom: 24 }}>
          {[
            { label: "Paid This Month", value: paidThisMonth, color: "#10B981" },
            { label: "Outstanding", value: outstanding, color: "#3B82F6" },
            { label: "Overdue", value: overdueTot, color: "#EF4444" },
          ].map(s => (
            <div key={s.label} style={{ background: "#0a0a0a", border: "1px solid #111", borderRadius: 10, padding: "16px 20px" }}>
              <div style={{ color: "#555", fontSize: 12, marginBottom: 4 }}>{s.label}</div>
              <div style={{ color: s.color, fontSize: 24, fontWeight: 700 }}>{formatCurrency(s.value)}</div>
            </div>
          ))}
        </div>

        {/* Tabs */}
        <div style={{ display: "flex", gap: 4, marginBottom: 20, background: "#0a0a0a", border: "1px solid #111", borderRadius: 10, padding: 4, width: "fit-content" }}>
          {(["all", "sent", "paid", "overdue"] as TabType[]).map(t => (
            <button key={t} onClick={() => setActiveTab(t)} style={{
              background: activeTab === t ? "#D32F2F18" : "transparent",
              border: activeTab === t ? "1px solid #D32F2F40" : "1px solid transparent",
              color: activeTab === t ? "#D32F2F" : "#555",
              borderRadius: 7, padding: "7px 16px", cursor: "pointer", fontSize: 13, fontWeight: 600, display: "flex", alignItems: "center", gap: 6
            }}>
              {t.charAt(0).toUpperCase() + t.slice(1)}
              <span style={{ background: "#111", borderRadius: 10, padding: "1px 7px", fontSize: 11, color: "#888" }}>{tabInvoices[t].length}</span>
            </button>
          ))}
        </div>

        {/* Invoice list */}
        {tabInvoices[activeTab].length === 0 ? (
          <div style={{ textAlign: "center", padding: "64px 0", color: "#555" }}>
            <div style={{ fontSize: 48, marginBottom: 12 }}>🧾</div>
            <div style={{ fontSize: 18, marginBottom: 8 }}>No invoices here</div>
            <button onClick={() => setModalOpen(true)} style={{ background: "#D32F2F", color: "#fff", border: "none", borderRadius: 8, padding: "10px 24px", cursor: "pointer", fontWeight: 600 }}>+ Create Invoice</button>
          </div>
        ) : (
          <div style={{ display: "flex", flexDirection: "column", gap: 8 }}>
            {tabInvoices[activeTab].map(inv => {
              const badge = statusBadge(inv)
              return (
                <div key={inv.id} style={{ background: "#0a0a0a", border: "1px solid #111", borderRadius: 10, padding: "16px 20px", display: "flex", alignItems: "center", gap: 16, flexWrap: "wrap" }}>
                  <div style={{ flex: 1, minWidth: 200 }}>
                    <div style={{ color: "#fff", fontSize: 15, fontWeight: 600 }}>{inv.client_name}</div>
                    <div style={{ color: "#555", fontSize: 13 }}>{inv.description}</div>
                    <div style={{ color: "#444", fontSize: 12 }}>Due: {formatDate(inv.due_date)}</div>
                  </div>
                  <div style={{ textAlign: "right" }}>
                    <div style={{ color: "#fff", fontSize: 18, fontWeight: 700 }}>{formatCurrency(inv.amount)}</div>
                    <div style={{ color: "#555", fontSize: 12 }}>{formatDate(inv.created_at)}</div>
                  </div>
                  <span style={{ fontSize: 12, fontWeight: 700, padding: "4px 12px", borderRadius: 20, background: badge.bg, border: `1px solid ${badge.border}`, color: badge.text }}>{badge.label}</span>
                  <div style={{ display: "flex", gap: 8 }}>
                    {inv.stripe_link && (
                      <button onClick={() => { navigator.clipboard.writeText(inv.stripe_link); setCopiedId(inv.id); setTimeout(() => setCopiedId(null), 2000) }}
                        style={{ background: "#111", border: "1px solid #222", color: "#aaa", borderRadius: 6, padding: "5px 12px", cursor: "pointer", fontSize: 12 }}>
                        {copiedId === inv.id ? "Copied!" : "Copy Link"}
                      </button>
                    )}
                    {inv.status !== "paid" && (
                      <button onClick={() => markPaid(inv)} style={{ background: "#10B98118", border: "1px solid #10B98140", color: "#10B981", borderRadius: 6, padding: "5px 12px", cursor: "pointer", fontSize: 12, fontWeight: 600 }}>Mark Paid</button>
                    )}
                    {inv.status === "draft" && (
                      <button onClick={() => deleteDraft(inv)} style={{ background: "#EF444418", border: "1px solid #EF444440", color: "#EF4444", borderRadius: 6, padding: "5px 12px", cursor: "pointer", fontSize: 12 }}>Delete</button>
                    )}
                  </div>
                </div>
              )
            })}
          </div>
        )}
      </div>

      {/* Create Invoice Modal */}
      {modalOpen && (
        <div style={{ position: "fixed", inset: 0, background: "rgba(0,0,0,0.85)", display: "flex", alignItems: "flex-end", justifyContent: "center", zIndex: 1000 }}>
          <div style={{ background: "#0a0a0a", border: "1px solid #111", borderRadius: "16px 16px 0 0", padding: 32, width: "100%", maxWidth: 600, maxHeight: "90vh", overflowY: "auto" }}>
            <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: 24 }}>
              <h2 style={{ color: "#fff", fontSize: 18, fontWeight: 700, margin: 0 }}>Create Invoice</h2>
              <button onClick={() => setModalOpen(false)} style={{ background: "transparent", border: "none", color: "#555", fontSize: 24, cursor: "pointer" }}>×</button>
            </div>
            {saveError && <div style={{ background: "#D32F2F18", border: "1px solid #D32F2F40", color: "#D32F2F", borderRadius: 6, padding: "8px 12px", marginBottom: 16, fontSize: 13 }}>{saveError}</div>}

            <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 14, marginBottom: 20 }}>
              <div style={{ gridColumn: "1 / -1" }}>
                <label style={{ color: "#888", fontSize: 12, display: "block", marginBottom: 4 }}>Client Name *</label>
                <input value={form.client_name} onChange={e => setForm(f => ({ ...f, client_name: e.target.value }))}
                  style={{ width: "100%", background: "#030303", border: formErrors.client_name ? "1px solid #D32F2F" : "1px solid #111", borderRadius: 6, padding: "9px 12px", color: "#fff", fontSize: 14, boxSizing: "border-box" }} />
                {formErrors.client_name && <div style={{ color: "#D32F2F", fontSize: 11, marginTop: 3 }}>{formErrors.client_name}</div>}
              </div>
              <div>
                <label style={{ color: "#888", fontSize: 12, display: "block", marginBottom: 4 }}>Phone</label>
                <input value={form.phone} onChange={e => setForm(f => ({ ...f, phone: e.target.value }))} style={{ width: "100%", background: "#030303", border: "1px solid #111", borderRadius: 6, padding: "9px 12px", color: "#fff", fontSize: 14, boxSizing: "border-box" }} />
              </div>
              <div>
                <label style={{ color: "#888", fontSize: 12, display: "block", marginBottom: 4 }}>Due Date *</label>
                <input type="date" value={form.due_date} onChange={e => setForm(f => ({ ...f, due_date: e.target.value }))}
                  style={{ width: "100%", background: "#030303", border: formErrors.due_date ? "1px solid #D32F2F" : "1px solid #111", borderRadius: 6, padding: "9px 12px", color: "#fff", fontSize: 14, boxSizing: "border-box" }} />
                {formErrors.due_date && <div style={{ color: "#D32F2F", fontSize: 11, marginTop: 3 }}>{formErrors.due_date}</div>}
              </div>
            </div>

            {/* Line Items */}
            <div style={{ marginBottom: 16 }}>
              <div style={{ color: "#888", fontSize: 12, marginBottom: 8 }}>LINE ITEMS</div>
              {form.line_items.map((item, idx) => (
                <div key={idx} style={{ display: "grid", gridTemplateColumns: "1fr 80px 100px 30px", gap: 8, marginBottom: 8, alignItems: "center" }}>
                  <input placeholder="Description" value={item.description} onChange={e => { const li = [...form.line_items]; li[idx].description = e.target.value; setForm(f => ({ ...f, line_items: li })) }}
                    style={{ background: "#030303", border: "1px solid #111", borderRadius: 6, padding: "8px 10px", color: "#fff", fontSize: 13 }} />
                  <input type="number" placeholder="Qty" value={item.qty} onChange={e => { const li = [...form.line_items]; li[idx].qty = Number(e.target.value); setForm(f => ({ ...f, line_items: li })) }}
                    style={{ background: "#030303", border: "1px solid #111", borderRadius: 6, padding: "8px 10px", color: "#fff", fontSize: 13 }} />
                  <input type="number" placeholder="Unit $" value={item.unit_price} onChange={e => { const li = [...form.line_items]; li[idx].unit_price = Number(e.target.value); setForm(f => ({ ...f, line_items: li })) }}
                    style={{ background: "#030303", border: "1px solid #111", borderRadius: 6, padding: "8px 10px", color: "#fff", fontSize: 13 }} />
                  <button onClick={() => setForm(f => ({ ...f, line_items: f.line_items.filter((_, i) => i !== idx) }))} style={{ background: "transparent", border: "none", color: "#EF4444", cursor: "pointer", fontSize: 18 }}>×</button>
                </div>
              ))}
              {formErrors.line_items && <div style={{ color: "#D32F2F", fontSize: 11, marginBottom: 6 }}>{formErrors.line_items}</div>}
              <button onClick={() => setForm(f => ({ ...f, line_items: [...f.line_items, { description: "", qty: 1, unit_price: 0 }] }))}
                style={{ background: "#111", border: "1px solid #222", color: "#888", borderRadius: 6, padding: "6px 14px", cursor: "pointer", fontSize: 13 }}>+ Add Item</button>
            </div>

            <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 14, marginBottom: 16 }}>
              <div>
                <label style={{ color: "#888", fontSize: 12, display: "block", marginBottom: 4 }}>Tax %</label>
                <input type="number" value={form.tax_percent} onChange={e => setForm(f => ({ ...f, tax_percent: Number(e.target.value) }))} style={{ width: "100%", background: "#030303", border: "1px solid #111", borderRadius: 6, padding: "9px 12px", color: "#fff", fontSize: 14, boxSizing: "border-box" }} />
              </div>
              <div style={{ display: "flex", alignItems: "flex-end", paddingBottom: 2 }}>
                <div style={{ color: "#fff", fontSize: 20, fontWeight: 700 }}>Total: {formatCurrency(calcTotal(form.line_items, form.tax_percent))}</div>
              </div>
            </div>

            <div style={{ marginBottom: 20 }}>
              <label style={{ color: "#888", fontSize: 12, display: "block", marginBottom: 4 }}>Notes</label>
              <textarea value={form.notes} onChange={e => setForm(f => ({ ...f, notes: e.target.value }))} rows={2} style={{ width: "100%", background: "#030303", border: "1px solid #111", borderRadius: 6, padding: "9px 12px", color: "#fff", fontSize: 14, resize: "vertical", boxSizing: "border-box" }} />
            </div>

            <div style={{ display: "flex", gap: 12 }}>
              <button onClick={() => setModalOpen(false)} style={{ flex: 1, background: "#111", border: "1px solid #222", color: "#888", borderRadius: 8, padding: "12px", cursor: "pointer" }}>Cancel</button>
              <button onClick={handleSend} disabled={saving} style={{ flex: 2, background: saving ? "#555" : "#D32F2F", border: "none", color: "#fff", borderRadius: 8, padding: "12px", cursor: saving ? "not-allowed" : "pointer", fontWeight: 600 }}>
                {saving ? "Sending…" : "Send Invoice"}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  )
}