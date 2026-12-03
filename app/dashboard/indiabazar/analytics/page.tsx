"use client"

import { useEffect, useState } from "react"
import { supabase } from "@/lib/supabase"
import { BarChart2, TrendingUp, DollarSign, Users, Calendar } from "lucide-react"

const COLOR = "#FF6B00"

function toDateStr(d: Date) { return `${d.getFullYear()}-${String(d.getMonth()+1).padStart(2,"0")}-${String(d.getDate()).padStart(2,"0")}` }
function addDays(d: Date | string, n: number) { const x = new Date(d); x.setDate(x.getDate()+n); return x }
function fmt$(n: number | string | null | undefined) { return "$" + Number(n||0).toLocaleString("en-US",{minimumFractionDigits:2,maximumFractionDigits:2}) }

function BarChart({ data, color, height = 60 }: { data: { label: string; value: number }[]; color: string; height?: number }) {
  const max = Math.max(...data.map(d => d.value), 1)
  return (
    <div style={{ display:"flex", alignItems:"flex-end", gap:2, height, width:"100%" }}>
      {data.map((d,i) => (
        <div key={i} title={`${d.label}: ${d.value}`} style={{ flex:1, height:"100%", display:"flex", alignItems:"flex-end" }}>
          <div style={{ width:"100%", height:`${Math.max((d.value/max)*100, d.value>0?4:0)}%`, background: d.value>0 ? color : "#111", borderRadius:"3px 3px 0 0", transition:"height 0.3s" }} />
        </div>
      ))}
    </div>
  )
}

function StatCard({ label, value, sub, icon: Icon, color }: any) {
  return (
    <div style={{ background:"#0a0a0a", border:"1px solid #111", borderRadius:14, padding:"18px 20px", flex:1, minWidth:0 }}>
      <div style={{ display:"flex", alignItems:"center", justifyContent:"space-between", marginBottom:10 }}>
        <span style={{ fontSize:11, color:"#555", fontWeight:700, textTransform:"uppercase", letterSpacing:0.5 }}>{label}</span>
        <div style={{ width:30, height:30, borderRadius:8, background:color+"18", display:"flex", alignItems:"center", justifyContent:"center" }}>
          <Icon size={14} color={color} />
        </div>
      </div>
      <div style={{ fontSize:24, fontWeight:900, color:"#fff" }}>{value}</div>
      {sub && <div style={{ fontSize:11, color:"#555", marginTop:4 }}>{sub}</div>}
    </div>
  )
}

const PRESETS = [
  { label:"Today",      from:()=>toDateStr(new Date()), to:()=>toDateStr(new Date()) },
  { label:"This Week",  from:()=>toDateStr(addDays(new Date(),-(new Date().getDay()||7)+1)), to:()=>toDateStr(new Date()) },
  { label:"This Month", from:()=>toDateStr(new Date(new Date().getFullYear(),new Date().getMonth(),1)), to:()=>toDateStr(new Date()) },
  { label:"Last Month", from:()=>toDateStr(new Date(new Date().getFullYear(),new Date().getMonth()-1,1)), to:()=>toDateStr(new Date(new Date().getFullYear(),new Date().getMonth(),0)) },
  { label:"Last 90 Days", from:()=>toDateStr(addDays(new Date(),-89)), to:()=>toDateStr(new Date()) },
]

export default function AnalyticsPage() {
  const today = toDateStr(new Date())
  const monthStart = toDateStr(new Date(new Date().getFullYear(), new Date().getMonth(), 1))
  const [tenantId, setTenantId] = useState("")
  const [loading, setLoading] = useState(true)
  const [fromDate, setFromDate] = useState(monthStart)
  const [toDate, setToDate] = useState(today)
  const [activePreset, setActivePreset] = useState("This Month")
  const [appts, setAppts] = useState<any[]>([])
  const [invoices, setInvoices] = useState<any[]>([])
  const [customers, setCustomers] = useState<any[]>([])

  useEffect(() => {
    supabase.auth.getUser().then(async ({ data }) => {
      if (!data.user) return
      const { data: prof } = await supabase.from("profiles").select("tenant_id").eq("id", data.user.id).single()
      if (prof?.tenant_id) { setTenantId(prof.tenant_id); loadData(prof.tenant_id, fromDate, toDate) }
    })
  }, [])

  async function loadData(tid: string, from: string, to: string) {
    setLoading(true)
    const [a, inv, c] = await Promise.all([
      supabase.from("indiabazar_appointments").select("*").eq("tenant_id", tid).gte("scheduled_date", from).lte("scheduled_date", to),
      supabase.from("indiabazar_invoices").select("*").eq("tenant_id", tid).gte("created_at", from + "T00:00:00").lte("created_at", to + "T23:59:59"),
      supabase.from("indiabazar_customers").select("*").eq("tenant_id", tid),
    ])
    setAppts(a.data ?? [])
    setInvoices(inv.data ?? [])
    setCustomers(c.data ?? [])
    setLoading(false)
  }

  function applyPreset(p: typeof PRESETS[0]) {
    const f = p.from(), t = p.to()
    setFromDate(f); setToDate(t); setActivePreset(p.label)
    if (tenantId) loadData(tenantId, f, t)
  }

  const revenue = invoices.filter(i => i.status === "paid").reduce((s,i) => s + Number(i.total||0), 0)
  const outstanding = invoices.filter(i => i.status === "sent" || i.status === "overdue").reduce((s,i) => s + Number(i.total||0), 0)
  const completedAppts = appts.filter(a => a.status === "completed").length
  const newCustomers = customers.filter(c => c.created_at >= fromDate + "T00:00:00").length

  // Bar chart: last 14 days daily revenue
  const chartDays = Array.from({ length: 14 }, (_, i) => {
    const d = toDateStr(addDays(new Date(), i - 13))
    const dayRevenue = invoices.filter(i => i.status === "paid" && i.paid_at?.startsWith(d)).reduce((s,i) => s + Number(i.total||0), 0)
    return { label: d.slice(5), value: dayRevenue }
  })

  // Service breakdown
  const serviceCount: Record<string, number> = {}
  appts.forEach(a => { if (a.service_type) serviceCount[a.service_type] = (serviceCount[a.service_type]||0) + 1 })
  const topServices = Object.entries(serviceCount).sort((a,b) => b[1]-a[1]).slice(0, 6)

  // Status breakdown
  const statusCount: Record<string, number> = {}
  appts.forEach(a => { statusCount[a.status||"unknown"] = (statusCount[a.status||"unknown"]||0) + 1 })

  const STATUS_COLOR: Record<string,string> = { scheduled:"#4a9edd", confirmed:"#6366f1", "in-progress":"#f0c040", completed:"#50c8a0", cancelled:"#555" }

  return (
    <div style={{ padding:"24px 20px", maxWidth:1000, margin:"0 auto", fontFamily:"system-ui,sans-serif" }}>
      <div style={{ marginBottom:20 }}>
        <h2 style={{ fontSize:20, fontWeight:800, margin:0, color:"#fff" }}>Analytics</h2>
        <p style={{ fontSize:13, color:"#555", margin:"4px 0 0" }}>Track revenue, appointments, and customer growth</p>
      </div>

      {/* Preset buttons */}
      <div style={{ display:"flex", gap:6, marginBottom:16, flexWrap:"wrap" }}>
        {PRESETS.map(p => (
          <button key={p.label} onClick={() => applyPreset(p)} style={{ fontSize:11, fontWeight:600, padding:"5px 10px", borderRadius:8, border:"1px solid", borderColor: activePreset===p.label ? COLOR : "#1a1a1a", background: activePreset===p.label ? COLOR+"18" : "#0a0a0a", color: activePreset===p.label ? COLOR : "#555", cursor:"pointer" }}>
            {p.label}
          </button>
        ))}
        <input type="date" value={fromDate} onChange={e => { setFromDate(e.target.value); setActivePreset("") }} style={{ fontSize:11, padding:"5px 8px", borderRadius:8, border:"1px solid #1a1a1a", background:"#0a0a0a", color:"#fff" }} />
        <span style={{ fontSize:11, color:"#555", alignSelf:"center" }}>→</span>
        <input type="date" value={toDate} onChange={e => { setToDate(e.target.value); setActivePreset(""); if (tenantId) loadData(tenantId, fromDate, e.target.value) }} style={{ fontSize:11, padding:"5px 8px", borderRadius:8, border:"1px solid #1a1a1a", background:"#0a0a0a", color:"#fff" }} />
      </div>

      {loading ? (
        <div style={{ textAlign:"center", padding:"60px 0", color:"#555", fontSize:14 }}>Loading...</div>
      ) : (
        <>
          <div style={{ display:"flex", gap:10, marginBottom:12, flexWrap:"wrap" }}>
            <StatCard label="Revenue Collected" value={fmt$(revenue)} sub={`${invoices.filter(i=>i.status==="paid").length} invoices paid`} icon={DollarSign} color="#50c8a0" />
            <StatCard label="Outstanding" value={fmt$(outstanding)} sub={`${invoices.filter(i=>i.status==="sent"||i.status==="overdue").length} invoices pending`} icon={TrendingUp} color={COLOR} />
            <StatCard label="Jobs Completed" value={completedAppts} sub={`of ${appts.length} total`} icon={Calendar} color="#6366f1" />
            <StatCard label="New Customers" value={newCustomers} sub={`of ${customers.length} total`} icon={Users} color="#f59e0b" />
          </div>

          <div style={{ background:"#0a0a0a", border:"1px solid #111", borderRadius:14, padding:"18px 20px", marginBottom:12 }}>
            <div style={{ fontSize:11, color:"#444", fontWeight:700, textTransform:"uppercase", letterSpacing:0.5, marginBottom:14 }}>Daily Revenue — Last 14 Days</div>
            <BarChart data={chartDays} color={COLOR} height={72} />
            <div style={{ display:"flex", justifyContent:"space-between", marginTop:4 }}>
              <span style={{ fontSize:10, color:"#333" }}>{chartDays[0]?.label}</span>
              <span style={{ fontSize:10, color:"#333" }}>{chartDays[chartDays.length-1]?.label}</span>
            </div>
          </div>

          <div style={{ display:"grid", gridTemplateColumns:"1fr 1fr", gap:10, marginBottom:12 }}>
            <div style={{ background:"#0a0a0a", border:"1px solid #111", borderRadius:14, padding:"18px 20px" }}>
              <div style={{ fontSize:11, color:"#444", fontWeight:700, textTransform:"uppercase", letterSpacing:0.5, marginBottom:14 }}>Top Services</div>
              {topServices.length === 0 ? (
                <p style={{ fontSize:13, color:"#555", textAlign:"center", padding:"20px 0" }}>No data yet</p>
              ) : topServices.map(([name, count]) => (
                <div key={name} style={{ display:"flex", justifyContent:"space-between", marginBottom:10, alignItems:"center" }}>
                  <span style={{ fontSize:13, color:"#bbb", flex:1, overflow:"hidden", textOverflow:"ellipsis", whiteSpace:"nowrap" }}>{name}</span>
                  <div style={{ display:"flex", alignItems:"center", gap:8 }}>
                    <div style={{ width:60, height:6, background:"#111", borderRadius:3, overflow:"hidden" }}>
                      <div style={{ width:`${(count / (topServices[0]?.[1]||1)) * 100}%`, height:"100%", background:COLOR, borderRadius:3 }} />
                    </div>
                    <span style={{ fontSize:12, color:"#555", width:20, textAlign:"right" }}>{count}</span>
                  </div>
                </div>
              ))}
            </div>
            <div style={{ background:"#0a0a0a", border:"1px solid #111", borderRadius:14, padding:"18px 20px" }}>
              <div style={{ fontSize:11, color:"#444", fontWeight:700, textTransform:"uppercase", letterSpacing:0.5, marginBottom:14 }}>Appointment Status</div>
              {Object.entries(statusCount).length === 0 ? (
                <p style={{ fontSize:13, color:"#555", textAlign:"center", padding:"20px 0" }}>No appointments in range</p>
              ) : Object.entries(statusCount).map(([status, count]) => (
                <div key={status} style={{ display:"flex", alignItems:"center", gap:10, marginBottom:10 }}>
                  <div style={{ width:8, height:8, borderRadius:"50%", background:STATUS_COLOR[status]||"#555", flexShrink:0 }} />
                  <span style={{ fontSize:13, color:"#bbb", flex:1, textTransform:"capitalize" }}>{status.replace("-"," ")}</span>
                  <span style={{ fontSize:13, fontWeight:700, color:"#fff" }}>{count as number}</span>
                </div>
              ))}
            </div>
          </div>
        </>
      )}
    </div>
  )
}
