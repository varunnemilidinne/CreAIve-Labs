"use client"

import { useState, useEffect, useCallback } from "react"
import { supabase } from "@/lib/supabase"
import { Wrench, Plus, X, Edit2, Trash2, Clock } from "lucide-react"

const ACCENT = "#E74C3C"
const CATEGORIES = ["Oil Change", "Brakes", "Tires", "Engine", "Transmission", "Electrical", "AC / Heating", "Suspension", "Exhaust", "Diagnostics", "Detailing", "Other"]
const INPUT: React.CSSProperties = { width: "100%", padding: "10px 12px", background: "#1a1a1a", border: "1px solid #2a2a2a", borderRadius: 8, color: "#fff", fontSize: 14, outline: "none", boxSizing: "border-box" }
const LABEL: React.CSSProperties = { display: "block", fontSize: 12, color: "#888", marginBottom: 6, fontWeight: 500 }

function Modal({ open, onClose, title, children }: any) {
  if (!open) return null
  return (
    <div style={{ position: "fixed", inset: 0, background: "rgba(0,0,0,0.85)", zIndex: 100, display: "flex", alignItems: "center", justifyContent: "center", padding: 20 }}>
      <div style={{ background: "#0d0d0d", border: "1px solid #1a1a1a", borderRadius: 16, padding: 28, width: "100%", maxWidth: 500, maxHeight: "90vh", overflowY: "auto" }}>
        <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", marginBottom: 24 }}>
          <h2 style={{ fontSize: 18, fontWeight: 700, color: "#fff", margin: 0 }}>{title}</h2>
          <button onClick={onClose} style={{ background: "none", border: "none", color: "#666", cursor: "pointer" }}><X size={20} /></button>
        </div>
        {children}
      </div>
    </div>
  )
}

const blank = { name: "", category: "Other", base_price: "", estimated_hours: "", description: "", active: true }

export default function ServicesPage() {
  const [userId, setUserId] = useState("")
  const [tenantId, setTenantId] = useState("")
  const [services, setServices] = useState<any[]>([])
  const [loading, setLoading] = useState(true)
  const [modal, setModal] = useState(false)
  const [editing, setEditing] = useState<any>(null)
  const [form, setForm] = useState({ ...blank })
  const [saving, setSaving] = useState(false)

  const load = useCallback(async (uid: string) => {
    const { data } = await supabase.from("auto_services").select("*").eq("user_id", uid).order("category").order("name")
    setServices(data ?? [])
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

  function openEdit(s: any) {
    setEditing(s)
    setForm({ name: s.name, category: s.category ?? "Other", base_price: s.base_price ? String(s.base_price) : "", estimated_hours: s.estimated_hours ? String(s.estimated_hours) : "", description: s.description ?? "", active: s.active ?? true })
    setModal(true)
  }

  async function save() {
    if (!form.name.trim()) return
    setSaving(true)
    const payload = { ...form, user_id: userId, tenant_id: tenantId, base_price: form.base_price ? parseFloat(form.base_price) : null, estimated_hours: form.estimated_hours ? parseFloat(form.estimated_hours) : null }
    if (editing) {
      const { data } = await supabase.from("auto_services").update(payload).eq("id", editing.id).select().single()
      if (data) setServices(prev => prev.map(s => s.id === editing.id ? data : s))
    } else {
      const { data } = await supabase.from("auto_services").insert([payload]).select().single()
      if (data) setServices(prev => [...prev, data].sort((a, b) => a.category.localeCompare(b.category) || a.name.localeCompare(b.name)))
    }
    setSaving(false); setModal(false)
  }

  async function remove(id: string) {
    if (!confirm("Remove this service?")) return
    await supabase.from("auto_services").delete().eq("id", id)
    setServices(prev => prev.filter(s => s.id !== id))
  }

  const grouped = services.reduce((acc: Record<string, any[]>, s) => {
    const cat = s.category ?? "Other"
    if (!acc[cat]) acc[cat] = []
    acc[cat].push(s)
    return acc
  }, {})

  return (
    <div>
      <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", marginBottom: 28, flexWrap: "wrap", gap: 12 }}>
        <div>
          <h1 style={{ fontSize: 24, fontWeight: 700, margin: 0 }}>Services</h1>
          <p style={{ color: "#666", fontSize: 14, margin: "4px 0 0" }}>{services.filter(s => s.active !== false).length} active services</p>
        </div>
        <button onClick={() => { setEditing(null); setForm({ ...blank }); setModal(true) }} style={{ display: "flex", alignItems: "center", gap: 8, padding: "10px 18px", background: ACCENT, border: "none", borderRadius: 8, color: "#fff", cursor: "pointer", fontSize: 14, fontWeight: 600 }}>
          <Plus size={16} /> Add Service
        </button>
      </div>

      {loading ? <div style={{ textAlign: "center", padding: 60, color: "#555" }}>Loading...</div> :
        services.length === 0 ? (
          <div style={{ background: "#0d0d0d", border: "1px solid #1a1a1a", borderRadius: 12, padding: 48, textAlign: "center" }}>
            <Wrench size={40} color="#333" style={{ marginBottom: 12 }} />
            <p style={{ color: "#666", margin: "0 0 16px", fontSize: 14 }}>No services configured. Add your shop's service menu.</p>
            <button onClick={() => { setEditing(null); setForm({ ...blank }); setModal(true) }} style={{ padding: "10px 20px", background: ACCENT, border: "none", borderRadius: 8, color: "#fff", cursor: "pointer", fontSize: 14, fontWeight: 600 }}>Add First Service</button>
          </div>
        ) : (
          <div style={{ display: "flex", flexDirection: "column", gap: 24 }}>
            {Object.entries(grouped).map(([cat, items]) => (
              <div key={cat}>
                <div style={{ fontSize: 12, fontWeight: 700, color: "#555", textTransform: "uppercase", letterSpacing: 0.8, marginBottom: 10 }}>{cat}</div>
                <div style={{ display: "flex", flexDirection: "column", gap: 6 }}>
                  {items.map(s => (
                    <div key={s.id} style={{ background: "#0d0d0d", border: "1px solid #1a1a1a", borderRadius: 10, padding: "14px 18px", display: "flex", alignItems: "center", gap: 14, opacity: s.active === false ? 0.5 : 1, flexWrap: "wrap" }}>
                      <div style={{ flex: 1, minWidth: 200 }}>
                        <div style={{ fontWeight: 600, fontSize: 14, color: "#e8e8e8" }}>{s.name}</div>
                        {s.description && <div style={{ fontSize: 12, color: "#666", marginTop: 2 }}>{s.description}</div>}
                      </div>
                      {s.estimated_hours && (
                        <div style={{ display: "flex", alignItems: "center", gap: 5, fontSize: 13, color: "#888" }}>
                          <Clock size={12} color="#555" />{s.estimated_hours}h
                        </div>
                      )}
                      {s.base_price && (
                        <div style={{ fontSize: 15, fontWeight: 700, color: "#27ae60" }}>${Number(s.base_price).toFixed(0)}</div>
                      )}
                      <div style={{ display: "flex", gap: 6 }}>
                        <button onClick={() => openEdit(s)} style={{ padding: "6px 12px", background: "#1a1a1a", border: "1px solid #2a2a2a", borderRadius: 6, color: "#ccc", cursor: "pointer" }}><Edit2 size={13} /></button>
                        <button onClick={() => remove(s.id)} style={{ padding: "6px 12px", background: "#1a1a1a", border: "1px solid #2a2a2a", borderRadius: 6, color: "#e05555", cursor: "pointer" }}><Trash2 size={13} /></button>
                      </div>
                    </div>
                  ))}
                </div>
              </div>
            ))}
          </div>
        )}

      <Modal open={modal} onClose={() => setModal(false)} title={editing ? "Edit Service" : "Add Service"}>
        <div style={{ display: "flex", flexDirection: "column", gap: 14 }}>
          <div>
            <label style={LABEL}>Service Name *</label>
            <input style={INPUT} value={form.name} onChange={e => setForm(p => ({ ...p, name: e.target.value }))} placeholder="Full synthetic oil change" />
          </div>
          <div>
            <label style={LABEL}>Category</label>
            <select style={{ ...INPUT, appearance: "none" }} value={form.category} onChange={e => setForm(p => ({ ...p, category: e.target.value }))}>
              {CATEGORIES.map(c => <option key={c}>{c}</option>)}
            </select>
          </div>
          <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 12 }}>
            <div>
              <label style={LABEL}>Starting Price ($)</label>
              <input style={INPUT} type="number" step="0.01" value={form.base_price} onChange={e => setForm(p => ({ ...p, base_price: e.target.value }))} placeholder="89.99" />
            </div>
            <div>
              <label style={LABEL}>Est. Hours</label>
              <input style={INPUT} type="number" step="0.5" value={form.estimated_hours} onChange={e => setForm(p => ({ ...p, estimated_hours: e.target.value }))} placeholder="1.0" />
            </div>
          </div>
          <div>
            <label style={LABEL}>Description</label>
            <textarea style={{ ...INPUT, minHeight: 72, resize: "vertical" }} value={form.description} onChange={e => setForm(p => ({ ...p, description: e.target.value }))} placeholder="What's included..." />
          </div>
          <div style={{ display: "flex", alignItems: "center", gap: 10 }}>
            <input type="checkbox" id="svc-active" checked={form.active} onChange={e => setForm(p => ({ ...p, active: e.target.checked }))} />
            <label htmlFor="svc-active" style={{ fontSize: 14, color: "#ccc", cursor: "pointer" }}>Active (visible to customers)</label>
          </div>
          <div style={{ display: "flex", gap: 10, justifyContent: "flex-end", marginTop: 8 }}>
            <button onClick={() => setModal(false)} style={{ padding: "10px 20px", background: "transparent", border: "1px solid #2a2a2a", borderRadius: 8, color: "#888", cursor: "pointer", fontSize: 14 }}>Cancel</button>
            <button onClick={save} disabled={saving} style={{ padding: "10px 20px", background: ACCENT, border: "none", borderRadius: 8, color: "#fff", cursor: "pointer", fontSize: 14, fontWeight: 600 }}>
              {saving ? "Saving..." : editing ? "Save Changes" : "Add Service"}
            </button>
          </div>
        </div>
      </Modal>
    </div>
  )
}
