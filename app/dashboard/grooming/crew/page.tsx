"use client"

import { useEffect, useMemo, useState } from "react"
import { supabase } from "@/lib/supabase"

const ACCENT = "#c47a2b"
const ACCENT_BG = "#c47a2b20"
const ACCENT_BORDER = "#c47a2b40"
const ACCENT_DARK = "#3a2010"
const ROLE = "grooming_staff"
const TITLE = "Staff"

const DAY_NAMES = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"]
const CARD_COLORS = ["#c47a2b", "#4a9edd", "#50c8a0", "#8060e0", "#e07030", "#e05555"]

interface StaffMember { id: string; name: string; email: string; photo_url?: string }
interface TimeOff { id: string; staff_id: string; start_date: string; end_date: string; reason: string | null; status: string }
interface CrewSchedule { id: string; staff_id: string; day_of_week: number; start_time: string; end_time: string }

function fmtDate(d: string) {
  const [y, m, day] = d.split("-").map(Number)
  return new Date(y, m - 1, day).toLocaleDateString("en-US", { month: "short", day: "numeric", year: "numeric" })
}

function generatePwd() {
  const chars = "ABCDEFGHJKMNPQRSTUVWXYZabcdefghjkmnpqrstuvwxyz23456789"
  return Array.from({ length: 10 }, () => chars[Math.floor(Math.random() * chars.length)]).join("")
}

export default function GroomingCrewPage() {
  const [pageTab, setPageTab] = useState<"staff" | "schedule" | "requests">("staff")
  const [crew, setCrew] = useState<StaffMember[]>([])
  const [loading, setLoading] = useState(true)
  const [tenantId, setTenantId] = useState<string | null>(null)
  const [showAdd, setShowAdd] = useState(false)
  const [saving, setSaving] = useState(false)
  const [resetting, setResetting] = useState<string | null>(null)
  const [deleting, setDeleting] = useState<string | null>(null)
  const [error, setError] = useState("")
  const [success, setSuccess] = useState("")
  const [form, setForm] = useState({ name: "", email: "", password: "" })
  const [showPassword, setShowPassword] = useState(false)
  const [copied, setCopied] = useState(false)
  const [uploadingPhoto, setUploadingPhoto] = useState<string | null>(null)

  const [schedules, setSchedules] = useState<CrewSchedule[]>([])
  const [editingCell, setEditingCell] = useState<{ staffId: string; dow: number } | null>(null)
  const [cellForm, setCellForm] = useState({ start_time: "09:00", end_time: "17:00" })
  const [savingCell, setSavingCell] = useState(false)

  const [timeOffData, setTimeOffData] = useState<Record<string, TimeOff[]>>({})
  const [allRequests, setAllRequests] = useState<TimeOff[]>([])
  const [expandedTimeOff, setExpandedTimeOff] = useState<string | null>(null)
  const [addingTimeOff, setAddingTimeOff] = useState<string | null>(null)
  const [timeOffForm, setTimeOffForm] = useState({ start_date: "", end_date: "", reason: "" })
  const [savingTimeOff, setSavingTimeOff] = useState(false)
  const [deletingTimeOff, setDeletingTimeOff] = useState<string | null>(null)
  const [approvingId, setApprovingId] = useState<string | null>(null)

  const pendingCount = allRequests.filter(r => r.status === "pending").length

  const weekDates = useMemo(() => {
    const now = new Date()
    const y = now.getFullYear(), m = now.getMonth(), d = now.getDate()
    const dow = now.getDay()
    return Array.from({ length: 7 }, (_, i) => {
      const dt = new Date(y, m, d - dow + i)
      return `${dt.getFullYear()}-${String(dt.getMonth()+1).padStart(2,"0")}-${String(dt.getDate()).padStart(2,"0")}`
    })
  }, [])

  function getApprovedTimeOff(staffId: string, dow: number) {
    const date = weekDates[dow]
    return (timeOffData[staffId] ?? []).find(t => t.status === "approved" && t.start_date <= date && t.end_date >= date) ?? null
  }

  const inputStyle: React.CSSProperties = { background: "#111", border: "1px solid #222", borderRadius: 8, padding: "10px 14px", color: "#fff", fontSize: 14, width: "100%", outline: "none" }
  const smInput: React.CSSProperties = { background: "#111", border: "1px solid #1a1a1a", borderRadius: 7, padding: "8px 10px", color: "#fff", fontSize: 12, width: "100%", outline: "none", boxSizing: "border-box" }
  const statusColor: Record<string, string> = { pending: "#e07030", approved: "#50c8a0", denied: "#e05555" }
  const statusBg: Record<string, string> = { pending: "#e0703020", approved: "#50c8a020", denied: "#e0555520" }

  useEffect(() => { loadCrew() }, [])

  async function getToken() {
    const { data } = await supabase.auth.getSession()
    return data.session?.access_token ?? ""
  }

  async function getTenantId(): Promise<string | null> {
    if (tenantId) return tenantId
    const { data: { user } } = await supabase.auth.getUser()
    if (!user) return null
    const { data: prof } = await supabase.from("profiles").select("tenant_id").eq("id", user.id).single()
    const tid = prof?.tenant_id ?? null
    if (tid) setTenantId(tid)
    return tid
  }

  async function loadCrew() {
    setLoading(true)
    const token = await getToken()
    const res = await fetch(`/api/crew?role=${ROLE}`, { headers: token ? { Authorization: `Bearer ${token}` } : {} })
    const data = await res.json()
    setCrew(data.crew ?? [])
    setLoading(false)
    const tid = await getTenantId()
    if (tid) { await loadTimeOff(tid); await loadSchedules(tid) }
  }

  async function loadSchedules(tid: string) {
    const { data } = await supabase.from("crew_schedules").select("*").eq("tenant_id", tid)
    setSchedules(data ?? [])
  }

  async function loadTimeOff(tid: string) {
    const today = new Date().toISOString().split("T")[0]
    const { data } = await supabase.from("staff_time_off").select("*").eq("tenant_id", tid).gte("end_date", today).order("start_date")
    const grouped: Record<string, TimeOff[]> = {}
    const all: TimeOff[] = []
    ;(data ?? []).forEach((t: TimeOff) => {
      if (!grouped[t.staff_id]) grouped[t.staff_id] = []
      grouped[t.staff_id].push(t)
      all.push(t)
    })
    setTimeOffData(grouped)
    setAllRequests(all)
  }

  async function approveTimeOff(id: string, status: "approved" | "denied") {
    setApprovingId(id)
    await supabase.from("staff_time_off").update({ status }).eq("id", id)
    const tid = await getTenantId()
    if (tid) await loadTimeOff(tid)
    setApprovingId(null)
  }

  async function saveScheduleCell(staffId: string, dow: number, start: string, end: string) {
    setSavingCell(true)
    const tid = await getTenantId()
    const existing = schedules.find(s => s.staff_id === staffId && s.day_of_week === dow)
    if (existing) {
      const { data } = await supabase.from("crew_schedules").update({ start_time: start, end_time: end }).eq("id", existing.id).select().single()
      if (data) setSchedules(prev => prev.map(s => s.id === existing.id ? data : s))
    } else {
      const { data } = await supabase.from("crew_schedules").insert({ tenant_id: tid, staff_id: staffId, day_of_week: dow, start_time: start, end_time: end }).select().single()
      if (data) setSchedules(prev => [...prev, data])
    }
    setSavingCell(false)
    setEditingCell(null)
  }

  async function removeScheduleCell(staffId: string, dow: number) {
    const existing = schedules.find(s => s.staff_id === staffId && s.day_of_week === dow)
    if (!existing) return
    await supabase.from("crew_schedules").delete().eq("id", existing.id)
    setSchedules(prev => prev.filter(s => s.id !== existing.id))
    setEditingCell(null)
  }

  async function saveTimeOff(staffId: string) {
    if (!timeOffForm.start_date || !timeOffForm.end_date) return
    setSavingTimeOff(true)
    const tid = await getTenantId()
    await supabase.from("staff_time_off").insert({ staff_id: staffId, tenant_id: tid, start_date: timeOffForm.start_date, end_date: timeOffForm.end_date, reason: timeOffForm.reason || null, status: "pending" })
    const member = crew.find(c => c.id === staffId)
    const { data: { user } } = await supabase.auth.getUser()
    if (user) fetch("/api/push/notify", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ userId: user.id, title: "Time Off Request", body: `${member?.name ?? "A staff member"} requested time off`, tag: "time-off" }) })
    if (tid) await loadTimeOff(tid)
    setAddingTimeOff(null)
    setTimeOffForm({ start_date: "", end_date: "", reason: "" })
    setSavingTimeOff(false)
  }

  async function removeTimeOff(id: string) {
    setDeletingTimeOff(id)
    await supabase.from("staff_time_off").delete().eq("id", id)
    const tid = await getTenantId()
    if (tid) await loadTimeOff(tid)
    setDeletingTimeOff(null)
  }

  async function addCrew(e: React.FormEvent) {
    e.preventDefault()
    setSaving(true); setError(""); setSuccess("")
    const token = await getToken()
    const res = await fetch("/api/crew", {
      method: "POST",
      headers: { "Content-Type": "application/json", Authorization: `Bearer ${token}` },
      body: JSON.stringify({ ...form, role: ROLE }),
    })
    const data = await res.json()
    if (!res.ok) { setError(data.error ?? "Failed to create staff member") }
    else {
      setSuccess(`${form.name} added — share their login: ${form.email} / ${form.password}`)
      setCrew(prev => [...prev, data])
      setForm({ name: "", email: "", password: "" })
      setShowAdd(false)
    }
    setSaving(false)
  }

  async function deleteStaff(member: StaffMember) {
    if (!confirm(`Remove ${member.name}? This will delete their login permanently.`)) return
    setDeleting(member.id); setError("")
    const token = await getToken()
    const res = await fetch("/api/crew", {
      method: "DELETE",
      headers: { "Content-Type": "application/json", Authorization: `Bearer ${token}` },
      body: JSON.stringify({ userId: member.id }),
    })
    const data = await res.json()
    if (!res.ok) { setError(data.error ?? "Failed to remove staff member") }
    else { setCrew(prev => prev.filter(c => c.id !== member.id)); setSuccess(`${member.name} has been removed`) }
    setDeleting(null)
  }

  async function resetPassword(member: StaffMember) {
    const newPwd = generatePwd()
    if (!confirm(`Reset password for ${member.name}?\nNew password: ${newPwd}\n\nSave this!`)) return
    setResetting(member.id); setError("")
    const token = await getToken()
    const res = await fetch("/api/crew/reset-password", {
      method: "POST",
      headers: { "Content-Type": "application/json", Authorization: `Bearer ${token}` },
      body: JSON.stringify({ userId: member.id, password: newPwd }),
    })
    const data = await res.json()
    if (!res.ok) { setError(data.error ?? "Failed to reset password") }
    else { setSuccess(`Password reset for ${member.name}: ${newPwd}`) }
    setResetting(null)
  }

  function generatePassword() { const pwd = generatePwd(); setForm(p => ({ ...p, password: pwd })); setShowPassword(true) }
  async function copyPassword() { await navigator.clipboard.writeText(form.password); setCopied(true); setTimeout(() => setCopied(false), 2000) }

  async function uploadPhoto(member: StaffMember, file: File) {
    setUploadingPhoto(member.id)
    try {
      const ext = file.name.split(".").pop()
      const path = `staff-photos/${member.id}.${ext}`
      const { error: upErr } = await supabase.storage.from("staff-photos").upload(path, file, { upsert: true })
      if (upErr) throw upErr
      const { data: { publicUrl } } = supabase.storage.from("staff-photos").getPublicUrl(path)
      await supabase.from("profiles").update({ photo_url: publicUrl }).eq("id", member.id)
      setCrew(prev => prev.map(c => c.id === member.id ? { ...c, photo_url: publicUrl } : c))
    } catch (err: any) { setError(err.message) }
    setUploadingPhoto(null)
  }

  return (
    <div style={{ padding: 32 }}>
      <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: 20 }}>
        <div>
          <h1 style={{ fontSize: 24, fontWeight: 800, marginBottom: 4 }}>{TITLE}</h1>
          <p style={{ color: "#555", fontSize: 14 }}>Manage staff logins, schedules, and time off</p>
        </div>
        {pageTab === "staff" && (
          <button onClick={() => { setShowAdd(!showAdd); setError(""); setSuccess("") }} style={{ background: ACCENT_DARK, border: `1px solid ${ACCENT}`, borderRadius: 10, padding: "10px 20px", color: ACCENT, fontSize: 14, fontWeight: 700, cursor: "pointer" }}>
            + Add {TITLE} Member
          </button>
        )}
      </div>

      <div style={{ display: "flex", background: "#0a0a0a", border: "1px solid #111", borderRadius: 12, overflow: "hidden", marginBottom: 24 }}>
        {(["staff", "schedule", "requests"] as const).map(t => (
          <button key={t} onClick={() => setPageTab(t)} style={{
            flex: 1, padding: "12px 0", background: pageTab === t ? ACCENT_BG : "transparent",
            border: "none", borderRight: t !== "requests" ? "1px solid #111" : "none",
            color: pageTab === t ? ACCENT : "#555", fontSize: 13, fontWeight: 700, cursor: "pointer",
            position: "relative",
          }}>
            {t === "staff" ? `${TITLE} Members` : t === "schedule" ? "Weekly Schedule" : "Time Off Requests"}
            {t === "requests" && pendingCount > 0 && (
              <span style={{ position: "absolute", top: 6, right: 10, background: "#e05555", color: "#fff", borderRadius: "50%", width: 18, height: 18, fontSize: 10, fontWeight: 800, display: "flex", alignItems: "center", justifyContent: "center" }}>
                {pendingCount}
              </span>
            )}
          </button>
        ))}
      </div>

      {error && <div style={{ background: "#e0555520", border: "1px solid #e05555", borderRadius: 10, padding: "10px 16px", color: "#e05555", fontSize: 13, marginBottom: 16 }}>{error}</div>}
      {success && <div style={{ background: ACCENT_BG, border: `1px solid ${ACCENT}`, borderRadius: 10, padding: "10px 16px", color: ACCENT, fontSize: 13, marginBottom: 16 }}>{success}</div>}

      {showAdd && (
        <div style={{ background: "#0a0a0a", border: `1px solid ${ACCENT_DARK}`, borderRadius: 14, padding: 24, marginBottom: 24 }}>
          <h3 style={{ fontSize: 15, fontWeight: 700, marginBottom: 18 }}>New {TITLE} Member</h3>
          <form onSubmit={addCrew} style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 14 }}>
            <div style={{ display: "flex", flexDirection: "column", gap: 6 }}>
              <label style={{ color: "#888", fontSize: 12, fontWeight: 600 }}>Full Name</label>
              <input required style={inputStyle} placeholder="e.g. Jamie Lee" value={form.name} onChange={e => setForm(p => ({ ...p, name: e.target.value }))} />
            </div>
            <div style={{ display: "flex", flexDirection: "column", gap: 6 }}>
              <label style={{ color: "#888", fontSize: 12, fontWeight: 600 }}>Email (their login)</label>
              <input required type="email" style={inputStyle} placeholder="jamie@groomingco.com" value={form.email} onChange={e => setForm(p => ({ ...p, email: e.target.value }))} />
            </div>
            <div style={{ gridColumn: "1 / -1", display: "flex", flexDirection: "column", gap: 6 }}>
              <label style={{ color: "#888", fontSize: 12, fontWeight: 600 }}>Password</label>
              <div style={{ display: "flex", gap: 8 }}>
                <div style={{ position: "relative", flex: 1 }}>
                  <input required style={{ ...inputStyle, paddingRight: 44 }} type={showPassword ? "text" : "password"} placeholder="Min 6 characters" value={form.password} onChange={e => setForm(p => ({ ...p, password: e.target.value }))} />
                  <button type="button" onClick={() => setShowPassword(!showPassword)} style={{ position: "absolute", right: 10, top: "50%", transform: "translateY(-50%)", background: "none", border: "none", color: "#555", cursor: "pointer", fontSize: 14 }}>{showPassword ? "Hide" : "Show"}</button>
                </div>
                <button type="button" onClick={generatePassword} style={{ background: "#111", border: "1px solid #222", borderRadius: 8, padding: "10px 14px", color: "#888", fontSize: 13, cursor: "pointer", whiteSpace: "nowrap" }}>Generate</button>
                {form.password && (
                  <button type="button" onClick={copyPassword} style={{ background: copied ? ACCENT_DARK : "#111", border: `1px solid ${copied ? ACCENT : "#222"}`, borderRadius: 8, padding: "10px 14px", color: copied ? ACCENT : "#888", fontSize: 13, cursor: "pointer", whiteSpace: "nowrap" }}>
                    {copied ? "Copied!" : "Copy"}
                  </button>
                )}
              </div>
            </div>
            <div style={{ gridColumn: "1 / -1", display: "flex", gap: 10 }}>
              <button type="submit" disabled={saving} style={{ background: ACCENT_DARK, border: `1px solid ${ACCENT}`, borderRadius: 8, padding: "10px 24px", color: ACCENT, fontSize: 14, fontWeight: 700, cursor: "pointer", opacity: saving ? 0.6 : 1 }}>
                {saving ? "Creating..." : "Create Account"}
              </button>
              <button type="button" onClick={() => setShowAdd(false)} style={{ background: "#111", border: "1px solid #222", borderRadius: 8, padding: "10px 20px", color: "#888", fontSize: 14, cursor: "pointer" }}>Cancel</button>
            </div>
          </form>
        </div>
      )}

      {/* STAFF TAB */}
      {pageTab === "staff" && (
        <>
          {loading && <p style={{ color: "#555", fontSize: 14 }}>Loading staff...</p>}
          {!loading && crew.length === 0 && (
            <div style={{ background: "#0a0a0a", border: "1px solid #111", borderRadius: 14, padding: 48, textAlign: "center" }}>
              <p style={{ color: "#555", fontSize: 14 }}>No staff members yet.</p>
            </div>
          )}
          <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fill, minmax(300px, 1fr))", gap: 14 }}>
            {crew.map(member => {
              const memberTimeOff = timeOffData[member.id] ?? []
              const isExpanded = expandedTimeOff === member.id
              const isAdding = addingTimeOff === member.id
              return (
                <div key={member.id} style={{ background: "#0a0a0a", border: "1px solid #111", borderRadius: 14, padding: 20 }}>
                  <div style={{ display: "flex", justifyContent: "space-between", alignItems: "flex-start", marginBottom: 16 }}>
                    <div style={{ display: "flex", alignItems: "center", gap: 12 }}>
                      <label style={{ position: "relative", cursor: "pointer", flexShrink: 0 }}>
                        <input type="file" accept="image/*" style={{ display: "none" }} onChange={e => { const f = e.target.files?.[0]; if (f) uploadPhoto(member, f) }} />
                        <div style={{ width: 48, height: 48, borderRadius: "50%", background: ACCENT_DARK, display: "flex", alignItems: "center", justifyContent: "center", fontSize: 18, fontWeight: 700, color: ACCENT, overflow: "hidden", border: `2px solid ${ACCENT_BORDER}` }}>
                          {uploadingPhoto === member.id ? <span style={{ fontSize: 10 }}>...</span> : member.photo_url ? <img src={member.photo_url} alt={member.name} style={{ width: "100%", height: "100%", objectFit: "cover" }} /> : member.name.charAt(0).toUpperCase()}
                        </div>
                        <div style={{ position: "absolute", bottom: 0, right: 0, width: 16, height: 16, borderRadius: "50%", background: "#222", border: "1px solid #333", display: "flex", alignItems: "center", justifyContent: "center", fontSize: 9, color: "#888" }}>+</div>
                      </label>
                      <div>
                        <div style={{ fontSize: 15, fontWeight: 700, color: "#fff" }}>{member.name}</div>
                        <div style={{ fontSize: 12, color: "#555", marginTop: 2 }}>{member.email}</div>
                      </div>
                    </div>
                    <span style={{ background: ACCENT_BG, color: ACCENT, padding: "3px 10px", borderRadius: 20, fontSize: 11, fontWeight: 700 }}>Staff</span>
                  </div>

                  <div style={{ display: "flex", gap: 8, marginBottom: 10 }}>
                    <button onClick={() => resetPassword(member)} disabled={resetting === member.id} style={{ flex: 1, background: "#4a9edd15", border: "1px solid #4a9edd40", borderRadius: 8, padding: "8px 12px", color: "#4a9edd", fontSize: 12, fontWeight: 600, cursor: "pointer", opacity: resetting === member.id ? 0.5 : 1 }}>
                      {resetting === member.id ? "Resetting..." : "Reset Password"}
                    </button>
                    <button onClick={() => deleteStaff(member)} disabled={deleting === member.id} style={{ flex: 1, background: "#e0555510", border: "1px solid #e0555540", borderRadius: 8, padding: "8px 12px", color: "#e05555", fontSize: 12, fontWeight: 600, cursor: "pointer", opacity: deleting === member.id ? 0.5 : 1 }}>
                      {deleting === member.id ? "Removing..." : "Remove"}
                    </button>
                  </div>

                  <div style={{ borderTop: "1px solid #111", paddingTop: 10 }}>
                    <button onClick={() => { setExpandedTimeOff(isExpanded ? null : member.id); setAddingTimeOff(null) }}
                      style={{ background: "none", border: "none", color: "#555", fontSize: 12, cursor: "pointer", display: "flex", alignItems: "center", gap: 6, padding: 0, width: "100%" }}>
                      <span style={{ color: memberTimeOff.length > 0 ? "#e07030" : "#444", fontSize: 11, fontWeight: 700 }}>
                        {isExpanded ? "" : ""} Time Off
                      </span>
                      {memberTimeOff.length > 0 && (
                        <span style={{ background: "#e0703020", color: "#e07030", padding: "1px 7px", borderRadius: 10, fontSize: 10, fontWeight: 700 }}>{memberTimeOff.length}</span>
                      )}
                    </button>
                    {isExpanded && (
                      <div style={{ marginTop: 10, display: "flex", flexDirection: "column", gap: 6 }}>
                        {memberTimeOff.length === 0 && !isAdding && <div style={{ fontSize: 11, color: "#333", padding: "6px 0" }}>No upcoming time off</div>}
                        {memberTimeOff.map(to => (
                          <div key={to.id} style={{ display: "flex", alignItems: "center", gap: 8, background: "#111", borderRadius: 8, padding: "8px 10px" }}>
                            <div style={{ flex: 1, minWidth: 0 }}>
                              <div style={{ fontSize: 11, fontWeight: 700, color: "#e07030" }}>
                                {fmtDate(to.start_date)}{to.start_date !== to.end_date ? ` – ${fmtDate(to.end_date)}` : ""}
                              </div>
                              {to.reason && <div style={{ fontSize: 10, color: "#555", marginTop: 2, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>{to.reason}</div>}
                            </div>
                            <span style={{ background: statusBg[to.status] ?? "#1a1a1a", color: statusColor[to.status] ?? "#888", padding: "2px 7px", borderRadius: 8, fontSize: 9, fontWeight: 700, flexShrink: 0 }}>
                              {(to.status ?? "pending").toUpperCase()}
                            </span>
                            <button onClick={() => removeTimeOff(to.id)} disabled={deletingTimeOff === to.id}
                              style={{ background: "none", border: "none", color: "#333", cursor: "pointer", fontSize: 14, padding: "0 2px", flexShrink: 0, opacity: deletingTimeOff === to.id ? 0.4 : 1 }}>×</button>
                          </div>
                        ))}
                        {isAdding ? (
                          <div style={{ background: "#111", borderRadius: 10, padding: 12, display: "flex", flexDirection: "column", gap: 8 }}>
                            <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 8 }}>
                              <div>
                                <div style={{ fontSize: 9, color: "#555", fontWeight: 700, marginBottom: 4, textTransform: "uppercase" }}>Start</div>
                                <input type="date" value={timeOffForm.start_date} onChange={e => setTimeOffForm(f => ({ ...f, start_date: e.target.value }))} style={smInput} />
                              </div>
                              <div>
                                <div style={{ fontSize: 9, color: "#555", fontWeight: 700, marginBottom: 4, textTransform: "uppercase" }}>End</div>
                                <input type="date" value={timeOffForm.end_date} onChange={e => setTimeOffForm(f => ({ ...f, end_date: e.target.value }))} style={smInput} />
                              </div>
                            </div>
                            <div>
                              <div style={{ fontSize: 9, color: "#555", fontWeight: 700, marginBottom: 4, textTransform: "uppercase" }}>Reason (optional)</div>
                              <input value={timeOffForm.reason} placeholder="Vacation, sick leave..." onChange={e => setTimeOffForm(f => ({ ...f, reason: e.target.value }))} style={smInput} />
                            </div>
                            <div style={{ display: "flex", gap: 6 }}>
                              <button onClick={() => saveTimeOff(member.id)} disabled={savingTimeOff || !timeOffForm.start_date || !timeOffForm.end_date}
                                style={{ flex: 1, background: ACCENT_DARK, border: `1px solid ${ACCENT}`, borderRadius: 7, padding: "8px", color: ACCENT, fontSize: 12, fontWeight: 700, cursor: "pointer", opacity: savingTimeOff ? 0.6 : 1 }}>
                                {savingTimeOff ? "Saving..." : "Save"}
                              </button>
                              <button onClick={() => { setAddingTimeOff(null); setTimeOffForm({ start_date: "", end_date: "", reason: "" }) }}
                                style={{ background: "#1a1a1a", border: "1px solid #222", borderRadius: 7, padding: "8px 12px", color: "#666", fontSize: 12, cursor: "pointer" }}>Cancel</button>
                            </div>
                          </div>
                        ) : (
                          <button onClick={() => setAddingTimeOff(member.id)}
                            style={{ background: "#111", border: "1px dashed #1e1e1e", borderRadius: 8, padding: "8px", color: "#444", fontSize: 11, cursor: "pointer", fontWeight: 600 }}>
                            + Add Time Off
                          </button>
                        )}
                      </div>
                    )}
                  </div>
                </div>
              )
            })}
          </div>
        </>
      )}

      {/* SCHEDULE TAB */}
      {pageTab === "schedule" && (
        <div>
          {crew.length === 0 ? (
            <div style={{ background: "#0a0a0a", border: "1px solid #111", borderRadius: 14, padding: 48, textAlign: "center" }}>
              <p style={{ color: "#555", fontSize: 14 }}>Add staff members first to set their schedule.</p>
            </div>
          ) : (
            <>
              <div style={{ fontSize: 12, color: "#555", marginBottom: 16 }}>Click any cell to set shift hours. Click again to edit or remove.</div>
              <div style={{ overflowX: "auto" }}>
                <div style={{ minWidth: 640 }}>
                  <div style={{ display: "grid", gridTemplateColumns: "160px repeat(7, 1fr)", gap: 1, marginBottom: 1 }}>
                    <div />
                    {DAY_NAMES.map(d => (
                      <div key={d} style={{ padding: "8px 4px", textAlign: "center", fontSize: 11, fontWeight: 700, color: "#444", textTransform: "uppercase", letterSpacing: 0.5 }}>{d}</div>
                    ))}
                  </div>
                  {crew.map((member, mi) => {
                    const color = CARD_COLORS[mi % CARD_COLORS.length]
                    return (
                      <div key={member.id} style={{ display: "grid", gridTemplateColumns: "160px repeat(7, 1fr)", gap: 1, marginBottom: 1 }}>
                        <div style={{ display: "flex", alignItems: "center", gap: 8, padding: "10px 12px", background: "#0a0a0a", borderRadius: "8px 0 0 8px" }}>
                          <div style={{ width: 32, height: 32, borderRadius: "50%", background: color + "22", border: `1px solid ${color}44`, display: "flex", alignItems: "center", justifyContent: "center", fontSize: 12, fontWeight: 800, color, flexShrink: 0 }}>
                            {member.name.split(" ").map(w => w[0]).join("").toUpperCase().slice(0, 2)}
                          </div>
                          <div style={{ fontSize: 12, fontWeight: 700, color: "#fff", overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>{member.name.split(" ")[0]}</div>
                        </div>
                        {DAY_NAMES.map((_, dow) => {
                          const sched = schedules.find(s => s.staff_id === member.id && s.day_of_week === dow)
                          const isEditing = editingCell?.staffId === member.id && editingCell?.dow === dow
                          const timeOff = getApprovedTimeOff(member.id, dow)
                          return (
                            <div key={dow} onClick={() => {
                              if (isEditing) { setEditingCell(null); return }
                              if (timeOff) {
                                const [ty, tm, td] = weekDates[dow].split("-").map(Number)
                                const dayLabel = new Date(ty, tm-1, td).toLocaleDateString("en-US", { weekday: "long", month: "short", day: "numeric" })
                                if (!confirm(` ${member.name.split(" ")[0]} has approved time off on ${dayLabel}.\n\nSchedule anyway?`)) return
                              }
                              setEditingCell({ staffId: member.id, dow })
                              setCellForm({ start_time: sched?.start_time ?? "09:00", end_time: sched?.end_time ?? "17:00" })
                            }}
                              style={{ background: timeOff ? "#e0703015" : isEditing ? color + "22" : sched ? color + "18" : "#0a0a0a", border: `1px solid ${timeOff ? "#e0703060" : isEditing ? color + "88" : sched ? color + "44" : "#111"}`, borderRadius: 6, padding: "6px 4px", cursor: "pointer", textAlign: "center", minHeight: 56, display: "flex", flexDirection: "column", alignItems: "center", justifyContent: "center", gap: 2 }}>
                              {isEditing ? (
                                <div onClick={e => e.stopPropagation()} style={{ display: "flex", flexDirection: "column", gap: 4, width: "100%", padding: "2px 4px" }}>
                                  <input type="time" value={cellForm.start_time} onChange={e => setCellForm(f => ({ ...f, start_time: e.target.value }))} style={{ background: "#111", border: "1px solid #222", borderRadius: 4, padding: "3px 4px", color: "#fff", fontSize: 10, width: "100%", outline: "none", boxSizing: "border-box" }} />
                                  <input type="time" value={cellForm.end_time} onChange={e => setCellForm(f => ({ ...f, end_time: e.target.value }))} style={{ background: "#111", border: "1px solid #222", borderRadius: 4, padding: "3px 4px", color: "#fff", fontSize: 10, width: "100%", outline: "none", boxSizing: "border-box" }} />
                                  <div style={{ display: "flex", gap: 3 }}>
                                    <button onClick={e => { e.stopPropagation(); saveScheduleCell(member.id, dow, cellForm.start_time, cellForm.end_time) }} disabled={savingCell}
                                      style={{ flex: 1, background: color, border: "none", borderRadius: 4, padding: "3px 0", color: "#fff", fontSize: 9, fontWeight: 800, cursor: "pointer" }}>
                                      {savingCell ? "..." : "Save"}
                                    </button>
                                    {sched && <button onClick={e => { e.stopPropagation(); removeScheduleCell(member.id, dow) }}
                                      style={{ background: "#e0555520", border: "1px solid #e0555540", borderRadius: 4, padding: "3px 5px", color: "#e05555", fontSize: 9, cursor: "pointer" }}>×</button>}
                                  </div>
                                </div>
                              ) : timeOff ? (
                                <div style={{ display: "flex", flexDirection: "column", alignItems: "center", gap: 3 }}>
                                  <div style={{ fontSize: 8, color: "#e07030", fontWeight: 800, textTransform: "uppercase", letterSpacing: 0.5, lineHeight: 1 }}>TIME</div>
                                  <div style={{ fontSize: 8, color: "#e07030", fontWeight: 800, textTransform: "uppercase", letterSpacing: 0.5, lineHeight: 1 }}>OFF</div>
                                  {sched && <div style={{ fontSize: 8, color: "#e07030", opacity: 0.5, textDecoration: "line-through", lineHeight: 1.2 }}>{sched.start_time.slice(0,5)}</div>}
                                </div>
                              ) : sched ? (
                                <>
                                  <div style={{ fontSize: 10, fontWeight: 800, color }}>{sched.start_time.slice(0, 5)}</div>
                                  <div style={{ fontSize: 9, color: color + "aa" }}>–</div>
                                  <div style={{ fontSize: 10, fontWeight: 800, color }}>{sched.end_time.slice(0, 5)}</div>
                                </>
                              ) : (
                                <div style={{ fontSize: 16, color: "#222" }}>+</div>
                              )}
                            </div>
                          )
                        })}
                      </div>
                    )
                  })}
                </div>
              </div>
            </>
          )}
        </div>
      )}

      {/* TIME OFF REQUESTS TAB */}
      {pageTab === "requests" && (
        <div>
          {allRequests.length === 0 ? (
            <div style={{ background: "#0a0a0a", border: "1px solid #111", borderRadius: 14, padding: 48, textAlign: "center" }}>
              <p style={{ color: "#555", fontSize: 14 }}>No time off requests yet.</p>
            </div>
          ) : (
            <div style={{ display: "flex", flexDirection: "column", gap: 10 }}>
              {["pending", "approved", "denied"].map(status => {
                const requests = allRequests.filter(r => (r.status ?? "pending") === status)
                if (!requests.length) return null
                return (
                  <div key={status}>
                    <div style={{ fontSize: 11, fontWeight: 700, color: statusColor[status] ?? "#888", letterSpacing: 1, marginBottom: 8, textTransform: "uppercase" }}>
                      {status} · {requests.length}
                    </div>
                    <div style={{ display: "flex", flexDirection: "column", gap: 8 }}>
                      {requests.map(req => {
                        const member = crew.find(c => c.id === req.staff_id)
                        return (
                          <div key={req.id} style={{ display: "flex", alignItems: "center", gap: 14, background: "#0a0a0a", border: `1px solid ${status === "pending" ? "#e0703030" : "#111"}`, borderRadius: 12, padding: "14px 18px" }}>
                            <div style={{ width: 36, height: 36, borderRadius: "50%", background: ACCENT_DARK, display: "flex", alignItems: "center", justifyContent: "center", fontSize: 14, fontWeight: 700, color: ACCENT, flexShrink: 0 }}>
                              {member?.name.charAt(0).toUpperCase() ?? "?"}
                            </div>
                            <div style={{ flex: 1, minWidth: 0 }}>
                              <div style={{ fontWeight: 700, color: "#fff", fontSize: 14 }}>{member?.name ?? "Unknown"}</div>
                              <div style={{ color: "#888", fontSize: 13, marginTop: 2 }}>
                                {fmtDate(req.start_date)}{req.start_date !== req.end_date ? ` – ${fmtDate(req.end_date)}` : ""}
                              </div>
                              {req.reason && <div style={{ color: "#555", fontSize: 12, marginTop: 2 }}>{req.reason}</div>}
                            </div>
                            <div style={{ display: "flex", gap: 8, alignItems: "center", flexShrink: 0 }}>
                              {status === "pending" && (
                                <>
                                  <button onClick={() => approveTimeOff(req.id, "approved")} disabled={approvingId === req.id}
                                    style={{ background: "#50c8a020", border: "1px solid #50c8a040", borderRadius: 8, padding: "8px 14px", color: "#50c8a0", fontSize: 12, fontWeight: 700, cursor: "pointer", opacity: approvingId === req.id ? 0.5 : 1 }}>
                                    Approve
                                  </button>
                                  <button onClick={() => approveTimeOff(req.id, "denied")} disabled={approvingId === req.id}
                                    style={{ background: "#e0555510", border: "1px solid #e0555540", borderRadius: 8, padding: "8px 14px", color: "#e05555", fontSize: 12, fontWeight: 700, cursor: "pointer", opacity: approvingId === req.id ? 0.5 : 1 }}>
                                    Deny
                                  </button>
                                </>
                              )}
                              {status !== "pending" && (
                                <span style={{ background: statusBg[status], color: statusColor[status], padding: "4px 12px", borderRadius: 8, fontSize: 11, fontWeight: 700 }}>
                                  {status.toUpperCase()}
                                </span>
                              )}
                              <button onClick={() => removeTimeOff(req.id)} style={{ background: "none", border: "none", color: "#333", cursor: "pointer", fontSize: 16, padding: "0 4px" }}>×</button>
                            </div>
                          </div>
                        )
                      })}
                    </div>
                  </div>
                )
              })}
            </div>
          )}
        </div>
      )}
    </div>
  )
}
