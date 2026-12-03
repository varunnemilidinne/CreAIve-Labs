"use client"

import { useEffect, useRef, useState } from "react"
import { supabase } from "@/lib/supabase"
import { ChevronLeft, ChevronRight, Repeat2, Navigation } from "lucide-react"

const ACCENT = "#50c8a0"
const ACCENT_BG = "#1a3a1a"
const PX_PER_HOUR = 96
const START_HOUR = 7
const END_HOUR = 18

const CARD_COLORS = [
  { bg: "#1a3a1a", border: "#50c8a0", text: "#50c8a0" },
  { bg: "#1a2a3a", border: "#4a9edd", text: "#4a9edd" },
  { bg: "#2a1a3a", border: "#9b6edc", text: "#9b6edc" },
  { bg: "#3a2a1a", border: "#c47a2b", text: "#c47a2b" },
  { bg: "#1a3a2a", border: "#40b09a", text: "#40b09a" },
  { bg: "#2a1a1a", border: "#dc6e6e", text: "#dc6e6e" },
]

const SERVICE_TYPES = ["Lawn Mowing", "Landscaping Design", "Tree Trimming", "Irrigation", "Cleanup", "Fertilization", "Snow Removal", "Other"]
const STATUS_BADGE: Record<string, { bg: string; color: string; label: string }> = {
  scheduled:   { bg: "#1a2a3a", color: "#4a9edd", label: "Scheduled" },
  in_progress: { bg: "#1a3a1a", color: "#50c8a0", label: "In Progress" },
  completed:   { bg: "#1a1a1a", color: "#555",    label: "Completed" },
  cancelled:   { bg: "#2a1a1a", color: "#e05555", label: "Cancelled" },
  overdue:     { bg: "#2a1500", color: "#f59e0b", label: "Overdue" },
}

const DAY_NAMES = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"]
const MONTH_NAMES = ["January","February","March","April","May","June","July","August","September","October","November","December"]

interface Crew { id: string; full_name: string; email: string }
interface Job {
  id: string; title: string; client_name: string; client_phone: string
  service_type: string; status: string; scheduled_date: string
  scheduled_time: string | null; duration_minutes: number | null
  crew_member_id: string | null; job_value: number | null
  address: string | null; recurrence_type: string | null; recurrence_day: number | null; parent_job_id: string | null
}

function initials(name: string) { return name.split(" ").map(w => w[0]).join("").toUpperCase().slice(0, 2) }
function topPx(m: number) { return ((m - START_HOUR * 60) / 60) * PX_PER_HOUR }
function timeToMin(t: string) { const [h, m] = t.split(":").map(Number); return h * 60 + (m || 0) }
function fmt12(t: string) { const [h, m] = t.split(":").map(Number); const ap = h >= 12 ? "pm" : "am"; return `${h % 12 || 12}:${String(m).padStart(2, "0")}${ap}` }

const HOURS = Array.from({ length: END_HOUR - START_HOUR }, (_, i) => START_HOUR + i)
const TOTAL_H = END_HOUR - START_HOUR

export default function LandscapingSchedule() {
  const [crew, setCrew] = useState<Crew[]>([])
  const [jobs, setJobs] = useState<Job[]>([])
  const [userId, setUserId] = useState("")
  const [selectedDate, setSelectedDate] = useState(new Date().toISOString().split("T")[0])
  const [viewMode, setViewMode] = useState<"day" | "month">("day")
  const [viewMonth, setViewMonth] = useState(() => new Date())
  const [nowMin, setNowMin] = useState(0)
  const [showModal, setShowModal] = useState(false)
  const [saving, setSaving] = useState(false)
  const [editJob, setEditJob] = useState<Job | null>(null)
  const gridRef = useRef<HTMLDivElement>(null)

  const [form, setForm] = useState({
    title: "", client_name: "", client_phone: "", service_type: "Lawn Mowing",
    scheduled_date: new Date().toISOString().split("T")[0],
    scheduled_time: "09:00", duration_minutes: 240, crew_member_id: "",
    job_value: "", status: "scheduled", address: "",
    recurrence_type: "", recurrence_day: -1,
  })
  const [tenantId, setTenantId] = useState("")
  const [optimizing, setOptimizing] = useState(false)
  const [routeOrder, setRouteOrder] = useState<string[] | null>(null)

  useEffect(() => {
    const update = () => { const now = new Date(); setNowMin(now.getHours() * 60 + now.getMinutes()) }
    update(); const t = setInterval(update, 60000); return () => clearInterval(t)
  }, [])

  useEffect(() => {
    supabase.auth.getSession().then(async ({ data: { session } }) => {
      if (!session) return
      setUserId(session.user.id)
      const tok = session.access_token
      const { data: profile } = await supabase.from("profiles").select("tenant_id").eq("id", session.user.id).single()
      setTenantId(profile?.tenant_id ?? "")
      const [r1, r2, jobsRes] = await Promise.all([
        fetch("/api/crew?role=landscaping_crew", { headers: { authorization: `Bearer ${tok}` } }).then(r => r.json()),
        fetch("/api/crew?role=landscaping_staff", { headers: { authorization: `Bearer ${tok}` } }).then(r => r.json()),
        supabase.from("landscaping_projects").select("*").eq("user_id", session.user.id),
      ])
      const allCrew = [...(r1.crew ?? []), ...(r2.crew ?? [])].map((c: any) => ({ id: c.id, full_name: c.name, email: c.email }))
      setCrew(allCrew)
      setJobs(jobsRes.data ?? [])
    })
  }, [])

  useEffect(() => {
    if (gridRef.current && nowMin >= START_HOUR * 60 && nowMin <= END_HOUR * 60) {
      gridRef.current.scrollTop = topPx(nowMin) - 100
    }
  }, [nowMin, crew])

  const dayJobs = jobs.filter(j => j.scheduled_date === selectedDate)

  // Month view data
  const mYear = viewMonth.getFullYear()
  const mMonth = viewMonth.getMonth()
  const firstWeekday = new Date(mYear, mMonth, 1).getDay()
  const daysInMonth = new Date(mYear, mMonth + 1, 0).getDate()
  const monthCells: (number | null)[] = [...Array(firstWeekday).fill(null), ...Array.from({ length: daysInMonth }, (_, i) => i + 1)]
  while (monthCells.length % 7 !== 0) monthCells.push(null)
  const todayStr = new Date().toISOString().split("T")[0]

  function crewJobs(crewId: string | null) { return dayJobs.filter(j => (j.crew_member_id ?? null) === crewId) }
  function crewCapacity(crewId: string) {
    const mins = crewJobs(crewId).reduce((s, j) => s + (j.duration_minutes ?? 240), 0)
    return Math.min(100, Math.round((mins / ((END_HOUR - START_HOUR) * 60)) * 100))
  }

  function openNew() {
    setEditJob(null)
    setForm({ title: "", client_name: "", client_phone: "", service_type: "Lawn Mowing", scheduled_date: selectedDate, scheduled_time: "09:00", duration_minutes: 240, crew_member_id: crew[0]?.id ?? "", job_value: "", status: "scheduled", address: "", recurrence_type: "", recurrence_day: -1 })
    setShowModal(true)
  }

  function openEdit(j: Job) {
    setEditJob(j)
    setForm({ title: j.title, client_name: j.client_name, client_phone: j.client_phone ?? "", service_type: j.service_type, scheduled_date: j.scheduled_date ?? selectedDate, scheduled_time: j.scheduled_time?.slice(0, 5) ?? "09:00", duration_minutes: j.duration_minutes ?? 240, crew_member_id: j.crew_member_id ?? "", job_value: j.job_value ? String(j.job_value) : "", status: j.status, address: j.address ?? "", recurrence_type: j.recurrence_type ?? "", recurrence_day: j.recurrence_day ?? -1 })
    setShowModal(true)
  }

  async function optimizeRoute() {
    const jobsWithAddr = dayJobs.filter(j => j.address || j.client_name).map(j => ({ id: j.id, title: j.title, client_name: j.client_name, address: j.address ?? "", lat: null, lng: null, scheduled_time: j.scheduled_time, job_value: j.job_value }))
    if (jobsWithAddr.length < 2) return
    setOptimizing(true)
    try {
      const res = await fetch("/api/landscaping/optimize-route", {
        method: "POST", headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ jobs: jobsWithAddr, origin_address: "" }),
      })
      const json = await res.json()
      if (json.ordered_jobs) setRouteOrder(json.ordered_jobs.map((j: any) => j.id))
    } catch {}
    setOptimizing(false)
  }

  async function saveJob(e: React.FormEvent) {
    e.preventDefault(); setSaving(true)
    const jobValue = form.job_value ? parseFloat(form.job_value) : null
    const payload = {
      ...form, user_id: userId, job_value: jobValue,
      crew_member_id: form.crew_member_id || null,
      recurrence_type: form.recurrence_type || null,
      recurrence_day: form.recurrence_day >= 0 ? form.recurrence_day : null,
      address: form.address || null,
    }
    const wasCompleted = editJob && editJob.status !== "completed" && form.status === "completed"
    const isNew = !editJob
    if (editJob) {
      await supabase.from("landscaping_projects").update(payload).eq("id", editJob.id)
      setJobs(prev => prev.map(j => j.id === editJob.id ? { ...j, ...payload } as Job : j))
    } else {
      const { data } = await supabase.from("landscaping_projects").insert(payload).select().single()
      if (data) setJobs(prev => [...prev, data as Job])
    }

    // Auto-invoice when job marked complete
    if (wasCompleted && editJob && jobValue) {
      fetch("/api/landscaping/invoice", {
        method: "POST", headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          user_id: userId, tenant_id: tenantId, job_id: editJob.id,
          client_name: form.client_name, client_phone: form.client_phone || null,
          address: form.address || null,
          line_items: [{ description: form.service_type, qty: 1, unit_price: jobValue }],
          tax_rate: 0, send_now: !!form.client_phone,
        }),
      }).catch(() => {})
    }

    // Auto-create next recurring instance when marked complete
    if (wasCompleted && form.recurrence_type && editJob) {
      const base = new Date(form.scheduled_date)
      let nextDate: Date
      if (form.recurrence_type === "weekly") nextDate = new Date(base.getTime() + 7 * 86400000)
      else if (form.recurrence_type === "biweekly") nextDate = new Date(base.getTime() + 14 * 86400000)
      else { nextDate = new Date(base); nextDate.setMonth(nextDate.getMonth() + 1) }
      const nextStr = nextDate.toISOString().split("T")[0]
      const hasNext = jobs.some(j => j.parent_job_id === editJob.id && j.scheduled_date === nextStr)
      if (!hasNext) {
        const { data: next } = await supabase.from("landscaping_projects").insert({
          ...payload, id: undefined, scheduled_date: nextStr, status: "scheduled",
          parent_job_id: editJob.id,
        }).select().single()
        if (next) setJobs(prev => [...prev, next as Job])
      }
    }
    // Notify assigned crew member
    if (payload.crew_member_id) {
      const crewMember = crew.find(c => c.id === payload.crew_member_id)
      fetch("/api/push/notify", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          userId: payload.crew_member_id,
          title: isNew ? "New Job Assigned" : "Job Updated",
          body: `${payload.title} — ${payload.scheduled_date}${payload.scheduled_time ? ` at ${payload.scheduled_time.slice(0,5)}` : ""}`,
          tag: "landscaping-job",
        }),
      }).catch(() => {})
    }
    setSaving(false); setShowModal(false)
  }

  async function deleteJob() {
    if (!editJob) return
    await supabase.from("landscaping_projects").delete().eq("id", editJob.id)
    setJobs(prev => prev.filter(j => j.id !== editJob.id)); setShowModal(false)
  }

  const columns: { id: string | null; name: string; colorIdx: number }[] = [
    ...(crew.length === 0 ? [{ id: null, name: "Unassigned", colorIdx: 0 }] : crew.map((c, i) => ({ id: c.id, name: c.full_name, colorIdx: i % CARD_COLORS.length }))),
  ]
  const unassignedJobs = crewJobs(null)
  if (crew.length > 0 && unassignedJobs.length > 0) columns.push({ id: null, name: "Unassigned", colorIdx: 5 })

  const COL_W = 220
  const isToday = selectedDate === todayStr

  return (
    <div style={{ padding: "24px 28px", minHeight: "100vh" }}>
      {/* Header */}
      <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", marginBottom: 20, flexWrap: "wrap", gap: 12 }}>
        <div>
          <h1 style={{ fontSize: 22, fontWeight: 800, marginBottom: 2 }}>Schedule</h1>
          <p style={{ color: "#555", fontSize: 13 }}>Crew columns · click a day to jump</p>
        </div>
        <div style={{ display: "flex", gap: 8, alignItems: "center", flexWrap: "wrap" }}>
          {/* View toggle */}
          <div style={{ display: "flex", background: "#111", border: "1px solid #1a1a1a", borderRadius: 8, overflow: "hidden" }}>
            {(["day", "month"] as const).map(v => (
              <button key={v} onClick={() => setViewMode(v)} style={{ padding: "7px 14px", background: viewMode === v ? ACCENT_BG : "transparent", border: "none", color: viewMode === v ? ACCENT : "#555", fontSize: 12, fontWeight: 700, cursor: "pointer", textTransform: "capitalize" }}>{v}</button>
            ))}
          </div>
          {viewMode === "day" ? (
            <>
              <button onClick={() => setSelectedDate(todayStr)} style={{ background: "#111", border: "1px solid #1a1a1a", borderRadius: 8, padding: "7px 12px", color: isToday ? ACCENT : "#555", fontSize: 12, fontWeight: 700, cursor: "pointer" }}>Today</button>
              <input type="date" value={selectedDate} onChange={e => setSelectedDate(e.target.value)}
                style={{ background: "#111", border: "1px solid #222", borderRadius: 8, padding: "8px 12px", color: "#fff", fontSize: 13, cursor: "pointer" }} />
            </>
          ) : (
            <div style={{ display: "flex", alignItems: "center", gap: 6 }}>
              <button onClick={() => setViewMonth(d => new Date(d.getFullYear(), d.getMonth() - 1, 1))} style={{ background: "#111", border: "1px solid #1a1a1a", borderRadius: 7, padding: "7px 9px", color: "#888", cursor: "pointer", display: "flex" }}><ChevronLeft size={14} /></button>
              <span style={{ fontWeight: 700, fontSize: 14, color: "#fff", minWidth: 150, textAlign: "center" }}>{MONTH_NAMES[mMonth]} {mYear}</span>
              <button onClick={() => setViewMonth(d => new Date(d.getFullYear(), d.getMonth() + 1, 1))} style={{ background: "#111", border: "1px solid #1a1a1a", borderRadius: 7, padding: "7px 9px", color: "#888", cursor: "pointer", display: "flex" }}><ChevronRight size={14} /></button>
            </div>
          )}
          {viewMode === "day" && dayJobs.length > 1 && (
            <button onClick={optimizing ? undefined : optimizeRoute} style={{ display: "flex", alignItems: "center", gap: 6, background: routeOrder ? ACCENT_BG : "#111", border: `1px solid ${routeOrder ? ACCENT : "#333"}`, borderRadius: 8, padding: "9px 14px", color: routeOrder ? ACCENT : "#888", fontSize: 13, cursor: "pointer" }}>
              <Navigation size={14} /> {optimizing ? "Optimizing..." : routeOrder ? "Route Optimized" : "Optimize Route"}
            </button>
          )}
          {routeOrder && <button onClick={() => setRouteOrder(null)} style={{ background: "none", border: "none", color: "#555", fontSize: 12, cursor: "pointer" }}>Reset</button>}
          <button onClick={openNew} style={{ background: ACCENT, border: "none", borderRadius: 8, padding: "9px 18px", color: "#000", fontSize: 13, fontWeight: 700, cursor: "pointer" }}>+ New Job</button>
        </div>
      </div>

      {/*  Month View  */}
      {viewMode === "month" ? (
        <div>
          <div style={{ display: "grid", gridTemplateColumns: "repeat(7, 1fr)", gap: 1, marginBottom: 1 }}>
            {DAY_NAMES.map(d => <div key={d} style={{ padding: "8px 0", textAlign: "center", fontSize: 11, fontWeight: 700, color: "#444", textTransform: "uppercase", letterSpacing: 0.5 }}>{d}</div>)}
          </div>
          <div style={{ display: "grid", gridTemplateColumns: "repeat(7, 1fr)", gap: 1 }}>
            {monthCells.map((day, idx) => {
              if (!day) return <div key={idx} style={{ minHeight: 110, background: "#050505", borderRadius: 6 }} />
              const dateKey = `${mYear}-${String(mMonth + 1).padStart(2, "0")}-${String(day).padStart(2, "0")}`
              const cellJobs = jobs.filter(j => j.scheduled_date === dateKey && j.status !== "cancelled")
              const isToday2 = dateKey === todayStr
              return (
                <div key={idx} onClick={() => { setSelectedDate(dateKey); setViewMode("day") }}
                  style={{ minHeight: 110, background: isToday2 ? "#1a3a1a" : "#0a0a0a", border: `1px solid ${isToday2 ? ACCENT + "55" : "#111"}`, borderRadius: 6, padding: "8px 10px", cursor: "pointer" }}
                  onMouseEnter={e => (e.currentTarget.style.borderColor = ACCENT + "44")}
                  onMouseLeave={e => (e.currentTarget.style.borderColor = isToday2 ? ACCENT + "55" : "#111")}
                >
                  <div style={{ fontSize: 13, fontWeight: isToday2 ? 800 : 600, color: isToday2 ? ACCENT : "#777", marginBottom: 6, display: "flex", alignItems: "center", gap: 5 }}>
                    {day}{isToday2 && <span style={{ width: 6, height: 6, borderRadius: "50%", background: ACCENT, display: "inline-block" }} />}
                  </div>
                  <div style={{ display: "flex", flexDirection: "column", gap: 3 }}>
                    {cellJobs.slice(0, 3).map(j => {
                      const ci = crew.findIndex(c => c.id === j.crew_member_id)
                      const pal = CARD_COLORS[(ci >= 0 ? ci : 0) % CARD_COLORS.length]
                      return (
                        <div key={j.id} style={{ background: pal.bg, border: `1px solid ${pal.border}`, borderRadius: 4, padding: "3px 6px", fontSize: 10, fontWeight: 600, color: pal.text, whiteSpace: "nowrap", overflow: "hidden", textOverflow: "ellipsis" }}>
                          {j.recurrence_type && <Repeat2 size={8} style={{ display: "inline", marginRight: 3 }} />}
                          {j.scheduled_time ? fmt12(j.scheduled_time) + " · " : ""}{j.title}
                        </div>
                      )
                    })}
                    {cellJobs.length > 3 && <div style={{ fontSize: 10, color: "#555", paddingLeft: 2 }}>+{cellJobs.length - 3} more</div>}
                  </div>
                </div>
              )
            })}
          </div>
        </div>
      ) : (
        /*  Day View  */
        <>
          <div style={{ display: "flex", background: "#080808", border: "1px solid #111", borderRadius: 12, overflow: "hidden" }}>
            {/* Time gutter */}
            <div style={{ width: 52, flexShrink: 0, borderRight: "1px solid #111" }}>
              <div style={{ height: 64, borderBottom: "1px solid #111" }} />
              {HOURS.map(h => (
                <div key={h} style={{ height: PX_PER_HOUR, borderBottom: "1px solid #0d0d0d", display: "flex", alignItems: "flex-start", paddingTop: 4, justifyContent: "flex-end", paddingRight: 8 }}>
                  <span style={{ color: "#333", fontSize: 11 }}>{h % 12 || 12}{h < 12 ? "am" : "pm"}</span>
                </div>
              ))}
            </div>

            <div style={{ flex: 1, overflowX: "auto", overflowY: "hidden" }}>
              {/* Sticky header */}
              <div style={{ display: "flex", position: "sticky", top: 0, zIndex: 10, background: "#080808", borderBottom: "1px solid #111", minWidth: columns.length * COL_W }}>
                {columns.map((col, ci) => {
                  const cap = col.id ? crewCapacity(col.id) : 0
                  const pal = CARD_COLORS[col.colorIdx]
                  return (
                    <div key={`${col.id}-${ci}`} style={{ width: COL_W, flexShrink: 0, padding: "12px 14px", borderRight: "1px solid #111", display: "flex", flexDirection: "column", gap: 6 }}>
                      <div style={{ display: "flex", alignItems: "center", gap: 10 }}>
                        <div style={{ width: 36, height: 36, borderRadius: "50%", background: pal.bg, border: `2px solid ${pal.border}`, display: "flex", alignItems: "center", justifyContent: "center", fontSize: 13, fontWeight: 800, color: pal.text, flexShrink: 0 }}>
                          {col.name === "Unassigned" ? "?" : initials(col.name)}
                        </div>
                        <div>
                          <div style={{ fontSize: 13, fontWeight: 700, color: "#ddd" }}>{col.name}</div>
                          <div style={{ fontSize: 11, color: "#555" }}>{crewJobs(col.id).length} job{crewJobs(col.id).length !== 1 ? "s" : ""}</div>
                        </div>
                      </div>
                      {col.id && (
                        <div style={{ display: "flex", alignItems: "center", gap: 6 }}>
                          <div style={{ flex: 1, height: 3, background: "#111", borderRadius: 2, overflow: "hidden" }}>
                            <div style={{ width: `${cap}%`, height: "100%", background: cap > 80 ? "#e05555" : ACCENT, borderRadius: 2 }} />
                          </div>
                          <span style={{ fontSize: 10, color: "#444" }}>{cap}%</span>
                        </div>
                      )}
                    </div>
                  )
                })}
              </div>

              {/* Grid body */}
              <div ref={gridRef} style={{ position: "relative", height: TOTAL_H * PX_PER_HOUR, overflowY: "auto", minWidth: columns.length * COL_W }}>
                {HOURS.map(h => <div key={h} style={{ position: "absolute", top: (h - START_HOUR) * PX_PER_HOUR, left: 0, right: 0, borderTop: "1px solid #0d0d0d", pointerEvents: "none" }} />)}
                {columns.map((_, ci) => <div key={ci} style={{ position: "absolute", top: 0, bottom: 0, left: ci * COL_W, width: 1, background: "#111", pointerEvents: "none" }} />)}
                {isToday && nowMin >= START_HOUR * 60 && nowMin <= END_HOUR * 60 && (
                  <div style={{ position: "absolute", top: topPx(nowMin), left: 0, right: 0, height: 2, background: "#e05555", zIndex: 5, pointerEvents: "none" }}>
                    <div style={{ position: "absolute", left: -5, top: -4, width: 10, height: 10, borderRadius: "50%", background: "#e05555" }} />
                  </div>
                )}
                {columns.map((col, ci) => (
                  crewJobs(col.id).map(j => {
                    if (!j.scheduled_time) return null
                    const startMin = timeToMin(j.scheduled_time)
                    const dur = j.duration_minutes ?? 240
                    const h = (dur / 60) * PX_PER_HOUR - 6
                    const pal = CARD_COLORS[col.colorIdx]
                    const badge = STATUS_BADGE[j.status] ?? STATUS_BADGE.scheduled
                    return (
                      <div key={j.id} onClick={() => openEdit(j)} style={{ position: "absolute", top: topPx(startMin) + 2, left: ci * COL_W + 4, width: COL_W - 8, height: Math.max(h, 28), background: pal.bg, border: `1px solid ${pal.border}`, borderRadius: 8, padding: "6px 10px", cursor: "pointer", overflow: "hidden", boxSizing: "border-box", zIndex: 2 }}
                        onMouseEnter={e => (e.currentTarget.style.filter = "brightness(1.3)")}
                        onMouseLeave={e => (e.currentTarget.style.filter = "")}>
                        <div style={{ fontSize: 12, fontWeight: 700, color: pal.text, whiteSpace: "nowrap", overflow: "hidden", textOverflow: "ellipsis" }}>{j.title}</div>
                        {h > 36 && <div style={{ fontSize: 11, color: "#888", marginTop: 2 }}>{j.client_name}</div>}
                        {h > 52 && <div style={{ fontSize: 11, color: "#555", marginTop: 1 }}>{fmt12(j.scheduled_time)} · {dur >= 60 ? `${Math.floor(dur / 60)}h${dur % 60 ? `${dur % 60}m` : ""}` : `${dur}m`}</div>}
                        {h > 68 && <div style={{ position: "absolute", bottom: 6, right: 8 }}><span style={{ background: badge.bg, color: badge.color, fontSize: 10, fontWeight: 600, padding: "2px 6px", borderRadius: 4 }}>{badge.label}</span></div>}
                      </div>
                    )
                  })
                ))}
              </div>
            </div>
          </div>

          {crew.length === 0 && (
            <div style={{ marginTop: 16, padding: "14px 18px", background: "#0a0a0a", border: "1px solid #1a1a1a", borderRadius: 10, color: "#555", fontSize: 13 }}>
              No crew added yet — add team members in the <strong style={{ color: "#888" }}>Team</strong> tab with role <code style={{ color: ACCENT }}>landscaping_crew</code>.
            </div>
          )}
        </>
      )}

      {/* Modal */}
      {showModal && (
        <div style={{ position: "fixed", inset: 0, background: "rgba(0,0,0,0.8)", zIndex: 1000, display: "flex", alignItems: "flex-start", justifyContent: "center", padding: "20px 16px", paddingTop: "calc(env(safe-area-inset-top) + 20px)", overflowY: "auto" }}>
          <div style={{ background: "#0a0a0a", border: "1px solid #1a1a1a", borderRadius: 14, width: "100%", maxWidth: 480, maxHeight: "calc(100vh - env(safe-area-inset-top) - env(safe-area-inset-bottom) - 40px)", overflowY: "auto", padding: 24 }}>
            <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: 20 }}>
              <h2 style={{ fontSize: 16, fontWeight: 800 }}>{editJob ? "Edit Job" : "New Job"}</h2>
              <button onClick={() => setShowModal(false)} style={{ background: "none", border: "none", color: "#555", fontSize: 20, cursor: "pointer" }}>×</button>
            </div>
            <form onSubmit={saveJob} style={{ display: "flex", flexDirection: "column", gap: 14 }}>
              <Field label="Job Title"><input required value={form.title} onChange={e => setForm(f => ({ ...f, title: e.target.value }))} placeholder="e.g. Weekly Lawn Mow" style={inputStyle} /></Field>
              <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 12 }}>
                <Field label="Client Name"><input required value={form.client_name} onChange={e => setForm(f => ({ ...f, client_name: e.target.value }))} placeholder="Jane Smith" style={inputStyle} /></Field>
                <Field label="Phone"><input value={form.client_phone} onChange={e => setForm(f => ({ ...f, client_phone: e.target.value }))} placeholder="(555) 000-0000" style={inputStyle} /></Field>
              </div>
              <Field label="Service Type">
                <div style={{ display: "flex", flexWrap: "wrap", gap: 6 }}>
                  {SERVICE_TYPES.map(s => <button key={s} type="button" onClick={() => setForm(f => ({ ...f, service_type: s }))} style={{ padding: "5px 12px", borderRadius: 20, border: `1px solid ${form.service_type === s ? ACCENT : "#222"}`, background: form.service_type === s ? ACCENT_BG : "#111", color: form.service_type === s ? ACCENT : "#666", fontSize: 12, cursor: "pointer" }}>{s}</button>)}
                </div>
              </Field>
              <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr 1fr", gap: 12 }}>
                <Field label="Date"><input type="date" value={form.scheduled_date} onChange={e => setForm(f => ({ ...f, scheduled_date: e.target.value }))} style={inputStyle} /></Field>
                <Field label="Start Time"><input type="time" value={form.scheduled_time} onChange={e => setForm(f => ({ ...f, scheduled_time: e.target.value }))} style={inputStyle} /></Field>
                <Field label="Duration">
                  <select value={form.duration_minutes} onChange={e => setForm(f => ({ ...f, duration_minutes: Number(e.target.value) }))} style={inputStyle}>
                    {[60, 120, 180, 240, 300, 360, 480].map(d => <option key={d} value={d}>{Math.floor(d / 60)}h{d % 60 ? `${d % 60}m` : ""}</option>)}
                  </select>
                </Field>
              </div>
              {crew.length > 0 && (
                <Field label="Assign Crew">
                  <div style={{ display: "flex", flexWrap: "wrap", gap: 8 }}>
                    {crew.map((c, i) => {
                      const pal = CARD_COLORS[i % CARD_COLORS.length]; const sel = form.crew_member_id === c.id
                      return (
                        <div key={c.id} onClick={() => setForm(f => ({ ...f, crew_member_id: c.id }))} style={{ display: "flex", alignItems: "center", gap: 8, padding: "6px 12px", borderRadius: 8, border: `1px solid ${sel ? pal.border : "#222"}`, background: sel ? pal.bg : "#111", cursor: "pointer" }}>
                          <div style={{ width: 26, height: 26, borderRadius: "50%", background: sel ? pal.bg : "#1a1a1a", border: `1px solid ${pal.border}`, display: "flex", alignItems: "center", justifyContent: "center", fontSize: 11, fontWeight: 700, color: pal.text }}>{initials(c.full_name)}</div>
                          <span style={{ fontSize: 12, color: sel ? "#fff" : "#777" }}>{c.full_name.split(" ")[0]}</span>
                        </div>
                      )
                    })}
                  </div>
                </Field>
              )}
              <Field label="Property Address"><input value={form.address} onChange={e => setForm(f => ({ ...f, address: e.target.value }))} placeholder="123 Oak St, Austin TX" style={inputStyle} /></Field>
              <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 12 }}>
                <Field label="Job Value ($)"><input type="number" value={form.job_value} onChange={e => setForm(f => ({ ...f, job_value: e.target.value }))} placeholder="0.00" style={inputStyle} /></Field>
                <Field label="Status">
                  <select value={form.status} onChange={e => setForm(f => ({ ...f, status: e.target.value }))} style={inputStyle}>
                    <option value="scheduled">Scheduled</option><option value="in_progress">In Progress</option><option value="completed">Completed</option><option value="cancelled">Cancelled</option>
                  </select>
                </Field>
              </div>
              <Field label="Recurrence">
                <div style={{ display: "flex", gap: 6, flexWrap: "wrap" }}>
                  {[{ v: "", l: "None" }, { v: "weekly", l: "Weekly" }, { v: "biweekly", l: "Every 2 Weeks" }, { v: "monthly", l: "Monthly" }].map(o => (
                    <button key={o.v} type="button" onClick={() => setForm(f => ({ ...f, recurrence_type: o.v }))} style={{ padding: "5px 12px", borderRadius: 20, border: `1px solid ${form.recurrence_type === o.v ? ACCENT : "#222"}`, background: form.recurrence_type === o.v ? ACCENT_BG : "#111", color: form.recurrence_type === o.v ? ACCENT : "#666", fontSize: 12, cursor: "pointer" }}>{o.l}</button>
                  ))}
                </div>
                {form.recurrence_type && <div style={{ fontSize: 11, color: "#555", marginTop: 4 }}>When marked complete, next {form.recurrence_type === "weekly" ? "week" : form.recurrence_type === "biweekly" ? "2 weeks" : "month"}'s job will be auto-created.</div>}
              </Field>
              <div style={{ display: "flex", gap: 10, marginTop: 4 }}>
                <button type="submit" disabled={saving} style={{ flex: 1, background: ACCENT, border: "none", borderRadius: 8, padding: "11px 0", color: "#000", fontSize: 13, fontWeight: 700, cursor: "pointer", opacity: saving ? 0.6 : 1 }}>
                  {saving ? "Saving..." : editJob ? "Update Job" : "Create Job"}
                </button>
                {editJob && <button type="button" onClick={deleteJob} style={{ background: "#2a1a1a", border: "1px solid #e05555", borderRadius: 8, padding: "11px 16px", color: "#e05555", fontSize: 13, cursor: "pointer" }}>Delete</button>}
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  )
}

function Field({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <div style={{ display: "flex", flexDirection: "column", gap: 5 }}>
      <label style={{ fontSize: 11, color: "#555", fontWeight: 600, textTransform: "uppercase", letterSpacing: 0.5 }}>{label}</label>
      {children}
    </div>
  )
}

const inputStyle: React.CSSProperties = {
  background: "#111", border: "1px solid #222", borderRadius: 8,
  padding: "9px 12px", color: "#fff", fontSize: 13, outline: "none", width: "100%", boxSizing: "border-box",
}
