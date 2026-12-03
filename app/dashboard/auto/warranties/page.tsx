"use client"

import { useState, useEffect, useCallback } from "react"
import { supabase } from "@/lib/supabase"
import { Shield, Plus, X, Edit2, Trash2, AlertTriangle, CheckCircle } from "lucide-react"

const ACCENT = "#E74C3C"
const INPUT: React.CSSProperties = { width: "100%", padding: "10px 12px", background: "#1a1a1a", border: "1px solid #2a2a2a", borderRadius: 8, color: "#fff", fontSize: 14, outline: "none", boxSizing: "border-box" }
const LABEL: React.CSSProperties = { display: "block", fontSize: 12, color: "#888", marginBottom: 6, fontWeight: 500 }

function Modal({ open, onClose, title, children }: any) {
  if (!open) return null
  return (
    <div style={{ position: "fixed", inset: 0, background: "rgba(0,0,0,0.85)", zIndex: 100, display: "flex", alignItems: "center", justifyContent: "center", padding: 20 }}>
      <div style={{ background: "#0d0d0d", border: "1px solid #1a1a1a", borderRadius: 16, padding: 28, width: "100%", maxWidth: 540, maxHeight: "90vh", overflowY: "auto" }}>
        <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", marginBottom: 24 }}>
          <h2 style={{ fontSize: 18, fontWeight: 700, color: "#fff", margin: 0 }}>{title}</h2>
          <button onClick={onClose} style={{ background: "none", border: "none", color: "#666", cursor: "pointer" }}><X size={20} /></button>
        </div>
        {children}
      </div>
    </div>
  )
}

function daysUntil(dateStr: string) {
  const diff = new Date(dateStr).getTime() - Date.now()
  return Math.ceil(diff / (1000 * 60 * 60 * 24))
}

const blank = { customer_name: "", vehicle_desc: "", service_name: "", covered_by: "shop", expiry_date: "", mileage_limit: "", part_number: "", notes: "", voided: false }

export default function WarrantiesPage() {
  const [userId, setUserId] = useState("")
  const [tenantId, setTenantId] = useState("")
  const [warranties, setWarranties] = useState<any[]>([])
  const [loading, setLoading] = useState(true)
  const [filter, setFilter] = useState("active")
  const [modal, setModal] = useState(false)
  const [editing, setEditing] = useState<any>(null)
  const [form, setForm] = useState({ ...blank })
  const [saving, setSaving] = useState(false)

  const load = useCallback(async (uid: string) => {
    const { data } = await supabase.from("auto_warranties").select("*").eq("user_id", uid).order("expiry_date")
    setWarranties(data ?? [])
    setLoading(false)
  }, [])

  useEffect(() => {
    supabase.auth.getUser().then(async ({ data }) => {
      if (!data.user) return
      const uid = data.user.id; setUserId(uid)
      const { data: p } = await supabase.from("profiles").select("tenant_id").eq("id", uid).single()
      setTenantId(p?.tenant_id ?? "")
      load(uid)
    })
  }, [load])

  function openEdit(w: any) {
    setEditing(w)
    setForm({ customer_name: w.customer_name ?? "", vehicle_desc: w.vehicle_desc ?? "", service_name: w.service_name ?? "", covered_by: w.covered_by ?? "shop", expiry_date: w.expiry_date ?? "", mileage_limit: w.mileage_limit ? String(w.mileage_limit) : "", part_number: w.part_number ?? "", notes: w.notes ?? "", voided: w.voided ?? false })
    setModal(true)
  }

  async function save() {
    if (!form.service_name.trim()) return
    setSaving(true)
    const payload = { ...form, user_id: userId, tenant_id: tenantId, mileage_limit: form.mileage_limit ? parseInt(form.mileage_limit) : null, expiry_date: form.expiry_date || null }
    if (editing) {
      const { data } = await supabase.from("auto_warranties").update(payload).eq("id", editing.id).select().single()
      if (data) setWarranties(prev => prev.map(w => w.id === editing.id ? data : w))
    } else {
      const { data } = await supabase.from("auto_warranties").insert([payload]).select().single()
      if (data) setWarranties(prev => [...prev, data].sort((a, b) => (a.expiry_date ?? "").localeCompare(b.expiry_date ?? "")))
    }
    setSaving(false); setModal(false)
  }

  async function remove(id: string) {
    if (!confirm("Delete this warranty?")) return
    await supabase.from("auto_warranties").delete().eq("id", id)
    setWarranties(prev => prev.filter(w => w.id !== id))
  }

  const today = new Date().toISOString().split("T")[0]
  const filtered = warranties.filter(w => {
    if (filter === "active") return !w.voided && (!w.expiry_date || w.expiry_date >= today)
    if (filter === "expiring") return !w.voided && w.expiry_date && daysUntil(w.expiry_date) <= 30 && daysUntil(w.expiry_date) >= 0
    if (filter === "expired") return w.voided || (w.expiry_date && w.expiry_date < today)
    return true
  })

  const expiringSoon = warranties.filter(w => !w.voided && w.expiry_date && daysUntil(w.expiry_date) <= 30 && daysUntil(w.expiry_date) >= 0)

  return (
    <div>
      <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", marginBottom: 28, flexWrap: "wrap", gap: 12 }}>
        <div>
          <h1 style={{ fontSize: 24, fontWeight: 700, margin: 0 }}>Warranties</h1>
          <p style={{ color: "#666", fontSize: 14, margin: "4px 0 0" }}>
            {warranties.filter(w => !w.voided && (!w.expiry_date || w.expiry_date >= today)).length} active
            {expiringSoon.length > 0 && <span style={{ color: "#f39c12", fontWeight: 600 }}> · {expiringSoon.length} expiring soon</span>}
          </p>
        </div>
        <button onClick={() => { setEditing(null); setForm({ ...blank }); setModal(true) }} style={{ display: "flex", alignItems: "center", gap: 8, padding: "10px 18px", background: ACCENT, border: "none", borderRadius: 8, color: "#fff", cursor: "pointer", fontSize: 14, fontWeight: 600 }}>
          <Plus size={16} /> Add Warranty
        </button>
      </div>

      <div style={{ display: "flex", gap: 8, marginBottom: 20 }}>
        {["all", "active", "expiring", "expired"].map(f => (
          <button key={f} onClick={() => setFilter(f)} style={{ padding: "9px 16px", background: filter === f ? ACCENT : "#1a1a1a", border: `1px solid ${filter === f ? ACCENT : "#2a2a2a"}`, borderRadius: 8, color: filter === f ? "#fff" : "#888", cursor: "pointer", fontSize: 12, fontWeight: 500, textTransform: "capitalize" }}>
            {f}
          </button>
        ))}
      </div>

      {loading ? <div style={{ textAlign: "center", padding: 60, color: "#555" }}>Loading...</div> :
        filtered.length === 0 ? (
          <div style={{ background: "#0d0d0d", border: "1px solid #1a1a1a", borderRadius: 12, padding: 48, textAlign: "center" }}>
            <Shield size={40} color="#333" style={{ marginBottom: 12 }} />
            <p style={{ color: "#666", margin: "0 0 16px", fontSize: 14 }}>No warranties on file.</p>
            <button onClick={() => { setEditing(null); setForm({ ...blank }); setModal(true) }} style={{ padding: "10px 20px", background: ACCENT, border: "none", borderRadius: 8, color: "#fff", cursor: "pointer", fontSize: 14, fontWeight: 600 }}>Add First Warranty</button>
          </div>
        ) : (
          <div style={{ display: "flex", flexDirection: "column", gap: 8 }}>
            {filtered.map(w => {
              const days = w.expiry_date ? daysUntil(w.expiry_date) : null
              const isExpired = w.voided || (days !== null && days < 0)
              const isExpiring = !isExpired && days !== null && days <= 30
              const statusColor = isExpired ? "#888" : isExpiring ? "#f39c12" : "#27ae60"
              return (
                <div key={w.id} style={{ background: "#0d0d0d", border: "1px solid #1a1a1a", borderRadius: 10, padding: "16px 18px", display: "flex", alignItems: "flex-start", gap: 14, opacity: isExpired ? 0.6 : 1, flexWrap: "wrap" }}>
                  <div style={{ width: 36, height: 36, borderRadius: 10, background: statusColor + "18", display: "flex", alignItems: "center", justifyContent: "center", flexShrink: 0 }}>
                    {isExpired ? <X size={16} color={statusColor} /> : isExpiring ? <AlertTriangle size={16} color={statusColor} /> : <CheckCircle size={16} color={statusColor} />}
                  </div>
                  <div style={{ flex: 1, minWidth: 200 }}>
                    <div style={{ fontWeight: 600, fontSize: 14, color: "#e8e8e8" }}>{w.service_name}</div>
                    <div style={{ fontSize: 13, color: "#888", marginTop: 2 }}>{w.customer_name}{w.vehicle_desc ? ` · ${w.vehicle_desc}` : ""}</div>
                    {w.part_number && <div style={{ fontSize: 12, color: "#555", fontFamily: "monospace", marginTop: 1 }}>Part: {w.part_number}</div>}
                    {w.notes && <div style={{ fontSize: 12, color: "#666", marginTop: 2 }}>{w.notes}</div>}
                  </div>
                  <div style={{ textAlign: "right", flexShrink: 0 }}>
                    {w.expiry_date ? (
                      <>
                        <div style={{ fontSize: 13, fontWeight: 700, color: statusColor }}>
                          {isExpired ? "Expired" : days === 0 ? "Expires today" : `${days}d left`}
                        </div>
                        <div style={{ fontSize: 11, color: "#555" }}>Exp. {new Date(w.expiry_date + "T12:00:00").toLocaleDateString("en-US", { month: "short", day: "numeric", year: "numeric" })}</div>
                      </>
                    ) : (
                      <div style={{ fontSize: 12, color: "#555" }}>No expiry set</div>
                    )}
                    <div style={{ fontSize: 11, color: "#555", marginTop: 2, textTransform: "capitalize" }}>{w.covered_by}</div>
                  </div>
                  <div style={{ display: "flex", gap: 6 }}>
                    <button onClick={() => openEdit(w)} style={{ padding: "6px 10px", background: "#1a1a1a", border: "1px solid #2a2a2a", borderRadius: 6, color: "#ccc", cursor: "pointer" }}><Edit2 size={13} /></button>
                    <button onClick={() => remove(w.id)} style={{ padding: "6px 10px", background: "#1a1a1a", border: "1px solid #2a2a2a", borderRadius: 6, color: "#e05555", cursor: "pointer" }}><Trash2 size={13} /></button>
                  </div>
                </div>
              )
            })}
          </div>
        )}

      <Modal open={modal} onClose={() => setModal(false)} title={editing ? "Edit Warranty" : "Add Warranty"}>
        <div style={{ display: "flex", flexDirection: "column", gap: 14 }}>
          <div>
            <label style={LABEL}>Service / Part *</label>
            <input style={INPUT} value={form.service_name} onChange={e => setForm(p => ({ ...p, service_name: e.target.value }))} placeholder="Brake pad replacement, battery, tires..." />
          </div>
          <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 12 }}>
            <div>
              <label style={LABEL}>Customer</label>
              <input style={INPUT} value={form.customer_name} onChange={e => setForm(p => ({ ...p, customer_name: e.target.value }))} placeholder="Customer name" />
            </div>
            <div>
              <label style={LABEL}>Vehicle</label>
              <input style={INPUT} value={form.vehicle_desc} onChange={e => setForm(p => ({ ...p, vehicle_desc: e.target.value }))} placeholder="2020 Toyota Camry" />
            </div>
          </div>
          <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 12 }}>
            <div>
              <label style={LABEL}>Expiry Date</label>
              <input style={INPUT} type="date" value={form.expiry_date} onChange={e => setForm(p => ({ ...p, expiry_date: e.target.value }))} />
            </div>
            <div>
              <label style={LABEL}>Mileage Limit</label>
              <input style={INPUT} type="number" value={form.mileage_limit} onChange={e => setForm(p => ({ ...p, mileage_limit: e.target.value }))} placeholder="12000" />
            </div>
          </div>
          <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 12 }}>
            <div>
              <label style={LABEL}>Covered By</label>
              <select style={{ ...INPUT, appearance: "none" }} value={form.covered_by} onChange={e => setForm(p => ({ ...p, covered_by: e.target.value }))}>
                <option value="shop">Shop</option>
                <option value="manufacturer">Manufacturer</option>
                <option value="parts supplier">Parts Supplier</option>
              </select>
            </div>
            <div>
              <label style={LABEL}>Part Number</label>
              <input style={{ ...INPUT, fontFamily: "monospace" }} value={form.part_number} onChange={e => setForm(p => ({ ...p, part_number: e.target.value }))} placeholder="Part #" />
            </div>
          </div>
          <div>
            <label style={LABEL}>Notes</label>
            <textarea style={{ ...INPUT, minHeight: 60, resize: "vertical" }} value={form.notes} onChange={e => setForm(p => ({ ...p, notes: e.target.value }))} />
          </div>
          <div style={{ display: "flex", gap: 10, justifyContent: "flex-end", marginTop: 8 }}>
            <button onClick={() => setModal(false)} style={{ padding: "10px 20px", background: "transparent", border: "1px solid #2a2a2a", borderRadius: 8, color: "#888", cursor: "pointer", fontSize: 14 }}>Cancel</button>
            <button onClick={save} disabled={saving} style={{ padding: "10px 20px", background: ACCENT, border: "none", borderRadius: 8, color: "#fff", cursor: "pointer", fontSize: 14, fontWeight: 600 }}>
              {saving ? "Saving..." : editing ? "Save Changes" : "Add Warranty"}
            </button>
          </div>
        </div>
      </Modal>
    </div>
  )
}
