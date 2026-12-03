"use client"

import { useEffect, useState } from "react"
import { supabase } from "@/lib/supabase"
import { Calendar } from "lucide-react"

const ACCENT = "#4a9edd"

function toDateStr(d: Date) { return `${d.getFullYear()}-${String(d.getMonth()+1).padStart(2,"0")}-${String(d.getDate()).padStart(2,"0")}` }
function addDays(d: Date, n: number) { const x = new Date(d); x.setDate(x.getDate()+n); return x }
function startOfWeek(d: Date) { const x = new Date(d); x.setDate(d.getDate() - (d.getDay() === 0 ? 6 : d.getDay()-1)); return x }
function fmtDisplay(s: string) { const [y,m,d] = s.split("-").map(Number); return new Date(y,m-1,d).toLocaleDateString("en-US",{month:"short",day:"numeric"}) }

const PRESETS = [
  { label: "Today",      from: () => toDateStr(new Date()), to: () => toDateStr(new Date()) },
  { label: "Yesterday",  from: () => toDateStr(addDays(new Date(),-1)), to: () => toDateStr(addDays(new Date(),-1)) },
  { label: "This Week",  from: () => toDateStr(startOfWeek(new Date())), to: () => toDateStr(new Date()) },
  { label: "Last Week",  from: () => toDateStr(startOfWeek(addDays(new Date(),-7))), to: () => toDateStr(addDays(startOfWeek(new Date()),-1)) },
  { label: "This Month", from: () => toDateStr(new Date(new Date().getFullYear(), new Date().getMonth(), 1)), to: () => toDateStr(new Date()) },
  { label: "Last Month", from: () => toDateStr(new Date(new Date().getFullYear(), new Date().getMonth()-1, 1)), to: () => toDateStr(new Date(new Date().getFullYear(), new Date().getMonth(), 0)) },
  { label: "Last 3 Mo",  from: () => toDateStr(addDays(new Date(),-90)), to: () => toDateStr(new Date()) },
]

function BarChart({ data, color, height = 64 }: { data: { label: string; value: number }[]; color: string; height?: number }) {
  const max = Math.max(...data.map(d => d.value), 1)
  return (
    <div style={{ display: "flex", alignItems: "flex-end", gap: 2, height, width: "100%" }}>
      {data.map((d, i) => (
        <div key={i} title={`${d.label}: ${d.value}`} style={{ flex: 1, height: "100%", display: "flex", alignItems: "flex-end" }}>
          <div style={{ width: "100%", height: `${Math.max((d.value/max)*100, d.value > 0 ? 5 : 0)}%`, background: d.value > 0 ? color : "#0f0f0f", borderRadius: "3px 3px 0 0", minHeight: d.value > 0 ? 3 : 0, transition: "height 0.3s" }} />
        </div>
      ))}
    </div>
  )
}

function Section({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <div style={{ background: "#0a0a0a", border: "1px solid #111", borderRadius: 14, padding: "18px 20px", marginBottom: 14 }}>
      <div style={{ fontSize: 11, color: "#444", fontWeight: 700, textTransform: "uppercase", letterSpacing: 0.5, marginBottom: 16 }}>{title}</div>
      {children}
    </div>
  )
}

const JOB_STATUS_COLOR: Record<string,string> = { estimate: "#e07030", scheduled: "#4a9edd", in_progress: "#8060e0", completed: "#50c8a0" }

export default function ContractorAnalytics() {
  const today = toDateStr(new Date())
  const monthStart = toDateStr(new Date(new Date().getFullYear(), new Date().getMonth(), 1))

  const [userId, setUserId] = useState("")
  const [tenantId, setTenantId] = useState("")
  const [loading, setLoading] = useState(true)
  const [fromDate, setFromDate] = useState(monthStart)
  const [toDate, setToDate] = useState(today)
  const [activePreset, setActivePreset] = useState("This Month")

  const [jobs, setJobs] = useState<any[]>([])
  const [invoices, setInvoices] = useState<any[]>([])
  const [expenses, setExpenses] = useState<any[]>([])
  const [wasteLog, setWasteLog] = useState<any[]>([])
  const [customers, setCustomers] = useState<any[]>([])
  const [loyaltyCards, setLoyaltyCards] = useState<any[]>([])

  useEffect(() => {
    supabase.auth.getUser().then(async ({ data }) => {
      if (!data.user) return
      setUserId(data.user.id)
      const { data: prof } = await supabase.from("profiles").select("tenant_id").eq("id", data.user.id).single()
      if (prof?.tenant_id) setTenantId(prof.tenant_id)
    })
  }, [])

  useEffect(() => { if (userId && tenantId) load() }, [userId, tenantId, fromDate, toDate])

  async function load() {
    setLoading(true)
    const [jobData, invData, expData, wasteData, custData, loyData] = await Promise.all([
      supabase.from("contractor_jobs").select("created_at,status,title")
        .eq("user_id", userId).gte("created_at", new Date(fromDate+"T00:00:00").toISOString()).lte("created_at", new Date(toDate+"T23:59:59.999").toISOString()).then(r => r.data ?? []),
      supabase.from("contractor_invoices").select("total_amount,status,created_at")
        .eq("user_id", userId).gte("created_at", new Date(fromDate+"T00:00:00").toISOString()).lte("created_at", new Date(toDate+"T23:59:59.999").toISOString()).then(r => r.data ?? []),
      supabase.from("expenses").select("total_amount,items,receipt_date")
        .eq("tenant_id", tenantId).gte("receipt_date", fromDate).lte("receipt_date", toDate).then(r => r.data ?? []),
      supabase.from("waste_log").select("item_name,quantity,date")
        .eq("tenant_id", tenantId).gte("date", fromDate).lte("date", toDate).then(r => r.data ?? []),
      supabase.from("customer_profiles").select("visit_count,created_at,last_call_date")
        .eq("tenant_id", tenantId).then(r => r.data ?? []),
      supabase.from("loyalty_cards").select("total_points,visit_count,customer_name,last_visit")
        .eq("tenant_id", tenantId).order("total_points", { ascending: false }).limit(8).then(r => r.data ?? []),
    ])
    setJobs(jobData); setInvoices(invData); setExpenses(expData)
    setWasteLog(wasteData); setCustomers(custData); setLoyaltyCards(loyData)
    setLoading(false)
  }

  function applyPreset(p: typeof PRESETS[0]) { setActivePreset(p.label); setFromDate(p.from()); setToDate(p.to()) }

  const totalJobs       = jobs.length
  const completedJobs   = jobs.filter(j => j.status === "completed").length
  const totalExpenses   = expenses.reduce((s,e) => s + (e.total_amount ?? 0), 0)
  const paidInvoices    = invoices.filter(i => i.status === "paid")
  const totalRevenue    = paidInvoices.reduce((s,i) => s + (i.total_amount ?? 0), 0)
  const pendingInvoices = invoices.filter(i => i.status !== "paid").length
  const returning       = customers.filter(c => c.visit_count > 1).length
  const retentionRate   = customers.length ? Math.round((returning / customers.length) * 100) : 0

  const dayCount = Math.max(1, Math.round((new Date(toDate).getTime() - new Date(fromDate).getTime()) / 86400000) + 1)
  const dailyJobs = Array.from({ length: dayCount }, (_, i) => {
    const d = toDateStr(addDays(new Date(fromDate + "T12:00:00"), i))
    return { label: fmtDisplay(d), value: jobs.filter(j => j.created_at?.startsWith(d)).length }
  })

  const DOW = ["Sun","Mon","Tue","Wed","Thu","Fri","Sat"]
  const dowMap = [0,0,0,0,0,0,0]
  jobs.forEach(j => { if (j.created_at) dowMap[new Date(j.created_at).getDay()]++ })
  const dowData = DOW.map((label,i) => ({ label, value: dowMap[i] }))
  const bestDow = dowData.reduce((a,b) => b.value > a.value ? b : a, dowData[0])

  const jobStatusMap: Record<string,number> = {}
  jobs.forEach(j => { jobStatusMap[j.status] = (jobStatusMap[j.status]??0)+1 })

  const expCats: Record<string,number> = {}
  expenses.forEach(e => (e.items ?? []).forEach((item: any) => { const cat = item.category || "Other"; expCats[cat] = (expCats[cat]??0) + (item.total??0) }))
  if (Object.keys(expCats).length === 0 && totalExpenses > 0) expCats["Uncategorised"] = totalExpenses
  const expCatsSorted = Object.entries(expCats).sort((a,b) => b[1]-a[1])

  const wasteItems: Record<string,number> = {}
  wasteLog.forEach(w => { wasteItems[w.item_name] = (wasteItems[w.item_name]??0) + (w.quantity??0) })
  const topWaste = Object.entries(wasteItems).sort((a,b) => b[1]-a[1]).slice(0,8)

  const hasJobs      = totalJobs > 0
  const hasInvoices  = invoices.length > 0
  const hasExpenses  = expenses.length > 0
  const hasWaste     = wasteLog.length > 0
  const hasCustomers = customers.length > 0
  const hasLoyalty   = loyaltyCards.length > 0

  return (
    <div style={{ padding: "20px 16px 80px", maxWidth: 900, margin: "0 auto" }}>
      <div style={{ marginBottom: 20 }}>
        <h1 style={{ fontSize: 22, fontWeight: 900, margin: "0 0 4px" }}>Analytics</h1>
        <p style={{ color: "#555", fontSize: 13, margin: 0 }}>{fmtDisplay(fromDate)} — {fmtDisplay(toDate)}</p>
      </div>

      <div style={{ background: "#0a0a0a", border: "1px solid #111", borderRadius: 14, padding: "16px 18px", marginBottom: 20 }}>
        <div style={{ display: "flex", gap: 6, flexWrap: "wrap", marginBottom: 14 }}>
          {PRESETS.map(p => (
            <button key={p.label} onClick={() => applyPreset(p)} style={{ padding: "6px 12px", borderRadius: 8, fontSize: 12, fontWeight: 700, cursor: "pointer", background: activePreset === p.label ? ACCENT+"20" : "#111", border: `1px solid ${activePreset === p.label ? ACCENT+"60" : "#1a1a1a"}`, color: activePreset === p.label ? ACCENT : "#666" }}>{p.label}</button>
          ))}
        </div>
        <div style={{ display: "flex", alignItems: "center", gap: 10, flexWrap: "wrap" }}>
          <Calendar size={13} color="#444" />
          <input type="date" value={fromDate} onChange={e => { setFromDate(e.target.value); setActivePreset("") }} style={{ background: "#111", border: "1px solid #222", borderRadius: 8, padding: "7px 12px", color: "#fff", fontSize: 13, outline: "none", colorScheme: "dark", cursor: "pointer" }} />
          <span style={{ color: "#333", fontSize: 14 }}>→</span>
          <input type="date" value={toDate} min={fromDate} onChange={e => { setToDate(e.target.value); setActivePreset("") }} style={{ background: "#111", border: "1px solid #222", borderRadius: 8, padding: "7px 12px", color: "#fff", fontSize: 13, outline: "none", colorScheme: "dark", cursor: "pointer" }} />
        </div>
      </div>

      {loading ? (
        <div style={{ textAlign: "center", padding: 60, color: "#555", fontSize: 14 }}>Loading...</div>
      ) : (
        <>
          <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(130px,1fr))", gap: 10, marginBottom: 16 }}>
            {[
              hasJobs     && { label: "Total Jobs",       value: String(totalJobs),             color: ACCENT },
              hasJobs     && { label: "Completed",        value: String(completedJobs),          color: "#50c8a0" },
              hasInvoices && { label: "Revenue",          value: `$${totalRevenue.toFixed(0)}`,  color: "#f0c040" },
              hasInvoices && { label: "Pending Invoices", value: String(pendingInvoices),        color: "#e07030" },
              hasExpenses && { label: "Expenses",         value: `$${totalExpenses.toFixed(0)}`, color: "#e07030" },
              hasCustomers && { label: "Retention",       value: `${retentionRate}%`,            color: "#888" },
            ].filter(Boolean).map((s: any) => (
              <div key={s.label} style={{ background: "#0a0a0a", border: "1px solid #111", borderRadius: 12, padding: "14px 16px" }}>
                <div style={{ fontSize: 22, fontWeight: 900, color: s.color }}>{s.value}</div>
                <div style={{ fontSize: 10, color: "#444", fontWeight: 700, textTransform: "uppercase", letterSpacing: 0.4, marginTop: 3 }}>{s.label}</div>
              </div>
            ))}
          </div>

          {!hasJobs && !hasInvoices && !hasExpenses && !hasCustomers && (
            <div style={{ background: "#0a0a0a", border: "1px solid #111", borderRadius: 14, padding: 48, textAlign: "center" }}>
              <div style={{ fontSize: 14, color: "#555" }}>No data for this period</div>
            </div>
          )}

          {hasJobs && (
            <Section title={`Jobs per Day  ·  ${dayCount} day${dayCount !== 1 ? "s" : ""}`}>
              <BarChart data={dailyJobs} color={ACCENT} height={80} />
              <div style={{ display: "flex", justifyContent: "space-between", marginTop: 6 }}>
                <span style={{ fontSize: 10, color: "#333" }}>{fmtDisplay(fromDate)}</span>
                <span style={{ fontSize: 10, color: "#333" }}>{fmtDisplay(toDate)}</span>
              </div>
            </Section>
          )}

          {hasJobs && (
            <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(240px,1fr))", gap: 12, marginBottom: 14 }}>
              <Section title="Job Status">
                <div style={{ display: "flex", flexDirection: "column", gap: 8 }}>
                  {Object.entries(jobStatusMap).map(([status, count]) => {
                    const pct = Math.round((count / totalJobs) * 100)
                    return (
                      <div key={status}>
                        <div style={{ display: "flex", justifyContent: "space-between", marginBottom: 4 }}>
                          <span style={{ fontSize: 13, color: "#888", textTransform: "capitalize" }}>{status.replace("_"," ")}</span>
                          <span style={{ fontSize: 13, color: "#fff", fontWeight: 700 }}>{count} <span style={{ color: "#444", fontWeight: 400, fontSize: 11 }}>{pct}%</span></span>
                        </div>
                        <div style={{ height: 5, background: "#111", borderRadius: 3, overflow: "hidden" }}>
                          <div style={{ height: "100%", width: `${pct}%`, background: JOB_STATUS_COLOR[status] ?? "#555", borderRadius: 3 }} />
                        </div>
                      </div>
                    )
                  })}
                </div>
              </Section>
              <Section title="Busiest Days">
                <BarChart data={dowData} color={ACCENT} height={64} />
                <div style={{ display: "flex", justifyContent: "space-around", marginTop: 6, marginBottom: 10 }}>
                  {DOW.map(d => <span key={d} style={{ fontSize: 9, color: "#333" }}>{d}</span>)}
                </div>
                {bestDow.value > 0 && <div style={{ fontSize: 12, color: "#555" }}>Busiest: <span style={{ color: ACCENT, fontWeight: 700 }}>{bestDow.label}</span> — {bestDow.value} jobs</div>}
              </Section>
            </div>
          )}

          {hasInvoices && (
            <Section title="Invoice Summary">
              <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(120px,1fr))", gap: 10 }}>
                {[
                  { label: "Total Invoiced", value: `$${invoices.reduce((s,i) => s+(i.total_amount??0),0).toFixed(0)}`, color: ACCENT },
                  { label: "Paid",           value: `$${totalRevenue.toFixed(0)}`,                                       color: "#50c8a0" },
                  { label: "Outstanding",    value: `$${(invoices.filter(i => i.status !== "paid").reduce((s,i) => s+(i.total_amount??0),0)).toFixed(0)}`, color: "#e07030" },
                ].map(s => (
                  <div key={s.label} style={{ background: "#111", borderRadius: 8, padding: "10px 12px" }}>
                    <div style={{ fontSize: 18, fontWeight: 900, color: s.color }}>{s.value}</div>
                    <div style={{ fontSize: 10, color: "#444", fontWeight: 700, textTransform: "uppercase", letterSpacing: 0.4, marginTop: 2 }}>{s.label}</div>
                  </div>
                ))}
              </div>
            </Section>
          )}

          {hasExpenses && (
            <Section title="Expenses by Category">
              <div style={{ display: "flex", flexDirection: "column", gap: 10 }}>
                {expCatsSorted.slice(0,8).map(([cat, total]) => {
                  const pct = Math.round((total / totalExpenses) * 100)
                  return (
                    <div key={cat}>
                      <div style={{ display: "flex", justifyContent: "space-between", marginBottom: 4 }}>
                        <span style={{ fontSize: 13, color: "#888" }}>{cat}</span>
                        <span style={{ fontSize: 13, color: "#fff", fontWeight: 700 }}>${total.toFixed(0)} <span style={{ color: "#444", fontWeight: 400, fontSize: 11 }}>{pct}%</span></span>
                      </div>
                      <div style={{ height: 5, background: "#111", borderRadius: 3, overflow: "hidden" }}>
                        <div style={{ height: "100%", width: `${pct}%`, background: "#e07030", borderRadius: 3, transition: "width 0.4s" }} />
                      </div>
                    </div>
                  )
                })}
              </div>
            </Section>
          )}

          {hasWaste && (
            <Section title="Top Wasted Items">
              {topWaste.map(([name, qty], i) => {
                const pct = Math.round((qty / topWaste[0][1]) * 100)
                return (
                  <div key={name} style={{ marginBottom: 8 }}>
                    <div style={{ display: "flex", justifyContent: "space-between", marginBottom: 3 }}>
                      <span style={{ fontSize: 13, color: "#888" }}>{name}</span>
                      <span style={{ fontSize: 13, fontWeight: 700, color: i === 0 ? "#e05555" : "#fff" }}>{qty} units</span>
                    </div>
                    <div style={{ height: 4, background: "#111", borderRadius: 2, overflow: "hidden" }}>
                      <div style={{ height: "100%", width: `${pct}%`, background: i === 0 ? "#e05555" : "#333", borderRadius: 2 }} />
                    </div>
                  </div>
                )
              })}
            </Section>
          )}

          {hasCustomers && (
            <Section title="Customer Retention">
              <div style={{ display: "flex", gap: 20, alignItems: "center", flexWrap: "wrap" }}>
                <div style={{ position: "relative", width: 80, height: 80, flexShrink: 0 }}>
                  <svg viewBox="0 0 36 36" style={{ transform: "rotate(-90deg)", width: 80, height: 80 }}>
                    <circle cx="18" cy="18" r="15.9" fill="none" stroke="#111" strokeWidth="3" />
                    <circle cx="18" cy="18" r="15.9" fill="none" stroke={ACCENT} strokeWidth="3" strokeDasharray={`${retentionRate} ${100-retentionRate}`} strokeLinecap="round" />
                  </svg>
                  <div style={{ position: "absolute", inset: 0, display: "flex", alignItems: "center", justifyContent: "center", fontSize: 15, fontWeight: 900, color: ACCENT }}>{retentionRate}%</div>
                </div>
                <div style={{ flex: 1 }}>
                  <div style={{ fontSize: 13, color: "#ccc", marginBottom: 6 }}>
                    <span style={{ color: ACCENT, fontWeight: 700 }}>{returning}</span> returning · <span style={{ color: "#555", fontWeight: 700 }}>{customers.length - returning}</span> new
                  </div>
                </div>
              </div>
            </Section>
          )}

          {hasLoyalty && (
            <Section title="Top Loyalty Members">
              {loyaltyCards.map((c, i) => (
                <div key={i} style={{ display: "flex", alignItems: "center", gap: 10, padding: "8px 0", borderBottom: "1px solid #0f0f0f" }}>
                  <div style={{ width: 24, height: 24, borderRadius: "50%", background: i === 0 ? ACCENT+"20" : "#111", border: `1px solid ${i === 0 ? ACCENT : "#1a1a1a"}`, display: "flex", alignItems: "center", justifyContent: "center", fontSize: 11, fontWeight: 800, color: i === 0 ? ACCENT : "#444", flexShrink: 0 }}>{i+1}</div>
                  <div style={{ flex: 1, minWidth: 0 }}>
                    <div style={{ fontSize: 13, color: "#fff", fontWeight: 600 }}>{c.customer_name}</div>
                    <div style={{ fontSize: 11, color: "#555" }}>{c.visit_count} jobs</div>
                  </div>
                  <div style={{ fontSize: 15, fontWeight: 900, color: ACCENT, flexShrink: 0 }}>{c.total_points.toLocaleString()} pts</div>
                </div>
              ))}
            </Section>
          )}
        </>
      )}
    </div>
  )
}
