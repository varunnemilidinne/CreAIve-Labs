"use client"

import { useEffect, useState } from "react"
import { supabase } from "@/lib/supabase"
import { X, Phone, CheckCircle2, CalendarCheck, Ban, ChevronRight, Star, ChevronLeft, Trash2, Pencil, Sparkles } from "lucide-react"

const PURPLE = "#9b6dca"
const PURPLE_DARK = "#1a0f2e"

interface Appointment {
  id: string; call_id?: string; customer_phone: string; customer_name: string
  service_type: string; therapist_id?: string | null; therapist_name?: string | null
  requested_date: string; requested_time: string; notes: string; status: string
  created_at: string; deposit_status?: string; deposit_amount?: number
  room?: string | null; duration?: number | null; price?: number | null
  customer_email?: string | null
}

const SERVICE_PRICE: Record<string, number> = {
  "swedish massage": 90, "deep tissue": 110, "hot stone": 130,
  "facial": 85, "manicure": 45, "pedicure": 55,
  "body scrub": 95, "waxing": 40,
}

function estimatePrice(service: string): number {
  if (!service) return 0
  const s = service.toLowerCase()
  for (const [key, val] of Object.entries(SERVICE_PRICE)) {
    if (s.includes(key)) return val
  }
  return 80
}

const STATUS_PILL: Record<string, string> = {
  new: "bg-purple-400/10 text-purple-400 border border-purple-400/20",
  confirmed: "bg-blue-400/10 text-blue-400 border border-blue-400/20",
  completed: "bg-emerald-400/10 text-emerald-400 border border-emerald-400/20",
  cancelled: "bg-zinc-700/30 text-zinc-500 border border-zinc-700/30",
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

interface Therapist { id: string; name: string }

export default function SpaAppointments() {
  const [appointments, setAppointments] = useState<Appointment[]>([])
  const [therapists, setTherapists] = useState<Therapist[]>([])
  const [spaTenantId, setSpaTenantId] = useState("")
  const [linkCopied, setLinkCopied] = useState(false)
  const [tab, setTab] = useState<"today" | "upcoming" | "calendar" | "board" | "sales">("today")
  const [selected, setSelected] = useState<Appointment | null>(null)
  const [loading, setLoading] = useState(true)
  const [showAdd, setShowAdd] = useState(false)
  const [addForm, setAddForm] = useState({ customer_name: "", customer_phone: "", customer_email: "", service_type: "", therapist_id: "", requested_date: "", requested_time: "", notes: "", room: "" })
  const [addSaving, setAddSaving] = useState(false)
  const [addError, setAddError] = useState<string | null>(null)
  const [calendarOffset, setCalendarOffset] = useState(0)
  const [toast, setToast] = useState<{ msg: string; ok: boolean } | null>(null)

  useEffect(() => {
    supabase.auth.getUser().then(async ({ data }) => {
      if (data.user) {
        const { data: prof } = await supabase.from("profiles").select("tenant_id").eq("id", data.user.id).single()
        if (prof?.tenant_id) setSpaTenantId(prof.tenant_id)
      }
    })

    supabase.auth.getSession().then(({ data: { session } }) => {
      const tok = session?.access_token ?? ""
      Promise.all([
        fetch("/api/spa/appointments", { headers: { "Authorization": `Bearer ${tok}` } }).then(r => r.json()),
        fetch("/api/crew?role=spa_staff", { headers: { "authorization": `Bearer ${tok}` } }).then(r => r.json()),
      ]).then(([apptData, staffData]) => {
        setAppointments(apptData.appointments ?? [])
        setTherapists((staffData.crew ?? []).map((c: any) => ({ id: c.id, name: c.name })))
        setLoading(false)
      })
    })

    const channel = supabase.channel("spa-appts")
      .on("postgres_changes", { event: "INSERT", schema: "public", table: "spa_appointments" }, (payload) => {
        setAppointments(prev => [payload.new as Appointment, ...prev])
        playAlert()
      })
      .on("postgres_changes", { event: "UPDATE", schema: "public", table: "spa_appointments" }, (payload) => {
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
    const therapist = therapists.find(t => t.id === addForm.therapist_id)
    const res = await fetch("/api/spa/appointments", {
      method: "POST",
      headers: { "Content-Type": "application/json", "Authorization": `Bearer ${tok}` },
      body: JSON.stringify({
        customer_name: addForm.customer_name || null,
        customer_phone: addForm.customer_phone || "Walk-in",
        customer_email: addForm.customer_email || null,
        service_type: addForm.service_type || null,
        therapist_id: addForm.therapist_id || null,
        therapist_name: therapist?.name || null,
        requested_date: addForm.requested_date || null,
        requested_time: addForm.requested_time || null,
        notes: addForm.notes || null,
        room: addForm.room || null,
        status: "new",
      }),
    })
    const saved = await res.json()
    if (saved.appointment) {
      setAppointments(prev => [saved.appointment, ...prev])
      if (isToday(saved.appointment.requested_date)) setTab("today")
      else setTab("upcoming")
    }
    setAddForm({ customer_name: "", customer_phone: "", customer_email: "", service_type: "", therapist_id: "", requested_date: "", requested_time: "", notes: "", room: "" })
    setAddError(null)
    setShowAdd(false)
    setAddSaving(false)
  }

  async function deleteAppt(id: string) {
    setAppointments(prev => prev.filter(a => a.id !== id))
    setSelected(null)
    await supabase.from("spa_appointments").delete().eq("id", id)
  }

  async function updateAppt(id: string, patch: Partial<Appointment>) {
    setAppointments(prev => prev.map(a => a.id === id ? { ...a, ...patch } : a))
    setSelected(prev => prev?.id === id ? { ...prev, ...patch } : prev)
    await supabase.from("spa_appointments").update(patch).eq("id", id)
  }

  async function updateStatus(id: string, status: string) {
    setAppointments(prev => prev.map(a => a.id === id ? { ...a, status } : a))
    setSelected(prev => prev?.id === id ? { ...prev, status } : prev)
    const { data: { session } } = await supabase.auth.getSession()
    await fetch("/api/spa/update-status", {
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

  if (loading) return (
    <div className="flex items-center justify-center h-64">
      <div style={{ width: 24, height: 24, border: `2px solid ${PURPLE}`, borderTopColor: "transparent", borderRadius: "50%", animation: "spin 0.8s linear infinite" }} />
    </div>
  )

  return (
    <div className="p-3 sm:p-6 max-w-6xl">
      {toast && (
        <div className={`fixed top-5 right-5 z-50 flex items-center gap-3 px-4 py-3 rounded-xl border text-sm font-semibold shadow-xl ${toast.ok ? "bg-emerald-950 border-emerald-500/40 text-emerald-300" : "bg-zinc-900 border-white/15 text-zinc-300"}`}>
          <span>{toast.ok ? "" : "!"}</span>
          <span>{toast.msg}</span>
          <button onClick={() => setToast(null)} className="ml-2 text-zinc-500 hover:text-white"><X className="h-4 w-4" /></button>
        </div>
      )}

      <div className="flex items-start justify-between mb-6">
        <div>
          <p className="text-xs text-zinc-600 font-medium uppercase tracking-widest mb-1">{today}</p>
          <h1 className="text-2xl font-extrabold text-white">Appointments</h1>
        </div>
        <div style={{ display: "flex", gap: 8 }}>
          {spaTenantId && (
            <button onClick={() => { navigator.clipboard.writeText(`${window.location.origin}/book/${spaTenantId}`); setLinkCopied(true); setTimeout(() => setLinkCopied(false), 2000) }}
              style={{ background: linkCopied ? "#1a3a1a" : "#111", border: `1px solid ${linkCopied ? "#50c8a0" : "#333"}`, borderRadius: 10, padding: "8px 12px", color: linkCopied ? "#50c8a0" : "#888", fontSize: 12, fontWeight: 700, cursor: "pointer" }}>
              {linkCopied ? " Copied!" : "Copy Booking Link"}
            </button>
          )}
          <button onClick={() => setShowAdd(!showAdd)}
            style={{ background: PURPLE_DARK, border: `1px solid ${PURPLE}`, borderRadius: 10, padding: "8px 16px", color: PURPLE, fontSize: 13, fontWeight: 700, cursor: "pointer" }}>
            + Add Manually
          </button>
        </div>
      </div>

      {showAdd && (
        <form onSubmit={addManualAppointment} className="rounded-2xl border border-white/8 bg-[#0c0c0c] p-5 mb-6">
          <h3 className="text-white font-bold text-sm mb-4">New Appointment</h3>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 mb-3">
            {[
              { label: "Guest Name", key: "customer_name", placeholder: "Jane Smith" },
              { label: "Phone", key: "customer_phone", placeholder: "+1..." },
              { label: "Email", key: "customer_email", placeholder: "jane@email.com" },
              { label: "Service", key: "service_type", placeholder: "Swedish Massage" },
              { label: "Time", key: "requested_time", placeholder: "2:00 PM" },
              { label: "Room", key: "room", placeholder: "Room 1" },
            ].map(f => (
              <div key={f.key}>
                <label className="text-xs text-zinc-500 font-semibold block mb-1">{f.label}</label>
                <input
                  className="w-full bg-[#111] border border-white/8 rounded-lg px-3 py-2 text-white text-sm outline-none"
                  placeholder={f.placeholder}
                  value={(addForm as any)[f.key]}
                  onChange={e => setAddForm(p => ({ ...p, [f.key]: e.target.value }))}
                />
              </div>
            ))}
          </div>
          <div className="mb-3">
            <label className="text-xs text-zinc-500 font-semibold block mb-1">Therapist</label>
            <div className="flex gap-2 flex-wrap">
              <button type="button" onClick={() => setAddForm(p => ({ ...p, therapist_id: "" }))}
                className={`px-3 py-1.5 rounded-lg border text-xs font-semibold ${addForm.therapist_id === "" ? "border-purple-400/30 text-purple-400" : "border-white/8 text-zinc-500"}`}
                style={addForm.therapist_id === "" ? { background: PURPLE_DARK } : {}}>
                Any
              </button>
              {therapists.map(t => (
                <button key={t.id} type="button" onClick={() => setAddForm(p => ({ ...p, therapist_id: t.id }))}
                  className={`px-3 py-1.5 rounded-lg border text-xs font-semibold ${addForm.therapist_id === t.id ? "border-purple-400/30 text-purple-400" : "border-white/8 text-zinc-500"}`}
                  style={addForm.therapist_id === t.id ? { background: PURPLE_DARK } : {}}>
                  {t.name}
                </button>
              ))}
            </div>
          </div>
          <div className="mb-3">
            <label className="text-xs text-zinc-500 font-semibold block mb-1">Date</label>
            <input type="date"
              className="bg-[#111] border border-white/8 rounded-lg px-3 py-2 text-white text-sm outline-none"
              value={addForm.requested_date}
              onChange={e => setAddForm(p => ({ ...p, requested_date: e.target.value }))}
            />
          </div>
          <div className="mb-4">
            <label className="text-xs text-zinc-500 font-semibold block mb-1">Notes</label>
            <input
              className="w-full bg-[#111] border border-white/8 rounded-lg px-3 py-2 text-white text-sm outline-none"
              placeholder="Preferences, allergies, special requests..."
              value={addForm.notes}
              onChange={e => setAddForm(p => ({ ...p, notes: e.target.value }))}
            />
          </div>
          {addError && (
            <div className="flex items-start gap-2 bg-red-500/10 border border-red-500/30 rounded-xl px-4 py-3 text-sm text-red-400 mb-3">
              <span>{addError}</span>
            </div>
          )}
          <div className="flex gap-3">
            <button type="submit" disabled={addSaving}
              style={{ background: PURPLE_DARK, border: `1px solid ${PURPLE}`, borderRadius: 10, padding: "10px 20px", color: PURPLE, fontSize: 13, fontWeight: 700, cursor: "pointer", opacity: addSaving ? 0.6 : 1 }}>
              {addSaving ? "Saving..." : "Save Appointment"}
            </button>
            <button type="button" onClick={() => { setShowAdd(false); setAddError(null) }}
              className="px-4 py-2 rounded-xl border border-white/8 text-zinc-500 text-sm hover:text-white">
              Cancel
            </button>
          </div>
        </form>
      )}

      <div className={`grid grid-cols-2 sm:grid-cols-4 gap-3 mb-6 ${tab === "calendar" || tab === "board" ? "hidden" : ""}`}>
        {[
          { label: "Today's bookings", value: todayAppts.length, sub: `${todayConfirmed} confirmed · ${todayCompleted} done`, color: "text-white" },
          { label: "Est. revenue today", value: `$${todayRevenue}`, sub: "based on services", color: "text-emerald-400" },
          { label: "Needs confirmation", value: unconfirmed.length, sub: "review below", color: unconfirmed.length > 0 ? "text-purple-400" : "text-zinc-500" },
          { label: "This week", value: upcomingAppts.length + todayAppts.length, sub: "total appointments", color: "text-blue-400" },
        ].map(s => (
          <div key={s.label} className="rounded-xl border border-white/6 bg-[#0c0c0c] p-4">
            <div className={`text-2xl font-extrabold mb-1 ${s.color}`}>{s.value}</div>
            <div className="text-xs text-zinc-500 font-medium">{s.label}</div>
            <div className="text-xs text-zinc-700 mt-0.5">{s.sub}</div>
          </div>
        ))}
      </div>

      {unconfirmed.length > 0 && (
        <div className="flex items-center gap-3 rounded-xl px-4 py-3 mb-5"
          style={{ background: PURPLE_DARK, border: `1px solid ${PURPLE}40` }}>
          <span className="w-2 h-2 rounded-full flex-shrink-0 animate-pulse" style={{ background: PURPLE }} />
          <span className="font-semibold text-sm" style={{ color: PURPLE }}>
            {unconfirmed.length} request{unconfirmed.length > 1 ? "s" : ""} waiting for confirmation
          </span>
          <button onClick={() => setTab("board")} className="ml-auto text-xs flex items-center gap-1" style={{ color: PURPLE + "aa" }}>
            Review <ChevronRight className="h-3.5 w-3.5" />
          </button>
        </div>
      )}

      <div className="flex gap-1 mb-6 bg-white/[0.03] border border-white/6 rounded-xl p-1 overflow-x-auto w-full sm:w-fit">
        {(["today", "upcoming", "calendar", "board", "sales"] as const).map(t => (
          <button key={t} onClick={() => setTab(t)}
            className={`px-4 py-2 rounded-lg text-sm font-semibold capitalize whitespace-nowrap ${tab === t ? "bg-white/8 text-white" : "text-zinc-500 hover:text-zinc-300"}`}>
            {t === "today" ? `Today (${todayAppts.length})` : t === "upcoming" ? `Upcoming (${upcomingAppts.length})` : t === "calendar" ? "Calendar" : t === "board" ? "Board" : "Sales"}
          </button>
        ))}
      </div>

      {tab === "today" && (
        <div>
          {todayAppts.length === 0 ? (
            <div className="rounded-2xl border border-white/6 bg-[#0c0c0c] p-12 text-center">
              <Sparkles className="h-8 w-8 text-zinc-700 mx-auto mb-3" />
              <p className="text-zinc-500 font-medium">No appointments scheduled for today</p>
              <p className="text-zinc-700 text-sm mt-1">New AI call appointments will appear here automatically</p>
            </div>
          ) : (
            <div className="space-y-3">
              {todayAppts.sort((a, b) => (a.requested_time || "").localeCompare(b.requested_time || ""))
                .map((appt, i) => (
                  <AppointmentCard key={appt.id} appt={appt} isNext={i === 0 && appt.status !== "completed"} onSelect={setSelected} onAction={updateStatus} />
                ))}
            </div>
          )}
        </div>
      )}

      {tab === "upcoming" && (
        <div className="space-y-8">
          {Object.keys(upcomingGroups).length === 0 ? (
            <div className="rounded-2xl border border-white/6 bg-[#0c0c0c] p-12 text-center">
              <CalendarCheck className="h-8 w-8 text-zinc-700 mx-auto mb-3" />
              <p className="text-zinc-500 font-medium">No upcoming appointments this week</p>
            </div>
          ) : (
            Object.entries(upcomingGroups).map(([label, appts]) => (
              <div key={label}>
                <div className="flex items-center gap-3 mb-3">
                  <span className="text-sm font-bold text-white">{label}</span>
                  <span className="text-xs text-zinc-600">{appts.length} appointment{appts.length > 1 ? "s" : ""}</span>
                  <div className="flex-1 h-px bg-white/5" />
                </div>
                <div className="space-y-3">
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
          <div className="flex items-center justify-between mb-5">
            <button onClick={() => setCalendarOffset(p => p - 1)} className="p-2 rounded-lg border border-white/8 text-zinc-500 hover:text-white">
              <ChevronLeft className="h-4 w-4" />
            </button>
            <span className="text-sm font-semibold text-white">
              {calendarDays[0].toLocaleDateString("en-US", { month: "long", day: "numeric" })} – {calendarDays[6].toLocaleDateString("en-US", { month: "long", day: "numeric", year: "numeric" })}
            </span>
            <button onClick={() => setCalendarOffset(p => p + 1)} className="p-2 rounded-lg border border-white/8 text-zinc-500 hover:text-white">
              <ChevronRight className="h-4 w-4" />
            </button>
          </div>
          <div className="grid grid-cols-7 gap-0.5 sm:gap-2">
            {calendarDays.map(day => {
              const dayAppts = appointments.filter(a => {
                if (a.status === "cancelled") return false
                const d = parseApptDate(a.requested_date)
                return d ? isSameDay(d, day) : false
              })
              const isCurrentDay = isSameDay(day, new Date())
              return (
                <div key={day.toISOString()} className={`rounded-lg border p-1 sm:p-3 min-h-[90px] sm:min-h-[120px]`}
                  style={{ borderColor: isCurrentDay ? `${PURPLE}50` : "rgba(255,255,255,0.06)", background: isCurrentDay ? `${PURPLE}08` : "#0c0c0c" }}>
                  <div className="mb-1">
                    <div className="text-[9px] font-bold uppercase" style={{ color: isCurrentDay ? PURPLE : "#555" }}>
                      {day.toLocaleDateString("en-US", { weekday: "short" })}
                    </div>
                    <div className="text-sm font-extrabold" style={{ color: isCurrentDay ? PURPLE : "#aaa" }}>
                      {day.getDate()}
                    </div>
                  </div>
                  <div className="space-y-1.5">
                    {dayAppts.sort((a, b) => (a.requested_time || "").localeCompare(b.requested_time || "")).map(appt => (
                      <button key={appt.id} onClick={() => { setSelected(appt); setTab("board") }}
                        className="w-full text-left rounded px-1 py-1 hover:bg-white/[0.07]"
                        style={{ background: PURPLE + "15", border: `1px solid ${PURPLE}30` }}>
                        <div className="text-[9px] font-semibold text-white truncate">{appt.customer_name || "Guest"}</div>
                        <div className="text-[8px] text-zinc-500 truncate">{appt.requested_time || "TBD"}</div>
                      </button>
                    ))}
                    {dayAppts.length === 0 && <p className="text-[10px] text-zinc-800 text-center pt-2">—</p>}
                  </div>
                </div>
              )
            })}
          </div>
        </div>
      )}

      {tab === "board" && (
        <div className={`grid gap-5 ${selected ? "grid-cols-1 sm:grid-cols-[1fr_360px]" : "grid-cols-1 sm:grid-cols-3"}`}>
          {!selected && (["new", "confirmed", "completed"] as const).map(colId => {
            const colAppts = appointments.filter(a => a.status === colId)
            const colMeta = {
              new: { label: "Incoming", dot: "bg-purple-400", text: "text-purple-400", actionCls: "bg-blue-500/80 hover:bg-blue-500 text-white", actionLabel: "Confirm", actionNext: "confirmed" },
              confirmed: { label: "Scheduled", dot: "bg-blue-400", text: "text-blue-400", actionCls: "bg-emerald-500/80 hover:bg-emerald-500 text-white", actionLabel: "Complete", actionNext: "completed" },
              completed: { label: "Completed", dot: "bg-emerald-400", text: "text-emerald-400", actionCls: "", actionLabel: "", actionNext: "" },
            }[colId]
            return (
              <div key={colId}>
                <div className="flex items-center gap-2.5 mb-4 pb-3 border-b border-white/6">
                  <span className={`w-2 h-2 rounded-full ${colMeta.dot}`} />
                  <span className={`text-sm font-bold ${colMeta.text}`}>{colMeta.label}</span>
                  <span className="ml-auto text-xs font-bold px-2 py-0.5 rounded-full bg-white/5 text-zinc-400">{colAppts.length}</span>
                </div>
                {colAppts.length === 0 ? (
                  <div className="rounded-xl border border-white/4 bg-white/[0.02] p-6 text-center">
                    <p className="text-zinc-700 text-sm">Empty</p>
                  </div>
                ) : colAppts.map(appt => (
                  <div key={appt.id} onClick={() => setSelected(appt)}
                    className="rounded-xl border border-white/6 bg-[#0c0c0c] p-4 mb-3 cursor-pointer hover:border-white/12">
                    <div className="flex justify-between items-start mb-1.5">
                      <span className="text-white font-bold text-sm">{appt.customer_name || "Guest"}</span>
                      <span className="text-zinc-600 text-xs">{new Date(appt.created_at).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" })}</span>
                    </div>
                    <p className="text-zinc-400 text-xs mb-1">{appt.service_type || "TBD"}</p>
                    <p className="text-zinc-600 text-xs mb-3">{appt.therapist_name || "Any therapist"}</p>
                    <div className="flex gap-2" onClick={e => e.stopPropagation()}>
                      {colMeta.actionNext && (
                        <button onClick={() => updateStatus(appt.id, colMeta.actionNext)}
                          className={`flex-1 text-xs font-semibold py-1.5 rounded-lg ${colMeta.actionCls}`}>
                          {colMeta.actionLabel}
                        </button>
                      )}
                      {!["cancelled","completed"].includes(appt.status) && (
                        <button onClick={() => updateStatus(appt.id, "cancelled")}
                          className="px-3 py-1.5 rounded-lg border border-white/6 text-zinc-600 hover:text-red-400 text-xs">
                          <Ban className="h-3.5 w-3.5" />
                        </button>
                      )}
                    </div>
                  </div>
                ))}
              </div>
            )
          })}

          {selected && (
            <div className="space-y-2 overflow-y-auto max-h-[75vh] pr-1">
              {appointments.filter(a => a.status !== "cancelled").map(appt => (
                <div key={appt.id} onClick={() => setSelected(appt)}
                  className="rounded-xl border p-3.5 cursor-pointer flex items-center justify-between gap-3"
                  style={{ borderColor: selected.id === appt.id ? `${PURPLE}40` : "rgba(255,255,255,0.06)", background: selected.id === appt.id ? `${PURPLE}08` : "#0c0c0c" }}>
                  <div className="min-w-0">
                    <div className="text-white text-sm font-semibold truncate">{appt.customer_name || "Guest"}</div>
                    <div className="text-zinc-500 text-xs">{appt.service_type || "TBD"} · {appt.therapist_name || "Any"}</div>
                  </div>
                  <span className={`text-xs font-semibold px-2.5 py-1 rounded-full capitalize flex-shrink-0 ${STATUS_PILL[appt.status] ?? STATUS_PILL.cancelled}`}>
                    {appt.status}
                  </span>
                </div>
              ))}
            </div>
          )}

          {selected && <DetailPanel appt={selected} therapists={therapists} onClose={() => setSelected(null)} onAction={updateStatus} onDelete={deleteAppt} onUpdate={updateAppt} />}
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
            <div className="flex items-center justify-between mb-4">
              <h2 className="text-base font-bold text-white">Today's Sales</h2>
              <span className="text-xs text-zinc-500">{new Date().toLocaleDateString("en-US", { weekday: "long", month: "long", day: "numeric" })}</span>
            </div>
            {rows.length === 0 ? (
              <div className="rounded-xl border border-white/6 bg-[#0c0c0c] p-10 text-center">
                <div className="text-2xl mb-2">$0</div>
                <div className="text-sm text-zinc-500">No completed appointments today yet</div>
              </div>
            ) : (
              <>
                <div className="rounded-xl border border-white/6 bg-[#0c0c0c] overflow-hidden mb-4">
                  <div className="grid grid-cols-3 px-4 py-2 border-b border-white/6 text-xs font-bold text-zinc-600 uppercase">
                    <span>Service</span><span className="text-center">Qty</span><span className="text-right">Revenue</span>
                  </div>
                  {rows.map(([svc, { count, revenue }]) => (
                    <div key={svc} className="grid grid-cols-3 px-4 py-3 border-b border-white/4 last:border-0">
                      <span className="text-sm text-white font-medium truncate">{svc}</span>
                      <span className="text-sm text-zinc-400 text-center">{count}</span>
                      <span className="text-sm text-emerald-400 font-bold text-right">${revenue}</span>
                    </div>
                  ))}
                </div>
                <div className="rounded-xl border px-4 py-4 flex items-center justify-between"
                  style={{ borderColor: `${PURPLE}30`, background: `${PURPLE}08` }}>
                  <div>
                    <div className="text-xs text-zinc-500 font-semibold uppercase mb-1">Total Today</div>
                    <div className="text-2xl font-extrabold" style={{ color: PURPLE }}>${totalRevenue}</div>
                  </div>
                  <div className="text-right">
                    <div className="text-xs text-zinc-500 mb-1">Sessions done</div>
                    <div className="text-2xl font-extrabold text-white">{totalCount}</div>
                  </div>
                </div>
              </>
            )}
          </div>
        )
      })()}

      {selected && tab !== "board" && (
        <div className="fixed inset-0 bg-black/60 z-40 flex justify-end" onClick={() => setSelected(null)}>
          <div className="w-full max-w-sm h-full bg-[#0d0d0d] border-l border-white/8 overflow-y-auto" onClick={e => e.stopPropagation()}>
            <DetailPanel appt={selected} therapists={therapists} onClose={() => setSelected(null)} onAction={updateStatus} onDelete={deleteAppt} onUpdate={updateAppt} />
          </div>
        </div>
      )}
    </div>
  )
}

function AppointmentCard({ appt, isNext, onSelect, onAction }: {
  appt: Appointment; isNext: boolean
  onSelect: (a: Appointment) => void
  onAction: (id: string, status: string) => void
}) {
  const price = appt.price ?? estimatePrice(appt.service_type)
  const actions: Record<string, { label: string; status: string; cls: string }> = {
    new: { label: "Confirm", status: "confirmed", cls: "bg-blue-500/80 hover:bg-blue-500 text-white rounded-xl px-4 py-2 text-xs font-semibold" },
    confirmed: { label: "Mark Done", status: "completed", cls: "bg-emerald-500/80 hover:bg-emerald-500 text-white rounded-xl px-4 py-2 text-xs font-semibold" },
  }
  const action = actions[appt.status]

  return (
    <div className="rounded-2xl border bg-[#0c0c0c] p-5 cursor-pointer hover:border-white/12"
      style={{ borderColor: isNext ? `${PURPLE}40` : "rgba(255,255,255,0.06)", boxShadow: isNext ? `0 0 30px ${PURPLE}10` : "none" }}
      onClick={() => onSelect(appt)}>
      <div className="flex items-start justify-between gap-4">
        <div className="flex items-start gap-4 min-w-0">
          <div className="flex-shrink-0 w-14 text-center">
            {appt.requested_time ? (
              <div className="text-white font-bold text-lg leading-tight">{appt.requested_time.replace(/:00$/, "")}</div>
            ) : (
              <div className="text-zinc-700 text-xs font-medium">TBD</div>
            )}
          </div>
          <div className="w-px self-stretch flex-shrink-0" style={{ background: isNext ? `${PURPLE}40` : "rgba(255,255,255,0.06)" }} />
          <div className="min-w-0">
            <div className="flex items-center gap-2 flex-wrap">
              <span className="text-white font-bold text-base">{appt.customer_name || "Guest"}</span>
              {appt.room && <span className="text-xs text-zinc-500 bg-white/[0.05] px-2 py-0.5 rounded-full">{appt.room}</span>}
              {isNext && <span className="text-xs px-2 py-0.5 rounded-full font-semibold" style={{ color: PURPLE, background: `${PURPLE}15`, border: `1px solid ${PURPLE}30` }}>Next up</span>}
            </div>
            <div className="flex items-center gap-2 mt-1 flex-wrap">
              <span className="text-zinc-400 text-sm">{appt.service_type || "Service TBD"}</span>
              {price > 0 && <span className="text-emerald-400 text-xs font-semibold">~${price}</span>}
            </div>
            <div className="text-zinc-600 text-xs mt-1">
              {appt.therapist_name || "Any therapist"}
              {appt.customer_phone && ` · ${appt.customer_phone}`}
            </div>
          </div>
        </div>
        <div className="flex flex-col items-end gap-2 flex-shrink-0" onClick={e => e.stopPropagation()}>
          <span className={`text-xs font-semibold px-2.5 py-1 rounded-full capitalize ${STATUS_PILL[appt.status] ?? STATUS_PILL.cancelled}`}>{appt.status}</span>
          <div className="flex gap-1.5 mt-1">
            {appt.customer_phone && (
              <a href={`tel:${appt.customer_phone}`} className="p-2 rounded-lg border border-white/8 text-zinc-500 hover:text-blue-400 hover:border-blue-400/30">
                <Phone className="h-3.5 w-3.5" />
              </a>
            )}
            {action && <button onClick={() => onAction(appt.id, action.status)} className={action.cls}>{action.label}</button>}
            {!["cancelled", "completed"].includes(appt.status) && (
              <button onClick={() => onAction(appt.id, "cancelled")} className="p-2 rounded-lg border border-white/8 text-zinc-600 hover:text-red-400">
                <Ban className="h-3.5 w-3.5" />
              </button>
            )}
          </div>
        </div>
      </div>
      {appt.notes && <div className="mt-3 pt-3 border-t border-white/4 text-xs text-zinc-600 line-clamp-1">{appt.notes}</div>}
    </div>
  )
}

function DetailPanel({ appt, therapists, onClose, onAction, onDelete, onUpdate }: {
  appt: Appointment; therapists: Therapist[]
  onClose: () => void
  onAction: (id: string, status: string) => void
  onDelete: (id: string) => void
  onUpdate: (id: string, patch: Partial<Appointment>) => void
}) {
  const [editing, setEditing] = useState(false)
  const [confirmDelete, setConfirmDelete] = useState(false)
  const [saving, setSaving] = useState(false)
  const [editForm, setEditForm] = useState({
    customer_name: appt.customer_name ?? "",
    customer_phone: appt.customer_phone ?? "",
    customer_email: appt.customer_email ?? "",
    service_type: appt.service_type ?? "",
    therapist_id: appt.therapist_id ?? "",
    therapist_name: appt.therapist_name ?? "",
    requested_date: appt.requested_date ?? "",
    requested_time: appt.requested_time ?? "",
    room: appt.room ?? "",
    notes: appt.notes ?? "",
    status: appt.status,
  })

  async function saveEdit() {
    setSaving(true)
    const therapist = therapists.find(t => t.id === editForm.therapist_id)
    await onUpdate(appt.id, {
      customer_name: editForm.customer_name || null,
      customer_phone: editForm.customer_phone || "",
      customer_email: editForm.customer_email || null,
      service_type: editForm.service_type || null,
      therapist_id: editForm.therapist_id || null,
      therapist_name: therapist?.name || editForm.therapist_name || null,
      requested_date: editForm.requested_date || null,
      requested_time: editForm.requested_time || null,
      room: editForm.room || null,
      notes: editForm.notes || null,
      status: editForm.status,
    } as Partial<Appointment>)
    setSaving(false)
    setEditing(false)
  }

  const inputCls = "w-full bg-[#111] border border-white/8 rounded-lg px-3 py-2 text-white text-sm outline-none"

  if (editing) return (
    <div className="p-6">
      <div className="flex items-center justify-between mb-5">
        <h3 className="text-white font-bold text-base">Edit Appointment</h3>
        <button onClick={() => setEditing(false)} className="text-zinc-600 hover:text-white"><X className="h-5 w-5" /></button>
      </div>
      <div className="space-y-3">
        {([
          { label: "Guest Name", key: "customer_name", placeholder: "Jane Smith" },
          { label: "Phone", key: "customer_phone", placeholder: "+1..." },
          { label: "Email", key: "customer_email", placeholder: "jane@email.com" },
          { label: "Service", key: "service_type", placeholder: "Swedish Massage" },
          { label: "Time", key: "requested_time", placeholder: "2:00 PM" },
          { label: "Room", key: "room", placeholder: "Room 1" },
        ] as const).map(f => (
          <div key={f.key}>
            <label className="text-xs text-zinc-500 font-semibold block mb-1">{f.label}</label>
            <input className={inputCls} placeholder={f.placeholder}
              value={(editForm as any)[f.key]}
              onChange={e => setEditForm(p => ({ ...p, [f.key]: e.target.value }))} />
          </div>
        ))}
        <div>
          <label className="text-xs text-zinc-500 font-semibold block mb-1">Date</label>
          <input type="date" className={inputCls} value={editForm.requested_date}
            onChange={e => setEditForm(p => ({ ...p, requested_date: e.target.value }))} />
        </div>
        <div>
          <label className="text-xs text-zinc-500 font-semibold block mb-1">Status</label>
          <select className={inputCls} value={editForm.status}
            onChange={e => setEditForm(p => ({ ...p, status: e.target.value }))}>
            {["new","confirmed","completed","cancelled"].map(s => (
              <option key={s} value={s}>{s.charAt(0).toUpperCase() + s.slice(1)}</option>
            ))}
          </select>
        </div>
        {therapists.length > 0 && (
          <div>
            <label className="text-xs text-zinc-500 font-semibold block mb-1">Therapist</label>
            <div className="flex gap-2 flex-wrap">
              <button type="button" onClick={() => setEditForm(p => ({ ...p, therapist_id: "", therapist_name: "" }))}
                className={`px-3 py-1.5 rounded-lg border text-xs font-semibold ${editForm.therapist_id === "" ? "border-purple-400/30 text-purple-400" : "border-white/8 text-zinc-500"}`}
                style={editForm.therapist_id === "" ? { background: PURPLE_DARK } : {}}>
                Any
              </button>
              {therapists.map(t => (
                <button key={t.id} type="button" onClick={() => setEditForm(p => ({ ...p, therapist_id: t.id, therapist_name: t.name }))}
                  className={`px-3 py-1.5 rounded-lg border text-xs font-semibold ${editForm.therapist_id === t.id ? "border-purple-400/30 text-purple-400" : "border-white/8 text-zinc-500"}`}
                  style={editForm.therapist_id === t.id ? { background: PURPLE_DARK } : {}}>
                  {t.name}
                </button>
              ))}
            </div>
          </div>
        )}
        <div>
          <label className="text-xs text-zinc-500 font-semibold block mb-1">Notes</label>
          <textarea className={`${inputCls} resize-none h-20`}
            value={editForm.notes} onChange={e => setEditForm(p => ({ ...p, notes: e.target.value }))} />
        </div>
      </div>
      <div className="flex gap-3 mt-5">
        <button onClick={saveEdit} disabled={saving}
          style={{ flex: 1, background: PURPLE_DARK, border: `1px solid ${PURPLE}`, borderRadius: 10, padding: "10px 0", color: PURPLE, fontSize: 13, fontWeight: 700, cursor: "pointer", opacity: saving ? 0.6 : 1 }}>
          {saving ? "Saving..." : "Save Changes"}
        </button>
        <button onClick={() => setEditing(false)}
          className="px-4 py-2.5 rounded-xl border border-white/8 text-zinc-500 text-sm hover:text-white">
          Cancel
        </button>
      </div>
    </div>
  )

  const price = appt.price ?? estimatePrice(appt.service_type)

  return (
    <div className="p-6">
      <div className="flex items-start justify-between mb-6">
        <div>
          <h2 className="text-white font-bold text-lg">{appt.customer_name || "Guest"}</h2>
          <span className={`inline-block mt-1 text-xs font-semibold px-2.5 py-1 rounded-full capitalize ${STATUS_PILL[appt.status] ?? STATUS_PILL.cancelled}`}>{appt.status}</span>
        </div>
        <div className="flex items-center gap-2">
          <button onClick={() => setEditing(true)} className="p-1.5 rounded-lg border border-white/8 text-zinc-500 hover:text-purple-400" title="Edit">
            <Pencil className="h-4 w-4" />
          </button>
          <button onClick={onClose} className="text-zinc-600 hover:text-white"><X className="h-5 w-5" /></button>
        </div>
      </div>

      {appt.customer_phone && (
        <a href={`tel:${appt.customer_phone}`} className="flex items-center gap-3 bg-blue-500/10 border border-blue-500/20 rounded-xl px-4 py-3 mb-5 hover:bg-blue-500/20">
          <Phone className="h-4 w-4 text-blue-400 flex-shrink-0" />
          <div>
            <div className="text-blue-400 font-semibold text-sm">Call guest</div>
            <div className="text-zinc-500 text-xs">{appt.customer_phone}</div>
          </div>
        </a>
      )}

      <div className="divide-y divide-white/5">
        {[
          { label: "Service", value: appt.service_type },
          { label: "Therapist", value: appt.therapist_name },
          { label: "Room", value: appt.room },
          { label: "Est. price", value: price > 0 ? `~$${price}` : null },
          { label: "Date", value: appt.requested_date ? formatDateLabel(appt.requested_date) : null },
          { label: "Time", value: appt.requested_time },
          { label: "Email", value: appt.customer_email },
          { label: "Received", value: new Date(appt.created_at).toLocaleString() },
        ].filter(f => f.value).map(f => (
          <div key={f.label} className="flex justify-between items-center py-3">
            <span className="text-xs text-zinc-500 font-medium">{f.label}</span>
            <span className="text-sm text-zinc-200 font-medium text-right">{f.value}</span>
          </div>
        ))}
      </div>

      {appt.notes && (
        <div className="mt-4 rounded-xl p-4" style={{ background: `${PURPLE}08`, border: `1px solid ${PURPLE}20` }}>
          <div className="text-xs font-bold uppercase tracking-widest mb-2" style={{ color: PURPLE }}>Guest Notes</div>
          <p className="text-zinc-400 text-sm leading-relaxed">{appt.notes}</p>
        </div>
      )}

      <div className="flex flex-col gap-2.5 mt-6">
        {appt.status === "new" && (
          <button onClick={() => onAction(appt.id, "confirmed")}
            className="w-full py-3 rounded-xl bg-blue-500/20 hover:bg-blue-500/30 border border-blue-500/30 text-blue-400 text-sm font-semibold">
            Confirm Appointment
          </button>
        )}
        {appt.status === "confirmed" && (
          <button onClick={() => onAction(appt.id, "completed")}
            className="w-full py-3 rounded-xl bg-emerald-500/20 hover:bg-emerald-500/30 border border-emerald-500/30 text-emerald-400 text-sm font-semibold">
            Mark as Complete
          </button>
        )}
        {!["cancelled","completed"].includes(appt.status) && (
          <button onClick={() => onAction(appt.id, "cancelled")}
            className="w-full py-2.5 rounded-xl border border-white/8 text-zinc-500 hover:text-red-400 text-sm">
            Cancel Appointment
          </button>
        )}
        <button onClick={() => setConfirmDelete(true)}
          className="w-full py-2.5 rounded-xl border border-red-900/30 text-red-500/60 hover:text-red-400 text-sm flex items-center justify-center gap-2">
          <Trash2 className="h-4 w-4" />
          Delete Appointment
        </button>
      </div>

      {appt.status === "completed" && (
        <div className="mt-4 flex items-center gap-2 text-emerald-400 bg-emerald-400/5 border border-emerald-400/15 rounded-xl px-4 py-3">
          <Star className="h-4 w-4 flex-shrink-0" />
          <span className="text-sm font-semibold">Session complete</span>
        </div>
      )}

      {confirmDelete && (
        <div className="fixed inset-0 bg-black/70 z-50 flex items-center justify-center p-4">
          <div className="bg-[#111] border border-white/10 rounded-2xl p-6 max-w-sm w-full">
            <h3 className="text-white font-bold text-base mb-2">Delete this appointment?</h3>
            <p className="text-zinc-500 text-sm mb-6">
              {appt.customer_name || "This appointment"} on {appt.requested_date || "TBD"} will be permanently removed.
            </p>
            <div className="flex gap-3">
              <button onClick={() => { setConfirmDelete(false); onDelete(appt.id) }}
                className="flex-1 py-2.5 rounded-xl bg-red-500/15 border border-red-500/30 text-red-400 text-sm font-semibold">
                Yes, Delete
              </button>
              <button onClick={() => setConfirmDelete(false)}
                className="flex-1 py-2.5 rounded-xl border border-white/8 text-zinc-400 text-sm hover:text-white">
                Keep It
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  )
}
