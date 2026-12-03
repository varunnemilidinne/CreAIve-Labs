"use client"

import { useEffect, useState } from "react"
import { supabase } from "@/lib/supabase"
import { Clock, Play, Square, Calendar, Users, Plus, X, Loader2, Download } from "lucide-react"

const COLOR = "#FF6B00"

interface Staff { id: string; name: string; role: string }
interface Entry {
  id: string; staff_id: string; staff_name: string
  clock_in: string; clock_out: string | null; notes: string
  hours?: number
}

function fmtTime(iso: string) {
  if (!iso) return "—"
  return new Date(iso).toLocaleTimeString("en-US", { hour: "numeric", minute: "2-digit" })
}
function fmtDate(iso: string) {
  return new Date(iso).toLocaleDateString("en-US", { weekday: "short", month: "short", day: "numeric" })
}
function calcHours(inn: string, out: string | null) {
  if (!out) return null
  return Math.round((new Date(out).getTime() - new Date(inn).getTime()) / 36000) / 100
}
function toDateStr(d: Date) { return `${d.getFullYear()}-${String(d.getMonth()+1).padStart(2,"0")}-${String(d.getDate()).padStart(2,"0")}` }

export default function TimecardsPage() {
  const [staff, setStaff] = useState<Staff[]>([])
  const [entries, setEntries] = useState<Entry[]>([])
  const [tenantId, setTenantId] = useState("")
  const [loading, setLoading] = useState(true)
  const [saving, setSaving] = useState(false)
  const [tab, setTab] = useState<"today"|"week"|"all">("today")
  const [showModal, setShowModal] = useState(false)
  const [form, setForm] = useState({ staff_id: "", clock_in: "", clock_out: "", notes: "" })
  const [clocingOut, setClocingOut] = useState<string | null>(null)

  useEffect(() => {
    supabase.auth.getUser().then(async ({ data }) => {
      if (!data.user) return
      const { data: prof } = await supabase.from("profiles").select("tenant_id").eq("id", data.user.id).single()
      if (!prof?.tenant_id) { setLoading(false); return }
      setTenantId(prof.tenant_id)
      const [s, e] = await Promise.all([
        supabase.from("indiabazar_staff").select("id, name, role").eq("tenant_id", prof.tenant_id).eq("status", "active").order("name"),
        supabase.from("indiabazar_timecards").select("*").eq("tenant_id", prof.tenant_id).order("clock_in", { ascending: false }).limit(200),
      ])
      setStaff(s.data ?? [])
      setEntries((e.data ?? []).map((x: any) => ({ ...x, staff_name: x.staff_name || "Staff", hours: calcHours(x.clock_in, x.clock_out) })))
      setLoading(false)
    })
  }, [])

  async function clockIn(staffId: string) {
    const member = staff.find(s => s.id === staffId)
    if (!member) return
    setSaving(true)
    const { data } = await supabase.from("indiabazar_timecards").insert({ tenant_id: tenantId, staff_id: staffId, staff_name: member.name, clock_in: new Date().toISOString() }).select().single()
    if (data) setEntries(prev => [{ ...data, hours: null }, ...prev])
    setSaving(false)
  }

  async function clockOut(entryId: string) {
    setClocingOut(entryId)
    const out = new Date().toISOString()
    await supabase.from("indiabazar_timecards").update({ clock_out: out }).eq("id", entryId)
    setEntries(prev => prev.map(e => e.id === entryId ? { ...e, clock_out: out, hours: calcHours(e.clock_in, out) } as Entry : e))
    setClocingOut(null)
  }

  async function addManual() {
    if (!form.staff_id || !form.clock_in) return
    const member = staff.find(s => s.id === form.staff_id)
    setSaving(true)
    const { data } = await supabase.from("indiabazar_timecards").insert({ tenant_id: tenantId, staff_id: form.staff_id, staff_name: member?.name || "Staff", clock_in: new Date(form.clock_in).toISOString(), clock_out: form.clock_out ? new Date(form.clock_out).toISOString() : null, notes: form.notes }).select().single()
    if (data) setEntries(prev => [{ ...data, hours: calcHours(data.clock_in, data.clock_out) }, ...prev])
    setSaving(false); setShowModal(false); setForm({ staff_id:"", clock_in:"", clock_out:"", notes:"" })
  }

  async function del(id: string) {
    if (!confirm("Delete this entry?")) return
    await supabase.from("indiabazar_timecards").delete().eq("id", id)
    setEntries(prev => prev.filter(e => e.id !== id))
  }

  function exportCSV() {
    const rows = [["Staff","Clock In","Clock Out","Hours","Notes"], ...entries.map(e => [e.staff_name, e.clock_in, e.clock_out||"", e.hours||"", e.notes||""])]
    const blob = new Blob([rows.map(r => r.join(",")).join("\n")], { type: "text/csv" })
    const a = document.createElement("a"); a.href = URL.createObjectURL(blob); a.download = "timecards.csv"; a.click()
  }

  const today = toDateStr(new Date())
  const weekAgo = toDateStr(new Date(Date.now() - 7 * 86400000))
  const filtered = tab === "today" ? entries.filter(e => e.clock_in.startsWith(today)) : tab === "week" ? entries.filter(e => e.clock_in >= weekAgo) : entries

  // Who's clocked in right now
  const clockedIn = entries.filter(e => !e.clock_out && e.clock_in.startsWith(today))
  const staffClockedInIds = new Set(clockedIn.map(e => e.staff_id))

  // Total hours this week
  const weekHours = entries.filter(e => e.clock_in >= weekAgo && e.hours).reduce((s,e) => s + (e.hours||0), 0)

  return (
    <div style={{ padding:"24px 20px", maxWidth:900, margin:"0 auto", fontFamily:"system-ui,sans-serif" }}>
      <div style={{ display:"flex", alignItems:"center", justifyContent:"space-between", marginBottom:20 }}>
        <div>
          <h2 style={{ fontSize:20, fontWeight:800, margin:0, color:"#fff" }}>Timecards</h2>
          <p style={{ fontSize:13, color:"#555", margin:"4px 0 0" }}>Track staff hours and attendance</p>
        </div>
        <div style={{ display:"flex", gap:8 }}>
          <button onClick={exportCSV} style={{ display:"flex", alignItems:"center", gap:5, background:"#111", border:"1px solid #1a1a1a", borderRadius:9, padding:"7px 12px", color:"#666", fontSize:12, cursor:"pointer" }}><Download size={13} /> Export</button>
          <button onClick={() => setShowModal(true)} style={{ display:"flex", alignItems:"center", gap:5, background:COLOR, border:"none", borderRadius:9, padding:"7px 14px", color:"#fff", fontSize:12, fontWeight:700, cursor:"pointer" }}><Plus size={13} /> Manual Entry</button>
        </div>
      </div>

      {/* Summary cards */}
      <div style={{ display:"flex", gap:10, marginBottom:20, flexWrap:"wrap" }}>
        <div style={{ flex:1, minWidth:130, background:"#0a0a0a", border:"1px solid #111", borderRadius:14, padding:"16px 18px" }}>
          <div style={{ fontSize:10, color:"#555", fontWeight:700, textTransform:"uppercase", marginBottom:6 }}>Clocked In Now</div>
          <div style={{ fontSize:24, fontWeight:900, color: clockedIn.length > 0 ? "#50c8a0" : "#fff" }}>{clockedIn.length}</div>
          <div style={{ fontSize:11, color:"#555", marginTop:2 }}>{clockedIn.map(e => e.staff_name.split(" ")[0]).join(", ") || "Nobody"}</div>
        </div>
        <div style={{ flex:1, minWidth:130, background:"#0a0a0a", border:"1px solid #111", borderRadius:14, padding:"16px 18px" }}>
          <div style={{ fontSize:10, color:"#555", fontWeight:700, textTransform:"uppercase", marginBottom:6 }}>Hours This Week</div>
          <div style={{ fontSize:24, fontWeight:900, color:COLOR }}>{weekHours.toFixed(1)}</div>
          <div style={{ fontSize:11, color:"#555", marginTop:2 }}>across {staff.length} staff</div>
        </div>
        <div style={{ flex:1, minWidth:130, background:"#0a0a0a", border:"1px solid #111", borderRadius:14, padding:"16px 18px" }}>
          <div style={{ fontSize:10, color:"#555", fontWeight:700, textTransform:"uppercase", marginBottom:6 }}>Active Staff</div>
          <div style={{ fontSize:24, fontWeight:900, color:"#fff" }}>{staff.length}</div>
          <div style={{ fontSize:11, color:"#555", marginTop:2 }}>Go to Staff to add more</div>
        </div>
      </div>

      {/* Quick clock in/out */}
      {staff.length > 0 && (
        <div style={{ background:"#0a0a0a", border:"1px solid #111", borderRadius:14, padding:"16px 20px", marginBottom:16 }}>
          <div style={{ fontSize:11, color:"#444", fontWeight:700, textTransform:"uppercase", letterSpacing:0.5, marginBottom:12 }}>Quick Clock In / Out</div>
          <div style={{ display:"flex", flexWrap:"wrap", gap:8 }}>
            {staff.map(s => {
              const isClockedIn = staffClockedInIds.has(s.id)
              const activeEntry = clockedIn.find(e => e.staff_id === s.id)
              return (
                <button key={s.id}
                  onClick={() => isClockedIn && activeEntry ? clockOut(activeEntry.id) : clockIn(s.id)}
                  disabled={saving || clocingOut === activeEntry?.id}
                  style={{ display:"flex", alignItems:"center", gap:8, padding:"8px 14px", borderRadius:10, border:"1px solid", borderColor: isClockedIn ? "#50c8a040" : "#1a1a1a", background: isClockedIn ? "#50c8a015" : "#111", color: isClockedIn ? "#50c8a0" : "#888", cursor:"pointer", fontSize:13, fontWeight:600 }}>
                  {isClockedIn ? <Square size={13} /> : <Play size={13} />}
                  {s.name.split(" ")[0]}
                  {isClockedIn && <span style={{ fontSize:10, opacity:0.7 }}>{fmtTime(activeEntry!.clock_in)} →</span>}
                </button>
              )
            })}
          </div>
        </div>
      )}

      {/* Tabs + entries */}
      <div style={{ display:"flex", gap:6, marginBottom:12 }}>
        {(["today","week","all"] as const).map(t => (
          <button key={t} onClick={() => setTab(t)} style={{ fontSize:11, fontWeight:600, padding:"5px 10px", borderRadius:8, border:"1px solid", borderColor: tab===t ? COLOR : "#1a1a1a", background: tab===t ? COLOR+"18" : "#0a0a0a", color: tab===t ? COLOR : "#555", cursor:"pointer", textTransform:"capitalize" }}>{t === "week" ? "This Week" : t.charAt(0).toUpperCase() + t.slice(1)}</button>
        ))}
      </div>

      {loading ? (
        <div style={{ textAlign:"center", padding:"60px 0", color:"#555" }}>Loading...</div>
      ) : filtered.length === 0 ? (
        <div style={{ textAlign:"center", padding:"60px 0" }}>
          <Clock size={32} style={{ display:"block", margin:"0 auto 12px", opacity:0.15 }} />
          <p style={{ fontSize:14, color:"#555" }}>No time entries {tab === "today" ? "today" : tab === "week" ? "this week" : "yet"}.</p>
        </div>
      ) : (
        <div style={{ display:"flex", flexDirection:"column", gap:6 }}>
          {filtered.map(e => (
            <div key={e.id} style={{ background:"#0a0a0a", border:"1px solid #111", borderRadius:12, padding:"12px 16px", display:"flex", alignItems:"center", gap:12 }}>
              <div style={{ width:36, height:36, borderRadius:9, background: e.clock_out ? "#111" : "#50c8a015", display:"flex", alignItems:"center", justifyContent:"center", flexShrink:0, fontSize:13, fontWeight:800, color: e.clock_out ? "#555" : "#50c8a0" }}>
                {e.staff_name.charAt(0)}
              </div>
              <div style={{ flex:1, minWidth:0 }}>
                <div style={{ fontSize:13, fontWeight:700 }}>{e.staff_name}</div>
                <div style={{ fontSize:11, color:"#555", marginTop:2 }}>
                  {fmtDate(e.clock_in)} · {fmtTime(e.clock_in)} → {e.clock_out ? fmtTime(e.clock_out) : <span style={{ color:"#50c8a0", fontWeight:600 }}>Active</span>}
                  {e.hours && <span style={{ marginLeft:8, color:COLOR, fontWeight:700 }}>{e.hours}h</span>}
                </div>
              </div>
              {!e.clock_out && (
                <button onClick={() => clockOut(e.id)} disabled={clocingOut===e.id} style={{ fontSize:11, fontWeight:600, color:"#e05555", background:"#e0555515", border:"1px solid #e0555530", borderRadius:7, padding:"5px 10px", cursor:"pointer" }}>
                  {clocingOut===e.id ? "..." : "Clock Out"}
                </button>
              )}
              <button onClick={() => del(e.id)} style={{ fontSize:11, color:"#333", background:"none", border:"none", cursor:"pointer", padding:"4px 6px" }}>×</button>
            </div>
          ))}
        </div>
      )}

      {showModal && (
        <div style={{ position:"fixed", inset:0, background:"rgba(0,0,0,0.7)", zIndex:50, display:"flex", alignItems:"center", justifyContent:"center", padding:16 }} onClick={e => e.target===e.currentTarget && setShowModal(false)}>
          <div style={{ background:"#0a0a0a", border:"1px solid #1a1a1a", borderRadius:16, padding:24, width:"100%", maxWidth:400 }}>
            <div style={{ display:"flex", justifyContent:"space-between", marginBottom:18 }}>
              <h3 style={{ fontSize:16, fontWeight:800, margin:0, color:"#fff" }}>Manual Time Entry</h3>
              <button onClick={() => setShowModal(false)} style={{ background:"none", border:"none", color:"#555", cursor:"pointer" }}><X size={17} /></button>
            </div>
            <div style={{ marginBottom:12 }}>
              <label style={{ fontSize:11, color:"#555", fontWeight:600, display:"block", marginBottom:5 }}>Staff Member *</label>
              <select value={form.staff_id} onChange={e => setForm(f => ({...f, staff_id:e.target.value}))} style={{ width:"100%", background:"#111", border:"1px solid #1a1a1a", borderRadius:9, padding:"9px 12px", color:"#fff", fontSize:13 }}>
                <option value="">Select staff...</option>
                {staff.map(s => <option key={s.id} value={s.id}>{s.name}</option>)}
              </select>
            </div>
            {[{key:"clock_in", label:"Clock In *", type:"datetime-local"},{key:"clock_out", label:"Clock Out", type:"datetime-local"},{key:"notes", label:"Notes", type:"text"}].map(({key, label, type}) => (
              <div key={key} style={{ marginBottom:12 }}>
                <label style={{ fontSize:11, color:"#555", fontWeight:600, display:"block", marginBottom:5 }}>{label}</label>
                <input type={type} value={(form as any)[key]} onChange={e => setForm(f => ({...f, [key]:e.target.value}))} style={{ width:"100%", boxSizing:"border-box", background:"#111", border:"1px solid #1a1a1a", borderRadius:9, padding:"9px 12px", color:"#fff", fontSize:13 }} />
              </div>
            ))}
            <button onClick={addManual} disabled={saving} style={{ width:"100%", padding:11, background:COLOR, border:"none", borderRadius:9, color:"#fff", fontSize:14, fontWeight:700, cursor:"pointer", opacity:saving?0.6:1, display:"flex", alignItems:"center", justifyContent:"center", gap:6 }}>
              {saving && <Loader2 size={14} className="animate-spin" />}
              {saving ? "Saving..." : "Add Entry"}
            </button>
          </div>
        </div>
      )}
    </div>
  )
}
