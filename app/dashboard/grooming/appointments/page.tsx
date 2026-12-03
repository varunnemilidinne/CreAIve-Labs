"use client"

import { useEffect, useState } from "react"
import { supabase } from "@/lib/supabase"
import { X, Phone, CheckCircle2, Clock, CalendarCheck, Ban, ChevronRight, Star, Scissors, ChevronLeft, Trash2, Pencil } from "lucide-react"

interface Appointment {
  id: string; call_id: string; customer_phone: string; customer_name: string
  dog_name: string; breed: string; service_type: string; requested_date: string
  requested_time: string; notes: string; status: string; created_at: string
  deposit_status?: string; deposit_amount?: number
  groomer_id?: string | null; duration_minutes?: number | null
}

const SERVICE_PRICE: Record<string, number> = {
  "full groom": 85, "mini groom": 55, "luxury bath": 45,
  "nail trim": 18, "teeth brushing": 15, "de-matting": 35,
}

function estimatePrice(service: string): number {
  if (!service) return 0
  const s = service.toLowerCase()
  for (const [key, val] of Object.entries(SERVICE_PRICE)) {
    if (s.includes(key)) return val
  }
  return 60
}

const STATUS_PILL: Record<string, string> = {
  new: "bg-amber-400/10 text-amber-400 border border-amber-400/20",
  confirmed: "bg-blue-400/10 text-blue-400 border border-blue-400/20",
  completed: "bg-emerald-400/10 text-emerald-400 border border-emerald-400/20",
  cancelled: "bg-zinc-700/30 text-zinc-500 border border-zinc-700/30",
}

function playAlert() {
  try {
    const ctx = new AudioContext()
    const o = ctx.createOscillator(); const g = ctx.createGain()
    o.connect(g); g.connect(ctx.destination)
    o.frequency.setValueAtTime(660, ctx.currentTime)
    o.frequency.setValueAtTime(880, ctx.currentTime + 0.15)
    g.gain.setValueAtTime(0.3, ctx.currentTime)
    g.gain.exponentialRampToValueAtTime(0.001, ctx.currentTime + 0.5)
    o.start(ctx.currentTime); o.stop(ctx.currentTime + 0.5)
  } catch {}
}

function parseApptDate(dateStr: string): Date | null {
  if (!dateStr) return null
  // Parse YYYY-MM-DD as local time to avoid UTC offset shifting the date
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

interface Staff { id: string; name: string }

export default function GroomingAppointments() {
  const [appointments, setAppointments] = useState<Appointment[]>([])
  const [staff, setStaff] = useState<Staff[]>([])
  const [groomTenantId, setGroomTenantId] = useState("")
  const [linkCopied, setLinkCopied] = useState(false)
  const [tab, setTab] = useState<"today" | "upcoming" | "calendar" | "board">("today")
  const [selected, setSelected] = useState<Appointment | null>(null)
  const [loading, setLoading] = useState(true)
  const [showAdd, setShowAdd] = useState(false)
  const [addForm, setAddForm] = useState({ customer_name: "", customer_phone: "", dog_name: "", breed: "", service_type: "", requested_date: "", requested_time: "", notes: "", groomer_id: "" })
  const [addSaving, setAddSaving] = useState(false)
  const [addError, setAddError] = useState<string | null>(null)
  const [calendarOffset, setCalendarOffset] = useState(0)
  const [toast, setToast] = useState<{ msg: string; ok: boolean } | null>(null)

  useEffect(() => {
    supabase.auth.getUser().then(async ({ data }) => {
      if (data.user) {
        const { data: prof } = await supabase.from("profiles").select("tenant_id").eq("id", data.user.id).single()
        if (prof?.tenant_id) setGroomTenantId(prof.tenant_id)
      }
    })
    supabase.auth.getSession().then(({ data: { session } }) => {
      const tok = session?.access_token ?? ""
      Promise.all([
        fetch("/api/grooming/appointments", { headers: { "Authorization": `Bearer ${tok}` } }).then(r => r.json()),
        fetch("/api/crew?role=grooming_staff", { headers: { "authorization": `Bearer ${tok}` } }).then(r => r.json()),
      ]).then(([apptData, staffData]) => {
        setAppointments(apptData.appointments ?? [])
        setStaff((staffData.crew ?? []).map((c: any) => ({ id: c.id, name: c.name })))
        setLoading(false)
      })
    })

    const channel = supabase.channel("grooming-appts")
      .on("postgres_changes", { event: "INSERT", schema: "public", table: "grooming_appointments" }, (payload) => {
        setAppointments(prev => [payload.new as Appointment, ...prev])
        playAlert()
      })
      .on("postgres_changes", { event: "UPDATE", schema: "public", table: "grooming_appointments" }, (payload) => {
        setAppointments(prev => prev.map(a => a.id === payload.new.id ? payload.new as Appointment : a))
        setSelected(prev => prev?.id === payload.new.id ? payload.new as Appointment : prev)
      })
      .subscribe()

    return () => { supabase.removeChannel(channel) }
  }, [])

  function timeToMin(t: string): number | null {
    if (!t) return null
    const u = t.trim().toUpperCase()
    const m = u.match(/^(\d{1,2}):(\d{2})\s*(AM|PM)?$/)
    if (!m) return null
    let h = parseInt(m[1]); const min = parseInt(m[2]); const p = m[3]
    if (p === "PM" && h !== 12) h += 12
    if (p === "AM" && h === 12) h = 0
    return h * 60 + min
  }

  async function addManualAppointment(e: React.FormEvent) {
    e.preventDefault()
    setAddError(null)

    // Conflict check: groomer already booked at overlapping time
    if (addForm.groomer_id && addForm.requested_date && addForm.requested_time) {
      const newStart = timeToMin(addForm.requested_time)
      const newEnd = newStart !== null ? newStart + 90 : null
      const conflict = appointments.find(a =>
        a.groomer_id === addForm.groomer_id &&
        a.requested_date === addForm.requested_date &&
        a.status !== "cancelled" && newStart !== null && newEnd !== null &&
        (() => {
          const s = timeToMin(a.requested_time)
          if (s === null) return false
          const e = s + (a.duration_minutes ?? 90)
          return newStart < e && newEnd > s
        })()
      )
      if (conflict) {
        const groomerName = staff.find(s => s.id === addForm.groomer_id)?.name ?? "That groomer"
        setAddError(`${groomerName} is already booked at ${conflict.requested_time} on that day — please pick a different groomer or time.`)
        return
      }
    }

    setAddSaving(true)
    const { data: { session } } = await supabase.auth.getSession()
    const tok = session?.access_token ?? ""
    const res = await fetch("/api/grooming/appointments", {
      method: "POST",
      headers: { "Content-Type": "application/json", "Authorization": `Bearer ${tok}` },
      body: JSON.stringify({
        customer_name: addForm.customer_name || null,
        customer_phone: addForm.customer_phone || "Walk-in",
        dog_name: addForm.dog_name || null,
        breed: addForm.breed || null,
        service_type: addForm.service_type || null,
        requested_date: addForm.requested_date || null,
        requested_time: addForm.requested_time || null,
        notes: addForm.notes || null,
        groomer_id: addForm.groomer_id || null,
        status: "new",
      }),
    })
    const saved = await res.json()
    if (saved.appointment) {
      setAppointments(prev => [saved.appointment, ...prev])
      // Switch to today tab if the appointment is for today
      if (isToday(saved.appointment.requested_date)) setTab("today")
      else setTab("upcoming")
    } else {
      // Fallback: re-fetch all appointments
      fetch("/api/grooming/appointments", { headers: { "Authorization": `Bearer ${tok}` } })
        .then(r => r.json()).then(d => setAppointments(d.appointments ?? []))
    }
    setAddForm({ customer_name: "", customer_phone: "", dog_name: "", breed: "", service_type: "", requested_date: "", requested_time: "", notes: "", groomer_id: "" })
    setAddError(null)
    setShowAdd(false)
    setAddSaving(false)
  }

  async function deleteAppt(id: string) {
    setAppointments(prev => prev.filter(a => a.id !== id))
    setSelected(null)
    await supabase.from("grooming_appointments").delete().eq("id", id)
  }

  async function updateAppt(id: string, patch: Partial<Appointment>) {
    setAppointments(prev => prev.map(a => a.id === id ? { ...a, ...patch } : a))
    setSelected(prev => prev?.id === id ? { ...prev, ...patch } : prev)
    await supabase.from("grooming_appointments").update(patch).eq("id", id)
  }

  async function updateStatus(id: string, status: string) {
    setAppointments(prev => prev.map(a => a.id === id ? { ...a, status } : a))
    setSelected(prev => prev?.id === id ? { ...prev, status } : prev)
    const { data: { session } } = await supabase.auth.getSession()
    const res = await fetch("/api/grooming/update-status", {
      method: "POST",
      headers: { "Content-Type": "application/json", "Authorization": `Bearer ${session?.access_token ?? ""}` },
      body: JSON.stringify({ appointmentId: id, status }),
    })
    if (status === "completed") {
      const data = await res.json().catch(() => ({}))
      const msg = data.callPlaced
        ? "Calling customer — their pup is ready!"
        : `No call placed: ${data.callReason ?? "unknown reason"}`
      setToast({ msg, ok: !!data.callPlaced })
      setTimeout(() => setToast(null), 7000)
    }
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

  // Calendar: 7 days starting from calendarOffset weeks
  const calendarStart = new Date()
  calendarStart.setDate(calendarStart.getDate() + calendarOffset * 7)
  calendarStart.setDate(calendarStart.getDate() - calendarStart.getDay()) // start of week (Sunday)
  const calendarDays = Array.from({ length: 7 }, (_, i) => {
    const d = new Date(calendarStart)
    d.setDate(calendarStart.getDate() + i)
    return d
  })

  const today = new Date().toLocaleDateString("en-US", { weekday: "long", month: "long", day: "numeric" })

  if (loading) return (
    <div className="flex items-center justify-center h-64">
      <div className="w-6 h-6 border-2 border-amber-400 border-t-transparent rounded-full animate-spin" />
    </div>
  )

  return (
    <div className="p-3 sm:p-6 max-w-6xl">
      {/* Toast */}
      {toast && (
        <div className={`fixed top-5 right-5 z-50 flex items-center gap-3 px-4 py-3 rounded-xl border text-sm font-semibold shadow-xl transition-all ${toast.ok ? "bg-emerald-950 border-emerald-500/40 text-emerald-300" : "bg-zinc-900 border-white/15 text-zinc-300"}`}>
          <span>{toast.ok ? "↗" : "!"}</span>
          <span>{toast.msg}</span>
          <button onClick={() => setToast(null)} className="ml-2 text-zinc-500 hover:text-white transition-colors"><X className="h-4 w-4" /></button>
        </div>
      )}
      {/* Header */}
      <div className="flex items-start justify-between mb-6">
        <div>
          <p className="text-xs text-zinc-600 font-medium uppercase tracking-widest mb-1">{today}</p>
          <h1 className="text-2xl font-extrabold text-white">Appointments</h1>
        </div>
        <div style={{ display: "flex", gap: 8 }}>
          {groomTenantId && (
            <button onClick={() => { navigator.clipboard.writeText(`${window.location.origin}/book/${groomTenantId}`); setLinkCopied(true); setTimeout(() => setLinkCopied(false), 2000) }}
              style={{ background: linkCopied ? "#1a3a1a" : "#111", border: `1px solid ${linkCopied ? "#50c8a0" : "#333"}`, borderRadius: 10, padding: "8px 12px", color: linkCopied ? "#50c8a0" : "#888", fontSize: 12, fontWeight: 700, cursor: "pointer" }}>
              {linkCopied ? " Copied!" : "Copy Booking Link"}
            </button>
          )}
          <button onClick={() => setShowAdd(!showAdd)}
            className="px-4 py-2 rounded-xl bg-amber-400/10 border border-amber-400/20 text-amber-400 text-sm font-semibold hover:bg-amber-400/15 transition-colors">
            + Add Manually
          </button>
        </div>
      </div>

      {/* Manual add form */}
      {showAdd && (
        <form onSubmit={addManualAppointment} className="rounded-2xl border border-white/8 bg-[#0c0c0c] p-5 mb-6">
          <h3 className="text-white font-bold text-sm mb-4">New Appointment</h3>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 mb-3">
            {[
              { label: "Owner Name", key: "customer_name", placeholder: "Jane Smith" },
              { label: "Phone", key: "customer_phone", placeholder: "+1..." },
              { label: "Dog Name", key: "dog_name", placeholder: "Buddy" },
              { label: "Breed", key: "breed", placeholder: "Golden Retriever" },
              { label: "Service", key: "service_type", placeholder: "Full Groom" },
              { label: "Time", key: "requested_time", placeholder: "2:00 PM" },
            ].map(f => (
              <div key={f.key}>
                <label className="text-xs text-zinc-500 font-semibold block mb-1">{f.label}</label>
                <input
                  className="w-full bg-[#111] border border-white/8 rounded-lg px-3 py-2 text-white text-sm outline-none focus:border-amber-400/30"
                  placeholder={f.placeholder}
                  value={(addForm as any)[f.key]}
                  onChange={e => setAddForm(p => ({ ...p, [f.key]: e.target.value }))}
                />
              </div>
            ))}
          </div>
          <div className="mb-3">
            <label className="text-xs text-zinc-500 font-semibold block mb-1">Groomer</label>
            <div className="flex gap-2 flex-wrap">
              <button type="button" onClick={() => setAddForm(p => ({ ...p, groomer_id: "" }))}
                className={`px-3 py-1.5 rounded-lg border text-xs font-semibold transition-colors ${addForm.groomer_id === "" ? "bg-amber-400/15 border-amber-400/30 text-amber-400" : "border-white/8 text-zinc-500 hover:text-white"}`}>
                Unassigned
              </button>
              {staff.map(s => (
                <button key={s.id} type="button" onClick={() => setAddForm(p => ({ ...p, groomer_id: s.id }))}
                  className={`px-3 py-1.5 rounded-lg border text-xs font-semibold transition-colors ${addForm.groomer_id === s.id ? "bg-amber-400/15 border-amber-400/30 text-amber-400" : "border-white/8 text-zinc-500 hover:text-white"}`}>
                  {s.name}
                </button>
              ))}
            </div>
          </div>
          <div className="mb-3">
            <label className="text-xs text-zinc-500 font-semibold block mb-1">Date</label>
            <input type="date"
              className="bg-[#111] border border-white/8 rounded-lg px-3 py-2 text-white text-sm outline-none focus:border-amber-400/30"
              value={addForm.requested_date}
              onChange={e => setAddForm(p => ({ ...p, requested_date: e.target.value }))}
            />
          </div>
          <div className="mb-4">
            <label className="text-xs text-zinc-500 font-semibold block mb-1">Notes</label>
            <input
              className="w-full bg-[#111] border border-white/8 rounded-lg px-3 py-2 text-white text-sm outline-none focus:border-amber-400/30"
              placeholder="Any special instructions..."
              value={addForm.notes}
              onChange={e => setAddForm(p => ({ ...p, notes: e.target.value }))}
            />
          </div>
          {addError && (
            <div className="flex items-start gap-2 bg-red-500/10 border border-red-500/30 rounded-xl px-4 py-3 text-sm text-red-400">
              <span className="mt-0.5 font-bold">!</span>
              <span>{addError}</span>
            </div>
          )}
          <div className="flex gap-3">
            <button type="submit" disabled={addSaving}
              className="px-5 py-2 rounded-xl bg-amber-400/15 border border-amber-400/30 text-amber-400 text-sm font-semibold hover:bg-amber-400/20 transition-colors disabled:opacity-50">
              {addSaving ? "Saving..." : "Save Appointment"}
            </button>
            <button type="button" onClick={() => { setShowAdd(false); setAddError(null) }}
              className="px-4 py-2 rounded-xl border border-white/8 text-zinc-500 text-sm hover:text-white transition-colors">
              Cancel
            </button>
          </div>
        </form>
      )}

      {/* Stats — hidden on calendar/board to save space */}
      <div className={`grid grid-cols-2 sm:grid-cols-4 gap-3 mb-6 ${tab === "calendar" || tab === "board" ? "hidden" : ""}`}>
        {[
          { label: "Today's bookings", value: todayAppts.length, sub: `${todayConfirmed} confirmed · ${todayCompleted} done`, color: "text-white" },
          { label: "Est. revenue today", value: `$${todayRevenue}`, sub: "based on services", color: "text-emerald-400" },
          { label: "Needs confirmation", value: unconfirmed.length, sub: "review below", color: unconfirmed.length > 0 ? "text-amber-400" : "text-zinc-500" },
          { label: "This week", value: upcomingAppts.length + todayAppts.length, sub: "total appointments", color: "text-blue-400" },
        ].map(s => (
          <div key={s.label} className="rounded-xl border border-white/6 bg-[#0c0c0c] p-4">
            <div className={`text-2xl font-extrabold mb-1 ${s.color}`}>{s.value}</div>
            <div className="text-xs text-zinc-500 font-medium">{s.label}</div>
            <div className="text-xs text-zinc-700 mt-0.5">{s.sub}</div>
          </div>
        ))}
      </div>

      {/* Unconfirmed alert */}
      {unconfirmed.length > 0 && (
        <div className="flex items-center gap-3 bg-amber-400/8 border border-amber-400/25 rounded-xl px-4 py-3 mb-5">
          <span className="w-2 h-2 rounded-full bg-amber-400 flex-shrink-0 animate-pulse" />
          <span className="text-amber-400 font-semibold text-sm">
            {unconfirmed.length} request{unconfirmed.length > 1 ? "s" : ""} waiting for confirmation
          </span>
          <button onClick={() => setTab("board")} className="ml-auto text-xs text-amber-400/70 hover:text-amber-400 flex items-center gap-1 transition-colors">
            Review <ChevronRight className="h-3.5 w-3.5" />
          </button>
        </div>
      )}

      {/* Tabs */}
      <div className="flex gap-1 mb-6 bg-white/[0.03] border border-white/6 rounded-xl p-1 overflow-x-auto w-full sm:w-fit">
        {(["today", "upcoming", "calendar", "board", "sales"] as const).map(t => (
          <button key={t} onClick={() => setTab(t as any)}
            className={`px-4 py-2 rounded-lg text-sm font-semibold capitalize transition-all whitespace-nowrap ${tab === t ? "bg-white/8 text-white" : "text-zinc-500 hover:text-zinc-300"}`}>
            {t === "today" ? `Today (${todayAppts.length})` : t === "upcoming" ? `Upcoming (${upcomingAppts.length})` : t === "calendar" ? "Calendar" : t === "board" ? "Board" : "Sales"}
          </button>
        ))}
      </div>

      {/* TODAY TAB */}
      {tab === "today" && (
        <div>
          {todayAppts.length === 0 ? (
            <div className="rounded-2xl border border-white/6 bg-[#0c0c0c] p-12 text-center">
              <Scissors className="h-8 w-8 text-zinc-700 mx-auto mb-3" />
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

      {/* UPCOMING TAB */}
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

      {/* CALENDAR TAB */}
      {tab === "calendar" && (
        <div>
          <div className="flex items-center justify-between mb-5">
            <button onClick={() => setCalendarOffset(p => p - 1)}
              className="p-2 rounded-lg border border-white/8 text-zinc-500 hover:text-white transition-colors">
              <ChevronLeft className="h-4 w-4" />
            </button>
            <span className="text-sm font-semibold text-white">
              {calendarDays[0].toLocaleDateString("en-US", { month: "long", day: "numeric" })} – {calendarDays[6].toLocaleDateString("en-US", { month: "long", day: "numeric", year: "numeric" })}
            </span>
            <button onClick={() => setCalendarOffset(p => p + 1)}
              className="p-2 rounded-lg border border-white/8 text-zinc-500 hover:text-white transition-colors">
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
                <div key={day.toISOString()} className={`rounded-lg border p-1 sm:p-3 min-h-[90px] sm:min-h-[120px] ${isCurrentDay ? "border-amber-400/30 bg-amber-400/5" : "border-white/6 bg-[#0c0c0c]"}`}>
                  <div className="mb-1">
                    <div className={`text-[9px] font-bold uppercase ${isCurrentDay ? "text-amber-400" : "text-zinc-600"}`}>
                      {day.toLocaleDateString("en-US", { weekday: "short" })}
                    </div>
                    <div className={`text-sm font-extrabold ${isCurrentDay ? "text-amber-400" : "text-zinc-300"}`}>
                      {day.getDate()}
                    </div>
                  </div>
                  <div className="space-y-1.5">
                    {dayAppts.sort((a, b) => (a.requested_time || "").localeCompare(b.requested_time || "")).map(appt => (
                      <button key={appt.id} onClick={() => { setSelected(appt); setTab("board") }}
                        className="w-full text-left rounded bg-white/[0.04] border border-white/8 px-1 py-1 hover:bg-white/[0.07] transition-colors">
                        <div className="text-[9px] font-semibold text-white truncate">{appt.dog_name || "Pup"}</div>
                        <div className="text-[8px] text-zinc-500 truncate">{appt.requested_time || "TBD"}</div>
                      </button>
                    ))}
                    {dayAppts.length === 0 && (
                      <p className="text-[10px] text-zinc-800 text-center pt-2">—</p>
                    )}
                  </div>
                </div>
              )
            })}
          </div>
        </div>
      )}

      {/* BOARD TAB */}
      {tab === "board" && (
        <div className={`grid gap-5 ${selected ? "grid-cols-1 sm:grid-cols-[1fr_360px]" : "grid-cols-1 sm:grid-cols-3"}`}>
          {!selected && (["new", "confirmed", "completed"] as const).map(colId => {
            const colAppts = appointments.filter(a => a.status === colId)
            const colMeta = {
              new: { label: "Incoming", dot: "bg-amber-400", text: "text-amber-400", border: "border-l-amber-400", badge: "bg-amber-400/10 text-amber-400", actionCls: "bg-blue-500/80 hover:bg-blue-500 text-white", actionLabel: "Confirm", actionNext: "confirmed" },
              confirmed: { label: "Scheduled", dot: "bg-blue-400", text: "text-blue-400", border: "border-l-blue-400", badge: "bg-blue-400/10 text-blue-400", actionCls: "bg-emerald-500/80 hover:bg-emerald-500 text-white", actionLabel: "Complete", actionNext: "completed" },
              completed: { label: "Completed", dot: "bg-emerald-400", text: "text-emerald-400", border: "border-l-emerald-400", badge: "bg-emerald-400/10 text-emerald-400", actionCls: "", actionLabel: "", actionNext: "" },
            }[colId]
            return (
              <div key={colId}>
                <div className="flex items-center gap-2.5 mb-4 pb-3 border-b border-white/6">
                  <span className={`w-2 h-2 rounded-full ${colMeta.dot}`} />
                  <span className={`text-sm font-bold ${colMeta.text}`}>{colMeta.label}</span>
                  <span className={`ml-auto text-xs font-bold px-2 py-0.5 rounded-full ${colMeta.badge}`}>{colAppts.length}</span>
                </div>
                {colAppts.length === 0 ? (
                  <div className="rounded-xl border border-white/4 bg-white/[0.02] p-6 text-center">
                    <p className="text-zinc-700 text-sm">Empty</p>
                  </div>
                ) : colAppts.map(appt => (
                  <div key={appt.id} onClick={() => setSelected(appt)}
                    className={`rounded-xl border border-white/6 bg-[#0c0c0c] p-4 mb-3 cursor-pointer hover:border-white/12 transition-all border-l-2 ${colMeta.border}`}>
                    <div className="flex justify-between items-start mb-1.5">
                      <span className="text-white font-bold text-sm">{appt.dog_name || "Unknown"}</span>
                      <span className="text-zinc-600 text-xs">{new Date(appt.created_at).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" })}</span>
                    </div>
                    <p className="text-zinc-400 text-xs mb-1">{appt.service_type || "TBD"}</p>
                    <p className="text-zinc-600 text-xs mb-3">{appt.customer_name || appt.customer_phone}</p>
                    <div className="flex gap-2" onClick={e => e.stopPropagation()}>
                      {colMeta.actionNext && (
                        <button onClick={() => updateStatus(appt.id, colMeta.actionNext)}
                          className={`flex-1 text-xs font-semibold py-1.5 rounded-lg transition-colors ${colMeta.actionCls}`}>
                          {colMeta.actionLabel}
                        </button>
                      )}
                      {!["cancelled","completed"].includes(appt.status) && (
                        <button onClick={() => updateStatus(appt.id, "cancelled")}
                          className="px-3 py-1.5 rounded-lg border border-white/6 text-zinc-600 hover:text-red-400 text-xs transition-colors">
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
                  className={`rounded-xl border p-3.5 cursor-pointer transition-all flex items-center justify-between gap-3 ${selected.id === appt.id ? "border-amber-400/30 bg-amber-400/5" : "border-white/6 bg-[#0c0c0c] hover:border-white/10"}`}>
                  <div className="min-w-0">
                    <div className="text-white text-sm font-semibold truncate">{appt.dog_name || "Unknown"}</div>
                    <div className="text-zinc-500 text-xs">{appt.service_type || "TBD"} · {appt.customer_name || appt.customer_phone}</div>
                  </div>
                  <span className={`text-xs font-semibold px-2.5 py-1 rounded-full capitalize flex-shrink-0 ${STATUS_PILL[appt.status] ?? STATUS_PILL.cancelled}`}>
                    {appt.status}
                  </span>
                </div>
              ))}
            </div>
          )}

          {selected && <DetailPanel appt={selected} staff={staff} onClose={() => setSelected(null)} onAction={updateStatus} onDelete={deleteAppt} onUpdate={updateAppt} />}
        </div>
      )}

      {/* SALES TAB */}
      {(tab as string) === "sales" && (() => {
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
                  <div className="grid grid-cols-3 px-4 py-2 border-b border-white/6 text-xs font-bold text-zinc-600 uppercase tracking-wide">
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
                <div className="rounded-xl border border-amber-400/20 bg-amber-400/5 px-4 py-4 flex items-center justify-between">
                  <div>
                    <div className="text-xs text-zinc-500 font-semibold uppercase tracking-wide mb-1">Total Today</div>
                    <div className="text-2xl font-extrabold text-amber-400">${totalRevenue}</div>
                  </div>
                  <div className="text-right">
                    <div className="text-xs text-zinc-500 mb-1">Appointments done</div>
                    <div className="text-2xl font-extrabold text-white">{totalCount}</div>
                  </div>
                </div>
              </>
            )}
          </div>
        )
      })()}

      {/* Detail drawer for Today/Upcoming/Calendar tabs */}
      {selected && tab !== "board" && (
        <div className="fixed inset-0 bg-black/60 z-40 flex justify-end" onClick={() => setSelected(null)}>
          <div className="w-full max-w-sm h-full bg-[#0d0d0d] border-l border-white/8 overflow-y-auto" onClick={e => e.stopPropagation()}>
            <DetailPanel appt={selected} staff={staff} onClose={() => setSelected(null)} onAction={updateStatus} onDelete={deleteAppt} onUpdate={updateAppt} />
          </div>
        </div>
      )}
    </div>
  )
}

function noShowRisk(appt: Appointment): { level: "low" | "medium" | "high"; score: number } {
  let score = 0
  if (appt.deposit_status !== "paid") score += 30
  if (appt.status === "new") score += 20
  const d = parseApptDate(appt.requested_date)
  if (d) {
    const daysOut = (d.getTime() - Date.now()) / 86400000
    if (daysOut > 14) score += 15
  }
  const t = timeToMinStatic(appt.requested_time)
  if (t !== null && t < 9 * 60) score += 10
  return { score, level: score >= 46 ? "high" : score >= 21 ? "medium" : "low" }
}

function timeToMinStatic(t: string): number | null {
  if (!t) return null
  const u = t.trim().toUpperCase()
  const m = u.match(/^(\d{1,2}):(\d{2})\s*(AM|PM)?$/)
  if (!m) return null
  let h = parseInt(m[1]); const min = parseInt(m[2]); const p = m[3]
  if (p === "PM" && h !== 12) h += 12
  if (p === "AM" && h === 12) h = 0
  return h * 60 + min
}

const RISK_CONFIG = {
  low:    { label: "Low risk", color: "#50c8a0", bg: "#50c8a010" },
  medium: { label: "Medium risk", color: "#e09040", bg: "#e0904010" },
  high:   { label: "No-show risk", color: "#e05555", bg: "#e0555510" },
}

function AppointmentCard({ appt, isNext, onSelect, onAction }: {
  appt: Appointment; isNext: boolean
  onSelect: (a: Appointment) => void
  onAction: (id: string, status: string) => void
}) {
  const price = estimatePrice(appt.service_type)
  const risk = noShowRisk(appt)
  const rc = RISK_CONFIG[risk.level]
  const actions: Record<string, { label: string; status: string; cls: string }> = {
    new: { label: "Confirm", status: "confirmed", cls: "bg-blue-500/80 hover:bg-blue-500 text-white rounded-xl px-4 py-2 text-xs font-semibold transition-colors" },
    confirmed: { label: "Mark Done", status: "completed", cls: "bg-emerald-500/80 hover:bg-emerald-500 text-white rounded-xl px-4 py-2 text-xs font-semibold transition-colors" },
  }
  const action = actions[appt.status]

  return (
    <div className={`rounded-2xl border bg-[#0c0c0c] p-5 transition-all cursor-pointer hover:border-white/12 ${isNext ? "border-amber-400/30 shadow-[0_0_30px_rgba(251,191,36,0.06)]" : "border-white/6"}`}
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
          <div className={`w-px self-stretch flex-shrink-0 ${isNext ? "bg-amber-400/40" : "bg-white/6"}`} />
          <div className="min-w-0">
            <div className="flex items-center gap-2 flex-wrap">
              <span className="text-white font-bold text-base">{appt.dog_name || "Unknown dog"}</span>
              {appt.breed && <span className="text-xs text-zinc-500 bg-white/[0.05] px-2 py-0.5 rounded-full">{appt.breed}</span>}
              {isNext && <span className="text-xs text-amber-400 bg-amber-400/10 border border-amber-400/20 px-2 py-0.5 rounded-full font-semibold">Next up</span>}
              {risk.level !== "low" && !["completed","cancelled"].includes(appt.status) && (
                <span style={{ fontSize: 11, color: rc.color, background: rc.bg, border: `1px solid ${rc.color}30` }} className="px-2 py-0.5 rounded-full font-semibold">
                  {rc.label}
                </span>
              )}
            </div>
            <div className="flex items-center gap-2 mt-1 flex-wrap">
              <span className="text-zinc-400 text-sm">{appt.service_type || "Service TBD"}</span>
              {price > 0 && <span className="text-emerald-400 text-xs font-semibold">~${price}</span>}
              {appt.deposit_status === "paid" && <span className="text-xs text-emerald-400 bg-emerald-400/10 border border-emerald-400/20 px-2 py-0.5 rounded-full font-semibold">Deposit paid</span>}
            </div>
            <div className="text-zinc-600 text-xs mt-1">{appt.customer_name || "Unknown owner"}{appt.customer_phone && ` · ${appt.customer_phone}`}</div>
          </div>
        </div>
        <div className="flex flex-col items-end gap-2 flex-shrink-0" onClick={e => e.stopPropagation()}>
          <span className={`text-xs font-semibold px-2.5 py-1 rounded-full capitalize ${STATUS_PILL[appt.status] ?? STATUS_PILL.cancelled}`}>{appt.status}</span>
          <div className="flex gap-1.5 mt-1">
            {appt.customer_phone && (
              <a href={`tel:${appt.customer_phone}`} className="p-2 rounded-lg border border-white/8 text-zinc-500 hover:text-blue-400 hover:border-blue-400/30 transition-colors">
                <Phone className="h-3.5 w-3.5" />
              </a>
            )}
            {action && <button onClick={() => onAction(appt.id, action.status)} className={action.cls}>{action.label}</button>}
            {!["cancelled", "completed"].includes(appt.status) && (
              <button onClick={() => onAction(appt.id, "cancelled")} className="p-2 rounded-lg border border-white/8 text-zinc-600 hover:text-red-400 hover:border-red-900/30 transition-colors">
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

function DetailPanel({ appt, staff, onClose, onAction, onDelete, onUpdate }: {
  appt: Appointment
  staff: Staff[]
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
    dog_name: appt.dog_name ?? "",
    breed: appt.breed ?? "",
    service_type: appt.service_type ?? "",
    requested_date: appt.requested_date ?? "",
    requested_time: appt.requested_time ?? "",
    notes: appt.notes ?? "",
    groomer_id: appt.groomer_id ?? "",
    status: appt.status,
  })

  async function saveEdit() {
    setSaving(true)
    await onUpdate(appt.id, {
      customer_name: editForm.customer_name || null,
      customer_phone: editForm.customer_phone || "",
      dog_name: editForm.dog_name || null,
      breed: editForm.breed || null,
      service_type: editForm.service_type || null,
      requested_date: editForm.requested_date || null,
      requested_time: editForm.requested_time || null,
      notes: editForm.notes || null,
      groomer_id: editForm.groomer_id || null,
      status: editForm.status,
    } as Partial<Appointment>)
    setSaving(false)
    setEditing(false)
  }

  const inputCls = "w-full bg-[#111] border border-white/8 rounded-lg px-3 py-2 text-white text-sm outline-none focus:border-amber-400/30"

  if (editing) return (
    <div className="p-6">
      <div className="flex items-center justify-between mb-5">
        <h3 className="text-white font-bold text-base">Edit Appointment</h3>
        <button onClick={() => setEditing(false)} className="text-zinc-600 hover:text-white transition-colors"><X className="h-5 w-5" /></button>
      </div>
      <div className="space-y-3">
        {([
          { label: "Owner Name", key: "customer_name", placeholder: "Jane Smith" },
          { label: "Phone", key: "customer_phone", placeholder: "+1..." },
          { label: "Dog Name", key: "dog_name", placeholder: "Buddy" },
          { label: "Breed", key: "breed", placeholder: "Golden Retriever" },
          { label: "Service", key: "service_type", placeholder: "Full Groom" },
          { label: "Time", key: "requested_time", placeholder: "2:00 PM" },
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
        {staff.length > 0 && (
          <div>
            <label className="text-xs text-zinc-500 font-semibold block mb-1">Groomer</label>
            <div className="flex gap-2 flex-wrap">
              <button type="button" onClick={() => setEditForm(p => ({ ...p, groomer_id: "" }))}
                className={`px-3 py-1.5 rounded-lg border text-xs font-semibold transition-colors ${editForm.groomer_id === "" ? "bg-amber-400/15 border-amber-400/30 text-amber-400" : "border-white/8 text-zinc-500 hover:text-white"}`}>
                Unassigned
              </button>
              {staff.map(s => (
                <button key={s.id} type="button" onClick={() => setEditForm(p => ({ ...p, groomer_id: s.id }))}
                  className={`px-3 py-1.5 rounded-lg border text-xs font-semibold transition-colors ${editForm.groomer_id === s.id ? "bg-amber-400/15 border-amber-400/30 text-amber-400" : "border-white/8 text-zinc-500 hover:text-white"}`}>
                  {s.name}
                </button>
              ))}
            </div>
          </div>
        )}
        <div>
          <label className="text-xs text-zinc-500 font-semibold block mb-1">Notes</label>
          <textarea className={`${inputCls} resize-none h-20`} placeholder="Any special instructions..."
            value={editForm.notes} onChange={e => setEditForm(p => ({ ...p, notes: e.target.value }))} />
        </div>
      </div>
      <div className="flex gap-3 mt-5">
        <button onClick={saveEdit} disabled={saving}
          className="flex-1 py-2.5 rounded-xl bg-amber-400/15 border border-amber-400/30 text-amber-400 text-sm font-semibold hover:bg-amber-400/20 transition-colors disabled:opacity-50">
          {saving ? "Saving..." : "Save Changes"}
        </button>
        <button onClick={() => setEditing(false)}
          className="px-4 py-2.5 rounded-xl border border-white/8 text-zinc-500 text-sm hover:text-white transition-colors">
          Cancel
        </button>
      </div>
    </div>
  )

  return (
    <div className="p-6">
      <div className="flex items-start justify-between mb-6">
        <div>
          <h2 className="text-white font-bold text-lg">{appt.dog_name || "Unknown dog"}</h2>
          <span className={`inline-block mt-1 text-xs font-semibold px-2.5 py-1 rounded-full capitalize ${STATUS_PILL[appt.status] ?? STATUS_PILL.cancelled}`}>{appt.status}</span>
        </div>
        <div className="flex items-center gap-2">
          <button onClick={() => setEditing(true)} className="p-1.5 rounded-lg border border-white/8 text-zinc-500 hover:text-amber-400 hover:border-amber-400/30 transition-colors" title="Edit">
            <Pencil className="h-4 w-4" />
          </button>
          <button onClick={onClose} className="text-zinc-600 hover:text-white transition-colors"><X className="h-5 w-5" /></button>
        </div>
      </div>

      {appt.customer_phone && (
        <a href={`tel:${appt.customer_phone}`} className="flex items-center gap-3 bg-blue-500/10 border border-blue-500/20 rounded-xl px-4 py-3 mb-5 hover:bg-blue-500/20 transition-colors">
          <Phone className="h-4 w-4 text-blue-400 flex-shrink-0" />
          <div>
            <div className="text-blue-400 font-semibold text-sm">Call owner</div>
            <div className="text-zinc-500 text-xs">{appt.customer_phone}</div>
          </div>
        </a>
      )}

      <div className="divide-y divide-white/5">
        {[
          { label: "Owner", value: appt.customer_name },
          { label: "Breed", value: appt.breed },
          { label: "Service", value: appt.service_type },
          { label: "Est. price", value: estimatePrice(appt.service_type) > 0 ? `~$${estimatePrice(appt.service_type)}` : null },
          { label: "Date", value: appt.requested_date ? formatDateLabel(appt.requested_date) : null },
          { label: "Time", value: appt.requested_time },
          { label: "Received", value: new Date(appt.created_at).toLocaleString() },
        ].filter(f => f.value).map(f => (
          <div key={f.label} className="flex justify-between items-center py-3">
            <span className="text-xs text-zinc-500 font-medium">{f.label}</span>
            <span className="text-sm text-zinc-200 font-medium text-right">{f.value}</span>
          </div>
        ))}
      </div>

      <div className={`flex items-center justify-between mt-4 px-4 py-3 rounded-xl border ${appt.deposit_status === "paid" ? "bg-emerald-400/5 border-emerald-400/20" : "bg-white/[0.03] border-white/6"}`}>
        <div>
          <div className="text-xs text-zinc-500 font-semibold uppercase tracking-widest">Deposit</div>
          <div className={`text-sm font-bold mt-0.5 ${appt.deposit_status === "paid" ? "text-emerald-400" : "text-zinc-500"}`}>
            {appt.deposit_status === "paid" ? `$${appt.deposit_amount ?? 35} Paid` : "Pay at store"}
          </div>
        </div>
        {appt.deposit_status === "paid" && <CheckCircle2 className="h-4 w-4 text-emerald-400" />}
      </div>

      {appt.notes && (
        <div className="mt-4 bg-white/[0.03] border border-white/6 rounded-xl p-4">
          <div className="text-xs text-amber-400 font-bold uppercase tracking-widest mb-2">Notes from call</div>
          <p className="text-zinc-400 text-sm leading-relaxed">{appt.notes}</p>
        </div>
      )}

      <div className="flex flex-col gap-2.5 mt-6">
        {appt.status === "new" && (
          <button onClick={() => onAction(appt.id, "confirmed")}
            className="w-full py-3 rounded-xl bg-blue-500/20 hover:bg-blue-500/30 border border-blue-500/30 text-blue-400 text-sm font-semibold transition-colors">
            Confirm Appointment
          </button>
        )}
        {appt.status === "confirmed" && (
          <button onClick={() => onAction(appt.id, "completed")}
            className="w-full py-3 rounded-xl bg-emerald-500/20 hover:bg-emerald-500/30 border border-emerald-500/30 text-emerald-400 text-sm font-semibold transition-colors">
            Mark as Complete
          </button>
        )}
        {!["cancelled","completed"].includes(appt.status) && (
          <button onClick={() => onAction(appt.id, "cancelled")}
            className="w-full py-2.5 rounded-xl border border-white/8 text-zinc-500 hover:text-red-400 hover:border-red-900/30 text-sm transition-colors">
            Cancel Appointment
          </button>
        )}
        <button onClick={() => setConfirmDelete(true)}
          className="w-full py-2.5 rounded-xl border border-red-900/30 text-red-500/60 hover:text-red-400 hover:border-red-900/50 text-sm transition-colors flex items-center justify-center gap-2">
          <Trash2 className="h-4 w-4" />
          Delete Appointment
        </button>
      </div>

      {appt.status === "completed" && (
        <div className="mt-4 flex items-center gap-2 text-emerald-400 bg-emerald-400/5 border border-emerald-400/15 rounded-xl px-4 py-3">
          <Star className="h-4 w-4 flex-shrink-0" />
          <span className="text-sm font-semibold">Appointment complete</span>
        </div>
      )}

      {confirmDelete && (
        <div className="fixed inset-0 bg-black/70 z-50 flex items-center justify-center p-4">
          <div className="bg-[#111] border border-white/10 rounded-2xl p-6 max-w-sm w-full">
            <h3 className="text-white font-bold text-base mb-2">Delete this appointment?</h3>
            <p className="text-zinc-500 text-sm mb-6">
              {appt.dog_name || "This appointment"} on {appt.requested_date || "TBD"} will be permanently removed.
            </p>
            <div className="flex gap-3">
              <button onClick={() => { setConfirmDelete(false); onDelete(appt.id) }}
                className="flex-1 py-2.5 rounded-xl bg-red-500/15 border border-red-500/30 text-red-400 text-sm font-semibold hover:bg-red-500/25 transition-colors">
                Yes, Delete
              </button>
              <button onClick={() => setConfirmDelete(false)}
                className="flex-1 py-2.5 rounded-xl border border-white/8 text-zinc-400 text-sm hover:text-white transition-colors">
                Keep It
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  )
}
