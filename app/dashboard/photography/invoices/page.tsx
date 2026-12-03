"use client"

import { useState, useEffect, useCallback } from "react"
import { useRouter } from "next/navigation"
import { supabase } from "@/lib/supabase"
import { FileText, Plus, X, RefreshCw, Edit2 } from "lucide-react"

const ACCENT = "#6366f1"
const STATUSES = ["draft", "sent", "paid", "overdue"]
const STATUS_COLOR: Record<string, string> = { draft: "#666", sent: "#3b82f6", paid: "#22c55e", overdue: "#ef4444" }
const $ = (n: number) => new Intl.NumberFormat("en-US", { style: "currency", currency: "USD" }).format(n)
const INPUT = { width: "100%", padding: "10px 12px", backgroundColor: "#1a1a1a", border: "1px solid #2a2a2a", borderRadius: 8, color: "#fff", fontSize: 14, outline: "none", boxSizing: "border-box" as const }
const BTN = { padding: "10px 20px", backgroundColor: ACCENT, color: "#fff", border: "none", borderRadius: 8, cursor: "pointer", fontSize: 14, fontWeight: 600 as const }
const BTN_GHOST = { padding: "8px 12px", backgroundColor: "transparent", color: "#666", border: "1px solid #2a2a2a", borderRadius: 8, cursor: "pointer", fontSize: 13 }

export default function PhotographyInvoicesPage() {
  const router = useRouter()
  const [userId, setUserId] = useState("")
  const [invoices, setInvoices] = useState<any[]>([])
  const [loading, setLoading] = useState(true)
  const [filterStatus, setFilterStatus] = useState("all")
  const [modal, setModal] = useState(false)
  const [editing, setEditing] = useState<any>(null)
  const [saving, setSaving] = useState(false)
  const [form, setForm] = useState({ customer_name: "", total: "", status: "draft", due_date: "", notes: "" })

  const load = useCallback(async (uid: string) => {
    const { data } = await supabase.from("photography_invoices").select("*").eq("user_id", uid).order("created_at", { ascending: false })
    setInvoices(data ?? [])
    setLoading(false)
  }, [])

  useEffect(() => {
    supabase.auth.getUser().then(async ({ data }) => {
      if (!data.user) { router.push("/login"); return }
      setUserId(data.user.id); load(data.user.id)
    })
  }, [router, load])

  const openAdd = () => { setEditing(null); setForm({ customer_name: "", total: "", status: "draft", due_date: "", notes: "" }); setModal(true) }
  const openEdit = (inv: any) => { setEditing(inv); setForm({ customer_name: inv.customer_name, total: String(inv.total ?? ""), status: inv.status, due_date: inv.due_date ?? "", notes: inv.notes ?? "" }); setModal(true) }

  const save = async () => {
    if (!form.customer_name.trim()) return
    setSaving(true)
    const count = invoices.length
    const payload = { ...form, total: parseFloat(form.total) || 0, user_id: userId, invoice_number: editing?.invoice_number || `INV-${String(count + 1).padStart(4, "0")}` }
    if (editing) await supabase.from("photography_invoices").update(payload).eq("id", editing.id)
    else await supabase.from("photography_invoices").insert(payload)
    setSaving(false); setModal(false); load(userId)
  }

  const filtered = invoices.filter(inv => filterStatus === "all" || inv.status === filterStatus)
  const totalPaid = invoices.filter(inv => inv.status === "paid").reduce((s, inv) => s + (inv.total ?? 0), 0)
  const totalOutstanding = invoices.filter(inv => inv.status === "sent" || inv.status === "overdue").reduce((s, inv) => s + (inv.total ?? 0), 0)

  if (loading) return <div style={{ display: "flex", alignItems: "center", justifyContent: "center", minHeight: "60vh" }}><RefreshCw size={28} color={ACCENT} style={{ animation: "spin 1s linear infinite" }} /><style>{`@keyframes spin{from{transform:rotate(0deg)}to{transform:rotate(360deg)}}`}</style></div>

  return (
    <div style={{ padding: "24px 20px", maxWidth: 1000, margin: "0 auto" }}>
      <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", marginBottom: 24, flexWrap: "wrap", gap: 12 }}>
        <div>
          <h1 style={{ fontSize: 24, fontWeight: 700, color: "#fff", margin: 0 }}>Invoices</h1>
          <p style={{ color: "#666", fontSize: 14, margin: "4px 0 0" }}>{$(totalPaid)} paid · {$(totalOutstanding)} outstanding</p>
        </div>
        <button onClick={openAdd} style={BTN}><span style={{ display: "flex", alignItems: "center", gap: 8 }}><Plus size={16} />New Invoice</span></button>
      </div>

      <div style={{ display: "flex", gap: 8, marginBottom: 20, flexWrap: "wrap" }}>
        {(["all", ...STATUSES] as const).map(s => (
          <button key={s} onClick={() => setFilterStatus(s)} style={{ padding: "8px 14px", borderRadius: 8, border: `1px solid ${filterStatus === s ? ACCENT : "#2a2a2a"}`, backgroundColor: filterStatus === s ? `${ACCENT}20` : "transparent", color: filterStatus === s ? ACCENT : "#666", cursor: "pointer", fontSize: 13, textTransform: "capitalize" }}>
            {s === "all" ? `All (${invoices.length})` : s}
          </button>
        ))}
      </div>

      <div style={{ backgroundColor: "#0d0d0d", border: "1px solid #1a1a1a", borderRadius: 12, overflow: "hidden" }}>
        {filtered.length === 0 ? (
          <div style={{ display: "flex", flexDirection: "column", alignItems: "center", padding: 64, gap: 12 }}>
            <FileText size={40} color="#333" />
            <div style={{ color: "#555", fontSize: 14 }}>{filterStatus !== "all" ? `No ${filterStatus} invoices` : "No invoices yet"}</div>
            {filterStatus === "all" && <button onClick={openAdd} style={BTN}>Create First Invoice</button>}
          </div>
        ) : filtered.map((inv, idx) => (
          <div key={inv.id} style={{ display: "flex", alignItems: "center", justifyContent: "space-between", padding: "14px 20px", borderBottom: idx < filtered.length - 1 ? "1px solid #111" : "none" }}>
            <div style={{ display: "flex", alignItems: "center", gap: 12 }}>
              <div style={{ width: 36, height: 36, borderRadius: 8, backgroundColor: `${STATUS_COLOR[inv.status]}20`, display: "flex", alignItems: "center", justifyContent: "center" }}>
                <FileText size={16} color={STATUS_COLOR[inv.status]} />
              </div>
              <div>
                <div style={{ fontSize: 14, fontWeight: 600, color: "#fff" }}>{inv.invoice_number} · {inv.customer_name}</div>
                <div style={{ fontSize: 12, color: "#555" }}>{new Date(inv.created_at).toLocaleDateString("en-US", { month: "short", day: "numeric", year: "numeric" })}{inv.due_date ? ` · Due ${new Date(inv.due_date + "T12:00:00").toLocaleDateString("en-US", { month: "short", day: "numeric" })}` : ""}</div>
              </div>
            </div>
            <div style={{ display: "flex", alignItems: "center", gap: 12 }}>
              <span style={{ fontSize: 15, fontWeight: 700, color: "#fff" }}>{$(inv.total ?? 0)}</span>
              <span style={{ fontSize: 11, fontWeight: 600, color: STATUS_COLOR[inv.status], backgroundColor: `${STATUS_COLOR[inv.status]}20`, padding: "3px 8px", borderRadius: 100, textTransform: "capitalize" }}>{inv.status}</span>
              <button onClick={() => openEdit(inv)} style={BTN_GHOST}><Edit2 size={14} /></button>
            </div>
          </div>
        ))}
      </div>

      {modal && (
        <div style={{ position: "fixed", inset: 0, backgroundColor: "rgba(0,0,0,0.85)", zIndex: 100, display: "flex", alignItems: "center", justifyContent: "center", padding: 20 }}>
          <div style={{ backgroundColor: "#0d0d0d", border: "1px solid #1a1a1a", borderRadius: 16, padding: 28, width: "100%", maxWidth: 460 }}>
            <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", marginBottom: 24 }}>
              <h2 style={{ fontSize: 18, fontWeight: 700, color: "#fff", margin: 0 }}>{editing ? "Edit Invoice" : "New Invoice"}</h2>
              <button onClick={() => setModal(false)} style={{ background: "none", border: "none", color: "#666", cursor: "pointer" }}><X size={20} /></button>
            </div>
            <div style={{ display: "flex", flexDirection: "column", gap: 14 }}>
              <div>
                <label style={{ fontSize: 13, color: "#888", display: "block", marginBottom: 6 }}>Client Name *</label>
                <input value={form.customer_name} onChange={e => setForm(f => ({ ...f, customer_name: e.target.value }))} placeholder="Jane Smith" style={INPUT} />
              </div>
              <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 12 }}>
                <div>
                  <label style={{ fontSize: 13, color: "#888", display: "block", marginBottom: 6 }}>Amount ($)</label>
                  <input type="number" value={form.total} onChange={e => setForm(f => ({ ...f, total: e.target.value }))} placeholder="500" style={INPUT} />
                </div>
                <div>
                  <label style={{ fontSize: 13, color: "#888", display: "block", marginBottom: 6 }}>Status</label>
                  <select value={form.status} onChange={e => setForm(f => ({ ...f, status: e.target.value }))} style={INPUT}>
                    {STATUSES.map(s => <option key={s} value={s} style={{ textTransform: "capitalize" }}>{s.charAt(0).toUpperCase() + s.slice(1)}</option>)}
                  </select>
                </div>
              </div>
              <div>
                <label style={{ fontSize: 13, color: "#888", display: "block", marginBottom: 6 }}>Due Date</label>
                <input type="date" value={form.due_date} onChange={e => setForm(f => ({ ...f, due_date: e.target.value }))} style={INPUT} />
              </div>
              <div>
                <label style={{ fontSize: 13, color: "#888", display: "block", marginBottom: 6 }}>Notes</label>
                <textarea value={form.notes} onChange={e => setForm(f => ({ ...f, notes: e.target.value }))} rows={2} style={{ ...INPUT, resize: "vertical" }} />
              </div>
              <div style={{ display: "flex", gap: 10, justifyContent: "flex-end" }}>
                <button onClick={() => setModal(false)} style={BTN_GHOST}>Cancel</button>
                <button onClick={save} disabled={saving || !form.customer_name.trim()} style={{ ...BTN, opacity: saving || !form.customer_name.trim() ? 0.6 : 1 }}>{saving ? "Saving..." : editing ? "Save Changes" : "Create Invoice"}</button>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  )
}
