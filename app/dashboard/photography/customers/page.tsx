"use client"

import { useState, useEffect, useCallback } from "react"
import { useRouter } from "next/navigation"
import { supabase } from "@/lib/supabase"
import { Users, Plus, X, Search, RefreshCw, Edit2, Trash2, Phone, Mail } from "lucide-react"

const ACCENT = "#6366f1"
const TYPES = ["general", "wedding", "portrait", "event", "commercial"]
const INPUT = { width: "100%", padding: "10px 12px", backgroundColor: "#1a1a1a", border: "1px solid #2a2a2a", borderRadius: 8, color: "#fff", fontSize: 14, outline: "none", boxSizing: "border-box" as const }
const BTN = { padding: "10px 20px", backgroundColor: ACCENT, color: "#fff", border: "none", borderRadius: 8, cursor: "pointer", fontSize: 14, fontWeight: 600 as const }
const BTN_GHOST = { padding: "8px 12px", backgroundColor: "transparent", color: "#666", border: "1px solid #2a2a2a", borderRadius: 8, cursor: "pointer", fontSize: 13 }

export default function PhotographyClientsPage() {
  const router = useRouter()
  const [userId, setUserId] = useState("")
  const [clients, setClients] = useState<any[]>([])
  const [loading, setLoading] = useState(true)
  const [search, setSearch] = useState("")
  const [modal, setModal] = useState(false)
  const [editing, setEditing] = useState<any>(null)
  const [saving, setSaving] = useState(false)
  const [form, setForm] = useState({ name: "", phone: "", email: "", type: "general", notes: "" })

  const load = useCallback(async (uid: string) => {
    const { data } = await supabase.from("photography_customers").select("*").eq("user_id", uid).order("name")
    setClients(data ?? [])
    setLoading(false)
  }, [])

  useEffect(() => {
    supabase.auth.getUser().then(async ({ data }) => {
      if (!data.user) { router.push("/login"); return }
      setUserId(data.user.id); load(data.user.id)
    })
  }, [router, load])

  const openAdd = () => { setEditing(null); setForm({ name: "", phone: "", email: "", type: "general", notes: "" }); setModal(true) }
  const openEdit = (c: any) => { setEditing(c); setForm({ name: c.name, phone: c.phone ?? "", email: c.email ?? "", type: c.type ?? "general", notes: c.notes ?? "" }); setModal(true) }

  const save = async () => {
    if (!form.name.trim()) return
    setSaving(true)
    const payload = { ...form, user_id: userId }
    if (editing) await supabase.from("photography_customers").update(payload).eq("id", editing.id)
    else await supabase.from("photography_customers").insert(payload)
    setSaving(false); setModal(false); load(userId)
  }

  const del = async (id: string) => { if (!confirm("Delete client?")) return; await supabase.from("photography_customers").delete().eq("id", id); load(userId) }

  const filtered = clients.filter(c => !search || c.name?.toLowerCase().includes(search.toLowerCase()) || c.email?.toLowerCase().includes(search.toLowerCase()) || c.phone?.includes(search))

  if (loading) return <div style={{ display: "flex", alignItems: "center", justifyContent: "center", minHeight: "60vh" }}><RefreshCw size={28} color={ACCENT} style={{ animation: "spin 1s linear infinite" }} /><style>{`@keyframes spin{from{transform:rotate(0deg)}to{transform:rotate(360deg)}}`}</style></div>

  return (
    <div style={{ padding: "24px 20px", maxWidth: 1000, margin: "0 auto" }}>
      <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", marginBottom: 24, flexWrap: "wrap", gap: 12 }}>
        <div>
          <h1 style={{ fontSize: 24, fontWeight: 700, color: "#fff", margin: 0 }}>Clients</h1>
          <p style={{ color: "#666", fontSize: 14, margin: "4px 0 0" }}>{clients.length} clients on file</p>
        </div>
        <button onClick={openAdd} style={BTN}><span style={{ display: "flex", alignItems: "center", gap: 8 }}><Plus size={16} />Add Client</span></button>
      </div>

      <div style={{ position: "relative", marginBottom: 20 }}>
        <Search size={16} color="#555" style={{ position: "absolute", left: 12, top: "50%", transform: "translateY(-50%)" }} />
        <input value={search} onChange={e => setSearch(e.target.value)} placeholder="Search clients..." style={{ ...INPUT, paddingLeft: 36 }} />
      </div>

      <div style={{ backgroundColor: "#0d0d0d", border: "1px solid #1a1a1a", borderRadius: 12, overflow: "hidden" }}>
        {filtered.length === 0 ? (
          <div style={{ display: "flex", flexDirection: "column", alignItems: "center", padding: 64, gap: 12 }}>
            <Users size={40} color="#333" />
            <div style={{ color: "#555", fontSize: 14 }}>{search ? "No clients match" : "No clients yet"}</div>
            {!search && <button onClick={openAdd} style={BTN}>Add First Client</button>}
          </div>
        ) : filtered.map((c, idx) => (
          <div key={c.id} style={{ display: "flex", alignItems: "center", justifyContent: "space-between", padding: "14px 20px", borderBottom: idx < filtered.length - 1 ? "1px solid #111" : "none" }}>
            <div style={{ display: "flex", alignItems: "center", gap: 12 }}>
              <div style={{ width: 40, height: 40, borderRadius: 20, backgroundColor: `${ACCENT}20`, display: "flex", alignItems: "center", justifyContent: "center", fontSize: 16, fontWeight: 700, color: ACCENT }}>{c.name?.charAt(0).toUpperCase()}</div>
              <div>
                <div style={{ fontSize: 14, fontWeight: 600, color: "#fff" }}>{c.name}</div>
                <div style={{ display: "flex", gap: 12, marginTop: 2, flexWrap: "wrap" }}>
                  {c.phone && <span style={{ fontSize: 12, color: "#666", display: "flex", alignItems: "center", gap: 4 }}><Phone size={11} />{c.phone}</span>}
                  {c.email && <span style={{ fontSize: 12, color: "#666", display: "flex", alignItems: "center", gap: 4 }}><Mail size={11} />{c.email}</span>}
                  <span style={{ fontSize: 11, color: ACCENT, backgroundColor: `${ACCENT}15`, padding: "2px 8px", borderRadius: 100, textTransform: "capitalize" }}>{c.type}</span>
                </div>
              </div>
            </div>
            <div style={{ display: "flex", gap: 8 }}>
              <button onClick={() => openEdit(c)} style={BTN_GHOST}><Edit2 size={14} /></button>
              <button onClick={() => del(c.id)} style={{ ...BTN_GHOST, color: "#ef4444" }}><Trash2 size={14} /></button>
            </div>
          </div>
        ))}
      </div>

      {modal && (
        <div style={{ position: "fixed", inset: 0, backgroundColor: "rgba(0,0,0,0.85)", zIndex: 100, display: "flex", alignItems: "center", justifyContent: "center", padding: 20 }}>
          <div style={{ backgroundColor: "#0d0d0d", border: "1px solid #1a1a1a", borderRadius: 16, padding: 28, width: "100%", maxWidth: 460 }}>
            <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", marginBottom: 24 }}>
              <h2 style={{ fontSize: 18, fontWeight: 700, color: "#fff", margin: 0 }}>{editing ? "Edit Client" : "Add Client"}</h2>
              <button onClick={() => setModal(false)} style={{ background: "none", border: "none", color: "#666", cursor: "pointer" }}><X size={20} /></button>
            </div>
            <div style={{ display: "flex", flexDirection: "column", gap: 14 }}>
              {[{ label: "Full Name *", key: "name", type: "text", placeholder: "Jane Smith" }, { label: "Phone", key: "phone", type: "tel", placeholder: "+1 (555) 000-0000" }, { label: "Email", key: "email", type: "email", placeholder: "jane@email.com" }].map(({ label, key, type, placeholder }) => (
                <div key={key}>
                  <label style={{ fontSize: 13, color: "#888", display: "block", marginBottom: 6 }}>{label}</label>
                  <input type={type} value={(form as any)[key]} onChange={e => setForm(f => ({ ...f, [key]: e.target.value }))} placeholder={placeholder} style={INPUT} />
                </div>
              ))}
              <div>
                <label style={{ fontSize: 13, color: "#888", display: "block", marginBottom: 6 }}>Client Type</label>
                <select value={form.type} onChange={e => setForm(f => ({ ...f, type: e.target.value }))} style={INPUT}>
                  {TYPES.map(t => <option key={t} value={t} style={{ textTransform: "capitalize" }}>{t.charAt(0).toUpperCase() + t.slice(1)}</option>)}
                </select>
              </div>
              <div>
                <label style={{ fontSize: 13, color: "#888", display: "block", marginBottom: 6 }}>Notes</label>
                <textarea value={form.notes} onChange={e => setForm(f => ({ ...f, notes: e.target.value }))} rows={2} style={{ ...INPUT, resize: "vertical" }} />
              </div>
              <div style={{ display: "flex", gap: 10, justifyContent: "flex-end" }}>
                <button onClick={() => setModal(false)} style={BTN_GHOST}>Cancel</button>
                <button onClick={save} disabled={saving || !form.name.trim()} style={{ ...BTN, opacity: saving || !form.name.trim() ? 0.6 : 1 }}>{saving ? "Saving..." : editing ? "Save Changes" : "Add Client"}</button>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  )
}
