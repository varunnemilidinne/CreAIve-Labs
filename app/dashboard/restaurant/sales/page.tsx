"use client"

import { useEffect, useState } from "react"
import { supabase } from "@/lib/supabase"
import { Plus, Trash2, DollarSign, ShoppingBag, Zap, BarChart2, AlertTriangle, ChevronLeft, ChevronRight, Mail } from "lucide-react"

const ACCENT = "#e05555"
const ACCENT_BG = "#800000"
const CATEGORIES = ["Protein", "Side", "Drink", "Appetizer", "Dessert", "Custom..."]

interface MenuItem { id: string; name: string; category: string; price: number; batch_size: number; prep_time_minutes: number; active: boolean; sold_out?: boolean; description?: string }
interface SaleRecord { id: string; item_id?: string; item_name: string; category: string; quantity: number; price: number; sold_at: string }
interface CompletedOrder { id: string; customer_phone: string; items: any[]; created_at: string; total: number; order_type?: string }

function localDateStr(d: Date) {
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`
}
function today() { return localDateStr(new Date()) }

function parseOrderTotal(items: any[]): number {
  if (!items?.length) return 0
  const conf = items[0]?.confirmation || items[0]?.raw || ""
  const m = conf.match(/Total:\s*\$?([\d.]+)/i)
  if (m) return parseFloat(m[1])
  let total = 0
  const re = /(\d+)x\s+[^($]+\(\$?([\d.]+)\)/g
  let match
  while ((match = re.exec(conf)) !== null) total += parseFloat(match[2])
  return total
}

export default function SalesPage() {
  const [tab, setTab] = useState<"live" | "menu" | "calendar" | "eod">("live")
  const [tenantId, setTenantId] = useState("")
  const [selectedDate, setSelectedDate] = useState(today())
  const [menuItems, setMenuItems] = useState<MenuItem[]>([])
  const [todaySales, setTodaySales] = useState<SaleRecord[]>([])
  const [completedOrders, setCompletedOrders] = useState<CompletedOrder[]>([])
  const [loading, setLoading] = useState(true)
  const [showAddItem, setShowAddItem] = useState(false)
  const [newItem, setNewItem] = useState({ name: "", category: "Protein", price: "", batch_size: "30", prep_time_minutes: "20", description: "" })
  const [customCategory, setCustomCategory] = useState(false)
  const [savingItem, setSavingItem] = useState(false)
  // Calendar
  const now = new Date()
  const [calYear, setCalYear] = useState(now.getFullYear())
  const [calMonth, setCalMonth] = useState(now.getMonth()) // 0-indexed
  const [monthOrders, setMonthOrders] = useState<CompletedOrder[]>([])
  const [calDaySelected, setCalDaySelected] = useState<string | null>(null)
  const [monthCalls, setMonthCalls] = useState<any[]>([])
  const [monthEnquiries, setMonthEnquiries] = useState<any[]>([])
  const [monthReservations, setMonthReservations] = useState<any[]>([])
  const [sendingReport, setSendingReport] = useState(false)

  useEffect(() => {
    supabase.auth.getUser().then(async ({ data }) => {
      if (!data.user) return
      const { data: profile } = await supabase.from("profiles").select("tenant_id").eq("id", data.user.id).single()
      if (profile?.tenant_id) {
        setTenantId(profile.tenant_id)
        await Promise.all([loadMenu(profile.tenant_id), loadSalesForDate(profile.tenant_id, today())])
      }
      setLoading(false)
    })
  }, [])

  // Reload when date changes
  useEffect(() => {
    if (!tenantId) return
    loadSalesForDate(tenantId, selectedDate)
  }, [selectedDate, tenantId])

  // Load all month activity when calendar tab opens or month changes
  useEffect(() => {
    if (!tenantId || tab !== "calendar") return
    loadMonthActivity(tenantId, calYear, calMonth)
  }, [tenantId, tab, calYear, calMonth])

  // Realtime for sales_items
  useEffect(() => {
    if (!tenantId) return
    const channel = supabase.channel("sales_rt_" + tenantId)
      .on("postgres_changes", { event: "INSERT", schema: "public", table: "sales_items", filter: `tenant_id=eq.${tenantId}` },
        (payload) => {
          const rec = payload.new as SaleRecord
          if (localDateStr(new Date(rec.sold_at)) === selectedDate) setTodaySales(prev => [rec, ...prev])
        })
      .subscribe()
    return () => { supabase.removeChannel(channel) }
  }, [tenantId, selectedDate])

  async function loadMenu(tid: string) {
    const { data } = await supabase.from("menu_items").select("*").eq("tenant_id", tid).eq("active", true).order("category").order("name")
    setMenuItems(data ?? [])
  }

  async function loadSalesForDate(tid: string, date: string) {
    const start = new Date(date + "T00:00:00").toISOString()
    const end = new Date(date + "T23:59:59.999").toISOString()
    const [{ data: sales }, { data: orders }] = await Promise.all([
      supabase.from("sales_items").select("*").eq("tenant_id", tid).gte("sold_at", start).lte("sold_at", end).order("sold_at", { ascending: false }),
      supabase.from("orders").select("id,customer_phone,items,created_at,order_type").eq("tenant_id", tid).eq("status", "completed").gte("created_at", start).lte("created_at", end).order("created_at", { ascending: false }),
    ])
    setTodaySales(sales ?? [])
    setCompletedOrders((orders ?? []).map(o => ({ ...o, total: parseOrderTotal(o.items) })))
  }

  async function loadMonthActivity(tid: string, year: number, month: number) {
    const start = new Date(year, month, 1, 0, 0, 0).toISOString()
    const end = new Date(year, month + 1, 0, 23, 59, 59, 999).toISOString()
    const lastDay = new Date(year, month + 1, 0).getDate()
    const startDate = `${year}-${String(month + 1).padStart(2, "0")}-01`
    const endDate = `${year}-${String(month + 1).padStart(2, "0")}-${String(lastDay).padStart(2, "0")}`
    const [{ data: orders }, { data: calls }, { data: enquiries }, { data: reservations }] = await Promise.all([
      supabase.from("orders").select("id,customer_phone,items,created_at,order_type").eq("tenant_id", tid).eq("status", "completed").gte("created_at", start).lte("created_at", end),
      supabase.from("calls").select("id,from_number,duration,summary,created_at").eq("tenant_id", tid).gte("created_at", start).lte("created_at", end),
      supabase.from("enquiries").select("id,customer_name,customer_phone,inquiry_type,status,created_at").eq("tenant_id", tid).gte("created_at", start).lte("created_at", end),
      supabase.from("reservations").select("id,customer_name,customer_phone,party_size,date,time,status").eq("tenant_id", tid).gte("date", startDate).lte("date", endDate).neq("status", "cancelled"),
    ])
    setMonthOrders((orders ?? []).map(o => ({ ...o, total: parseOrderTotal(o.items) })))
    setMonthCalls(calls ?? [])
    setMonthEnquiries(enquiries ?? [])
    setMonthReservations(reservations ?? [])
  }

  async function addMenuItem() {
    if (!newItem.name || !tenantId) return
    setSavingItem(true)
    const { data, error } = await supabase.from("menu_items").insert({ tenant_id: tenantId, name: newItem.name, category: newItem.category, description: newItem.description || null, price: parseFloat(newItem.price) || 0, batch_size: parseInt(newItem.batch_size) || 30, prep_time_minutes: parseInt(newItem.prep_time_minutes) || 20, active: true }).select().single()
    if (error) { alert("Save failed: " + error.message); setSavingItem(false); return }
    if (data) setMenuItems(prev => [...prev, data])
    setNewItem({ name: "", category: "Protein", price: "", batch_size: "30", prep_time_minutes: "20", description: "" })
    setCustomCategory(false); setShowAddItem(false); setSavingItem(false)
  }

  async function toggleSoldOut(item: MenuItem) {
    if (!tenantId) return
    const newVal = !item.sold_out
    await supabase.from("menu_items").update({ sold_out: newVal }).eq("id", item.id)
    setMenuItems(prev => prev.map(m => m.id === item.id ? { ...m, sold_out: newVal } : m))
  }

  async function deleteMenuItem(id: string) {
    await supabase.from("menu_items").update({ active: false }).eq("id", id)
    setMenuItems(prev => prev.filter(m => m.id !== id))
  }

  async function sendMonthlyReport() {
    if (!tenantId) return
    setSendingReport(true)
    try {
      const { data: { session } } = await supabase.auth.getSession()
      await fetch("/api/cron/monthly-report", {
        method: "POST",
        headers: { "Content-Type": "application/json", Authorization: `Bearer ${session?.access_token ?? ""}` },
        body: JSON.stringify({ tenantId, year: calYear, month: calMonth }),
      })
      alert("Monthly report sent via SMS!")
    } catch { alert("Failed to send report") }
    setSendingReport(false)
  }

  // Aggregations for selected date
  const orderRevenue = completedOrders.reduce((s, o) => s + o.total, 0)
  const manualRevenue = todaySales.reduce((s, r) => s + r.price * r.quantity, 0)
  const totalRevenue = orderRevenue + manualRevenue

  const salesByItem: Record<string, { name: string; category: string; count: number; revenue: number }> = {}
  todaySales.forEach(s => {
    if (!salesByItem[s.item_name]) salesByItem[s.item_name] = { name: s.item_name, category: s.category, count: 0, revenue: 0 }
    salesByItem[s.item_name].count += s.quantity
    salesByItem[s.item_name].revenue += s.price * s.quantity
  })
  const sortedItems = Object.values(salesByItem).sort((a, b) => b.count - a.count)

  // Combined item totals across both completed orders and manual taps
  const allItemsSold: Record<string, { name: string; qty: number; revenue: number }> = {}
  completedOrders.forEach(o => {
    const raw = o.items?.[0]?.raw || o.items?.[0]?.confirmation || ""
    const re = /(\d+)x\s+([^($\n]+?)\s*\(\$?([\d.]+)\)/g
    let match
    while ((match = re.exec(raw)) !== null) {
      const name = match[2].trim()
      const qty = parseInt(match[1])
      const lineTotal = parseFloat(match[3])
      if (!allItemsSold[name]) allItemsSold[name] = { name, qty: 0, revenue: 0 }
      allItemsSold[name].qty += qty
      allItemsSold[name].revenue += lineTotal
    }
  })
  todaySales.forEach(s => {
    const name = s.item_name
    if (!allItemsSold[name]) allItemsSold[name] = { name, qty: 0, revenue: 0 }
    allItemsSold[name].qty += s.quantity
    allItemsSold[name].revenue += s.price * s.quantity
  })
  const soldSummary = Object.values(allItemsSold).sort((a, b) => b.qty - a.qty)
  const lastHour = todaySales.filter(s => new Date(s.sold_at).getTime() > Date.now() - 3600000)

  function getBatchAlert(item: MenuItem) {
    const sold = salesByItem[item.name]?.count ?? 0
    if (sold === 0) return null
    const openHour = 9
    const hoursOpen = Math.max(0.5, (new Date().getHours() - openHour))
    const velocity = sold / hoursOpen
    if (velocity <= 0) return null
    const soldInCurrentBatch = sold % item.batch_size
    const remaining = item.batch_size - soldInCurrentBatch
    const hoursUntilOut = remaining / velocity
    const prepStart = new Date(Date.now() + (hoursUntilOut * 60 - item.prep_time_minutes) * 60000)
    const isUrgent = hoursUntilOut < 1.5
    const h = prepStart.getHours(); const m = prepStart.getMinutes()
    const timeStr = `${h > 12 ? h - 12 : h || 12}:${String(m).padStart(2, "0")} ${h >= 12 ? "PM" : "AM"}`
    return { velocity: Math.round(velocity * 10) / 10, hoursUntilOut: Math.round(hoursUntilOut * 10) / 10, prepDeadline: timeStr, isUrgent }
  }

  // Calendar helpers
  const calMonthName = new Date(calYear, calMonth).toLocaleString("en-US", { month: "long", year: "numeric" })
  const firstDayOfMonth = new Date(calYear, calMonth, 1).getDay()
  const daysInMonth = new Date(calYear, calMonth + 1, 0).getDate()

  const dayRevenue: Record<string, number> = {}
  const dayOrders: Record<string, number> = {}
  monthOrders.forEach(o => {
    const d = localDateStr(new Date(o.created_at))
    dayRevenue[d] = (dayRevenue[d] ?? 0) + o.total
    dayOrders[d] = (dayOrders[d] ?? 0) + 1
  })

  const dayCalls: Record<string, number> = {}
  monthCalls.forEach(c => { const d = localDateStr(new Date(c.created_at)); dayCalls[d] = (dayCalls[d] ?? 0) + 1 })

  const dayEnquiries: Record<string, number> = {}
  monthEnquiries.forEach(e => { const d = localDateStr(new Date(e.created_at)); dayEnquiries[d] = (dayEnquiries[d] ?? 0) + 1 })

  const dayReservations: Record<string, number> = {}
  monthReservations.forEach(r => { dayReservations[r.date] = (dayReservations[r.date] ?? 0) + 1 })

  const monthRevenue = Object.values(dayRevenue).reduce((s, v) => s + v, 0)
  const monthOrderCount = monthOrders.length

  const inp: React.CSSProperties = { width: "100%", background: "var(--c-raised)", border: "1px solid var(--c-border)", borderRadius: 6, padding: "8px 10px", color: "var(--c-text)", fontSize: 13, outline: "none", boxSizing: "border-box" }

  if (loading) return <div style={{ padding: 40, color: "var(--c-dim)", fontSize: 14 }}>Loading...</div>

  const isToday = selectedDate === today()
  const dateLabel = isToday ? "Today" : new Date(selectedDate + "T12:00:00").toLocaleDateString("en-US", { weekday: "short", month: "short", day: "numeric" })

  return (
    <div style={{ padding: 24, maxWidth: 900, margin: "0 auto" }}>
      <div style={{ marginBottom: 20 }}>
        <h1 style={{ fontSize: 22, fontWeight: 700, color: "var(--c-text)", margin: 0 }}>Sales</h1>
        <p style={{ color: "var(--c-dim)", fontSize: 13, marginTop: 4 }}>Live tracking · Calendar · Monthly reports</p>
      </div>

      {/* Tabs */}
      <div style={{ display: "flex", gap: 0, marginBottom: 24, borderBottom: "1px solid var(--c-subtle)" }}>
        {([["live", "Live Dashboard"], ["menu", "Menu Setup"], ["calendar", "Monthly Calendar"], ["eod", "EOD Report"]] as const).map(([t, label]) => (
          <button key={t} onClick={() => setTab(t)} style={{ background: "none", border: "none", borderBottom: tab === t ? `2px solid ${ACCENT}` : "2px solid transparent", color: tab === t ? "var(--c-text)" : "var(--c-dim)", fontSize: 14, fontWeight: tab === t ? 600 : 400, cursor: "pointer", padding: "10px 18px", marginBottom: -1 }}>{label}</button>
        ))}
      </div>

      {/*  LIVE TAB  */}
      {tab === "live" && (
        <div>
          {/* Date picker */}
          <div style={{ display: "flex", alignItems: "center", gap: 10, marginBottom: 20 }}>
            <button onClick={() => { const d = new Date(selectedDate + "T12:00:00"); d.setDate(d.getDate() - 1); setSelectedDate(d.toISOString().split("T")[0]) }}
              style={{ background: "var(--c-raised)", border: "1px solid var(--c-border)", borderRadius: 8, width: 34, height: 34, color: "var(--c-muted)", cursor: "pointer", display: "flex", alignItems: "center", justifyContent: "center" }}>
              <ChevronLeft size={16} />
            </button>
            <input type="date" value={selectedDate} onChange={e => setSelectedDate(e.target.value)} max={today()}
              style={{ background: "var(--c-raised)", border: "1px solid var(--c-border)", borderRadius: 8, padding: "8px 12px", color: "var(--c-text)", fontSize: 13, outline: "none" }} />
            <button onClick={() => { if (selectedDate >= today()) return; const d = new Date(selectedDate + "T12:00:00"); d.setDate(d.getDate() + 1); setSelectedDate(d.toISOString().split("T")[0]) }}
              style={{ background: "var(--c-raised)", border: "1px solid var(--c-border)", borderRadius: 8, width: 34, height: 34, color: selectedDate >= today() ? "var(--c-faint)" : "var(--c-muted)", cursor: selectedDate >= today() ? "not-allowed" : "pointer", display: "flex", alignItems: "center", justifyContent: "center" }}>
              <ChevronRight size={16} />
            </button>
            {!isToday && (
              <button onClick={() => setSelectedDate(today())} style={{ background: "none", border: "1px solid var(--c-border)", borderRadius: 8, padding: "8px 14px", color: "var(--c-muted)", fontSize: 12, cursor: "pointer" }}>Back to Today</button>
            )}
          </div>

          {/* Stats */}
          <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(150px, 1fr))", gap: 12, marginBottom: 20 }}>
            {[
              { label: `${dateLabel} Revenue`, value: `$${totalRevenue.toFixed(2)}`, color: "#50c8a0", Icon: DollarSign },
              { label: "Orders Completed", value: completedOrders.length, color: ACCENT, Icon: ShoppingBag },
              { label: "Manual Sales", value: `${todaySales.length} entries`, color: "#f5a623", Icon: Zap },
              { label: "Avg / Order", value: completedOrders.length ? `$${(orderRevenue / completedOrders.length).toFixed(2)}` : "$0", color: "#4a9edd", Icon: BarChart2 },
            ].map(s => (
              <div key={s.label} style={{ background: "var(--c-surface)", border: "1px solid var(--c-subtle)", borderRadius: 10, padding: "14px 16px" }}>
                <div style={{ marginBottom: 8 }}><s.Icon size={16} color={s.color} strokeWidth={1.8} /></div>
                <div style={{ fontSize: 22, fontWeight: 700, color: s.color }}>{s.value}</div>
                <div style={{ fontSize: 11, color: "var(--c-faint)", marginTop: 2 }}>{s.label}</div>
              </div>
            ))}
          </div>

          {/* Completed Orders for this date */}
          {completedOrders.length > 0 && (
            <div style={{ background: "var(--c-surface)", border: "1px solid var(--c-subtle)", borderRadius: 12, padding: 20, marginBottom: 18 }}>
              <div style={{ fontSize: 11, fontWeight: 700, color: "var(--c-dim)", letterSpacing: 1, marginBottom: 12 }}>COMPLETED ORDERS — {dateLabel.toUpperCase()}</div>
              <div style={{ display: "flex", flexDirection: "column", gap: 8 }}>
                {completedOrders.map(o => {
                  const raw = o.items?.[0]?.raw || ""
                  const time = new Date(o.created_at).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" })
                  return (
                    <div key={o.id} style={{ display: "flex", alignItems: "center", gap: 12, background: "var(--c-raised)", borderRadius: 8, padding: "10px 14px" }}>
                      <div style={{ flex: 1 }}>
                        <div style={{ fontSize: 12, color: "var(--c-muted)" }}>{o.customer_phone} · {time}</div>
                        <div style={{ fontSize: 13, color: "var(--c-muted)", marginTop: 2, lineHeight: 1.4 }}>{raw.length > 80 ? raw.slice(0, 80) + "…" : raw}</div>
                      </div>
                      <div style={{ fontSize: 15, fontWeight: 700, color: o.total > 0 ? "#50c8a0" : "var(--c-faint)", flexShrink: 0 }}>{o.total > 0 ? `$${o.total.toFixed(2)}` : "—"}</div>
                      <button onClick={async () => {
                        if (!confirm("Remove this order from revenue?")) return
                        await supabase.from("orders").delete().eq("id", o.id)
                        setCompletedOrders(prev => prev.filter(x => x.id !== o.id))
                      }} style={{ background: "none", border: "none", cursor: "pointer", color: "var(--c-faint)", padding: "4px 6px", borderRadius: 4, flexShrink: 0, fontSize: 16, lineHeight: 1 }} title="Remove from revenue">
                        <Trash2 size={14} />
                      </button>
                    </div>
                  )
                })}
              </div>
            </div>
          )}

          {completedOrders.length === 0 && todaySales.length === 0 && (
            <div style={{ textAlign: "center", padding: "32px 24px", color: "var(--c-dim)", background: "var(--c-surface)", borderRadius: 12, marginBottom: 18 }}>
              No sales recorded for {dateLabel}
            </div>
          )}

          {/* Items sold so far today — combined orders + manual */}
          {soldSummary.length > 0 && (
            <div style={{ background: "var(--c-surface)", border: "1px solid var(--c-subtle)", borderRadius: 12, padding: 20, marginBottom: 18 }}>
              <div style={{ fontSize: 11, fontWeight: 700, color: "var(--c-dim)", letterSpacing: 1, marginBottom: 14 }}>ITEMS SOLD SO FAR</div>
              <div style={{ display: "flex", flexDirection: "column", gap: 8 }}>
                {soldSummary.map(item => (
                  <div key={item.name} style={{ display: "flex", alignItems: "center", justifyContent: "space-between", background: "var(--c-raised)", borderRadius: 8, padding: "10px 14px" }}>
                    <div style={{ display: "flex", alignItems: "center", gap: 10 }}>
                      <div style={{ background: ACCENT_BG, color: "#fff", fontWeight: 800, fontSize: 13, borderRadius: 6, minWidth: 32, textAlign: "center", padding: "3px 8px" }}>{item.qty}</div>
                      <span style={{ color: "var(--c-text)", fontSize: 13, fontWeight: 500 }}>{item.name}</span>
                    </div>
                    <span style={{ color: "#50c8a0", fontSize: 13, fontWeight: 600 }}>${item.revenue.toFixed(2)}</span>
                  </div>
                ))}
              </div>
            </div>
          )}

          {/* Sold out board — always visible when menu has items */}
          {menuItems.length > 0 && (
            <div style={{ background: "var(--c-surface)", border: "1px solid var(--c-subtle)", borderRadius: 12, padding: 20, marginBottom: 18 }}>
              <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", marginBottom: 12 }}>
                <div style={{ fontSize: 11, fontWeight: 700, color: "var(--c-dim)", letterSpacing: 1 }}>86 / SOLD OUT</div>
                {menuItems.some(m => m.sold_out) && (
                  <div style={{ fontSize: 11, color: ACCENT, fontWeight: 600 }}>{menuItems.filter(m => m.sold_out).length} item{menuItems.filter(m => m.sold_out).length !== 1 ? "s" : ""} sold out</div>
                )}
              </div>
              <div style={{ fontSize: 11, color: "var(--c-faint)", marginBottom: 12 }}>Tap to mark sold out — stays off menu until you tap again to restore</div>
              <div style={{ display: "flex", flexWrap: "wrap", gap: 8 }}>
                {menuItems.map(item => (
                  <button key={item.id} onClick={() => toggleSoldOut(item)}
                    style={{ background: item.sold_out ? "#2a0808" : "var(--c-raised)", border: `1px solid ${item.sold_out ? ACCENT : "var(--c-border)"}`, borderRadius: 8, padding: "10px 16px", cursor: "pointer", color: item.sold_out ? "#e05555" : "var(--c-text)", fontSize: 13, fontWeight: 500, transition: "all 0.15s", textDecoration: item.sold_out ? "line-through" : "none", opacity: item.sold_out ? 0.8 : 1 }}>
                    {item.name}
                    {item.sold_out && <span style={{ fontSize: 11, marginLeft: 6, textDecoration: "none", display: "inline-block" }}>× SOLD OUT</span>}
                  </button>
                ))}
              </div>
            </div>
          )}

          {/* Batch timing — only for today */}
          {isToday && menuItems.filter(i => salesByItem[i.name]).length > 0 && (
            <div style={{ background: "var(--c-surface)", border: "1px solid var(--c-subtle)", borderRadius: 12, padding: 20, marginBottom: 18 }}>
              <div style={{ fontSize: 11, fontWeight: 700, color: "var(--c-dim)", letterSpacing: 1, marginBottom: 12 }}>BATCH TIMING</div>
              <div style={{ display: "flex", flexDirection: "column", gap: 8 }}>
                {menuItems.filter(i => salesByItem[i.name]).map(item => {
                  const alert = getBatchAlert(item)
                  if (!alert) return null
                  return (
                    <div key={item.id} style={{ display: "flex", alignItems: "center", justifyContent: "space-between", background: alert.isUrgent ? "#e0555510" : "var(--c-raised)", border: `1px solid ${alert.isUrgent ? ACCENT : "var(--c-subtle)"}`, borderRadius: 8, padding: "12px 16px" }}>
                      <div>
                        <div style={{ color: "var(--c-text)", fontSize: 14, fontWeight: 600, display: "flex", alignItems: "center", gap: 6 }}>
                          {alert.isUrgent && <AlertTriangle size={14} color={ACCENT} />}{item.name}
                        </div>
                        <div style={{ color: "var(--c-dim)", fontSize: 12, marginTop: 2 }}>{salesByItem[item.name].count} sold · {alert.velocity}/hr · batch {item.batch_size}</div>
                      </div>
                      <div style={{ textAlign: "right" }}>
                        <div style={{ color: alert.isUrgent ? ACCENT : "#50c8a0", fontWeight: 700, fontSize: 14 }}>Start by {alert.prepDeadline}</div>
                        <div style={{ color: "var(--c-dim)", fontSize: 12 }}>~{alert.hoursUntilOut}hr left</div>
                      </div>
                    </div>
                  )
                })}
              </div>
            </div>
          )}

          {/* Top items movement (manual sales) */}
          {sortedItems.length > 0 && (
            <div style={{ background: "var(--c-surface)", border: "1px solid var(--c-subtle)", borderRadius: 12, padding: 20 }}>
              <div style={{ fontSize: 11, fontWeight: 700, color: "var(--c-dim)", letterSpacing: 1, marginBottom: 14 }}>MANUAL SALES MOVEMENT</div>
              <div style={{ display: "flex", flexDirection: "column", gap: 10 }}>
                {sortedItems.map((item, i) => (
                  <div key={item.name} style={{ display: "flex", alignItems: "center", gap: 12 }}>
                    <div style={{ width: 22, height: 22, borderRadius: 4, flexShrink: 0, background: "var(--c-subtle)", border: "1px solid var(--c-border)", display: "flex", alignItems: "center", justifyContent: "center", fontSize: 10, fontWeight: 700, color: "var(--c-dim)" }}>{i + 1}</div>
                    <div style={{ flex: 1 }}>
                      <div style={{ display: "flex", justifyContent: "space-between", marginBottom: 4 }}>
                        <span style={{ color: "var(--c-text)", fontSize: 13, fontWeight: 500 }}>{item.name}</span>
                        <span style={{ color: "#50c8a0", fontSize: 13 }}>${item.revenue.toFixed(2)}</span>
                      </div>
                      <div style={{ height: 3, background: "var(--c-subtle)", borderRadius: 2 }}>
                        <div style={{ height: 3, background: ACCENT, borderRadius: 2, width: `${Math.min(100, (item.count / (sortedItems[0]?.count || 1)) * 100)}%`, transition: "width 0.5s" }} />
                      </div>
                    </div>
                    <div style={{ color: "var(--c-dim)", fontSize: 12, width: 52, textAlign: "right" }}>{item.count} sold</div>
                  </div>
                ))}
              </div>
            </div>
          )}
        </div>
      )}

      {/*  MENU SETUP TAB  */}
      {tab === "menu" && (
        <div>
          <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: 16 }}>
            <div style={{ color: "var(--c-dim)", fontSize: 13 }}>{menuItems.length} items · Used for batch timing and quick-sale buttons</div>
            <button onClick={() => setShowAddItem(v => !v)} style={{ background: ACCENT_BG, border: "none", borderRadius: 8, padding: "9px 16px", color: "#fff", fontSize: 13, fontWeight: 600, cursor: "pointer", display: "flex", alignItems: "center", gap: 6 }}>
              <Plus size={14} /> Add Item
            </button>
          </div>

          {showAddItem && (
            <div style={{ background: "var(--c-surface)", border: `1px solid ${ACCENT}40`, borderRadius: 12, padding: 20, marginBottom: 18 }}>
              <div style={{ fontSize: 14, fontWeight: 600, color: "var(--c-text)", marginBottom: 14 }}>New Menu Item</div>
              <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 10, marginBottom: 14 }}>
                <div><div style={{ fontSize: 11, color: "var(--c-dim)", marginBottom: 4 }}>Item Name *</div><input value={newItem.name} onChange={e => setNewItem(p => ({ ...p, name: e.target.value }))} placeholder="e.g. Chicken Bowl" style={inp} /></div>
                <div>
                  <div style={{ fontSize: 11, color: "var(--c-dim)", marginBottom: 4 }}>Category</div>
                  {customCategory ? (
                    <div style={{ display: "flex", gap: 6 }}>
                      <input autoFocus placeholder="e.g. Biryani" value={newItem.category} style={{ ...inp, flex: 1 }} onChange={e => setNewItem(p => ({ ...p, category: e.target.value }))} />
                      <button type="button" onClick={() => { setCustomCategory(false); setNewItem(p => ({ ...p, category: "Protein" })) }} style={{ background: "var(--c-raised)", border: "1px solid var(--c-border)", borderRadius: 6, padding: "8px 10px", color: "var(--c-muted)", fontSize: 12, cursor: "pointer" }}>×</button>
                    </div>
                  ) : (
                    <select value={newItem.category} onChange={e => { if (e.target.value === "Custom...") { setCustomCategory(true); setNewItem(p => ({ ...p, category: "" })) } else setNewItem(p => ({ ...p, category: e.target.value })) }} style={inp}>
                      {CATEGORIES.map(c => <option key={c}>{c}</option>)}
                    </select>
                  )}
                </div>
                <div><div style={{ fontSize: 11, color: "var(--c-dim)", marginBottom: 4 }}>Price ($)</div><input type="number" value={newItem.price} onChange={e => setNewItem(p => ({ ...p, price: e.target.value }))} placeholder="12.99" style={inp} /></div>
                <div><div style={{ fontSize: 11, color: "var(--c-dim)", marginBottom: 4 }}>Batch Size (portions)</div><input type="number" value={newItem.batch_size} onChange={e => setNewItem(p => ({ ...p, batch_size: e.target.value }))} placeholder="30" style={inp} /></div>
                <div><div style={{ fontSize: 11, color: "var(--c-dim)", marginBottom: 4 }}>Prep Time (minutes)</div><input type="number" value={newItem.prep_time_minutes} onChange={e => setNewItem(p => ({ ...p, prep_time_minutes: e.target.value }))} placeholder="20" style={inp} /></div>
              </div>
              <div style={{ marginBottom: 14 }}>
                <div style={{ fontSize: 11, color: "var(--c-dim)", marginBottom: 4 }}>Description <span style={{ color: "var(--c-faint)" }}>(optional)</span></div>
                <textarea value={newItem.description} onChange={e => setNewItem(p => ({ ...p, description: e.target.value }))} placeholder="e.g. Basmati rice with spiced lamb" rows={2} style={{ ...inp, resize: "none", lineHeight: 1.5 }} />
              </div>
              <div style={{ display: "flex", gap: 8 }}>
                <button onClick={addMenuItem} disabled={savingItem || !newItem.name} style={{ flex: 1, background: ACCENT_BG, border: "none", borderRadius: 8, padding: "10px 0", color: "#fff", fontSize: 13, fontWeight: 600, cursor: "pointer", opacity: !newItem.name ? 0.5 : 1 }}>{savingItem ? "Saving..." : "Save Item"}</button>
                <button onClick={() => setShowAddItem(false)} style={{ background: "var(--c-raised)", border: "1px solid var(--c-border)", borderRadius: 8, padding: "10px 16px", color: "var(--c-muted)", fontSize: 13, cursor: "pointer" }}>Cancel</button>
              </div>
            </div>
          )}

          {[...new Set(menuItems.map(m => m.category))].sort().map(cat => {
            const items = menuItems.filter(m => m.category === cat)
            if (!items.length) return null
            return (
              <div key={cat} style={{ marginBottom: 20 }}>
                <div style={{ fontSize: 11, fontWeight: 700, color: "var(--c-faint)", letterSpacing: 1, marginBottom: 8 }}>{cat.toUpperCase()}</div>
                <div style={{ display: "flex", flexDirection: "column", gap: 6 }}>
                  {items.map(item => (
                    <div key={item.id} style={{ display: "flex", alignItems: "center", gap: 12, background: "var(--c-surface)", border: "1px solid var(--c-subtle)", borderRadius: 8, padding: "12px 16px" }}>
                      <div style={{ flex: 1 }}>
                        <div><span style={{ color: "var(--c-text)", fontSize: 14, fontWeight: 500 }}>{item.name}</span><span style={{ color: "#50c8a0", fontSize: 13, marginLeft: 10 }}>${item.price.toFixed(2)}</span></div>
                        {item.description && <div style={{ color: "var(--c-dim)", fontSize: 12, marginTop: 2 }}>{item.description}</div>}
                      </div>
                      <div style={{ color: "var(--c-faint)", fontSize: 12 }}>Batch {item.batch_size} · {item.prep_time_minutes}min prep</div>
                      <button onClick={() => deleteMenuItem(item.id)} style={{ background: "none", border: "none", color: "var(--c-faint)", cursor: "pointer", padding: 4, display: "flex" }}><Trash2 size={14} /></button>
                    </div>
                  ))}
                </div>
              </div>
            )
          })}

          {menuItems.length === 0 && !showAddItem && (
            <div style={{ textAlign: "center", padding: "48px 24px", color: "var(--c-dim)", fontSize: 13 }}>No items yet. Click "Add Item" to get started.</div>
          )}
        </div>
      )}

      {/*  CALENDAR TAB  */}
      {tab === "calendar" && (
        <div>
          {/* Month header */}
          <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", marginBottom: 20 }}>
            <button onClick={() => { let m = calMonth - 1, y = calYear; if (m < 0) { m = 11; y-- } setCalMonth(m); setCalYear(y); setCalDaySelected(null) }}
              style={{ background: "var(--c-raised)", border: "1px solid var(--c-border)", borderRadius: 8, width: 36, height: 36, color: "var(--c-muted)", cursor: "pointer", display: "flex", alignItems: "center", justifyContent: "center" }}>
              <ChevronLeft size={16} />
            </button>
            <div style={{ textAlign: "center" }}>
              <div style={{ fontSize: 18, fontWeight: 700, color: "var(--c-text)" }}>{calMonthName}</div>
              <div style={{ fontSize: 11, color: "var(--c-dim)", marginTop: 3, display: "flex", gap: 10, justifyContent: "center", flexWrap: "wrap" }}>
                <span style={{ color: "#50c8a0" }}>${monthRevenue.toFixed(2)} · {monthOrderCount} orders</span>
                {monthCalls.length > 0 && <span style={{ color: "#4a9edd" }}>{monthCalls.length} calls</span>}
                {monthEnquiries.length > 0 && <span style={{ color: "#f5a623" }}>{monthEnquiries.length} enquiries</span>}
                {monthReservations.length > 0 && <span style={{ color: "#b060e0" }}>{monthReservations.length} reservations</span>}
              </div>
            </div>
            <button onClick={() => { let m = calMonth + 1, y = calYear; if (m > 11) { m = 0; y++ } setCalMonth(m); setCalYear(y); setCalDaySelected(null) }}
              style={{ background: "var(--c-raised)", border: "1px solid var(--c-border)", borderRadius: 8, width: 36, height: 36, color: "var(--c-muted)", cursor: "pointer", display: "flex", alignItems: "center", justifyContent: "center" }}>
              <ChevronRight size={16} />
            </button>
          </div>

          {/* Calendar grid */}
          <div style={{ background: "var(--c-surface)", border: "1px solid var(--c-subtle)", borderRadius: 12, padding: 16, marginBottom: 16 }}>
            <div style={{ display: "grid", gridTemplateColumns: "repeat(7, 1fr)", gap: 2, marginBottom: 8 }}>
              {["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"].map(d => (
                <div key={d} style={{ textAlign: "center", fontSize: 10, fontWeight: 700, color: "var(--c-faint)", padding: "4px 0" }}>{d}</div>
              ))}
            </div>
            <div style={{ display: "grid", gridTemplateColumns: "repeat(7, 1fr)", gap: 2 }}>
              {Array.from({ length: firstDayOfMonth }).map((_, i) => <div key={`e${i}`} />)}
              {Array.from({ length: daysInMonth }).map((_, i) => {
                const dayNum = i + 1
                const dateStr = `${calYear}-${String(calMonth + 1).padStart(2, "0")}-${String(dayNum).padStart(2, "0")}`
                const rev = dayRevenue[dateStr] ?? 0
                const cnt = dayOrders[dateStr] ?? 0
                const calls = dayCalls[dateStr] ?? 0
                const enqs = dayEnquiries[dateStr] ?? 0
                const rsvs = dayReservations[dateStr] ?? 0
                const hasAny = rev > 0 || calls > 0 || enqs > 0 || rsvs > 0
                const isSelected = calDaySelected === dateStr
                const isT = dateStr === today()
                return (
                  <button key={dayNum} onClick={() => setCalDaySelected(isSelected ? null : dateStr)}
                    style={{ background: isSelected ? ACCENT_BG : hasAny ? "#0a0d14" : "var(--c-raised)", border: `1px solid ${isSelected ? ACCENT : isT ? "var(--c-faint)" : "var(--c-subtle)"}`, borderRadius: 8, padding: "6px 3px", cursor: "pointer", textAlign: "center", minHeight: 60 }}>
                    <div style={{ fontSize: 12, fontWeight: isT ? 800 : 500, color: isT ? "var(--c-text)" : "var(--c-muted)", marginBottom: 3 }}>{dayNum}</div>
                    {rev > 0 && <div style={{ fontSize: 10, color: "#50c8a0", fontWeight: 700 }}>${rev >= 1000 ? (rev / 1000).toFixed(1) + "k" : rev.toFixed(0)}</div>}
                    <div style={{ display: "flex", justifyContent: "center", gap: 2, marginTop: 3, flexWrap: "wrap" }}>
                      {cnt > 0 && <div style={{ width: 5, height: 5, borderRadius: "50%", background: "#50c8a0" }} title={`${cnt} orders`} />}
                      {calls > 0 && <div style={{ width: 5, height: 5, borderRadius: "50%", background: "#4a9edd" }} title={`${calls} calls`} />}
                      {enqs > 0 && <div style={{ width: 5, height: 5, borderRadius: "50%", background: "#f5a623" }} title={`${enqs} enquiries`} />}
                      {rsvs > 0 && <div style={{ width: 5, height: 5, borderRadius: "50%", background: "#b060e0" }} title={`${rsvs} reservations`} />}
                      {!hasAny && <div style={{ fontSize: 9, color: "var(--c-faint)" }}>—</div>}
                    </div>
                  </button>
                )
              })}
            </div>
          </div>

          {/* Legend */}
          <div style={{ display: "flex", gap: 14, marginBottom: 12, flexWrap: "wrap" }}>
            {[["#50c8a0","Orders"],["#4a9edd","Calls"],["#f5a623","Enquiries"],["#b060e0","Reservations"]].map(([color, label]) => (
              <div key={label} style={{ display: "flex", alignItems: "center", gap: 5, fontSize: 11, color: "var(--c-faint)" }}>
                <div style={{ width: 7, height: 7, borderRadius: "50%", background: color }} />
                {label}
              </div>
            ))}
          </div>

          {/* Selected day — all activity */}
          {calDaySelected && (() => {
            const dayLabel = new Date(calDaySelected + "T12:00:00").toLocaleDateString("en-US", { weekday: "long", month: "long", day: "numeric" })
            const dayOrdersList = monthOrders.filter(o => localDateStr(new Date(o.created_at)) === calDaySelected)
            const dayCallsList = monthCalls.filter(c => localDateStr(new Date(c.created_at)) === calDaySelected)
            const dayEnqsList = monthEnquiries.filter(e => localDateStr(new Date(e.created_at)) === calDaySelected)
            const dayRsvsList = monthReservations.filter(r => r.date === calDaySelected)
            const nothing = dayOrdersList.length + dayCallsList.length + dayEnqsList.length + dayRsvsList.length === 0
            return (
              <div style={{ background: "var(--c-surface)", border: "1px solid var(--c-subtle)", borderRadius: 12, padding: 20, marginBottom: 16 }}>
                <div style={{ fontSize: 14, fontWeight: 700, color: "var(--c-text)", marginBottom: 16, display: "flex", alignItems: "center", gap: 10 }}>
                  {dayLabel}
                  {dayRevenue[calDaySelected] ? <span style={{ color: "#50c8a0", fontSize: 13 }}>${dayRevenue[calDaySelected].toFixed(2)}</span> : ""}
                </div>

                {nothing && <div style={{ color: "var(--c-faint)", fontSize: 13 }}>No activity recorded</div>}

                {/* Orders */}
                {dayOrdersList.length > 0 && (
                  <div style={{ marginBottom: 16 }}>
                    <div style={{ fontSize: 10, fontWeight: 700, color: "#50c8a0", letterSpacing: 1, marginBottom: 8 }}> ORDERS ({dayOrdersList.length})</div>
                    <div style={{ display: "flex", flexDirection: "column", gap: 6 }}>
                      {dayOrdersList.map(o => (
                        <div key={o.id} style={{ display: "flex", alignItems: "center", gap: 10, background: "var(--c-raised)", borderRadius: 8, padding: "10px 12px" }}>
                          <div style={{ flex: 1 }}>
                            <div style={{ fontSize: 12, color: "var(--c-muted)" }}>{o.customer_phone} · {new Date(o.created_at).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" })}</div>
                            <div style={{ fontSize: 12, color: "var(--c-dim)", marginTop: 2 }}>{(o.items?.[0]?.raw || "").slice(0, 80)}</div>
                          </div>
                          <div style={{ fontSize: 14, fontWeight: 700, color: o.total > 0 ? "#50c8a0" : "var(--c-faint)", flexShrink: 0 }}>{o.total > 0 ? `$${o.total.toFixed(2)}` : "—"}</div>
                        </div>
                      ))}
                    </div>
                  </div>
                )}

                {/* Calls */}
                {dayCallsList.length > 0 && (
                  <div style={{ marginBottom: 16 }}>
                    <div style={{ fontSize: 10, fontWeight: 700, color: "#4a9edd", letterSpacing: 1, marginBottom: 8 }}> CALLS ({dayCallsList.length})</div>
                    <div style={{ display: "flex", flexDirection: "column", gap: 6 }}>
                      {dayCallsList.map(c => (
                        <div key={c.id} style={{ background: "var(--c-raised)", borderRadius: 8, padding: "10px 12px" }}>
                          <div style={{ display: "flex", justifyContent: "space-between" }}>
                            <div style={{ fontSize: 12, color: "var(--c-muted)" }}>{c.from_number} · {new Date(c.created_at).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" })}</div>
                            <div style={{ fontSize: 11, color: "var(--c-faint)" }}>{c.duration ? `${Math.round(c.duration / 60)}m` : ""}</div>
                          </div>
                          {c.summary && <div style={{ fontSize: 12, color: "var(--c-dim)", marginTop: 3, lineHeight: 1.4 }}>{c.summary.slice(0, 100)}</div>}
                        </div>
                      ))}
                    </div>
                  </div>
                )}

                {/* Enquiries */}
                {dayEnqsList.length > 0 && (
                  <div style={{ marginBottom: 16 }}>
                    <div style={{ fontSize: 10, fontWeight: 700, color: "#f5a623", letterSpacing: 1, marginBottom: 8 }}> ENQUIRIES ({dayEnqsList.length})</div>
                    <div style={{ display: "flex", flexDirection: "column", gap: 6 }}>
                      {dayEnqsList.map(e => (
                        <div key={e.id} style={{ background: "var(--c-raised)", borderRadius: 8, padding: "10px 12px" }}>
                          <div style={{ display: "flex", justifyContent: "space-between" }}>
                            <div style={{ fontSize: 12, color: "var(--c-muted)" }}>{e.customer_name || e.customer_phone} · {new Date(e.created_at).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" })}</div>
                            <div style={{ fontSize: 11, color: "#f5a623", fontWeight: 600, textTransform: "capitalize" }}>{e.inquiry_type}</div>
                          </div>
                          <div style={{ fontSize: 11, color: e.status === "resolved" ? "#50c8a0" : e.status === "contacted" ? "#4a9edd" : "var(--c-faint)", marginTop: 2 }}>{e.status}</div>
                        </div>
                      ))}
                    </div>
                  </div>
                )}

                {/* Reservations */}
                {dayRsvsList.length > 0 && (
                  <div>
                    <div style={{ fontSize: 10, fontWeight: 700, color: "#b060e0", letterSpacing: 1, marginBottom: 8 }}> RESERVATIONS ({dayRsvsList.length})</div>
                    <div style={{ display: "flex", flexDirection: "column", gap: 6 }}>
                      {dayRsvsList.map(r => (
                        <div key={r.id} style={{ background: "var(--c-raised)", borderRadius: 8, padding: "10px 12px" }}>
                          <div style={{ display: "flex", justifyContent: "space-between" }}>
                            <div style={{ fontSize: 12, color: "var(--c-muted)" }}>{r.customer_name} · {r.time}</div>
                            <div style={{ fontSize: 11, color: "#b060e0", fontWeight: 600 }}>{r.party_size} guests</div>
                          </div>
                          <div style={{ fontSize: 11, color: "var(--c-faint)", marginTop: 2, textTransform: "capitalize" }}>{r.status}</div>
                        </div>
                      ))}
                    </div>
                  </div>
                )}
              </div>
            )
          })()}

          {/* Monthly summary + send report */}
          <div style={{ background: "var(--c-surface)", border: "1px solid var(--c-subtle)", borderRadius: 12, padding: 20 }}>
            <div style={{ fontSize: 11, fontWeight: 700, color: "var(--c-dim)", letterSpacing: 1, marginBottom: 14 }}>MONTH SUMMARY</div>
            {[
              { label: "Total Revenue", value: `$${monthRevenue.toFixed(2)}` },
              { label: "Total Orders", value: monthOrderCount },
              { label: "Avg / Order", value: monthOrderCount ? `$${(monthRevenue / monthOrderCount).toFixed(2)}` : "—" },
              { label: "Days with Sales", value: Object.keys(dayRevenue).length },
              { label: "Best Day Revenue", value: Object.values(dayRevenue).length ? `$${Math.max(...Object.values(dayRevenue)).toFixed(2)}` : "—" },
            ].map(row => (
              <div key={row.label} style={{ display: "flex", justifyContent: "space-between", paddingBottom: 10, marginBottom: 10, borderBottom: "1px solid var(--c-raised)" }}>
                <span style={{ color: "var(--c-dim)", fontSize: 13 }}>{row.label}</span>
                <span style={{ color: "var(--c-text)", fontSize: 13, fontWeight: 600 }}>{row.value}</span>
              </div>
            ))}
            <button onClick={sendMonthlyReport} disabled={sendingReport || monthOrderCount === 0}
              style={{ marginTop: 4, width: "100%", background: monthOrderCount > 0 ? ACCENT_BG : "var(--c-raised)", border: "none", borderRadius: 10, padding: "12px 0", color: monthOrderCount > 0 ? "#fff" : "var(--c-faint)", fontSize: 14, fontWeight: 700, cursor: monthOrderCount > 0 ? "pointer" : "not-allowed", display: "flex", alignItems: "center", justifyContent: "center", gap: 8, opacity: sendingReport ? 0.7 : 1 }}>
              <Mail size={15} /> {sendingReport ? "Sending…" : "Send Monthly Report via SMS"}
            </button>
          </div>
        </div>
      )}

      {/*  EOD REPORT TAB  */}
      {tab === "eod" && (
        <EODReport tenantId={tenantId} selectedDate={selectedDate} onDateChange={setSelectedDate}
          todaySales={todaySales} completedOrders={completedOrders} sortedItems={sortedItems} totalRevenue={totalRevenue} />
      )}
    </div>
  )
}

function EODReport({ tenantId, selectedDate, onDateChange, todaySales, completedOrders, sortedItems, totalRevenue }: {
  tenantId: string; selectedDate: string; onDateChange: (d: string) => void
  todaySales: any[]; completedOrders: any[]; sortedItems: any[]; totalRevenue: number
}) {
  const [projected, setProjected] = useState<number | null>(null)
  const [eodLoading, setEodLoading] = useState(true)
  const [wasteToday, setWasteToday] = useState<any[]>([])
  const [staffToday, setStaffToday] = useState<any[]>([])

  useEffect(() => {
    if (!tenantId) return
    setEodLoading(true)
    const weeksBack = [7, 14, 21, 28].map(n => {
      const d = new Date(selectedDate + "T12:00:00"); d.setDate(d.getDate() - n)
      return d.toISOString().split("T")[0]
    })
    Promise.all([
      ...weeksBack.map(date =>
        supabase.from("orders").select("items,status").eq("tenant_id", tenantId).eq("status", "completed").gte("created_at", new Date(date + "T00:00:00").toISOString()).lte("created_at", new Date(date + "T23:59:59.999").toISOString())
      ),
      supabase.from("waste_log").select("item_name,quantity,unit,reason").eq("tenant_id", tenantId).eq("date", selectedDate),
      supabase.from("crew_timecards").select("staff_name,clock_in,clock_out,duration_mins").eq("tenant_id", tenantId).gte("clock_in", new Date(selectedDate + "T00:00:00").toISOString()).lte("clock_in", new Date(selectedDate + "T23:59:59.999").toISOString()),
    ]).then(results => {
      const salesResults = results.slice(0, 4) as any[]
      const wasteResult = results[4] as any
      const staffResult = results[5] as any
      const totals = salesResults.map(({ data }: any) => (data ?? []).reduce((s: number, r: any) => s + parseOrderTotal(r.items), 0)).filter((t: number) => t > 0)
      if (totals.length > 0) setProjected(Math.round(totals.reduce((a: number, b: number) => a + b, 0) / totals.length))
      setWasteToday(wasteResult.data ?? [])
      setStaffToday(staffResult.data ?? [])
      setEodLoading(false)
    })
  }, [tenantId, selectedDate])

  function parseOrderTotal(items: any[]): number {
    if (!items?.length) return 0
    const conf = items[0]?.confirmation || items[0]?.raw || ""
    const m = conf.match(/Total:\s*\$?([\d.]+)/i)
    if (m) return parseFloat(m[1])
    let total = 0
    const re = /(\d+)x\s+[^($]+\(\$?([\d.]+)\)/g
    let match
    while ((match = re.exec(conf)) !== null) total += parseFloat(match[2])
    return total
  }

  const byCategory: Record<string, { count: number; revenue: number }> = {}
  completedOrders.forEach(o => {
    const raw = o.items?.[0]?.raw || ""
    const re = /(\d+)x\s+([^($\n]+?)\s*\(\$?([\d.]+)\)/g
    let match
    while ((match = re.exec(raw)) !== null) {
      const cat = "Food"
      if (!byCategory[cat]) byCategory[cat] = { count: 0, revenue: 0 }
      byCategory[cat].count += parseInt(match[1])
      byCategory[cat].revenue += parseFloat(match[3])
    }
  })

  const totalOrders = completedOrders.length
  const diff = projected !== null ? totalRevenue - projected : null
  const diffPct = projected ? Math.round((diff! / projected) * 100) : null
  const isToday = selectedDate === localDateStr(new Date())
  const dateLabel = isToday ? new Date().toLocaleDateString("en-US", { weekday: "long", month: "long", day: "numeric", year: "numeric" }) : new Date(selectedDate + "T12:00:00").toLocaleDateString("en-US", { weekday: "long", month: "long", day: "numeric", year: "numeric" })

  return (
    <div>
      {/* Date nav */}
      <div style={{ display: "flex", alignItems: "center", gap: 10, marginBottom: 20 }}>
        <button onClick={() => { const d = new Date(selectedDate + "T12:00:00"); d.setDate(d.getDate() - 1); onDateChange(d.toISOString().split("T")[0]) }}
          style={{ background: "var(--c-raised)", border: "1px solid var(--c-border)", borderRadius: 8, width: 34, height: 34, color: "var(--c-muted)", cursor: "pointer", display: "flex", alignItems: "center", justifyContent: "center" }}>
          <ChevronLeft size={16} />
        </button>
        <input type="date" value={selectedDate} onChange={e => onDateChange(e.target.value)} max={new Date().toISOString().split("T")[0]}
          style={{ background: "var(--c-raised)", border: "1px solid var(--c-border)", borderRadius: 8, padding: "8px 12px", color: "var(--c-text)", fontSize: 13, outline: "none" }} />
        <button onClick={() => { if (selectedDate >= new Date().toISOString().split("T")[0]) return; const d = new Date(selectedDate + "T12:00:00"); d.setDate(d.getDate() + 1); onDateChange(d.toISOString().split("T")[0]) }}
          style={{ background: "var(--c-raised)", border: "1px solid var(--c-border)", borderRadius: 8, width: 34, height: 34, color: "var(--c-muted)", cursor: "pointer", display: "flex", alignItems: "center", justifyContent: "center" }}>
          <ChevronRight size={16} />
        </button>
      </div>

      <div style={{ fontSize: 14, color: "var(--c-dim)", marginBottom: 20 }}>{dateLabel}</div>

      <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 12, marginBottom: 18 }}>
        <div style={{ background: "var(--c-surface)", border: "1px solid var(--c-subtle)", borderRadius: 12, padding: 20 }}>
          <div style={{ fontSize: 11, color: "var(--c-dim)", marginBottom: 6 }}>ACTUAL REVENUE</div>
          <div style={{ fontSize: 30, fontWeight: 700, color: "#50c8a0" }}>${totalRevenue.toFixed(2)}</div>
          <div style={{ fontSize: 12, color: "var(--c-faint)", marginTop: 4 }}>{totalOrders} orders completed</div>
        </div>
        <div style={{ background: "var(--c-surface)", border: "1px solid var(--c-subtle)", borderRadius: 12, padding: 20 }}>
          <div style={{ fontSize: 11, color: "var(--c-dim)", marginBottom: 6 }}>PROJECTED (same day avg)</div>
          <div style={{ fontSize: 30, fontWeight: 700, color: "#4a9edd" }}>{eodLoading ? "..." : projected ? `$${projected}` : "No history yet"}</div>
          {diff !== null && projected !== null && (
            <div style={{ fontSize: 12, color: diff >= 0 ? "#50c8a0" : "#e05555", marginTop: 4, fontWeight: 600 }}>
              {diff >= 0 ? "" : ""} ${Math.abs(diff).toFixed(2)} ({diffPct}% {diff >= 0 ? "above" : "below"} avg)
            </div>
          )}
        </div>
      </div>

      <div style={{ background: "var(--c-surface)", border: "1px solid var(--c-subtle)", borderRadius: 12, padding: 20, marginBottom: 14 }}>
        <div style={{ fontSize: 11, fontWeight: 700, color: "var(--c-dim)", letterSpacing: 1, marginBottom: 14 }}>DAY SUMMARY</div>
        {[
          { label: "Total Revenue", value: `$${totalRevenue.toFixed(2)}` },
          { label: "Orders Completed", value: totalOrders },
          { label: "Avg Revenue / Order", value: totalOrders ? `$${(totalRevenue / totalOrders).toFixed(2)}` : "N/A" },
          { label: "Top Selling Item", value: sortedItems[0] ? `${sortedItems[0].name} (${sortedItems[0].count} sold)` : "N/A" },
        ].map(row => (
          <div key={row.label} style={{ display: "flex", justifyContent: "space-between", paddingBottom: 10, marginBottom: 10, borderBottom: "1px solid var(--c-raised)" }}>
            <span style={{ color: "var(--c-dim)", fontSize: 13 }}>{row.label}</span>
            <span style={{ color: "var(--c-text)", fontSize: 13, fontWeight: 500 }}>{row.value}</span>
          </div>
        ))}
      </div>

      {wasteToday.length > 0 && (
        <div style={{ background: "var(--c-surface)", border: "1px solid var(--c-subtle)", borderRadius: 12, padding: 20, marginBottom: 14 }}>
          <div style={{ fontSize: 11, fontWeight: 700, color: "var(--c-dim)", letterSpacing: 1, marginBottom: 14 }}>WASTE</div>
          {wasteToday.map((w: any, i: number) => (
            <div key={i} style={{ display: "flex", justifyContent: "space-between", paddingBottom: 8, marginBottom: 8, borderBottom: "1px solid var(--c-raised)" }}>
              <span style={{ color: "var(--c-text)", fontSize: 13 }}>{w.item_name}</span>
              <span style={{ color: "#e05555", fontSize: 13 }}>{w.quantity} {w.unit}{w.reason ? ` · ${w.reason}` : ""}</span>
            </div>
          ))}
        </div>
      )}

      {staffToday.length > 0 && (
        <div style={{ background: "var(--c-surface)", border: "1px solid var(--c-subtle)", borderRadius: 12, padding: 20 }}>
          <div style={{ fontSize: 11, fontWeight: 700, color: "var(--c-dim)", letterSpacing: 1, marginBottom: 14 }}>STAFF</div>
          {staffToday.map((tc: any, i: number) => {
            const mins = tc.duration_mins ?? (tc.clock_out ? Math.round((new Date(tc.clock_out).getTime() - new Date(tc.clock_in).getTime()) / 60000) : Math.round((Date.now() - new Date(tc.clock_in).getTime()) / 60000))
            return (
              <div key={i} style={{ display: "flex", justifyContent: "space-between", paddingBottom: 8, marginBottom: 8, borderBottom: "1px solid var(--c-raised)" }}>
                <span style={{ color: "var(--c-text)", fontSize: 13 }}>{tc.staff_name || "Staff"}</span>
                <span style={{ color: "var(--c-muted)", fontSize: 13 }}>{(mins / 60).toFixed(1)}h {!tc.clock_out && <span style={{ color: "#50c8a0", fontSize: 11 }}>· active</span>}</span>
              </div>
            )
          })}
        </div>
      )}
    </div>
  )
}
