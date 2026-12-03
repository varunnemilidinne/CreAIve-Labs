"use client"

import { useState, useEffect, useCallback } from "react"
import { useRouter } from "next/navigation"
import { supabase } from "@/lib/supabase"
import { CalendarDays, Plus, X, RefreshCw, Edit2, Trash2, Clock, Users } from "lucide-react"

const ACCENT = "#16a34a"
const DAYS = ["Sunday", "Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday"]
const INPUT = { width: "100%", padding: "10px 12px", backgroundColor: "#1a1a1a", border: "1px solid #2a2a2a", borderRadius: 8, color: "#fff", fontSize: 14, outline: "none", boxSizing: "border-box" as const }
const BTN_PRIMARY = { padding: "10px 20px", backgroundColor: ACCENT, color: "#fff", border: "none", borderRadius: 8, cursor: "pointer", fontSize: 14, fontWeight: 600 as const }
const BTN_GHOST = { padding: "10px 12px", backgroundColor: "transparent", color: "#666", border: "1px solid #2a2a2a", borderRadius: 8, cursor: "pointer", fontSize: 14 }

function Modal({ open, onClose, title, children }: { open: boolean; onClose: () => void; title: string; children: React.ReactNode }) {
  if (!open) return null
  return (
    <div style={{ position: "fixed", inset: 0, backgroundColor: "rgba(0,0,0,0.8)", zIndex: 100, display: "flex", alignItems: "center", justifyContent: "center", padding: 20 }}>
      <div style={{ backgroundColor: "#0d0d0d", border: "1px solid #1a1a1a", borderRadius: 16, padding: 28, width: "100%", maxWidth: 480 }}>
        <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", marginBottom: 24 }}>
          <h2 style={{ fontSize: 18, fontWeight: 700, color: "#fff", margin: 0 }}>{title}</h2>
          <button onClick={onClose} style={{ background: "none", border: "none", color: "#666", cursor: "pointer", padding: 4 }}><X size={20} /></button>
        </div>
        {children}
      </div>
    </div>
  )
}

function fmt12(t: string) {
  const [h, m] = t.split(":").map(Number)
  const ampm = h >= 12 ? "PM" : "AM"
  return `${h === 0 ? 12 : h > 12 ? h - 12 : h}:${String(m).padStart(2, "0")} ${ampm}`
}

export default function ClassesPage() {
  const router = useRouter()
  const [userId, setUserId] = useState("")
  const [tenantId, setTenantId] = useState("")
  const [classes, setClasses] = useState<any[]>([])
  const [loading, setLoading] = useState(true)
  const [modal, setModal] = useState(false)
  const [editing, setEditing] = useState<any>(null)
  const [saving, setSaving] = useState(false)
  const [activeDow, setActiveDow] = useState<number>(new Date().getDay())
  const [form, setForm] = useState({ name: "", instructor: "", day_of_week: 1, start_time: "09:00", duration_min: 60, max_capacity: 20, active: true })

  const load = useCallback(async (uid: string) => {
    const data = await fetch(`/api/gym/classes?user_id=${uid}`).then(r => r.json())
    setClasses(Array.isArray(data) ? data : [])
    setLoading(false)
  }, [])

  useEffect(() => {
    supabase.auth.getUser().then(async ({ data }) => {
      if (!data.user) { router.push("/login"); return }
      const uid = data.user.id
      setUserId(uid)
      const { data: profile } = await supabase.from("profiles").select("tenant_id").eq("id", uid).single()
      setTenantId(profile?.tenant_id ?? uid)
      load(uid)
    })
  }, [router, load])

  const openAdd = (dow?: number) => {
    setEditing(null)
    setForm({ name: "", instructor: "", day_of_week: dow ?? activeDow, start_time: "09:00", duration_min: 60, max_capacity: 20, active: true })
    setModal(true)
  }

  const openEdit = (c: any) => {
    setEditing(c)
    setForm({ name: c.name, instructor: c.instructor ?? "", day_of_week: c.day_of_week, start_time: c.start_time, duration_min: c.duration_min, max_capacity: c.max_capacity, active: c.active })
    setModal(true)
  }

  const save = async () => {
    if (!form.name.trim()) return
    setSaving(true)
    const payload = { ...form, user_id: userId, tenant_id: tenantId }
    if (editing) {
      await fetch("/api/gym/classes", { method: "PATCH", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ ...payload, id: editing.id }) })
    } else {
      await fetch("/api/gym/classes", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(payload) })
    }
    setSaving(false)
    setModal(false)
    load(userId)
  }

  const deleteClass = async (id: string) => {
    if (!confirm("Delete this class?")) return
    await fetch(`/api/gym/classes?id=${id}&user_id=${userId}`, { method: "DELETE" })
    load(userId)
  }

  const todayClasses = classes.filter(c => c.day_of_week === activeDow && c.active)
    .sort((a, b) => a.start_time.localeCompare(b.start_time))

  if (loading) return (
    <div style={{ display: "flex", alignItems: "center", justifyContent: "center", minHeight: "60vh" }}>
      <RefreshCw size={28} color={ACCENT} style={{ animation: "spin 1s linear infinite" }} />
      <style>{`@keyframes spin { from { transform: rotate(0deg); } to { transform: rotate(360deg); } }`}</style>
    </div>
  )

  return (
    <div style={{ padding: "24px 20px", maxWidth: 1000, margin: "0 auto" }}>
      <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", marginBottom: 24, flexWrap: "wrap", gap: 12 }}>
        <div>
          <h1 style={{ fontSize: 24, fontWeight: 700, color: "#fff", margin: 0 }}>Class Schedule</h1>
          <p style={{ color: "#666", fontSize: 14, margin: "4px 0 0" }}>{classes.filter(c => c.active).length} active classes across the week</p>
        </div>
        <button onClick={() => openAdd()} style={BTN_PRIMARY}><span style={{ display: "flex", alignItems: "center", gap: 8 }}><Plus size={16} />Add Class</span></button>
      </div>

      {/* Day selector */}
      <div style={{ display: "flex", gap: 6, marginBottom: 24, overflowX: "auto", paddingBottom: 4 }}>
        {DAYS.map((day, i) => {
          const count = classes.filter(c => c.day_of_week === i && c.active).length
          const isToday = i === new Date().getDay()
          return (
            <button key={i} onClick={() => setActiveDow(i)} style={{ padding: "10px 16px", borderRadius: 10, border: `1px solid ${activeDow === i ? ACCENT : "#2a2a2a"}`, backgroundColor: activeDow === i ? `${ACCENT}20` : "transparent", color: activeDow === i ? ACCENT : "#666", cursor: "pointer", fontSize: 13, fontWeight: activeDow === i ? 700 : 400, whiteSpace: "nowrap", position: "relative" }}>
              {isToday ? `${day.slice(0, 3)} ·` : day.slice(0, 3)}
              {count > 0 && <span style={{ marginLeft: 6, backgroundColor: activeDow === i ? ACCENT : "#333", color: activeDow === i ? "#fff" : "#888", borderRadius: 100, padding: "1px 6px", fontSize: 11 }}>{count}</span>}
            </button>
          )
        })}
      </div>

      {/* Classes for selected day */}
      {todayClasses.length === 0 ? (
        <div style={{ display: "flex", flexDirection: "column", alignItems: "center", justifyContent: "center", padding: 64, gap: 12, backgroundColor: "#0d0d0d", border: "1px solid #1a1a1a", borderRadius: 12 }}>
          <CalendarDays size={40} color="#333" />
          <div style={{ color: "#555", fontSize: 14 }}>No classes on {DAYS[activeDow]}</div>
          <button onClick={() => openAdd(activeDow)} style={BTN_PRIMARY}>Add {DAYS[activeDow]} Class</button>
        </div>
      ) : (
        <div style={{ display: "flex", flexDirection: "column", gap: 12 }}>
          {todayClasses.map(c => (
            <div key={c.id} style={{ display: "flex", alignItems: "center", justifyContent: "space-between", backgroundColor: "#0d0d0d", border: "1px solid #1a1a1a", borderRadius: 12, padding: "18px 20px", flexWrap: "wrap", gap: 12 }}>
              <div style={{ display: "flex", alignItems: "center", gap: 16 }}>
                <div style={{ width: 56, height: 56, borderRadius: 10, backgroundColor: `${ACCENT}15`, display: "flex", flexDirection: "column", alignItems: "center", justifyContent: "center" }}>
                  <div style={{ fontSize: 15, fontWeight: 800, color: ACCENT }}>{fmt12(c.start_time).split(" ")[0]}</div>
                  <div style={{ fontSize: 10, color: ACCENT, fontWeight: 600 }}>{fmt12(c.start_time).split(" ")[1]}</div>
                </div>
                <div>
                  <div style={{ fontSize: 16, fontWeight: 600, color: "#fff" }}>{c.name}</div>
                  <div style={{ display: "flex", alignItems: "center", gap: 12, marginTop: 4 }}>
                    {c.instructor && <span style={{ fontSize: 13, color: "#888" }}>with {c.instructor}</span>}
                    <span style={{ display: "flex", alignItems: "center", gap: 4, fontSize: 13, color: "#666" }}><Clock size={13} />{c.duration_min} min</span>
                    <span style={{ display: "flex", alignItems: "center", gap: 4, fontSize: 13, color: "#666" }}><Users size={13} />Max {c.max_capacity}</span>
                  </div>
                </div>
              </div>
              <div style={{ display: "flex", gap: 8 }}>
                <button onClick={() => openEdit(c)} style={BTN_GHOST}><span style={{ display: "flex", alignItems: "center", gap: 6 }}><Edit2 size={14} />Edit</span></button>
                <button onClick={() => deleteClass(c.id)} style={{ ...BTN_GHOST, color: "#ef4444", padding: "10px 12px" }}><Trash2 size={14} /></button>
              </div>
            </div>
          ))}
        </div>
      )}

      <Modal open={modal} onClose={() => setModal(false)} title={editing ? "Edit Class" : "Add Class"}>
        <div style={{ display: "flex", flexDirection: "column", gap: 16 }}>
          <div>
            <label style={{ fontSize: 13, color: "#888", display: "block", marginBottom: 6 }}>Class Name *</label>
            <input value={form.name} onChange={e => setForm(f => ({ ...f, name: e.target.value }))} placeholder="Yoga, Zumba, CrossFit..." style={INPUT} />
          </div>
          <div>
            <label style={{ fontSize: 13, color: "#888", display: "block", marginBottom: 6 }}>Instructor</label>
            <input value={form.instructor} onChange={e => setForm(f => ({ ...f, instructor: e.target.value }))} placeholder="Instructor name" style={INPUT} />
          </div>
          <div>
            <label style={{ fontSize: 13, color: "#888", display: "block", marginBottom: 6 }}>Day of Week</label>
            <select value={form.day_of_week} onChange={e => setForm(f => ({ ...f, day_of_week: parseInt(e.target.value) }))} style={INPUT}>
              {DAYS.map((d, i) => <option key={i} value={i}>{d}</option>)}
            </select>
          </div>
          <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr 1fr", gap: 12 }}>
            <div>
              <label style={{ fontSize: 13, color: "#888", display: "block", marginBottom: 6 }}>Start Time</label>
              <input type="time" value={form.start_time} onChange={e => setForm(f => ({ ...f, start_time: e.target.value }))} style={INPUT} />
            </div>
            <div>
              <label style={{ fontSize: 13, color: "#888", display: "block", marginBottom: 6 }}>Duration (min)</label>
              <input type="number" value={form.duration_min} onChange={e => setForm(f => ({ ...f, duration_min: parseInt(e.target.value) || 60 }))} style={INPUT} />
            </div>
            <div>
              <label style={{ fontSize: 13, color: "#888", display: "block", marginBottom: 6 }}>Max Capacity</label>
              <input type="number" value={form.max_capacity} onChange={e => setForm(f => ({ ...f, max_capacity: parseInt(e.target.value) || 20 }))} style={INPUT} />
            </div>
          </div>
          <div style={{ display: "flex", gap: 10, justifyContent: "flex-end", marginTop: 8 }}>
            <button onClick={() => setModal(false)} style={BTN_GHOST}>Cancel</button>
            <button onClick={save} disabled={saving || !form.name.trim()} style={{ ...BTN_PRIMARY, opacity: saving || !form.name.trim() ? 0.6 : 1 }}>
              {saving ? "Saving..." : editing ? "Save Changes" : "Add Class"}
            </button>
          </div>
        </div>
      </Modal>
    </div>
  )
}
