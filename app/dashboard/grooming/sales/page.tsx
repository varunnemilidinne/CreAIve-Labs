"use client"

import { useEffect, useState } from "react"
import { supabase } from "@/lib/supabase"
import { Plus, Trash2, DollarSign, Scissors, Zap, BarChart2, AlertTriangle } from "lucide-react"

const ACCENT = "#c47a2b"
const ACCENT_BG = "#3a2010"
const CATEGORIES = ["Bath", "Haircut", "Full Groom", "Nail Trim", "De-shed", "Ear Clean", "Teeth Brush", "Custom..."]

interface ServiceItem {
  id: string; name: string; category: string; price: number
  batch_size: number; prep_time_minutes: number; active: boolean; description?: string
}
interface SaleRecord {
  id: string; item_id: string; item_name: string; category: string; quantity: number; price: number; sold_at: string
}

export default function GroomingSalesPage() {
  const [tab, setTab] = useState<"live" | "services" | "eod">("live")
  const [tenantId, setTenantId] = useState("")
  const [services, setServices] = useState<ServiceItem[]>([])
  const [todaySales, setTodaySales] = useState<SaleRecord[]>([])
  const [loading, setLoading] = useState(true)
  const [showAdd, setShowAdd] = useState(false)
  const [newItem, setNewItem] = useState({ name: "", category: "Bath", price: "", batch_size: "10", prep_time_minutes: "45", description: "" })
  const [customCat, setCustomCat] = useState(false)
  const [savingItem, setSavingItem] = useState(false)
  const [recording, setRecording] = useState<string | null>(null)
  const [flashItem, setFlashItem] = useState<string | null>(null)

  useEffect(() => {
    supabase.auth.getUser().then(async ({ data }) => {
      if (!data.user) return
      const { data: profile } = await supabase.from("profiles").select("tenant_id").eq("id", data.user.id).single()
      if (profile?.tenant_id) {
        setTenantId(profile.tenant_id)
        await Promise.all([loadServices(profile.tenant_id), loadTodaySales(profile.tenant_id)])
      }
      setLoading(false)
    })
  }, [])

  useEffect(() => {
    if (!tenantId) return
    const channel = supabase.channel("groom_sales_rt_" + tenantId)
      .on("postgres_changes", { event: "INSERT", schema: "public", table: "sales_items", filter: `tenant_id=eq.${tenantId}` },
        (payload) => { setTodaySales(prev => [payload.new as SaleRecord, ...prev]) })
      .subscribe()
    return () => { supabase.removeChannel(channel) }
  }, [tenantId])

  async function loadServices(tid: string) {
    const { data } = await supabase.from("menu_items").select("*").eq("tenant_id", tid).eq("active", true).order("category").order("name")
    setServices(data ?? [])
  }
  async function loadTodaySales(tid: string) {
    const start = new Date(new Date().toLocaleDateString("en-CA") + "T00:00:00").toISOString()
    const { data } = await supabase.from("sales_items").select("*").eq("tenant_id", tid).gte("sold_at", start).order("sold_at", { ascending: false })
    setTodaySales(data ?? [])
  }
  async function addService() {
    if (!newItem.name || !tenantId) return
    setSavingItem(true)
    const { data, error } = await supabase.from("menu_items").insert({
      tenant_id: tenantId, name: newItem.name, category: newItem.category,
      description: newItem.description || null, price: parseFloat(newItem.price) || 0,
      batch_size: parseInt(newItem.batch_size) || 10, prep_time_minutes: parseInt(newItem.prep_time_minutes) || 45, active: true,
    }).select().single()
    if (error) { alert("Save failed: " + error.message); setSavingItem(false); return }
    if (data) setServices(prev => [...prev, data])
    setNewItem({ name: "", category: "Bath", price: "", batch_size: "10", prep_time_minutes: "45", description: "" })
    setCustomCat(false); setShowAdd(false); setSavingItem(false)
  }
  async function recordSale(item: ServiceItem) {
    if (!tenantId || recording) return
    setRecording(item.id)
    await supabase.from("sales_items").insert({
      tenant_id: tenantId, item_id: item.id, item_name: item.name,
      category: item.category, quantity: 1, price: item.price, sold_at: new Date().toISOString(),
    })
    setFlashItem(item.id); setTimeout(() => setFlashItem(null), 600); setRecording(null)
  }
  async function deleteService(id: string) {
    await supabase.from("menu_items").update({ active: false }).eq("id", id)
    setServices(prev => prev.filter(s => s.id !== id))
  }

  const salesByItem: Record<string, { name: string; category: string; count: number; revenue: number }> = {}
  todaySales.forEach(s => {
    if (!salesByItem[s.item_name]) salesByItem[s.item_name] = { name: s.item_name, category: s.category, count: 0, revenue: 0 }
    salesByItem[s.item_name].count += s.quantity
    salesByItem[s.item_name].revenue += s.price * s.quantity
  })
  const sortedItems = Object.values(salesByItem).sort((a, b) => b.count - a.count)
  const totalRevenue = todaySales.reduce((s, r) => s + r.price * r.quantity, 0)
  const lastHour = todaySales.filter(s => new Date(s.sold_at).getTime() > Date.now() - 3600000)

  function getAlert(item: ServiceItem) {
    const sold = salesByItem[item.name]?.count ?? 0
    if (sold === 0 || item.batch_size <= 1) return null
    const openHour = 8
    const hoursOpen = Math.max(0.5, new Date().getHours() - openHour)
    const velocity = sold / hoursOpen
    if (velocity <= 0) return null
    const soldInBatch = sold % item.batch_size
    const remaining = item.batch_size - soldInBatch
    const hoursUntilOut = remaining / velocity
    const prepStart = new Date(Date.now() + (hoursUntilOut * 60 - item.prep_time_minutes) * 60000)
    const h = prepStart.getHours(); const m = prepStart.getMinutes()
    return { velocity: Math.round(velocity * 10) / 10, hoursUntilOut: Math.round(hoursUntilOut * 10) / 10, prepDeadline: `${h > 12 ? h - 12 : h || 12}:${String(m).padStart(2, "0")} ${h >= 12 ? "PM" : "AM"}`, isUrgent: hoursUntilOut < 1.5 }
  }

  if (loading) return <div style={{ padding: 40, color: "#555", fontSize: 14 }}>Loading...</div>

  const inp: React.CSSProperties = { width: "100%", background: "#111", border: "1px solid #222", borderRadius: 6, padding: "8px 10px", color: "#fff", fontSize: 13, outline: "none", boxSizing: "border-box" }

  return (
    <div style={{ padding: 24, maxWidth: 900, margin: "0 auto" }}>
      <div style={{ marginBottom: 20 }}>
        <h1 style={{ fontSize: 22, fontWeight: 700, color: "#fff", margin: 0 }}>Live Revenue</h1>
        <p style={{ color: "#555", fontSize: 13, marginTop: 4 }}>Tap services as you complete them · Track daily revenue</p>
      </div>

      <div style={{ display: "flex", gap: 0, marginBottom: 24, borderBottom: "1px solid #1a1a1a" }}>
        {([["live", "Live Dashboard"], ["services", "Service Setup"], ["eod", "EOD Report"]] as const).map(([t, label]) => (
          <button key={t} onClick={() => setTab(t)} style={{
            background: "none", border: "none", borderBottom: tab === t ? `2px solid ${ACCENT}` : "2px solid transparent",
            color: tab === t ? "#fff" : "#555", fontSize: 14, fontWeight: tab === t ? 600 : 400,
            cursor: "pointer", padding: "10px 18px", marginBottom: -1,
          }}>{label}</button>
        ))}
      </div>

      {tab === "live" && (
        <div>
          <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(150px, 1fr))", gap: 12, marginBottom: 20 }}>
            {[
              { label: "Today's Revenue", value: `$${totalRevenue.toFixed(2)}`, color: "#50c8a0", Icon: DollarSign },
              { label: "Services Done", value: todaySales.length, color: ACCENT, Icon: Scissors },
              { label: "Last Hour", value: `${lastHour.length} services`, color: "#f5a623", Icon: Zap },
              { label: "Avg / Service", value: todaySales.length ? `$${(totalRevenue / todaySales.length).toFixed(2)}` : "$0", color: "#4a9edd", Icon: BarChart2 },
            ].map(s => (
              <div key={s.label} style={{ background: "#0d0d0d", border: "1px solid #1a1a1a", borderRadius: 10, padding: "14px 16px" }}>
                <div style={{ marginBottom: 8 }}><s.Icon size={16} color={s.color} strokeWidth={1.8} /></div>
                <div style={{ fontSize: 22, fontWeight: 700, color: s.color }}>{s.value}</div>
                <div style={{ fontSize: 11, color: "#444", marginTop: 2 }}>{s.label}</div>
              </div>
            ))}
          </div>

          {services.length > 0 ? (
            <div style={{ background: "#0d0d0d", border: "1px solid #1a1a1a", borderRadius: 12, padding: 20, marginBottom: 18 }}>
              <div style={{ fontSize: 11, fontWeight: 700, color: "#555", letterSpacing: 1, marginBottom: 12 }}>TAP TO RECORD A SERVICE</div>
              <div style={{ display: "flex", flexWrap: "wrap", gap: 8 }}>
                {services.map(item => (
                  <button key={item.id} onClick={() => recordSale(item)} style={{
                    background: flashItem === item.id ? ACCENT_BG : "#111",
                    border: `1px solid ${flashItem === item.id ? ACCENT : "#222"}`,
                    borderRadius: 8, padding: "10px 16px", cursor: "pointer", color: "#fff",
                    fontSize: 13, fontWeight: 500, transition: "all 0.15s",
                  }}>
                    {item.name} <span style={{ color: "#50c8a0", fontSize: 12 }}>${item.price.toFixed(2)}</span>
                    {salesByItem[item.name] && <span style={{ color: "#555", fontSize: 11, marginLeft: 6 }}>×{salesByItem[item.name].count}</span>}
                  </button>
                ))}
              </div>
            </div>
          ) : (
            <div style={{ textAlign: "center", padding: "48px 24px", color: "#555" }}>
              <div style={{ fontWeight: 600, color: "#888", marginBottom: 8 }}>No services set up yet</div>
              <div style={{ fontSize: 13, marginBottom: 20 }}>Go to Service Setup to add your grooming services</div>
              <button onClick={() => setTab("services")} style={{ background: ACCENT_BG, border: "none", borderRadius: 8, padding: "10px 20px", color: "#fff", fontSize: 13, cursor: "pointer", fontWeight: 600 }}>Set Up Services</button>
            </div>
          )}

          {services.filter(i => salesByItem[i.name]).length > 0 && (
            <div style={{ background: "#0d0d0d", border: "1px solid #1a1a1a", borderRadius: 12, padding: 20, marginBottom: 18 }}>
              <div style={{ fontSize: 11, fontWeight: 700, color: "#555", letterSpacing: 1, marginBottom: 12 }}>SUPPLY TIMING</div>
              {services.filter(i => salesByItem[i.name]).map(item => {
                const alert = getAlert(item)
                if (!alert) return null
                return (
                  <div key={item.id} style={{ display: "flex", alignItems: "center", justifyContent: "space-between", background: alert.isUrgent ? "#e0555510" : "#111", border: `1px solid ${alert.isUrgent ? "#e05555" : "#1a1a1a"}`, borderRadius: 8, padding: "12px 16px", marginBottom: 8 }}>
                    <div>
                      <div style={{ color: "#fff", fontSize: 14, fontWeight: 600, display: "flex", alignItems: "center", gap: 6 }}>
                        {alert.isUrgent && <AlertTriangle size={14} color="#e05555" />}{item.name}
                      </div>
                      <div style={{ color: "#555", fontSize: 12, marginTop: 2 }}>{salesByItem[item.name].count} done · {alert.velocity}/hr</div>
                    </div>
                    <div style={{ textAlign: "right" }}>
                      <div style={{ color: alert.isUrgent ? "#e05555" : "#50c8a0", fontWeight: 700, fontSize: 14 }}>Restock by {alert.prepDeadline}</div>
                      <div style={{ color: "#555", fontSize: 12 }}>~{alert.hoursUntilOut}hr left</div>
                    </div>
                  </div>
                )
              })}
            </div>
          )}

          {sortedItems.length > 0 && (
            <div style={{ background: "#0d0d0d", border: "1px solid #1a1a1a", borderRadius: 12, padding: 20 }}>
              <div style={{ fontSize: 11, fontWeight: 700, color: "#555", letterSpacing: 1, marginBottom: 14 }}>TODAY'S MOVEMENT</div>
              {sortedItems.map((item, i) => (
                <div key={item.name} style={{ display: "flex", alignItems: "center", gap: 12, marginBottom: 10 }}>
                  <div style={{ width: 22, height: 22, borderRadius: 4, background: "#1a1a1a", border: "1px solid #2a2a2a", display: "flex", alignItems: "center", justifyContent: "center", fontSize: 10, fontWeight: 700, color: "#555", flexShrink: 0 }}>{i + 1}</div>
                  <div style={{ flex: 1 }}>
                    <div style={{ display: "flex", justifyContent: "space-between", marginBottom: 4 }}>
                      <span style={{ color: "#fff", fontSize: 13, fontWeight: 500 }}>{item.name}</span>
                      <span style={{ color: "#50c8a0", fontSize: 13 }}>${item.revenue.toFixed(2)}</span>
                    </div>
                    <div style={{ height: 3, background: "#1a1a1a", borderRadius: 2 }}>
                      <div style={{ height: 3, background: ACCENT, borderRadius: 2, width: `${Math.min(100, (item.count / (sortedItems[0]?.count || 1)) * 100)}%` }} />
                    </div>
                  </div>
                  <div style={{ color: "#555", fontSize: 12, width: 52, textAlign: "right" }}>{item.count} done</div>
                </div>
              ))}
            </div>
          )}
        </div>
      )}

      {tab === "services" && (
        <div>
          <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: 16 }}>
            <div style={{ color: "#555", fontSize: 13 }}>{services.length} services · Tap to log a completion in Live tab</div>
            <button onClick={() => setShowAdd(v => !v)} style={{ background: ACCENT_BG, border: "none", borderRadius: 8, padding: "9px 16px", color: "#fff", fontSize: 13, fontWeight: 600, cursor: "pointer", display: "flex", alignItems: "center", gap: 6 }}>
              <Plus size={14} /> Add Service
            </button>
          </div>
          {showAdd && (
            <div style={{ background: "#0d0d0d", border: `1px solid ${ACCENT}40`, borderRadius: 12, padding: 20, marginBottom: 18 }}>
              <div style={{ fontSize: 14, fontWeight: 600, marginBottom: 14 }}>New Service</div>
              <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 10, marginBottom: 10 }}>
                <div>
                  <div style={{ fontSize: 11, color: "#555", marginBottom: 4 }}>Service Name *</div>
                  <input value={newItem.name} onChange={e => setNewItem(p => ({ ...p, name: e.target.value }))} placeholder="e.g. Full Groom" style={inp} />
                </div>
                <div>
                  <div style={{ fontSize: 11, color: "#555", marginBottom: 4 }}>Category</div>
                  {customCat ? (
                    <div style={{ display: "flex", gap: 6 }}>
                      <input autoFocus placeholder="e.g. Spa, Therapy" value={newItem.category} style={{ ...inp, flex: 1 }} onChange={e => setNewItem(p => ({ ...p, category: e.target.value }))} />
                      <button type="button" onClick={() => { setCustomCat(false); setNewItem(p => ({ ...p, category: "Bath" })) }} style={{ background: "#111", border: "1px solid #222", borderRadius: 6, padding: "8px 10px", color: "#888", fontSize: 12, cursor: "pointer" }}>×</button>
                    </div>
                  ) : (
                    <select value={newItem.category} onChange={e => { if (e.target.value === "Custom...") { setCustomCat(true); setNewItem(p => ({ ...p, category: "" })) } else setNewItem(p => ({ ...p, category: e.target.value })) }} style={inp}>
                      {CATEGORIES.map(c => <option key={c}>{c}</option>)}
                    </select>
                  )}
                </div>
                <div>
                  <div style={{ fontSize: 11, color: "#555", marginBottom: 4 }}>Price ($)</div>
                  <input type="number" value={newItem.price} onChange={e => setNewItem(p => ({ ...p, price: e.target.value }))} placeholder="45.00" style={inp} />
                </div>
                <div>
                  <div style={{ fontSize: 11, color: "#555", marginBottom: 4 }}>Duration (minutes)</div>
                  <input type="number" value={newItem.prep_time_minutes} onChange={e => setNewItem(p => ({ ...p, prep_time_minutes: e.target.value }))} placeholder="45" style={inp} />
                </div>
              </div>
              <div style={{ marginBottom: 14 }}>
                <div style={{ fontSize: 11, color: "#555", marginBottom: 4 }}>Notes (optional)</div>
                <input value={newItem.description} onChange={e => setNewItem(p => ({ ...p, description: e.target.value }))} placeholder="e.g. Includes blow-dry and bow" style={inp} />
              </div>
              <div style={{ display: "flex", gap: 8 }}>
                <button onClick={addService} disabled={savingItem || !newItem.name} style={{ flex: 1, background: ACCENT_BG, border: "none", borderRadius: 8, padding: "10px 0", color: "#fff", fontSize: 13, fontWeight: 600, cursor: "pointer", opacity: !newItem.name ? 0.5 : 1 }}>
                  {savingItem ? "Saving..." : "Save Service"}
                </button>
                <button onClick={() => setShowAdd(false)} style={{ background: "#111", border: "1px solid #222", borderRadius: 8, padding: "10px 16px", color: "#888", fontSize: 13, cursor: "pointer" }}>Cancel</button>
              </div>
            </div>
          )}
          {[...new Set(services.map(s => s.category))].sort().map(cat => {
            const items = services.filter(s => s.category === cat)
            return (
              <div key={cat} style={{ marginBottom: 20 }}>
                <div style={{ fontSize: 11, fontWeight: 700, color: "#444", letterSpacing: 1, marginBottom: 8 }}>{cat.toUpperCase()}</div>
                {items.map(item => (
                  <div key={item.id} style={{ display: "flex", alignItems: "center", gap: 12, background: "#0d0d0d", border: "1px solid #1a1a1a", borderRadius: 8, padding: "12px 16px", marginBottom: 6 }}>
                    <div style={{ flex: 1 }}>
                      <span style={{ color: "#fff", fontSize: 14, fontWeight: 500 }}>{item.name}</span>
                      <span style={{ color: "#50c8a0", fontSize: 13, marginLeft: 10 }}>${item.price.toFixed(2)}</span>
                      {item.description && <div style={{ color: "#555", fontSize: 12, marginTop: 2 }}>{item.description}</div>}
                    </div>
                    <div style={{ color: "#444", fontSize: 12 }}>{item.prep_time_minutes}min</div>
                    <button onClick={() => deleteService(item.id)} style={{ background: "none", border: "none", color: "#333", cursor: "pointer", padding: 4, display: "flex" }}><Trash2 size={14} /></button>
                  </div>
                ))}
              </div>
            )
          })}
          {services.length === 0 && !showAdd && <div style={{ textAlign: "center", padding: "48px 24px", color: "#555", fontSize: 13 }}>No services yet. Click "Add Service" to get started.</div>}
        </div>
      )}

      {tab === "eod" && <EODReport tenantId={tenantId} todaySales={todaySales} sortedItems={sortedItems} totalRevenue={totalRevenue} />}
    </div>
  )
}

function EODReport({ tenantId, todaySales, sortedItems, totalRevenue }: { tenantId: string; todaySales: SaleRecord[]; sortedItems: { name: string; category: string; count: number; revenue: number }[]; totalRevenue: number }) {
  const [projected, setProjected] = useState<number | null>(null)
  const [eodLoading, setEodLoading] = useState(true)

  useEffect(() => {
    if (!tenantId) return
    const weeksBack = [7, 14, 21, 28].map(n => { const d = new Date(); d.setDate(d.getDate() - n); return d.toISOString().split("T")[0] })
    Promise.all(weeksBack.map(date =>
      supabase.from("sales_items").select("price,quantity").eq("tenant_id", tenantId).gte("sold_at", new Date(date + "T00:00:00").toISOString()).lte("sold_at", new Date(date + "T23:59:59.999").toISOString())
    )).then(results => {
      const totals = results.map(({ data }) => (data ?? []).reduce((s: number, r: any) => s + r.price * r.quantity, 0)).filter(t => t > 0)
      if (totals.length > 0) setProjected(Math.round(totals.reduce((a, b) => a + b, 0) / totals.length))
      setEodLoading(false)
    })
  }, [tenantId])

  const byCategory: Record<string, { count: number; revenue: number }> = {}
  todaySales.forEach(s => {
    if (!byCategory[s.category]) byCategory[s.category] = { count: 0, revenue: 0 }
    byCategory[s.category].count += s.quantity; byCategory[s.category].revenue += s.price * s.quantity
  })
  const peakHour = (() => {
    const h: Record<number, number> = {}
    todaySales.forEach(s => { const hr = new Date(s.sold_at).getHours(); h[hr] = (h[hr] || 0) + 1 })
    const peak = Object.entries(h).sort((a, b) => Number(b[1]) - Number(a[1]))[0]
    if (!peak) return "N/A"
    const hr = parseInt(peak[0])
    return `${hr > 12 ? hr - 12 : hr || 12}:00 ${hr >= 12 ? "PM" : "AM"} (${peak[1]} services)`
  })()
  const diff = projected !== null ? totalRevenue - projected : null
  const diffPct = projected ? Math.round((diff! / projected) * 100) : null

  return (
    <div>
      <div style={{ fontSize: 14, color: "#666", marginBottom: 20 }}>{new Date().toLocaleDateString("en-US", { weekday: "long", month: "long", day: "numeric", year: "numeric" })}</div>
      <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 12, marginBottom: 18 }}>
        <div style={{ background: "#0d0d0d", border: "1px solid #1a1a1a", borderRadius: 12, padding: 20 }}>
          <div style={{ fontSize: 11, color: "#555", marginBottom: 6 }}>ACTUAL REVENUE</div>
          <div style={{ fontSize: 30, fontWeight: 700, color: "#50c8a0" }}>${totalRevenue.toFixed(2)}</div>
          <div style={{ fontSize: 12, color: "#444", marginTop: 4 }}>{todaySales.length} services completed</div>
        </div>
        <div style={{ background: "#0d0d0d", border: "1px solid #1a1a1a", borderRadius: 12, padding: 20 }}>
          <div style={{ fontSize: 11, color: "#555", marginBottom: 6 }}>PROJECTED (same day avg)</div>
          <div style={{ fontSize: 30, fontWeight: 700, color: "#4a9edd" }}>{eodLoading ? "..." : projected ? `$${projected}` : "No history yet"}</div>
          {diff !== null && projected !== null && (
            <div style={{ fontSize: 12, color: diff >= 0 ? "#50c8a0" : "#e05555", marginTop: 4, fontWeight: 600 }}>
              {diff >= 0 ? "" : ""} ${Math.abs(diff).toFixed(2)} ({diffPct}% {diff >= 0 ? "above" : "below"} avg)
            </div>
          )}
        </div>
      </div>
      {Object.keys(byCategory).length > 0 && (
        <div style={{ background: "#0d0d0d", border: "1px solid #1a1a1a", borderRadius: 12, padding: 20, marginBottom: 14 }}>
          <div style={{ fontSize: 11, fontWeight: 700, color: "#555", letterSpacing: 1, marginBottom: 14 }}>REVENUE BY SERVICE TYPE</div>
          {Object.entries(byCategory).sort((a, b) => b[1].revenue - a[1].revenue).map(([cat, data]) => (
            <div key={cat} style={{ display: "flex", justifyContent: "space-between", alignItems: "center", paddingBottom: 10, marginBottom: 10, borderBottom: "1px solid #111" }}>
              <div><span style={{ color: "#fff", fontSize: 14 }}>{cat}</span><span style={{ color: "#444", fontSize: 12, marginLeft: 8 }}>{data.count} done</span></div>
              <span style={{ color: "#50c8a0", fontWeight: 600 }}>${data.revenue.toFixed(2)}</span>
            </div>
          ))}
        </div>
      )}
      <div style={{ background: "#0d0d0d", border: "1px solid #1a1a1a", borderRadius: 12, padding: 20 }}>
        <div style={{ fontSize: 11, fontWeight: 700, color: "#555", letterSpacing: 1, marginBottom: 14 }}>DAY SUMMARY</div>
        {[
          { label: "Busiest Hour", value: peakHour },
          { label: "Top Service", value: sortedItems[0] ? `${sortedItems[0].name} (${sortedItems[0].count} done · $${sortedItems[0].revenue.toFixed(2)})` : "N/A" },
          { label: "Avg Per Service", value: todaySales.length ? `$${(totalRevenue / todaySales.length).toFixed(2)}` : "N/A" },
          { label: "Total Services", value: todaySales.length },
        ].map(row => (
          <div key={row.label} style={{ display: "flex", justifyContent: "space-between", paddingBottom: 10, marginBottom: 10, borderBottom: "1px solid #0d0d0d" }}>
            <span style={{ color: "#555", fontSize: 13 }}>{row.label}</span>
            <span style={{ color: "#fff", fontSize: 13, fontWeight: 500 }}>{row.value}</span>
          </div>
        ))}
      </div>
      {todaySales.length === 0 && <div style={{ textAlign: "center", padding: "32px 24px", color: "#555", fontSize: 13 }}>No services recorded today. Use the Live Dashboard tab to record completed services.</div>}
    </div>
  )
}
