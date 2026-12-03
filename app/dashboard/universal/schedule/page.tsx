"use client"

import { useEffect, useState } from "react"
import { supabase } from "@/lib/supabase"
import { Calendar, Clock, User, Plus, X, Check, ChevronLeft, ChevronRight, Phone } from "lucide-react"
import type { DashConfig } from "../layout"

type Appt = {
  id: string
  customer_name: string
  customer_phone?: string
  service?: string
  date: string
  time?: string
  status: string
  notes?: string
  tenant_id: string
}

const STATUS_COLOR: Record<string, string> = {
  scheduled: "#6366f1", confirmed: "#50c8a0", pending: "#f59e0b",
  completed: "#444", cancelled: "#e05555", done: "#444",
}

function fmt(d: Date) { return d.toISOString().split("T")[0] }
function fmtDisplay(iso: string) {
  const d = new Date(iso + "T12:00:00")
  return d.toLocaleDateString("en-US", { weekday: "short", month: "short", day: "numeric" })
}

export default function UniversalSchedule() {
  const [appts, setAppts] = useState<Appt[]>([])
  const [config, setConfig] = useState<DashConfig | null>(null)
  const [tenantId, setTenantId] = useState("")
  const [loading, setLoading] = useState(true)
  const [weekOffset, setWeekOffset] = useState(0)
  const [modal, setModal] = useState(false)
  const [saving, setSaving] = useState(false)
  const [form, setForm] = useState({
    customer_name: "", customer_phone: "", service: "",
    date: fmt(new Date()), time: "09:00", notes: "",
  })

  useEffect(() => {
    supabase.auth.getUser().then(async ({ data }) => {
      if (!data.user) return
      const { data: profile } = await supabase.from("profiles").select("tenant_id").eq("id", data.user.id).single()
      if (!profile?.tenant_id) { setLoading(false); return }
      const tid = profile.tenant_id
      setTenantId(tid)
      const [{ data: rows }, { data: settings }] = await Promise.all([
        supabase.from("appointments").select("*").eq("tenant_id", tid).order("date", { ascending: true }).order("time", { ascending: true }),
        supabase.from("tenant_settings").select("dashboard_config").eq("tenant_id", tid).single(),
      ])
      setAppts(rows ?? [])
      setConfig(settings?.dashboard_config as DashConfig)
      setLoading(false)
    })
  }, [])

  const color = config?.color ?? "#6366f1"
  const apptLabel = config?.terminology?.appointment ?? "Appointment"

  // Build the 7-day week starting Monday
  const today = new Date()
  const dayOfWeek = today.getDay()
  const mondayOffset = dayOfWeek === 0 ? -6 : 1 - dayOfWeek
  const weekStart = new Date(today)
  weekStart.setDate(today.getDate() + mondayOffset + weekOffset * 7)
  const days = Array.from({ length: 7 }, (_, i) => {
    const d = new Date(weekStart)
    d.setDate(weekStart.getDate() + i)
    return d
  })

  const apptsByDate = (iso: string) => appts.filter(a => a.date === iso)

  async function save() {
    if (!form.customer_name || !form.date) return
    setSaving(true)
    const { data } = await supabase.from("appointments").insert({
      tenant_id: tenantId,
      customer_name: form.customer_name,
      customer_phone: form.customer_phone || null,
      service: form.service || null,
      date: form.date,
      time: form.time || null,
      notes: form.notes || null,
      status: "scheduled",
    }).select().single()
    if (data) setAppts(prev => [...prev, data].sort((a, b) => a.date.localeCompare(b.date)))
    setSaving(false)
    setModal(false)
    setForm({ customer_name: "", customer_phone: "", service: "", date: fmt(new Date()), time: "09:00", notes: "" })
  }

  async function updateStatus(id: string, status: string) {
    await supabase.from("appointments").update({ status }).eq("id", id)
    setAppts(prev => prev.map(a => a.id === id ? { ...a, status } : a))
  }

  if (loading) return <div style={{ padding: 40, color: "#555", fontSize: 14, textAlign: "center" }}>Loading...</div>

  return (
    <div style={{ padding: "24px 20px", maxWidth: 960, margin: "0 auto" }}>

      {/* Header */}
      <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", marginBottom: 24 }}>
        <h2 style={{ fontSize: 20, fontWeight: 800, margin: 0 }}>Schedule</h2>
        <button onClick={() => setModal(true)} style={{ display: "flex", alignItems: "center", gap: 6, background: color, color: "#fff", border: "none", borderRadius: 8, padding: "8px 14px", fontSize: 13, fontWeight: 600, cursor: "pointer" }}>
          <Plus size={14} /> New {apptLabel}
        </button>
      </div>

      {/* Week nav */}
      <div style={{ display: "flex", alignItems: "center", gap: 12, marginBottom: 16 }}>
        <button onClick={() => setWeekOffset(w => w - 1)} style={{ background: "#111", border: "1px solid #1a1a1a", borderRadius: 6, padding: "5px 8px", color: "#666", cursor: "pointer" }}>
          <ChevronLeft size={14} />
        </button>
        <span style={{ fontSize: 13, color: "#888", fontWeight: 600 }}>
          {days[0].toLocaleDateString("en-US", { month: "short", day: "numeric" })} — {days[6].toLocaleDateString("en-US", { month: "short", day: "numeric", year: "numeric" })}
        </span>
        <button onClick={() => setWeekOffset(w => w + 1)} style={{ background: "#111", border: "1px solid #1a1a1a", borderRadius: 6, padding: "5px 8px", color: "#666", cursor: "pointer" }}>
          <ChevronRight size={14} />
        </button>
        <button onClick={() => setWeekOffset(0)} style={{ background: "none", border: "none", color: "#444", fontSize: 12, cursor: "pointer" }}>Today</button>
      </div>

      {/* Week grid */}
      <div style={{ display: "grid", gridTemplateColumns: "repeat(7, 1fr)", gap: 8, marginBottom: 32 }}>
        {days.map(day => {
          const iso = fmt(day)
          const isToday = iso === fmt(new Date())
          const dayAppts = apptsByDate(iso)
          return (
            <div key={iso} style={{ background: "#080808", border: `1px solid ${isToday ? color + "40" : "#111"}`, borderRadius: 10, minHeight: 100, padding: "10px 8px" }}>
              <div style={{ fontSize: 10, color: isToday ? color : "#333", fontWeight: 700, textTransform: "uppercase", letterSpacing: 0.5, marginBottom: 6 }}>
                {day.toLocaleDateString("en-US", { weekday: "short" })}
              </div>
              <div style={{ fontSize: 18, fontWeight: 900, color: isToday ? color : "#555", marginBottom: 8 }}>
                {day.getDate()}
              </div>
              {dayAppts.length === 0 ? (
                <div style={{ fontSize: 10, color: "#222" }}>—</div>
              ) : dayAppts.map(a => (
                <div key={a.id} style={{ background: `${STATUS_COLOR[a.status] ?? "#6366f1"}15`, border: `1px solid ${STATUS_COLOR[a.status] ?? "#6366f1"}30`, borderRadius: 6, padding: "4px 6px", marginBottom: 4 }}>
                  <div style={{ fontSize: 10, fontWeight: 700, color: STATUS_COLOR[a.status] ?? "#6366f1", overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>{a.customer_name}</div>
                  {a.time && <div style={{ fontSize: 9, color: "#444" }}>{a.time}</div>}
                </div>
              ))}
            </div>
          )
        })}
      </div>

      {/* Upcoming list */}
      <h3 style={{ fontSize: 14, fontWeight: 700, color: "#555", marginBottom: 12, textTransform: "uppercase", letterSpacing: 0.5 }}>
        Upcoming {apptLabel}s
      </h3>
      {appts.filter(a => a.date >= fmt(new Date()) && a.status !== "cancelled" && a.status !== "completed" && a.status !== "done").length === 0 ? (
        <div style={{ textAlign: "center", padding: "40px 0", color: "#333" }}>
          <Calendar size={28} style={{ marginBottom: 12, opacity: 0.15 }} />
          <p style={{ fontSize: 14, color: "#444" }}>No upcoming {apptLabel.toLowerCase()}s</p>
        </div>
      ) : (
        <div style={{ display: "flex", flexDirection: "column", gap: 8 }}>
          {appts
            .filter(a => a.date >= fmt(new Date()) && a.status !== "cancelled" && a.status !== "completed" && a.status !== "done")
            .slice(0, 20)
            .map(a => (
              <div key={a.id} style={{ background: "#080808", border: "1px solid #111", borderRadius: 12, padding: "14px 16px", display: "flex", alignItems: "center", gap: 14 }}>
                <div style={{ width: 36, height: 36, borderRadius: 10, background: `${color}15`, display: "flex", alignItems: "center", justifyContent: "center", flexShrink: 0 }}>
                  <User size={14} color={color} />
                </div>
                <div style={{ flex: 1 }}>
                  <div style={{ fontSize: 14, fontWeight: 700 }}>{a.customer_name}</div>
                  <div style={{ fontSize: 12, color: "#555", marginTop: 2 }}>
                    {a.service && <span>{a.service} · </span>}
                    <span style={{ display: "inline-flex", alignItems: "center", gap: 3 }}><Calendar size={10} /> {fmtDisplay(a.date)}</span>
                    {a.time && <span style={{ display: "inline-flex", alignItems: "center", gap: 3, marginLeft: 8 }}><Clock size={10} /> {a.time}</span>}
                  </div>
                </div>
                {a.customer_phone && (
                  <a href={`tel:${a.customer_phone}`} style={{ color: "#444", display: "flex", alignItems: "center", gap: 4, fontSize: 12 }}>
                    <Phone size={12} /> {a.customer_phone}
                  </a>
                )}
                <div style={{ display: "flex", gap: 6 }}>
                  <button onClick={() => updateStatus(a.id, "completed")} style={{ display: "flex", alignItems: "center", gap: 4, fontSize: 11, color: "#50c8a0", background: "#50c8a015", border: "1px solid #50c8a030", borderRadius: 6, padding: "4px 8px", cursor: "pointer" }}>
                    <Check size={10} /> Done
                  </button>
                  <button onClick={() => updateStatus(a.id, "cancelled")} style={{ display: "flex", alignItems: "center", gap: 4, fontSize: 11, color: "#666", background: "#66666615", border: "1px solid #66666630", borderRadius: 6, padding: "4px 8px", cursor: "pointer" }}>
                    <X size={10} /> Cancel
                  </button>
                </div>
                <span style={{ fontSize: 10, fontWeight: 700, color: STATUS_COLOR[a.status] ?? "#6366f1", background: `${STATUS_COLOR[a.status] ?? "#6366f1"}15`, padding: "3px 8px", borderRadius: 6, textTransform: "uppercase" }}>
                  {a.status}
                </span>
              </div>
            ))}
        </div>
      )}

      {/* New appointment modal */}
      {modal && (
        <div style={{ position: "fixed", inset: 0, background: "rgba(0,0,0,0.8)", zIndex: 50, display: "flex", alignItems: "center", justifyContent: "center", padding: 20 }}>
          <div style={{ background: "#0d0d0d", border: "1px solid #1a1a1a", borderRadius: 16, padding: 28, width: "100%", maxWidth: 440 }}>
            <div style={{ display: "flex", justifyContent: "space-between", marginBottom: 20 }}>
              <h3 style={{ margin: 0, fontSize: 16, fontWeight: 800 }}>New {apptLabel}</h3>
              <button onClick={() => setModal(false)} style={{ background: "none", border: "none", color: "#555", cursor: "pointer" }}><X size={18} /></button>
            </div>
            {(["customer_name", "customer_phone", "service", "date", "time", "notes"] as const).map(field => (
              <div key={field} style={{ marginBottom: 14 }}>
                <label style={{ fontSize: 11, color: "#555", fontWeight: 600, textTransform: "uppercase", letterSpacing: 0.5, display: "block", marginBottom: 5 }}>
                  {field === "customer_name" ? "Customer Name *" : field === "customer_phone" ? "Phone" : field === "service" ? `${apptLabel} / Service` : field === "date" ? "Date *" : field === "time" ? "Time" : "Notes"}
                </label>
                <input
                  type={field === "date" ? "date" : field === "time" ? "time" : "text"}
                  value={form[field]}
                  onChange={e => setForm(f => ({ ...f, [field]: e.target.value }))}
                  style={{ width: "100%", background: "#111", border: "1px solid #1a1a1a", borderRadius: 8, padding: "9px 12px", color: "#fff", fontSize: 13, boxSizing: "border-box" }}
                />
              </div>
            ))}
            <div style={{ display: "flex", gap: 10, marginTop: 20 }}>
              <button onClick={() => setModal(false)} style={{ flex: 1, background: "none", border: "1px solid #1a1a1a", borderRadius: 8, padding: "10px", color: "#555", cursor: "pointer", fontSize: 13 }}>Cancel</button>
              <button onClick={save} disabled={saving || !form.customer_name || !form.date} style={{ flex: 1, background: color, border: "none", borderRadius: 8, padding: "10px", color: "#fff", cursor: "pointer", fontSize: 13, fontWeight: 600, opacity: saving ? 0.6 : 1 }}>
                {saving ? "Saving..." : `Book ${apptLabel}`}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  )
}
