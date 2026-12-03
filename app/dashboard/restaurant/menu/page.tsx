"use client"

import { useEffect, useState } from "react"
import { supabase } from "@/lib/supabase"
import { Plus, Edit2, Trash2, Eye, EyeOff } from "lucide-react"
import ScanPhotoModal, { ScannedItem, ScannedMenuItem } from "@/app/components/ScanPhotoModal"

const ACCENT = "#e05555"
const CATEGORIES = ["Protein", "Side", "Drink", "Appetizer", "Dessert", "Specials", "Other", "Custom..."]

interface MenuItem {
  id: string; name: string; category: string; price: number
  description: string | null; batch_size: number; prep_time_minutes: number; active: boolean
}

const inp: React.CSSProperties = {
  width: "100%", background: "var(--c-raised)", border: "1px solid var(--c-border)", borderRadius: 6,
  padding: "8px 10px", color: "var(--c-text)", fontSize: 13, outline: "none", boxSizing: "border-box",
}

export default function MenuManagerPage() {
  const [tenantId, setTenantId] = useState("")
  const [items, setItems] = useState<MenuItem[]>([])
  const [loading, setLoading] = useState(true)
  const [filter, setFilter] = useState<"all" | "active" | "inactive">("all")
  const [showModal, setShowModal] = useState(false)
  const [editing, setEditing] = useState<MenuItem | null>(null)
  const [saving, setSaving] = useState(false)
  const [form, setForm] = useState({ name: "", category: "Protein", price: "", description: "", batch_size: "30", prep_time_minutes: "20", active: true })
  const [customCategory, setCustomCategory] = useState("")
  const [showScan, setShowScan] = useState(false)

  useEffect(() => {
    supabase.auth.getUser().then(async ({ data }) => {
      if (!data.user) return
      const { data: prof } = await supabase.from("profiles").select("tenant_id").eq("id", data.user.id).single()
      if (prof?.tenant_id) {
        setTenantId(prof.tenant_id)
        const { data: rows } = await supabase.from("menu_items").select("*").eq("tenant_id", prof.tenant_id).order("category").order("name")
        setItems(rows ?? [])
      }
      setLoading(false)
    })
  }, [])

  function openAdd() {
    setEditing(null)
    setCustomCategory("")
    setForm({ name: "", category: "Protein", price: "", description: "", batch_size: "30", prep_time_minutes: "20", active: true })
    setShowModal(true)
  }
  function openEdit(item: MenuItem) {
    setEditing(item)
    const isCustom = !CATEGORIES.slice(0, -1).includes(item.category)
    setCustomCategory(isCustom ? item.category : "")
    setForm({ name: item.name, category: isCustom ? "Custom..." : item.category, price: String(item.price || ""), description: item.description || "", batch_size: String(item.batch_size || 30), prep_time_minutes: String(item.prep_time_minutes || 20), active: item.active })
    setShowModal(true)
  }

  async function save() {
    if (!form.name || !tenantId) return
    setSaving(true)
    const finalCategory = form.category === "Custom..." ? (customCategory.trim() || "Other") : form.category
    const payload = { tenant_id: tenantId, name: form.name, category: finalCategory, price: parseFloat(form.price) || 0, description: form.description || null, batch_size: parseInt(form.batch_size) || 30, prep_time_minutes: parseInt(form.prep_time_minutes) || 20, active: form.active }
    if (editing) {
      const { data } = await supabase.from("menu_items").update(payload).eq("id", editing.id).select().single()
      if (data) setItems(prev => prev.map(i => i.id === editing.id ? data : i))
    } else {
      const { data, error } = await supabase.from("menu_items").insert(payload).select().single()
      if (error) { alert("Failed: " + error.message); setSaving(false); return }
      if (data) setItems(prev => [...prev, data])
    }
    setSaving(false); setShowModal(false)
  }

  async function toggleActive(item: MenuItem) {
    await supabase.from("menu_items").update({ active: !item.active }).eq("id", item.id)
    setItems(prev => prev.map(i => i.id === item.id ? { ...i, active: !i.active } : i))
  }

  async function handleScanConfirm(scanned: ScannedItem[]) {
    if (!tenantId) return
    const toInsert = scanned.map(item => {
      const m = item as ScannedMenuItem
      return { tenant_id: tenantId, name: m.name.trim(), category: m.category || "Other", price: m.price ?? 0, description: m.description || null, batch_size: 30, prep_time_minutes: 20, active: true }
    })
    const { data } = await supabase.from("menu_items").insert(toInsert).select()
    if (data) setItems(prev => [...prev, ...(data as MenuItem[])])
    setShowScan(false)
  }

  async function deleteItem(id: string) {
    if (!confirm("Delete this item?")) return
    await supabase.from("menu_items").delete().eq("id", id)
    setItems(prev => prev.filter(i => i.id !== id))
  }

  const filtered = items.filter(i => filter === "all" || (filter === "active" ? i.active : !i.active))
  const cats = [...new Set(filtered.map(i => i.category))]
  const counts = { all: items.length, active: items.filter(i => i.active).length, inactive: items.filter(i => !i.active).length }

  if (loading) return <div style={{ padding: 40, color: "#555", fontSize: 14 }}>Loading...</div>

  return (
    <div style={{ padding: 24, maxWidth: 860, margin: "0 auto" }}>
      <div style={{ display: "flex", alignItems: "flex-start", justifyContent: "space-between", marginBottom: 20, flexWrap: "wrap", gap: 12 }}>
        <div>
          <h1 style={{ fontSize: 22, fontWeight: 700, margin: 0 }}>Menu</h1>
          <p style={{ color: "var(--c-dim)", fontSize: 13, marginTop: 4 }}>{counts.active} active · {counts.inactive} hidden · Edit prices and details</p>
        </div>
        <div style={{ display: "flex", gap: 8 }}>
          <button onClick={() => setShowScan(true)} style={{ background: "#0d1117", border: "1px solid #30363d", borderRadius: 8, padding: "8px 14px", color: "#888", fontSize: 13, cursor: "pointer", display: "flex", alignItems: "center", gap: 6 }}>
            📷 Scan Menu
          </button>
          <button onClick={openAdd} style={{ background: ACCENT, border: "none", borderRadius: 8, padding: "8px 16px", color: "#fff", fontSize: 13, fontWeight: 700, cursor: "pointer", display: "flex", alignItems: "center", gap: 6 }}>
            <Plus size={14} /> Add Item
          </button>
        </div>
      </div>

      <div style={{ display: "flex", borderBottom: "1px solid #1a1a1a", marginBottom: 20 }}>
        {(["all", "active", "inactive"] as const).map(f => (
          <button key={f} onClick={() => setFilter(f)} style={{ background: "none", border: "none", borderBottom: filter === f ? `2px solid ${ACCENT}` : "2px solid transparent", color: filter === f ? "var(--c-text)" : "var(--c-dim)", fontSize: 13, fontWeight: filter === f ? 600 : 400, cursor: "pointer", padding: "8px 16px", marginBottom: -1, textTransform: "capitalize" }}>
            {f} ({counts[f]})
          </button>
        ))}
      </div>

      {filtered.length === 0 ? (
        <div style={{ textAlign: "center", padding: "48px 24px", color: "#555", fontSize: 13 }}>
          {items.length === 0 ? "No menu items yet. Add your first item to get started." : "No items match this filter."}
        </div>
      ) : (
        cats.map(cat => (
          <div key={cat} style={{ marginBottom: 24 }}>
            <div style={{ fontSize: 10, fontWeight: 700, color: "#444", letterSpacing: 1, textTransform: "uppercase", marginBottom: 10 }}>{cat}</div>
            <div style={{ display: "flex", flexDirection: "column", gap: 6 }}>
              {filtered.filter(i => i.category === cat).map(item => (
                <div key={item.id} style={{ background: "var(--c-surface)", border: "1px solid var(--c-raised)", borderRadius: 10, padding: "12px 16px", display: "flex", alignItems: "center", gap: 12, opacity: item.active ? 1 : 0.5 }}>
                  <div style={{ flex: 1, minWidth: 0 }}>
                    <div style={{ display: "flex", alignItems: "center", gap: 8, flexWrap: "wrap" }}>
                      <span style={{ color: "var(--c-text)", fontSize: 14, fontWeight: 500 }}>{item.name}</span>
                      {!item.active && <span style={{ background: "var(--c-subtle)", color: "var(--c-dim)", padding: "1px 6px", borderRadius: 4, fontSize: 10 }}>Hidden</span>}
                    </div>
                    <div style={{ color: "var(--c-faint)", fontSize: 12, marginTop: 2, display: "flex", gap: 10 }}>
                      {item.price > 0 && <span style={{ color: "#50c8a0", fontWeight: 600 }}>${item.price.toFixed(2)}</span>}
                      {item.description && <span>{item.description}</span>}
                    </div>
                  </div>
                  <div style={{ display: "flex", gap: 4, alignItems: "center" }}>
                    <button onClick={() => toggleActive(item)} title={item.active ? "Hide" : "Show"} style={{ background: "none", border: "none", color: item.active ? "#50c8a0" : "var(--c-faint)", cursor: "pointer", padding: 4 }}>
                      {item.active ? <Eye size={15} /> : <EyeOff size={15} />}
                    </button>
                    <button onClick={() => openEdit(item)} style={{ background: "none", border: "none", color: "var(--c-dim)", cursor: "pointer", padding: 4 }}><Edit2 size={14} /></button>
                    <button onClick={() => deleteItem(item.id)} style={{ background: "none", border: "none", color: "var(--c-faint)", cursor: "pointer", padding: 4 }}><Trash2 size={14} /></button>
                  </div>
                </div>
              ))}
            </div>
          </div>
        ))
      )}

      {showModal && (
        <div style={{ position: "fixed", inset: 0, background: "rgba(0,0,0,0.85)", zIndex: 200, display: "flex", alignItems: "flex-end", justifyContent: "center" }} onClick={e => { if (e.target === e.currentTarget) setShowModal(false) }}>
          <div style={{ background: "var(--c-surface)", border: "1px solid var(--c-border)", borderRadius: "20px 20px 0 0", padding: 24, width: "100%", maxWidth: 480, maxHeight: "85vh", overflowY: "auto" }}>
            <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: 20 }}>
              <div style={{ fontSize: 16, fontWeight: 700 }}>{editing ? "Edit Item" : "Add Menu Item"}</div>
              <button onClick={() => setShowModal(false)} style={{ background: "var(--c-raised)", border: "1px solid var(--c-border)", borderRadius: 8, width: 32, height: 32, color: "var(--c-muted)", cursor: "pointer", fontSize: 16 }}>×</button>
            </div>
            <div style={{ display: "flex", flexDirection: "column", gap: 12 }}>
              <div><div style={{ fontSize: 11, color: "#555", marginBottom: 4 }}>Item Name *</div><input value={form.name} onChange={e => setForm(p => ({ ...p, name: e.target.value }))} placeholder="e.g. Grilled Chicken" style={inp} /></div>
              <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 10 }}>
                <div>
                  <div style={{ fontSize: 11, color: "#555", marginBottom: 4 }}>Category</div>
                  <select value={form.category} onChange={e => { setForm(p => ({ ...p, category: e.target.value })); if (e.target.value !== "Custom...") setCustomCategory("") }} style={inp}>
                    {CATEGORIES.map(c => <option key={c}>{c}</option>)}
                  </select>
                  {form.category === "Custom..." && (
                    <input value={customCategory} onChange={e => setCustomCategory(e.target.value)} placeholder="Type category name..." style={{ ...inp, marginTop: 6 }} autoFocus />
                  )}
                </div>
                <div><div style={{ fontSize: 11, color: "#555", marginBottom: 4 }}>Price ($)</div><input type="number" value={form.price} onChange={e => setForm(p => ({ ...p, price: e.target.value }))} min="0" step="0.01" placeholder="0.00" style={inp} /></div>
              </div>
              <div><div style={{ fontSize: 11, color: "#555", marginBottom: 4 }}>Description</div><input value={form.description} onChange={e => setForm(p => ({ ...p, description: e.target.value }))} placeholder="Short description (optional)" style={inp} /></div>
              <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 10 }}>
                <div><div style={{ fontSize: 11, color: "#555", marginBottom: 4 }}>Batch size</div><input type="number" value={form.batch_size} onChange={e => setForm(p => ({ ...p, batch_size: e.target.value }))} min="1" style={inp} /></div>
                <div><div style={{ fontSize: 11, color: "#555", marginBottom: 4 }}>Prep time (mins)</div><input type="number" value={form.prep_time_minutes} onChange={e => setForm(p => ({ ...p, prep_time_minutes: e.target.value }))} min="1" style={inp} /></div>
              </div>
              <label style={{ display: "flex", alignItems: "center", gap: 10, cursor: "pointer" }}>
                <input type="checkbox" checked={form.active} onChange={e => setForm(p => ({ ...p, active: e.target.checked }))} style={{ accentColor: ACCENT, width: 16, height: 16 }} />
                <span style={{ color: "#888", fontSize: 13 }}>Show in Live Sales</span>
              </label>
              <button onClick={save} disabled={saving || !form.name} style={{ background: ACCENT, border: "none", borderRadius: 10, padding: "13px 0", color: "#fff", fontSize: 14, fontWeight: 700, cursor: "pointer", opacity: !form.name ? 0.5 : 1, marginTop: 4 }}>
                {saving ? "Saving..." : editing ? "Save Changes" : "Add to Menu"}
              </button>
            </div>
          </div>
        </div>
      )}

      {showScan && (
        <ScanPhotoModal
          businessType="restaurant"
          accent={ACCENT}
          onConfirm={handleScanConfirm}
          onClose={() => setShowScan(false)}
        />
      )}
    </div>
  )
}
