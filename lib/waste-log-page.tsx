"use client"

import { useEffect, useState } from "react"
import { supabase } from "@/lib/supabase"
import { Trash2, Plus } from "lucide-react"

interface WasteEntry { id: string; date: string; item_name: string; category: string; quantity: number; unit: string; notes: string | null; estimated_cost: number | null }

interface Props {
  accent: string
  accentBg: string
  accentDark: string
  categories: string[]
  units: string[]
}

export default function WasteLogPage({ accent, accentBg, accentDark, categories, units }: Props) {
  const [tenantId, setTenantId] = useState("")
  const [entries, setEntries] = useState<WasteEntry[]>([])
  const [loading, setLoading] = useState(true)
  const [showAdd, setShowAdd] = useState(false)
  const [saving, setSaving] = useState(false)
  const [form, setForm] = useState({ item_name: "", category: categories[0] ?? "", quantity: "1", unit: units[0] ?? "units", notes: "", estimated_cost: "" })
  const [deleting, setDeleting] = useState<string | null>(null)
  const [view, setView] = useState<"today" | "week">("today")

  const inp: React.CSSProperties = { width: "100%", background: "#111", border: "1px solid #222", borderRadius: 6, padding: "8px 10px", color: "#fff", fontSize: 13, outline: "none", boxSizing: "border-box" }

  useEffect(() => {
    supabase.auth.getUser().then(async ({ data }) => {
      if (!data.user) return
      const { data: prof } = await supabase.from("profiles").select("tenant_id").eq("id", data.user.id).single()
      if (prof?.tenant_id) { setTenantId(prof.tenant_id); await loadEntries(prof.tenant_id) }
      setLoading(false)
    })
  }, [])

  async function loadEntries(tid: string) {
    const weekAgo = new Date(); weekAgo.setDate(weekAgo.getDate() - 7)
    const { data } = await supabase.from("waste_log").select("*").eq("tenant_id", tid).gte("date", weekAgo.toISOString().split("T")[0]).order("date", { ascending: false }).order("created_at", { ascending: false })
    setEntries(data ?? [])
  }

  async function addEntry() {
    if (!form.item_name || !tenantId) return
    setSaving(true)
    const today = new Date().toISOString().split("T")[0]
    const { data, error } = await supabase.from("waste_log").insert({
      tenant_id: tenantId, date: today, item_name: form.item_name, category: form.category,
      quantity: parseFloat(form.quantity) || 1, unit: form.unit,
      notes: form.notes || null, estimated_cost: parseFloat(form.estimated_cost) || null,
    }).select().single()
    if (error) { alert("Failed: " + error.message); setSaving(false); return }
    if (data) setEntries(prev => [data, ...prev])
    setForm({ item_name: "", category: categories[0] ?? "", quantity: "1", unit: units[0] ?? "units", notes: "", estimated_cost: "" })
    setShowAdd(false); setSaving(false)
  }

  async function deleteEntry(id: string) {
    setDeleting(id)
    await supabase.from("waste_log").delete().eq("id", id)
    setEntries(prev => prev.filter(e => e.id !== id))
    setDeleting(null)
  }

  const today = new Date().toISOString().split("T")[0]
  const todayEntries = entries.filter(e => e.date === today)
  const weekEntries = entries

  const displayed = view === "today" ? todayEntries : weekEntries

  // Weekly summary by item
  const byCat: Record<string, { count: number; cost: number }> = {}
  weekEntries.forEach(e => {
    if (!byCat[e.category]) byCat[e.category] = { count: 0, cost: 0 }
    byCat[e.category].count += e.quantity
    byCat[e.category].cost += e.estimated_cost ?? 0
  })
  const topWasteItems: Record<string, { qty: number; cost: number; unit: string }> = {}
  weekEntries.forEach(e => {
    if (!topWasteItems[e.item_name]) topWasteItems[e.item_name] = { qty: 0, cost: 0, unit: e.unit }
    topWasteItems[e.item_name].qty += e.quantity
    topWasteItems[e.item_name].cost += e.estimated_cost ?? 0
  })
  const sortedWaste = Object.entries(topWasteItems).sort((a, b) => b[1].cost - a[1].cost)
  const totalWeekCost = weekEntries.reduce((s, e) => s + (e.estimated_cost ?? 0), 0)

  function fmtDate(d: string) {
    const [y, m, day] = d.split("-").map(Number)
    return new Date(y, m - 1, day).toLocaleDateString("en-US", { month: "short", day: "numeric" })
  }

  if (loading) return <div style={{ padding: 40, color: "#555", fontSize: 14 }}>Loading...</div>

  return (
    <div style={{ padding: 24, maxWidth: 860, margin: "0 auto" }}>
      <div style={{ display: "flex", justifyContent: "space-between", alignItems: "flex-start", marginBottom: 20 }}>
        <div>
          <h1 style={{ fontSize: 22, fontWeight: 700, margin: 0 }}>Waste Log</h1>
          <p style={{ color: "#555", fontSize: 13, marginTop: 4 }}>Log what didn't get used · Track weekly waste cost</p>
        </div>
        <button onClick={() => setShowAdd(v => !v)} style={{ background: accentDark, border: `1px solid ${accent}`, borderRadius: 10, padding: "10px 18px", color: accent, fontSize: 13, fontWeight: 700, cursor: "pointer", display: "flex", alignItems: "center", gap: 6 }}>
          <Plus size={14} /> Log Waste
        </button>
      </div>

      {/* Stats */}
      {totalWeekCost > 0 && (
        <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(160px, 1fr))", gap: 10, marginBottom: 20 }}>
          <div style={{ background: "#0d0d0d", border: "1px solid #1a1a1a", borderRadius: 10, padding: "14px 16px" }}>
            <div style={{ fontSize: 11, color: "#555", marginBottom: 4 }}>THIS WEEK'S WASTE COST</div>
            <div style={{ fontSize: 24, fontWeight: 700, color: "#e05555" }}>${totalWeekCost.toFixed(2)}</div>
          </div>
          <div style={{ background: "#0d0d0d", border: "1px solid #1a1a1a", borderRadius: 10, padding: "14px 16px" }}>
            <div style={{ fontSize: 11, color: "#555", marginBottom: 4 }}>ITEMS WASTED (7 DAYS)</div>
            <div style={{ fontSize: 24, fontWeight: 700, color: "#e07030" }}>{weekEntries.length}</div>
          </div>
          {sortedWaste[0] && (
            <div style={{ background: "#0d0d0d", border: "1px solid #1a1a1a", borderRadius: 10, padding: "14px 16px" }}>
              <div style={{ fontSize: 11, color: "#555", marginBottom: 4 }}>TOP WASTE ITEM</div>
              <div style={{ fontSize: 16, fontWeight: 700, color: "#fff" }}>{sortedWaste[0][0]}</div>
              <div style={{ fontSize: 12, color: "#555" }}>${sortedWaste[0][1].cost.toFixed(2)} this week</div>
            </div>
          )}
        </div>
      )}

      {/* Add form */}
      {showAdd && (
        <div style={{ background: "#0d0d0d", border: `1px solid ${accent}40`, borderRadius: 12, padding: 20, marginBottom: 20 }}>
          <div style={{ fontSize: 14, fontWeight: 600, marginBottom: 14 }}>Log Waste Item</div>
          <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 10, marginBottom: 10 }}>
            <div>
              <div style={{ fontSize: 11, color: "#555", marginBottom: 4 }}>Item Name *</div>
              <input value={form.item_name} onChange={e => setForm(p => ({ ...p, item_name: e.target.value }))} placeholder="e.g. Chicken breast" style={inp} />
            </div>
            <div>
              <div style={{ fontSize: 11, color: "#555", marginBottom: 4 }}>Category</div>
              <select value={form.category} onChange={e => setForm(p => ({ ...p, category: e.target.value }))} style={inp}>
                {categories.map(c => <option key={c}>{c}</option>)}
              </select>
            </div>
            <div>
              <div style={{ fontSize: 11, color: "#555", marginBottom: 4 }}>Quantity</div>
              <input type="number" value={form.quantity} onChange={e => setForm(p => ({ ...p, quantity: e.target.value }))} placeholder="1" style={inp} />
            </div>
            <div>
              <div style={{ fontSize: 11, color: "#555", marginBottom: 4 }}>Unit</div>
              <select value={form.unit} onChange={e => setForm(p => ({ ...p, unit: e.target.value }))} style={inp}>
                {units.map(u => <option key={u}>{u}</option>)}
              </select>
            </div>
            <div>
              <div style={{ fontSize: 11, color: "#555", marginBottom: 4 }}>Estimated Cost ($)</div>
              <input type="number" value={form.estimated_cost} onChange={e => setForm(p => ({ ...p, estimated_cost: e.target.value }))} placeholder="0.00" style={inp} />
            </div>
            <div>
              <div style={{ fontSize: 11, color: "#555", marginBottom: 4 }}>Notes (optional)</div>
              <input value={form.notes} onChange={e => setForm(p => ({ ...p, notes: e.target.value }))} placeholder="Why it was wasted..." style={inp} />
            </div>
          </div>
          <div style={{ display: "flex", gap: 8 }}>
            <button onClick={addEntry} disabled={saving || !form.item_name} style={{ flex: 1, background: accentDark, border: `1px solid ${accent}`, borderRadius: 8, padding: "10px 0", color: accent, fontSize: 13, fontWeight: 600, cursor: "pointer", opacity: !form.item_name ? 0.5 : 1 }}>
              {saving ? "Saving..." : "Log Item"}
            </button>
            <button onClick={() => setShowAdd(false)} style={{ background: "#111", border: "1px solid #222", borderRadius: 8, padding: "10px 16px", color: "#888", fontSize: 13, cursor: "pointer" }}>Cancel</button>
          </div>
        </div>
      )}

      {/* Weekly insights */}
      {sortedWaste.length > 0 && (
        <div style={{ background: "#0d0d0d", border: "1px solid #1a1a1a", borderRadius: 12, padding: 18, marginBottom: 18 }}>
          <div style={{ fontSize: 11, fontWeight: 700, color: "#555", letterSpacing: 1, marginBottom: 12 }}>REDUCE NEXT WEEK — ORDER LESS OF THESE</div>
          {sortedWaste.slice(0, 5).map(([name, data]) => (
            <div key={name} style={{ display: "flex", justifyContent: "space-between", alignItems: "center", padding: "8px 0", borderBottom: "1px solid #111" }}>
              <div>
                <span style={{ color: "#fff", fontSize: 13 }}>{name}</span>
                <span style={{ color: "#555", fontSize: 12, marginLeft: 8 }}>{data.qty} {data.unit} wasted</span>
              </div>
              <span style={{ color: "#e05555", fontSize: 13, fontWeight: 600 }}>-${data.cost.toFixed(2)}</span>
            </div>
          ))}
        </div>
      )}

      {/* View toggle */}
      <div style={{ display: "flex", gap: 0, marginBottom: 16, borderBottom: "1px solid #1a1a1a" }}>
        {([["today", "Today"], ["week", "Last 7 Days"]] as const).map(([v, label]) => (
          <button key={v} onClick={() => setView(v)} style={{
            background: "none", border: "none", borderBottom: view === v ? `2px solid ${accent}` : "2px solid transparent",
            color: view === v ? "#fff" : "#555", fontSize: 13, fontWeight: view === v ? 600 : 400,
            cursor: "pointer", padding: "8px 16px", marginBottom: -1,
          }}>{label}</button>
        ))}
      </div>

      {/* Entries list */}
      {displayed.length === 0 ? (
        <div style={{ textAlign: "center", padding: "40px 24px", color: "#555", fontSize: 13 }}>
          {view === "today" ? "Nothing logged today. Tap \"Log Waste\" to record wasted items." : "No waste logged this week."}
        </div>
      ) : (
        <div style={{ display: "flex", flexDirection: "column", gap: 8 }}>
          {displayed.map(e => (
            <div key={e.id} style={{ display: "flex", alignItems: "center", gap: 14, background: "#0d0d0d", border: "1px solid #111", borderRadius: 10, padding: "12px 16px" }}>
              <div style={{ flex: 1 }}>
                <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
                  <span style={{ color: "#fff", fontSize: 14, fontWeight: 500 }}>{e.item_name}</span>
                  <span style={{ background: "#1a1a1a", color: "#666", padding: "1px 7px", borderRadius: 6, fontSize: 11 }}>{e.category}</span>
                  {e.date !== today && <span style={{ color: "#444", fontSize: 11 }}>{fmtDate(e.date)}</span>}
                </div>
                <div style={{ color: "#555", fontSize: 12, marginTop: 2 }}>
                  {e.quantity} {e.unit}{e.estimated_cost ? ` · $${e.estimated_cost.toFixed(2)} lost` : ""}{e.notes ? ` · ${e.notes}` : ""}
                </div>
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
