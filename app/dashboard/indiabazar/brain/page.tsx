"use client"

import { useEffect, useState } from "react"
import { supabase } from "@/lib/supabase"
import { Zap, Calendar, DollarSign, Users, AlertTriangle, Loader2, RefreshCw } from "lucide-react"

const COLOR = "#FF6B00"

function toDateStr(d: Date) { return `${d.getFullYear()}-${String(d.getMonth()+1).padStart(2,"0")}-${String(d.getDate()).padStart(2,"0")}` }
function fmt$(n: any) { return "$" + Number(n||0).toFixed(2) }
function greet() {
  const h = new Date().getHours()
  return h < 12 ? "Good morning" : h < 17 ? "Good afternoon" : "Good evening"
}

export default function BrainPage() {
  const [tenantId, setTenantId] = useState("")
  const [brandName, setBrandName] = useState("")
  const [loading, setLoading] = useState(true)
  const [thinking, setThinking] = useState(false)
  const [insight, setInsight] = useState("")
  const [todayAppts, setTodayAppts] = useState<any[]>([])
  const [overdueInvoices, setOverdueInvoices] = useState<any[]>([])
  const [recentCustomers, setRecentCustomers] = useState<any[]>([])
  const [stats, setStats] = useState({ monthRevenue: 0, pendingInvoices: 0, totalCustomers: 0, completedToday: 0 })

  useEffect(() => {
    supabase.auth.getUser().then(async ({ data }) => {
      if (!data.user) return
      const { data: prof } = await supabase.from("profiles").select("tenant_id").eq("id", data.user.id).single()
      if (!prof?.tenant_id) { setLoading(false); return }
      setTenantId(prof.tenant_id)
      const { data: settings } = await supabase.from("tenant_settings").select("dashboard_config").eq("tenant_id", prof.tenant_id).single()
      if (settings?.dashboard_config?.brandName) setBrandName(settings.dashboard_config.brandName)
      await loadAll(prof.tenant_id)
    })
  }, [])

  async function loadAll(tid: string) {
    setLoading(true)
    const today = toDateStr(new Date())
    const monthStart = toDateStr(new Date(new Date().getFullYear(), new Date().getMonth(), 1))
    const [apptRes, invRes, custRes, monthInvRes] = await Promise.all([
      supabase.from("indiabazar_appointments").select("*").eq("tenant_id", tid).eq("scheduled_date", today).order("scheduled_time"),
      supabase.from("indiabazar_invoices").select("*").eq("tenant_id", tid).in("status", ["sent","overdue"]).order("created_at", { ascending: false }).limit(10),
      supabase.from("indiabazar_customers").select("id, name, phone, created_at").eq("tenant_id", tid).order("created_at", { ascending: false }).limit(5),
      supabase.from("indiabazar_invoices").select("total").eq("tenant_id", tid).eq("status","paid").gte("paid_at", monthStart + "T00:00:00"),
    ])
    setTodayAppts(apptRes.data ?? [])
    setOverdueInvoices(invRes.data ?? [])
    setRecentCustomers(custRes.data ?? [])
    const monthRevenue = (monthInvRes.data ?? []).reduce((s:number, i:any) => s + Number(i.total||0), 0)
    const { count: totalCustomers } = await supabase.from("indiabazar_customers").select("id", { count:"exact", head:true }).eq("tenant_id", tid)
    setStats({
      monthRevenue,
      pendingInvoices: (invRes.data ?? []).length,
      totalCustomers: totalCustomers ?? 0,
      completedToday: (apptRes.data ?? []).filter((a:any) => a.status === "completed").length,
    })
    setLoading(false)
  }

  async function getInsight() {
    if (!tenantId) return
    setThinking(true); setInsight("")
    const summary = `Business: indiabazar. Today's appointments: ${todayAppts.length} (completed: ${stats.completedToday}). Overdue invoices: ${stats.pendingInvoices} totaling ${fmt$(overdueInvoices.reduce((s,i) => s + Number(i.total||0), 0))}. Revenue this month: ${fmt$(stats.monthRevenue)}. Total customers: ${stats.totalCustomers}. Recent new customers: ${recentCustomers.map(c => c.name).join(", ") || "none"}.`
    try {
      const res = await fetch("/api/brain/insight", { method:"POST", headers:{"Content-Type":"application/json"}, body: JSON.stringify({ summary, businessType: "indiabazar" }) })
      const data = await res.json()
      setInsight(data.insight || "No insight available right now.")
    } catch {
      setInsight("Could not generate insight. Please try again.")
    }
    setThinking(false)
  }

  const STATUS_COLOR: Record<string,string> = { scheduled:"#4a9edd", confirmed:"#6366f1", "in-progress":"#f0c040", completed:"#50c8a0", cancelled:"#555" }

  if (loading) return <div style={{ padding:48, textAlign:"center", color:"#555", fontSize:14 }}>Loading your business briefing...</div>

  return (
    <div style={{ padding:"24px 20px", maxWidth:900, margin:"0 auto", fontFamily:"system-ui,sans-serif" }}>
      {/* Header */}
      <div style={{ background:"linear-gradient(135deg, "+COLOR+"18, "+COLOR+"08)", border:"1px solid "+COLOR+"30", borderRadius:16, padding:"20px 24px", marginBottom:20 }}>
        <div style={{ display:"flex", alignItems:"center", gap:10, marginBottom:4 }}>
          <Zap size={18} color={COLOR} />
          <span style={{ fontSize:11, color:COLOR, fontWeight:700, textTransform:"uppercase", letterSpacing:0.5 }}>Business Brain</span>
        </div>
        <h2 style={{ fontSize:20, fontWeight:900, margin:"0 0 4px", color:"#fff" }}>{greet()}{brandName ? ", " + brandName : ""}! Here's your day.</h2>
        <p style={{ fontSize:13, color:"#666", margin:0 }}>{new Date().toLocaleDateString("en-US",{ weekday:"long", month:"long", day:"numeric", year:"numeric" })}</p>
      </div>

      {/* KPI row */}
      <div style={{ display:"flex", gap:10, marginBottom:16, flexWrap:"wrap" }}>
        {[
          { label:"Revenue This Month", value:fmt$(stats.monthRevenue), color:"#50c8a0", icon:DollarSign },
          { label:"Pending Invoices", value:stats.pendingInvoices, color:stats.pendingInvoices > 0 ? "#e05555" : "#555", icon:AlertTriangle },
          { label:"Today's Appointments", value:todayAppts.length, color:COLOR, icon:Calendar },
          { label:"Total Customers", value:stats.totalCustomers, color:"#f59e0b", icon:Users },
        ].map(({ label, value, color, icon:Icon }) => (
          <div key={label} style={{ flex:1, minWidth:130, background:"#0a0a0a", border:"1px solid #111", borderRadius:14, padding:"16px 18px" }}>
            <div style={{ fontSize:10, color:"#555", fontWeight:700, textTransform:"uppercase", letterSpacing:0.5, marginBottom:8 }}>{label}</div>
            <div style={{ display:"flex", alignItems:"center", gap:8 }}>
              <Icon size={16} color={color} />
              <span style={{ fontSize:22, fontWeight:900, color:"#fff" }}>{value}</span>
            </div>
          </div>
        ))}
      </div>

      <div style={{ display:"grid", gridTemplateColumns:"1fr 1fr", gap:12, marginBottom:16 }}>
        {/* Today's schedule */}
        <div style={{ background:"#0a0a0a", border:"1px solid #111", borderRadius:14, padding:"18px 20px" }}>
          <div style={{ fontSize:11, color:"#444", fontWeight:700, textTransform:"uppercase", letterSpacing:0.5, marginBottom:14 }}>Today's Schedule</div>
          {todayAppts.length === 0 ? (
            <p style={{ fontSize:13, color:"#555", textAlign:"center", padding:"16px 0" }}>No appointments today</p>
          ) : todayAppts.map(a => (
            <div key={a.id} style={{ display:"flex", alignItems:"center", gap:10, marginBottom:10 }}>
              <div style={{ width:6, height:6, borderRadius:"50%", background:STATUS_COLOR[a.status]||"#555", flexShrink:0 }} />
              <div style={{ flex:1, minWidth:0 }}>
                <div style={{ fontSize:13, fontWeight:600, overflow:"hidden", textOverflow:"ellipsis", whiteSpace:"nowrap" }}>{a.customer_name}</div>
                <div style={{ fontSize:11, color:"#555" }}>{a.scheduled_time?.slice(0,5) || "—"} · {a.service_type || "Service"}</div>
              </div>
              <span style={{ fontSize:10, color:STATUS_COLOR[a.status]||"#555", background:(STATUS_COLOR[a.status]||"#555")+"15", borderRadius:5, padding:"2px 7px", fontWeight:600, textTransform:"capitalize", flexShrink:0 }}>{a.status}</span>
            </div>
          ))}
        </div>

        {/* Overdue invoices */}
        <div style={{ background:"#0a0a0a", border:"1px solid #111", borderRadius:14, padding:"18px 20px" }}>
          <div style={{ fontSize:11, color:"#444", fontWeight:700, textTransform:"uppercase", letterSpacing:0.5, marginBottom:14 }}>Outstanding Invoices</div>
          {overdueInvoices.length === 0 ? (
            <p style={{ fontSize:13, color:"#50c8a0", textAlign:"center", padding:"16px 0" }}>All invoices paid! 🎉</p>
          ) : overdueInvoices.slice(0,5).map(inv => (
            <div key={inv.id} style={{ display:"flex", justifyContent:"space-between", alignItems:"center", marginBottom:10 }}>
              <div>
                <div style={{ fontSize:13, fontWeight:600 }}>{inv.client_name}</div>
                <div style={{ fontSize:11, color:"#555" }}>{inv.status}</div>
              </div>
              <span style={{ fontSize:13, fontWeight:700, color: inv.status==="overdue" ? "#e05555" : COLOR }}>{fmt$(inv.total)}</span>
            </div>
          ))}
          {overdueInvoices.length > 5 && <p style={{ fontSize:11, color:"#555", marginTop:6 }}>+{overdueInvoices.length - 5} more</p>}
        </div>
      </div>

      {/* AI Insight */}
      <div style={{ background:"#0a0a0a", border:"1px solid #111", borderRadius:14, padding:"18px 20px" }}>
        <div style={{ display:"flex", alignItems:"center", justifyContent:"space-between", marginBottom:14 }}>
          <div style={{ fontSize:11, color:"#444", fontWeight:700, textTransform:"uppercase", letterSpacing:0.5 }}>AI Insight</div>
          <button onClick={getInsight} disabled={thinking} style={{ display:"flex", alignItems:"center", gap:6, background:COLOR+"18", border:"1px solid "+COLOR+"30", borderRadius:8, padding:"6px 12px", color:COLOR, fontSize:12, fontWeight:600, cursor:"pointer", opacity:thinking?0.6:1 }}>
            {thinking ? <Loader2 size={13} className="animate-spin" /> : <RefreshCw size={13} />}
            {thinking ? "Thinking..." : "Get Insight"}
          </button>
        </div>
        {insight ? (
          <p style={{ fontSize:14, color:"#ccc", lineHeight:1.6, margin:0 }}>{insight}</p>
        ) : (
          <p style={{ fontSize:13, color:"#444", textAlign:"center", padding:"16px 0" }}>Click "Get Insight" for an AI-powered analysis of your business today.</p>
        )}
      </div>
    </div>
  )
}
