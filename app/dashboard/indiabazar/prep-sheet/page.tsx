"use client"

import { useEffect, useState } from "react"
import { supabase } from "@/lib/supabase"
import { ClipboardList, RefreshCw, Loader2, Calendar, MapPin } from "lucide-react"

const COLOR = "#FF6B00"

function toDateStr(d: Date) { return `${d.getFullYear()}-${String(d.getMonth()+1).padStart(2,"0")}-${String(d.getDate()).padStart(2,"0")}` }

function tomorrow() { return toDateStr(new Date(Date.now() + 86400000)) }
function weekEnd()  { const d = new Date(); d.setDate(d.getDate() + 7); return toDateStr(d) }

type ViewMode = "tomorrow" | "week" | "month"

interface Appt {
  id: string; customer_name: string; service_type: string
  scheduled_date: string; scheduled_time: string; price: number; address: string; notes: string; status: string
}

function fmtDate(d: string) {
  const [y,m,day] = d.split("-").map(Number)
  return new Date(y,m-1,day).toLocaleDateString("en-US",{weekday:"long",month:"long",day:"numeric"})
}
function fmtTime(t: string) {
  if (!t) return "—"
  const [h,m] = t.split(":").map(Number)
  const ampm = h >= 12 ? "PM" : "AM"
  return `${h > 12 ? h-12 : h || 12}:${String(m).padStart(2,"0")} ${ampm}`
}
function fmt$(n: any) { return "$" + Number(n||0).toFixed(2) }

const STATUS_COLOR: Record<string,string> = { scheduled:"#4a9edd", confirmed:"#6366f1", "in-progress":"#f0c040", completed:"#50c8a0", cancelled:"#555" }

export default function PrepSheetPage() {
  const [tenantId, setTenantId] = useState("")
  const [brandName, setBrandName] = useState("")
  const [view, setView] = useState<ViewMode>("tomorrow")
  const [appts, setAppts] = useState<Appt[]>([])
  const [loading, setLoading] = useState(true)
  const [thinking, setThinking] = useState(false)
  const [aiNotes, setAiNotes] = useState("")

  useEffect(() => {
    supabase.auth.getUser().then(async ({ data }) => {
      if (!data.user) return
      const { data: prof } = await supabase.from("profiles").select("tenant_id").eq("id", data.user.id).single()
      if (!prof?.tenant_id) { setLoading(false); return }
      setTenantId(prof.tenant_id)
      const { data: settings } = await supabase.from("tenant_settings").select("dashboard_config").eq("tenant_id", prof.tenant_id).single()
      if (settings?.dashboard_config?.brandName) setBrandName(settings.dashboard_config.brandName)
      load(prof.tenant_id, "tomorrow")
    })
  }, [])

  async function load(tid: string, v: ViewMode) {
    setLoading(true); setAiNotes("")
    const from = toDateStr(new Date())
    const to   = v === "tomorrow" ? tomorrow() : v === "week" ? weekEnd() : toDateStr(new Date(new Date().getFullYear(), new Date().getMonth()+1, 0))
    const { data } = await supabase.from("indiabazar_appointments").select("*").eq("tenant_id", tid).gte("scheduled_date", from).lte("scheduled_date", to).neq("status","cancelled").order("scheduled_date").order("scheduled_time")
    setAppts(data ?? [])
    setLoading(false)
  }

  function switchView(v: ViewMode) { setView(v); if (tenantId) load(tenantId, v) }

  async function getAiPrep() {
    setThinking(true); setAiNotes("")
    const summary = `Business: indiabazar. Upcoming appointments (next period): ${appts.length} total. Services: ${[...new Set(appts.map(a=>a.service_type).filter(Boolean))].join(", ") || "various"}. Revenue expected: ${fmt$(appts.filter(a=>a.price).reduce((s,a)=>s+Number(a.price),0))}.`
    try {
      const res = await fetch("/api/brain/insight", { method:"POST", headers:{"Content-Type":"application/json"}, body: JSON.stringify({ summary, businessType: "indiabazar" }) })
      const data = await res.json()
      setAiNotes(data.insight || "All systems go for tomorrow!")
    } catch { setAiNotes("Couldn't load AI prep notes.") }
    setThinking(false)
  }

  // Group by date
  const grouped: Record<string, Appt[]> = {}
  appts.forEach(a => { if (!grouped[a.scheduled_date]) grouped[a.scheduled_date] = []; grouped[a.scheduled_date].push(a) })

  const totalRevenue = appts.filter(a => a.price).reduce((s,a) => s + Number(a.price||0), 0)

  return (
    <div style={{ padding:"24px 20px", maxWidth:900, margin:"0 auto", fontFamily:"system-ui,sans-serif" }}>
      {/* Header */}
      <div style={{ display:"flex", alignItems:"center", justifyContent:"space-between", marginBottom:20 }}>
        <div>
          <h2 style={{ fontSize:20, fontWeight:800, margin:0, color:"#fff" }}>Prep Sheet</h2>
          <p style={{ fontSize:13, color:"#555", margin:"4px 0 0", display:"flex", alignItems:"center", gap:4 }}><MapPin size={12} /> Based on your upcoming schedule</p>
        </div>
        <button onClick={getAiPrep} disabled={thinking} style={{ display:"flex", alignItems:"center", gap:6, background:COLOR+"18", border:"1px solid "+COLOR+"30", borderRadius:9, padding:"8px 14px", color:COLOR, fontSize:12, fontWeight:700, cursor:"pointer", opacity:thinking?0.6:1 }}>
          {thinking ? <Loader2 size={13} className="animate-spin" /> : <RefreshCw size={13} />}
          {thinking ? "Analyzing..." : "AI Prep Notes"}
        </button>
      </div>

      {/* View selector */}
      <div style={{ display:"flex", background:"#0a0a0a", border:"1px solid #111", borderRadius:12, padding:4, marginBottom:20, width:"fit-content" }}>
        {(["tomorrow","week","month"] as ViewMode[]).map(v => (
          <button key={v} onClick={() => switchView(v)} style={{ padding:"8px 18px", borderRadius:9, border:"none", background: view===v ? COLOR : "transparent", color: view===v ? "#fff" : "#555", fontSize:13, fontWeight: view===v ? 700 : 500, cursor:"pointer", textTransform:"capitalize" }}>{v === "tomorrow" ? "Tomorrow" : v === "week" ? "This Week" : "This Month"}</button>
        ))}
      </div>

      {/* AI Notes */}
      {aiNotes && (
        <div style={{ background:COLOR+"10", border:"1px solid "+COLOR+"25", borderRadius:14, padding:"14px 18px", marginBottom:16 }}>
          <div style={{ fontSize:11, color:COLOR, fontWeight:700, textTransform:"uppercase", marginBottom:6 }}>AI Prep Notes</div>
          <p style={{ fontSize:13, color:"#ccc", margin:0, lineHeight:1.6 }}>{aiNotes}</p>
        </div>
      )}

      {/* Summary strip */}
      <div style={{ display:"flex", gap:10, marginBottom:16, flexWrap:"wrap" }}>
        <div style={{ flex:1, minWidth:100, background:"#0a0a0a", border:"1px solid #111", borderRadius:12, padding:"12px 16px" }}>
          <div style={{ fontSize:10, color:"#555", fontWeight:700, textTransform:"uppercase" }}>Appointments</div>
          <div style={{ fontSize:22, fontWeight:900, color:"#fff", marginTop:4 }}>{appts.length}</div>
        </div>
        <div style={{ flex:1, minWidth:100, background:"#0a0a0a", border:"1px solid #111", borderRadius:12, padding:"12px 16px" }}>
          <div style={{ fontSize:10, color:"#555", fontWeight:700, textTransform:"uppercase" }}>Expected Revenue</div>
          <div style={{ fontSize:22, fontWeight:900, color:"#50c8a0", marginTop:4 }}>{fmt$(totalRevenue)}</div>
        </div>
        <div style={{ flex:1, minWidth:100, background:"#0a0a0a", border:"1px solid #111", borderRadius:12, padding:"12px 16px" }}>
          <div style={{ fontSize:10, color:"#555", fontWeight:700, textTransform:"uppercase" }}>Services</div>
          <div style={{ fontSize:22, fontWeight:900, color:COLOR, marginTop:4 }}>{[...new Set(appts.map(a=>a.service_type).filter(Boolean))].length || "—"}</div>
        </div>
      </div>

      {loading ? (
        <div style={{ textAlign:"center", padding:"60px 0", color:"#555" }}>Loading schedule...</div>
      ) : appts.length === 0 ? (
        <div style={{ textAlign:"center", padding:"60px 0" }}>
          <ClipboardList size={32} style={{ display:"block", margin:"0 auto 12px", opacity:0.15 }} />
          <p style={{ fontSize:14, color:"#555" }}>No appointments scheduled for this period.</p>
          <a href="/dashboard/indiabazar/schedule" style={{ display:"inline-block", marginTop:12, background:COLOR, borderRadius:9, padding:"9px 18px", color:"#fff", fontSize:13, fontWeight:700, textDecoration:"none" }}>Open Schedule →</a>
        </div>
      ) : (
        <div>
          {Object.entries(grouped).map(([date, dayAppts]) => (
            <div key={date} style={{ marginBottom:20 }}>
              <div style={{ fontSize:12, fontWeight:700, color:"#555", textTransform:"uppercase", letterSpacing:0.5, marginBottom:10, display:"flex", alignItems:"center", gap:8 }}>
                <Calendar size={13} />
                {fmtDate(date)}
                <span style={{ fontSize:11, color:COLOR, background:COLOR+"18", borderRadius:5, padding:"2px 8px" }}>{dayAppts.length} appt{dayAppts.length!==1?"s":""}</span>
              </div>
              <div style={{ display:"flex", flexDirection:"column", gap:6, paddingLeft:8, borderLeft:"2px solid "+COLOR+"30" }}>
                {dayAppts.map(a => (
                  <div key={a.id} style={{ background:"#0a0a0a", border:"1px solid #111", borderRadius:12, padding:"12px 16px", display:"flex", alignItems:"flex-start", gap:12 }}>
                    <div style={{ textAlign:"center", minWidth:52, flexShrink:0 }}>
                      <div style={{ fontSize:13, fontWeight:800, color:COLOR }}>{fmtTime(a.scheduled_time)}</div>
                    </div>
                    <div style={{ flex:1 }}>
                      <div style={{ display:"flex", alignItems:"center", gap:8, flexWrap:"wrap" }}>
                        <span style={{ fontSize:14, fontWeight:700 }}>{a.customer_name}</span>
                        {a.service_type && <span style={{ fontSize:11, color:"#555", background:"#111", borderRadius:5, padding:"2px 7px" }}>{a.service_type}</span>}
                        <span style={{ fontSize:10, color:STATUS_COLOR[a.status]||"#555", background:(STATUS_COLOR[a.status]||"#555")+"15", borderRadius:5, padding:"2px 7px", fontWeight:600, textTransform:"capitalize" }}>{a.status}</span>
                      </div>
                      {a.address && <div style={{ fontSize:11, color:"#555", marginTop:3, display:"flex", gap:4 }}><MapPin size={10} />{a.address}</div>}
                      {a.notes && <div style={{ fontSize:11, color:"#444", marginTop:3 }}>Note: {a.notes}</div>}
                      {a.price && <div style={{ fontSize:12, fontWeight:700, color:"#50c8a0", marginTop:4 }}>{fmt$(a.price)}</div>}
                    </div>
                  </div>
                ))}
              </div>
            </div>
          ))}
        </div>
      )}
    </div>
  )
}
