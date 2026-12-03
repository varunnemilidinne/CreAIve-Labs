"use client"

import { useEffect, useState } from "react"
import { supabase } from "@/lib/supabase"
import { Trash2, ChevronLeft, ChevronRight, X } from "lucide-react"

const ACCENT = "#4a9edd"
const ACCENT_DARK = "#1a3a5c"
const REASONS = ["Over-ordered", "Cut wrong", "Damaged on site", "Wrong spec", "Leftover", "Expired", "Other"]
const UNITS = ["units", "lbs", "feet", "bags", "boxes", "sheets", "rolls", "gallons"]

const MATERIALS: Record<string, string[]> = {
  "Lumber": ["2x4 Stud", "2x6 Board", "2x8 Joist", "Plywood Sheet", "OSB Sheet", "LVL Beam", "1x4 Trim"],
  "Concrete & Masonry": ["Concrete Mix", "Mortar Mix", "Grout", "Cinder Block", "Brick"],
  "Drywall": ["1/2\" Drywall", "5/8\" Drywall", "Corner Bead", "Joint Compound", "Drywall Tape"],
  "Wiring & Electrical": ["14/2 Wire", "12/2 Wire", "Wire Nuts", "Outlet Box", "Conduit"],
  "Plumbing": ["PVC Pipe", "Copper Pipe", "PEX Tubing", "Fittings", "Teflon Tape", "Flux"],
  "Paint & Finishing": ["Interior Paint", "Exterior Paint", "Primer", "Caulk", "Stain", "Sealant"],
  "Fasteners": ["Nails", "Wood Screws", "Lag Bolts", "Anchors", "Staples", "Joist Hangers"],
}

interface WasteEntry {
  id: string; date: string; item_name: string; category: string
  quantity: number; unit: string | null; reason: string | null
}
interface QuickItem { name: string; category: string }

const MONTHS = ["January","February","March","April","May","June","July","August","September","October","November","December"]
const WDAYS = ["Sun","Mon","Tue","Wed","Thu","Fri","Sat"]

export default function ContractorWastePage() {
  const [tenantId, setTenantId] = useState("")
  const [entries, setEntries] = useState<WasteEntry[]>([])
  const [loading, setLoading] = useState(true)
  const [view, setView] = useState<"today" | "week" | "calendar">("today")
  const [showCustom, setShowCustom] = useState(false)
  const [customForm, setCustomForm] = useState({ item_name: "", category: "Lumber", quantity: "1", unit: "units", reason: REASONS[0], date: new Date().toISOString().split("T")[0] })
  const [saving, setSaving] = useState(false)
  const [deleting, setDeleting] = useState<string | null>(null)

  const [quickItem, setQuickItem] = useState<QuickItem | null>(null)
  const [quickQty, setQuickQty] = useState("1")
  const [quickUnit, setQuickUnit] = useState("units")
  const [quickReason, setQuickReason] = useState(REASONS[0])
  const [quickOtherText, setQuickOtherText] = useState("")
  const [quickDate, setQuickDate] = useState(new Date().toISOString().split("T")[0])
  const [logging, setLogging] = useState(false)

  const now = new Date()
  const [calMonth, setCalMonth] = useState(now.getMonth())
  const [calYear, setCalYear] = useState(now.getFullYear())
  const [rangeStart, setRangeStart] = useState<string | null>(null)
  const [rangeEnd, setRangeEnd] = useState<string | null>(null)

  const inp: React.CSSProperties = {
    width: "100%", background: "#111", border: "1px solid #222", borderRadius: 6,
    padding: "8px 10px", color: "#fff", fontSize: 13, outline: "none", boxSizing: "border-box",
  }

  useEffect(() => {
    supabase.auth.getUser().then(async ({ data }) => {
      if (!data.user) return
      const { data: prof } = await supabase.from("profiles").select("tenant_id").eq("id", data.user.id).single()
      if (prof?.tenant_id) { setTenantId(prof.tenant_id); await loadEntries(prof.tenant_id) }
      setLoading(false)
    })
  }, [])

  async function loadEntries(tid: string) {
    const d = new Date(); d.setDate(d.getDate() - 90)
    const { data } = await supabase.from("waste_log").select("*").eq("tenant_id", tid)
      .gte("date", d.toISOString().split("T")[0])
      .order("date", { ascending: false }).order("created_at", { ascending: false })
    setEntries(data ?? [])
  }

  function openQuickLog(item: QuickItem) {
    setQuickItem(item); setQuickQty("1"); setQuickUnit("units"); setQuickReason(REASONS[0]); setQuickDate(new Date().toISOString().split("T")[0])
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
      const { data: d2, error: e2 } = await supabase.from("waste_log").insert({
        tenant_id: tenantId, date: quickDate, item_name: quickItem.name, category: quickItem.category,
        quantity: parseFloat(quickQty) || 1, unit: quickUnit,
      }).select().single()
      if (!e2 && d2) setEntries(prev => [{ ...d2, reason: finalReason }, ...prev])
    } else if (data) {
      setEntries(prev => [data, ...prev])
    }
    setQuickItem(null); setLogging(false)
  }

  async function saveCustom() {
    if (!customForm.item_name || !tenantId) return
    setSaving(true)
    const { data, error } = await supabase.from("waste_log").insert({
      tenant_id: tenantId, date: customForm.date, item_name: customForm.item_name, category: customForm.category,
      quantity: parseFloat(customForm.quantity) || 1, unit: customForm.unit, reason: customForm.reason,
    }).select().single()
    if (error) {
      const { data: d2, error: e2 } = await supabase.from("waste_log").insert({
        tenant_id: tenantId, date: customForm.date, item_name: customForm.item_name, category: customForm.category,
        quantity: parseFloat(customForm.quantity) || 1, unit: customForm.unit,
      }).select().single()
      if (e2) { alert("Failed: " + e2.message); setSaving(false); return }
      if (d2) setEntries(prev => [{ ...d2, reason: customForm.reason }, ...prev])
    } else if (data) {
      setEntries(prev => [data, ...prev])
    }
    setCustomForm({ item_name: "", category: "Lumber", quantity: "1", unit: "units", reason: REASONS[0], date: new Date().toISOString().split("T")[0] })
    setShowCustom(false); setSaving(false)
  }

  async function deleteEntry(id: string) {
    setDeleting(id)
    await supabase.from("waste_log").delete().eq("id", id)
    setEntries(prev => prev.filter(e => e.id !== id))
    setDeleting(null)
  }

  const today = new Date().toISOString().split("T")[0]
  const weekAgoStr = (() => { const d = new Date(); d.setDate(d.getDate() - 7); return d.toISOString().split("T")[0] })()
  const daysInMonth = new Date(calYear, calMonth + 1, 0).getDate()
  const firstDayOfMonth = new Date(calYear, calMonth, 1).getDay()
  const wasteDaySet = new Set(entries.map(e => e.date))

  const displayed =
    view === "calendar" && rangeStart && rangeEnd ? entries.filter(e => e.date >= rangeStart && e.date <= rangeEnd)
    : view === "calendar" && rangeStart ? entries.filter(e => e.date === rangeStart)
    : view === "today" ? entries.filter(e => e.date === today)
    : entries.filter(e => e.date >= weekAgoStr)

  const weekEntries = entries.filter(e => e.date >= weekAgoStr)
  const topWaste: Record<string, number> = {}
  weekEntries.forEach(e => { topWaste[e.item_name] = (topWaste[e.item_name] ?? 0) + e.quantity })
  const sorted = Object.entries(topWaste).sort((a, b) => b[1] - a[1])

  function fmtDate(d: string) {
    const [y, m, day] = d.split("-").map(Number)
    return new Date(y, m - 1, day).toLocaleDateString("en-US", { month: "short", day: "numeric" })
  }
  function fmtQty(e: WasteEntry) { return `${e.quantity} ${e.unit || "units"}` }

  if (loading) return <div style={{ padding: 40, color: "#555", fontSize: 14 }}>Loading...</div>

  return (
    <div style={{ padding: 24, maxWidth: 860, margin: "0 auto" }}>

      {quickItem && (
        <div style={{ position: "fixed", inset: 0, background: "rgba(0,0,0,0.85)", zIndex: 200, display: "flex", alignItems: "flex-end", justifyContent: "center" }}
          onClick={e => { if (e.target === e.currentTarget) setQuickItem(null) }}>
          <div style={{ background: "#111", border: `1px solid ${ACCENT}50`, borderRadius: "20px 20px 0 0", padding: 24, width: "100%", maxWidth: 480 }}>
            <div style={{ display: "flex", justifyContent: "space-between", alignItems: "flex-start", marginBottom: 20 }}>
              <div>
                <div style={{ fontSize: 17, fontWeight: 700, color: "#fff" }}>{quickItem.name}</div>
                <div style={{ fontSize: 12, color: "#555", marginTop: 2 }}>{quickItem.category}</div>
              </div>
              <button onClick={() => setQuickItem(null)} style={{ background: "#1a1a1a", border: "none", borderRadius: 8, color: "#666", cursor: "pointer", padding: "6px 8px" }}>
                <X size={16} />
              </button>
            </div>
            <div style={{ display: "flex", gap: 10, marginBottom: 16 }}>
              <div style={{ flex: 1 }}>
                <div style={{ fontSize: 11, color: "#555", marginBottom: 5 }}>How much?</div>
                <input type="number" value={quickQty} onChange={e => setQuickQty(e.target.value)} min="0.1" step="0.5" style={{ ...inp, fontSize: 15, padding: "10px 12px" }} />
              </div>
              <div style={{ flex: 1 }}>
                <div style={{ fontSize: 11, color: "#555", marginBottom: 5 }}>Unit</div>
                <select value={quickUnit} onChange={e => setQuickUnit(e.target.value)} style={{ ...inp, padding: "10px 12px" }}>
                  {UNITS.map(u => <option key={u}>{u}</option>)}
                </select>
              </div>
            </div>
            <div style={{ marginBottom: 14 }}>
              <div style={{ fontSize: 11, color: "#555", marginBottom: 8 }}>Why was it wasted?</div>
              <div style={{ display: "flex", flexWrap: "wrap", gap: 6 }}>
                {REASONS.map(r => (
                  <button key={r} onClick={() => setQuickReason(r)} style={{
                    background: quickReason === r ? ACCENT_DARK : "#0d0d0d",
                    border: `1px solid ${quickReason === r ? ACCENT : "#222"}`,
                    borderRadius: 7, padding: "6px 12px", color: quickReason === r ? "#fff" : "#555", fontSize: 12, cursor: "pointer",
                  }}>{r}</button>
                ))}
              </div>
              {quickReason === "Other" && (
                <input type="text" value={quickOtherText} onChange={e => setQuickOtherText(e.target.value)}
                  placeholder="Describe what happened..." style={{ ...inp, marginTop: 10, padding: "10px 12px" }} autoFocus />
              )}
            </div>
            <div style={{ marginBottom: 20 }}>
              <div style={{ fontSize: 11, color: "#555", marginBottom: 5 }}>Date</div>
              <input type="date" value={quickDate} max={new Date().toISOString().split("T")[0]}
                onChange={e => setQuickDate(e.target.value)}
                style={{ ...inp, colorScheme: "dark", padding: "10px 12px" }} />
            </div>
            <button onClick={confirmQuickLog} disabled={logging} style={{
              width: "100%", background: ACCENT_DARK, border: `1px solid ${ACCENT}`,
              borderRadius: 12, padding: "13px 0", color: "#fff", fontSize: 14, fontWeight: 700, cursor: "pointer", opacity: logging ? 0.6 : 1,
            }}>{logging ? "Logging..." : `Log ${quickQty} ${quickUnit} wasted`}</button>
          </div>
        </div>
      )}

      <div style={{ marginBottom: 20 }}>
        <h1 style={{ fontSize: 22, fontWeight: 700, margin: 0 }}>Waste Log</h1>
        <p style={{ color: "#555", fontSize: 13, marginTop: 4 }}>Crew logs wasted materials on site · Owner sees what to order less of</p>
      </div>

      {sorted.length > 0 && (
        <div style={{ background: "#0d0d0d", border: "1px solid #1a1a1a", borderRadius: 12, padding: 18, marginBottom: 20 }}>
          <div style={{ fontSize: 11, fontWeight: 700, color: "#555", letterSpacing: 1, marginBottom: 10 }}>ORDER LESS NEXT WEEK</div>
          <div style={{ display: "flex", flexWrap: "wrap", gap: 8 }}>
            {sorted.slice(0, 6).map(([name, qty]) => (
              <div key={name} style={{ background: `${ACCENT}10`, border: `1px solid ${ACCENT}30`, borderRadius: 8, padding: "6px 12px" }}>
                <span style={{ color: "#fff", fontSize: 13 }}>{name}</span>
                <span style={{ color: ACCENT, fontSize: 12, marginLeft: 6 }}>×{qty} wasted</span>
              </div>
            ))}
          </div>
        </div>
      )}

      <div style={{ background: "#0d0d0d", border: "1px solid #1a1a1a", borderRadius: 12, padding: 20, marginBottom: 18 }}>
        <div style={{ fontSize: 11, fontWeight: 700, color: "#555", letterSpacing: 1, marginBottom: 14 }}>TAP WHAT GOT WASTED TODAY</div>
        {Object.entries(MATERIALS).map(([cat, items]) => (
          <div key={cat} style={{ marginBottom: 14 }}>
            <div style={{ fontSize: 10, color: "#333", fontWeight: 700, letterSpacing: 1, marginBottom: 8, textTransform: "uppercase" }}>{cat}</div>
            <div style={{ display: "flex", flexWrap: "wrap", gap: 6 }}>
              {items.map(name => (
                <button key={name} onClick={() => openQuickLog({ name, category: cat })} style={{
                  background: "#111", border: "1px solid #222", borderRadius: 8,
                  padding: "8px 14px", cursor: "pointer", color: "#fff", fontSize: 13,
                }}>{name}</button>
              ))}
            </div>
          </div>
        ))}
      </div>

      <div style={{ marginBottom: 20 }}>
        {!showCustom ? (
          <button onClick={() => setShowCustom(true)} style={{ background: "#111", border: "1px dashed #222", borderRadius: 10, padding: "12px 20px", color: "#555", fontSize: 13, cursor: "pointer", width: "100%", fontWeight: 600 }}>
            + Material not listed? Log manually
          </button>
        ) : (
          <div style={{ background: "#0d0d0d", border: `1px solid ${ACCENT}40`, borderRadius: 12, padding: 20 }}>
            <div style={{ fontSize: 14, fontWeight: 600, marginBottom: 14 }}>Manual Entry</div>
            <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 10, marginBottom: 10 }}>
              <div>
                <div style={{ fontSize: 11, color: "#555", marginBottom: 4 }}>Item Name *</div>
                <input value={customForm.item_name} onChange={e => setCustomForm(p => ({ ...p, item_name: e.target.value }))} placeholder="e.g. Roofing felt" style={inp} />
              </div>
              <div style={{ display: "flex", gap: 8 }}>
                <div style={{ flex: 1 }}>
                  <div style={{ fontSize: 11, color: "#555", marginBottom: 4 }}>Qty</div>
                  <input type="number" value={customForm.quantity} onChange={e => setCustomForm(p => ({ ...p, quantity: e.target.value }))} placeholder="1" style={inp} />
                </div>
                <div style={{ flex: 1 }}>
                  <div style={{ fontSize: 11, color: "#555", marginBottom: 4 }}>Unit</div>
                  <select value={customForm.unit} onChange={e => setCustomForm(p => ({ ...p, unit: e.target.value }))} style={inp}>
                    {UNITS.map(u => <option key={u}>{u}</option>)}
                  </select>
                </div>
              </div>
              <div>
                <div style={{ fontSize: 11, color: "#555", marginBottom: 4 }}>Category</div>
                <select value={customForm.category} onChange={e => setCustomForm(p => ({ ...p, category: e.target.value }))} style={inp}>
                  {Object.keys(MATERIALS).concat(["Other"]).map(c => <option key={c}>{c}</option>)}
                </select>
              </div>
              <div>
                <div style={{ fontSize: 11, color: "#555", marginBottom: 4 }}>Reason</div>
                <select value={customForm.reason} onChange={e => setCustomForm(p => ({ ...p, reason: e.target.value }))} style={inp}>
                  {REASONS.map(r => <option key={r}>{r}</option>)}
                </select>
              </div>
              <div>
                <div style={{ fontSize: 11, color: "#555", marginBottom: 4 }}>Date</div>
                <input type="date" value={customForm.date} max={new Date().toISOString().split("T")[0]}
                  onChange={e => setCustomForm(p => ({ ...p, date: e.target.value }))}
                  style={{ ...inp, colorScheme: "dark" }} />
              </div>
            </div>
            <div style={{ display: "flex", gap: 8 }}>
              <button onClick={saveCustom} disabled={saving || !customForm.item_name} style={{ flex: 1, background: ACCENT_DARK, border: `1px solid ${ACCENT}`, borderRadius: 8, padding: "10px 0", color: ACCENT, fontSize: 13, fontWeight: 600, cursor: "pointer", opacity: !customForm.item_name ? 0.5 : 1 }}>
                {saving ? "Saving..." : "Log Item"}
              </button>
              <button onClick={() => setShowCustom(false)} style={{ background: "#111", border: "1px solid #222", borderRadius: 8, padding: "10px 16px", color: "#888", fontSize: 13, cursor: "pointer" }}>Cancel</button>
            </div>
          </div>
        )}
      </div>

      <div style={{ display: "flex", gap: 0, marginBottom: 16, borderBottom: "1px solid #1a1a1a" }}>
        {([
          ["today", `Today (${entries.filter(e => e.date === today).length})`],
          ["week", `Last 7 Days (${weekEntries.length})`],
          ["calendar", "Calendar"],
        ] as const).map(([v, label]) => (
          <button key={v} onClick={() => setView(v)} style={{
            background: "none", border: "none", borderBottom: view === v ? `2px solid ${ACCENT}` : "2px solid transparent",
            color: view === v ? "#fff" : "#555", fontSize: 13, fontWeight: view === v ? 600 : 400,
            cursor: "pointer", padding: "8px 16px", marginBottom: -1,
          }}>{label}</button>
        ))}
      </div>

      {view === "calendar" && (
        <div style={{ background: "#0d0d0d", border: "1px solid #1a1a1a", borderRadius: 12, padding: 20, marginBottom: 16 }}>
          <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", marginBottom: 6 }}>
            <button onClick={() => { const d = new Date(calYear, calMonth - 1); setCalMonth(d.getMonth()); setCalYear(d.getFullYear()) }}
              style={{ background: "none", border: "none", color: "#555", cursor: "pointer", padding: 4 }}><ChevronLeft size={16} /></button>
            <span style={{ fontSize: 14, fontWeight: 600, color: "#fff" }}>{MONTHS[calMonth]} {calYear}</span>
            <button onClick={() => { const d = new Date(calYear, calMonth + 1); setCalMonth(d.getMonth()); setCalYear(d.getFullYear()) }}
              style={{ background: "none", border: "none", color: "#555", cursor: "pointer", padding: 4 }}><ChevronRight size={16} /></button>
          </div>
          <div style={{ fontSize: 10, color: "#444", textAlign: "center", marginBottom: 12 }}>
            {!rangeStart ? "Tap a day — or tap two days to select a range" : !rangeEnd ? "Now tap an end date" : `${fmtDate(rangeStart)} → ${fmtDate(rangeEnd)}`}
          </div>
          <div style={{ display: "grid", gridTemplateColumns: "repeat(7, 1fr)", gap: 3, marginBottom: 6 }}>
            {WDAYS.map(d => <div key={d} style={{ textAlign: "center", fontSize: 10, color: "#444", fontWeight: 700, padding: "2px 0" }}>{d}</div>)}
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
                  background: isStart || isEnd ? ACCENT_DARK : inRange ? `${ACCENT}20` : isToday ? "#1e1e1e" : "transparent",
                  border: `1px solid ${isStart || isEnd ? ACCENT : inRange ? `${ACCENT}50` : isToday ? "#333" : "transparent"}`,
                  borderRadius: isStart ? "8px 0 0 8px" : isEnd ? "0 8px 8px 0" : inRange ? 0 : 8,
                  padding: "6px 0", cursor: "pointer",
                  color: isStart || isEnd ? "#fff" : inRange ? "#ccc" : hasWaste ? "#fff" : "#333", fontSize: 13,
                  display: "flex", flexDirection: "column", alignItems: "center", gap: 2, minHeight: 42,
                }}>
                  <span>{day}</span>
                  {hasWaste && (
                    <span style={{ width: 18, height: 14, background: isStart || isEnd ? ACCENT : inRange ? `${ACCENT}40` : `${ACCENT}30`, borderRadius: 4, fontSize: 9, color: isStart || isEnd ? "#fff" : ACCENT, display: "flex", alignItems: "center", justifyContent: "center", fontWeight: 700 }}>{count}</span>
                  )}
                </button>
              )
            })}
          </div>
          {rangeStart && (
            <div style={{ marginTop: 14, paddingTop: 14, borderTop: "1px solid #1a1a1a", display: "flex", justifyContent: "space-between", alignItems: "center" }}>
              <span style={{ fontSize: 12, color: "#888" }}>
                {rangeStart && rangeEnd
                  ? `${fmtDate(rangeStart)} – ${fmtDate(rangeEnd)} · ${entries.filter(e => e.date >= rangeStart && e.date <= rangeEnd).length} entries`
                  : `${fmtDate(rangeStart)} · ${entries.filter(e => e.date === rangeStart).length} entries`}
              </span>
              <button onClick={() => { setRangeStart(null); setRangeEnd(null) }} style={{ background: "none", border: "none", color: ACCENT, cursor: "pointer", fontSize: 12, padding: 0 }}>Clear</button>
            </div>
          )}
        </div>
      )}

      {displayed.length === 0 ? (
        <div style={{ textAlign: "center", padding: "40px 24px", color: "#555", fontSize: 13 }}>
          {view === "today" ? "Nothing logged today. Tap a material above when something gets wasted on site."
            : view === "calendar" && !rangeStart ? "Tap a day, or tap two days to select a range."
            : view === "calendar" && rangeStart && rangeEnd ? `No waste between ${fmtDate(rangeStart)} and ${fmtDate(rangeEnd)}.`
            : view === "calendar" ? `No waste logged on ${fmtDate(rangeStart!)}.`
            : "No waste logged this week."}
        </div>
      ) : (
        <div style={{ display: "flex", flexDirection: "column", gap: 8 }}>
          {displayed.map(e => (
            <div key={e.id} style={{ display: "flex", alignItems: "center", gap: 14, background: "#0d0d0d", border: "1px solid #111", borderRadius: 10, padding: "12px 16px" }}>
              <div style={{ flex: 1 }}>
                <div style={{ display: "flex", alignItems: "center", gap: 8, flexWrap: "wrap" }}>
                  <span style={{ color: "#fff", fontSize: 14, fontWeight: 500 }}>{e.item_name}</span>
                  <span style={{ background: "#1a1a1a", color: "#666", padding: "1px 7px", borderRadius: 6, fontSize: 11 }}>{e.category}</span>
                  {e.date !== today && <span style={{ color: "#444", fontSize: 11 }}>{fmtDate(e.date)}</span>}
                </div>
                <div style={{ color: "#555", fontSize: 12, marginTop: 2 }}>{fmtQty(e)}{e.reason ? ` · ${e.reason}` : ""}</div>
              </div>
              <button onClick={() => deleteEntry(e.id)} disabled={deleting === e.id} style={{ background: "none", border: "none", color: "#333", cursor: "pointer", padding: 4, opacity: deleting === e.id ? 0.4 : 1 }}>
                <Trash2 size={14} />
              </button>
            </div>
          ))}
        </div>
      )}
    </div>
  )
}
