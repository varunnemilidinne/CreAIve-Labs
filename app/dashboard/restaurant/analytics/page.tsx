"use client"

import { useEffect, useState } from "react"
import { supabase } from "@/lib/supabase"
import { Calendar } from "lucide-react"

const ACCENT = "#e05555"

function toDateStr(d: Date) {
  return `${d.getFullYear()}-${String(d.getMonth()+1).padStart(2,"0")}-${String(d.getDate()).padStart(2,"0")}`
}
function addDays(d: Date, n: number) { const x = new Date(d); x.setDate(x.getDate()+n); return x }
function startOfWeek(d: Date) { const x = new Date(d); x.setDate(d.getDate() - (d.getDay() === 0 ? 6 : d.getDay()-1)); return x }
function fmtDisplay(s: string) {
  const [y,m,d] = s.split("-").map(Number)
  return new Date(y,m-1,d).toLocaleDateString("en-US",{month:"short",day:"numeric"})
}

const PRESETS = [
  { label: "Today",       from: () => toDateStr(new Date()),                                 to: () => toDateStr(new Date()) },
  { label: "Yesterday",   from: () => toDateStr(addDays(new Date(),-1)),                      to: () => toDateStr(addDays(new Date(),-1)) },
  { label: "This Week",   from: () => toDateStr(startOfWeek(new Date())),                     to: () => toDateStr(new Date()) },
  { label: "Last Week",   from: () => toDateStr(startOfWeek(addDays(new Date(),-7))),         to: () => toDateStr(addDays(startOfWeek(new Date()),-1)) },
  { label: "This Month",  from: () => toDateStr(new Date(new Date().getFullYear(), new Date().getMonth(), 1)),    to: () => toDateStr(new Date()) },
  { label: "Last Month",  from: () => toDateStr(new Date(new Date().getFullYear(), new Date().getMonth()-1, 1)), to: () => toDateStr(new Date(new Date().getFullYear(), new Date().getMonth(), 0)) },
  { label: "Last 3 Mo",   from: () => toDateStr(addDays(new Date(),-90)),                     to: () => toDateStr(new Date()) },
]

function BarChart({ data, color, height = 64 }: { data: { label: string; value: number }[]; color: string; height?: number }) {
  const max = Math.max(...data.map(d => d.value), 1)
  return (
    <div style={{ display: "flex", alignItems: "flex-end", gap: 2, height, width: "100%" }}>
      {data.map((d, i) => (
        <div key={i} title={`${d.label}: ${d.value}`} style={{ flex: 1, height: "100%", display: "flex", alignItems: "flex-end" }}>
          <div style={{
            width: "100%",
            height: `${Math.max((d.value / max) * 100, d.value > 0 ? 5 : 0)}%`,
            background: d.value > 0 ? color : "var(--c-bg)",
            borderRadius: "3px 3px 0 0",
            minHeight: d.value > 0 ? 3 : 0,
            transition: "height 0.3s",
          }} />
        </div>
      ))}
    </div>
  )
}

function Section({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <div style={{ background: "var(--c-bg)", border: "1px solid var(--c-raised)", borderRadius: 14, padding: "18px 20px", marginBottom: 14 }}>
      <div style={{ fontSize: 11, color: "var(--c-faint)", fontWeight: 700, textTransform: "uppercase", letterSpacing: 0.5, marginBottom: 16 }}>{title}</div>
      {children}
    </div>
  )
}

function Empty() {
  return <div style={{ textAlign: "center", padding: "20px 0", color: "var(--c-faint)", fontSize: 13 }}>No data for this period</div>
}

export default function AnalyticsPage() {
  const today = toDateStr(new Date())
  const monthStart = toDateStr(new Date(new Date().getFullYear(), new Date().getMonth(), 1))

  const [tenantId, setTenantId] = useState("")
  const [loading, setLoading] = useState(true)
  const [fromDate, setFromDate] = useState(monthStart)
  const [toDate, setToDate] = useState(today)
  const [activePreset, setActivePreset] = useState("This Month")

  const [reservations, setReservations] = useState<any[]>([])
  const [expenses, setExpenses] = useState<any[]>([])
  const [wasteLog, setWasteLog] = useState<any[]>([])
  const [customers, setCustomers] = useState<any[]>([])
  const [loyaltyCards, setLoyaltyCards] = useState<any[]>([])
  const [orders, setOrders] = useState<any[]>([])

  useEffect(() => {
    supabase.auth.getUser().then(async ({ data }) => {
      if (!data.user) return
      const { data: prof } = await supabase.from("profiles").select("tenant_id").eq("id", data.user.id).single()
      if (prof?.tenant_id) setTenantId(prof.tenant_id)
    })
  }, [])

  useEffect(() => { if (tenantId) load() }, [tenantId, fromDate, toDate])

  async function load() {
    setLoading(true)
    const toDateEnd = toDate + "T23:59:59"
    const [resData, expData, wasteData, custData, loyData, orderData] = await Promise.all([
      supabase.from("reservations").select("date,time,party_size,status,customer_phone")
        .eq("tenant_id", tenantId).gte("date", fromDate).lte("date", toDate).neq("status","cancelled").then(r => r.data ?? []),
      supabase.from("expenses").select("total_amount,items,receipt_date")
        .eq("tenant_id", tenantId).gte("receipt_date", fromDate).lte("receipt_date", toDate).then(r => r.data ?? []),
      supabase.from("waste_log").select("item_name,category,quantity,unit,date")
        .eq("tenant_id", tenantId).gte("date", fromDate).lte("date", toDate).then(r => r.data ?? []),
      // Filter by last_call_date so retention reflects the selected period
      supabase.from("customer_profiles").select("visit_count,created_at,last_call_date")
        .eq("tenant_id", tenantId).gte("last_call_date", fromDate).lte("last_call_date", toDateEnd).then(r => r.data ?? []),
      // Filter loyalty cards by last_visit within the period
      supabase.from("loyalty_cards").select("total_points,visit_count,customer_name,last_visit")
        .eq("tenant_id", tenantId).gte("last_visit", fromDate).lte("last_visit", toDate)
        .order("total_points", { ascending: false }).limit(8).then(r => r.data ?? []),
      supabase.from("orders").select("id,status,created_at,items")
        .eq("tenant_id", tenantId).gte("created_at", fromDate).lte("created_at", toDateEnd).then(r => r.data ?? []),
    ])
    setReservations(resData); setExpenses(expData); setWasteLog(wasteData)
    setCustomers(custData); setLoyaltyCards(loyData); setOrders(orderData)
    setLoading(false)
  }

  function applyPreset(p: typeof PRESETS[0]) {
    setActivePreset(p.label)
    setFromDate(p.from())
    setToDate(p.to())
  }

  //  Metrics 
  const totalCovers       = reservations.reduce((s,r) => s + (r.party_size ?? 2), 0)
  const totalReservations = reservations.length
  const avgParty          = totalReservations ? (totalCovers / totalReservations).toFixed(1) : "0"
  const totalExpenses     = expenses.reduce((s,e) => s + (e.total_amount ?? 0), 0)
  const returning         = customers.filter(c => c.visit_count > 1).length
  const retentionRate     = customers.length ? Math.round((returning / customers.length) * 100) : 0
  const totalOrders       = orders.length
  const completedOrders   = orders.filter(o => o.status === "completed").length

  // Daily covers
  const dayCount = Math.max(1, Math.round((new Date(toDate).getTime() - new Date(fromDate).getTime()) / 86400000) + 1)
  const dailyCovers: { label: string; value: number }[] = []
  for (let i = 0; i < dayCount; i++) {
    const d = toDateStr(addDays(new Date(fromDate + "T12:00:00"), i))
    const covers = reservations.filter(r => r.date === d).reduce((s,r) => s + (r.party_size ?? 2), 0)
    dailyCovers.push({ label: fmtDisplay(d), value: covers })
  }

  // Peak hours
  const hourMap: Record<number, number> = {}
  reservations.forEach(r => {
    if (!r.time) return
    const h = parseInt(r.time.split(":")[0])
    hourMap[h] = (hourMap[h] ?? 0) + (r.party_size ?? 2)
  })
  const peakHours = Array.from({ length: 14 }, (_,i) => {
    const h = i + 10
    const label = `${h%12||12}${h<12?"am":"pm"}`
    return { label, value: hourMap[h] ?? 0 }
  })
  const peakHour = peakHours.reduce((a,b) => b.value > a.value ? b : a, peakHours[0])

  // Day of week
  const DOW = ["Sun","Mon","Tue","Wed","Thu","Fri","Sat"]
  const dowMap = [0,0,0,0,0,0,0]
  reservations.forEach(r => { if (r.date) dowMap[new Date(r.date+"T12:00:00").getDay()] += (r.party_size ?? 2) })
  const dowData = DOW.map((label,i) => ({ label, value: dowMap[i] }))
  const bestDow = dowData.reduce((a,b) => b.value > a.value ? b : a, dowData[0])

  // Expense categories
  const expCats: Record<string,number> = {}
  expenses.forEach(e => (e.items ?? []).forEach((item: any) => {
    const cat = item.category || "Other"
    expCats[cat] = (expCats[cat] ?? 0) + (item.total ?? 0)
  }))
  if (Object.keys(expCats).length === 0 && totalExpenses > 0) expCats["Uncategorised"] = totalExpenses
  const expCatsSorted = Object.entries(expCats).sort((a,b) => b[1]-a[1])

  // Waste
  const wasteItems: Record<string,number> = {}
  wasteLog.forEach(w => { wasteItems[w.item_name] = (wasteItems[w.item_name] ?? 0) + (w.quantity ?? 0) })
  const topWaste = Object.entries(wasteItems).sort((a,b) => b[1]-a[1]).slice(0,8)

  const hasReservations = totalReservations > 0
  const hasExpenses     = expenses.length > 0
  const hasWaste        = wasteLog.length > 0
  const hasCustomers    = customers.length > 0
  const hasLoyalty      = loyaltyCards.length > 0
  const hasOrders       = totalOrders > 0

  return (
    <div style={{ padding: "20px 16px 80px", maxWidth: 900, margin: "0 auto" }}>

      {/* Header */}
      <div style={{ marginBottom: 20 }}>
        <h1 style={{ fontSize: 22, fontWeight: 900, margin: "0 0 4px" }}>Analytics</h1>
        <p style={{ color: "var(--c-dim)", fontSize: 13, margin: 0 }}>
          {fmtDisplay(fromDate)} — {fmtDisplay(toDate)}
        </p>
      </div>

      {/* Date range picker */}
      <div style={{ background: "var(--c-bg)", border: "1px solid var(--c-raised)", borderRadius: 14, padding: "16px 18px", marginBottom: 20 }}>
        {/* Preset buttons */}
        <div style={{ display: "flex", gap: 6, flexWrap: "wrap", marginBottom: 14 }}>
          {PRESETS.map(p => (
            <button key={p.label} onClick={() => applyPreset(p)} style={{
              padding: "6px 12px", borderRadius: 8, fontSize: 12, fontWeight: 700, cursor: "pointer",
              background: activePreset === p.label ? ACCENT + "20" : "var(--c-raised)",
              border: `1px solid ${activePreset === p.label ? ACCENT + "60" : "var(--c-subtle)"}`,
              color: activePreset === p.label ? ACCENT : "var(--c-dim)",
            }}>{p.label}</button>
          ))}
        </div>
        {/* Custom from/to */}
        <div style={{ display: "flex", alignItems: "center", gap: 10, flexWrap: "wrap" }}>
          <Calendar size={13} color="var(--c-faint)" />
          <div style={{ display: "flex", alignItems: "center", gap: 8, flex: 1, flexWrap: "wrap" }}>
            <input type="date" value={fromDate} onChange={e => { setFromDate(e.target.value); setActivePreset("") }}
              style={{ background: "var(--c-raised)", border: "1px solid var(--c-border)", borderRadius: 8, padding: "7px 12px", color: "var(--c-text)", fontSize: 13, outline: "none", colorScheme: "dark", cursor: "pointer" }} />
            <span style={{ color: "var(--c-faint)", fontSize: 14 }}>→</span>
            <input type="date" value={toDate} min={fromDate} onChange={e => { setToDate(e.target.value); setActivePreset("") }}
              style={{ background: "var(--c-raised)", border: "1px solid var(--c-border)", borderRadius: 8, padding: "7px 12px", color: "var(--c-text)", fontSize: 13, outline: "none", colorScheme: "dark", cursor: "pointer" }} />
          </div>
        </div>
      </div>

      {loading ? (
        <div style={{ textAlign: "center", padding: 60, color: "var(--c-dim)", fontSize: 14 }}>Loading...</div>
      ) : (
        <>
          {/* KPIs — only show cards with data */}
          <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(130px,1fr))", gap: 10, marginBottom: 16 }}>
            {[
              hasOrders       && { label: "Orders",        value: String(totalOrders),        color: "#50c8a0" },
              hasOrders       && { label: "Completed",     value: String(completedOrders),    color: "#4a9edd" },
              hasReservations && { label: "Reservations",  value: String(totalReservations),  color: ACCENT },
              hasReservations && { label: "Total Covers",  value: String(totalCovers),        color: "#50c8a0" },
              hasReservations && { label: "Avg Party",     value: avgParty,                   color: "#4a9edd" },
              hasExpenses     && { label: "Expenses",      value: `$${totalExpenses.toFixed(0)}`, color: "#e07030" },
              hasCustomers    && { label: "Retention",     value: `${retentionRate}%`,        color: "#f0c040" },
              hasWaste        && { label: "Waste Entries", value: String(wasteLog.length),    color: "#888" },
            ].filter(Boolean).map((s: any) => (
              <div key={s.label} style={{ background: "var(--c-bg)", border: "1px solid var(--c-raised)", borderRadius: 12, padding: "14px 16px" }}>
                <div style={{ fontSize: 22, fontWeight: 900, color: s.color }}>{s.value}</div>
                <div style={{ fontSize: 10, color: "var(--c-faint)", fontWeight: 700, textTransform: "uppercase", letterSpacing: 0.4, marginTop: 3 }}>{s.label}</div>
              </div>
            ))}
          </div>

          {!hasReservations && !hasExpenses && !hasWaste && !hasCustomers && (
            <div style={{ background: "var(--c-bg)", border: "1px solid var(--c-raised)", borderRadius: 14, padding: 48, textAlign: "center" }}>
              <div style={{ fontSize: 28, marginBottom: 8 }}></div>
              <div style={{ fontSize: 14, color: "var(--c-dim)" }}>No data for this period</div>
              <div style={{ fontSize: 12, color: "var(--c-faint)", marginTop: 4 }}>Try a wider date range or add some reservations/expenses</div>
            </div>
          )}

          {/* Covers over time */}
          {hasReservations && (
            <Section title={`Covers per Day  ·  ${dayCount} day${dayCount !== 1 ? "s" : ""}`}>
              <BarChart data={dailyCovers} color={ACCENT} height={80} />
              <div style={{ display: "flex", justifyContent: "space-between", marginTop: 6 }}>
                <span style={{ fontSize: 10, color: "var(--c-faint)" }}>{fmtDisplay(fromDate)}</span>
                <span style={{ fontSize: 10, color: "var(--c-faint)" }}>{fmtDisplay(toDate)}</span>
              </div>
            </Section>
          )}

          {/* Peak hours + DOW */}
          {hasReservations && (
            <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(240px,1fr))", gap: 12, marginBottom: 14 }}>
              <Section title="Peak Hours">
                <BarChart data={peakHours} color="#4a9edd" height={64} />
                <div style={{ display: "flex", justifyContent: "space-between", marginTop: 6, marginBottom: 10 }}>
                  {["10am","12pm","2pm","4pm","6pm","8pm","11pm"].map(l => (
                    <span key={l} style={{ fontSize: 9, color: "var(--c-faint)" }}>{l}</span>
                  ))}
                </div>
                {peakHour.value > 0 && (
                  <div style={{ fontSize: 12, color: "var(--c-dim)" }}>Busiest: <span style={{ color: "#4a9edd", fontWeight: 700 }}>{peakHour.label}</span> — {peakHour.value} covers</div>
                )}
              </Section>

              <Section title="Busiest Days">
                <BarChart data={dowData} color="#50c8a0" height={64} />
                <div style={{ display: "flex", justifyContent: "space-around", marginTop: 6, marginBottom: 10 }}>
                  {DOW.map(d => <span key={d} style={{ fontSize: 9, color: "var(--c-faint)" }}>{d}</span>)}
                </div>
                {bestDow.value > 0 && (
                  <div style={{ fontSize: 12, color: "var(--c-dim)" }}>Best day: <span style={{ color: "#50c8a0", fontWeight: 700 }}>{bestDow.label}</span> — {bestDow.value} covers</div>
                )}
              </Section>
            </div>
          )}

          {/* Expenses */}
          {hasExpenses && (
            <Section title="Expenses by Category">
              {expCatsSorted.length === 0 ? <Empty /> : (
                <div style={{ display: "flex", flexDirection: "column", gap: 10 }}>
                  {expCatsSorted.slice(0,8).map(([cat, total]) => {
                    const pct = Math.round((total / totalExpenses) * 100)
                    return (
                      <div key={cat}>
                        <div style={{ display: "flex", justifyContent: "space-between", marginBottom: 4 }}>
                          <span style={{ fontSize: 13, color: "var(--c-muted)" }}>{cat}</span>
                          <span style={{ fontSize: 13, color: "var(--c-text)", fontWeight: 700 }}>${total.toFixed(0)} <span style={{ color: "var(--c-faint)", fontWeight: 400, fontSize: 11 }}>{pct}%</span></span>
                        </div>
                        <div style={{ height: 5, background: "var(--c-raised)", borderRadius: 3, overflow: "hidden" }}>
                          <div style={{ height: "100%", width: `${pct}%`, background: "#e07030", borderRadius: 3, transition: "width 0.4s" }} />
                        </div>
                      </div>
                    )
                  })}
                </div>
              )}
            </Section>
          )}

          {/* Waste */}
          {hasWaste && (
            <Section title="Top Wasted Items">
              {topWaste.length === 0 ? <Empty /> : (
                <div style={{ display: "flex", flexDirection: "column", gap: 8 }}>
                  {topWaste.map(([name, qty], i) => {
                    const pct = Math.round((qty / topWaste[0][1]) * 100)
                    return (
                      <div key={name}>
                        <div style={{ display: "flex", justifyContent: "space-between", marginBottom: 3 }}>
                          <span style={{ fontSize: 13, color: "var(--c-muted)", overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap", maxWidth: "70%" }}>{name}</span>
                          <span style={{ fontSize: 13, fontWeight: 700, color: i === 0 ? "#e05555" : "var(--c-text)" }}>{qty} units</span>
                        </div>
                        <div style={{ height: 4, background: "var(--c-raised)", borderRadius: 2, overflow: "hidden" }}>
                          <div style={{ height: "100%", width: `${pct}%`, background: i === 0 ? "#e05555" : "var(--c-faint)", borderRadius: 2 }} />
                        </div>
                      </div>
                    )
                  })}
                </div>
              )}
            </Section>
          )}

          {/* Customer retention */}
          {hasCustomers && (
            <Section title="Customer Retention">
              <div style={{ display: "flex", gap: 20, alignItems: "center", flexWrap: "wrap" }}>
                <div style={{ position: "relative", width: 80, height: 80, flexShrink: 0 }}>
                  <svg viewBox="0 0 36 36" style={{ transform: "rotate(-90deg)", width: 80, height: 80 }}>
                    <circle cx="18" cy="18" r="15.9" fill="none" stroke="var(--c-raised)" strokeWidth="3" />
                    <circle cx="18" cy="18" r="15.9" fill="none" stroke="#f0c040" strokeWidth="3"
                      strokeDasharray={`${retentionRate} ${100-retentionRate}`} strokeLinecap="round" />
                  </svg>
                  <div style={{ position: "absolute", inset: 0, display: "flex", alignItems: "center", justifyContent: "center", fontSize: 15, fontWeight: 900, color: "#f0c040" }}>
                    {retentionRate}%
                  </div>
                </div>
                <div style={{ flex: 1 }}>
                  <div style={{ fontSize: 13, color: "#ccc", marginBottom: 6 }}>
                    <span style={{ color: "#f0c040", fontWeight: 700 }}>{returning}</span> returning · <span style={{ color: "var(--c-dim)", fontWeight: 700 }}>{customers.length - returning}</span> first-timers
                  </div>
                  <div style={{ fontSize: 12, color: "var(--c-faint)" }}>
                    {retentionRate >= 60 ? "Strong loyalty — most customers come back" :
                     retentionRate >= 40 ? "Moderate retention — push loyalty rewards to grow it" :
                     "Low retention — start a loyalty program to bring people back"}
                  </div>
                </div>
              </div>
            </Section>
          )}

          {/* Top loyalty members */}
          {hasLoyalty && (
            <Section title="Top Loyalty Members">
              <div style={{ display: "flex", flexDirection: "column", gap: 6 }}>
                {loyaltyCards.map((c, i) => (
                  <div key={i} style={{ display: "flex", alignItems: "center", gap: 10, padding: "8px 0", borderBottom: "1px solid var(--c-bg)" }}>
                    <div style={{ width: 24, height: 24, borderRadius: "50%", background: i === 0 ? "#f0c04020" : "var(--c-raised)", border: `1px solid ${i === 0 ? "#f0c040" : "var(--c-subtle)"}`, display: "flex", alignItems: "center", justifyContent: "center", fontSize: 11, fontWeight: 800, color: i === 0 ? "#f0c040" : "var(--c-faint)", flexShrink: 0 }}>
                      {i+1}
                    </div>
                    <div style={{ flex: 1, minWidth: 0 }}>
                      <div style={{ fontSize: 13, color: "var(--c-text)", fontWeight: 600, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>{c.customer_name}</div>
                      <div style={{ fontSize: 11, color: "var(--c-dim)" }}>{c.visit_count} visits{c.last_visit ? ` · last ${c.last_visit}` : ""}</div>
                    </div>
                    <div style={{ fontSize: 15, fontWeight: 900, color: "#f0c040", flexShrink: 0 }}>{c.total_points.toLocaleString()} pts</div>
                  </div>
                ))}
              </div>
            </Section>
          )}
        </>
      )}
    </div>
  )
}
