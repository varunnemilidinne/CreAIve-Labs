"use client"

import { useState, useEffect, useCallback } from "react"
import { supabase } from "@/lib/supabase"
import { Calendar, Plus, X, ChevronLeft, ChevronRight, Clock, Car, Users } from "lucide-react"

const ACCENT = "#E74C3C"
const INPUT: React.CSSProperties = { width: "100%", padding: "10px 12px", background: "#1a1a1a", border: "1px solid #2a2a2a", borderRadius: 8, color: "#fff", fontSize: 14, outline: "none", boxSizing: "border-box" }
const LABEL: React.CSSProperties = { display: "block", fontSize: 12, color: "#888", marginBottom: 6, fontWeight: 500 }
const STATUS_COLOR: Record<string, string> = { scheduled: "#3498db", confirmed: "#27ae60", "in-progress": "#f39c12", completed: "#27ae60", cancelled: "#E74C3C", "no-show": "#888" }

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

function fmt(d: Date) { return d.toISOString().split("T")[0] }
function addDays(d: Date, n: number) { const r = new Date(d); r.setDate(r.getDate() + n); return r }

const blank = { customer_name: "", phone: "", vehicle_desc: "", vehicle_id: "", service_type: "", scheduled_date: fmt(new Date()), scheduled_time: "09:00", estimated_duration: "60", technician: "", notes: "", status: "scheduled" }

export default function SchedulePage() {
  const [userId, setUserId] = useState("")
  const [tenantId, setTenantId] = useState("")
  const [appts, setAppts] = useState<any[]>([])
  const [vehicles, setVehicles] = useState<any[]>([])
  const [loading, setLoading] = useState(true)
  const [weekStart, setWeekStart] = useState(() => { const d = new Date(); d.setDate(d.getDate() - d.getDay()); return fmt(d) })
  const [modal, setModal] = useState(false)
  const [editing, setEditing] = useState<any>(null)
  const [form, setForm] = useState({ ...blank })
  const [saving, setSaving] = useState(false)

  const load = useCallback(async (uid: string) => {
    const [a, v] = await Promise.all([
      supabase.from("auto_appointments").select("*").eq("user_id", uid).order("scheduled_date").order("scheduled_time"),
      supabase.from("auto_vehicles").select("id, year, make, model, license_plate").eq("user_id", uid),
    ])
    setAppts(a.data ?? [])
    setVehicles(v.data ?? [])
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

  const weekDays = Array.from({ length: 7 }, (_, i) => addDays(new Date(weekStart + "T12:00:00"), i))

  async function save() {
    if (!form.customer_name.trim() && !form.vehicle_id) return
    setSaving(true)
    const payload = { ...form, user_id: userId, tenant_id: tenantId, estimated_duration: parseInt(form.estimated_duration) || 60, vehicle_id: form.vehicle_id || null }
    if (editing) {
      const { data } = await supabase.from("auto_appointments").update(payload).eq("id", editing.id).select().single()
      if (data) setAppts(prev => prev.map(a => a.id === editing.id ? data : a))
    } else {
      const { data } = await supabase.from("auto_appointments").insert([payload]).select().single()
      if (data) setAppts(prev => [...prev, data].sort((a, b) => a.scheduled_date.localeCompare(b.scheduled_date) || a.scheduled_time.localeCompare(b.scheduled_time)))
    }
    setSaving(false); setModal(false)
  }

  async function updateStatus(id: string, status: string) {
    await supabase.from("auto_appointments").update({ status }).eq("id", id)
    setAppts(prev => prev.map(a => a.id === id ? { ...a, status } : a))
  }

  async function remove(id: string) {
    if (!confirm("Cancel this appointment?")) return
    await supabase.from("auto_appointments").delete().eq("id", id)
    setAppts(prev => prev.filter(a => a.id !== id))
  }

  const todayAppts = appts.filter(a => a.scheduled_date === fmt(new Date()))
  const upcomingAppts = appts.filter(a => a.scheduled_date > fmt(new Date())).slice(0, 15)

  return (
    <div>
      <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", marginBottom: 28, flexWrap: "wrap", gap: 12 }}>
        <div>
          <h1 style={{ fontSize: 24, fontWeight: 700, margin: 0 }}>Schedule</h1>
          <p style={{ color: "#666", fontSize: 14, margin: "4px 0 0" }}>{todayAppts.length} appointments today</p>
        </div>
        <button onClick={() => { setEditing(null); setForm({ ...blank }); setModal(true) }} style={{ display: "flex", alignItems: "center", gap: 8, padding: "10px 18px", background: ACCENT, border: "none", borderRadius: 8, color: "#fff", cursor: "pointer", fontSize: 14, fontWeight: 600 }}>
          <Plus size={16} /> New Appointment
        </button>
      </div>

      {/* Week navigator */}
      <div style={{ background: "#0d0d0d", border: "1px solid #1a1a1a", borderRadius: 12, padding: 16, marginBottom: 24 }}>
        <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", marginBottom: 14 }}>
          <button onClick={() => setWeekStart(fmt(addDays(new Date(weekStart + "T12:00:00"), -7)))} style={{ background: "#1a1a1a", border: "1px solid #2a2a2a", borderRadius: 8, color: "#ccc", cursor: "pointer", padding: "6px 10px" }}><ChevronLeft size={16} /></button>
          <span style={{ fontSize: 14, fontWeight: 600, color: "#ccc" }}>
            {new Date(weekStart + "T12:00:00").toLocaleDateString("en-US", { month: "long", day: "numeric" })} – {addDays(new Date(weekStart + "T12:00:00"), 6).toLocaleDateString("en-US", { month: "long", day: "numeric", year: "numeric" })}
          </span>
          <button onClick={() => setWeekStart(fmt(addDays(new Date(weekStart + "T12:00:00"), 7)))} style={{ background: "#1a1a1a", border: "1px solid #2a2a2a", borderRadius: 8, color: "#ccc", cursor: "pointer", padding: "6px 10px" }}><ChevronRight size={16} /></button>
        </div>
        <div style={{ display: "grid", gridTemplateColumns: "repeat(7, 1fr)", gap: 8 }}>
          {weekDays.map(d => {
            const ds = fmt(d)
            const isToday = ds === fmt(new Date())
            const dayAppts = appts.filter(a => a.scheduled_date === ds)
            return (
              <div key={ds} style={{ background: isToday ? ACCENT + "18" : "#111", border: `1px solid ${isToday ? ACCENT + "44" : "#1a1a1a"}`, borderRadius: 10, padding: "10px 8px", minHeight: 80 }}>
                <div style={{ fontSize: 11, fontWeight: 700, color: isToday ? ACCENT : "#666", textTransform: "uppercase", marginBottom: 4 }}>
                  {d.toLocaleDateString("en-US", { weekday: "short" })}
                </div>
                <div style={{ fontSize: 16, fontWeight: 800, color: isToday ? "#fff" : "#aaa", marginBottom: 6 }}>{d.getDate()}</div>
                {dayAppts.length > 0 ? (
                  <div style={{ fontSize: 11, color: ACCENT, fontWeight: 600 }}>{dayAppts.length} appt{dayAppts.length > 1 ? "s" : ""}</div>
                ) : (
                  <div style={{ fontSize: 11, color: "#333" }}>—</div>
                )}
              </div>
            )
          })}
        </div>
      </div>

      {/* Today */}
      <div style={{ marginBottom: 28 }}>
        <h2 style={{ fontSize: 16, fontWeight: 700, marginBottom: 14, color: "#ddd" }}>Today</h2>
        {loading ? <div style={{ color: "#555", fontSize: 14 }}>Loading...</div> :
          todayAppts.length === 0 ? (
            <div style={{ background: "#0a0a0a", border: "1px solid #111", borderRadius: 10, padding: "24px", textAlign: "center", color: "#444", fontSize: 14 }}>No appointments today</div>
          ) : (
            <div style={{ display: "flex", flexDirection: "column", gap: 8 }}>
              {todayAppts.map(a => <ApptCard key={a.id} appt={a} onStatusChange={updateStatus} onDelete={remove} onEdit={() => { setEditing(a); setForm({ customer_name: a.customer_name ?? "", phone: a.phone ?? "", vehicle_desc: a.vehicle_desc ?? "", vehicle_id: a.vehicle_id ?? "", service_type: a.service_type ?? "", scheduled_date: a.scheduled_date, scheduled_time: a.scheduled_time ?? "09:00", estimated_duration: String(a.estimated_duration ?? 60), technician: a.technician ?? "", notes: a.notes ?? "", status: a.status ?? "scheduled" }); setModal(true) }} />)}
            </div>
          )}
      </div>

      {/* Upcoming */}
      {upcomingAppts.length > 0 && (
        <div>
          <h2 style={{ fontSize: 16, fontWeight: 700, marginBottom: 14, color: "#ddd" }}>Upcoming</h2>
          <div style={{ display: "flex", flexDirection: "column", gap: 8 }}>
            {upcomingAppts.map(a => <ApptCard key={a.id} appt={a} onStatusChange={updateStatus} onDelete={remove} onEdit={() => { setEditing(a); setForm({ customer_name: a.customer_name ?? "", phone: a.phone ?? "", vehicle_desc: a.vehicle_desc ?? "", vehicle_id: a.vehicle_id ?? "", service_type: a.service_type ?? "", scheduled_date: a.scheduled_date, scheduled_time: a.scheduled_time ?? "09:00", estimated_duration: String(a.estimated_duration ?? 60), technician: a.technician ?? "", notes: a.notes ?? "", status: a.status ?? "scheduled" }); setModal(true) }} />)}
          </div>
        </div>
      )}

      <Modal open={modal} onClose={() => setModal(false)} title={editing ? "Edit Appointment" : "New Appointment"}>
        <div style={{ display: "flex", flexDirection: "column", gap: 16 }}>
          <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 12 }}>
            <div>
              <label style={LABEL}>Customer Name</label>
              <input style={INPUT} value={form.customer_name} onChange={e => setForm(p => ({ ...p, customer_name: e.target.value }))} placeholder="Customer name" />
            </div>
            <div>
              <label style={LABEL}>Phone</label>
              <input style={INPUT} value={form.phone} onChange={e => setForm(p => ({ ...p, phone: e.target.value }))} placeholder="(555) 000-0000" />
            </div>
          </div>
          <div>
            <label style={LABEL}>Vehicle</label>
            <select style={{ ...INPUT, appearance: "none" }} value={form.vehicle_id} onChange={e => setForm(p => ({ ...p, vehicle_id: e.target.value }))}>
              <option value="">-- Select from vehicles or type below --</option>
              {vehicles.map(v => <option key={v.id} value={v.id}>{v.year} {v.make} {v.model}{v.license_plate ? ` (${v.license_plate})` : ""}</option>)}
            </select>
            <input style={{ ...INPUT, marginTop: 8 }} value={form.vehicle_desc} onChange={e => setForm(p => ({ ...p, vehicle_desc: e.target.value }))} placeholder="Or describe vehicle: 2018 Honda Civic, plate ABC123" />
          </div>
          <div>
            <label style={LABEL}>Service Type</label>
            <input style={INPUT} value={form.service_type} onChange={e => setForm(p => ({ ...p, service_type: e.target.value }))} placeholder="Oil change, brake inspection, tire rotation..." />
          </div>
          <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr 1fr", gap: 12 }}>
            <div>
              <label style={LABEL}>Date</label>
              <input style={INPUT} type="date" value={form.scheduled_date} onChange={e => setForm(p => ({ ...p, scheduled_date: e.target.value }))} />
            </div>
            <div>
              <label style={LABEL}>Time</label>
              <input style={INPUT} type="time" value={form.scheduled_time} onChange={e => setForm(p => ({ ...p, scheduled_time: e.target.value }))} />
            </div>
            <div>
              <label style={LABEL}>Duration (min)</label>
              <input style={INPUT} type="number" value={form.estimated_duration} onChange={e => setForm(p => ({ ...p, estimated_duration: e.target.value }))} placeholder="60" />
            </div>
          </div>
          <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 12 }}>
            <div>
              <label style={LABEL}>Technician</label>
              <input style={INPUT} value={form.technician} onChange={e => setForm(p => ({ ...p, technician: e.target.value }))} placeholder="Assigned tech" />
            </div>
            <div>
              <label style={LABEL}>Status</label>
              <select style={{ ...INPUT, appearance: "none" }} value={form.status} onChange={e => setForm(p => ({ ...p, status: e.target.value }))}>
                {["scheduled", "confirmed", "in-progress", "completed", "cancelled", "no-show"].map(s => <option key={s}>{s}</option>)}
              </select>
            </div>
          </div>
          <div>
            <label style={LABEL}>Notes</label>
            <textarea style={{ ...INPUT, minHeight: 72, resize: "vertical" }} value={form.notes} onChange={e => setForm(p => ({ ...p, notes: e.target.value }))} />
          </div>
          <div style={{ display: "flex", gap: 10, justifyContent: "flex-end", marginTop: 8 }}>
            <button onClick={() => setModal(false)} style={{ padding: "10px 20px", background: "transparent", border: "1px solid #2a2a2a", borderRadius: 8, color: "#888", cursor: "pointer", fontSize: 14 }}>Cancel</button>
            <button onClick={save} disabled={saving} style={{ padding: "10px 20px", background: ACCENT, border: "none", borderRadius: 8, color: "#fff", cursor: "pointer", fontSize: 14, fontWeight: 600 }}>
              {saving ? "Saving..." : editing ? "Save" : "Book Appointment"}
            </button>
          </div>
        </div>
      </Modal>
    </div>
  )
}

function ApptCard({ appt, onStatusChange, onDelete, onEdit }: any) {
  const color = STATUS_COLOR[appt.status] ?? "#888"
  return (
    <div style={{ background: "#0d0d0d", border: "1px solid #1a1a1a", borderRadius: 10, padding: "14px 18px", display: "flex", alignItems: "center", gap: 14, flexWrap: "wrap" }}>
      <div style={{ width: 10, height: 10, borderRadius: "50%", background: color, flexShrink: 0 }} />
      <div style={{ flex: 1, minWidth: 160 }}>
        <div style={{ fontWeight: 600, fontSize: 14, color: "#e8e8e8" }}>{appt.customer_name || "Unknown customer"}</div>
        <div style={{ fontSize: 12, color: "#888", marginTop: 2 }}>{appt.service_type || "Service"}</div>
        {appt.vehicle_desc && <div style={{ fontSize: 12, color: "#666", marginTop: 1 }}>{appt.vehicle_desc}</div>}
      </div>
      <div style={{ display: "flex", alignItems: "center", gap: 5, fontSize: 13, color: "#888" }}>
        <Clock size={12} color="#555" />
        {appt.scheduled_time || "—"}{appt.estimated_duration ? ` · ${appt.estimated_duration}min` : ""}
      </div>
      <span style={{ fontSize: 12, fontWeight: 600, color, padding: "3px 10px", background: color + "18", borderRadius: 99, textTransform: "capitalize" }}>{appt.status}</span>
      <div style={{ display: "flex", gap: 6 }}>
        <select value={appt.status} onChange={e => onStatusChange(appt.id, e.target.value)} style={{ background: "#1a1a1a", border: "1px solid #2a2a2a", borderRadius: 6, color: "#888", fontSize: 12, padding: "4px 8px", cursor: "pointer" }}>
          {["scheduled", "confirmed", "in-progress", "completed", "cancelled", "no-show"].map(s => <option key={s} value={s}>{s}</option>)}
        </select>
        <button onClick={onEdit} style={{ padding: "4px 10px", background: "#1a1a1a", border: "1px solid #2a2a2a", borderRadius: 6, color: "#ccc", cursor: "pointer", fontSize: 12 }}>Edit</button>
        <button onClick={() => onDelete(appt.id)} style={{ padding: "4px 10px", background: "#1a1a1a", border: "1px solid #2a2a2a", borderRadius: 6, color: "#e05555", cursor: "pointer", fontSize: 12 }}>Remove</button>
      </div>
    </div>
  )
}
