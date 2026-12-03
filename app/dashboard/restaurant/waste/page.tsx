"use client"

import { useEffect, useState } from "react"
import { supabase } from "@/lib/supabase"
import { Trash2, ChevronLeft, ChevronRight, X, Settings } from "lucide-react"

const ACCENT = "#e05555"
const ACCENT_DARK = "#800000"
const REASONS = ["Over-prepped", "Expired", "Dropped / spilled", "Cooked wrong", "Customer returned", "Other"]
const UNITS = ["portions", "oz", "lbs", "cups", "plates", "bags"]

interface WasteEntry {
  id: string; date: string; item_name: string; category: string
  quantity: number; unit: string | null; reason: string | null
}
interface MenuItem { id: string; name: string; category: string }

const MONTHS = ["January","February","March","April","May","June","July","August","September","October","November","December"]
const WDAYS = ["Sun","Mon","Tue","Wed","Thu","Fri","Sat"]

export default function RestaurantWastePage() {
  const [tenantId, setTenantId] = useState("")
  const [entries, setEntries] = useState<WasteEntry[]>([])
  const [menuItems, setMenuItems] = useState<MenuItem[]>([])
  const [loading, setLoading] = useState(true)
  const [view, setView] = useState<"today" | "week" | "calendar">("today")
  const [showCustom, setShowCustom] = useState(false)
  const [customForm, setCustomForm] = useState({ item_name: "", category: "Other", quantity: "1", unit: "portions", reason: REASONS[0], date: new Date().toISOString().split("T")[0] })
  const [saving, setSaving] = useState(false)
  const [deleting, setDeleting] = useState<string | null>(null)

  // Quick-log bottom sheet
  const [quickItem, setQuickItem] = useState<MenuItem | null>(null)
  const [quickQty, setQuickQty] = useState("1")
  const [quickUnit, setQuickUnit] = useState("portions")
  const [quickReason, setQuickReason] = useState(REASONS[0])
  const [quickOtherText, setQuickOtherText] = useState("")
  const [quickDate, setQuickDate] = useState(new Date().toISOString().split("T")[0])
  const [logging, setLogging] = useState(false)
  const [editQuick, setEditQuick] = useState(false)
  const [hiddenItems, setHiddenItems] = useState<Set<string>>(new Set())

  // Calendar
  const now = new Date()
  const [calMonth, setCalMonth] = useState(now.getMonth())
  const [calYear, setCalYear] = useState(now.getFullYear())
  const [rangeStart, setRangeStart] = useState<string | null>(null)
  const [rangeEnd, setRangeEnd] = useState<string | null>(null)

  const inp: React.CSSProperties = {
    width: "100%", background: "var(--c-raised)", border: "1px solid var(--c-border)", borderRadius: 6,
    padding: "8px 10px", color: "var(--c-text)", fontSize: 13, outline: "none", boxSizing: "border-box",
  }

  useEffect(() => {
    supabase.auth.getUser().then(async ({ data }) => {
      if (!data.user) return
      const { data: prof } = await supabase.from("profiles").select("tenant_id").eq("id", data.user.id).single()
      if (prof?.tenant_id) {
        setTenantId(prof.tenant_id)
        const stored = localStorage.getItem(`waste_hidden_${prof.tenant_id}`)
        if (stored) setHiddenItems(new Set(JSON.parse(stored)))
        await Promise.all([loadEntries(prof.tenant_id), loadMenu(prof.tenant_id)])
      }
      setLoading(false)
    })
  }, [])

  function toggleHide(itemId: string, tid: string) {
    setHiddenItems(prev => {
      const next = new Set(prev)
      if (next.has(itemId)) next.delete(itemId); else next.add(itemId)
      localStorage.setItem(`waste_hidden_${tid}`, JSON.stringify([...next]))
      return next
    })
  }

  async function loadEntries(tid: string) {
    const ninetyAgo = new Date(); ninetyAgo.setDate(ninetyAgo.getDate() - 90)
    const { data } = await supabase.from("waste_log").select("*").eq("tenant_id", tid)
      .gte("date", ninetyAgo.toISOString().split("T")[0])
      .order("date", { ascending: false }).order("created_at", { ascending: false })
    setEntries(data ?? [])
  }

  async function loadMenu(tid: string) {
    const { data } = await supabase.from("menu_items").select("id, name, category").eq("tenant_id", tid).eq("active", true).order("name")
    setMenuItems(data ?? [])
  }

  function openQuickLog(item: MenuItem) {
    setQuickItem(item)
    setQuickQty("1")
    setQuickUnit("portions")
    setQuickReason(REASONS[0])
    setQuickDate(new Date().toISOString().split("T")[0])
  }

  async function confirmQuickLog() {
    if (!quickItem || !tenantId) return
    setLogging(true)
    const finalReason = quickReason === "Other" ? (quickOtherText.trim() || "Other") : quickReason
    const { data, error } = await supabase.from("waste_log").insert({
      tenant_id: tenantId, date: quickDate, item_name: quickItem.name, category: quickItem.category,
      quantity: parseFloat(quickQty) || 1, unit: quickUnit, reason: finalReason,
    }).select().single()
    if (error) {
      // Retry without reason if column doesn't exist yet
      const { data: d2, error: e2 } = await supabase.from("waste_log").insert({
        tenant_id: tenantId, date: quickDate, item_name: quickItem.name, category: quickItem.category,
        quantity: parseFloat(quickQty) || 1, unit: quickUnit,
      }).select().single()
      if (!e2 && d2) setEntries(prev => [{ ...d2, reason: finalReason }, ...prev])
    } else if (data) {
      setEntries(prev => [data, ...prev])
    }
    setQuickItem(null)
    setLogging(false)
  }

  async function saveCustom() {
    if (!customForm.item_name || !tenantId) return
    setSaving(true)
    const { data, error } = await supabase.from("waste_log").insert({
      tenant_id: tenantId, date: customForm.date, item_name: customForm.item_name, category: customForm.category,
      quantity: parseFloat(customForm.quantity) || 1, unit: customForm.unit, reason: customForm.reason,
    }).select().single()
    if (error) {
      // Retry without reason if column doesn't exist yet
      const { data: d2, error: e2 } = await supabase.from("waste_log").insert({
        tenant_id: tenantId, date: customForm.date, item_name: customForm.item_name, category: customForm.category,
        quantity: parseFloat(customForm.quantity) || 1, unit: customForm.unit,
      }).select().single()
      if (e2) { alert("Failed: " + e2.message); setSaving(false); return }
      if (d2) setEntries(prev => [{ ...d2, reason: customForm.reason }, ...prev])
    } else if (data) {
      setEntries(prev => [data, ...prev])
    }
    setCustomForm({ item_name: "", category: "Other", quantity: "1", unit: "portions", reason: REASONS[0], date: new Date().toISOString().split("T")[0] })
    setShowCustom(false); setSaving(false)
  }

  async function deleteEntry(id: string) {
    setDeleting(id)
    await supabase.from("waste_log").delete().eq("id", id)
    setEntries(prev => prev.filter(e => e.id !== id))
    setDeleting(null)
  }

  const today = new Date().toISOString().split("T")[0]

  // Calendar helpers
  const daysInMonth = new Date(calYear, calMonth + 1, 0).getDate()
  const firstDayOfMonth = new Date(calYear, calMonth, 1).getDay()
  const wasteDaySet = new Set(entries.map(e => e.date))

  // Which entries to show
  const weekAgoStr = (() => { const d = new Date(); d.setDate(d.getDate() - 7); return d.toISOString().split("T")[0] })()
  const displayed =
    view === "calendar" && rangeStart && rangeEnd ? entries.filter(e => e.date >= rangeStart && e.date <= rangeEnd)
    : view === "calendar" && rangeStart ? entries.filter(e => e.date === rangeStart)
    : view === "today" ? entries.filter(e => e.date === today)
    : entries.filter(e => e.date >= weekAgoStr)

  // Weekly insight (always last 7 days)
  const weekEntries = entries.filter(e => e.date >= weekAgoStr)
  const topWaste: Record<string, number> = {}
  weekEntries.forEach(e => { topWaste[e.item_name] = (topWaste[e.item_name] ?? 0) + e.quantity })
  const sorted = Object.entries(topWaste).sort((a, b) => b[1] - a[1])

  function fmtDate(d: string) {
    const [y, m, day] = d.split("-").map(Number)
    return new Date(y, m - 1, day).toLocaleDateString("en-US", { month: "short", day: "numeric" })
  }

  function fmtQty(e: WasteEntry) {
    const u = e.unit || "portions"
    if (u === "portions") return `${e.quantity} portion${e.quantity !== 1 ? "s" : ""}`
    return `${e.quantity} ${u}`
  }

  if (loading) return <div style={{ padding: 40, color: "var(--c-dim)", fontSize: 14 }}>Loading...</div>

  return (
    <div style={{ padding: 24, maxWidth: 860, margin: "0 auto" }}>

      {/* Quick-log bottom sheet */}
      {quickItem && (
        <div style={{ position: "fixed", inset: 0, background: "rgba(0,0,0,0.85)", zIndex: 200, display: "flex", alignItems: "flex-end", justifyContent: "center" }}
          onClick={e => { if (e.target === e.currentTarget) setQuickItem(null) }}>
          <div style={{ background: "var(--c-raised)", border: `1px solid ${ACCENT}50`, borderRadius: "20px 20px 0 0", padding: 24, width: "100%", maxWidth: 480 }}>
            <div style={{ display: "flex", justifyContent: "space-between", alignItems: "flex-start", marginBottom: 20 }}>
              <div>
                <div style={{ fontSize: 17, fontWeight: 700, color: "var(--c-text)" }}>{quickItem.name}</div>
                <div style={{ fontSize: 12, color: "var(--c-dim)", marginTop: 2 }}>{quickItem.category}</div>
              </div>
              <button onClick={() => setQuickItem(null)} style={{ background: "var(--c-subtle)", border: "none", borderRadius: 8, color: "var(--c-dim)", cursor: "pointer", padding: "6px 8px", lineHeight: 1 }}>
                <X size={16} />
              </button>
            </div>

            <div style={{ marginBottom: 14 }}>
              <div style={{ fontSize: 11, color: "var(--c-dim)", marginBottom: 5 }}>Date</div>
              <input type="date" value={quickDate} max={new Date().toISOString().split("T")[0]}
                onChange={e => setQuickDate(e.target.value)}
                style={{ ...inp, colorScheme: "dark", padding: "10px 12px" }} />
            </div>

            <div style={{ display: "flex", gap: 10, marginBottom: 16 }}>
              <div style={{ flex: 1 }}>
                <div style={{ fontSize: 11, color: "var(--c-dim)", marginBottom: 5 }}>How much?</div>
                <input type="number" value={quickQty} onChange={e => setQuickQty(e.target.value)}
                  min="0.1" step="0.5" style={{ ...inp, fontSize: 15, padding: "10px 12px" }} />
              </div>
              <div style={{ flex: 1 }}>
                <div style={{ fontSize: 11, color: "var(--c-dim)", marginBottom: 5 }}>Unit</div>
                <select value={quickUnit} onChange={e => setQuickUnit(e.target.value)} style={{ ...inp, fontSize: 13, padding: "10px 12px" }}>
                  {UNITS.map(u => <option key={u}>{u}</option>)}
                </select>
              </div>
            </div>

            <div style={{ marginBottom: 20 }}>
              <div style={{ fontSize: 11, color: "var(--c-dim)", marginBottom: 8 }}>Why was it wasted?</div>
              <div style={{ display: "flex", flexWrap: "wrap", gap: 6 }}>
                {REASONS.map(r => (
                  <button key={r} onClick={() => setQuickReason(r)} style={{
                    background: quickReason === r ? ACCENT_DARK : "var(--c-surface)",
                    border: `1px solid ${quickReason === r ? ACCENT : "var(--c-border)"}`,
                    borderRadius: 7, padding: "6px 12px",
                    color: quickReason === r ? "#fff" : "var(--c-dim)",
                    fontSize: 12, cursor: "pointer", transition: "all 0.1s",
                  }}>{r}</button>
                ))}
              </div>
              {quickReason === "Other" && (
                <input
                  type="text" value={quickOtherText}
                  onChange={e => setQuickOtherText(e.target.value)}
                  placeholder="Describe what happened..."
                  style={{ ...inp, marginTop: 10, padding: "10px 12px" }}
                  autoFocus
                />
              )}
            </div>

            <button onClick={confirmQuickLog} disabled={logging} style={{
              width: "100%", background: ACCENT_DARK, border: `1px solid ${ACCENT}`,
              borderRadius: 12, padding: "13px 0", color: "#fff",
              fontSize: 14, fontWeight: 700, cursor: "pointer", opacity: logging ? 0.6 : 1,
            }}>
              {logging ? "Logging..." : `Log ${quickQty} ${quickUnit} wasted`}
            </button>
          </div>
        </div>
      )}

      <div style={{ marginBottom: 20 }}>
        <h1 style={{ fontSize: 22, fontWeight: 700, margin: 0 }}>Waste Log</h1>
        <p style={{ color: "var(--c-dim)", fontSize: 13, marginTop: 4 }}>Crew logs what got thrown out · Owner sees what to prep less of</p>
      </div>

      {/* Weekly insight */}
      {sorted.length > 0 && (
        <div style={{ background: "var(--c-surface)", border: "1px solid var(--c-subtle)", borderRadius: 12, padding: 18, marginBottom: 20 }}>
          <div style={{ fontSize: 11, fontWeight: 700, color: "var(--c-dim)", letterSpacing: 1, marginBottom: 10 }}>PREP LESS NEXT WEEK</div>
          <div style={{ display: "flex", flexWrap: "wrap", gap: 8 }}>
            {sorted.slice(0, 6).map(([name, qty]) => (
              <div key={name} style={{ background: "#e0555510", border: "1px solid #e0555530", borderRadius: 8, padding: "6px 12px" }}>
                <span style={{ color: "var(--c-text)", fontSize: 13 }}>{name}</span>
                <span style={{ color: "#e05555", fontSize: 12, marginLeft: 6 }}>×{qty} wasted</span>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* Quick log from menu */}
      <div style={{ background: "var(--c-surface)", border: "1px solid var(--c-subtle)", borderRadius: 12, padding: 20, marginBottom: 18 }}>
        <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", marginBottom: 14 }}>
          <div style={{ fontSize: 11, fontWeight: 700, color: "var(--c-dim)", letterSpacing: 1 }}>TAP WHAT GOT WASTED TODAY</div>
          {menuItems.length > 0 && (
            <button onClick={() => setEditQuick(v => !v)} style={{
              display: "flex", alignItems: "center", gap: 5,
              background: editQuick ? ACCENT + "20" : "var(--c-raised)",
              border: `1px solid ${editQuick ? ACCENT + "50" : "var(--c-border)"}`,
              borderRadius: 7, padding: "4px 10px",
              color: editQuick ? ACCENT : "var(--c-dim)", fontSize: 11, fontWeight: 700, cursor: "pointer",
            }}>
              <Settings size={11} />{editQuick ? "Done" : "Edit"}
            </button>
          )}
        </div>

        {menuItems.length === 0 ? (
          <div style={{ textAlign: "center", padding: "20px 0", color: "var(--c-faint)", fontSize: 13 }}>
            No menu items yet.{" "}
            <a href="/dashboard/restaurant/menu" style={{ color: ACCENT, textDecoration: "none", fontWeight: 700 }}>Add items in Menu Manager →</a>
          </div>
        ) : (
          <>
            {editQuick && (
              <div style={{ background: ACCENT + "10", border: `1px solid ${ACCENT}30`, borderRadius: 8, padding: "8px 12px", marginBottom: 14, fontSize: 12, color: "var(--c-muted)" }}>
                Tap <span style={{ color: ACCENT, fontWeight: 700 }}>×</span> on any item to hide it from this view. Hidden items stay on your menu.
              </div>
            )}
            {[...new Set(menuItems.map(m => m.category))].sort().map(cat => {
              const visibleItems = menuItems.filter(m => m.category === cat && (editQuick || !hiddenItems.has(m.id)))
              if (!editQuick && visibleItems.length === 0) return null
              return (
                <div key={cat} style={{ marginBottom: 14 }}>
                  <div style={{ fontSize: 10, color: "var(--c-faint)", fontWeight: 700, letterSpacing: 1, marginBottom: 8, textTransform: "uppercase" }}>{cat}</div>
                  <div style={{ display: "flex", flexWrap: "wrap", gap: 6 }}>
                    {menuItems.filter(m => m.category === cat).map(item => {
                      const isHidden = hiddenItems.has(item.id)
                      if (!editQuick && isHidden) return null
                      return (
                        <div key={item.id} style={{ position: "relative", display: "inline-flex" }}>
                          <button onClick={() => !editQuick && openQuickLog(item)} style={{
                            background: isHidden ? "var(--c-bg)" : "var(--c-raised)",
                            border: `1px solid ${isHidden ? "var(--c-subtle)" : "var(--c-border)"}`,
                            borderRadius: 8, padding: "8px 14px",
                            cursor: editQuick ? "default" : "pointer",
                            color: isHidden ? "var(--c-faint)" : "var(--c-text)", fontSize: 13,
                            opacity: isHidden ? 0.5 : 1,
                            paddingRight: editQuick ? 28 : 14,
                          }}>
                            {item.name}
                          </button>
                          {editQuick && (
                            <button onClick={() => toggleHide(item.id, tenantId)} style={{
                              position: "absolute", top: -6, right: -6,
                              width: 18, height: 18, borderRadius: "50%",
                              background: isHidden ? "var(--c-border)" : ACCENT,
                              border: "none", cursor: "pointer",
                              display: "flex", alignItems: "center", justifyContent: "center",
                              fontSize: 10, color: "#fff", fontWeight: 900, lineHeight: 1,
                            }}>
                              {isHidden ? "+" : "×"}
                            </button>
                          )}
                        </div>
                      )
                    })}
                  </div>
                </div>
              )
            })}
            {!editQuick && hiddenItems.size > 0 && (
              <div style={{ marginTop: 4 }}>
                <button onClick={() => setEditQuick(true)} style={{ background: "none", border: "none", color: "var(--c-faint)", fontSize: 11, cursor: "pointer", padding: 0 }}>
                  {hiddenItems.size} item{hiddenItems.size !== 1 ? "s" : ""} hidden · tap Edit to restore
                </button>
              </div>
            )}
          </>
        )}
      </div>

      {/* Manual entry */}
      <div style={{ marginBottom: 20 }}>
        {!showCustom ? (
          <button onClick={() => setShowCustom(true)} style={{ background: "var(--c-raised)", border: "1px dashed var(--c-border)", borderRadius: 10, padding: "12px 20px", color: "var(--c-dim)", fontSize: 13, cursor: "pointer", width: "100%", fontWeight: 600 }}>
            + Item not on menu? Log manually
          </button>
        ) : (
          <div style={{ background: "var(--c-surface)", border: `1px solid ${ACCENT}40`, borderRadius: 12, padding: 20 }}>
            <div style={{ fontSize: 14, fontWeight: 600, marginBottom: 14 }}>Manual Entry</div>
            <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 10, marginBottom: 10 }}>
              <div>
                <div style={{ fontSize: 11, color: "var(--c-dim)", marginBottom: 4 }}>Item Name *</div>
                <input value={customForm.item_name} onChange={e => setCustomForm(p => ({ ...p, item_name: e.target.value }))}
                  placeholder="e.g. House salad" style={inp} />
              </div>
              <div style={{ display: "flex", gap: 8 }}>
                <div style={{ flex: 1 }}>
                  <div style={{ fontSize: 11, color: "var(--c-dim)", marginBottom: 4 }}>Qty</div>
                  <input type="number" value={customForm.quantity} onChange={e => setCustomForm(p => ({ ...p, quantity: e.target.value }))}
                    placeholder="1" style={inp} />
                </div>
                <div style={{ flex: 1 }}>
                  <div style={{ fontSize: 11, color: "var(--c-dim)", marginBottom: 4 }}>Unit</div>
                  <select value={customForm.unit} onChange={e => setCustomForm(p => ({ ...p, unit: e.target.value }))} style={inp}>
                    {UNITS.map(u => <option key={u}>{u}</option>)}
                  </select>
                </div>
              </div>
              <div>
                <div style={{ fontSize: 11, color: "var(--c-dim)", marginBottom: 4 }}>Reason</div>
                <select value={customForm.reason} onChange={e => setCustomForm(p => ({ ...p, reason: e.target.value }))} style={inp}>
                  {REASONS.map(r => <option key={r}>{r}</option>)}
                </select>
              </div>
              <div>
                <div style={{ fontSize: 11, color: "var(--c-dim)", marginBottom: 4 }}>Date</div>
                <input type="date" value={customForm.date} max={new Date().toISOString().split("T")[0]}
                  onChange={e => setCustomForm(p => ({ ...p, date: e.target.value }))}
                  style={{ ...inp, colorScheme: "dark" }} />
              </div>
            </div>
            <div style={{ display: "flex", gap: 8 }}>
              <button onClick={saveCustom} disabled={saving || !customForm.item_name} style={{
                flex: 1, background: ACCENT_DARK, border: `1px solid ${ACCENT}`, borderRadius: 8,
                padding: "10px 0", color: ACCENT, fontSize: 13, fontWeight: 600, cursor: "pointer",
                opacity: !customForm.item_name ? 0.5 : 1,
              }}>
                {saving ? "Saving..." : "Log Item"}
              </button>
              <button onClick={() => setShowCustom(false)} style={{ background: "var(--c-raised)", border: "1px solid var(--c-border)", borderRadius: 8, padding: "10px 16px", color: "var(--c-muted)", fontSize: 13, cursor: "pointer" }}>
                Cancel
              </button>
            </div>
          </div>
        )}
      </div>

      {/* View tabs */}
      <div style={{ display: "flex", gap: 0, marginBottom: 16, borderBottom: "1px solid var(--c-subtle)" }}>
        {([
          ["today", `Today (${entries.filter(e => e.date === today).length})`],
          ["week", `Last 7 Days (${weekEntries.length})`],
          ["calendar", "Calendar"],
        ] as const).map(([v, label]) => (
          <button key={v} onClick={() => setView(v)} style={{
            background: "none", border: "none",
            borderBottom: view === v ? `2px solid ${ACCENT}` : "2px solid transparent",
            color: view === v ? "var(--c-text)" : "var(--c-dim)", fontSize: 13, fontWeight: view === v ? 600 : 400,
            cursor: "pointer", padding: "8px 16px", marginBottom: -1,
          }}>{label}</button>
        ))}
      </div>

      {/* Calendar grid */}
      {view === "calendar" && (
        <div style={{ background: "var(--c-surface)", border: "1px solid var(--c-subtle)", borderRadius: 12, padding: 20, marginBottom: 16 }}>
          <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", marginBottom: 6 }}>
            <button onClick={() => { const d = new Date(calYear, calMonth - 1); setCalMonth(d.getMonth()); setCalYear(d.getFullYear()) }}
              style={{ background: "none", border: "none", color: "var(--c-dim)", cursor: "pointer", padding: 4 }}>
              <ChevronLeft size={16} />
            </button>
            <span style={{ fontSize: 14, fontWeight: 600, color: "var(--c-text)" }}>{MONTHS[calMonth]} {calYear}</span>
            <button onClick={() => { const d = new Date(calYear, calMonth + 1); setCalMonth(d.getMonth()); setCalYear(d.getFullYear()) }}
              style={{ background: "none", border: "none", color: "var(--c-dim)", cursor: "pointer", padding: 4 }}>
              <ChevronRight size={16} />
            </button>
          </div>
          <div style={{ fontSize: 10, color: "var(--c-faint)", textAlign: "center", marginBottom: 12 }}>
            {!rangeStart ? "Tap a day — or tap two days to select a range" : !rangeEnd ? "Now tap an end date" : `${fmtDate(rangeStart)} → ${fmtDate(rangeEnd)}`}
          </div>

          <div style={{ display: "grid", gridTemplateColumns: "repeat(7, 1fr)", gap: 3, marginBottom: 6 }}>
            {WDAYS.map(d => (
              <div key={d} style={{ textAlign: "center", fontSize: 10, color: "var(--c-faint)", fontWeight: 700, padding: "2px 0" }}>{d}</div>
            ))}
          </div>

          <div style={{ display: "grid", gridTemplateColumns: "repeat(7, 1fr)", gap: 3 }}>
            {Array.from({ length: firstDayOfMonth }).map((_, i) => <div key={`pad${i}`} />)}
            {Array.from({ length: daysInMonth }).map((_, i) => {
              const day = i + 1
              const dateStr = `${calYear}-${String(calMonth + 1).padStart(2, "0")}-${String(day).padStart(2, "0")}`
              const hasWaste = wasteDaySet.has(dateStr)
              const isToday = dateStr === today
              const isStart = dateStr === rangeStart
              const isEnd = dateStr === rangeEnd
              const inRange = !!(rangeStart && rangeEnd && dateStr > rangeStart && dateStr < rangeEnd)
              const count = entries.filter(e => e.date === dateStr).length
              return (
                <button key={day} onClick={() => {
                  if (!rangeStart || (rangeStart && rangeEnd)) {
                    setRangeStart(dateStr); setRangeEnd(null)
                  } else if (dateStr === rangeStart) {
                    setRangeStart(null)
                  } else if (dateStr < rangeStart) {
                    setRangeEnd(rangeStart); setRangeStart(dateStr)
                  } else {
                    setRangeEnd(dateStr)
                  }
                }} style={{
                  background: isStart || isEnd ? ACCENT_DARK : inRange ? `${ACCENT}20` : isToday ? "var(--c-subtle)" : "transparent",
                  border: `1px solid ${isStart || isEnd ? ACCENT : inRange ? `${ACCENT}50` : isToday ? "var(--c-faint)" : "transparent"}`,
                  borderRadius: isStart ? "8px 0 0 8px" : isEnd ? "0 8px 8px 0" : inRange ? 0 : 8,
                  padding: "6px 0", cursor: "pointer",
                  color: isStart || isEnd ? "#fff" : inRange ? "var(--c-muted)" : hasWaste ? "var(--c-text)" : "var(--c-faint)", fontSize: 13,
                  display: "flex", flexDirection: "column", alignItems: "center", gap: 2, minHeight: 42,
                }}>
                  <span>{day}</span>
                  {hasWaste && (
                    <span style={{
                      width: 18, height: 14,
                      background: isStart || isEnd ? ACCENT : inRange ? `${ACCENT}40` : "#e0555530",
                      borderRadius: 4, fontSize: 9, color: isStart || isEnd ? "#fff" : ACCENT,
                      display: "flex", alignItems: "center", justifyContent: "center", fontWeight: 700,
                    }}>{count}</span>
                  )}
                </button>
              )
            })}
          </div>

          {(rangeStart) && (
            <div style={{ marginTop: 14, paddingTop: 14, borderTop: "1px solid var(--c-subtle)", display: "flex", justifyContent: "space-between", alignItems: "center" }}>
              <span style={{ fontSize: 12, color: "var(--c-muted)" }}>
                {rangeStart && rangeEnd
                  ? `${fmtDate(rangeStart)} – ${fmtDate(rangeEnd)} · ${entries.filter(e => e.date >= rangeStart && e.date <= rangeEnd).length} entries`
                  : `${fmtDate(rangeStart)} · ${entries.filter(e => e.date === rangeStart).length} entries`}
              </span>
              <button onClick={() => { setRangeStart(null); setRangeEnd(null) }} style={{ background: "none", border: "none", color: ACCENT, cursor: "pointer", fontSize: 12, padding: 0 }}>
                Clear
              </button>
            </div>
          )}
        </div>
      )}

      {/* Entries list */}
      {displayed.length === 0 ? (
        <div style={{ textAlign: "center", padding: "40px 24px", color: "var(--c-dim)", fontSize: 13 }}>
          {view === "today" ? "Nothing logged today. Tap an item above when food gets thrown out."
            : view === "calendar" && !rangeStart ? "Tap a day, or tap two days to select a range."
            : view === "calendar" && rangeStart && rangeEnd ? `No waste between ${fmtDate(rangeStart)} and ${fmtDate(rangeEnd)}.`
            : view === "calendar" ? `No waste logged on ${fmtDate(rangeStart!)}.`
            : "No waste logged this week."}
        </div>
      ) : (
        <div style={{ display: "flex", flexDirection: "column", gap: 8 }}>
          {displayed.map(e => (
            <div key={e.id} style={{ display: "flex", alignItems: "center", gap: 14, background: "var(--c-surface)", border: "1px solid var(--c-raised)", borderRadius: 10, padding: "12px 16px" }}>
              <div style={{ flex: 1 }}>
                <div style={{ display: "flex", alignItems: "center", gap: 8, flexWrap: "wrap" }}>
                  <span style={{ color: "var(--c-text)", fontSize: 14, fontWeight: 500 }}>{e.item_name}</span>
                  <span style={{ background: "var(--c-subtle)", color: "var(--c-dim)", padding: "1px 7px", borderRadius: 6, fontSize: 11 }}>{e.category}</span>
                  {e.date !== today && <span style={{ color: "var(--c-faint)", fontSize: 11 }}>{fmtDate(e.date)}</span>}
                </div>
                <div style={{ color: "var(--c-dim)", fontSize: 12, marginTop: 2 }}>
                  {fmtQty(e)}{e.reason ? ` · ${e.reason}` : ""}
                </div>
              </div>
              <button onClick={() => deleteEntry(e.id)} disabled={deleting === e.id} style={{ background: "none", border: "none", color: "var(--c-faint)", cursor: "pointer", padding: 4, opacity: deleting === e.id ? 0.4 : 1 }}>
                <Trash2 size={14} />
              </button>
            </div>
          ))}
        </div>
      )}
    </div>
  )
}
