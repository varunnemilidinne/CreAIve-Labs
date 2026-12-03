"use client"

import { useState, useEffect, useCallback } from "react"
import { useRouter } from "next/navigation"
import { supabase } from "@/lib/supabase"
import { Camera, Plus, X, Search, RefreshCw, Edit2, Trash2 } from "lucide-react"

const ACCENT = "#6366f1"
const STATUSES = ["scheduled", "completed", "cancelled"]
const STATUS_COLOR: Record<string, string> = { scheduled: "#6366f1", completed: "#22c55e", cancelled: "#ef4444" }
const SERVICES = ["Portrait Session", "Wedding Photography", "Event Photography", "Family Photos", "Headshots", "Product Photography", "Real Estate", "Commercial", "Other"]
const INPUT = { width: "100%", padding: "10px 12px", backgroundColor: "#1a1a1a", border: "1px solid #2a2a2a", borderRadius: 8, color: "#fff", fontSize: 14, outline: "none", boxSizing: "border-box" as const }
const BTN = { padding: "10px 20px", backgroundColor: ACCENT, color: "#fff", border: "none", borderRadius: 8, cursor: "pointer", fontSize: 14, fontWeight: 600 as const }
const BTN_GHOST = { padding: "8px 12px", backgroundColor: "transparent", color: "#666", border: "1px solid #2a2a2a", borderRadius: 8, cursor: "pointer", fontSize: 13 }

function Modal({ open, onClose, title, children }: any) {
  if (!open) return null
  return (
    <div style={{ position: "fixed", inset: 0, backgroundColor: "rgba(0,0,0,0.85)", zIndex: 100, display: "flex", alignItems: "center", justifyContent: "center", padding: 20 }}>
      <div style={{ backgroundColor: "#0d0d0d", border: "1px solid #1a1a1a", borderRadius: 16, padding: 28, width: "100%", maxWidth: 500, maxHeight: "90vh", overflowY: "auto" }}>
        <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", marginBottom: 24 }}>
          <h2 style={{ fontSize: 18, fontWeight: 700, color: "#fff", margin: 0 }}>{title}</h2>
          <button onClick={onClose} style={{ background: "none", border: "none", color: "#666", cursor: "pointer" }}><X size={20} /></button>
        </div>
        {children}
      </div>
    </div>
  )
}

export default function PhotographySchedulePage() {
  const router = useRouter()
  const [userId, setUserId] = useState("")
  const [bookings, setBookings] = useState<any[]>([])
  const [loading, setLoading] = useState(true)
  const [search, setSearch] = useState("")
  const [filterStatus, setFilterStatus] = useState("all")
  const [modal, setModal] = useState(false)
  const [editing, setEditing] = useState<any>(null)
  const [saving, setSaving] = useState(false)
  const [form, setForm] = useState({ customer_name: "", service_type: "Portrait Session", scheduled_date: new Date().toISOString().split("T")[0], scheduled_time: "10:00", location: "", price: "", status: "scheduled", notes: "" })

  const load = useCallback(async (uid: string) => {
    const { data } = await supabase.from("photography_appointments").select("*").eq("user_id", uid).order("scheduled_date", { ascending: false })
    setBookings(data ?? [])
    setLoading(false)
  }, [])

  useEffect(() => {
    supabase.auth.getUser().then(async ({ data }) => {
      if (!data.user) { router.push("/login"); return }
      setUserId(data.user.id)
      load(data.user.id)
    })
  }, [router, load])

  const openAdd = () => { setEditing(null); setForm({ customer_name: "", service_type: "Portrait Session", scheduled_date: new Date().toISOString().split("T")[0], scheduled_time: "10:00", location: "", price: "", status: "scheduled", notes: "" }); setModal(true) }
  const openEdit = (b: any) => { setEditing(b); setForm({ customer_name: b.customer_name, service_type: b.service_type, scheduled_date: b.scheduled_date, scheduled_time: b.scheduled_time ?? "10:00", location: b.location ?? "", price: String(b.price ?? ""), status: b.status, notes: b.notes ?? "" }); setModal(true) }

  const save = async () => {
    if (!form.customer_name.trim() || !form.scheduled_date) return
    setSaving(true)
    const payload = { ...form, price: parseFloat(form.price) || 0, user_id: userId }
    if (editing) await supabase.from("photography_appointments").update(payload).eq("id", editing.id)
    else await supabase.from("photography_appointments").insert(payload)
    setSaving(false); setModal(false); load(userId)
  }

  const del = async (id: string) => { if (!confirm("Delete booking?")) return; await supabase.from("photography_appointments").delete().eq("id", id); load(userId) }

  const markComplete = async (id: string) => { await supabase.from("photography_appointments").update({ status: "completed" }).eq("id", id); load(userId) }

  const filtered = bookings.filter(b => {
    const ms = !search || b.customer_name?.toLowerCase().includes(search.toLowerCase()) || b.service_type?.toLowerCase().includes(search.toLowerCase())
    const mst = filterStatus === "all" || b.status === filterStatus
    return ms && mst
  })

  if (loading) return <div style={{ display: "flex", alignItems: "center", justifyContent: "center", minHeight: "60vh" }}><RefreshCw size={28} color={ACCENT} style={{ animation: "spin 1s linear infinite" }} /><style>{`@keyframes spin{from{transform:rotate(0deg)}to{transform:rotate(360deg)}}`}</style></div>

  return (
    <div style={{ padding: "24px 20px", maxWidth: 1100, margin: "0 auto" }}>
      <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", marginBottom: 24, flexWrap: "wrap", gap: 12 }}>
        <div>
          <h1 style={{ fontSize: 24, fontWeight: 700, color: "#fff", margin: 0 }}>Bookings</h1>
          <p style={{ color: "#666", fontSize: 14, margin: "4px 0 0" }}>{bookings.filter(b => b.status === "scheduled").length} upcoming · {bookings.length} total</p>
        </div>
        <button onClick={openAdd} style={BTN}><span style={{ display: "flex", alignItems: "center", gap: 8 }}><Plus size={16} />New Booking</span></button>
      </div>

      <div style={{ display: "flex", gap: 12, marginBottom: 20, flexWrap: "wrap" }}>
        <div style={{ position: "relative", flex: 1, minWidth: 200 }}>
          <Search size={16} color="#555" style={{ position: "absolute", left: 12, top: "50%", transform: "translateY(-50%)" }} />
          <input value={search} onChange={e => setSearch(e.target.value)} placeholder="Search client or service..." style={{ ...INPUT, paddingLeft: 36 }} />
        </div>
        {(["all", ...STATUSES] as const).map(s => (
          <button key={s} onClick={() => setFilterStatus(s)} style={{ padding: "8px 14px", borderRadius: 8, border: `1px solid ${filterStatus === s ? ACCENT : "#2a2a2a"}`, backgroundColor: filterStatus === s ? `${ACCENT}20` : "transparent", color: filterStatus === s ? ACCENT : "#666", cursor: "pointer", fontSize: 13, textTransform: "capitalize" }}>
            {s === "all" ? `All (${bookings.length})` : s}
          </button>
        ))}
      </div>

      <div style={{ backgroundColor: "#0d0d0d", border: "1px solid #1a1a1a", borderRadius: 12, overflow: "hidden" }}>
        {filtered.length === 0 ? (
          <div style={{ display: "flex", flexDirection: "column", alignItems: "center", padding: 64, gap: 12 }}>
            <Camera size={40} color="#333" />
            <div style={{ color: "#555", fontSize: 14 }}>{search || filterStatus !== "all" ? "No bookings match" : "No bookings yet"}</div>
            {!search && filterStatus === "all" && <button onClick={openAdd} style={BTN}>Create First Booking</button>}
          </div>
        ) : filtered.map((b, idx) => (
          <div key={b.id} style={{ display: "flex", alignItems: "center", justifyContent: "space-between", padding: "14px 20px", borderBottom: idx < filtered.length - 1 ? "1px solid #111" : "none", flexWrap: "wrap", gap: 10 }}>
            <div style={{ display: "flex", alignItems: "center", gap: 12 }}>
              <div style={{ width: 36, height: 36, borderRadius: 8, backgroundColor: `${STATUS_COLOR[b.status] ?? "#666"}20`, display: "flex", alignItems: "center", justifyContent: "center" }}>
                <Camera size={16} color={STATUS_COLOR[b.status] ?? "#666"} />
              </div>
              <div>
                <div style={{ fontSize: 14, fontWeight: 600, color: "#fff" }}>{b.customer_name}</div>
                <div style={{ fontSize: 12, color: "#555" }}>{b.service_type} · {new Date(b.scheduled_date + "T12:00:00").toLocaleDateString("en-US", { weekday: "short", month: "short", day: "numeric" })} {b.scheduled_time ? `at ${b.scheduled_time}` : ""}{b.location ? ` · ${b.location}` : ""}</div>
              </div>
            </div>
            <div style={{ display: "flex", alignItems: "center", gap: 10 }}>
              {b.price > 0 && <span style={{ fontSize: 14, fontWeight: 700, color: "#fff" }}>${b.price}</span>}
              <span style={{ fontSize: 11, fontWeight: 600, color: STATUS_COLOR[b.status] ?? "#666", backgroundColor: `${STATUS_COLOR[b.status] ?? "#666"}20`, padding: "3px 8px", borderRadius: 100, textTransform: "capitalize" }}>{b.status}</span>
              {b.status === "scheduled" && <button onClick={() => markComplete(b.id)} style={{ fontSize: 12, color: "#22c55e", backgroundColor: "#22c55e15", border: "1px solid #22c55e40", borderRadius: 6, padding: "4px 10px", cursor: "pointer" }}>Complete</button>}
              <button onClick={() => openEdit(b)} style={BTN_GHOST}><Edit2 size={14} /></button>
              <button onClick={() => del(b.id)} style={{ ...BTN_GHOST, color: "#ef4444" }}><Trash2 size={14} /></button>
            </div>
          </div>
        ))}
      </div>

      <Modal open={modal} onClose={() => setModal(false)} title={editing ? "Edit Booking" : "New Booking"}>
        <div style={{ display: "flex", flexDirection: "column", gap: 14 }}>
          <div>
            <label style={{ fontSize: 13, color: "#888", display: "block", marginBottom: 6 }}>Client Name *</label>
            <input value={form.customer_name} onChange={e => setForm(f => ({ ...f, customer_name: e.target.value }))} placeholder="Jane Smith" style={INPUT} />
          </div>
          <div>
            <label style={{ fontSize: 13, color: "#888", display: "block", marginBottom: 6 }}>Service Type</label>
            <select value={form.service_type} onChange={e => setForm(f => ({ ...f, service_type: e.target.value }))} style={INPUT}>
              {SERVICES.map(s => <option key={s} value={s}>{s}</option>)}
            </select>
          </div>
          <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 12 }}>
            <div>
              <label style={{ fontSize: 13, color: "#888", display: "block", marginBottom: 6 }}>Date *</label>
              <input type="date" value={form.scheduled_date} onChange={e => setForm(f => ({ ...f, scheduled_date: e.target.value }))} style={INPUT} />
            </div>
            <div>
              <label style={{ fontSize: 13, color: "#888", display: "block", marginBottom: 6 }}>Time</label>
              <input type="time" value={form.scheduled_time} onChange={e => setForm(f => ({ ...f, scheduled_time: e.target.value }))} style={INPUT} />
            </div>
          </div>
          <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 12 }}>
            <div>
              <label style={{ fontSize: 13, color: "#888", display: "block", marginBottom: 6 }}>Price ($)</label>
              <input type="number" value={form.price} onChange={e => setForm(f => ({ ...f, price: e.target.value }))} placeholder="350" style={INPUT} />
            </div>
            <div>
              <label style={{ fontSize: 13, color: "#888", display: "block", marginBottom: 6 }}>Status</label>
              <select value={form.status} onChange={e => setForm(f => ({ ...f, status: e.target.value }))} style={INPUT}>
                {STATUSES.map(s => <option key={s} value={s} style={{ textTransform: "capitalize" }}>{s}</option>)}
              </select>
            </div>
          </div>
          <div>
            <label style={{ fontSize: 13, color: "#888", display: "block", marginBottom: 6 }}>Location</label>
            <input value={form.location} onChange={e => setForm(f => ({ ...f, location: e.target.value }))} placeholder="Studio, park, client home..." style={INPUT} />
          </div>
          <div>
            <label style={{ fontSize: 13, color: "#888", display: "block", marginBottom: 6 }}>Notes</label>
            <textarea value={form.notes} onChange={e => setForm(f => ({ ...f, notes: e.target.value }))} rows={2} style={{ ...INPUT, resize: "vertical" }} />
          </div>
          <div style={{ display: "flex", gap: 10, justifyContent: "flex-end" }}>
            <button onClick={() => setModal(false)} style={BTN_GHOST}>Cancel</button>
            <button onClick={save} disabled={saving || !form.customer_name.trim()} style={{ ...BTN, opacity: saving || !form.customer_name.trim() ? 0.6 : 1 }}>{saving ? "Saving..." : editing ? "Save Changes" : "Add Booking"}</button>
          </div>
        </div>
      </Modal>
    </div>
  )
}
