"use client"

import { useEffect, useState } from "react"
import { supabase } from "@/lib/supabase"

const ACCENT = "#c47a2b"
const ACCENT_BG = "#3a2010"
const ACCENT_BORDER = "#c47a2b40"

interface Item {
  id: string; tenant_id: string; name: string; category: string
  quantity: number; unit: string; reorder_level: number; cost_per_unit: number; notes: string
}

const CATEGORIES = ["Shampoo & Conditioner", "Grooming Tools", "Blades & Scissors", "Accessories", "Cleaning Supplies", "Other"]

const inputStyle: React.CSSProperties = {
  background: "#111", border: "1px solid #222", borderRadius: 8,
  padding: "9px 12px", color: "#fff", fontSize: 13, width: "100%",
  outline: "none", boxSizing: "border-box",
}

export default function GroomingInventoryPage() {
  const [items, setItems] = useState<Item[]>([])
  const [loading, setLoading] = useState(true)
  const [tenantId, setTenantId] = useState<string | null>(null)
  const [filterCat, setFilterCat] = useState("All")
  const [showAdd, setShowAdd] = useState(false)
  const [editingId, setEditingId] = useState<string | null>(null)
  const [saving, setSaving] = useState(false)
  const [form, setForm] = useState({ name: "", category: CATEGORIES[0], quantity: "", unit: "bottles", reorder_level: "5", cost_per_unit: "", notes: "" })
  const [editForm, setEditForm] = useState({ name: "", category: "", quantity: "", unit: "", reorder_level: "", cost_per_unit: "", notes: "" })

  useEffect(() => {
    supabase.auth.getUser().then(async ({ data: { user } }) => {
      if (!user) return
      const { data: prof } = await supabase.from("profiles").select("tenant_id").eq("id", user.id).single()
      const tid = prof?.tenant_id ?? null
      setTenantId(tid)
      if (tid) {
        const { data } = await supabase.from("grooming_inventory").select("*").eq("tenant_id", tid).order("category").order("name")
        setItems(data ?? [])
      }
      setLoading(false)
    })
  }, [])

  async function addItem(e: React.FormEvent) {
    e.preventDefault()
    if (!tenantId) return
    setSaving(true)
    const { data } = await supabase.from("grooming_inventory").insert({
      tenant_id: tenantId,
      name: form.name.trim(),
      category: form.category,
      quantity: parseInt(form.quantity) || 0,
      unit: form.unit.trim() || "units",
      reorder_level: parseInt(form.reorder_level) || 5,
      cost_per_unit: parseFloat(form.cost_per_unit) || 0,
      notes: form.notes.trim(),
    }).select().single()
    if (data) setItems(prev => [...prev, data as Item].sort((a, b) => a.category.localeCompare(b.category) || a.name.localeCompare(b.name)))
    setForm({ name: "", category: CATEGORIES[0], quantity: "", unit: "bottles", reorder_level: "5", cost_per_unit: "", notes: "" })
    setShowAdd(false)
    setSaving(false)
  }

  async function saveEdit(id: string) {
    setSaving(true)
    const { data } = await supabase.from("grooming_inventory").update({
      name: editForm.name.trim(),
      category: editForm.category,
      quantity: parseInt(editForm.quantity) || 0,
      unit: editForm.unit.trim(),
      reorder_level: parseInt(editForm.reorder_level) || 5,
      cost_per_unit: parseFloat(editForm.cost_per_unit) || 0,
      notes: editForm.notes.trim(),
    }).eq("id", id).select().single()
    if (data) setItems(prev => prev.map(i => i.id === id ? data as Item : i))
    setEditingId(null)
    setSaving(false)
  }

  async function adjustQty(item: Item, delta: number) {
    const newQty = Math.max(0, item.quantity + delta)
    const { data } = await supabase.from("grooming_inventory").update({ quantity: newQty }).eq("id", item.id).select().single()
    if (data) setItems(prev => prev.map(i => i.id === item.id ? data as Item : i))
  }

  async function deleteItem(id: string) {
    if (!confirm("Delete this item?")) return
    await supabase.from("grooming_inventory").delete().eq("id", id)
    setItems(prev => prev.filter(i => i.id !== id))
  }

  const allCats = ["All", ...CATEGORIES]
  const filtered = filterCat === "All" ? items : items.filter(i => i.category === filterCat)
  const lowStock = items.filter(i => i.quantity <= i.reorder_level)
  const totalValue = items.reduce((s, i) => s + i.quantity * i.cost_per_unit, 0)

  return (
    <div style={{ padding: 32, maxWidth: 900, margin: "0 auto" }}>
      <div style={{ display: "flex", justifyContent: "space-between", alignItems: "flex-start", marginBottom: 8 }}>
        <div>
          <h1 style={{ fontSize: 24, fontWeight: 800, marginBottom: 4 }}>Inventory</h1>
          <p style={{ color: "#555", fontSize: 14 }}>Track grooming supplies and get reorder alerts</p>
        </div>
        <button onClick={() => { setShowAdd(!showAdd); setForm({ name: "", category: CATEGORIES[0], quantity: "", unit: "bottles", reorder_level: "5", cost_per_unit: "", notes: "" }) }}
          style={{ background: ACCENT_BG, border: `1px solid ${ACCENT}`, borderRadius: 8, padding: "10px 18px", color: ACCENT, fontSize: 13, fontWeight: 700, cursor: "pointer", marginTop: 4 }}>
          + Add Item
        </button>
      </div>

      {/* Summary */}
      <div style={{ display: "flex", gap: 12, margin: "20px 0" }}>
        {[
          { label: "Total Items", value: items.length, color: ACCENT },
          { label: "Low Stock", value: lowStock.length, color: lowStock.length > 0 ? "#e05555" : "#50c8a0" },
          { label: "Inventory Value", value: `$${totalValue.toFixed(2)}`, color: "#50c8a0" },
        ].map(s => (
          <div key={s.label} style={{ background: "#0a0a0a", border: "1px solid #111", borderRadius: 12, padding: "12px 20px", flex: 1, textAlign: "center" }}>
            <div style={{ fontSize: 22, fontWeight: 900, color: s.color }}>{s.value}</div>
            <div style={{ fontSize: 10, color: "#444", fontWeight: 700, textTransform: "uppercase", letterSpacing: 0.5, marginTop: 2 }}>{s.label}</div>
          </div>
        ))}
      </div>

      {/* Low stock alert banner */}
      {lowStock.length > 0 && (
        <div style={{ background: "#2a0e0e", border: "1px solid #e0555540", borderRadius: 10, padding: "10px 16px", marginBottom: 16, display: "flex", gap: 10, alignItems: "center" }}>
          <span style={{ color: "#e05555", fontWeight: 700, fontSize: 13 }}> Reorder needed:</span>
          <span style={{ color: "#e07070", fontSize: 13 }}>{lowStock.map(i => i.name).join(", ")}</span>
        </div>
      )}

      {/* Add form */}
      {showAdd && (
        <form onSubmit={addItem} style={{ background: "#0a0a0a", border: `1px solid ${ACCENT_BORDER}`, borderRadius: 12, padding: 20, marginBottom: 20 }}>
          <div style={{ display: "grid", gridTemplateColumns: "2fr 1fr 1fr 1fr 1fr", gap: 12, marginBottom: 12 }}>
            <div>
              <div style={{ fontSize: 11, color: "#555", fontWeight: 700, textTransform: "uppercase" as const, marginBottom: 5 }}>Product Name</div>
              <input required value={form.name} onChange={e => setForm(f => ({ ...f, name: e.target.value }))} placeholder="e.g. Oatmeal Shampoo" style={inputStyle} />
            </div>
            <div>
              <div style={{ fontSize: 11, color: "#555", fontWeight: 700, textTransform: "uppercase" as const, marginBottom: 5 }}>Qty</div>
              <input required type="number" min="0" value={form.quantity} onChange={e => setForm(f => ({ ...f, quantity: e.target.value }))} placeholder="0" style={inputStyle} />
            </div>
            <div>
              <div style={{ fontSize: 11, color: "#555", fontWeight: 700, textTransform: "uppercase" as const, marginBottom: 5 }}>Unit</div>
              <input value={form.unit} onChange={e => setForm(f => ({ ...f, unit: e.target.value }))} placeholder="bottles" style={inputStyle} />
            </div>
            <div>
              <div style={{ fontSize: 11, color: "#555", fontWeight: 700, textTransform: "uppercase" as const, marginBottom: 5 }}>Reorder At</div>
              <input type="number" min="0" value={form.reorder_level} onChange={e => setForm(f => ({ ...f, reorder_level: e.target.value }))} placeholder="5" style={inputStyle} />
            </div>
            <div>
              <div style={{ fontSize: 11, color: "#555", fontWeight: 700, textTransform: "uppercase" as const, marginBottom: 5 }}>Cost/Unit</div>
              <input type="number" min="0" step="0.01" value={form.cost_per_unit} onChange={e => setForm(f => ({ ...f, cost_per_unit: e.target.value }))} placeholder="0.00" style={inputStyle} />
            </div>
          </div>
          <div style={{ display: "grid", gridTemplateColumns: "1fr 2fr", gap: 12, marginBottom: 12 }}>
            <div>
              <div style={{ fontSize: 11, color: "#555", fontWeight: 700, textTransform: "uppercase" as const, marginBottom: 5 }}>Category</div>
              <select value={form.category} onChange={e => setForm(f => ({ ...f, category: e.target.value }))} style={inputStyle}>
                {CATEGORIES.map(c => <option key={c} value={c}>{c}</option>)}
              </select>
            </div>
            <div>
              <div style={{ fontSize: 11, color: "#555", fontWeight: 700, textTransform: "uppercase" as const, marginBottom: 5 }}>Notes</div>
              <input value={form.notes} onChange={e => setForm(f => ({ ...f, notes: e.target.value }))} placeholder="Supplier, brand, etc." style={inputStyle} />
            </div>
          </div>
          <div style={{ display: "flex", gap: 8 }}>
            <button type="submit" disabled={saving}
              style={{ background: ACCENT_BG, border: `1px solid ${ACCENT}`, borderRadius: 8, padding: "10px 20px", color: ACCENT, fontSize: 13, fontWeight: 700, cursor: "pointer" }}>
              {saving ? "Saving..." : "Add Item"}
            </button>
            <button type="button" onClick={() => setShowAdd(false)}
              style={{ background: "#111", border: "1px solid #222", borderRadius: 8, padding: "10px 16px", color: "#666", fontSize: 13, cursor: "pointer" }}>Cancel</button>
          </div>
        </form>
      )}

      {loading && <p style={{ color: "#555", fontSize: 14 }}>Loading...</p>}

      {!loading && items.length === 0 && (
        <div style={{ background: "#0a0a0a", border: "1px solid #111", borderRadius: 14, padding: 48, textAlign: "center" }}>
          <p style={{ color: "#555", fontSize: 14, marginBottom: 8 }}>No inventory items yet.</p>
          <p style={{ color: "#333", fontSize: 13 }}>Add shampoos, tools, blades and other supplies to track stock levels.</p>
        </div>
      )}

      {items.length > 0 && (
        <>
          {/* Category filter */}
          <div style={{ display: "flex", gap: 6, flexWrap: "wrap", marginBottom: 16 }}>
            {allCats.map(c => (
              <button key={c} onClick={() => setFilterCat(c)} style={{
                padding: "5px 12px", borderRadius: 20, fontSize: 12, fontWeight: 600, cursor: "pointer",
                background: filterCat === c ? ACCENT_BG : "#111",
                border: `1px solid ${filterCat === c ? ACCENT : "#222"}`,
                color: filterCat === c ? ACCENT : "#666",
              }}>{c}</button>
            ))}
          </div>

          <div style={{ background: "#0a0a0a", border: "1px solid #111", borderRadius: 14, overflow: "hidden" }}>
            <div style={{ display: "grid", gridTemplateColumns: "2fr 1fr 1fr 1fr 120px 80px", gap: 8, padding: "10px 20px", borderBottom: "1px solid #111", background: "#080808" }}>
              {["Product", "Stock", "Unit", "Cost/Unit", "Quick Adjust", ""].map(h => (
                <div key={h} style={{ fontSize: 10, color: "#444", fontWeight: 700, textTransform: "uppercase" as const, letterSpacing: 0.5 }}>{h}</div>
              ))}
            </div>

            {filtered.map((item, i) => {
              const isLow = item.quantity <= item.reorder_level
              return (
                <div key={item.id} style={{ borderBottom: i < filtered.length - 1 ? "1px solid #0d0d0d" : "none", background: isLow ? "#1a0a0a" : "transparent" }}>
                  {editingId === item.id ? (
                    <div style={{ padding: "12px 16px", display: "grid", gridTemplateColumns: "2fr 1fr 1fr 1fr 120px 80px", gap: 8, alignItems: "center" }}>
                      <input autoFocus value={editForm.name} onChange={e => setEditForm(f => ({ ...f, name: e.target.value }))} style={{ ...inputStyle, padding: "6px 8px", fontSize: 12 }} />
                      <input type="number" min="0" value={editForm.quantity} onChange={e => setEditForm(f => ({ ...f, quantity: e.target.value }))} style={{ ...inputStyle, padding: "6px 8px", fontSize: 12 }} />
                      <input value={editForm.unit} onChange={e => setEditForm(f => ({ ...f, unit: e.target.value }))} style={{ ...inputStyle, padding: "6px 8px", fontSize: 12 }} />
                      <input type="number" min="0" step="0.01" value={editForm.cost_per_unit} onChange={e => setEditForm(f => ({ ...f, cost_per_unit: e.target.value }))} style={{ ...inputStyle, padding: "6px 8px", fontSize: 12 }} />
                      <div />
                      <div style={{ display: "flex", gap: 4 }}>
                        <button onClick={() => saveEdit(item.id)} disabled={saving}
                          style={{ background: ACCENT_BG, border: `1px solid ${ACCENT}`, borderRadius: 6, padding: "5px 10px", color: ACCENT, fontSize: 11, fontWeight: 700, cursor: "pointer" }}>
                          {saving ? "..." : "Save"}
                        </button>
                        <button onClick={() => setEditingId(null)}
                          style={{ background: "#111", border: "1px solid #222", borderRadius: 6, padding: "5px 8px", color: "#666", fontSize: 11, cursor: "pointer" }}>×</button>
                      </div>
                    </div>
                  ) : (
                    <div style={{ padding: "14px 20px", display: "grid", gridTemplateColumns: "2fr 1fr 1fr 1fr 120px 80px", gap: 8, alignItems: "center" }}>
                      <div>
                        <div style={{ fontSize: 14, fontWeight: 600, color: "#fff" }}>{item.name}</div>
                        <div style={{ fontSize: 11, color: "#444", marginTop: 2 }}>{item.category}{item.notes ? ` · ${item.notes}` : ""}</div>
                      </div>
                      <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
                        <span style={{ fontSize: 18, fontWeight: 900, color: isLow ? "#e05555" : "#fff" }}>{item.quantity}</span>
                        {isLow && <span style={{ background: "#e0555522", color: "#e05555", borderRadius: 4, padding: "1px 6px", fontSize: 10, fontWeight: 700 }}>LOW</span>}
                      </div>
                      <div style={{ fontSize: 13, color: "#666" }}>{item.unit}</div>
                      <div style={{ fontSize: 13, color: item.cost_per_unit > 0 ? "#50c8a0" : "#444" }}>
                        {item.cost_per_unit > 0 ? `$${Number(item.cost_per_unit).toFixed(2)}` : "—"}
                      </div>
                      <div style={{ display: "flex", gap: 6, alignItems: "center" }}>
                        <button onClick={() => adjustQty(item, -1)} style={{ background: "#1a0a0a", border: "1px solid #e05555", borderRadius: 6, padding: "4px 9px", color: "#e05555", fontSize: 13, fontWeight: 700, cursor: "pointer" }}>−1</button>
                        <button onClick={() => adjustQty(item, 1)} style={{ background: ACCENT_BG, border: `1px solid ${ACCENT}`, borderRadius: 6, padding: "4px 9px", color: ACCENT, fontSize: 13, fontWeight: 700, cursor: "pointer" }}>+1</button>
                      </div>
                      <div style={{ display: "flex", gap: 4 }}>
                        <button onClick={() => { setEditingId(item.id); setEditForm({ name: item.name, category: item.category, quantity: String(item.quantity), unit: item.unit, reorder_level: String(item.reorder_level), cost_per_unit: String(item.cost_per_unit), notes: item.notes ?? "" }) }}
                          style={{ background: "#111", border: "1px solid #1a1a1a", borderRadius: 6, padding: "4px 8px", color: "#666", fontSize: 11, cursor: "pointer" }}>Edit</button>
                        <button onClick={() => deleteItem(item.id)}
                          style={{ background: "none", border: "none", color: "#333", fontSize: 16, cursor: "pointer", padding: "0 2px" }}>×</button>
                      </div>
                    </div>
                  )}
                </div>
              )
            })}

            <div style={{ padding: "12px 20px", borderTop: "1px solid #111", background: "#080808", display: "flex", justifyContent: "space-between" }}>
              <span style={{ fontSize: 12, color: "#444" }}>{filtered.length} items shown · {lowStock.length} low stock</span>
              <span style={{ fontSize: 12, color: "#444" }}>Total value: ${totalValue.toFixed(2)}</span>
            </div>
          </div>
        </>
      )}
    </div>
  )
}
