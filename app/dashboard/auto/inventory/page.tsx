"use client"

import { useState, useEffect, useCallback } from "react"
import { supabase } from "@/lib/supabase"
import { Package, Plus, X, Search, AlertTriangle, Edit2, Trash2 } from "lucide-react"

const ACCENT = "#E74C3C"
const CATEGORIES = ["Engine", "Brakes", "Transmission", "Suspension", "Electrical", "Filters", "Tires", "Body", "Fluids", "Tools", "Other"]
const INPUT: React.CSSProperties = { width: "100%", padding: "10px 12px", background: "#1a1a1a", border: "1px solid #2a2a2a", borderRadius: 8, color: "#fff", fontSize: 14, outline: "none", boxSizing: "border-box" }
const LABEL: React.CSSProperties = { display: "block", fontSize: 12, color: "#888", marginBottom: 6, fontWeight: 500 }

function Modal({ open, onClose, title, children }: any) {
  if (!open) return null
  return (
    <div style={{ position: "fixed", inset: 0, background: "rgba(0,0,0,0.85)", zIndex: 100, display: "flex", alignItems: "center", justifyContent: "center", padding: 20 }}>
      <div style={{ background: "#0d0d0d", border: "1px solid #1a1a1a", borderRadius: 16, padding: 28, width: "100%", maxWidth: 540, maxHeight: "90vh", overflowY: "auto" }}>
        <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", marginBottom: 24 }}>
          <h2 style={{ fontSize: 18, fontWeight: 700, color: "#fff", margin: 0 }}>{title}</h2>
          <button onClick={onClose} style={{ background: "none", border: "none", color: "#666", cursor: "pointer" }}><X size={20} /></button>
        </div>
        {children}
      </div>
    </div>
  )
}

const blank = { name: "", part_number: "", category: "Other", quantity: "0", reorder_level: "2", cost: "", sell_price: "", supplier: "", location: "", notes: "" }

export default function InventoryPage() {
  const [userId, setUserId] = useState("")
  const [tenantId, setTenantId] = useState("")
  const [items, setItems] = useState<any[]>([])
  const [loading, setLoading] = useState(true)
  const [search, setSearch] = useState("")
  const [filterCat, setFilterCat] = useState("all")
  const [modal, setModal] = useState(false)
  const [editing, setEditing] = useState<any>(null)
  const [form, setForm] = useState({ ...blank })
  const [saving, setSaving] = useState(false)

  const load = useCallback(async (uid: string) => {
    const { data } = await supabase.from("auto_inventory").select("*").eq("user_id", uid).order("name")
    setItems(data ?? [])
    setLoading(false)
  }, [])

  useEffect(() => {
    supabase.auth.getUser().then(async ({ data }) => {
      if (!data.user) return
      const uid = data.user.id; setUserId(uid)
      const { data: p } = await supabase.from("profiles").select("tenant_id").eq("id", uid).single()
      setTenantId(p?.tenant_id ?? "")
      load(uid)
    })
  }, [load])

  function openNew() { setEditing(null); setForm({ ...blank }); setModal(true) }
  function openEdit(i: any) {
    setEditing(i)
    setForm({ name: i.name, part_number: i.part_number ?? "", category: i.category ?? "Other", quantity: String(i.quantity ?? 0), reorder_level: String(i.reorder_level ?? 2), cost: i.cost ? String(i.cost) : "", sell_price: i.sell_price ? String(i.sell_price) : "", supplier: i.supplier ?? "", location: i.location ?? "", notes: i.notes ?? "" })
    setModal(true)
  }

  async function save() {
    if (!form.name.trim()) return
    setSaving(true)
    const payload = { ...form, user_id: userId, tenant_id: tenantId, quantity: parseInt(form.quantity) || 0, reorder_level: parseInt(form.reorder_level) || 2, cost: form.cost ? parseFloat(form.cost) : null, sell_price: form.sell_price ? parseFloat(form.sell_price) : null }
    if (editing) {
      const { data } = await supabase.from("auto_inventory").update(payload).eq("id", editing.id).select().single()
      if (data) setItems(prev => prev.map(i => i.id === editing.id ? data : i))
    } else {
      const { data } = await supabase.from("auto_inventory").insert([payload]).select().single()
      if (data) setItems(prev => [...prev, data].sort((a, b) => a.name.localeCompare(b.name)))
    }
    setSaving(false); setModal(false)
  }

  async function adjustQty(id: string, delta: number) {
    const item = items.find(i => i.id === id)
    if (!item) return
    const qty = Math.max(0, (item.quantity ?? 0) + delta)
    await supabase.from("auto_inventory").update({ quantity: qty }).eq("id", id)
    setItems(prev => prev.map(i => i.id === id ? { ...i, quantity: qty } : i))
  }

  async function remove(id: string) {
    if (!confirm("Delete this item?")) return
    await supabase.from("auto_inventory").delete().eq("id", id)
    setItems(prev => prev.filter(i => i.id !== id))
  }

  const filtered = items.filter(i => {
    if (filterCat !== "all" && i.category !== filterCat) return false
    if (!search) return true
    const q = search.toLowerCase()
    return (i.name ?? "").toLowerCase().includes(q) || (i.part_number ?? "").toLowerCase().includes(q) || (i.supplier ?? "").toLowerCase().includes(q)
  })

  const lowStock = items.filter(i => (i.quantity ?? 0) <= (i.reorder_level ?? 2))

  return (
    <div>
      <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", marginBottom: 28, flexWrap: "wrap", gap: 12 }}>
        <div>
          <h1 style={{ fontSize: 24, fontWeight: 700, margin: 0 }}>Inventory</h1>
          <p style={{ color: "#666", fontSize: 14, margin: "4px 0 0" }}>
            {items.length} parts
            {lowStock.length > 0 && <span style={{ color: "#f39c12", fontWeight: 600 }}> · {lowStock.length} low stock</span>}
          </p>
        </div>
        <button onClick={openNew} style={{ display: "flex", alignItems: "center", gap: 8, padding: "10px 18px", background: ACCENT, border: "none", borderRadius: 8, color: "#fff", cursor: "pointer", fontSize: 14, fontWeight: 600 }}>
          <Plus size={16} /> Add Part
        </button>
      </div>

      {lowStock.length > 0 && (
        <div style={{ background: "#1a1100", border: "1px solid #f39c1222", borderRadius: 10, padding: "12px 16px", marginBottom: 20, display: "flex", alignItems: "center", gap: 10 }}>
          <AlertTriangle size={16} color="#f39c12" />
          <span style={{ fontSize: 14, color: "#f39c12" }}>
            {lowStock.length} item{lowStock.length > 1 ? "s" : ""} at or below reorder level: {lowStock.map(i => i.name).join(", ")}
          </span>
        </div>
      )}

      <div style={{ display: "flex", gap: 10, marginBottom: 20, flexWrap: "wrap" }}>
        <div style={{ position: "relative", flex: 1, minWidth: 200 }}>
          <Search size={14} style={{ position: "absolute", left: 12, top: "50%", transform: "translateY(-50%)", color: "#555" }} />
          <input style={{ ...INPUT, paddingLeft: 36 }} placeholder="Search parts, part numbers..." value={search} onChange={e => setSearch(e.target.value)} />
        </div>
        <select style={{ ...INPUT, width: "auto", minWidth: 140, appearance: "none" }} value={filterCat} onChange={e => setFilterCat(e.target.value)}>
          <option value="all">All Categories</option>
          {CATEGORIES.map(c => <option key={c} value={c}>{c}</option>)}
        </select>
      </div>

      {loading ? <div style={{ textAlign: "center", padding: 60, color: "#555" }}>Loading...</div> :
        filtered.length === 0 ? (
          <div style={{ background: "#0d0d0d", border: "1px solid #1a1a1a", borderRadius: 12, padding: 48, textAlign: "center" }}>
            <Package size={40} color="#333" style={{ marginBottom: 12 }} />
            <p style={{ color: "#666", margin: "0 0 16px", fontSize: 14 }}>No parts in inventory yet.</p>
            <button onClick={openNew} style={{ padding: "10px 20px", background: ACCENT, border: "none", borderRadius: 8, color: "#fff", cursor: "pointer", fontSize: 14, fontWeight: 600 }}>Add First Part</button>
          </div>
        ) : (
          <div style={{ background: "#0d0d0d", border: "1px solid #1a1a1a", borderRadius: 12, overflow: "hidden" }}>
            <div style={{ display: "grid", gridTemplateColumns: "1fr 100px 100px 80px 110px 80px", padding: "10px 18px", borderBottom: "1px solid #1a1a1a", fontSize: 11, fontWeight: 700, color: "#555", textTransform: "uppercase", letterSpacing: 0.5 }}>
              <span>Part</span><span>Category</span><span style={{ textAlign: "right" }}>Qty</span><span style={{ textAlign: "right" }}>Cost</span><span style={{ textAlign: "right" }}>Sell Price</span><span></span>
            </div>
            {filtered.map((item, idx) => {
              const isLow = (item.quantity ?? 0) <= (item.reorder_level ?? 2)
              return (
                <div key={item.id} style={{ display: "grid", gridTemplateColumns: "1fr 100px 100px 80px 110px 80px", padding: "13px 18px", borderBottom: idx < filtered.length - 1 ? "1px solid #111" : "none", alignItems: "center", background: isLow ? "#1a0f0022" : "transparent" }}>
                  <div>
                    <div style={{ fontWeight: 600, fontSize: 14, color: "#e8e8e8" }}>{item.name}</div>
                    {item.part_number && <div style={{ fontSize: 12, color: "#555", fontFamily: "monospace" }}>{item.part_number}</div>}
                    {item.location && <div style={{ fontSize: 11, color: "#444" }}>Loc: {item.location}</div>}
                  </div>
                  <span style={{ fontSize: 12, color: "#888" }}>{item.category}</span>
                  <div style={{ textAlign: "right" }}>
                    <div style={{ display: "flex", alignItems: "center", justifyContent: "flex-end", gap: 6 }}>
                      <button onClick={() => adjustQty(item.id, -1)} style={{ width: 22, height: 22, background: "#1a1a1a", border: "1px solid #2a2a2a", borderRadius: 4, color: "#888", cursor: "pointer", fontSize: 14, lineHeight: 1, display: "flex", alignItems: "center", justifyContent: "center" }}>-</button>
                      <span style={{ fontSize: 14, fontWeight: 700, color: isLow ? "#f39c12" : "#fff", minWidth: 24, textAlign: "center" }}>{item.quantity}</span>
                      <button onClick={() => adjustQty(item.id, 1)} style={{ width: 22, height: 22, background: "#1a1a1a", border: "1px solid #2a2a2a", borderRadius: 4, color: "#888", cursor: "pointer", fontSize: 14, lineHeight: 1, display: "flex", alignItems: "center", justifyContent: "center" }}>+</button>
                    </div>
                    {isLow && <div style={{ fontSize: 10, color: "#f39c12", textAlign: "right", marginTop: 2 }}>low stock</div>}
                  </div>
                  <span style={{ fontSize: 13, color: "#888", textAlign: "right" }}>{item.cost ? `$${Number(item.cost).toFixed(2)}` : "—"}</span>
                  <span style={{ fontSize: 13, color: "#27ae60", textAlign: "right" }}>{item.sell_price ? `$${Number(item.sell_price).toFixed(2)}` : "—"}</span>
                  <div style={{ display: "flex", gap: 6, justifyContent: "flex-end" }}>
                    <button onClick={() => openEdit(item)} style={{ padding: "5px 8px", background: "#1a1a1a", border: "1px solid #2a2a2a", borderRadius: 6, color: "#ccc", cursor: "pointer" }}><Edit2 size={12} /></button>
                    <button onClick={() => remove(item.id)} style={{ padding: "5px 8px", background: "#1a1a1a", border: "1px solid #2a2a2a", borderRadius: 6, color: "#e05555", cursor: "pointer" }}><Trash2 size={12} /></button>
                  </div>
                </div>
              )
            })}
          </div>
        )}

      <Modal open={modal} onClose={() => setModal(false)} title={editing ? "Edit Part" : "Add Part"}>
        <div style={{ display: "flex", flexDirection: "column", gap: 14 }}>
          <div>
            <label style={LABEL}>Part Name *</label>
            <input style={INPUT} value={form.name} onChange={e => setForm(p => ({ ...p, name: e.target.value }))} placeholder="Front brake pads" />
          </div>
          <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 12 }}>
            <div>
              <label style={LABEL}>Part Number</label>
              <input style={{ ...INPUT, fontFamily: "monospace" }} value={form.part_number} onChange={e => setForm(p => ({ ...p, part_number: e.target.value }))} placeholder="ACDelco-15847" />
            </div>
            <div>
              <label style={LABEL}>Category</label>
              <select style={{ ...INPUT, appearance: "none" }} value={form.category} onChange={e => setForm(p => ({ ...p, category: e.target.value }))}>
                {CATEGORIES.map(c => <option key={c}>{c}</option>)}
              </select>
            </div>
          </div>
          <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr 1fr 1fr", gap: 12 }}>
            <div>
              <label style={LABEL}>Qty</label>
              <input style={INPUT} type="number" value={form.quantity} onChange={e => setForm(p => ({ ...p, quantity: e.target.value }))} />
            </div>
            <div>
              <label style={LABEL}>Reorder At</label>
              <input style={INPUT} type="number" value={form.reorder_level} onChange={e => setForm(p => ({ ...p, reorder_level: e.target.value }))} />
            </div>
            <div>
              <label style={LABEL}>Cost ($)</label>
              <input style={INPUT} type="number" step="0.01" value={form.cost} onChange={e => setForm(p => ({ ...p, cost: e.target.value }))} placeholder="0.00" />
            </div>
            <div>
              <label style={LABEL}>Sell ($)</label>
              <input style={INPUT} type="number" step="0.01" value={form.sell_price} onChange={e => setForm(p => ({ ...p, sell_price: e.target.value }))} placeholder="0.00" />
            </div>
          </div>
          <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 12 }}>
            <div>
              <label style={LABEL}>Supplier</label>
              <input style={INPUT} value={form.supplier} onChange={e => setForm(p => ({ ...p, supplier: e.target.value }))} placeholder="NAPA, AutoZone..." />
            </div>
            <div>
              <label style={LABEL}>Bin / Location</label>
              <input style={INPUT} value={form.location} onChange={e => setForm(p => ({ ...p, location: e.target.value }))} placeholder="Shelf A3" />
            </div>
          </div>
          <div style={{ display: "flex", gap: 10, justifyContent: "flex-end", marginTop: 8 }}>
            <button onClick={() => setModal(false)} style={{ padding: "10px 20px", background: "transparent", border: "1px solid #2a2a2a", borderRadius: 8, color: "#888", cursor: "pointer", fontSize: 14 }}>Cancel</button>
            <button onClick={save} disabled={saving} style={{ padding: "10px 20px", background: ACCENT, border: "none", borderRadius: 8, color: "#fff", cursor: "pointer", fontSize: 14, fontWeight: 600 }}>
              {saving ? "Saving..." : editing ? "Save Changes" : "Add Part"}
            </button>
          </div>
        </div>
      </Modal>
    </div>
  )
}
