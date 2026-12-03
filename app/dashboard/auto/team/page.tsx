"use client"

import { useState, useEffect, useCallback } from "react"
import { supabase } from "@/lib/supabase"
import { Users, Plus, X, Edit2, Trash2, Phone, Mail, Briefcase } from "lucide-react"

const ACCENT = "#E74C3C"
const ROLES = ["Technician", "Service Advisor", "Manager", "Parts Specialist", "Detailer", "Apprentice"]

const INPUT: React.CSSProperties = { width: "100%", padding: "10px 12px", background: "#1a1a1a", border: "1px solid #2a2a2a", borderRadius: 8, color: "#fff", fontSize: 14, outline: "none", boxSizing: "border-box" }
const LABEL: React.CSSProperties = { display: "block", fontSize: 12, color: "#888", marginBottom: 6, fontWeight: 500 }

function Modal({ open, onClose, title, children }: any) {
  if (!open) return null
  return (
    <div style={{ position: "fixed", inset: 0, background: "rgba(0,0,0,0.85)", zIndex: 100, display: "flex", alignItems: "center", justifyContent: "center", padding: 20 }}>
      <div style={{ background: "#0d0d0d", border: "1px solid #1a1a1a", borderRadius: 16, padding: 28, width: "100%", maxWidth: 520, maxHeight: "90vh", overflowY: "auto" }}>
        <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", marginBottom: 24 }}>
          <h2 style={{ fontSize: 18, fontWeight: 700, color: "#fff", margin: 0 }}>{title}</h2>
          <button onClick={onClose} style={{ background: "none", border: "none", color: "#666", cursor: "pointer" }}><X size={20} /></button>
        </div>
        {children}
      </div>
    </div>
  )
}

const blank = { name: "", role: "Technician", phone: "", email: "", hourly_rate: "", certifications: "", notes: "", active: true }

export default function TeamPage() {
  const [userId, setUserId] = useState("")
  const [tenantId, setTenantId] = useState("")
  const [team, setTeam] = useState<any[]>([])
  const [loading, setLoading] = useState(true)
  const [modal, setModal] = useState(false)
  const [editing, setEditing] = useState<any>(null)
  const [form, setForm] = useState({ ...blank })
  const [saving, setSaving] = useState(false)

  const load = useCallback(async (uid: string, tid: string) => {
    const { data } = await supabase.from("auto_team").select("*").eq("user_id", uid).order("name")
    setTeam(data ?? [])
    setLoading(false)
  }, [])

  useEffect(() => {
    supabase.auth.getUser().then(async ({ data }) => {
      if (!data.user) return
      const uid = data.user.id
      setUserId(uid)
      const { data: profile } = await supabase.from("profiles").select("tenant_id").eq("id", uid).single()
      const tid = profile?.tenant_id ?? ""
      setTenantId(tid)
      load(uid, tid)
    })
  }, [load])

  function openNew() { setEditing(null); setForm({ ...blank }); setModal(true) }
  function openEdit(m: any) { setEditing(m); setForm({ name: m.name, role: m.role, phone: m.phone ?? "", email: m.email ?? "", hourly_rate: m.hourly_rate ?? "", certifications: m.certifications ?? "", notes: m.notes ?? "", active: m.active ?? true }); setModal(true) }

  async function save() {
    if (!form.name.trim()) return
    setSaving(true)
    const payload = { ...form, user_id: userId, tenant_id: tenantId, hourly_rate: form.hourly_rate ? parseFloat(form.hourly_rate) : null }
    if (editing) {
      const { data } = await supabase.from("auto_team").update(payload).eq("id", editing.id).select().single()
      if (data) setTeam(prev => prev.map(m => m.id === editing.id ? data : m))
    } else {
      const { data } = await supabase.from("auto_team").insert([payload]).select().single()
      if (data) setTeam(prev => [...prev, data])
    }
    setSaving(false)
    setModal(false)
  }

  async function remove(id: string) {
    if (!confirm("Remove this team member?")) return
    await supabase.from("auto_team").delete().eq("id", id)
    setTeam(prev => prev.filter(m => m.id !== id))
  }

  const active = team.filter(m => m.active !== false)
  const inactive = team.filter(m => m.active === false)

  return (
    <div>
      <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", marginBottom: 28, flexWrap: "wrap", gap: 12 }}>
        <div>
          <h1 style={{ fontSize: 24, fontWeight: 700, margin: 0 }}>Team</h1>
          <p style={{ color: "#666", fontSize: 14, margin: "4px 0 0" }}>{active.length} active staff members</p>
        </div>
        <button onClick={openNew} style={{ display: "flex", alignItems: "center", gap: 8, padding: "10px 18px", background: ACCENT, border: "none", borderRadius: 8, color: "#fff", cursor: "pointer", fontSize: 14, fontWeight: 600 }}>
          <Plus size={16} /> Add Member
        </button>
      </div>

      {loading ? (
        <div style={{ textAlign: "center", padding: 60, color: "#555" }}>Loading...</div>
      ) : team.length === 0 ? (
        <div style={{ background: "#0d0d0d", border: "1px solid #1a1a1a", borderRadius: 12, padding: 48, textAlign: "center" }}>
          <Users size={40} color="#333" style={{ marginBottom: 12 }} />
          <p style={{ color: "#666", margin: "0 0 16px", fontSize: 14 }}>No team members yet. Add your first technician or staff member.</p>
          <button onClick={openNew} style={{ padding: "10px 20px", background: ACCENT, border: "none", borderRadius: 8, color: "#fff", cursor: "pointer", fontSize: 14, fontWeight: 600 }}>Add First Member</button>
        </div>
      ) : (
        <div style={{ display: "flex", flexDirection: "column", gap: 12 }}>
          {active.map(m => (
            <div key={m.id} style={{ background: "#0d0d0d", border: "1px solid #1a1a1a", borderRadius: 12, padding: 20, display: "flex", alignItems: "center", gap: 16, flexWrap: "wrap" }}>
              <div style={{ width: 44, height: 44, borderRadius: 12, background: ACCENT + "22", display: "flex", alignItems: "center", justifyContent: "center", flexShrink: 0 }}>
                <span style={{ fontSize: 18, fontWeight: 700, color: ACCENT }}>{m.name.charAt(0).toUpperCase()}</span>
              </div>
              <div style={{ flex: 1, minWidth: 200 }}>
                <div style={{ fontWeight: 700, fontSize: 15, color: "#fff" }}>{m.name}</div>
                <div style={{ display: "flex", alignItems: "center", gap: 6, marginTop: 3 }}>
                  <Briefcase size={12} color="#555" />
                  <span style={{ fontSize: 13, color: "#888" }}>{m.role}</span>
                  {m.hourly_rate && <span style={{ fontSize: 12, color: "#555", marginLeft: 6 }}>${m.hourly_rate}/hr</span>}
                </div>
                {m.certifications && <div style={{ fontSize: 12, color: "#555", marginTop: 2 }}>{m.certifications}</div>}
              </div>
              <div style={{ display: "flex", flexDirection: "column", gap: 4, minWidth: 160 }}>
                {m.phone && <div style={{ display: "flex", alignItems: "center", gap: 6, fontSize: 13, color: "#888" }}><Phone size={12} color="#555" />{m.phone}</div>}
                {m.email && <div style={{ display: "flex", alignItems: "center", gap: 6, fontSize: 13, color: "#888" }}><Mail size={12} color="#555" />{m.email}</div>}
              </div>
              <div style={{ display: "flex", gap: 8, marginLeft: "auto" }}>
                <button onClick={() => openEdit(m)} style={{ padding: "7px 14px", background: "#1a1a1a", border: "1px solid #2a2a2a", borderRadius: 8, color: "#ccc", cursor: "pointer", fontSize: 13 }}>
                  <Edit2 size={14} />
                </button>
                <button onClick={() => remove(m.id)} style={{ padding: "7px 14px", background: "#1a1a1a", border: "1px solid #2a2a2a", borderRadius: 8, color: "#e05555", cursor: "pointer", fontSize: 13 }}>
                  <Trash2 size={14} />
                </button>
              </div>
            </div>
          ))}
          {inactive.length > 0 && (
            <div style={{ marginTop: 16 }}>
              <div style={{ fontSize: 12, color: "#555", fontWeight: 600, textTransform: "uppercase", letterSpacing: 0.8, marginBottom: 8 }}>Inactive ({inactive.length})</div>
              {inactive.map(m => (
                <div key={m.id} style={{ background: "#0a0a0a", border: "1px solid #111", borderRadius: 12, padding: 16, display: "flex", alignItems: "center", gap: 16, opacity: 0.6, marginBottom: 8, flexWrap: "wrap" }}>
                  <div style={{ width: 36, height: 36, borderRadius: 10, background: "#1a1a1a", display: "flex", alignItems: "center", justifyContent: "center", flexShrink: 0 }}>
                    <span style={{ fontSize: 15, fontWeight: 700, color: "#555" }}>{m.name.charAt(0).toUpperCase()}</span>
                  </div>
                  <div style={{ flex: 1 }}>
                    <div style={{ fontWeight: 600, fontSize: 14, color: "#666" }}>{m.name}</div>
                    <div style={{ fontSize: 12, color: "#444" }}>{m.role}</div>
                  </div>
                  <button onClick={() => openEdit(m)} style={{ padding: "6px 12px", background: "transparent", border: "1px solid #222", borderRadius: 8, color: "#555", cursor: "pointer", fontSize: 12 }}>Edit</button>
                </div>
              ))}
            </div>
          )}
        </div>
      )}

      <Modal open={modal} onClose={() => setModal(false)} title={editing ? "Edit Team Member" : "Add Team Member"}>
        <div style={{ display: "flex", flexDirection: "column", gap: 16 }}>
          <div>
            <label style={LABEL}>Full Name *</label>
            <input style={INPUT} value={form.name} onChange={e => setForm(p => ({ ...p, name: e.target.value }))} placeholder="John Smith" />
          </div>
          <div>
            <label style={LABEL}>Role</label>
            <select style={{ ...INPUT, appearance: "none" }} value={form.role} onChange={e => setForm(p => ({ ...p, role: e.target.value }))}>
              {ROLES.map(r => <option key={r} value={r}>{r}</option>)}
            </select>
          </div>
          <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 12 }}>
            <div>
              <label style={LABEL}>Phone</label>
              <input style={INPUT} value={form.phone} onChange={e => setForm(p => ({ ...p, phone: e.target.value }))} placeholder="(555) 000-0000" />
            </div>
            <div>
              <label style={LABEL}>Hourly Rate ($)</label>
              <input style={INPUT} type="number" value={form.hourly_rate} onChange={e => setForm(p => ({ ...p, hourly_rate: e.target.value }))} placeholder="85" />
            </div>
          </div>
          <div>
            <label style={LABEL}>Email</label>
            <input style={INPUT} value={form.email} onChange={e => setForm(p => ({ ...p, email: e.target.value }))} placeholder="john@shop.com" />
          </div>
          <div>
            <label style={LABEL}>Certifications (ASE, etc.)</label>
            <input style={INPUT} value={form.certifications} onChange={e => setForm(p => ({ ...p, certifications: e.target.value }))} placeholder="ASE A1, A4, Master Tech" />
          </div>
          <div>
            <label style={LABEL}>Notes</label>
            <textarea style={{ ...INPUT, minHeight: 72, resize: "vertical" }} value={form.notes} onChange={e => setForm(p => ({ ...p, notes: e.target.value }))} placeholder="Specialties, availability, etc." />
          </div>
          <div style={{ display: "flex", alignItems: "center", gap: 10 }}>
            <input type="checkbox" id="active" checked={form.active} onChange={e => setForm(p => ({ ...p, active: e.target.checked }))} />
            <label htmlFor="active" style={{ fontSize: 14, color: "#ccc", cursor: "pointer" }}>Currently active</label>
          </div>
          <div style={{ display: "flex", gap: 10, justifyContent: "flex-end", marginTop: 8 }}>
            <button onClick={() => setModal(false)} style={{ padding: "10px 20px", background: "transparent", border: "1px solid #2a2a2a", borderRadius: 8, color: "#888", cursor: "pointer", fontSize: 14 }}>Cancel</button>
            <button onClick={save} disabled={saving} style={{ padding: "10px 20px", background: ACCENT, border: "none", borderRadius: 8, color: "#fff", cursor: "pointer", fontSize: 14, fontWeight: 600 }}>
              {saving ? "Saving..." : editing ? "Save Changes" : "Add Member"}
            </button>
          </div>
        </div>
      </Modal>
    </div>
  )
}
