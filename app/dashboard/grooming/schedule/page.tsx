"use client"

import { useEffect, useRef, useState } from "react"
import { supabase } from "@/lib/supabase"
import { ChevronLeft, ChevronRight, Plus, X } from "lucide-react"

const BROWN = "#c47a2b"
const PX_PER_HOUR = 96
const START_HOUR = 8
const END_HOUR = 19

interface Staff { id: string; name: string; email?: string }
interface Appt {
  id: string; customer_name: string | null; customer_phone: string
  dog_name: string | null; breed: string | null; service_type: string | null
  requested_date: string | null; requested_time: string | null
  duration_minutes: number | null; groomer_id: string | null
  status: string; notes: string | null; deposit_status?: string | null
}

const SERVICES = ["Full Groom", "Mini Groom", "Luxury Bath", "Classic Bath", "Nail Trim", "Teeth Brushing", "Ear Cleansing", "De-shedding", "Puppy First Groom"]
const DURATIONS = [30, 60, 90, 120, 150, 180, 210, 240]

const CARD_COLORS = [
  { bg: "#c47a2b", light: "#c47a2b22", border: "#c47a2b55" },
  { bg: "#4a9edd", light: "#4a9edd22", border: "#4a9edd55" },
  { bg: "#50c8a0", light: "#50c8a022", border: "#50c8a055" },
  { bg: "#8060e0", light: "#8060e022", border: "#8060e055" },
  { bg: "#e07030", light: "#e0703022", border: "#e0703055" },
  { bg: "#e05555", light: "#e0555522", border: "#e0555555" },
]

const STATUS_BADGE: Record<string, { bg: string; color: string; label: string }> = {
  new:       { bg: "#c47a2b22", color: "#c47a2b", label: "New" },
  confirmed: { bg: "#4a9edd22", color: "#4a9edd", label: "Confirmed" },
  completed: { bg: "#50c8a022", color: "#50c8a0", label: "Done" },
  cancelled: { bg: "#55555522", color: "#555",    label: "Cancelled" },
}

const EMPTY_FORM = {
  customer_name: "", customer_phone: "", dog_name: "", breed: "",
  service_type: "Full Groom", duration_minutes: 120, groomer_id: "", notes: "",
  start_time_minutes: 10 * 60,
  appointment_date: new Date().toISOString().split("T")[0],
}

const DAY_NAMES = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"]
const MONTH_NAMES = ["January","February","March","April","May","June","July","August","September","October","November","December"]

function toMinutes(str: string | null): number | null {
  if (!str) return null
  const s = str.trim().toUpperCase()
  const m = s.match(/^(\d{1,2})(?::(\d{2}))?\s*(AM|PM)?$/)
  if (!m) return null
  let h = parseInt(m[1]); const min = parseInt(m[2] ?? "0"); const p = m[3]
  if (p === "PM" && h !== 12) h += 12
  if (p === "AM" && h === 12) h = 0
  return h * 60 + min
}

function fmtTime(min: number): string {
  const h = Math.floor(min / 60), m = min % 60
  const p = h >= 12 ? "PM" : "AM"
  const dh = h > 12 ? h - 12 : h === 0 ? 12 : h
  return `${dh}:${m.toString().padStart(2, "0")} ${p}`
}

function topPx(min: number): number {
  return ((min - START_HOUR * 60) / 60) * PX_PER_HOUR
}

function toISODate(d: Date): string {
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`
}

function initials(name: string): string {
  return name.split(" ").map(w => w[0]).join("").toUpperCase().slice(0, 2)
}

const HOURS = Array.from({ length: END_HOUR - START_HOUR }, (_, i) => START_HOUR + i)
const SLOTS = Array.from({ length: (END_HOUR - START_HOUR) * 2 }, (_, i) => START_HOUR * 60 + i * 30)

export default function GroomingSchedule() {
  const [viewMode, setViewMode] = useState<"day" | "week" | "month">("day")
  const [weekStart, setWeekStart] = useState<Date>(() => {
    const d = new Date(); d.setDate(d.getDate() - d.getDay()); d.setHours(0,0,0,0); return d
  })
  const [weekData, setWeekData] = useState<Record<string, Appt[]>>({})
  const [day, setDay] = useState(() => new Date())
  const [viewMonth, setViewMonth] = useState(() => new Date())
  const [appts, setAppts] = useState<Appt[]>([])
  const [monthData, setMonthData] = useState<Record<string, Appt[]>>({})
  const [staff, setStaff] = useState<Staff[]>([])
  const [loading, setLoading] = useState(true)
  const [tenantId, setTenantId] = useState<string | null>(null)
  const [showBook, setShowBook] = useState(false)
  const [form, setForm] = useState(EMPTY_FORM)
  const [saving, setSaving] = useState(false)
  const [selected, setSelected] = useState<Appt | null>(null)
  const [nowMin, setNowMin] = useState(0)
  const gridRef = useRef<HTMLDivElement>(null)

  const dateStr = toISODate(day)
  const todayStr = toISODate(new Date())
  const isToday = dateStr === todayStr

  useEffect(() => {
    function updateNow() {
      const n = new Date()
      setNowMin(n.getHours() * 60 + n.getMinutes())
    }
    updateNow()
    const t = setInterval(updateNow, 60000)
    return () => clearInterval(t)
  }, [])

  useEffect(() => { if (viewMode === "day") load() }, [dateStr, viewMode])
  useEffect(() => { if (viewMode === "month") loadMonth() }, [viewMode, viewMonth.getFullYear(), viewMonth.getMonth()])
  useEffect(() => { if (viewMode === "week") loadWeek() }, [viewMode, toISODate(weekStart)])

  useEffect(() => {
    if (isToday && gridRef.current) {
      gridRef.current.scrollTop = Math.max(0, topPx(nowMin) - 100)
    }
  }, [loading, isToday])

  async function getTenant() {
    const { data: { user } } = await supabase.auth.getUser()
    if (!user) return null
    const { data: prof } = await supabase.from("profiles").select("tenant_id").eq("id", user.id).single()
    return prof?.tenant_id ?? null
  }

  async function load() {
    setLoading(true)
    const tid = tenantId ?? await getTenant()
    if (tid && !tenantId) setTenantId(tid)

    const { data: { session } } = await supabase.auth.getSession()
    const tok = session?.access_token ?? ""
    const staffRes = await fetch("/api/crew?role=grooming_staff", { headers: { authorization: `Bearer ${tok}` } })
    const staffData = await staffRes.json()
    setStaff(staffData.crew ?? [])

    let aq = supabase.from("grooming_appointments").select("*").eq("requested_date", dateStr).neq("status", "cancelled")
    if (tid) aq = aq.eq("tenant_id", tid)
    const { data: ad } = await aq
    setAppts(ad ?? [])
    setLoading(false)
  }

  async function loadMonth() {
    const tid = tenantId ?? await getTenant()
    if (tid && !tenantId) setTenantId(tid)

    const year = viewMonth.getFullYear()
    const month = viewMonth.getMonth()
    const startDate = `${year}-${String(month + 1).padStart(2, "0")}-01`
    const endDate = `${year}-${String(month + 1).padStart(2, "0")}-${String(new Date(year, month + 1, 0).getDate()).padStart(2, "0")}`

    let aq = supabase.from("grooming_appointments")
      .select("id,dog_name,customer_name,requested_date,requested_time,groomer_id,status,service_type,duration_minutes")
      .gte("requested_date", startDate).lte("requested_date", endDate).neq("status", "cancelled")
    if (tid) aq = aq.eq("tenant_id", tid)
    const { data } = await aq

    const grouped: Record<string, Appt[]> = {}
    ;(data ?? []).forEach(a => {
      const d = a.requested_date!
      if (!grouped[d]) grouped[d] = []
      grouped[d].push(a as Appt)
    })
    setMonthData(grouped)
  }

  async function loadWeek() {
    const tid = tenantId ?? await getTenant()
    if (tid && !tenantId) setTenantId(tid)
    const weekEnd = new Date(weekStart); weekEnd.setDate(weekEnd.getDate() + 6)
    let aq = supabase.from("grooming_appointments")
      .select("*")
      .gte("requested_date", toISODate(weekStart))
      .lte("requested_date", toISODate(weekEnd))
      .neq("status", "cancelled")
    if (tid) aq = aq.eq("tenant_id", tid)
    const { data } = await aq
    const grouped: Record<string, Appt[]> = {}
    ;(data ?? []).forEach(a => {
      const d = a.requested_date!
      if (!grouped[d]) grouped[d] = []
      grouped[d].push(a as Appt)
    })
    setWeekData(grouped)
  }

  function shiftDay(n: number) {
    const d = new Date(day); d.setDate(d.getDate() + n); setDay(d)
  }

  function goToDay(dateStr: string) {
    setDay(new Date(dateStr + "T12:00:00"))
    setViewMode("day")
  }

  async function save() {
    setSaving(true)
    const { data: { session } } = await supabase.auth.getSession()
    await fetch("/api/grooming/appointments", {
      method: "POST",
      headers: { "Content-Type": "application/json", Authorization: `Bearer ${session?.access_token}` },
      body: JSON.stringify({
        customer_name: form.customer_name || null,
        customer_phone: form.customer_phone || "Walk-in",
        dog_name: form.dog_name || null, breed: form.breed || null,
        service_type: form.service_type || null, requested_date: form.appointment_date || dateStr,
        requested_time: fmtTime(form.start_time_minutes),
        duration_minutes: form.duration_minutes,
        groomer_id: form.groomer_id || null, notes: form.notes || null,
        status: "confirmed", tenant_id: tenantId,
      }),
    })
    setShowBook(false); setForm(EMPTY_FORM); setSaving(false); load()
  }

  const columns: { id: string | null; name: string; email?: string; colorIdx: number }[] = [
    ...staff.map((s, i) => ({ id: s.id, name: s.name, email: s.email, colorIdx: i % CARD_COLORS.length })),
    { id: null, name: "Unassigned", colorIdx: CARD_COLORS.length - 1 },
  ]

  const byGroomer: Record<string, Appt[]> = {}
  columns.forEach(c => { byGroomer[c.id ?? "__none__"] = [] })
  appts.forEach(a => {
    const k = a.groomer_id ?? "__none__"
    if (!byGroomer[k]) byGroomer[k] = []
    byGroomer[k].push(a)
  })

  const visibleCols = columns.filter(c => c.id !== null || (byGroomer["__none__"] ?? []).length > 0)
  const dayLabel = day.toLocaleDateString("en-US", { weekday: "long", month: "long", day: "numeric" })

  const inputStyle: React.CSSProperties = {
    width: "100%", background: "#111", border: "1px solid #1a1a1a", borderRadius: 8,
    padding: "9px 12px", color: "#fff", fontSize: 13, outline: "none", boxSizing: "border-box",
  }
  const labelStyle: React.CSSProperties = {
    fontSize: 10, color: "#555", fontWeight: 700, textTransform: "uppercase",
    letterSpacing: 0.6, display: "block", marginBottom: 5,
  }

  // Month grid helpers
  const mYear = viewMonth.getFullYear()
  const mMonth = viewMonth.getMonth()
  const firstWeekday = new Date(mYear, mMonth, 1).getDay()
  const daysInMonth = new Date(mYear, mMonth + 1, 0).getDate()
  const cells: (number | null)[] = [
    ...Array(firstWeekday).fill(null),
    ...Array.from({ length: daysInMonth }, (_, i) => i + 1),
  ]
  while (cells.length % 7 !== 0) cells.push(null)
  const todayObj = new Date()

  return (
    <div style={{ display: "flex", flexDirection: "column", height: "calc(100vh - 0px)", overflow: "hidden", background: "#030303" }}>

      {/*  Top bar  */}
      <div style={{ display: "flex", alignItems: "center", gap: 12, padding: "12px 20px", borderBottom: "1px solid #111", flexShrink: 0, background: "#080808", flexWrap: "wrap" }}>
        <button onClick={() => { setForm({ ...EMPTY_FORM, appointment_date: dateStr }); setShowBook(true) }}
          style={{ display: "flex", alignItems: "center", gap: 6, background: BROWN, border: "none", borderRadius: 8, padding: "9px 16px", color: "#fff", fontSize: 13, fontWeight: 700, cursor: "pointer", flexShrink: 0 }}>
          <Plus size={14} /> New Appointment
        </button>

        <div style={{ width: 1, height: 28, background: "#111" }} />

        {/* View toggle */}
        <div style={{ display: "flex", background: "#111", border: "1px solid #1a1a1a", borderRadius: 8, overflow: "hidden" }}>
          {(["day", "week", "month"] as const).map(v => (
            <button key={v} onClick={() => setViewMode(v)} style={{
              padding: "7px 14px", background: viewMode === v ? BROWN + "33" : "transparent",
              border: "none", color: viewMode === v ? BROWN : "#555",
              fontSize: 12, fontWeight: 700, cursor: "pointer", textTransform: "capitalize",
            }}>{v}</button>
          ))}
        </div>

        <div style={{ width: 1, height: 28, background: "#111" }} />

        {viewMode === "day" ? (
          <div style={{ display: "flex", alignItems: "center", gap: 6 }}>
            <button onClick={() => setDay(new Date())} style={{ background: "#111", border: "1px solid #1a1a1a", borderRadius: 7, padding: "7px 12px", color: isToday ? BROWN : "#888", fontSize: 12, fontWeight: 700, cursor: "pointer" }}>Today</button>
            <button onClick={() => shiftDay(-1)} style={{ background: "#111", border: "1px solid #1a1a1a", borderRadius: 7, padding: "7px 9px", color: "#888", cursor: "pointer", display: "flex" }}><ChevronLeft size={14} /></button>
            <button onClick={() => shiftDay(1)} style={{ background: "#111", border: "1px solid #1a1a1a", borderRadius: 7, padding: "7px 9px", color: "#888", cursor: "pointer", display: "flex" }}><ChevronRight size={14} /></button>
            <span style={{ fontWeight: 800, fontSize: 15, color: "#fff" }}>{dayLabel}</span>
            {isToday && <span style={{ background: BROWN + "22", color: BROWN, fontSize: 10, fontWeight: 700, padding: "2px 8px", borderRadius: 20 }}>Today</span>}
          </div>
        ) : viewMode === "week" ? (
          <div style={{ display: "flex", alignItems: "center", gap: 6 }}>
            <button onClick={() => { const d = new Date(); d.setDate(d.getDate() - d.getDay()); d.setHours(0,0,0,0); setWeekStart(d) }} style={{ background: "#111", border: "1px solid #1a1a1a", borderRadius: 7, padding: "7px 12px", color: (() => { const tw = new Date(); tw.setDate(tw.getDate() - tw.getDay()); tw.setHours(0,0,0,0); return toISODate(tw) === toISODate(weekStart) ? BROWN : "#888" })(), fontSize: 12, fontWeight: 700, cursor: "pointer" }}>This Week</button>
            <button onClick={() => setWeekStart(d => { const n = new Date(d); n.setDate(n.getDate() - 7); return n })} style={{ background: "#111", border: "1px solid #1a1a1a", borderRadius: 7, padding: "7px 9px", color: "#888", cursor: "pointer", display: "flex" }}><ChevronLeft size={14} /></button>
            <button onClick={() => setWeekStart(d => { const n = new Date(d); n.setDate(n.getDate() + 7); return n })} style={{ background: "#111", border: "1px solid #1a1a1a", borderRadius: 7, padding: "7px 9px", color: "#888", cursor: "pointer", display: "flex" }}><ChevronRight size={14} /></button>
            <span style={{ fontWeight: 800, fontSize: 15, color: "#fff" }}>
              {(() => {
                const we = new Date(weekStart); we.setDate(we.getDate() + 6)
                return weekStart.getMonth() === we.getMonth()
                  ? `${MONTH_NAMES[weekStart.getMonth()]} ${weekStart.getDate()} – ${we.getDate()}`
                  : `${MONTH_NAMES[weekStart.getMonth()].slice(0,3)} ${weekStart.getDate()} – ${MONTH_NAMES[we.getMonth()].slice(0,3)} ${we.getDate()}`
              })()}
            </span>
          </div>
        ) : (
          <div style={{ display: "flex", alignItems: "center", gap: 6 }}>
            <button onClick={() => setViewMonth(d => new Date(d.getFullYear(), d.getMonth() - 1, 1))} style={{ background: "#111", border: "1px solid #1a1a1a", borderRadius: 7, padding: "7px 9px", color: "#888", cursor: "pointer", display: "flex" }}><ChevronLeft size={14} /></button>
            <span style={{ fontWeight: 800, fontSize: 15, color: "#fff", minWidth: 160, textAlign: "center" }}>{MONTH_NAMES[mMonth]} {mYear}</span>
            <button onClick={() => setViewMonth(d => new Date(d.getFullYear(), d.getMonth() + 1, 1))} style={{ background: "#111", border: "1px solid #1a1a1a", borderRadius: 7, padding: "7px 9px", color: "#888", cursor: "pointer", display: "flex" }}><ChevronRight size={14} /></button>
          </div>
        )}

        <div style={{ flex: 1 }} />
        <div style={{ display: "flex", gap: 8 }}>
          <div style={{ background: "#111", borderRadius: 8, padding: "6px 12px", fontSize: 12, color: "#888" }}>
            <span style={{ fontWeight: 800, color: BROWN, marginRight: 4 }}>{viewMode === "day" ? appts.length : viewMode === "week" ? Object.values(weekData).flat().length : Object.values(monthData).flat().length}</span>
            {viewMode === "day" ? `appt${appts.length !== 1 ? "s" : ""}` : viewMode === "week" ? "this week" : "this month"}
          </div>
          <div style={{ background: "#111", borderRadius: 8, padding: "6px 12px", fontSize: 12, color: "#888" }}>
            <span style={{ fontWeight: 800, color: "#50c8a0", marginRight: 4 }}>{staff.length}</span>groomers
          </div>
        </div>
      </div>

      {/*  Month View  */}
      {viewMode === "month" ? (
        <div style={{ flex: 1, overflowY: "auto", padding: "20px 24px" }}>
          {/* Day name headers */}
          <div style={{ display: "grid", gridTemplateColumns: "repeat(7, 1fr)", gap: 1, marginBottom: 1 }}>
            {DAY_NAMES.map(d => (
              <div key={d} style={{ padding: "8px 0", textAlign: "center", fontSize: 11, fontWeight: 700, color: "#444", textTransform: "uppercase", letterSpacing: 0.5 }}>{d}</div>
            ))}
          </div>
          {/* Calendar cells */}
          <div style={{ display: "grid", gridTemplateColumns: "repeat(7, 1fr)", gap: 1 }}>
            {cells.map((day, idx) => {
              if (!day) return <div key={idx} style={{ minHeight: 110, background: "#050505", borderRadius: 6 }} />
              const dateKey = `${mYear}-${String(mMonth + 1).padStart(2, "0")}-${String(day).padStart(2, "0")}`
              const dayAppts = monthData[dateKey] ?? []
              const isToday2 = todayObj.getFullYear() === mYear && todayObj.getMonth() === mMonth && todayObj.getDate() === day
              const isPast = new Date(dateKey) < new Date(todayStr)
              return (
                <div key={idx} onClick={() => goToDay(dateKey)}
                  style={{ minHeight: 110, background: isToday2 ? "#2a1a0a" : "#0a0a0a", border: `1px solid ${isToday2 ? BROWN + "44" : "#111"}`, borderRadius: 6, padding: "8px 10px", cursor: "pointer", opacity: isPast ? 0.6 : 1 }}
                  onMouseEnter={e => (e.currentTarget.style.borderColor = BROWN + "44")}
                  onMouseLeave={e => (e.currentTarget.style.borderColor = isToday2 ? BROWN + "44" : "#111")}
                >
                  <div style={{ fontSize: 13, fontWeight: isToday2 ? 800 : 600, color: isToday2 ? BROWN : "#777", marginBottom: 6, display: "flex", alignItems: "center", gap: 5 }}>
                    {day}
                    {isToday2 && <span style={{ background: BROWN, borderRadius: "50%", width: 6, height: 6, display: "inline-block" }} />}
                  </div>
                  {dayAppts.length > 0 && (
                    <div style={{ display: "flex", flexDirection: "column", gap: 3 }}>
                      {dayAppts.slice(0, 3).map(a => {
                        const gi = staff.findIndex(s => s.id === a.groomer_id)
                        const pal = CARD_COLORS[(gi >= 0 ? gi : 0) % CARD_COLORS.length]
                        return (
                          <div key={a.id} style={{ background: pal.light, border: `1px solid ${pal.border}`, borderRadius: 4, padding: "3px 6px", fontSize: 10, fontWeight: 600, color: pal.bg, whiteSpace: "nowrap", overflow: "hidden", textOverflow: "ellipsis" }}>
                            {a.dog_name || a.customer_name || "Appt"}
                          </div>
                        )
                      })}
                      {dayAppts.length > 3 && (
                        <div style={{ fontSize: 10, color: "#555", paddingLeft: 2 }}>+{dayAppts.length - 3} more</div>
                      )}
                    </div>
                  )}
                </div>
              )
            })}
          </div>
        </div>
      ) : viewMode === "week" ? (
        /*  Week View  */
        <div style={{ flex: 1, display: "flex", flexDirection: "column", overflow: "hidden" }}>
          {/* Day headers */}
          <div style={{ display: "flex", borderBottom: "1px solid #111", background: "#080808", flexShrink: 0, overflowX: "auto" }}>
            {Array.from({ length: 7 }, (_, i) => {
              const wd = new Date(weekStart); wd.setDate(wd.getDate() + i)
              const dStr = toISODate(wd)
              const isTodayW = dStr === todayStr
              const cnt = (weekData[dStr] ?? []).length
              return (
                <div key={i} onClick={() => goToDay(dStr)} style={{
                  flex: 1, minWidth: 90, padding: "10px 10px 12px", cursor: "pointer",
                  borderRight: "1px solid #111",
                  borderTop: `2px solid ${isTodayW ? BROWN : "transparent"}`,
                  background: isTodayW ? "#2a1a0a" : "transparent",
                }}>
                  <div style={{ fontSize: 10, fontWeight: 700, textTransform: "uppercase", letterSpacing: 0.5, color: isTodayW ? BROWN : "#444" }}>{DAY_NAMES[wd.getDay()]}</div>
                  <div style={{ fontSize: 20, fontWeight: 900, color: isTodayW ? BROWN : "#fff", lineHeight: 1.2, marginTop: 2 }}>{wd.getDate()}</div>
                  {cnt > 0 && <div style={{ fontSize: 9, color: "#555", fontWeight: 600, marginTop: 2 }}>{cnt} appt{cnt !== 1 ? "s" : ""}</div>}
                </div>
              )
            })}
          </div>
          {/* Appointment cards per day */}
          <div style={{ flex: 1, overflowY: "auto", overflowX: "auto" }}>
            <div style={{ display: "flex", minWidth: 630, minHeight: "100%" }}>
              {Array.from({ length: 7 }, (_, i) => {
                const wd = new Date(weekStart); wd.setDate(wd.getDate() + i)
                const dStr = toISODate(wd)
                const isTodayW = dStr === todayStr
                const dayAppts = (weekData[dStr] ?? []).slice().sort((a, b) => (toMinutes(a.requested_time) ?? 0) - (toMinutes(b.requested_time) ?? 0))
                return (
                  <div key={i} style={{ flex: 1, minWidth: 90, borderRight: "1px solid #111", background: isTodayW ? "#0d0a07" : "#050505", padding: "8px 5px", display: "flex", flexDirection: "column", gap: 4 }}>
                    {dayAppts.length === 0
                      ? <div style={{ fontSize: 10, color: "#181818", textAlign: "center", paddingTop: 28 }}>—</div>
                      : dayAppts.map(appt => {
                          const gi = staff.findIndex(s => s.id === appt.groomer_id)
                          const pal = CARD_COLORS[(gi >= 0 ? gi : 0) % CARD_COLORS.length]
                          const startMin = toMinutes(appt.requested_time)
                          const badge = STATUS_BADGE[appt.status] ?? STATUS_BADGE.new
                          return (
                            <div key={appt.id} onClick={() => setSelected(appt)}
                              style={{ background: pal.light, border: `1px solid ${pal.border}`, borderLeft: `3px solid ${pal.bg}`, borderRadius: 7, padding: "7px 7px", cursor: "pointer" }}
                              onMouseEnter={e => (e.currentTarget.style.filter = "brightness(1.3)")}
                              onMouseLeave={e => (e.currentTarget.style.filter = "brightness(1)")}>
                              <div style={{ fontSize: 11, fontWeight: 800, color: "#fff", whiteSpace: "nowrap", overflow: "hidden", textOverflow: "ellipsis" }}>{appt.dog_name || "Dog"}</div>
                              {startMin !== null && <div style={{ fontSize: 9, color: "#777", marginTop: 1 }}>{fmtTime(startMin)}</div>}
                              {appt.service_type && <div style={{ fontSize: 9, color: pal.bg, fontWeight: 700, marginTop: 1, whiteSpace: "nowrap", overflow: "hidden", textOverflow: "ellipsis" }}>{appt.service_type}</div>}
                              <div style={{ marginTop: 4 }}>
                                <span style={{ background: badge.bg, color: badge.color, fontSize: 8, fontWeight: 800, padding: "1px 5px", borderRadius: 3 }}>{badge.label}</span>
                              </div>
                            </div>
                          )
                        })
                    }
                  </div>
                )
              })}
            </div>
          </div>
        </div>
      ) : (
        /*  Day View  */
        <div ref={gridRef} style={{ flex: 1, overflowY: "auto", overflowX: "auto" }}>
          <div style={{ display: "flex", minWidth: Math.max(600, visibleCols.length * 180 + 60) }}>
            {/* Time gutter */}
            <div style={{ flexShrink: 0, width: 60 }}>
              <div style={{ height: 80, borderBottom: "1px solid #111", borderRight: "1px solid #111" }} />
              <div style={{ position: "relative", height: (END_HOUR - START_HOUR) * PX_PER_HOUR, borderRight: "1px solid #111" }}>
                {HOURS.map(h => (
                  <div key={h} style={{ position: "absolute", top: topPx(h * 60) - 8, left: 0, right: 0, paddingRight: 10, textAlign: "right" }}>
                    <span style={{ fontSize: 10, color: "#333", fontWeight: 600 }}>
                      {h === 12 ? "12 PM" : h > 12 ? `${h - 12} PM` : `${h} AM`}
                    </span>
                  </div>
                ))}
              </div>
            </div>

            {/* Staff columns */}
            {loading ? (
              <div style={{ flex: 1, display: "flex", alignItems: "center", justifyContent: "center", color: "#555", fontSize: 14, padding: 60 }}>Loading schedule...</div>
            ) : visibleCols.length === 0 ? (
              <div style={{ flex: 1, display: "flex", flexDirection: "column", alignItems: "center", justifyContent: "center", color: "#333", gap: 8, padding: 60 }}>
                <div style={{ fontSize: 32, marginBottom: 4, color: "#444" }}>—</div>
                <div style={{ fontSize: 15, fontWeight: 700, color: "#444" }}>No groomers added yet</div>
                <div style={{ fontSize: 12, color: "#333" }}>Add staff from the Staff tab — each groomer gets their own column</div>
              </div>
            ) : (
              visibleCols.map(col => {
                const colAppts = byGroomer[col.id ?? "__none__"] ?? []
                const bookedMin = colAppts.reduce((s, a) => s + (a.duration_minutes ?? 120), 0)
                const totalMin = (END_HOUR - START_HOUR) * 60
                const pct = Math.round((bookedMin / totalMin) * 100)
                const palette = CARD_COLORS[col.colorIdx]

                return (
                  <div key={col.id ?? "__none__"} style={{ flex: 1, minWidth: 170, borderRight: "1px solid #0f0f0f" }}>
                    <div style={{ height: 80, borderBottom: "1px solid #111", padding: "12px 14px", display: "flex", alignItems: "center", gap: 12, background: col.id ? palette.bg + "0a" : "transparent", position: "sticky", top: 0, zIndex: 10 }}>
                      <div style={{ width: 40, height: 40, borderRadius: "50%", flexShrink: 0, background: col.id ? palette.bg + "33" : "#111", border: `2px solid ${col.id ? palette.bg + "66" : "#1a1a1a"}`, display: "flex", alignItems: "center", justifyContent: "center", fontSize: 14, fontWeight: 900, color: col.id ? palette.bg : "#333" }}>
                        {col.id ? initials(col.name) : "—"}
                      </div>
                      <div style={{ flex: 1, minWidth: 0 }}>
                        <div style={{ fontSize: 13, fontWeight: 700, color: col.id ? "#fff" : "#444", whiteSpace: "nowrap", overflow: "hidden", textOverflow: "ellipsis" }}>{col.name}</div>
                        {col.id && (
                          <div style={{ display: "flex", alignItems: "center", gap: 6, marginTop: 3 }}>
                            <div style={{ flex: 1, height: 3, background: "#111", borderRadius: 2, overflow: "hidden" }}>
                              <div style={{ height: "100%", width: `${pct}%`, background: pct > 75 ? "#e05555" : pct > 50 ? BROWN : "#50c8a0", borderRadius: 2, transition: "width 0.3s" }} />
                            </div>
                            <span style={{ fontSize: 9, color: pct > 75 ? "#e05555" : pct > 50 ? BROWN : "#50c8a0", fontWeight: 800, flexShrink: 0 }}>{pct}%</span>
                          </div>
                        )}
                      </div>
                    </div>

                    <div style={{ position: "relative", height: (END_HOUR - START_HOUR) * PX_PER_HOUR }}>
                      {HOURS.map(h => <div key={h} style={{ position: "absolute", top: topPx(h * 60), left: 0, right: 0, height: 1, background: "#111" }} />)}
                      {HOURS.map(h => <div key={`h${h}`} style={{ position: "absolute", top: topPx(h * 60 + 30), left: 0, right: 0, height: 1, background: "#0f0f0f" }} />)}
                      {SLOTS.map(min => (
                        <div key={min} onClick={() => { setForm({ ...EMPTY_FORM, groomer_id: col.id ?? "", start_time_minutes: min, appointment_date: dateStr }); setShowBook(true) }}
                          style={{ position: "absolute", top: topPx(min), left: 0, right: 0, height: PX_PER_HOUR / 2, cursor: "pointer" }}
                          onMouseEnter={e => (e.currentTarget.style.background = "#ffffff04")}
                          onMouseLeave={e => (e.currentTarget.style.background = "transparent")} />
                      ))}
                      {isToday && nowMin >= START_HOUR * 60 && nowMin <= END_HOUR * 60 && (
                        <div style={{ position: "absolute", top: topPx(nowMin), left: 0, right: 0, height: 2, background: "#e05555", zIndex: 5, pointerEvents: "none" }}>
                          <div style={{ position: "absolute", left: -5, top: -4, width: 10, height: 10, borderRadius: "50%", background: "#e05555" }} />
                        </div>
                      )}
                      {colAppts.map(appt => {
                        const startMin = toMinutes(appt.requested_time) ?? (10 * 60)
                        const dur = appt.duration_minutes ?? 120
                        const height = Math.max((dur / 60) * PX_PER_HOUR - 6, 28)
                        const endMin = startMin + dur
                        const badge = STATUS_BADGE[appt.status] ?? STATUS_BADGE.new
                        return (
                          <div key={appt.id} onClick={e => { e.stopPropagation(); setSelected(appt) }}
                            style={{ position: "absolute", top: topPx(startMin) + 2, left: 4, right: 4, height, background: palette.light, border: `1px solid ${palette.border}`, borderLeft: `3px solid ${palette.bg}`, borderRadius: 8, padding: "6px 8px", cursor: "pointer", overflow: "hidden", zIndex: 2, transition: "filter 0.15s" }}
                            onMouseEnter={e => (e.currentTarget.style.filter = "brightness(1.3)")}
                            onMouseLeave={e => (e.currentTarget.style.filter = "brightness(1)")}>
                            <div style={{ fontSize: 12, fontWeight: 800, color: "#fff", lineHeight: 1.2, whiteSpace: "nowrap", overflow: "hidden", textOverflow: "ellipsis" }}>{appt.dog_name || "Dog"}</div>
                            {height > 38 && <div style={{ fontSize: 10, color: "#999", marginTop: 1, whiteSpace: "nowrap", overflow: "hidden", textOverflow: "ellipsis" }}>{appt.customer_name || appt.customer_phone}</div>}
                            {height > 54 && appt.service_type && <div style={{ fontSize: 10, color: palette.bg, fontWeight: 700, marginTop: 2, whiteSpace: "nowrap", overflow: "hidden", textOverflow: "ellipsis" }}>{appt.service_type}</div>}
                            {height > 70 && <div style={{ fontSize: 9, color: "#444", marginTop: 2 }}>{fmtTime(startMin)} – {fmtTime(endMin)}</div>}
                            <div style={{ position: "absolute", bottom: 4, right: 6, display: "flex", gap: 3, alignItems: "center" }}>
                              {appt.deposit_status === "paid" && <span style={{ background: "#50c8a022", color: "#50c8a0", fontSize: 8, fontWeight: 800, padding: "1px 4px", borderRadius: 3 }}>$</span>}
                              <span style={{ background: badge.bg, color: badge.color, fontSize: 8, fontWeight: 800, padding: "1px 5px", borderRadius: 3 }}>{badge.label}</span>
                            </div>
                          </div>
                        )
                      })}
                    </div>
                  </div>
                )
              })
            )}
          </div>
        </div>
      )}

      {/*  Booking modal  */}
      {showBook && (
        <div style={{ position: "fixed", inset: 0, background: "rgba(0,0,0,0.8)", zIndex: 300, display: "flex", alignItems: "flex-start", justifyContent: "center", padding: "16px 16px", paddingTop: "calc(env(safe-area-inset-top) + 16px)", overflowY: "auto" }}>
          <div style={{ background: "#0d0d0d", border: "1px solid #1a1a1a", borderRadius: 16, width: "100%", maxWidth: 500, maxHeight: "calc(100vh - env(safe-area-inset-top) - env(safe-area-inset-bottom) - 40px)", overflowY: "auto" }}>
            <div style={{ padding: "18px 22px", borderBottom: "1px solid #111", display: "flex", justifyContent: "space-between", alignItems: "center" }}>
              <div>
                <h2 style={{ margin: 0, fontSize: 16, fontWeight: 800 }}>New Appointment</h2>
                <div style={{ fontSize: 12, color: "#555", marginTop: 2 }}>{dayLabel}</div>
              </div>
              <button onClick={() => setShowBook(false)} style={{ background: "#111", border: "1px solid #1a1a1a", borderRadius: 8, padding: "7px", color: "#555", cursor: "pointer", display: "flex" }}><X size={14} /></button>
            </div>
            <div style={{ padding: "18px 22px", display: "flex", flexDirection: "column", gap: 14 }}>
              <div>
                <label style={labelStyle}>Groomer</label>
                <div style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
                  <div onClick={() => setForm(f => ({ ...f, groomer_id: "" }))}
                    style={{ display: "flex", alignItems: "center", gap: 8, padding: "8px 12px", borderRadius: 8, cursor: "pointer", background: form.groomer_id === "" ? "#1a1a1a" : "transparent", border: `1px solid ${form.groomer_id === "" ? BROWN + "55" : "#1a1a1a"}` }}>
                    <div style={{ width: 28, height: 28, borderRadius: "50%", background: "#111", border: "1px solid #222", display: "flex", alignItems: "center", justifyContent: "center", fontSize: 10, color: "#444" }}>—</div>
                    <span style={{ fontSize: 12, color: "#555" }}>Unassigned</span>
                  </div>
                  {staff.map((s, i) => {
                    const p = CARD_COLORS[i % CARD_COLORS.length]
                    const active = form.groomer_id === s.id
                    return (
                      <div key={s.id} onClick={() => setForm(f => ({ ...f, groomer_id: s.id }))}
                        style={{ display: "flex", alignItems: "center", gap: 8, padding: "8px 12px", borderRadius: 8, cursor: "pointer", background: active ? p.bg + "15" : "transparent", border: `1px solid ${active ? p.border : "#1a1a1a"}` }}>
                        <div style={{ width: 28, height: 28, borderRadius: "50%", background: p.bg + "33", border: `1px solid ${p.border}`, display: "flex", alignItems: "center", justifyContent: "center", fontSize: 11, fontWeight: 800, color: p.bg }}>{initials(s.name)}</div>
                        <span style={{ fontSize: 12, color: active ? "#fff" : "#888" }}>{s.name}</span>
                      </div>
                    )
                  })}
                </div>
              </div>
              <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr 1fr", gap: 12 }}>
                <div>
                  <label style={labelStyle}>Date</label>
                  <input type="date" value={form.appointment_date} onChange={e => setForm(f => ({ ...f, appointment_date: e.target.value }))} style={inputStyle} />
                </div>
                <div>
                  <label style={labelStyle}>Start Time</label>
                  <select value={form.start_time_minutes} onChange={e => setForm(f => ({ ...f, start_time_minutes: +e.target.value }))} style={inputStyle}>
                    {SLOTS.map(m => <option key={m} value={m}>{fmtTime(m)}</option>)}
                  </select>
                </div>
                <div>
                  <label style={labelStyle}>Duration</label>
                  <select value={form.duration_minutes} onChange={e => setForm(f => ({ ...f, duration_minutes: +e.target.value }))} style={inputStyle}>
                    {DURATIONS.map(d => <option key={d} value={d}>{Math.floor(d / 60)}h{d % 60 ? ` ${d % 60}m` : ""}</option>)}
                  </select>
                </div>
              </div>
              <div>
                <label style={labelStyle}>Service</label>
                <div style={{ display: "flex", gap: 6, flexWrap: "wrap" }}>
                  {SERVICES.map(s => (
                    <button key={s} onClick={() => setForm(f => ({ ...f, service_type: s }))} style={{ background: form.service_type === s ? BROWN + "22" : "#111", border: `1px solid ${form.service_type === s ? BROWN + "55" : "#1a1a1a"}`, borderRadius: 6, padding: "6px 10px", color: form.service_type === s ? BROWN : "#555", fontSize: 11, fontWeight: 600, cursor: "pointer" }}>{s}</button>
                  ))}
                </div>
              </div>
              <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 12 }}>
                <div><label style={labelStyle}>Owner Name</label><input value={form.customer_name} onChange={e => setForm(f => ({ ...f, customer_name: e.target.value }))} placeholder="Sarah" style={inputStyle} /></div>
                <div><label style={labelStyle}>Phone</label><input value={form.customer_phone} onChange={e => setForm(f => ({ ...f, customer_phone: e.target.value }))} placeholder="+1 248 555 0000" style={inputStyle} /></div>
              </div>
              <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 12 }}>
                <div><label style={labelStyle}>Dog Name</label><input value={form.dog_name} onChange={e => setForm(f => ({ ...f, dog_name: e.target.value }))} placeholder="Max" style={inputStyle} /></div>
                <div><label style={labelStyle}>Breed</label><input value={form.breed} onChange={e => setForm(f => ({ ...f, breed: e.target.value }))} placeholder="Goldendoodle" style={inputStyle} /></div>
              </div>
              <div>
                <label style={labelStyle}>Notes</label>
                <textarea value={form.notes} onChange={e => setForm(f => ({ ...f, notes: e.target.value }))} rows={2} placeholder="Behavioral notes, special requests..." style={{ ...inputStyle, resize: "vertical", fontFamily: "inherit" }} />
              </div>
              <button onClick={save} disabled={saving} style={{ background: BROWN, border: "none", borderRadius: 10, padding: "13px", color: "#fff", fontSize: 14, fontWeight: 700, cursor: saving ? "not-allowed" : "pointer", opacity: saving ? 0.7 : 1 }}>
                {saving ? "Booking..." : `Confirm — ${fmtTime(form.start_time_minutes)}, ${Math.floor(form.duration_minutes / 60)}h${form.duration_minutes % 60 ? form.duration_minutes % 60 + "m" : ""}`}
              </button>
            </div>
          </div>
        </div>
      )}

      {/*  Appointment detail  */}
      {selected && (() => {
        const badge = STATUS_BADGE[selected.status] ?? STATUS_BADGE.new
        const groomerIdx = staff.findIndex(s => s.id === selected.groomer_id)
        const palette = CARD_COLORS[groomerIdx >= 0 ? groomerIdx % CARD_COLORS.length : 0]
        return (
          <div style={{ position: "fixed", inset: 0, background: "rgba(0,0,0,0.8)", zIndex: 300, display: "flex", alignItems: "flex-start", justifyContent: "center", padding: "16px 16px", paddingTop: "calc(env(safe-area-inset-top) + 16px)", overflowY: "auto" }} onClick={() => setSelected(null)}>
            <div style={{ background: "#0d0d0d", border: `1px solid ${palette.border}`, borderRadius: 16, width: "100%", maxWidth: 380, padding: 24 }} onClick={e => e.stopPropagation()}>
              <div style={{ display: "flex", justifyContent: "space-between", alignItems: "flex-start", marginBottom: 18 }}>
                <div>
                  <div style={{ fontSize: 22, fontWeight: 900, color: "#fff" }}>{selected.dog_name || "Dog"}</div>
                  <div style={{ fontSize: 13, color: "#666", marginTop: 3 }}>{selected.customer_name} · {selected.customer_phone}</div>
                </div>
                <button onClick={() => setSelected(null)} style={{ background: "#111", border: "1px solid #1a1a1a", borderRadius: 8, padding: "7px", color: "#555", cursor: "pointer", display: "flex" }}><X size={14} /></button>
              </div>
              <div style={{ display: "flex", flexDirection: "column", gap: 10 }}>
                {([["Service", selected.service_type], ["Breed", selected.breed], ["Time", selected.requested_time ? `${selected.requested_time} · ${selected.duration_minutes ?? 120} min` : null], ["Notes", selected.notes]] as [string, string | null][]).filter(r => r[1]).map(([label, val]) => (
                  <div key={label} style={{ display: "flex", justifyContent: "space-between", fontSize: 13, gap: 16 }}>
                    <span style={{ color: "#555", flexShrink: 0 }}>{label}</span>
                    <span style={{ color: "#ccc", fontWeight: 600, textAlign: "right" }}>{val}</span>
                  </div>
                ))}
                <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", fontSize: 13 }}>
                  <span style={{ color: "#555" }}>Status</span>
                  <span style={{ background: badge.bg, color: badge.color, padding: "4px 12px", borderRadius: 20, fontSize: 11, fontWeight: 700 }}>{badge.label}</span>
                </div>
                {selected.deposit_status === "paid" && <div style={{ background: "#50c8a015", border: "1px solid #50c8a030", borderRadius: 8, padding: "10px 14px", color: "#50c8a0", fontSize: 13, fontWeight: 600, textAlign: "center" }}> Deposit Paid</div>}
                {selected.groomer_id && (
                  <div style={{ display: "flex", justifyContent: "space-between", fontSize: 13 }}>
                    <span style={{ color: "#555" }}>Groomer</span>
                    <div style={{ display: "flex", alignItems: "center", gap: 6 }}>
                      <div style={{ width: 22, height: 22, borderRadius: "50%", background: palette.bg + "33", border: `1px solid ${palette.border}`, display: "flex", alignItems: "center", justifyContent: "center", fontSize: 9, fontWeight: 800, color: palette.bg }}>{initials(staff.find(s => s.id === selected.groomer_id)?.name ?? "?")}</div>
                      <span style={{ color: "#ccc", fontWeight: 600 }}>{staff.find(s => s.id === selected.groomer_id)?.name ?? "Unknown"}</span>
                    </div>
                  </div>
                )}
              </div>
            </div>
          </div>
        )
      })()}
    </div>
  )
}
