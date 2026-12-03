"use client"

import { useEffect, useState } from "react"
import { supabase } from "@/lib/supabase"

interface Timecard {
  id: string; user_id: string; tenant_id?: string; date: string
  clock_in: string; clock_out: string | null; duration_mins: number | null
  store_address?: string | null
}
interface CrewMember { id: string; name: string; email: string; role: string; hourly_rate?: number }
interface CrewSchedule { id: string; staff_id: string; day_of_week: number; start_time: string; end_time: string; breaks?: { start: string; end: string }[] }

const ACCENT = "#e05555"
const ACCENT_BG = "#800000"

function fmtTime(iso: string) {
  return new Date(iso).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" })
}
function fmtDur(mins: number) {
  const h = Math.floor(mins / 60); const m = mins % 60
  return h > 0 ? `${h}h ${m}m` : `${m}m`
}
function calcMins(tc: Timecard) {
  return tc.duration_mins ?? (tc.clock_out
    ? Math.round((new Date(tc.clock_out).getTime() - new Date(tc.clock_in).getTime()) / 60000)
    : Math.round((Date.now() - new Date(tc.clock_in).getTime()) / 60000))
}
function localTimeStr(iso: string): string {
  const d = new Date(iso)
  return `${String(d.getHours()).padStart(2, "0")}:${String(d.getMinutes()).padStart(2, "0")}`
}
function isoFromDateTime(date: string, time: string): string {
  return `${date}T${time}:00`
}
const OT_DAY = 480
const OT_WEEK = 2400
function toDateStr(d: Date) {
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`
}
function presets() {
  const now = new Date()
  const firstOfMonth = new Date(now.getFullYear(), now.getMonth(), 1)
  const firstOfLastMonth = new Date(now.getFullYear(), now.getMonth() - 1, 1)
  const lastOfLastMonth = new Date(now.getFullYear(), now.getMonth(), 0)
  const sunday = new Date(now); sunday.setDate(now.getDate() - now.getDay())
  return {
    "This Week": [toDateStr(sunday), toDateStr(now)],
    "This Month": [toDateStr(firstOfMonth), toDateStr(now)],
    "Last Month": [toDateStr(firstOfLastMonth), toDateStr(lastOfLastMonth)],
  }
}

export default function RestaurantTimecardsPage() {
  const [timecards, setTimecards] = useState<Timecard[]>([])
  const [crew, setCrew] = useState<CrewMember[]>([])
  const [schedules, setSchedules] = useState<CrewSchedule[]>([])
  const [tenantId, setTenantId] = useState("")
  const [storeAddress, setStoreAddress] = useState("")
  const [editingAddress, setEditingAddress] = useState(false)
  const [addressInput, setAddressInput] = useState("")
  const [savingAddress, setSavingAddress] = useState(false)
  const [fromDate, setFromDate] = useState(() => {
    const now = new Date(); const sun = new Date(now); sun.setDate(now.getDate() - now.getDay()); return toDateStr(sun)
  })
  const [toDate, setToDate] = useState(() => toDateStr(new Date()))
  const [editingRate, setEditingRate] = useState<string | null>(null)
  const [rateInput, setRateInput] = useState("")
  const [loading, setLoading] = useState(true)
  const [generating, setGenerating] = useState(false)
  const [collapsedCrew, setCollapsedCrew] = useState<Set<string>>(new Set())
  const [editingTc, setEditingTc] = useState<string | null>(null)
  const [editTcForm, setEditTcForm] = useState({ clock_in: "", clock_out: "" })
  const [savingTc, setSavingTc] = useState(false)

  useEffect(() => {
    async function loadCrew() {
      const { data: { session } } = await supabase.auth.getSession()
      const token = session?.access_token
      const headers: Record<string, string> = token ? { authorization: `Bearer ${token}` } : {}
      const r = await fetch("/api/crew?role=restaurant_staff", { headers }).then(x => x.json())
      const all: CrewMember[] = r.crew ?? []

      if (all.length > 0) {
        const { data: profiles } = await supabase
          .from("profiles").select("id, hourly_rate").in("id", all.map(c => c.id))
        const rateMap: Record<string, number> = {}
        profiles?.forEach(p => { if (p.hourly_rate) rateMap[p.id] = p.hourly_rate })
        setCrew(all.map(c => ({ ...c, hourly_rate: rateMap[c.id] ?? 0 })))
      } else {
        setCrew([])
      }

      // Load tenant + schedules
      const { data: { user } } = await supabase.auth.getUser()
      if (user) {
        const { data: prof } = await supabase.from("profiles").select("tenant_id").eq("id", user.id).single()
        if (prof?.tenant_id) {
          setTenantId(prof.tenant_id)
          const [{ data: scheds }, { data: tenantData }] = await Promise.all([
            supabase.from("crew_schedules").select("*").eq("tenant_id", prof.tenant_id),
            supabase.from("tenants").select("store_address").eq("id", prof.tenant_id).maybeSingle(),
          ])
          setSchedules(scheds ?? [])
          const addr = tenantData?.store_address ?? ""
          setStoreAddress(addr)
          setAddressInput(addr)
        }
      }
    }
    loadCrew()
  }, [])

  useEffect(() => { if (tenantId) loadTimecards() }, [fromDate, toDate, tenantId])

  async function loadTimecards() {
    if (!tenantId) return
    setLoading(true)
    const { data } = await supabase.from("crew_timecards")
      .select("*")
      .eq("tenant_id", tenantId)
      .gte("date", fromDate)
      .lte("date", toDate)
      .order("date", { ascending: false })
    setTimecards(data ?? [])
    setLoading(false)
  }

  async function saveEditTc(tc: Timecard) {
    setSavingTc(true)
    const clockIn = isoFromDateTime(tc.date, editTcForm.clock_in)
    const clockOut = editTcForm.clock_out ? isoFromDateTime(tc.date, editTcForm.clock_out) : null
    const durationMins = clockOut
      ? Math.round((new Date(clockOut).getTime() - new Date(clockIn).getTime()) / 60000)
      : null
    const { data } = await supabase.from("crew_timecards")
      .update({ clock_in: clockIn, clock_out: clockOut, duration_mins: durationMins })
      .eq("id", tc.id).select().single()
    if (data) setTimecards(prev => prev.map(t => t.id === tc.id ? data as Timecard : t))
    setEditingTc(null)
    setSavingTc(false)
  }

  async function saveRate(crewId: string, rate: number) {
    await supabase.from("profiles").update({ hourly_rate: rate }).eq("id", crewId)
    setCrew(prev => prev.map(c => c.id === crewId ? { ...c, hourly_rate: rate } : c))
    setEditingRate(null)
  }

  async function saveStoreAddress() {
    if (!tenantId) return
    setSavingAddress(true)
    await supabase.from("tenants").update({ store_address: addressInput.trim() || null }).eq("id", tenantId)
    setStoreAddress(addressInput.trim())
    setEditingAddress(false)
    setSavingAddress(false)
  }

  function downloadPayrollCSV() {
    const rows: string[][] = [
      ["Staff Name", "Email", "Date", "Day", "Clock In", "Clock Out", "Hours", "Hourly Rate", "Total Pay"],
    ]
    crew.forEach(member => {
      const cards = (byUser[member.id] ?? []).slice().sort((a, b) => a.date.localeCompare(b.date))
      if (cards.length === 0) return
      cards.forEach(tc => {
        const mins = calcMins(tc)
        const hrs = (mins / 60).toFixed(2)
        const rate = member.hourly_rate ?? 0
        const pay = rate > 0 ? `$${((mins / 60) * rate).toFixed(2)}` : ""
        const dayLabel = new Date(tc.date + "T12:00:00").toLocaleDateString("en-US", { weekday: "short" })
        rows.push([
          member.name, member.email, tc.date, dayLabel,
          fmtTime(tc.clock_in),
          tc.clock_out ? fmtTime(tc.clock_out) : "Active",
          hrs,
          rate > 0 ? `$${rate}` : "",
          pay,
        ])
      })
      // Subtotal row per person
      const totalMins = cards.reduce((s, tc) => s + calcMins(tc), 0)
      const rate = member.hourly_rate ?? 0
      rows.push([
        `${member.name} — TOTAL`, "", "", "", "", "",
        (totalMins / 60).toFixed(2),
        rate > 0 ? `$${rate}` : "",
        rate > 0 ? `$${((totalMins / 60) * rate).toFixed(2)}` : "",
      ])
      rows.push([]) // blank separator between staff
    })
    const csv = rows.map(r => r.map(c => `"${String(c ?? "").replace(/"/g, '""')}"`).join(",")).join("\r\n")
    const blob = new Blob(["" + csv], { type: "text/csv;charset=utf-8" })
    const url = URL.createObjectURL(blob)
    const a = document.createElement("a")
    a.href = url
    a.download = `payroll-${fromDate}-to-${toDate}.csv`
    document.body.appendChild(a); a.click()
    setTimeout(() => { document.body.removeChild(a); URL.revokeObjectURL(url) }, 2000)
  }

  async function generateFromSchedule() {
    if (!tenantId || schedules.length === 0) return
    setGenerating(true)
    // Build all dates in range
    const dates: string[] = []
    const cur = new Date(fromDate + "T12:00:00")
    const endD = new Date(toDate + "T12:00:00")
    while (cur <= endD) { dates.push(toDateStr(cur)); cur.setDate(cur.getDate() + 1) }

    const existingKeys = new Set(timecards.map(tc => `${tc.user_id}-${tc.date}`))
    const toInsert: object[] = []
    for (const dateStr of dates) {
      const dow = new Date(dateStr + "T12:00:00").getDay()
      const dayScheds = schedules.filter(s => s.day_of_week === dow)
      for (const sched of dayScheds) {
        if (existingKeys.has(`${sched.staff_id}-${dateStr}`)) continue
        const clockIn = `${dateStr}T${sched.start_time}:00`
        const clockOut = `${dateStr}T${sched.end_time}:00`
        const breakMins = (sched.breaks ?? []).reduce((sum, b) => {
          const s = new Date(`${dateStr}T${b.start}:00`), e = new Date(`${dateStr}T${b.end}:00`)
          return sum + Math.max(0, Math.round((e.getTime() - s.getTime()) / 60000))
        }, 0)
        const durationMins = Math.round((new Date(clockOut).getTime() - new Date(clockIn).getTime()) / 60000) - breakMins
        toInsert.push({ user_id: sched.staff_id, tenant_id: tenantId, date: dateStr, clock_in: clockIn, clock_out: clockOut, duration_mins: durationMins })
      }
    }
    if (toInsert.length > 0) {
      await supabase.from("crew_timecards").insert(toInsert)
      await loadTimecards()
    }
    setGenerating(false)
  }

  const byUser: Record<string, Timecard[]> = {}
  timecards.forEach(tc => {
    if (!byUser[tc.user_id]) byUser[tc.user_id] = []
    byUser[tc.user_id].push(tc)
  })

  const totalPayroll = crew.reduce((sum, c) => {
    const mins = (byUser[c.id] ?? []).reduce((s, tc) => s + calcMins(tc), 0)
    return sum + (mins / 60) * (c.hourly_rate ?? 0)
  }, 0)
  const totalHours = timecards.reduce((sum, tc) => sum + calcMins(tc), 0)

  return (
    <div style={{ padding: "24px 28px", maxWidth: 900, margin: "0 auto" }}>
      <div style={{ marginBottom: 24 }}>
        <h1 style={{ fontSize: 24, fontWeight: 800, marginBottom: 4 }}>Payroll & Timesheets</h1>
        <p style={{ color: "var(--c-dim)", fontSize: 14, marginBottom: 16 }}>Track staff hours and calculate pay</p>

        {/* Store location setting */}
        <div style={{ background: "var(--c-bg)", border: "1px solid var(--c-raised)", borderRadius: 12, padding: "14px 18px", marginBottom: 20, display: "flex", alignItems: "center", gap: 12, flexWrap: "wrap" }}>
          <span style={{ fontSize: 16, flexShrink: 0 }}></span>
          <div style={{ flex: 1, minWidth: 0 }}>
            <div style={{ fontSize: 11, color: "var(--c-dim)", fontWeight: 700, textTransform: "uppercase", letterSpacing: 0.5, marginBottom: 4 }}>Fixed Store Location</div>
            {editingAddress ? (
              <div style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
                <input
                  autoFocus
                  value={addressInput}
                  onChange={e => setAddressInput(e.target.value)}
                  placeholder="e.g. 123 Main St, Toronto, ON"
                  style={{ flex: 1, minWidth: 200, background: "var(--c-raised)", border: "1px solid #e05555", borderRadius: 8, padding: "8px 12px", color: "var(--c-text)", fontSize: 13, outline: "none" }}
                  onKeyDown={e => { if (e.key === "Enter") saveStoreAddress() }}
                />
                <button onClick={saveStoreAddress} disabled={savingAddress}
                  style={{ background: "#800000", border: "1px solid #e05555", borderRadius: 8, padding: "8px 16px", color: "#e05555", fontSize: 13, fontWeight: 700, cursor: "pointer", opacity: savingAddress ? 0.6 : 1 }}>
                  {savingAddress ? "Saving..." : "Save"}
                </button>
                <button onClick={() => { setEditingAddress(false); setAddressInput(storeAddress) }}
                  style={{ background: "var(--c-raised)", border: "1px solid var(--c-border)", borderRadius: 8, padding: "8px 14px", color: "var(--c-dim)", fontSize: 13, cursor: "pointer" }}>
                  Cancel
                </button>
              </div>
            ) : (
              <div style={{ display: "flex", alignItems: "center", gap: 10 }}>
                <span style={{ fontSize: 13, color: storeAddress ? "var(--c-text)" : "var(--c-faint)", fontWeight: storeAddress ? 600 : 400 }}>
                  {storeAddress || "No store address set — add one so it shows on every clock-in"}
                </span>
                <button onClick={() => setEditingAddress(true)}
                  style={{ background: "var(--c-raised)", border: "1px solid var(--c-border)", borderRadius: 7, padding: "4px 12px", color: "var(--c-dim)", fontSize: 12, cursor: "pointer", flexShrink: 0 }}>
                  {storeAddress ? "Edit" : "Add"}
                </button>
              </div>
            )}
          </div>
        </div>

        <div style={{ display: "flex", gap: 8, marginBottom: 14, flexWrap: "wrap", alignItems: "center" }}>
          {Object.entries(presets()).map(([label, [from, to]]) => {
            const active = fromDate === from && toDate === to
            return (
              <button key={label} onClick={() => { setFromDate(from); setToDate(to) }} style={{
                padding: "6px 14px", borderRadius: 8, fontSize: 12, fontWeight: 700, cursor: "pointer",
                background: active ? "#3a0000" : "var(--c-raised)",
                border: `1px solid ${active ? ACCENT + "60" : "var(--c-border)"}`,
                color: active ? ACCENT : "var(--c-dim)",
              }}>{label}</button>
            )
          })}
          <div style={{ flex: 1 }} />
          <button onClick={generateFromSchedule} disabled={generating || schedules.length === 0} style={{
            padding: "6px 14px", borderRadius: 8, fontSize: 12, fontWeight: 700, cursor: schedules.length === 0 ? "not-allowed" : "pointer",
            background: generating ? "var(--c-bg)" : "#50c8a015",
            border: "1px solid #50c8a040",
            color: generating ? "var(--c-faint)" : "#50c8a0",
            opacity: schedules.length === 0 ? 0.4 : 1,
          }}>
            {generating ? "Generating..." : " Fill from Schedule"}
          </button>
          <button onClick={downloadPayrollCSV} disabled={timecards.length === 0} style={{
            padding: "6px 14px", borderRadius: 8, fontSize: 12, fontWeight: 700,
            cursor: timecards.length === 0 ? "not-allowed" : "pointer",
            background: "#4a9edd15", border: "1px solid #4a9edd40",
            color: "#4a9edd", opacity: timecards.length === 0 ? 0.4 : 1,
          }}>
            ↓ Download CSV
          </button>
        </div>

        <div style={{ display: "flex", alignItems: "center", gap: 10, flexWrap: "wrap" }}>
          <div style={{ display: "flex", flexDirection: "column", gap: 4 }}>
            <label style={{ fontSize: 11, color: "var(--c-dim)", fontWeight: 700, textTransform: "uppercase", letterSpacing: 0.5 }}>From</label>
            <input type="date" value={fromDate} onChange={e => setFromDate(e.target.value)}
              style={{ background: "var(--c-bg)", border: "1px solid var(--c-border)", borderRadius: 8, padding: "8px 14px", color: "var(--c-text)", fontSize: 14, outline: "none", cursor: "pointer" }} />
          </div>
          <div style={{ color: "var(--c-faint)", marginTop: 18, fontSize: 18 }}>→</div>
          <div style={{ display: "flex", flexDirection: "column", gap: 4 }}>
            <label style={{ fontSize: 11, color: "var(--c-dim)", fontWeight: 700, textTransform: "uppercase", letterSpacing: 0.5 }}>To</label>
            <input type="date" value={toDate} onChange={e => setToDate(e.target.value)}
              style={{ background: "var(--c-bg)", border: "1px solid var(--c-border)", borderRadius: 8, padding: "8px 14px", color: "var(--c-text)", fontSize: 14, outline: "none", cursor: "pointer" }} />
          </div>
        </div>
      </div>

      <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(150px, 1fr))", gap: 12, marginBottom: 28 }}>
        {[
          { label: "Total Hours", value: fmtDur(totalHours), color: ACCENT },
          { label: "Staff Members", value: Object.keys(byUser).length, color: "#50c8a0" },
          { label: "Total Payroll", value: `$${totalPayroll.toFixed(2)}`, color: "#e07030" },
        ].map(s => (
          <div key={s.label} style={{ background: "var(--c-bg)", border: "1px solid var(--c-raised)", borderRadius: 14, padding: 20 }}>
            <div style={{ fontSize: 11, color: "var(--c-dim)", fontWeight: 700, textTransform: "uppercase", letterSpacing: 0.5, marginBottom: 8 }}>{s.label}</div>
            <div style={{ fontSize: 26, fontWeight: 900, color: s.color }}>{s.value}</div>
          </div>
        ))}
      </div>

      {loading && <p style={{ color: "var(--c-dim)", fontSize: 14 }}>Loading...</p>}

      {!loading && crew.filter(c => (byUser[c.id] ?? []).length > 0).length === 0 && (
        <div style={{ background: "var(--c-bg)", border: "1px solid var(--c-raised)", borderRadius: 14, padding: 48, textAlign: "center" }}>
          <div style={{ fontSize: 36, marginBottom: 10, color: "var(--c-faint)" }}>—</div>
          <p style={{ color: "var(--c-dim)", fontSize: 14 }}>No timecards for this period</p>
        </div>
      )}

      {crew.map(member => {
        const cards = byUser[member.id] ?? []
        if (cards.length === 0) return null
        const totalMins = cards.reduce((sum, tc) => sum + calcMins(tc), 0)
        const pay = (totalMins / 60) * (member.hourly_rate ?? 0)
        const daysWorked = new Set(cards.map(tc => tc.date)).size
        const isExpanded = !collapsedCrew.has(member.id)

        return (
          <div key={member.id} style={{ background: "var(--c-bg)", border: "1px solid var(--c-raised)", borderRadius: 16, marginBottom: 16, overflow: "hidden" }}>
            <div style={{ padding: "18px 20px", borderBottom: isExpanded ? "1px solid var(--c-raised)" : "none" }}>
              <div style={{ display: "flex", justifyContent: "space-between", alignItems: "flex-start", gap: 16 }}>
                <div style={{ flex: 1 }}>
                  <div style={{ fontSize: 16, fontWeight: 800, color: "var(--c-text)", marginBottom: 4 }}>{member.name}</div>
                  <div style={{ fontSize: 12, color: "var(--c-dim)" }}>{member.email}</div>
                  <div style={{ display: "flex", gap: 16, marginTop: 10, flexWrap: "wrap" }}>
                    <div>
                      <div style={{ fontSize: 10, color: "var(--c-dim)", fontWeight: 700, textTransform: "uppercase", marginBottom: 2 }}>Hours</div>
                      <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
                        <span style={{ fontSize: 20, fontWeight: 900, color: totalMins > OT_WEEK ? "#f59e0b" : ACCENT }}>{fmtDur(totalMins)}</span>
                        {totalMins > OT_WEEK && <span style={{ background: "#f59e0b22", color: "#f59e0b", borderRadius: 6, padding: "2px 8px", fontSize: 11, fontWeight: 700 }}>40h+ OT</span>}
                      </div>
                    </div>
                    <div>
                      <div style={{ fontSize: 10, color: "var(--c-dim)", fontWeight: 700, textTransform: "uppercase", marginBottom: 2 }}>Days</div>
                      <div style={{ fontSize: 20, fontWeight: 900, color: "var(--c-muted)" }}>{daysWorked}</div>
                    </div>
                    <div>
                      <div style={{ fontSize: 10, color: "var(--c-dim)", fontWeight: 700, textTransform: "uppercase", marginBottom: 2 }}>Hourly Rate</div>
                      {editingRate === member.id ? (
                        <div style={{ display: "flex", gap: 6, alignItems: "center" }}>
                          <span style={{ color: "var(--c-muted)", fontSize: 14 }}>$</span>
                          <input autoFocus type="number" value={rateInput} onChange={e => setRateInput(e.target.value)}
                            onKeyDown={e => { if (e.key === "Enter") saveRate(member.id, parseFloat(rateInput) || 0) }}
                            style={{ background: "var(--c-raised)", border: `1px solid ${ACCENT}`, borderRadius: 6, padding: "4px 8px", color: "var(--c-text)", fontSize: 14, width: 70, outline: "none" }} />
                          <button onClick={() => saveRate(member.id, parseFloat(rateInput) || 0)}
                            style={{ background: "#3a0000", border: `1px solid ${ACCENT}`, borderRadius: 6, padding: "4px 10px", color: ACCENT, fontSize: 12, fontWeight: 700, cursor: "pointer" }}>Save</button>
                          <button onClick={() => setEditingRate(null)}
                            style={{ background: "transparent", border: "none", color: "var(--c-dim)", fontSize: 12, cursor: "pointer" }}>Cancel</button>
                        </div>
                      ) : (
                        <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
                          <span style={{ fontSize: 20, fontWeight: 900, color: "#e07030" }}>
                            {member.hourly_rate ? `$${member.hourly_rate}/hr` : "Not set"}
                          </span>
                          <button onClick={() => { setEditingRate(member.id); setRateInput(String(member.hourly_rate ?? "")) }}
                            style={{ background: "var(--c-raised)", border: "1px solid var(--c-border)", borderRadius: 6, padding: "3px 8px", color: "var(--c-dim)", fontSize: 11, cursor: "pointer" }}>Edit</button>
                        </div>
                      )}
                    </div>
                    <div>
                      <div style={{ fontSize: 10, color: "var(--c-dim)", fontWeight: 700, textTransform: "uppercase", marginBottom: 2 }}>Total Pay</div>
                      <div style={{ fontSize: 20, fontWeight: 900, color: member.hourly_rate ? "#50c8a0" : "var(--c-faint)" }}>
                        {member.hourly_rate ? `$${pay.toFixed(2)}` : "—"}
                      </div>
                    </div>
                  </div>
                </div>
                <button onClick={() => setCollapsedCrew(prev => {
                    const next = new Set(prev)
                    if (next.has(member.id)) next.delete(member.id); else next.add(member.id)
                    return next
                  })}
                  style={{ background: "var(--c-raised)", border: "1px solid var(--c-subtle)", borderRadius: 8, padding: "8px 14px", color: "var(--c-dim)", fontSize: 12, fontWeight: 700, cursor: "pointer", whiteSpace: "nowrap" }}>
                  {isExpanded ? "Hide " : "Show "}
                </button>
              </div>
            </div>

            {isExpanded && (
              <>
                <div style={{ padding: "8px 20px", background: "var(--c-surface)", display: "grid", gridTemplateColumns: "1fr 1fr 1fr 1fr 1fr 52px", gap: 8 }}>
                  {["Date", "Clock In", "Clock Out", "Location", "Hours", ""].map(h => (
                    <span key={h} style={{ fontSize: 10, color: "var(--c-dim)", fontWeight: 700, textTransform: "uppercase", letterSpacing: 0.5 }}>{h}</span>
                  ))}
                </div>
                {cards.map(tc => {
                  const mins = calcMins(tc)
                  const dayPay = (mins / 60) * (member.hourly_rate ?? 0)
                  const isOT = mins > OT_DAY
                  const isEditing = editingTc === tc.id
                  return (
                    <div key={tc.id} style={{
                      padding: "12px 20px", borderTop: "1px solid var(--c-bg)",
                      display: "grid", gridTemplateColumns: "1fr 1fr 1fr 1fr 1fr 52px", gap: 8, alignItems: "center",
                      background: isOT ? "#1e1408" : "transparent",
                    }}>
                      <div style={{ fontSize: 13, fontWeight: 600, color: "var(--c-text)" }}>
                        {new Date(tc.date + "T12:00:00").toLocaleDateString("en-US", { weekday: "short", month: "short", day: "numeric" })}
                      </div>
                      {isEditing ? (
                        <>
                          <input type="time" value={editTcForm.clock_in}
                            onChange={e => setEditTcForm(f => ({ ...f, clock_in: e.target.value }))}
                            style={{ background: "var(--c-raised)", border: "1px solid #e05555", borderRadius: 6, padding: "4px 8px", color: "var(--c-text)", fontSize: 12, outline: "none" }} />
                          <input type="time" value={editTcForm.clock_out}
                            onChange={e => setEditTcForm(f => ({ ...f, clock_out: e.target.value }))}
                            style={{ background: "var(--c-raised)", border: "1px solid var(--c-faint)", borderRadius: 6, padding: "4px 8px", color: "var(--c-text)", fontSize: 12, outline: "none" }} />
                          <div />
                          <div />
                        </>
                      ) : (
                        <>
                          <div style={{ fontSize: 13, color: ACCENT, fontWeight: 600 }}>{fmtTime(tc.clock_in)}</div>
                          <div>
                            {tc.clock_out
                              ? <span style={{ fontSize: 13, color: "var(--c-text)", fontWeight: 600 }}>{fmtTime(tc.clock_out)}</span>
                              : <span style={{ fontSize: 12, color: "#50c8a0", fontWeight: 600 }}> Active</span>}
                          </div>
                          <div style={{ display: "flex", alignItems: "center", gap: 4, minWidth: 0 }}>
                            {tc.store_address
                              ? <><span style={{ fontSize: 11 }}></span><span style={{ fontSize: 11, color: "var(--c-dim)", overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>{tc.store_address}</span></>
                              : <span style={{ fontSize: 11, color: "var(--c-faint)" }}>—</span>}
                          </div>
                          <div>
                            <div style={{ display: "flex", alignItems: "center", gap: 6 }}>
                              <span style={{ fontSize: 13, fontWeight: 800, color: isOT ? "#f59e0b" : "#e07030" }}>{fmtDur(mins)}</span>
                              {isOT && <span style={{ background: "#f59e0b22", color: "#f59e0b", borderRadius: 4, padding: "1px 5px", fontSize: 10, fontWeight: 700 }}>OT</span>}
                            </div>
                            {member.hourly_rate ? <div style={{ fontSize: 11, color: "var(--c-dim)" }}>${dayPay.toFixed(2)}</div> : null}
                          </div>
                        </>
                      )}
                      <div style={{ display: "flex", flexDirection: "column", gap: 4 }}>
                        {isEditing ? (
                          <>
                            <button onClick={() => saveEditTc(tc)} disabled={savingTc}
                              style={{ background: "#3a0000", border: "1px solid #e05555", borderRadius: 5, padding: "4px 6px", color: "#e05555", fontSize: 11, fontWeight: 700, cursor: "pointer" }}>
                              {savingTc ? "..." : "Save"}
                            </button>
                            <button onClick={() => setEditingTc(null)}
                              style={{ background: "var(--c-raised)", border: "1px solid var(--c-border)", borderRadius: 5, padding: "4px 6px", color: "var(--c-dim)", fontSize: 11, cursor: "pointer" }}>
                              ×
                            </button>
                          </>
                        ) : (
                          <button onClick={() => { setEditingTc(tc.id); setEditTcForm({ clock_in: localTimeStr(tc.clock_in), clock_out: tc.clock_out ? localTimeStr(tc.clock_out) : "" }) }}
                            style={{ background: "var(--c-raised)", border: "1px solid var(--c-subtle)", borderRadius: 5, padding: "4px 8px", color: "var(--c-dim)", fontSize: 11, cursor: "pointer" }}>
                            Edit
                          </button>
                        )}
                      </div>
                    </div>
                  )
                })}
                <div style={{ padding: "14px 20px", borderTop: "1px solid var(--c-subtle)", background: "var(--c-surface)", display: "flex", justifyContent: "space-between", alignItems: "center" }}>
                  <span style={{ fontSize: 13, color: "var(--c-dim)", fontWeight: 700 }}>
                    {fmtDur(totalMins)} × {member.hourly_rate ? `$${member.hourly_rate}/hr` : "rate not set"}
                  </span>
                  <span style={{ fontSize: 18, fontWeight: 900, color: member.hourly_rate ? "#50c8a0" : "var(--c-faint)" }}>
                    {member.hourly_rate ? `$${pay.toFixed(2)}` : "Set a rate to calculate pay"}
                  </span>
                </div>
              </>
            )}
          </div>
        )
      })}
    </div>
  )
}
