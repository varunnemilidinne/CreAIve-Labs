"use client"

import { useEffect, useState } from "react"
import { supabase } from "@/lib/supabase"
import { X, Phone, Ban, ChevronRight, Star, ChevronLeft, Trash2, Pencil, Sparkles, CalendarCheck } from "lucide-react"

const BLUE = "#0ea5e9"
const BLUE_DARK = "#0c1a2e"

interface Appointment {
  id: string
  patient_name: string
  patient_phone: string
  patient_dob?: string | null
  service_type: string
  doctor_id?: string | null
  doctor_name?: string | null
  requested_date: string
  requested_time: string
  notes?: string | null
  room?: string | null
  insurance_provider?: string | null
  status: string
  created_at: string
}

const SERVICE_PRICE: Record<string, number> = {
  "consultation": 150, "checkup": 100, "annual checkup": 100, "vaccination": 75,
  "blood test": 80, "follow-up": 80, "physical exam": 120, "urgent care": 200,
  "lab work": 90,
}

function estimatePrice(service: string): number {
  if (!service) return 0
  const s = service.toLowerCase()
  for (const [key, val] of Object.entries(SERVICE_PRICE)) {
    if (s.includes(key)) return val
  }
  return 100
}

function parseApptDate(dateStr: string): Date | null {
  if (!dateStr) return null
  if (/^\d{4}-\d{2}-\d{2}$/.test(dateStr)) {
    const [y, m, day] = dateStr.split("-").map(Number)
    return new Date(y, m - 1, day)
  }
  const d = new Date(dateStr)
  if (!isNaN(d.getTime())) return d
  const days = ["sunday","monday","tuesday","wednesday","thursday","friday","saturday"]
  const lower = dateStr.toLowerCase().trim()
  if (lower === "today") return new Date()
  if (lower === "tomorrow") { const t = new Date(); t.setDate(t.getDate() + 1); return t }
  const idx = days.indexOf(lower)
  if (idx >= 0) {
    const today = new Date()
    const diff = (idx - today.getDay() + 7) % 7
    const result = new Date(today)
    result.setDate(today.getDate() + (diff === 0 ? 7 : diff))
    return result
  }
  return null
}

function isSameDay(a: Date, b: Date) {
  return a.getFullYear() === b.getFullYear() && a.getMonth() === b.getMonth() && a.getDate() === b.getDate()
}
function isToday(dateStr: string) { const d = parseApptDate(dateStr); return d ? isSameDay(d, new Date()) : false }
function isTomorrow(dateStr: string) { const d = parseApptDate(dateStr); if (!d) return false; const t = new Date(); t.setDate(t.getDate() + 1); return isSameDay(d, t) }
function isThisWeek(dateStr: string) {
  const d = parseApptDate(dateStr); if (!d) return false
  const t = new Date(); const weekEnd = new Date(t); weekEnd.setDate(t.getDate() + 7)
  return d >= t && d <= weekEnd
}
function formatDateLabel(dateStr: string) {
  if (isToday(dateStr)) return "Today"
  if (isTomorrow(dateStr)) return "Tomorrow"
  const d = parseApptDate(dateStr)
  if (d) return d.toLocaleDateString("en-US", { weekday: "long", month: "short", day: "numeric" })
  return dateStr
}

function playAlert() {
  try {
    const ctx = new AudioContext()
    const o = ctx.createOscillator(); const g = ctx.createGain()
    o.connect(g); g.connect(ctx.destination)
    o.frequency.setValueAtTime(528, ctx.currentTime)
    o.frequency.setValueAtTime(660, ctx.currentTime + 0.2)
    g.gain.setValueAtTime(0.25, ctx.currentTime)
    g.gain.exponentialRampToValueAtTime(0.001, ctx.currentTime + 0.6)
    o.start(ctx.currentTime); o.stop(ctx.currentTime + 0.6)
  } catch {}
}

const SERVICES = ["Consultation", "Annual Checkup", "Vaccination", "Blood Test", "Follow-up", "Physical Exam", "Urgent Care", "Lab Work"]
const STATUSES = ["new", "confirmed", "in-progress", "completed", "cancelled", "no-show"]

const STATUS_COLOR: Record<string, string> = {
  new: "#e05555", confirmed: BLUE, "in-progress": "#e07030",
  completed: "#50c8a0", cancelled: "#555", "no-show": "#888",
}

interface Doctor { id: string; name: string }

export default function ClinicAppointments() {
  const [appointments, setAppointments] = useState<Appointment[]>([])
  const [doctors, setDoctors] = useState<Doctor[]>([])
  const [clinicTenantId, setClinicTenantId] = useState("")
  const [linkCopied, setLinkCopied] = useState(false)
  const [tab, setTab] = useState<"today" | "upcoming" | "calendar" | "board" | "sales">("today")
  const [selected, setSelected] = useState<Appointment | null>(null)
  const [loading, setLoading] = useState(true)
  const [showAdd, setShowAdd] = useState(false)
  const [addForm, setAddForm] = useState({
    patient_name: "", patient_phone: "", patient_dob: "", service_type: "",
    doctor_id: "", requested_date: "", requested_time: "", notes: "", room: "", insurance_provider: "",
  })
  const [addSaving, setAddSaving] = useState(false)
  const [addError, setAddError] = useState<string | null>(null)
  const [calendarOffset, setCalendarOffset] = useState(0)
  const [toast, setToast] = useState<{ msg: string; ok: boolean } | null>(null)

  useEffect(() => {
    supabase.auth.getUser().then(async ({ data }) => {
      if (data.user) {
        const { data: prof } = await supabase.from("profiles").select("tenant_id").eq("id", data.user.id).single()
        if (prof?.tenant_id) setClinicTenantId(prof.tenant_id)
      }
    })

    supabase.auth.getSession().then(({ data: { session } }) => {
      const tok = session?.access_token ?? ""
      Promise.all([
        fetch("/api/clinic/appointments", { headers: { "Authorization": `Bearer ${tok}` } }).then(r => r.json()),
        fetch("/api/crew?role=clinic_staff", { headers: { "authorization": `Bearer ${tok}` } }).then(r => r.json()),
      ]).then(([apptData, staffData]) => {
        setAppointments(apptData.appointments ?? [])
        setDoctors((staffData.crew ?? []).map((c: any) => ({ id: c.id, name: c.name })))
        setLoading(false)
      })
    })

    const channel = supabase.channel("clinic-appts-page")
      .on("postgres_changes", { event: "INSERT", schema: "public", table: "clinic_appointments" }, (payload) => {
        setAppointments(prev => [payload.new as Appointment, ...prev])
        playAlert()
      })
      .on("postgres_changes", { event: "UPDATE", schema: "public", table: "clinic_appointments" }, (payload) => {
        setAppointments(prev => prev.map(a => a.id === payload.new.id ? payload.new as Appointment : a))
        setSelected(prev => prev?.id === payload.new.id ? payload.new as Appointment : prev)
      })
      .subscribe()

    return () => { supabase.removeChannel(channel) }
  }, [])

  async function addManualAppointment(e: React.FormEvent) {
    e.preventDefault()
    setAddError(null)
    setAddSaving(true)
    const { data: { session } } = await supabase.auth.getSession()
    const tok = session?.access_token ?? ""
    const doctor = doctors.find(d => d.id === addForm.doctor_id)
    const res = await fetch("/api/clinic/appointments", {
      method: "POST",
      headers: { "Content-Type": "application/json", "Authorization": `Bearer ${tok}` },
      body: JSON.stringify({
        patient_name: addForm.patient_name || null,
        patient_phone: addForm.patient_phone || "Walk-in",
        patient_dob: addForm.patient_dob || null,
        service_type: addForm.service_type || null,
        doctor_id: addForm.doctor_id || null,
        doctor_name: doctor?.name || null,
        requested_date: addForm.requested_date || null,
        requested_time: addForm.requested_time || null,
        notes: addForm.notes || null,
        room: addForm.room || null,
        insurance_provider: addForm.insurance_provider || null,
        status: "new",
      }),
    })
    const saved = await res.json()
    if (saved.appointment) {
      setAppointments(prev => [saved.appointment, ...prev])
      if (isToday(saved.appointment.requested_date)) setTab("today")
      else setTab("upcoming")
    }
    setAddForm({ patient_name: "", patient_phone: "", patient_dob: "", service_type: "", doctor_id: "", requested_date: "", requested_time: "", notes: "", room: "", insurance_provider: "" })
    setAddError(null)
    setShowAdd(false)
    setAddSaving(false)
  }

  async function deleteAppt(id: string) {
    setAppointments(prev => prev.filter(a => a.id !== id))
    setSelected(null)
    await supabase.from("clinic_appointments").delete().eq("id", id)
  }

  async function updateAppt(id: string, patch: Partial<Appointment>) {
    setAppointments(prev => prev.map(a => a.id === id ? { ...a, ...patch } : a))
    setSelected(prev => prev?.id === id ? { ...prev, ...patch } : prev)
    await supabase.from("clinic_appointments").update(patch).eq("id", id)
  }

  async function updateStatus(id: string, status: string) {
    setAppointments(prev => prev.map(a => a.id === id ? { ...a, status } : a))
    setSelected(prev => prev?.id === id ? { ...prev, status } : prev)
    const { data: { session } } = await supabase.auth.getSession()
    await fetch("/api/clinic/update-status", {
      method: "POST",
      headers: { "Content-Type": "application/json", "Authorization": `Bearer ${session?.access_token ?? ""}` },
      body: JSON.stringify({ appointmentId: id, status }),
    })
  }

  const todayAppts = appointments.filter(a => isToday(a.requested_date) && a.status !== "cancelled")
  const upcomingAppts = appointments.filter(a => !isToday(a.requested_date) && isThisWeek(a.requested_date) && a.status !== "cancelled" && a.status !== "completed")
  const unconfirmed = appointments.filter(a => a.status === "new")
  const todayRevenue = todayAppts.reduce((sum, a) => sum + estimatePrice(a.service_type), 0)
  const todayConfirmed = todayAppts.filter(a => a.status === "confirmed").length
  const todayCompleted = todayAppts.filter(a => a.status === "completed").length

  const upcomingGroups: Record<string, Appointment[]> = {}
  upcomingAppts.forEach(a => {
    const label = formatDateLabel(a.requested_date)
    if (!upcomingGroups[label]) upcomingGroups[label] = []
    upcomingGroups[label].push(a)
  })

  const calendarStart = new Date()
  calendarStart.setDate(calendarStart.getDate() + calendarOffset * 7)
  calendarStart.setDate(calendarStart.getDate() - calendarStart.getDay())
  const calendarDays = Array.from({ length: 7 }, (_, i) => {
    const d = new Date(calendarStart)
    d.setDate(calendarStart.getDate() + i)
    return d
  })

  const today = new Date().toLocaleDateString("en-US", { weekday: "long", month: "long", day: "numeric" })

  const inputStyle: React.CSSProperties = { background: "#111", border: "1px solid #222", borderRadius: 8, padding: "8px 12px", color: "#fff", fontSize: 13, width: "100%", outline: "none", boxSizing: "border-box" }

  if (loading) return (
    <div style={{ display: "flex", alignItems: "center", justifyContent: "center", height: 256 }}>
      <div style={{ width: 24, height: 24, border: `2px solid ${BLUE}`, borderTopColor: "transparent", borderRadius: "50%", animation: "spin 0.8s linear infinite" }} />
      <style>{`@keyframes spin { to { transform: rotate(360deg); } }`}</style>
    </div>
  )

  return (
    <div style={{ padding: "16px", maxWidth: 1200 }}>
      {toast && (
        <div style={{ position: "fixed", top: 20, right: 20, zIndex: 50, display: "flex", alignItems: "center", gap: 12, padding: "12px 16px", borderRadius: 12, border: `1px solid ${toast.ok ? "#50c8a040" : "#333"}`, background: toast.ok ? "#0a2a1a" : "#111", fontSize: 13, fontWeight: 600, color: toast.ok ? "#50c8a0" : "#ccc" }}>
          <span>{toast.ok ? "" : "!"}</span>
          <span>{toast.msg}</span>
          <button onClick={() => setToast(null)} style={{ background: "none", border: "none", color: "#555", cursor: "pointer", marginLeft: 8 }}><X size={14} /></button>
        </div>
      )}

      <div style={{ display: "flex", alignItems: "flex-start", justifyContent: "space-between", marginBottom: 24 }}>
        <div>
          <p style={{ fontSize: 11, color: "#555", fontWeight: 600, textTransform: "uppercase", letterSpacing: 1, marginBottom: 4 }}>{today}</p>
          <h1 style={{ fontSize: 22, fontWeight: 900, color: "#fff" }}>Appointments</h1>
        </div>
        <div style={{ display: "flex", gap: 8 }}>
          {clinicTenantId && (
            <button onClick={() => { navigator.clipboard.writeText(`${window.location.origin}/book/${clinicTenantId}`); setLinkCopied(true); setTimeout(() => setLinkCopied(false), 2000) }}
              style={{ background: linkCopied ? "#1a3a1a" : "#111", border: `1px solid ${linkCopied ? "#50c8a0" : "#333"}`, borderRadius: 10, padding: "8px 12px", color: linkCopied ? "#50c8a0" : "#888", fontSize: 12, fontWeight: 700, cursor: "pointer" }}>
              {linkCopied ? " Copied!" : "Copy Booking Link"}
            </button>
          )}
          <button onClick={() => setShowAdd(!showAdd)}
            style={{ background: BLUE_DARK, border: `1px solid ${BLUE}`, borderRadius: 10, padding: "8px 16px", color: BLUE, fontSize: 13, fontWeight: 700, cursor: "pointer" }}>
            + Add Manually
          </button>
        </div>
      </div>

      {showAdd && (
        <form onSubmit={addManualAppointment} style={{ background: "#0c0c0c", border: "1px solid #1a1a1a", borderRadius: 16, padding: 20, marginBottom: 24 }}>
          <h3 style={{ color: "#fff", fontWeight: 700, fontSize: 14, marginBottom: 16 }}>New Appointment</h3>
          <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(200px, 1fr))", gap: 12, marginBottom: 12 }}>
            {[
              { label: "Patient Name", key: "patient_name", placeholder: "John Smith" },
              { label: "Phone", key: "patient_phone", placeholder: "+1..." },
              { label: "Date of Birth", key: "patient_dob", placeholder: "1990-01-15", type: "date" },
              { label: "Time", key: "requested_time", placeholder: "10:00 AM" },
              { label: "Room", key: "room", placeholder: "Room 2" },
              { label: "Insurance Provider", key: "insurance_provider", placeholder: "Blue Cross" },
            ].map(f => (
              <div key={f.key}>
                <div style={{ fontSize: 11, color: "#555", fontWeight: 700, textTransform: "uppercase", marginBottom: 5 }}>{f.label}</div>
                <input type={f.type ?? "text"} placeholder={f.placeholder} value={(addForm as any)[f.key]}
                  onChange={e => setAddForm(p => ({ ...p, [f.key]: e.target.value }))} style={inputStyle} />
              </div>
            ))}
          </div>
          <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 12, marginBottom: 12 }}>
            <div>
              <div style={{ fontSize: 11, color: "#555", fontWeight: 700, textTransform: "uppercase", marginBottom: 5 }}>Service</div>
              <select value={addForm.service_type} onChange={e => setAddForm(p => ({ ...p, service_type: e.target.value }))} style={inputStyle}>
                <option value="">Select service...</option>
                {SERVICES.map(s => <option key={s} value={s}>{s}</option>)}
              </select>
            </div>
            <div>
              <div style={{ fontSize: 11, color: "#555", fontWeight: 700, textTransform: "uppercase", marginBottom: 5 }}>Date</div>
              <input type="date" value={addForm.requested_date} onChange={e => setAddForm(p => ({ ...p, requested_date: e.target.value }))} style={inputStyle} />
            </div>
          </div>
          {doctors.length > 0 && (
            <div style={{ marginBottom: 12 }}>
              <div style={{ fontSize: 11, color: "#555", fontWeight: 700, textTransform: "uppercase", marginBottom: 8 }}>Doctor</div>
              <div style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
                <button type="button" onClick={() => setAddForm(p => ({ ...p, doctor_id: "" }))}
                  style={{ padding: "6px 14px", borderRadius: 8, border: `1px solid ${addForm.doctor_id === "" ? BLUE + "50" : "#222"}`, background: addForm.doctor_id === "" ? BLUE_DARK : "#111", color: addForm.doctor_id === "" ? BLUE : "#555", fontSize: 12, fontWeight: 600, cursor: "pointer" }}>
                  Any
                </button>
                {doctors.map(d => (
                  <button key={d.id} type="button" onClick={() => setAddForm(p => ({ ...p, doctor_id: d.id }))}
                    style={{ padding: "6px 14px", borderRadius: 8, border: `1px solid ${addForm.doctor_id === d.id ? BLUE + "50" : "#222"}`, background: addForm.doctor_id === d.id ? BLUE_DARK : "#111", color: addForm.doctor_id === d.id ? BLUE : "#555", fontSize: 12, fontWeight: 600, cursor: "pointer" }}>
                    {d.name}
                  </button>
                ))}
              </div>
            </div>
          )}
          <div style={{ marginBottom: 16 }}>
            <div style={{ fontSize: 11, color: "#555", fontWeight: 700, textTransform: "uppercase", marginBottom: 5 }}>Notes</div>
            <input placeholder="Symptoms, allergies, special notes..." value={addForm.notes} onChange={e => setAddForm(p => ({ ...p, notes: e.target.value }))} style={inputStyle} />
          </div>
          {addError && <div style={{ background: "#e0555515", border: "1px solid #e0555540", borderRadius: 10, padding: "10px 14px", color: "#e05555", fontSize: 13, marginBottom: 12 }}>{addError}</div>}
          <div style={{ display: "flex", gap: 10 }}>
            <button type="submit" disabled={addSaving}
              style={{ background: BLUE_DARK, border: `1px solid ${BLUE}`, borderRadius: 10, padding: "10px 20px", color: BLUE, fontSize: 13, fontWeight: 700, cursor: "pointer", opacity: addSaving ? 0.6 : 1 }}>
              {addSaving ? "Saving..." : "Save Appointment"}
            </button>
            <button type="button" onClick={() => { setShowAdd(false); setAddError(null) }}
              style={{ background: "#111", border: "1px solid #222", borderRadius: 10, padding: "10px 16px", color: "#666", fontSize: 13, cursor: "pointer" }}>
              Cancel
            </button>
          </div>
        </form>
      )}

      {tab !== "calendar" && tab !== "board" && (
        <div style={{ display: "grid", gridTemplateColumns: "repeat(4, 1fr)", gap: 10, marginBottom: 24 }}>
          {[
            { label: "Today's bookings",     value: todayAppts.length,                                                sub: `${todayConfirmed} confirmed · ${todayCompleted} done`, color: "#fff" },
            { label: "Est. revenue today",   value: `$${todayRevenue}`,                                              sub: "based on services",                                   color: "#50c8a0" },
            { label: "Needs confirmation",   value: unconfirmed.length,                                              sub: "review below",                                        color: unconfirmed.length > 0 ? BLUE : "#555" },
            { label: "This week",            value: upcomingAppts.length + todayAppts.length,                        sub: "total appointments",                                  color: "#4a9edd" },
          ].map(s => (
            <div key={s.label} style={{ background: "#0c0c0c", border: "1px solid #161616", borderRadius: 12, padding: 16 }}>
              <div style={{ fontSize: 22, fontWeight: 900, color: s.color, marginBottom: 4 }}>{s.value}</div>
              <div style={{ fontSize: 11, color: "#555", fontWeight: 600 }}>{s.label}</div>
              <div style={{ fontSize: 11, color: "#333", marginTop: 2 }}>{s.sub}</div>
            </div>
          ))}
        </div>
      )}

      {unconfirmed.length > 0 && (
        <div style={{ display: "flex", alignItems: "center", gap: 12, background: BLUE_DARK, border: `1px solid ${BLUE}40`, borderRadius: 12, padding: "12px 16px", marginBottom: 20 }}>
          <span style={{ width: 8, height: 8, borderRadius: "50%", background: BLUE, flexShrink: 0 }} />
          <span style={{ fontWeight: 600, fontSize: 13, color: BLUE }}>
            {unconfirmed.length} request{unconfirmed.length > 1 ? "s" : ""} waiting for confirmation
          </span>
          <button onClick={() => setTab("board")} style={{ marginLeft: "auto", background: "none", border: "none", color: BLUE + "aa", fontSize: 12, cursor: "pointer", display: "flex", alignItems: "center", gap: 4 }}>
            Review <ChevronRight size={14} />
          </button>
        </div>
      )}

      <div style={{ display: "flex", gap: 4, background: "rgba(255,255,255,0.03)", border: "1px solid #161616", borderRadius: 12, padding: 4, marginBottom: 24, overflowX: "auto", width: "fit-content" }}>
        {(["today", "upcoming", "calendar", "board", "sales"] as const).map(t => (
          <button key={t} onClick={() => setTab(t)}
            style={{ padding: "8px 16px", borderRadius: 9, border: "none", cursor: "pointer", fontSize: 13, fontWeight: 600, whiteSpace: "nowrap", background: tab === t ? "rgba(255,255,255,0.08)" : "transparent", color: tab === t ? "#fff" : "#555" }}>
            {t === "today" ? `Today (${todayAppts.length})` : t === "upcoming" ? `Upcoming (${upcomingAppts.length})` : t === "calendar" ? "Calendar" : t === "board" ? "Board" : "Sales"}
          </button>
        ))}
      </div>

      {tab === "today" && (
        <div>
          {todayAppts.length === 0 ? (
            <div style={{ background: "#0c0c0c", border: "1px solid #161616", borderRadius: 16, padding: 48, textAlign: "center" }}>
              <CalendarCheck size={32} style={{ color: "#222", margin: "0 auto 12px", display: "block" }} />
              <p style={{ color: "#555", fontWeight: 600 }}>No appointments scheduled for today</p>
              <p style={{ color: "#333", fontSize: 13, marginTop: 4 }}>New AI call appointments will appear here automatically</p>
            </div>
          ) : (
            <div style={{ display: "flex", flexDirection: "column", gap: 10 }}>
              {todayAppts.sort((a, b) => (a.requested_time || "").localeCompare(b.requested_time || ""))
                .map((appt, i) => (
                  <AppointmentCard key={appt.id} appt={appt} isNext={i === 0 && appt.status !== "completed"} onSelect={setSelected} onAction={updateStatus} />
                ))}
            </div>
          )}
        </div>
      )}

      {tab === "upcoming" && (
        <div style={{ display: "flex", flexDirection: "column", gap: 32 }}>
          {Object.keys(upcomingGroups).length === 0 ? (
            <div style={{ background: "#0c0c0c", border: "1px solid #161616", borderRadius: 16, padding: 48, textAlign: "center" }}>
              <CalendarCheck size={32} style={{ color: "#222", margin: "0 auto 12px", display: "block" }} />
              <p style={{ color: "#555", fontWeight: 600 }}>No upcoming appointments this week</p>
            </div>
          ) : (
            Object.entries(upcomingGroups).map(([label, appts]) => (
              <div key={label}>
                <div style={{ display: "flex", alignItems: "center", gap: 12, marginBottom: 12 }}>
                  <span style={{ fontSize: 13, fontWeight: 700, color: "#fff" }}>{label}</span>
                  <span style={{ fontSize: 11, color: "#555" }}>{appts.length} appointment{appts.length > 1 ? "s" : ""}</span>
                  <div style={{ flex: 1, height: 1, background: "rgba(255,255,255,0.05)" }} />
                </div>
                <div style={{ display: "flex", flexDirection: "column", gap: 10 }}>
                  {appts.sort((a, b) => (a.requested_time || "").localeCompare(b.requested_time || ""))
                    .map(appt => (
                      <AppointmentCard key={appt.id} appt={appt} isNext={false} onSelect={setSelected} onAction={updateStatus} />
                    ))}
                </div>
              </div>
            ))
          )}
        </div>
      )}

      {tab === "calendar" && (
        <div>
          <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", marginBottom: 20 }}>
            <button onClick={() => setCalendarOffset(p => p - 1)} style={{ padding: 8, borderRadius: 8, border: "1px solid #222", background: "#111", color: "#555", cursor: "pointer" }}>
              <ChevronLeft size={14} />
            </button>
            <span style={{ fontSize: 13, fontWeight: 600, color: "#fff" }}>
              {calendarDays[0].toLocaleDateString("en-US", { month: "long", day: "numeric" })} – {calendarDays[6].toLocaleDateString("en-US", { month: "long", day: "numeric", year: "numeric" })}
            </span>
            <button onClick={() => setCalendarOffset(p => p + 1)} style={{ padding: 8, borderRadius: 8, border: "1px solid #222", background: "#111", color: "#555", cursor: "pointer" }}>
              <ChevronRight size={14} />
            </button>
          </div>
          <div style={{ display: "grid", gridTemplateColumns: "repeat(7, 1fr)", gap: 6 }}>
            {calendarDays.map(day => {
              const dayAppts = appointments.filter(a => {
                if (a.status === "cancelled") return false
                const d = parseApptDate(a.requested_date)
                return d ? isSameDay(d, day) : false
              })
              const isCurrentDay = isSameDay(day, new Date())
              return (
                <div key={day.toISOString()} style={{ borderRadius: 10, border: `1px solid ${isCurrentDay ? BLUE + "50" : "rgba(255,255,255,0.06)"}`, background: isCurrentDay ? BLUE + "08" : "#0c0c0c", padding: "8px 6px", minHeight: 100 }}>
                  <div style={{ marginBottom: 6 }}>
                    <div style={{ fontSize: 9, fontWeight: 700, textTransform: "uppercase", color: isCurrentDay ? BLUE : "#555" }}>
                      {day.toLocaleDateString("en-US", { weekday: "short" })}
                    </div>
                    <div style={{ fontSize: 13, fontWeight: 900, color: isCurrentDay ? BLUE : "#aaa" }}>{day.getDate()}</div>
                  </div>
                  <div style={{ display: "flex", flexDirection: "column", gap: 3 }}>
                    {dayAppts.sort((a, b) => (a.requested_time || "").localeCompare(b.requested_time || "")).map(appt => (
                      <button key={appt.id} onClick={() => { setSelected(appt); setTab("board") }}
                        style={{ textAlign: "left", borderRadius: 4, padding: "3px 6px", background: BLUE + "18", border: `1px solid ${BLUE}30`, cursor: "pointer" }}>
                        <div style={{ fontSize: 9, fontWeight: 600, color: "#fff", overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>{appt.patient_name || "Patient"}</div>
                        <div style={{ fontSize: 8, color: "#555" }}>{appt.requested_time || "TBD"}</div>
                      </button>
                    ))}
                    {dayAppts.length === 0 && <p style={{ fontSize: 10, color: "#222", textAlign: "center", paddingTop: 8 }}>—</p>}
                  </div>
                </div>
              )
            })}
          </div>
        </div>
      )}

      {tab === "board" && (
        <div style={{ display: "grid", gridTemplateColumns: selected ? "1fr 360px" : "repeat(3, 1fr)", gap: 20 }}>
          {!selected && (["new", "confirmed", "completed"] as const).map(colId => {
            const colAppts = appointments.filter(a => a.status === colId)
            const colMeta = {
              new: { label: "Incoming", color: "#e05555", actionLabel: "Confirm", actionNext: "confirmed" },
              confirmed: { label: "Scheduled", color: BLUE, actionLabel: "Start", actionNext: "in-progress" },
              completed: { label: "Completed", color: "#50c8a0", actionLabel: "", actionNext: "" },
            }[colId]
            return (
              <div key={colId}>
                <div style={{ display: "flex", alignItems: "center", gap: 10, marginBottom: 16, paddingBottom: 12, borderBottom: "1px solid rgba(255,255,255,0.06)" }}>
                  <span style={{ width: 8, height: 8, borderRadius: "50%", background: colMeta.color }} />
                  <span style={{ fontSize: 13, fontWeight: 700, color: colMeta.color }}>{colMeta.label}</span>
                  <span style={{ marginLeft: "auto", fontSize: 11, fontWeight: 700, padding: "2px 8px", borderRadius: 20, background: "rgba(255,255,255,0.05)", color: "#555" }}>{colAppts.length}</span>
                </div>
                {colAppts.length === 0 ? (
                  <div style={{ borderRadius: 12, border: "1px solid rgba(255,255,255,0.04)", background: "rgba(255,255,255,0.02)", padding: 24, textAlign: "center" }}>
                    <p style={{ color: "#333", fontSize: 13 }}>Empty</p>
                  </div>
                ) : colAppts.map(appt => (
                  <div key={appt.id} onClick={() => setSelected(appt)} style={{ background: "#0c0c0c", border: "1px solid rgba(255,255,255,0.06)", borderRadius: 12, padding: 16, marginBottom: 10, cursor: "pointer" }}>
                    <div style={{ display: "flex", justifyContent: "space-between", alignItems: "flex-start", marginBottom: 6 }}>
                      <span style={{ color: "#fff", fontWeight: 700, fontSize: 14 }}>{appt.patient_name || "Patient"}</span>
                      <span style={{ color: "#555", fontSize: 11 }}>{new Date(appt.created_at).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" })}</span>
                    </div>
                    <p style={{ color: "#555", fontSize: 12, marginBottom: 4 }}>{appt.service_type || "TBD"}</p>
                    <p style={{ color: "#444", fontSize: 12, marginBottom: 12 }}>{appt.doctor_name || "Any doctor"}</p>
                    <div style={{ display: "flex", gap: 8 }} onClick={e => e.stopPropagation()}>
                      {colMeta.actionNext && (
                        <button onClick={() => updateStatus(appt.id, colMeta.actionNext)}
                          style={{ flex: 1, fontSize: 12, fontWeight: 600, padding: "6px 0", borderRadius: 8, border: "none", background: "#4a9edd", color: "#fff", cursor: "pointer" }}>
                          {colMeta.actionLabel}
                        </button>
                      )}
                      {!["cancelled", "completed"].includes(appt.status) && (
                        <button onClick={() => updateStatus(appt.id, "cancelled")} style={{ padding: "6px 10px", borderRadius: 8, border: "1px solid rgba(255,255,255,0.06)", background: "none", color: "#555", cursor: "pointer" }}>
                          <Ban size={13} />
                        </button>
                      )}
                    </div>
                  </div>
                ))}
              </div>
            )
          })}

          {selected && (
            <div style={{ display: "flex", flexDirection: "column", gap: 8, overflowY: "auto", maxHeight: "75vh", paddingRight: 4 }}>
              {appointments.filter(a => a.status !== "cancelled").map(appt => (
                <div key={appt.id} onClick={() => setSelected(appt)} style={{ borderRadius: 12, border: `1px solid ${selected.id === appt.id ? BLUE + "40" : "rgba(255,255,255,0.06)"}`, background: selected.id === appt.id ? BLUE + "08" : "#0c0c0c", padding: 14, cursor: "pointer", display: "flex", alignItems: "center", justifyContent: "space-between", gap: 10 }}>
                  <div style={{ minWidth: 0 }}>
                    <div style={{ color: "#fff", fontSize: 13, fontWeight: 600, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>{appt.patient_name || "Patient"}</div>
                    <div style={{ color: "#555", fontSize: 11 }}>{appt.service_type || "TBD"} · {appt.doctor_name || "Any"}</div>
                  </div>
                  <span style={{ background: (STATUS_COLOR[appt.status] ?? "#555") + "22", color: STATUS_COLOR[appt.status] ?? "#555", padding: "3px 10px", borderRadius: 20, fontSize: 11, fontWeight: 700, flexShrink: 0 }}>
                    {appt.status}
                  </span>
                </div>
              ))}
            </div>
          )}

          {selected && <DetailPanel appt={selected} doctors={doctors} onClose={() => setSelected(null)} onAction={updateStatus} onDelete={deleteAppt} onUpdate={updateAppt} />}
        </div>
      )}

      {tab === "sales" && (() => {
        const completedToday = appointments.filter(a => a.status === "completed" && isToday(a.requested_date))
        const salesMap: Record<string, { count: number; revenue: number }> = {}
        completedToday.forEach(a => {
          const svc = a.service_type || "Other"
          const price = estimatePrice(svc)
          if (!salesMap[svc]) salesMap[svc] = { count: 0, revenue: 0 }
          salesMap[svc].count++
          salesMap[svc].revenue += price
        })
        const rows = Object.entries(salesMap).sort((a, b) => b[1].revenue - a[1].revenue)
        const totalRevenue = rows.reduce((s, [, v]) => s + v.revenue, 0)
        const totalCount = rows.reduce((s, [, v]) => s + v.count, 0)
        return (
          <div>
            <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", marginBottom: 16 }}>
              <h2 style={{ fontSize: 15, fontWeight: 700, color: "#fff" }}>Today's Sales</h2>
              <span style={{ fontSize: 12, color: "#555" }}>{new Date().toLocaleDateString("en-US", { weekday: "long", month: "long", day: "numeric" })}</span>
            </div>
            {rows.length === 0 ? (
              <div style={{ background: "#0c0c0c", border: "1px solid #161616", borderRadius: 12, padding: 40, textAlign: "center" }}>
                <div style={{ fontSize: 24, marginBottom: 8 }}>$0</div>
                <div style={{ fontSize: 13, color: "#555" }}>No completed appointments today yet</div>
              </div>
            ) : (
              <>
                <div style={{ background: "#0c0c0c", border: "1px solid #161616", borderRadius: 12, overflow: "hidden", marginBottom: 16 }}>
                  <div style={{ display: "grid", gridTemplateColumns: "1fr 80px 100px", padding: "10px 16px", borderBottom: "1px solid #161616" }}>
                    {["Service", "Qty", "Revenue"].map(h => <span key={h} style={{ fontSize: 10, color: "#444", fontWeight: 700, textTransform: "uppercase" }}>{h}</span>)}
                  </div>
                  {rows.map(([svc, { count, revenue }]) => (
                    <div key={svc} style={{ display: "grid", gridTemplateColumns: "1fr 80px 100px", padding: "12px 16px", borderBottom: "1px solid rgba(255,255,255,0.03)" }}>
                      <span style={{ fontSize: 13, color: "#fff", fontWeight: 500 }}>{svc}</span>
                      <span style={{ fontSize: 13, color: "#555", textAlign: "center" }}>{count}</span>
                      <span style={{ fontSize: 13, color: "#50c8a0", fontWeight: 700, textAlign: "right" }}>${revenue}</span>
                    </div>
                  ))}
                </div>
                <div style={{ borderRadius: 12, border: `1px solid ${BLUE}30`, background: BLUE + "08", padding: 16, display: "flex", alignItems: "center", justifyContent: "space-between" }}>
                  <div>
                    <div style={{ fontSize: 11, color: "#555", fontWeight: 600, textTransform: "uppercase", marginBottom: 4 }}>Total Today</div>
                    <div style={{ fontSize: 24, fontWeight: 900, color: BLUE }}>${totalRevenue}</div>
                  </div>
                  <div style={{ textAlign: "right" }}>
                    <div style={{ fontSize: 11, color: "#555", marginBottom: 4 }}>Appointments done</div>
                    <div style={{ fontSize: 24, fontWeight: 900, color: "#fff" }}>{totalCount}</div>
                  </div>
                </div>
              </>
            )}
          </div>
        )
      })()}

      {selected && tab !== "board" && (
        <div style={{ position: "fixed", inset: 0, background: "rgba(0,0,0,0.6)", zIndex: 40, display: "flex", justifyContent: "flex-end" }} onClick={() => setSelected(null)}>
          <div style={{ width: "100%", maxWidth: 380, height: "100%", background: "#0d0d0d", borderLeft: "1px solid rgba(255,255,255,0.08)", overflowY: "auto" }} onClick={e => e.stopPropagation()}>
            <DetailPanel appt={selected} doctors={doctors} onClose={() => setSelected(null)} onAction={updateStatus} onDelete={deleteAppt} onUpdate={updateAppt} />
          </div>
        </div>
      )}

      <style>{`@keyframes spin { to { transform: rotate(360deg); } }`}</style>
    </div>
  )
}

function AppointmentCard({ appt, isNext, onSelect, onAction }: {
  appt: Appointment; isNext: boolean
  onSelect: (a: Appointment) => void
  onAction: (id: string, status: string) => void
}) {
  const price = estimatePrice(appt.service_type)
  const actions: Record<string, { label: string; status: string }> = {
    new: { label: "Confirm", status: "confirmed" },
    confirmed: { label: "Start", status: "in-progress" },
    "in-progress": { label: "Mark Done", status: "completed" },
  }
  const action = actions[appt.status]

  return (
    <div style={{ background: "#0c0c0c", border: `1px solid ${isNext ? BLUE + "40" : "rgba(255,255,255,0.06)"}`, borderRadius: 16, padding: 20, cursor: "pointer", boxShadow: isNext ? `0 0 30px ${BLUE}10` : "none" }}
      onClick={() => onSelect(appt)}>
      <div style={{ display: "flex", alignItems: "flex-start", justifyContent: "space-between", gap: 16 }}>
        <div style={{ display: "flex", alignItems: "flex-start", gap: 16, minWidth: 0 }}>
          <div style={{ width: 56, textAlign: "center", flexShrink: 0 }}>
            {appt.requested_time ? (
              <div style={{ color: "#fff", fontWeight: 700, fontSize: 17, lineHeight: 1.2 }}>{appt.requested_time.replace(/:00$/, "")}</div>
            ) : (
              <div style={{ color: "#333", fontSize: 11, fontWeight: 500 }}>TBD</div>
            )}
          </div>
          <div style={{ width: 1, alignSelf: "stretch", background: isNext ? BLUE + "40" : "rgba(255,255,255,0.06)", flexShrink: 0 }} />
          <div style={{ minWidth: 0 }}>
            <div style={{ display: "flex", alignItems: "center", gap: 8, flexWrap: "wrap" }}>
              <span style={{ color: "#fff", fontWeight: 700, fontSize: 15 }}>{appt.patient_name || "Patient"}</span>
              {appt.room && <span style={{ fontSize: 11, color: "#555", background: "rgba(255,255,255,0.05)", padding: "2px 8px", borderRadius: 20 }}>{appt.room}</span>}
              {isNext && <span style={{ fontSize: 11, padding: "2px 8px", borderRadius: 20, fontWeight: 600, color: BLUE, background: BLUE + "15", border: `1px solid ${BLUE}30` }}>Next up</span>}
            </div>
            <div style={{ display: "flex", alignItems: "center", gap: 8, marginTop: 4, flexWrap: "wrap" }}>
              <span style={{ color: "#888", fontSize: 13 }}>{appt.service_type || "Service TBD"}</span>
              {price > 0 && <span style={{ color: "#50c8a0", fontSize: 12, fontWeight: 600 }}>~${price}</span>}
            </div>
            <div style={{ color: "#444", fontSize: 12, marginTop: 4 }}>
              {appt.doctor_name || "Any doctor"}
              {appt.patient_phone && ` · ${appt.patient_phone}`}
              {appt.insurance_provider && ` · ${appt.insurance_provider}`}
            </div>
          </div>
        </div>
        <div style={{ display: "flex", flexDirection: "column", alignItems: "flex-end", gap: 8, flexShrink: 0 }} onClick={e => e.stopPropagation()}>
          <span style={{ background: (STATUS_COLOR[appt.status] ?? "#555") + "22", color: STATUS_COLOR[appt.status] ?? "#555", padding: "3px 10px", borderRadius: 20, fontSize: 11, fontWeight: 700 }}>{appt.status}</span>
          <div style={{ display: "flex", gap: 6, marginTop: 4 }}>
            {appt.patient_phone && (
              <a href={`tel:${appt.patient_phone}`} style={{ padding: 8, borderRadius: 8, border: "1px solid rgba(255,255,255,0.08)", color: "#555", display: "flex" }}>
                <Phone size={13} />
              </a>
            )}
            {action && (
              <button onClick={() => onAction(appt.id, action.status)} style={{ padding: "6px 14px", borderRadius: 8, border: "none", background: "#4a9edd", color: "#fff", fontSize: 12, fontWeight: 600, cursor: "pointer" }}>
                {action.label}
              </button>
            )}
            {!["cancelled", "completed"].includes(appt.status) && (
              <button onClick={() => onAction(appt.id, "cancelled")} style={{ padding: 8, borderRadius: 8, border: "1px solid rgba(255,255,255,0.08)", background: "none", color: "#555", cursor: "pointer" }}>
                <Ban size={13} />
              </button>
            )}
          </div>
        </div>
      </div>
      {appt.notes && <div style={{ marginTop: 12, paddingTop: 12, borderTop: "1px solid rgba(255,255,255,0.04)", fontSize: 12, color: "#444", overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>{appt.notes}</div>}
    </div>
  )
}

function DetailPanel({ appt, doctors, onClose, onAction, onDelete, onUpdate }: {
  appt: Appointment; doctors: Doctor[]
  onClose: () => void
  onAction: (id: string, status: string) => void
  onDelete: (id: string) => void
  onUpdate: (id: string, patch: Partial<Appointment>) => void
}) {
  const [editing, setEditing] = useState(false)
  const [confirmDelete, setConfirmDelete] = useState(false)
  const [saving, setSaving] = useState(false)
  const [editForm, setEditForm] = useState({
    patient_name: appt.patient_name ?? "",
    patient_phone: appt.patient_phone ?? "",
    patient_dob: appt.patient_dob ?? "",
    service_type: appt.service_type ?? "",
    doctor_id: appt.doctor_id ?? "",
    doctor_name: appt.doctor_name ?? "",
    requested_date: appt.requested_date ?? "",
    requested_time: appt.requested_time ?? "",
    room: appt.room ?? "",
    insurance_provider: appt.insurance_provider ?? "",
    notes: appt.notes ?? "",
    status: appt.status,
  })

  const inputStyle: React.CSSProperties = { background: "#111", border: "1px solid rgba(255,255,255,0.08)", borderRadius: 8, padding: "8px 12px", color: "#fff", fontSize: 13, width: "100%", outline: "none", boxSizing: "border-box" }

  async function saveEdit() {
    setSaving(true)
    const doctor = doctors.find(d => d.id === editForm.doctor_id)
    await onUpdate(appt.id, {
      patient_name: editForm.patient_name || undefined,
      patient_phone: editForm.patient_phone || "",
      patient_dob: editForm.patient_dob || undefined,
      service_type: editForm.service_type || undefined,
      doctor_id: editForm.doctor_id || undefined,
      doctor_name: doctor?.name || editForm.doctor_name || undefined,
      requested_date: editForm.requested_date || undefined,
      requested_time: editForm.requested_time || undefined,
      room: editForm.room || undefined,
      insurance_provider: editForm.insurance_provider || undefined,
      notes: editForm.notes || undefined,
      status: editForm.status,
    } as Partial<Appointment>)
    setSaving(false)
    setEditing(false)
  }

  if (editing) return (
    <div style={{ padding: 24 }}>
      <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", marginBottom: 20 }}>
        <h3 style={{ color: "#fff", fontWeight: 700, fontSize: 15 }}>Edit Appointment</h3>
        <button onClick={() => setEditing(false)} style={{ background: "none", border: "none", color: "#555", cursor: "pointer" }}><X size={18} /></button>
      </div>
      <div style={{ display: "flex", flexDirection: "column", gap: 12 }}>
        {[
          { label: "Patient Name", key: "patient_name", placeholder: "John Smith" },
          { label: "Phone", key: "patient_phone", placeholder: "+1..." },
          { label: "Date of Birth", key: "patient_dob", type: "date" },
          { label: "Service", key: "service_type", placeholder: "Consultation" },
          { label: "Date", key: "requested_date", type: "date" },
          { label: "Time", key: "requested_time", placeholder: "10:00 AM" },
          { label: "Room", key: "room", placeholder: "Room 2" },
          { label: "Insurance", key: "insurance_provider", placeholder: "Blue Cross" },
        ].map(f => (
          <div key={f.key}>
            <div style={{ fontSize: 11, color: "#555", fontWeight: 700, textTransform: "uppercase", marginBottom: 5 }}>{f.label}</div>
            <input type={f.type ?? "text"} style={inputStyle} placeholder={(f as any).placeholder} value={(editForm as any)[f.key]} onChange={e => setEditForm(p => ({ ...p, [f.key]: e.target.value }))} />
          </div>
        ))}
        <div>
          <div style={{ fontSize: 11, color: "#555", fontWeight: 700, textTransform: "uppercase", marginBottom: 5 }}>Status</div>
          <select style={inputStyle} value={editForm.status} onChange={e => setEditForm(p => ({ ...p, status: e.target.value }))}>
            {STATUSES.map(s => <option key={s} value={s}>{s.charAt(0).toUpperCase() + s.slice(1)}</option>)}
          </select>
        </div>
        <div>
          <div style={{ fontSize: 11, color: "#555", fontWeight: 700, textTransform: "uppercase", marginBottom: 5 }}>Notes</div>
          <textarea style={{ ...inputStyle, resize: "none", height: 80 } as React.CSSProperties} value={editForm.notes} onChange={e => setEditForm(p => ({ ...p, notes: e.target.value }))} />
        </div>
      </div>
      <div style={{ display: "flex", gap: 10, marginTop: 20 }}>
        <button onClick={saveEdit} disabled={saving}
          style={{ flex: 1, background: BLUE_DARK, border: `1px solid ${BLUE}`, borderRadius: 10, padding: "10px 0", color: BLUE, fontSize: 13, fontWeight: 700, cursor: "pointer", opacity: saving ? 0.6 : 1 }}>
          {saving ? "Saving..." : "Save Changes"}
        </button>
        <button onClick={() => setEditing(false)} style={{ background: "#111", border: "1px solid #222", borderRadius: 10, padding: "10px 16px", color: "#666", fontSize: 13, cursor: "pointer" }}>
          Cancel
        </button>
      </div>
    </div>
  )

  const price = estimatePrice(appt.service_type)

  return (
    <div style={{ padding: 24 }}>
      <div style={{ display: "flex", alignItems: "flex-start", justifyContent: "space-between", marginBottom: 24 }}>
        <div>
          <h2 style={{ color: "#fff", fontWeight: 700, fontSize: 17 }}>{appt.patient_name || "Patient"}</h2>
          <span style={{ display: "inline-block", marginTop: 4, background: (STATUS_COLOR[appt.status] ?? "#555") + "22", color: STATUS_COLOR[appt.status] ?? "#555", padding: "3px 10px", borderRadius: 20, fontSize: 11, fontWeight: 700 }}>{appt.status}</span>
        </div>
        <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
          <button onClick={() => setEditing(true)} style={{ padding: 6, borderRadius: 8, border: "1px solid rgba(255,255,255,0.08)", background: "none", color: "#555", cursor: "pointer" }}>
            <Pencil size={14} />
          </button>
          <button onClick={onClose} style={{ background: "none", border: "none", color: "#555", cursor: "pointer" }}><X size={18} /></button>
        </div>
      </div>

      {appt.patient_phone && (
        <a href={`tel:${appt.patient_phone}`} style={{ display: "flex", alignItems: "center", gap: 12, background: "rgba(74,158,221,0.1)", border: "1px solid rgba(74,158,221,0.2)", borderRadius: 12, padding: "12px 16px", marginBottom: 20, textDecoration: "none" }}>
          <Phone size={15} style={{ color: "#4a9edd", flexShrink: 0 }} />
          <div>
            <div style={{ color: "#4a9edd", fontWeight: 600, fontSize: 13 }}>Call patient</div>
            <div style={{ color: "#555", fontSize: 11 }}>{appt.patient_phone}</div>
          </div>
        </a>
      )}

      <div style={{ borderTop: "1px solid rgba(255,255,255,0.05)" }}>
        {[
          { label: "Service", value: appt.service_type },
          { label: "Doctor", value: appt.doctor_name },
          { label: "Room", value: appt.room },
          { label: "Est. Price", value: price > 0 ? `~$${price}` : null },
          { label: "Date", value: appt.requested_date ? formatDateLabel(appt.requested_date) : null },
          { label: "Time", value: appt.requested_time },
          { label: "Date of Birth", value: appt.patient_dob },
          { label: "Insurance", value: appt.insurance_provider },
          { label: "Received", value: new Date(appt.created_at).toLocaleString() },
        ].filter(f => f.value).map(f => (
          <div key={f.label} style={{ display: "flex", justifyContent: "space-between", alignItems: "center", padding: "12px 0", borderBottom: "1px solid rgba(255,255,255,0.05)" }}>
            <span style={{ fontSize: 12, color: "#555", fontWeight: 500 }}>{f.label}</span>
            <span style={{ fontSize: 13, color: "#ddd", fontWeight: 500, textAlign: "right" }}>{f.value}</span>
          </div>
        ))}
      </div>

      {appt.notes && (
        <div style={{ marginTop: 16, borderRadius: 12, padding: 16, background: BLUE + "08", border: `1px solid ${BLUE}20` }}>
          <div style={{ fontSize: 11, fontWeight: 700, textTransform: "uppercase", letterSpacing: 0.5, marginBottom: 8, color: BLUE }}>Patient Notes</div>
          <p style={{ color: "#888", fontSize: 13, lineHeight: 1.6 }}>{appt.notes}</p>
        </div>
      )}

      <div style={{ display: "flex", flexDirection: "column", gap: 10, marginTop: 24 }}>
        {appt.status === "new" && (
          <button onClick={() => onAction(appt.id, "confirmed")} style={{ padding: "12px 0", borderRadius: 12, background: "rgba(74,158,221,0.2)", border: "1px solid rgba(74,158,221,0.3)", color: "#4a9edd", fontSize: 13, fontWeight: 600, cursor: "pointer" }}>
            Confirm Appointment
          </button>
        )}
        {appt.status === "confirmed" && (
          <button onClick={() => onAction(appt.id, "in-progress")} style={{ padding: "12px 0", borderRadius: 12, background: "rgba(224,112,48,0.2)", border: "1px solid rgba(224,112,48,0.3)", color: "#e07030", fontSize: 13, fontWeight: 600, cursor: "pointer" }}>
            Start Appointment
          </button>
        )}
        {appt.status === "in-progress" && (
          <button onClick={() => onAction(appt.id, "completed")} style={{ padding: "12px 0", borderRadius: 12, background: "rgba(80,200,160,0.2)", border: "1px solid rgba(80,200,160,0.3)", color: "#50c8a0", fontSize: 13, fontWeight: 600, cursor: "pointer" }}>
            Mark as Complete
          </button>
        )}
        {!["cancelled", "completed", "no-show"].includes(appt.status) && (
          <>
            <button onClick={() => onAction(appt.id, "no-show")} style={{ padding: "10px 0", borderRadius: 12, border: "1px solid rgba(255,255,255,0.08)", background: "none", color: "#666", fontSize: 13, cursor: "pointer" }}>
              Mark No-Show
            </button>
            <button onClick={() => onAction(appt.id, "cancelled")} style={{ padding: "10px 0", borderRadius: 12, border: "1px solid rgba(255,255,255,0.08)", background: "none", color: "#555", fontSize: 13, cursor: "pointer" }}>
              Cancel Appointment
            </button>
          </>
        )}
        <button onClick={() => setConfirmDelete(true)} style={{ padding: "10px 0", borderRadius: 12, border: "1px solid rgba(224,85,85,0.3)", background: "none", color: "rgba(224,85,85,0.6)", fontSize: 13, cursor: "pointer", display: "flex", alignItems: "center", justifyContent: "center", gap: 8 }}>
          <Trash2 size={14} /> Delete Appointment
        </button>
      </div>

      {confirmDelete && (
        <div style={{ position: "fixed", inset: 0, background: "rgba(0,0,0,0.7)", zIndex: 50, display: "flex", alignItems: "flex-start", justifyContent: "center", padding: "16px 16px", paddingTop: "calc(env(safe-area-inset-top) + 16px)", overflowY: "auto" }}>
          <div style={{ background: "#111", border: "1px solid rgba(255,255,255,0.1)", borderRadius: 16, padding: 24, maxWidth: 360, width: "100%" }}>
            <h3 style={{ color: "#fff", fontWeight: 700, fontSize: 15, marginBottom: 8 }}>Delete this appointment?</h3>
            <p style={{ color: "#555", fontSize: 13, marginBottom: 24 }}>
              {appt.patient_name || "This appointment"} on {appt.requested_date || "TBD"} will be permanently removed.
            </p>
            <div style={{ display: "flex", gap: 10 }}>
              <button onClick={() => { setConfirmDelete(false); onDelete(appt.id) }}
                style={{ flex: 1, padding: "10px 0", borderRadius: 12, background: "rgba(224,85,85,0.15)", border: "1px solid rgba(224,85,85,0.3)", color: "#e05555", fontSize: 13, fontWeight: 600, cursor: "pointer" }}>
                Yes, Delete
              </button>
              <button onClick={() => setConfirmDelete(false)}
                style={{ flex: 1, padding: "10px 0", borderRadius: 12, border: "1px solid rgba(255,255,255,0.08)", background: "none", color: "#888", fontSize: 13, cursor: "pointer" }}>
                Keep It
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  )
}
