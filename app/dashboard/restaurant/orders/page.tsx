"use client"

import { useEffect, useState } from "react"
import { supabase } from "@/lib/supabase"
import { ChevronLeft, ChevronRight } from "lucide-react"

const ACCENT = "#e05555"
const ACCENT_BG = "#800000"

function localDateStr(d: Date) {
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`
}
function getTodayStr() { return localDateStr(new Date()) }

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

interface Order {
  id: string; customer_phone: string; restaurant_name: string
  items: { raw: string; confirmation: string }[]; status: string; created_at: string
  order_number?: number; order_type?: string; delivery_address?: string | null
}

const statusColor: Record<string, string> = {
  new: "#e05555", confirmed: "#e07030", ready: "#8060e0", completed: "#50c8a0"
}

function playAlert() {
  try {
    const ctx = new AudioContext()
    const o = ctx.createOscillator()
    const g = ctx.createGain()
    o.connect(g); g.connect(ctx.destination)
    o.frequency.setValueAtTime(880, ctx.currentTime)
    o.frequency.setValueAtTime(660, ctx.currentTime + 0.15)
    o.frequency.setValueAtTime(880, ctx.currentTime + 0.3)
    g.gain.setValueAtTime(0.3, ctx.currentTime)
    g.gain.exponentialRampToValueAtTime(0.001, ctx.currentTime + 0.6)
    o.start(ctx.currentTime); o.stop(ctx.currentTime + 0.6)
  } catch {}
}

function truncateConfirmation(text: string): string {
  if (!text) return ""
  // If it starts with a digit pattern like "1x", don't truncate
  if (/^\d/.test(text)) return text
  if (text.length > 80) return text.slice(0, 80) + "..."
  return text
}

function Spinner() {
  return (
    <span style={{
      display: "inline-block", width: 12, height: 12,
      border: "2px solid rgba(255,255,255,0.3)",
      borderTopColor: "#fff", borderRadius: "50%",
      animation: "spin 0.6s linear infinite", marginRight: 6,
      verticalAlign: "middle"
    }} />
  )
}

interface MenuItem { id: string; name: string; category: string; price: number }

export default function RestaurantOrders() {
  const [orders, setOrders] = useState<Order[]>([])
  const [tenantId, setTenantId] = useState<string | null>(null)
  const [filter, setFilter] = useState("active")
  const [showAdd, setShowAdd] = useState(false)
  const [customerPhone, setCustomerPhone] = useState("")
  const [customerName, setCustomerName] = useState("")
  const [menuItems, setMenuItems] = useState<MenuItem[]>([])
  const [selected, setSelected] = useState<Record<string, number>>({})
  const [menuSearch, setMenuSearch] = useState("")
  const [orderType, setOrderType] = useState("dine-in")
  const [deliveryAddress, setDeliveryAddress] = useState("")
  const [restaurantName, setRestaurantName] = useState("Restaurant")
  const [updating, setUpdating] = useState<string | null>(null)
  const [updateError, setUpdateError] = useState<string | null>(null)
  const [addError, setAddError] = useState<string | null>(null)
  const [mapsAddress, setMapsAddress] = useState<string | null>(null)
  // Calendar view
  const [view, setView] = useState<"orders" | "calendar">("orders")
  const now = new Date()
  const [calYear, setCalYear] = useState(now.getFullYear())
  const [calMonth, setCalMonth] = useState(now.getMonth())
  const [calDaySelected, setCalDaySelected] = useState<string | null>(null)
  const [monthOrders2, setMonthOrders2] = useState<any[]>([])
  const [monthCalls, setMonthCalls] = useState<any[]>([])
  const [monthEnquiries, setMonthEnquiries] = useState<any[]>([])
  const [monthReservations, setMonthReservations] = useState<any[]>([])

  function changeQty(id: string, delta: number) {
    setSelected(prev => {
      const next = { ...prev }
      const cur = next[id] ?? 0
      const newQty = cur + delta
      if (newQty <= 0) delete next[id]; else next[id] = newQty
      return next
    })
  }

  function buildOrderString() {
    return Object.entries(selected).map(([id, qty]) => {
      const item = menuItems.find(m => m.id === id)
      if (!item) return ""
      return `${qty}x ${item.name} ($${(item.price * qty).toFixed(2)})`
    }).filter(Boolean).join(", ")
  }

  function buildTotal() {
    return Object.entries(selected).reduce((sum, [id, qty]) => {
      const item = menuItems.find(m => m.id === id)
      return sum + (item ? item.price * qty : 0)
    }, 0)
  }

  async function addManualOrder(e: React.FormEvent) {
    e.preventDefault()
    if (!Object.keys(selected).length) return
    setAddError(null)
    const orderStr = buildOrderString()
    const total = buildTotal()
    const confirmation = `${orderStr} — Total: $${total.toFixed(2)}`
    const label = customerName ? `${customerName}${customerPhone ? ` · ${customerPhone}` : ""}` : (customerPhone || "Walk-in")
    const { error } = await supabase.from("orders").insert([{
      customer_phone: label,
      restaurant_name: restaurantName,
      restaurant_phone: "",
      items: [{ raw: orderStr, confirmation }],
      status: "new",
      order_type: orderType,
      delivery_address: orderType === "delivery" ? deliveryAddress || null : null,
      ...(tenantId ? { tenant_id: tenantId } : {}),
    }])
    if (error) { setAddError("Failed to add order: " + error.message); return }
    setCustomerPhone(""); setCustomerName(""); setSelected({}); setMenuSearch(""); setOrderType("dine-in"); setDeliveryAddress(""); setShowAdd(false)
  }

  useEffect(() => {
    let channel: ReturnType<typeof supabase.channel> | null = null
    let mounted = true

    supabase.auth.getUser().then(async ({ data: { user } }) => {
      if (!user || !mounted) return
      const { data: profile } = await supabase.from("profiles").select("tenant_id").eq("id", user.id).single()
      const tid = profile?.tenant_id ?? null
      setTenantId(tid)

      if (tid) {
        supabase.from("menu_items").select("id,name,category,price").eq("tenant_id", tid).eq("active", true).not("sold_out", "eq", true).order("category").order("name")
          .then(({ data }) => setMenuItems(data ?? []))
        supabase.from("tenants").select("name").eq("id", tid).maybeSingle()
          .then(({ data }) => { if (data?.name) setRestaurantName(data.name) })
      }

      if (!tid) return
      supabase.from("orders").select("*").eq("tenant_id", tid).order("created_at", { ascending: false }).limit(100)
        .then(({ data }) => setOrders(data ?? []))

      channel = supabase.channel("orders-realtime-" + (tid ?? "anon"))
        .on("postgres_changes", { event: "INSERT", schema: "public", table: "orders" }, (payload) => {
          const newOrder = payload.new as any
          if (tid && newOrder.tenant_id === tid) {
            setOrders(prev => [newOrder as Order, ...prev])
            playAlert()
            supabase.auth.getUser().then(({ data }) => {
              if (data.user) fetch("/api/push/notify", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ userId: data.user.id, title: "New Order", body: `Order #${newOrder.order_number ?? "incoming"} just came in`, tag: "new-order" }) })
            })
          }
        })
        .on("postgres_changes", { event: "UPDATE", schema: "public", table: "orders" }, (payload) => {
          setOrders(prev => prev.map(o => o.id === payload.new.id ? payload.new as Order : o))
        })
        .subscribe()
    })

    return () => { mounted = false; if (channel) supabase.removeChannel(channel) }
  }, [])

  useEffect(() => {
    if (!tenantId || view !== "calendar") return
    loadMonthActivity(tenantId, calYear, calMonth)
  }, [tenantId, view, calYear, calMonth])

  async function loadMonthActivity(tid: string, year: number, month: number) {
    const start = new Date(year, month, 1, 0, 0, 0).toISOString()
    const end = new Date(year, month + 1, 0, 23, 59, 59, 999).toISOString()
    const lastDay = new Date(year, month + 1, 0).getDate()
    const startDate = `${year}-${String(month + 1).padStart(2, "0")}-01`
    const endDate = `${year}-${String(month + 1).padStart(2, "0")}-${String(lastDay).padStart(2, "0")}`
    const [{ data: ord }, { data: calls }, { data: enqs }, { data: rsvs }] = await Promise.all([
      supabase.from("orders").select("id,customer_phone,items,created_at,order_type").eq("tenant_id", tid).eq("status", "completed").gte("created_at", start).lte("created_at", end),
      supabase.from("calls").select("id,from_number,duration,summary,created_at").eq("tenant_id", tid).gte("created_at", start).lte("created_at", end),
      supabase.from("enquiries").select("id,customer_name,customer_phone,inquiry_type,status,created_at").eq("tenant_id", tid).gte("created_at", start).lte("created_at", end),
      supabase.from("reservations").select("id,customer_name,customer_phone,party_size,date,time,status").eq("tenant_id", tid).gte("date", startDate).lte("date", endDate).neq("status", "cancelled"),
    ])
    setMonthOrders2((ord ?? []).map((o: any) => ({ ...o, total: parseOrderTotal(o.items) })))
    setMonthCalls(calls ?? [])
    setMonthEnquiries(enqs ?? [])
    setMonthReservations(rsvs ?? [])
  }

  async function updateStatus(id: string, status: string) {
    const prevOrders = orders
    // Optimistic update
    setOrders(prev => prev.map(o => o.id === id ? { ...o, status } : o))
    setUpdating(id)
    setUpdateError(null)
    try {
      const { data: { session } } = await supabase.auth.getSession()
      const res = await fetch("/api/orders/update-status", {
        method: "POST",
        headers: { "Content-Type": "application/json", "Authorization": `Bearer ${session?.access_token ?? ""}` },
        body: JSON.stringify({ orderId: id, status }),
      })
      if (!res.ok) {
        const err = await res.json().catch(() => ({ error: "Update failed" }))
        throw new Error(err.error ?? "Update failed")
      }
    } catch (err: any) {
      // Revert on error
      setOrders(prevOrders)
      setUpdateError(err.message ?? "Failed to update order")
    } finally {
      setUpdating(null)
    }
  }

  // Filter out NO_ORDER items
  const visibleOrders = orders.filter(o => {
    const conf = o.items?.[0]?.confirmation ?? ""
    return !conf.startsWith("NO_ORDER")
  })

  const todayStr = new Date().toLocaleDateString("en-CA") // YYYY-MM-DD in local time

  const filtered = filter === "active"
    ? visibleOrders.filter(o => ["new", "confirmed", "ready"].includes(o.status))
    : filter === "completed"
    ? visibleOrders.filter(o => o.status === "completed" && new Date(o.created_at).toLocaleDateString("en-CA") === todayStr)
    : visibleOrders

  const newCount = visibleOrders.filter(o => o.status === "new").length

  return (
    <div style={{ padding: 32 }}>
      <style>{`@keyframes spin { to { transform: rotate(360deg) } }`}</style>

      {/* Maps app chooser */}
      {mapsAddress && (
        <div onClick={() => setMapsAddress(null)} style={{ position: "fixed", inset: 0, background: "rgba(0,0,0,0.7)", zIndex: 1000, display: "flex", alignItems: "flex-end", justifyContent: "center", padding: 16 }}>
          <div onClick={e => e.stopPropagation()} style={{ background: "var(--c-raised)", border: "1px solid var(--c-border)", borderRadius: 20, padding: 20, width: "100%", maxWidth: 420 }}>
            <div style={{ fontSize: 13, color: "var(--c-dim)", marginBottom: 16, textAlign: "center" }}> {mapsAddress}</div>
            <div style={{ display: "flex", flexDirection: "column", gap: 8 }}>
              {[
                { label: "Apple Maps", url: `https://maps.apple.com/?q=${encodeURIComponent(mapsAddress)}` },
                { label: "Google Maps", url: `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(mapsAddress)}` },
                { label: "Waze", url: `https://waze.com/ul?q=${encodeURIComponent(mapsAddress)}&navigate=yes` },
              ].map(app => (
                <a key={app.label} href={app.url} target="_blank" rel="noopener noreferrer"
                  onClick={() => setMapsAddress(null)}
                  style={{ display: "block", textAlign: "center", padding: "14px", background: "var(--c-subtle)", border: "1px solid var(--c-border)", borderRadius: 12, color: "var(--c-text)", fontSize: 15, fontWeight: 700, textDecoration: "none" }}>
                  {app.label}
                </a>
              ))}
              <button onClick={() => setMapsAddress(null)} style={{ background: "none", border: "1px solid var(--c-border)", borderRadius: 12, padding: 14, color: "var(--c-dim)", fontSize: 14, cursor: "pointer", marginTop: 4 }}>Cancel</button>
            </div>
          </div>
        </div>
      )}
      <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: 28, flexWrap: "wrap", gap: 12 }}>
        <div>
          <h1 style={{ fontSize: 24, fontWeight: 800, marginBottom: 4 }}>Orders</h1>
          <p style={{ color: "var(--c-dim)", fontSize: 14 }}>Real-time order management</p>
        </div>
        <div style={{ display: "flex", gap: 10, alignItems: "center", flexWrap: "wrap" }}>
          <div style={{ display: "flex", flexShrink: 0, background: "var(--c-raised)", border: "1px solid var(--c-border)", borderRadius: 10, overflow: "hidden" }}>
            <button onClick={() => setView("orders")} style={{ padding: "8px 16px", background: view === "orders" ? ACCENT_BG : "transparent", border: "none", color: view === "orders" ? "#fff" : "var(--c-dim)", fontSize: 13, fontWeight: 700, cursor: "pointer" }}>Live Orders</button>
            <button onClick={() => setView("calendar")} style={{ padding: "8px 16px", background: view === "calendar" ? ACCENT_BG : "transparent", border: "none", color: view === "calendar" ? "#fff" : "var(--c-dim)", fontSize: 13, fontWeight: 700, cursor: "pointer" }}>Calendar</button>
          </div>
          {view === "orders" && <button onClick={() => setShowAdd(!showAdd)} style={{ background: "#800000", border: "none", borderRadius: 10, padding: "10px 20px", color: "#fff", fontSize: 14, fontWeight: 700, cursor: "pointer" }}>+ Manual Order</button>}
          {newCount > 0 && view === "orders" && (
            <div style={{ background: "#e0555520", border: "1px solid #e05555", borderRadius: 10, padding: "8px 16px", color: "#e05555", fontWeight: 700, fontSize: 14 }}>
              {newCount} new order{newCount > 1 ? "s" : ""}
            </div>
          )}
        </div>
      </div>

      {updateError && (
        <div style={{ background: "#e0555520", border: "1px solid #e05555", borderRadius: 10, padding: "10px 16px", color: "#e05555", fontSize: 13, marginBottom: 16, display: "flex", justifyContent: "space-between", alignItems: "center" }}>
          <span>{updateError}</span>
          <button onClick={() => setUpdateError(null)} style={{ background: "none", border: "none", color: "#e05555", cursor: "pointer", fontSize: 16, lineHeight: 1 }}>x</button>
        </div>
      )}

      {showAdd && (
        <form onSubmit={addManualOrder} style={{ background: "var(--c-bg)", border: "1px solid #800000", borderRadius: 14, padding: 20, marginBottom: 20, display: "flex", flexDirection: "column", gap: 16 }}>
          {/* Customer info */}
          <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 12 }}>
            <div>
              <label style={{ color: "var(--c-muted)", fontSize: 12, fontWeight: 600, display: "block", marginBottom: 6 }}>Customer Name</label>
              <input style={{ background: "var(--c-raised)", border: "1px solid var(--c-border)", borderRadius: 8, padding: "10px 12px", color: "var(--c-text)", fontSize: 14, width: "100%", outline: "none", boxSizing: "border-box" }}
                placeholder="Optional" value={customerName} onChange={e => setCustomerName(e.target.value)} />
            </div>
            <div>
              <label style={{ color: "var(--c-muted)", fontSize: 12, fontWeight: 600, display: "block", marginBottom: 6 }}>Customer Phone</label>
              <input style={{ background: "var(--c-raised)", border: "1px solid var(--c-border)", borderRadius: 8, padding: "10px 12px", color: "var(--c-text)", fontSize: 14, width: "100%", outline: "none", boxSizing: "border-box" }}
                placeholder="Optional" type="tel" value={customerPhone} onChange={e => setCustomerPhone(e.target.value)} />
            </div>
          </div>

          {/* Order type */}
          <div>
            <label style={{ color: "var(--c-muted)", fontSize: 12, fontWeight: 600, display: "block", marginBottom: 8 }}>Order Type</label>
            <div style={{ display: "flex", gap: 8 }}>
              {["dine-in", "pickup", "delivery"].map(t => (
                <button key={t} type="button" onClick={() => setOrderType(t)}
                  style={{ flex: 1, padding: "8px 0", borderRadius: 8, border: `1px solid ${orderType === t ? "#800000" : "var(--c-border)"}`, background: orderType === t ? "#80000020" : "transparent", color: orderType === t ? "#fff" : "var(--c-dim)", fontSize: 13, fontWeight: 700, cursor: "pointer", textTransform: "capitalize" }}>
                  {t}
                </button>
              ))}
            </div>
          </div>

          {orderType === "delivery" && (
            <div>
              <label style={{ color: "var(--c-muted)", fontSize: 12, fontWeight: 600, display: "block", marginBottom: 6 }}>Delivery Address</label>
              <input style={{ background: "var(--c-raised)", border: "1px solid var(--c-border)", borderRadius: 8, padding: "10px 12px", color: "var(--c-text)", fontSize: 14, width: "100%", outline: "none", boxSizing: "border-box" as const }}
                placeholder="Enter full delivery address" value={deliveryAddress} onChange={e => setDeliveryAddress(e.target.value)} />
            </div>
          )}

          {/* Menu picker */}
          <div>
            <label style={{ color: "var(--c-muted)", fontSize: 12, fontWeight: 600, display: "block", marginBottom: 8 }}>Select Items</label>
            <input style={{ background: "var(--c-raised)", border: "1px solid var(--c-border)", borderRadius: 8, padding: "8px 12px", color: "var(--c-text)", fontSize: 13, width: "100%", outline: "none", boxSizing: "border-box", marginBottom: 12 }}
              placeholder="Search menu..." value={menuSearch} onChange={e => setMenuSearch(e.target.value)} />

            {Object.entries(
              menuItems
                .filter(m => !menuSearch || m.name.toLowerCase().includes(menuSearch.toLowerCase()) || m.category.toLowerCase().includes(menuSearch.toLowerCase()))
                .reduce((acc, item) => { (acc[item.category] = acc[item.category] ?? []).push(item); return acc }, {} as Record<string, MenuItem[]>)
            ).map(([cat, items]) => (
              <div key={cat} style={{ marginBottom: 12 }}>
                <div style={{ fontSize: 10, color: "var(--c-dim)", fontWeight: 700, textTransform: "uppercase", letterSpacing: 0.5, marginBottom: 6 }}>{cat}</div>
                <div style={{ display: "flex", flexWrap: "wrap", gap: 8 }}>
                  {items.map(item => {
                    const qty = selected[item.id] ?? 0
                    return (
                      <div key={item.id} style={{ display: "flex", alignItems: "center", gap: 6, background: qty > 0 ? "#80000020" : "var(--c-raised)", border: `1px solid ${qty > 0 ? "#800000" : "var(--c-border)"}`, borderRadius: 10, padding: "6px 10px" }}>
                        <div>
                          <div style={{ fontSize: 13, fontWeight: 600, color: qty > 0 ? "var(--c-text)" : "var(--c-muted)" }}>{item.name}</div>
                          <div style={{ fontSize: 11, color: "#e05555" }}>${item.price.toFixed(2)}</div>
                        </div>
                        <div style={{ display: "flex", alignItems: "center", gap: 4, marginLeft: 6 }}>
                          {qty > 0 && (
                            <button type="button" onClick={() => changeQty(item.id, -1)}
                              style={{ width: 24, height: 24, borderRadius: "50%", background: "var(--c-faint)", border: "none", color: "var(--c-text)", fontSize: 14, cursor: "pointer", display: "flex", alignItems: "center", justifyContent: "center", lineHeight: 1 }}>−</button>
                          )}
                          {qty > 0 && <span style={{ fontSize: 13, fontWeight: 700, color: "var(--c-text)", minWidth: 16, textAlign: "center" }}>{qty}</span>}
                          <button type="button" onClick={() => changeQty(item.id, 1)}
                            style={{ width: 24, height: 24, borderRadius: "50%", background: "#800000", border: "none", color: "#fff", fontSize: 14, cursor: "pointer", display: "flex", alignItems: "center", justifyContent: "center", lineHeight: 1 }}>+</button>
                        </div>
                      </div>
                    )
                  })}
                </div>
              </div>
            ))}
          </div>

          {/* Order summary */}
          {Object.keys(selected).length > 0 && (
            <div style={{ background: "var(--c-raised)", border: "1px solid var(--c-border)", borderRadius: 10, padding: "12px 14px" }}>
              <div style={{ fontSize: 11, color: "var(--c-dim)", fontWeight: 700, textTransform: "uppercase", letterSpacing: 0.5, marginBottom: 6 }}>Order Summary</div>
              <div style={{ fontSize: 13, color: "#aaa", lineHeight: 1.7 }}>{buildOrderString()}</div>
              <div style={{ fontSize: 15, fontWeight: 800, color: "#50c8a0", marginTop: 8 }}>Total: ${buildTotal().toFixed(2)}</div>
            </div>
          )}

          {addError && <div style={{ color: "#f87171", fontSize: 13, padding: "8px 12px", background: "#1a0a0a", borderRadius: 8, border: "1px solid #4a1a1a" }}>{addError}</div>}
          <div style={{ display: "flex", gap: 10 }}>
            <button type="submit" disabled={!Object.keys(selected).length}
              style={{ background: Object.keys(selected).length ? "#800000" : "var(--c-faint)", border: "none", borderRadius: 8, padding: "10px 20px", color: "#fff", fontSize: 14, fontWeight: 700, cursor: Object.keys(selected).length ? "pointer" : "not-allowed" }}>
              Add Order
            </button>
            <button type="button" onClick={() => { setShowAdd(false); setSelected({}); setCustomerPhone(""); setCustomerName(""); setMenuSearch(""); setAddError(null) }}
              style={{ background: "var(--c-raised)", border: "1px solid var(--c-border)", borderRadius: 8, padding: "10px 20px", color: "var(--c-muted)", fontSize: 14, cursor: "pointer" }}>Cancel</button>
          </div>
        </form>
      )}

      {view === "calendar" && (() => {
        const calMonthName = new Date(calYear, calMonth).toLocaleString("en-US", { month: "long", year: "numeric" })
        const firstDay = new Date(calYear, calMonth, 1).getDay()
        const daysInMonth = new Date(calYear, calMonth + 1, 0).getDate()
        const dayRevenue: Record<string, number> = {}
        const dayOrderCount: Record<string, number> = {}
        monthOrders2.forEach((o: any) => {
          const d = localDateStr(new Date(o.created_at))
          dayRevenue[d] = (dayRevenue[d] ?? 0) + o.total
          dayOrderCount[d] = (dayOrderCount[d] ?? 0) + 1
        })
        const dayCalls: Record<string, number> = {}
        monthCalls.forEach(c => { const d = localDateStr(new Date(c.created_at)); dayCalls[d] = (dayCalls[d] ?? 0) + 1 })
        const dayEnqs: Record<string, number> = {}
        monthEnquiries.forEach(e => { const d = localDateStr(new Date(e.created_at)); dayEnqs[d] = (dayEnqs[d] ?? 0) + 1 })
        const dayRsvs: Record<string, number> = {}
        monthReservations.forEach(r => { dayRsvs[r.date] = (dayRsvs[r.date] ?? 0) + 1 })
        const monthRev = Object.values(dayRevenue).reduce((s, v) => s + v, 0)
        return (
          <div>
            {/* Month nav */}
            <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", marginBottom: 16 }}>
              <button onClick={() => { let m = calMonth - 1, y = calYear; if (m < 0) { m = 11; y-- } setCalMonth(m); setCalYear(y); setCalDaySelected(null) }}
                style={{ background: "var(--c-raised)", border: "1px solid var(--c-border)", borderRadius: 8, width: 36, height: 36, color: "var(--c-muted)", cursor: "pointer", display: "flex", alignItems: "center", justifyContent: "center" }}>
                <ChevronLeft size={16} />
              </button>
              <div style={{ textAlign: "center" }}>
                <div style={{ fontSize: 17, fontWeight: 700, color: "var(--c-text)" }}>{calMonthName}</div>
                <div style={{ fontSize: 11, marginTop: 4, display: "flex", gap: 10, justifyContent: "center", flexWrap: "wrap" }}>
                  <span style={{ color: "#50c8a0" }}>${monthRev.toFixed(2)} · {monthOrders2.length} orders</span>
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
            <div style={{ background: "var(--c-surface)", border: "1px solid var(--c-subtle)", borderRadius: 12, padding: 16, marginBottom: 12 }}>
              <div style={{ display: "grid", gridTemplateColumns: "repeat(7, 1fr)", gap: 2, marginBottom: 8 }}>
                {["Sun","Mon","Tue","Wed","Thu","Fri","Sat"].map(d => (
                  <div key={d} style={{ textAlign: "center", fontSize: 10, fontWeight: 700, color: "var(--c-faint)", padding: "4px 0" }}>{d}</div>
                ))}
              </div>
              <div style={{ display: "grid", gridTemplateColumns: "repeat(7, 1fr)", gap: 2 }}>
                {Array.from({ length: firstDay }).map((_, i) => <div key={`e${i}`} />)}
                {Array.from({ length: daysInMonth }).map((_, i) => {
                  const dayNum = i + 1
                  const ds = `${calYear}-${String(calMonth + 1).padStart(2, "0")}-${String(dayNum).padStart(2, "0")}`
                  const rev = dayRevenue[ds] ?? 0
                  const cnt = dayOrderCount[ds] ?? 0
                  const calls = dayCalls[ds] ?? 0
                  const enqs = dayEnqs[ds] ?? 0
                  const rsvs = dayRsvs[ds] ?? 0
                  const hasAny = rev > 0 || calls > 0 || enqs > 0 || rsvs > 0
                  const isSel = calDaySelected === ds
                  const isT = ds === getTodayStr()
                  return (
                    <button key={dayNum} onClick={() => setCalDaySelected(isSel ? null : ds)}
                      style={{ background: isSel ? ACCENT_BG : hasAny ? "#0a0d14" : "var(--c-raised)", border: `1px solid ${isSel ? ACCENT : isT ? "var(--c-faint)" : "var(--c-subtle)"}`, borderRadius: 8, padding: "6px 3px", cursor: "pointer", textAlign: "center", minHeight: 60 }}>
                      <div style={{ fontSize: 12, fontWeight: isT ? 800 : 500, color: isT ? "var(--c-text)" : "var(--c-muted)", marginBottom: 3 }}>{dayNum}</div>
                      {rev > 0 && <div style={{ fontSize: 10, color: "#50c8a0", fontWeight: 700 }}>${rev >= 1000 ? (rev / 1000).toFixed(1) + "k" : rev.toFixed(0)}</div>}
                      <div style={{ display: "flex", justifyContent: "center", gap: 2, marginTop: 3, flexWrap: "wrap" }}>
                        {cnt > 0 && <div style={{ width: 5, height: 5, borderRadius: "50%", background: "#50c8a0" }} />}
                        {calls > 0 && <div style={{ width: 5, height: 5, borderRadius: "50%", background: "#4a9edd" }} />}
                        {enqs > 0 && <div style={{ width: 5, height: 5, borderRadius: "50%", background: "#f5a623" }} />}
                        {rsvs > 0 && <div style={{ width: 5, height: 5, borderRadius: "50%", background: "#b060e0" }} />}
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
                  <div style={{ width: 7, height: 7, borderRadius: "50%", background: color }} />{label}
                </div>
              ))}
            </div>

            {/* Selected day */}
            {calDaySelected && (() => {
              const dayLabel = new Date(calDaySelected + "T12:00:00").toLocaleDateString("en-US", { weekday: "long", month: "long", day: "numeric" })
              const dOrders = monthOrders2.filter((o: any) => localDateStr(new Date(o.created_at)) === calDaySelected)
              const dCalls = monthCalls.filter(c => localDateStr(new Date(c.created_at)) === calDaySelected)
              const dEnqs = monthEnquiries.filter(e => localDateStr(new Date(e.created_at)) === calDaySelected)
              const dRsvs = monthReservations.filter(r => r.date === calDaySelected)
              const nothing = dOrders.length + dCalls.length + dEnqs.length + dRsvs.length === 0
              return (
                <div style={{ background: "var(--c-surface)", border: "1px solid var(--c-subtle)", borderRadius: 12, padding: 20 }}>
                  <div style={{ fontSize: 14, fontWeight: 700, color: "var(--c-text)", marginBottom: 16, display: "flex", gap: 10, alignItems: "center" }}>
                    {dayLabel}
                    {dayRevenue[calDaySelected] ? <span style={{ color: "#50c8a0", fontSize: 13 }}>${dayRevenue[calDaySelected].toFixed(2)}</span> : ""}
                  </div>
                  {nothing && <div style={{ color: "var(--c-faint)", fontSize: 13 }}>No activity</div>}
                  {dOrders.length > 0 && (
                    <div style={{ marginBottom: 14 }}>
                      <div style={{ fontSize: 10, fontWeight: 700, color: "#50c8a0", letterSpacing: 1, marginBottom: 8 }}> ORDERS ({dOrders.length})</div>
                      {dOrders.map((o: any) => (
                        <div key={o.id} style={{ display: "flex", alignItems: "center", gap: 10, background: "var(--c-raised)", borderRadius: 8, padding: "10px 12px", marginBottom: 6 }}>
                          <div style={{ flex: 1 }}>
                            <div style={{ fontSize: 12, color: "var(--c-muted)" }}>{o.customer_phone} · {new Date(o.created_at).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" })}</div>
                            <div style={{ fontSize: 12, color: "var(--c-dim)", marginTop: 2 }}>{(o.items?.[0]?.raw || "").slice(0, 80)}</div>
                          </div>
                          <div style={{ fontSize: 14, fontWeight: 700, color: o.total > 0 ? "#50c8a0" : "var(--c-faint)", flexShrink: 0 }}>{o.total > 0 ? `$${o.total.toFixed(2)}` : "—"}</div>
                        </div>
                      ))}
                    </div>
                  )}
                  {dCalls.length > 0 && (
                    <div style={{ marginBottom: 14 }}>
                      <div style={{ fontSize: 10, fontWeight: 700, color: "#4a9edd", letterSpacing: 1, marginBottom: 8 }}> CALLS ({dCalls.length})</div>
                      {dCalls.map((c: any) => (
                        <div key={c.id} style={{ background: "var(--c-raised)", borderRadius: 8, padding: "10px 12px", marginBottom: 6 }}>
                          <div style={{ display: "flex", justifyContent: "space-between" }}>
                            <div style={{ fontSize: 12, color: "var(--c-muted)" }}>{c.from_number} · {new Date(c.created_at).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" })}</div>
                            <div style={{ fontSize: 11, color: "var(--c-faint)" }}>{c.duration ? `${Math.round(c.duration / 60)}m` : ""}</div>
                          </div>
                          {c.summary && <div style={{ fontSize: 12, color: "var(--c-dim)", marginTop: 3 }}>{c.summary.slice(0, 100)}</div>}
                        </div>
                      ))}
                    </div>
                  )}
                  {dEnqs.length > 0 && (
                    <div style={{ marginBottom: 14 }}>
                      <div style={{ fontSize: 10, fontWeight: 700, color: "#f5a623", letterSpacing: 1, marginBottom: 8 }}> ENQUIRIES ({dEnqs.length})</div>
                      {dEnqs.map((e: any) => (
                        <div key={e.id} style={{ background: "var(--c-raised)", borderRadius: 8, padding: "10px 12px", marginBottom: 6 }}>
                          <div style={{ display: "flex", justifyContent: "space-between" }}>
                            <div style={{ fontSize: 12, color: "var(--c-muted)" }}>{e.customer_name || e.customer_phone} · {new Date(e.created_at).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" })}</div>
                            <div style={{ fontSize: 11, color: "#f5a623", fontWeight: 600, textTransform: "capitalize" }}>{e.inquiry_type}</div>
                          </div>
                          <div style={{ fontSize: 11, color: e.status === "resolved" ? "#50c8a0" : e.status === "contacted" ? "#4a9edd" : "var(--c-faint)", marginTop: 2 }}>{e.status}</div>
                        </div>
                      ))}
                    </div>
                  )}
                  {dRsvs.length > 0 && (
                    <div>
                      <div style={{ fontSize: 10, fontWeight: 700, color: "#b060e0", letterSpacing: 1, marginBottom: 8 }}> RESERVATIONS ({dRsvs.length})</div>
                      {dRsvs.map((r: any) => (
                        <div key={r.id} style={{ background: "var(--c-raised)", borderRadius: 8, padding: "10px 12px", marginBottom: 6 }}>
                          <div style={{ display: "flex", justifyContent: "space-between" }}>
                            <div style={{ fontSize: 12, color: "var(--c-muted)" }}>{r.customer_name} · {r.time}</div>
                            <div style={{ fontSize: 11, color: "#b060e0", fontWeight: 600 }}>{r.party_size} guests</div>
                          </div>
                          <div style={{ fontSize: 11, color: "var(--c-faint)", marginTop: 2, textTransform: "capitalize" }}>{r.status}</div>
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              )
            })()}
          </div>
        )
      })()}

      {view === "orders" && <>
      <div style={{ display: "flex", gap: 8, marginBottom: 24 }}>
        {["active", "completed", "all"].map(f => (
          <button key={f} onClick={() => setFilter(f)} style={{
            padding: "7px 16px", borderRadius: 8, border: "1px solid",
            borderColor: filter === f ? "#800000" : "var(--c-subtle)",
            background: filter === f ? "#800000" : "transparent",
            color: filter === f ? "#fff" : "var(--c-dim)",
            fontSize: 13, fontWeight: 600, cursor: "pointer", textTransform: "capitalize"
          }}>{f}</button>
        ))}
      </div>

      {/* Columns side by side when there is room, stacked on a phone (each needs ~260px). */}
      <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(260px, 1fr))", gap: 20 }}>
        {[
          { label: "New", statuses: ["new"], color: "#e05555" },
          { label: "Preparing", statuses: ["confirmed", "ready"], color: "#e07030" },
          { label: "Completed", statuses: ["completed"], color: "#50c8a0" },
        ].map(col => {
          const colOrders = filtered.filter(o => col.statuses.includes(o.status))
          return (
            <div key={col.label}>
              <div style={{ display: "flex", alignItems: "center", gap: 8, marginBottom: 12 }}>
                <span style={{ display: "inline-block", width: 8, height: 8, borderRadius: "50%", background: col.color, flexShrink: 0 }} />
                <span style={{ fontSize: 13, fontWeight: 700, color: col.color, textTransform: "uppercase", letterSpacing: 0.5 }}>{col.label}</span>
                <span style={{ background: col.color + "22", color: col.color, borderRadius: 20, padding: "1px 8px", fontSize: 11, fontWeight: 700 }}>{colOrders.length}</span>
              </div>
              {colOrders.length === 0 && <p style={{ color: "var(--c-border)", fontSize: 13 }}>No orders</p>}
              {colOrders.map(order => {
                const next: Record<string, { label: string; status: string }> = {
                  new: { label: "Confirm", status: "confirmed" },
                  confirmed: { label: "Mark Ready", status: "ready" },
                  ready: { label: "Complete", status: "completed" },
                }
                const nextAction = next[order.status]
                const isUpdating = updating === order.id
                const confirmationText = order.items?.[0]?.confirmation || "Details pending"
                return (
                  <div key={order.id} style={{
                    background: "var(--c-bg)", border: `1px solid ${order.status === "new" ? "#e05555" : "var(--c-raised)"}`,
                    borderRadius: 12, padding: 16, marginBottom: 10,
                    boxShadow: order.status === "new" ? "0 0 16px #e0555522" : "none",
                    opacity: isUpdating ? 0.8 : 1, transition: "opacity 0.15s"
                  }}>
                    <div style={{ display: "flex", justifyContent: "space-between", alignItems: "flex-start", marginBottom: 8 }}>
                      <div>
                        <span style={{ fontSize: 13, fontWeight: 700, color: "var(--c-text)" }}>
                          {order.order_number != null && <span style={{ color: "var(--c-dim)", fontWeight: 400, fontSize: 12 }}>#{order.order_number} · </span>}
                          {order.customer_phone}
                        </span>
                        <div style={{ display: "flex", gap: 6, marginTop: 4 }}>
                          {order.order_type === "delivery" && (
                            <span style={{ background: "#1a3a5a", border: "1px solid #1a5a8a", borderRadius: 5, padding: "2px 7px", fontSize: 10, fontWeight: 700, color: "#4a9edd" }}>DELIVERY</span>
                          )}
                          {order.order_type === "pickup" && (
                            <span style={{ background: "#1a3a1a", border: "1px solid #1a5a1a", borderRadius: 5, padding: "2px 7px", fontSize: 10, fontWeight: 700, color: "#50c8a0" }}>PICKUP</span>
                          )}
                          {(!order.order_type || order.order_type === "dine-in") && (
                            <span style={{ background: "#2a1a0a", border: "1px solid #5a3a1a", borderRadius: 5, padding: "2px 7px", fontSize: 10, fontWeight: 700, color: "#f59e0b" }}>DINE-IN</span>
                          )}
                        </div>
                      </div>
                      <span style={{ fontSize: 11, color: "var(--c-faint)" }}>{new Date(order.created_at).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" })}</span>
                    </div>
                    {order.delivery_address && (
                      <button onClick={() => setMapsAddress(order.delivery_address!)}
                        style={{ display: "block", width: "100%", textAlign: "left", background: "#0a1828", border: "1px solid #1a3a5a", borderRadius: 8, padding: "7px 10px", marginBottom: 8, fontSize: 12, color: "#4a9edd", cursor: "pointer" }}>
                         {order.delivery_address}
                      </button>
                    )}
                    <p style={{ color: "var(--c-muted)", fontSize: 12, marginBottom: 12, lineHeight: 1.5 }}>
                      {truncateConfirmation(confirmationText)}
                    </p>
                    {nextAction && (
                      <button
                        onClick={() => !isUpdating && updateStatus(order.id, nextAction.status)}
                        disabled={isUpdating}
                        style={{
                          background: isUpdating ? "var(--c-faint)" : (statusColor[nextAction.status] ?? "var(--c-faint)"),
                          border: "none", borderRadius: 7, padding: "6px 12px", color: "#fff",
                          fontSize: 12, fontWeight: 700, cursor: isUpdating ? "default" : "pointer",
                          display: "inline-flex", alignItems: "center"
                        }}
                      >
                        {isUpdating && <Spinner />}
                        {nextAction.label}
                      </button>
                    )}
                  </div>
                )
              })}
            </div>
          )
        })}
      </div>
      </>}
    </div>
  )
}
