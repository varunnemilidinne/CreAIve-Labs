"use client"

import { useEffect, useRef, useState } from "react"
import { supabase } from "@/lib/supabase"
import { ChevronLeft, ChevronRight } from "lucide-react"

const ACCENT = "#e05555"
const ACCENT_BG = "#800000"
const PX_PER_HOUR = 96
const START_HOUR = 11
const END_HOUR = 23

const STATUS_COLOR: Record<string, { bg: string; border: string; text: string; label: string }> = {
  confirmed:  { bg: "#1a3a1a", border: "#50c8a0", text: "#50c8a0", label: "Confirmed" },
  pending:    { bg: "#2a1a0a", border: "#e07030", text: "#e07030", label: "Pending" },
  completed:  { bg: "#1a1a2a", border: "#8060e0", text: "#8060e0", label: "Completed" },
  cancelled:  { bg: "var(--c-subtle)", border: "var(--c-border)", text: "var(--c-dim)", label: "Cancelled" },
  seated:     { bg: "#2a0a0a", border: "#e05555", text: "#e05555", label: "Seated" },
}

const SECTION_OPTIONS = ["Main Floor", "Bar", "Patio", "Private Room", "Booth"]
const DAY_NAMES = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"]
const MONTH_NAMES = ["January","February","March","April","May","June","July","August","September","October","November","December"]

interface Reservation {
  id: string; customer_name: string; customer_phone: string; party_size: number
  date: string; time: string; special_requests: string; status: string; table_section?: string
}

function topPx(m: number) { return ((m - START_HOUR * 60) / 60) * PX_PER_HOUR }
function timeToMin(t: string) { const [h, m] = t.split(":").map(Number); return h * 60 + (m || 0) }
function fmt12(t: string) { const [h, m] = t.split(":").map(Number); const ap = h >= 12 ? "pm" : "am"; return `${h % 12 || 12}:${String(m).padStart(2, "0")}${ap}` }

const HOURS = Array.from({ length: END_HOUR - START_HOUR }, (_, i) => START_HOUR + i)
const TOTAL_H = END_HOUR - START_HOUR
const RES_DURATION = 90

function assignLanes(items: Reservation[]): { res: Reservation; lane: number; totalLanes: number }[] {
  const sorted = [...items].sort((a, b) => timeToMin(a.time) - timeToMin(b.time))
  const ends: number[] = []
  return sorted.map(res => {
    const start = timeToMin(res.time)
    const end = start + RES_DURATION
    let lane = 0
    while (ends[lane] !== undefined && ends[lane] > start) lane++
    ends[lane] = end
    const maxLane = Math.max(...ends.map((_, i) => (ends[i] > start ? i : 0)))
    return { res, lane, totalLanes: maxLane + 1 }
  })
}

export default function RestaurantReservations() {
  const [reservations, setReservations] = useState<Reservation[]>([])
  const [userId, setUserId] = useState("")
  const [tenantId, setTenantId] = useState("")
  const [linkCopied, setLinkCopied] = useState(false)
  const [selectedDate, setSelectedDate] = useState(new Date().toISOString().split("T")[0])
  const [viewMode, setViewMode] = useState<"day" | "month">("day")
  const [viewMonth, setViewMonth] = useState(() => new Date())
  const [nowMin, setNowMin] = useState(0)
  const [showModal, setShowModal] = useState(false)
  const [saving, setSaving] = useState(false)
  const [editRes, setEditRes] = useState<Reservation | null>(null)
  const gridRef = useRef<HTMLDivElement>(null)

  const [form, setForm] = useState({
    customer_name: "", customer_phone: "", party_size: "2",
    time: "18:00", special_requests: "", status: "confirmed", table_section: "Main Floor",
  })

  useEffect(() => {
    const update = () => { const now = new Date(); setNowMin(now.getHours() * 60 + now.getMinutes()) }
    update(); const t = setInterval(update, 60000); return () => clearInterval(t)
  }, [])

  useEffect(() => {
    supabase.auth.getUser().then(async ({ data }) => {
      if (!data.user) return
      setUserId(data.user.id)
      const { data: profile } = await supabase.from("profiles").select("tenant_id").eq("id", data.user.id).single()
      const tid = profile?.tenant_id
      if (!tid) return
      setTenantId(tid)
      const { data: rows } = await supabase.from("reservations").select("*").eq("tenant_id", tid).order("date", { ascending: true })
      setReservations(rows ?? [])
    })
  }, [])

  useEffect(() => {
    if (gridRef.current && nowMin >= START_HOUR * 60 && nowMin <= END_HOUR * 60) {
      gridRef.current.scrollTop = topPx(nowMin) - 100
    }
  }, [nowMin])

  const todayStr = new Date().toISOString().split("T")[0]
  const dayRes = reservations.filter(r => r.date === selectedDate && r.status !== "cancelled")
  const laned = assignLanes(dayRes)

  // Month view data
  const mYear = viewMonth.getFullYear()
  const mMonth = viewMonth.getMonth()
  const firstWeekday = new Date(mYear, mMonth, 1).getDay()
  const daysInMonth = new Date(mYear, mMonth + 1, 0).getDate()
  const monthCells: (number | null)[] = [...Array(firstWeekday).fill(null), ...Array.from({ length: daysInMonth }, (_, i) => i + 1)]
  while (monthCells.length % 7 !== 0) monthCells.push(null)

  function openNew() {
    setEditRes(null)
    setForm({ customer_name: "", customer_phone: "", party_size: "2", time: "18:00", special_requests: "", status: "confirmed", table_section: "Main Floor" })
    setShowModal(true)
  }

  function openEdit(r: Reservation) {
    setEditRes(r)
    setForm({ customer_name: r.customer_name, customer_phone: r.customer_phone ?? "", party_size: String(r.party_size), time: r.time?.slice(0, 5) ?? "18:00", special_requests: r.special_requests ?? "", status: r.status, table_section: r.table_section ?? "Main Floor" })
    setShowModal(true)
  }

  async function saveRes(e: React.FormEvent) {
    e.preventDefault()
    if (!form.customer_name.trim() || !form.customer_phone.trim()) return
    setSaving(true)
    const payload = { customer_name: form.customer_name, customer_phone: form.customer_phone, party_size: parseInt(form.party_size), time: form.time, date: selectedDate, special_requests: form.special_requests, status: form.status, table_section: form.table_section, ...(tenantId ? { tenant_id: tenantId } : {}) }
    if (editRes) {
      await supabase.from("reservations").update(payload).eq("id", editRes.id)
      setReservations(prev => prev.map(r => r.id === editRes.id ? { ...r, ...payload } : r))
    } else {
      const { data } = await supabase.from("reservations").insert(payload).select().single()
      if (data) setReservations(prev => [...prev, data as Reservation])

      if (form.customer_phone && tenantId) {
        const today = new Date().toISOString().split("T")[0]
        const { data: existing } = await supabase.from("customer_profiles")
          .select("id, visit_count, name").eq("phone", form.customer_phone).eq("tenant_id", tenantId).maybeSingle()
        if (existing) {
          await supabase.from("customer_profiles").update({
            name: form.customer_name || existing.name,
            last_service: `Dine-in — ${form.party_size} guests`,
            visit_count: (existing.visit_count ?? 0) + 1,
            last_call_date: today,
          }).eq("id", existing.id)
        } else {
          await supabase.from("customer_profiles").insert({
            phone: form.customer_phone,
            tenant_id: tenantId,
            business_type: "restaurant",
            name: form.customer_name || null,
            pets: [],
            preferences: form.special_requests || null,
            last_service: `Dine-in — ${form.party_size} guests`,
            visit_count: 1,
            last_call_date: today,
          })
        }
      }
    }
    setSaving(false); setShowModal(false)
  }

  async function deleteRes() {
    if (!editRes) return
    await supabase.from("reservations").delete().eq("id", editRes.id)
    setReservations(prev => prev.filter(r => r.id !== editRes.id)); setShowModal(false)
  }

  const isToday = selectedDate === todayStr
  const totalGuests = dayRes.reduce((s, r) => s + (r.party_size || 0), 0)

  return (
    <div style={{ padding: "24px 28px", minHeight: "100vh" }}>
      {/* Header */}
      <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", marginBottom: 16, flexWrap: "wrap", gap: 12 }}>
        <div>
          <h1 style={{ fontSize: 22, fontWeight: 800, marginBottom: 2 }}>Reservations</h1>
          {viewMode === "day" && (
            <div style={{ display: "flex", gap: 16, marginTop: 4 }}>
              <span style={{ fontSize: 13, color: "var(--c-dim)" }}>{dayRes.length} reservations</span>
              {totalGuests > 0 && <><span style={{ fontSize: 13, color: "var(--c-dim)" }}>·</span><span style={{ fontSize: 13, color: "var(--c-muted)" }}>{totalGuests} guests</span></>}
            </div>
          )}
        </div>
        <div style={{ display: "flex", gap: 8, alignItems: "center", flexWrap: "wrap" }}>
          {/* Booking link */}
          {tenantId && (
            <button onClick={() => { navigator.clipboard.writeText(`${window.location.origin}/book/${tenantId}`); setLinkCopied(true); setTimeout(() => setLinkCopied(false), 2000) }}
              style={{ background: linkCopied ? "#1a3a1a" : "var(--c-raised)", border: `1px solid ${linkCopied ? "#50c8a0" : "var(--c-subtle)"}`, borderRadius: 8, padding: "7px 12px", color: linkCopied ? "#50c8a0" : "var(--c-muted)", fontSize: 12, fontWeight: 700, cursor: "pointer" }}>
              {linkCopied ? " Link Copied!" : "Copy Booking Link"}
            </button>
          )}
          {/* View toggle */}
          <div style={{ display: "flex", background: "var(--c-raised)", border: "1px solid var(--c-subtle)", borderRadius: 8, overflow: "hidden" }}>
            {(["day", "month"] as const).map(v => (
              <button key={v} onClick={() => setViewMode(v)} style={{ padding: "7px 14px", background: viewMode === v ? ACCENT_BG : "transparent", border: "none", color: viewMode === v ? "#fff" : "var(--c-dim)", fontSize: 12, fontWeight: 700, cursor: "pointer", textTransform: "capitalize" }}>{v}</button>
            ))}
          </div>
          {viewMode === "day" ? (
            <>
              <button onClick={() => setSelectedDate(todayStr)} style={{ background: "var(--c-raised)", border: "1px solid var(--c-subtle)", borderRadius: 8, padding: "7px 12px", color: isToday ? ACCENT : "var(--c-dim)", fontSize: 12, fontWeight: 700, cursor: "pointer" }}>Today</button>
              <input type="date" value={selectedDate} onChange={e => setSelectedDate(e.target.value)}
                style={{ background: "var(--c-raised)", border: "1px solid var(--c-border)", borderRadius: 8, padding: "8px 12px", color: "var(--c-text)", fontSize: 13, cursor: "pointer" }} />
            </>
          ) : (
            <div style={{ display: "flex", alignItems: "center", gap: 6 }}>
              <button onClick={() => setViewMonth(d => new Date(d.getFullYear(), d.getMonth() - 1, 1))} style={{ background: "var(--c-raised)", border: "1px solid var(--c-subtle)", borderRadius: 7, padding: "7px 9px", color: "var(--c-muted)", cursor: "pointer", display: "flex" }}><ChevronLeft size={14} /></button>
              <span style={{ fontWeight: 700, fontSize: 14, color: "var(--c-text)", minWidth: 150, textAlign: "center" }}>{MONTH_NAMES[mMonth]} {mYear}</span>
              <button onClick={() => setViewMonth(d => new Date(d.getFullYear(), d.getMonth() + 1, 1))} style={{ background: "var(--c-raised)", border: "1px solid var(--c-subtle)", borderRadius: 7, padding: "7px 9px", color: "var(--c-muted)", cursor: "pointer", display: "flex" }}><ChevronRight size={14} /></button>
            </div>
          )}
          <button onClick={openNew} style={{ background: ACCENT_BG, border: "none", borderRadius: 8, padding: "9px 18px", color: "#fff", fontSize: 13, fontWeight: 700, cursor: "pointer" }}>+ Reservation</button>
        </div>
      </div>

      {/*  Month View  */}
      {viewMode === "month" ? (
        <div>
          <div style={{ display: "grid", gridTemplateColumns: "repeat(7, 1fr)", gap: 1, marginBottom: 1 }}>
            {DAY_NAMES.map(d => <div key={d} style={{ padding: "8px 0", textAlign: "center", fontSize: 11, fontWeight: 700, color: "var(--c-faint)", textTransform: "uppercase", letterSpacing: 0.5 }}>{d}</div>)}
          </div>
          <div style={{ display: "grid", gridTemplateColumns: "repeat(7, 1fr)", gap: 1 }}>
            {monthCells.map((day, idx) => {
              if (!day) return <div key={idx} style={{ minHeight: 110, background: "#050505", borderRadius: 6 }} />
              const dateKey = `${mYear}-${String(mMonth + 1).padStart(2, "0")}-${String(day).padStart(2, "0")}`
              const cellRes = reservations.filter(r => r.date === dateKey && r.status !== "cancelled")
              const isToday2 = dateKey === todayStr
              const totalGuests2 = cellRes.reduce((s, r) => s + (r.party_size || 0), 0)
              return (
                <div key={idx} onClick={() => { setSelectedDate(dateKey); setViewMode("day") }}
                  style={{ minHeight: 110, background: isToday2 ? "#2a0a0a" : "var(--c-bg)", border: `1px solid ${isToday2 ? ACCENT + "55" : "var(--c-raised)"}`, borderRadius: 6, padding: "8px 10px", cursor: "pointer" }}
                  onMouseEnter={e => (e.currentTarget.style.borderColor = ACCENT + "44")}
                  onMouseLeave={e => (e.currentTarget.style.borderColor = isToday2 ? ACCENT + "55" : "var(--c-raised)")}
                >
                  <div style={{ fontSize: 13, fontWeight: isToday2 ? 800 : 600, color: isToday2 ? ACCENT : "var(--c-muted)", marginBottom: 4, display: "flex", alignItems: "center", gap: 5 }}>
                    {day}{isToday2 && <span style={{ width: 6, height: 6, borderRadius: "50%", background: ACCENT, display: "inline-block" }} />}
                  </div>
                  {cellRes.length > 0 && (
                    <div style={{ display: "flex", flexDirection: "column", gap: 3 }}>
                      {totalGuests2 > 0 && <div style={{ fontSize: 10, color: "var(--c-muted)", marginBottom: 2 }}>{totalGuests2} guests</div>}
                      {cellRes.slice(0, 2).map(r => {
                        const pal = STATUS_COLOR[r.status] ?? STATUS_COLOR.confirmed
                        return (
                          <div key={r.id} style={{ background: pal.bg, border: `1px solid ${pal.border}`, borderRadius: 4, padding: "3px 6px", fontSize: 10, fontWeight: 600, color: pal.text, whiteSpace: "nowrap", overflow: "hidden", textOverflow: "ellipsis" }}>
                            {fmt12(r.time)} · {r.customer_name}
                          </div>
                        )
                      })}
                      {cellRes.length > 2 && <div style={{ fontSize: 10, color: "var(--c-dim)", paddingLeft: 2 }}>+{cellRes.length - 2} more</div>}
                    </div>
                  )}
                </div>
              )
            })}
          </div>
        </div>
      ) : (
        /*  Day View  */
        <>
          {/* Section chips */}
          <div style={{ display: "flex", gap: 8, marginBottom: 16, flexWrap: "wrap" }}>
            {SECTION_OPTIONS.map(sec => {
              const count = dayRes.filter(r => (r.table_section ?? "Main Floor") === sec).length
              return (
                <div key={sec} style={{ padding: "4px 12px", borderRadius: 20, background: count > 0 ? "#2a0a0a" : "var(--c-bg)", border: `1px solid ${count > 0 ? ACCENT_BG : "var(--c-subtle)"}`, fontSize: 12, color: count > 0 ? "#e07070" : "var(--c-faint)" }}>
                  {sec} {count > 0 ? `(${count})` : ""}
                </div>
              )
            })}
          </div>

          <div style={{ display: "flex", background: "var(--c-surface)", border: "1px solid var(--c-raised)", borderRadius: 12, overflow: "hidden" }}>
            {/* Time gutter */}
            <div style={{ width: 52, flexShrink: 0, borderRight: "1px solid var(--c-raised)", paddingTop: 4 }}>
              {HOURS.map(h => (
                <div key={h} style={{ height: PX_PER_HOUR, borderBottom: "1px solid var(--c-surface)", display: "flex", alignItems: "flex-start", paddingTop: 4, justifyContent: "flex-end", paddingRight: 8 }}>
                  <span style={{ color: "var(--c-faint)", fontSize: 11 }}>{h % 12 || 12}{h < 12 ? "am" : "pm"}</span>
                </div>
              ))}
            </div>

            {/* Grid */}
            <div ref={gridRef} style={{ flex: 1, position: "relative", height: TOTAL_H * PX_PER_HOUR, overflowY: "auto", overflowX: "hidden", minWidth: 300 }}>
              {HOURS.map(h => <div key={h} style={{ position: "absolute", top: (h - START_HOUR) * PX_PER_HOUR, left: 0, right: 0, borderTop: "1px solid var(--c-surface)", pointerEvents: "none" }} />)}
              {isToday && nowMin >= START_HOUR * 60 && nowMin <= END_HOUR * 60 && (
                <div style={{ position: "absolute", top: topPx(nowMin), left: 0, right: 0, height: 2, background: "#e05555", zIndex: 5, pointerEvents: "none" }}>
                  <div style={{ position: "absolute", left: -5, top: -4, width: 10, height: 10, borderRadius: "50%", background: "#e05555" }} />
                </div>
              )}
              {laned.map(({ res: r, lane, totalLanes }) => {
                const top = topPx(timeToMin(r.time))
                const h = (RES_DURATION / 60) * PX_PER_HOUR - 6
                const pal = STATUS_COLOR[r.status] ?? STATUS_COLOR.confirmed
                const colW = `calc((100% - 8px) / ${Math.max(totalLanes, 1)})`
                const leftPct = `calc(4px + ${lane} * (100% - 8px) / ${Math.max(totalLanes, 1)})`
                return (
                  <div key={r.id} onClick={() => openEdit(r)} style={{ position: "absolute", top: top + 2, left: leftPct, width: colW, height: Math.max(h, 32), background: pal.bg, border: `1px solid ${pal.border}`, borderRadius: 8, padding: "7px 10px", cursor: "pointer", overflow: "hidden", boxSizing: "border-box", zIndex: 2 }}
                    onMouseEnter={e => (e.currentTarget.style.filter = "brightness(1.3)")}
                    onMouseLeave={e => (e.currentTarget.style.filter = "")}>
                    <div style={{ fontSize: 13, fontWeight: 700, color: pal.text, whiteSpace: "nowrap", overflow: "hidden", textOverflow: "ellipsis" }}>{r.customer_name}</div>
                    {h > 36 && <div style={{ fontSize: 11, color: "var(--c-muted)", marginTop: 2 }}>{fmt12(r.time)} · {r.party_size} guests</div>}
                    {h > 56 && r.table_section && <div style={{ fontSize: 11, color: "var(--c-dim)", marginTop: 1 }}>{r.table_section}</div>}
                    {h > 72 && r.special_requests && <div style={{ fontSize: 10, color: "var(--c-faint)", marginTop: 2, fontStyle: "italic", overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>"{r.special_requests}"</div>}
                  </div>
                )
              })}
            </div>
          </div>
        </>
      )}

      {/* Modal */}
      {showModal && (
        <div style={{ position: "fixed", inset: 0, background: "rgba(0,0,0,0.8)", zIndex: 1000, display: "flex", alignItems: "flex-start", justifyContent: "center", padding: "20px 16px", paddingTop: "calc(env(safe-area-inset-top) + 20px)", overflowY: "auto" }}>
          <div style={{ background: "var(--c-bg)", border: "1px solid var(--c-subtle)", borderRadius: 14, width: "100%", maxWidth: 460, maxHeight: "calc(100vh - env(safe-area-inset-top) - env(safe-area-inset-bottom) - 40px)", overflowY: "auto", padding: 24 }}>
            <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: 20 }}>
              <h2 style={{ fontSize: 16, fontWeight: 800 }}>{editRes ? "Edit Reservation" : "New Reservation"}</h2>
              <button onClick={() => setShowModal(false)} style={{ background: "none", border: "none", color: "var(--c-dim)", fontSize: 20, cursor: "pointer" }}>×</button>
            </div>
            <form onSubmit={saveRes} style={{ display: "flex", flexDirection: "column", gap: 14 }}>
              <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 12 }}>
                <Field label="Customer Name *"><input required value={form.customer_name} onChange={e => setForm(f => ({ ...f, customer_name: e.target.value }))} placeholder="John Smith" style={inputStyle} /></Field>
                <Field label="Phone *"><input required value={form.customer_phone} onChange={e => setForm(f => ({ ...f, customer_phone: e.target.value }))} placeholder="(555) 000-0000" style={inputStyle} /></Field>
              </div>
              <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 12 }}>
                <Field label="Time"><input type="time" value={form.time} onChange={e => setForm(f => ({ ...f, time: e.target.value }))} style={inputStyle} /></Field>
                <Field label="Party Size"><input type="number" min={1} max={50} value={form.party_size} onChange={e => setForm(f => ({ ...f, party_size: e.target.value }))} style={inputStyle} /></Field>
              </div>
              <Field label="Section">
                <div style={{ display: "flex", flexWrap: "wrap", gap: 6 }}>
                  {SECTION_OPTIONS.map(s => <button key={s} type="button" onClick={() => setForm(f => ({ ...f, table_section: s }))} style={{ padding: "5px 12px", borderRadius: 20, border: `1px solid ${form.table_section === s ? ACCENT : "var(--c-border)"}`, background: form.table_section === s ? ACCENT_BG : "var(--c-raised)", color: form.table_section === s ? "#fff" : "var(--c-dim)", fontSize: 12, cursor: "pointer" }}>{s}</button>)}
                </div>
              </Field>
              <Field label="Status">
                <div style={{ display: "flex", flexWrap: "wrap", gap: 6 }}>
                  {Object.entries(STATUS_COLOR).map(([k, v]) => <button key={k} type="button" onClick={() => setForm(f => ({ ...f, status: k }))} style={{ padding: "5px 12px", borderRadius: 20, border: `1px solid ${form.status === k ? v.border : "var(--c-border)"}`, background: form.status === k ? v.bg : "var(--c-raised)", color: form.status === k ? v.text : "var(--c-dim)", fontSize: 12, cursor: "pointer" }}>{v.label}</button>)}
                </div>
              </Field>
              <Field label="Special Requests"><input value={form.special_requests} onChange={e => setForm(f => ({ ...f, special_requests: e.target.value }))} placeholder="Allergies, occasion..." style={inputStyle} /></Field>
              <div style={{ display: "flex", gap: 10, marginTop: 4 }}>
                <button type="submit" disabled={saving} style={{ flex: 1, background: ACCENT_BG, border: "none", borderRadius: 8, padding: "11px 0", color: "#fff", fontSize: 13, fontWeight: 700, cursor: "pointer", opacity: saving ? 0.6 : 1 }}>
                  {saving ? "Saving..." : editRes ? "Update" : "Create"}
                </button>
                {editRes && <button type="button" onClick={deleteRes} style={{ background: "#2a1a1a", border: "1px solid #e05555", borderRadius: 8, padding: "11px 16px", color: "#e05555", fontSize: 13, cursor: "pointer" }}>Delete</button>}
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
      <label style={{ fontSize: 11, color: "var(--c-dim)", fontWeight: 600, textTransform: "uppercase", letterSpacing: 0.5 }}>{label}</label>
      {children}
    </div>
  )
}

const inputStyle: React.CSSProperties = {
  background: "var(--c-raised)", border: "1px solid var(--c-border)", borderRadius: 8,
  padding: "9px 12px", color: "var(--c-text)", fontSize: 13, outline: "none", width: "100%", boxSizing: "border-box",
}
