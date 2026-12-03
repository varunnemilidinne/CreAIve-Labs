"use client"

import { useState, useEffect, useCallback } from "react"
import { useRouter } from "next/navigation"
import { supabase } from "@/lib/supabase"
import { Truck, Plus, X, MapPin, Clock, RefreshCw, Edit2, Trash2, Users } from "lucide-react"

const ACCENT = "#f97316"
const STATUSES = ["pending", "confirmed", "completed", "cancelled"]
const STATUS_COLOR: Record<string, string> = { pending: "#f59e0b", confirmed: "#6366f1", completed: "#22c55e", cancelled: "#ef4444" }
const INPUT = { width: "100%", padding: "10px 12px", backgroundColor: "#1a1a1a", border: "1px solid #2a2a2a", borderRadius: 8, color: "#fff", fontSize: 14, outline: "none", boxSizing: "border-box" as const }
const BTN = { padding: "10px 20px", backgroundColor: ACCENT, color: "#fff", border: "none", borderRadius: 8, cursor: "pointer", fontSize: 14, fontWeight: 600 as const }
const BTN_GHOST = { padding: "8px 12px", backgroundColor: "transparent", color: "#666", border: "1px solid #2a2a2a", borderRadius: 8, cursor: "pointer", fontSize: 13 }

export default function FoodtruckSchedulePage() {
  const router = useRouter()
  const [userId, setUserId] = useState("")
  const [events, setEvents] = useState<any[]>([])
  const [loading, setLoading] = useState(true)
  const [filterStatus, setFilterStatus] = useState("all")
  const [modal, setModal] = useState(false)
  const [editing, setEditing] = useState<any>(null)
  const [saving, setSaving] = useState(false)
  const [form, setForm] = useState({ customer_name: "", service_type: "Catering Event", location: "", scheduled_date: new Date().toISOString().split("T")[0], start_time: "11:00", end_time: "14:00", price: "", expected_guests: "", status: "confirmed", notes: "" })

  const load = useCallback(async (uid: string) => {
    const { data } = await supabase.from("foodtruck_appointments").select("*").eq("user_id", uid).order("scheduled_date", { ascending: false })
    setEvents(data ?? [])
    setLoading(false)
  }, [])

  useEffect(() => {
    supabase.auth.getUser().then(async ({ data }) => {
      if (!data.user) { router.push("/login"); return }
      setUserId(data.user.id); load(data.user.id)
    })
  }, [router, load])

  const openAdd = () => { setEditing(null); setForm({ customer_name: "", service_type: "Catering Event", location: "", scheduled_date: new Date().toISOString().split("T")[0], start_time: "11:00", end_time: "14:00", price: "", expected_guests: "", status: "confirmed", notes: "" }); setModal(true) }
  const openEdit = (e: any) => { setEditing(e); setForm({ customer_name: e.customer_name ?? "", service_type: e.service_type, location: e.location ?? "", scheduled_date: e.scheduled_date, start_time: e.start_time ?? "11:00", end_time: e.end_time ?? "14:00", price: String(e.price ?? ""), expected_guests: String(e.expected_guests ?? ""), status: e.status, notes: e.notes ?? "" }); setModal(true) }

  const save = async () => {
    if (!form.scheduled_date || !form.location) return
    setSaving(true)
    const payload = { ...form, price: parseFloat(form.price) || 0, expected_guests: parseInt(form.expected_guests) || 0, user_id: userId }
    if (editing) await supabase.from("foodtruck_appointments").update(payload).eq("id", editing.id)
    else await supabase.from("foodtruck_appointments").insert(payload)
    setSaving(false); setModal(false); load(userId)
  }

  const del = async (id: string) => { if (!confirm("Delete event?")) return; await supabase.from("foodtruck_appointments").delete().eq("id", id); load(userId) }

  const filtered = events.filter(e => filterStatus === "all" || e.status === filterStatus)
  const upcoming = events.filter(e => e.status === "confirmed" && e.scheduled_date >= new Date().toISOString().split("T")[0]).length
  const revenue = events.filter(e => e.status === "completed").reduce((s, e) => s + (e.price ?? 0), 0)

  if (loading) return <div style={{ display: "flex", alignItems: "center", justifyContent: "center", minHeight: "60vh" }}><RefreshCw size={28} color={ACCENT} style={{ animation: "spin 1s linear infinite" }} /><style>{`@keyframes spin{from{transform:rotate(0deg)}to{transform:rotate(360deg)}}`}</style></div>

  return (
    <div style={{ padding: "24px 20px", maxWidth: 1100, margin: "0 auto" }}>
      <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", marginBottom: 24, flexWrap: "wrap", gap: 12 }}>
        <div>
          <h1 style={{ fontSize: 24, fontWeight: 700, color: "#fff", margin: 0 }}>Schedule & Events</h1>
          <p style={{ color: "#666", fontSize: 14, margin: "4px 0 0" }}>{upcoming} upcoming · ${revenue.toLocaleString()} from completed events</p>
        </div>
        <button onClick={openAdd} style={BTN}><span style={{ display: "flex", alignItems: "center", gap: 8 }}><Plus size={16} />Add Event</span></button>
      </div>

      <div style={{ display: "flex", gap: 8, marginBottom: 20, flexWrap: "wrap" }}>
        {(["all", ...STATUSES] as const).map(s => (
          <button key={s} onClick={() => setFilterStatus(s)} style={{ padding: "8px 14px", borderRadius: 8, border: `1px solid ${filterStatus === s ? ACCENT : "#2a2a2a"}`, backgroundColor: filterStatus === s ? `${ACCENT}20` : "transparent", color: filterStatus === s ? ACCENT : "#666", cursor: "pointer", fontSize: 13, textTransform: "capitalize" }}>
            {s === "all" ? `All (${events.length})` : s}
          </button>
        ))}
      </div>

      <div style={{ display: "flex", flexDirection: "column", gap: 12 }}>
        {filtered.length === 0 ? (
          <div style={{ display: "flex", flexDirection: "column", alignItems: "center", padding: 64, gap: 12, backgroundColor: "#0d0d0d", border: "1px solid #1a1a1a", borderRadius: 12 }}>
            <Truck size={40} color="#333" />
            <div style={{ color: "#555", fontSize: 14 }}>{filterStatus !== "all" ? `No ${filterStatus} events` : "No events yet"}</div>
            {filterStatus === "all" && <button onClick={openAdd} style={BTN}>Add First Event</button>}
          </div>
        ) : filtered.map(e => (
          <div key={e.id} style={{ backgroundColor: "#0d0d0d", border: "1px solid #1a1a1a", borderRadius: 12, padding: "18px 20px", display: "flex", alignItems: "center", justifyContent: "space-between", flexWrap: "wrap", gap: 12 }}>
            <div style={{ display: "flex", alignItems: "center", gap: 14 }}>
              <div style={{ width: 52, backgroundColor: `${STATUS_COLOR[e.status]}15`, border: `1px solid ${STATUS_COLOR[e.status]}30`, borderRadius: 10, padding: "8px 4px", textAlign: "center" }}>
                <div style={{ fontSize: 18, fontWeight: 800, color: STATUS_COLOR[e.status] }}>{new Date(e.scheduled_date + "T12:00:00").getDate()}</div>
                <div style={{ fontSize: 10, fontWeight: 600, color: STATUS_COLOR[e.status] }}>{new Date(e.scheduled_date + "T12:00:00").toLocaleDateString("en-US", { month: "short" }).toUpperCase()}</div>
              </div>
              <div>
                <div style={{ fontSize: 15, fontWeight: 700, color: "#fff" }}>{e.service_type}{e.customer_name ? ` — ${e.customer_name}` : ""}</div>
                <div style={{ display: "flex", alignItems: "center", gap: 12, marginTop: 4, flexWrap: "wrap" }}>
                  {e.location && <span style={{ display: "flex", alignItems: "center", gap: 4, fontSize: 13, color: "#888" }}><MapPin size={13} />{e.location}</span>}
                  <span style={{ display: "flex", alignItems: "center", gap: 4, fontSize: 13, color: "#666" }}><Clock size={13} />{e.start_time} – {e.end_time}</span>
                  {e.expected_guests > 0 && <span style={{ display: "flex", alignItems: "center", gap: 4, fontSize: 13, color: "#666" }}><Users size={13} />{e.expected_guests} guests</span>}
                </div>
              </div>
            </div>
            <div style={{ display: "flex", alignItems: "center", gap: 12 }}>
              {e.price > 0 && <span style={{ fontSize: 15, fontWeight: 700, color: "#fff" }}>${e.price.toLocaleString()}</span>}
              <span style={{ fontSize: 11, fontWeight: 600, color: STATUS_COLOR[e.status], backgroundColor: `${STATUS_COLOR[e.status]}20`, padding: "3px 10px", borderRadius: 100, textTransform: "capitalize" }}>{e.status}</span>
              <button onClick={() => openEdit(e)} style={BTN_GHOST}><Edit2 size={14} /></button>
              <button onClick={() => del(e.id)} style={{ ...BTN_GHOST, color: "#ef4444" }}><Trash2 size={14} /></button>
            </div>
          </div>
        ))}
      </div>

      {modal && (
        <div style={{ position: "fixed", inset: 0, backgroundColor: "rgba(0,0,0,0.85)", zIndex: 100, display: "flex", alignItems: "center", justifyContent: "center", padding: 20 }}>
          <div style={{ backgroundColor: "#0d0d0d", border: "1px solid #1a1a1a", borderRadius: 16, padding: 28, width: "100%", maxWidth: 520, maxHeight: "90vh", overflowY: "auto" }}>
            <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", marginBottom: 24 }}>
              <h2 style={{ fontSize: 18, fontWeight: 700, color: "#fff", margin: 0 }}>{editing ? "Edit Event" : "Add Event"}</h2>
              <button onClick={() => setModal(false)} style={{ background: "none", border: "none", color: "#666", cursor: "pointer" }}><X size={20} /></button>
            </div>
            <div style={{ display: "flex", flexDirection: "column", gap: 14 }}>
              <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 12 }}>
                <div>
                  <label style={{ fontSize: 13, color: "#888", display: "block", marginBottom: 6 }}>Event Type</label>
                  <select value={form.service_type} onChange={e => setForm(f => ({ ...f, service_type: e.target.value }))} style={INPUT}>
                    {["Catering Event", "Private Party", "Corporate Lunch", "Wedding", "Festival", "Farmers Market", "Regular Location", "Other"].map(t => <option key={t} value={t}>{t}</option>)}
                  </select>
                </div>
                <div>
                  <label style={{ fontSize: 13, color: "#888", display: "block", marginBottom: 6 }}>Client / Organizer</label>
                  <input value={form.customer_name} onChange={e => setForm(f => ({ ...f, customer_name: e.target.value }))} placeholder="Optional" style={INPUT} />
                </div>
              </div>
              <div>
                <label style={{ fontSize: 13, color: "#888", display: "block", marginBottom: 6 }}>Location / Address *</label>
                <input value={form.location} onChange={e => setForm(f => ({ ...f, location: e.target.value }))} placeholder="123 Main St, City Park, etc." style={INPUT} />
              </div>
              <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr 1fr", gap: 12 }}>
                <div>
                  <label style={{ fontSize: 13, color: "#888", display: "block", marginBottom: 6 }}>Date *</label>
                  <input type="date" value={form.scheduled_date} onChange={e => setForm(f => ({ ...f, scheduled_date: e.target.value }))} style={INPUT} />
                </div>
                <div>
                  <label style={{ fontSize: 13, color: "#888", display: "block", marginBottom: 6 }}>Start</label>
                  <input type="time" value={form.start_time} onChange={e => setForm(f => ({ ...f, start_time: e.target.value }))} style={INPUT} />
                </div>
                <div>
                  <label style={{ fontSize: 13, color: "#888", display: "block", marginBottom: 6 }}>End</label>
                  <input type="time" value={form.end_time} onChange={e => setForm(f => ({ ...f, end_time: e.target.value }))} style={INPUT} />
                </div>
              </div>
              <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr 1fr", gap: 12 }}>
                <div>
                  <label style={{ fontSize: 13, color: "#888", display: "block", marginBottom: 6 }}>Revenue ($)</label>
                  <input type="number" value={form.price} onChange={e => setForm(f => ({ ...f, price: e.target.value }))} placeholder="500" style={INPUT} />
                </div>
                <div>
                  <label style={{ fontSize: 13, color: "#888", display: "block", marginBottom: 6 }}>Guests</label>
                  <input type="number" value={form.expected_guests} onChange={e => setForm(f => ({ ...f, expected_guests: e.target.value }))} placeholder="50" style={INPUT} />
                </div>
                <div>
                  <label style={{ fontSize: 13, color: "#888", display: "block", marginBottom: 6 }}>Status</label>
                  <select value={form.status} onChange={e => setForm(f => ({ ...f, status: e.target.value }))} style={INPUT}>
                    {STATUSES.map(s => <option key={s} value={s} style={{ textTransform: "capitalize" }}>{s.charAt(0).toUpperCase() + s.slice(1)}</option>)}
                  </select>
                </div>
              </div>
              <div>
                <label style={{ fontSize: 13, color: "#888", display: "block", marginBottom: 6 }}>Notes</label>
                <textarea value={form.notes} onChange={e => setForm(f => ({ ...f, notes: e.target.value }))} rows={2} style={{ ...INPUT, resize: "vertical" }} />
              </div>
              <div style={{ display: "flex", gap: 10, justifyContent: "flex-end" }}>
                <button onClick={() => setModal(false)} style={BTN_GHOST}>Cancel</button>
                <button onClick={save} disabled={saving || !form.location.trim()} style={{ ...BTN, opacity: saving || !form.location.trim() ? 0.6 : 1 }}>{saving ? "Saving..." : editing ? "Save Changes" : "Add Event"}</button>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  )
}
