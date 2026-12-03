"use client"

import { useEffect, useState } from "react"
import { supabase } from "@/lib/supabase"
import { Plus, Edit2, Trash2, AlertTriangle, Truck, Phone, Mail } from "lucide-react"

const ACCENT = "#e05555"
const UNITS = ["kg", "lbs", "oz", "liters", "ml", "units", "bags", "boxes", "cases", "portions"]
const CATEGORIES = ["Proteins", "Vegetables", "Dairy", "Grains", "Beverages", "Condiments", "Packaging", "Cleaning", "Other"]

interface InventoryItem {
  id: string; item_name: string; category: string
  current_stock: number; unit: string; reorder_threshold: number
  cost_per_unit: number | null; supplier_id: string | null; updated_at: string
}
interface Supplier {
  id: string; name: string; phone: string | null
  email: string | null; category: string | null; notes: string | null
}

const inp: React.CSSProperties = {
  width: "100%", background: "var(--c-raised)", border: "1px solid var(--c-border)", borderRadius: 6,
  padding: "8px 10px", color: "var(--c-text)", fontSize: 13, outline: "none", boxSizing: "border-box",
}

export default function InventoryPage() {
  const [tenantId, setTenantId] = useState("")
  const [tab, setTab] = useState<"stock" | "suppliers">("stock")
  const [items, setItems] = useState<InventoryItem[]>([])
  const [suppliers, setSuppliers] = useState<Supplier[]>([])
  const [loading, setLoading] = useState(true)
  const [adjusting, setAdjusting] = useState<string | null>(null)

  const [showItemModal, setShowItemModal] = useState(false)
  const [editItem, setEditItem] = useState<InventoryItem | null>(null)
  const [itemForm, setItemForm] = useState({ item_name: "", category: "Proteins", current_stock: "0", unit: "kg", reorder_threshold: "5", cost_per_unit: "", supplier_id: "" })
  const [savingItem, setSavingItem] = useState(false)

  const [showSupModal, setShowSupModal] = useState(false)
  const [editSup, setEditSup] = useState<Supplier | null>(null)
  const [supForm, setSupForm] = useState({ name: "", phone: "", email: "", category: "", notes: "" })
  const [savingSup, setSavingSup] = useState(false)

  useEffect(() => {
    supabase.auth.getUser().then(async ({ data }) => {
      if (!data.user) return
      const { data: prof } = await supabase.from("profiles").select("tenant_id").eq("id", data.user.id).single()
      if (prof?.tenant_id) {
        setTenantId(prof.tenant_id)
        const [inv, sup] = await Promise.all([
          supabase.from("inventory").select("*").eq("tenant_id", prof.tenant_id).order("category").order("item_name"),
          supabase.from("suppliers").select("*").eq("tenant_id", prof.tenant_id).order("name"),
        ])
        setItems(inv.data ?? [])
        setSuppliers(sup.data ?? [])
      }
      setLoading(false)
    })
  }, [])

  async function adjustStock(id: string, delta: number) {
    const item = items.find(i => i.id === id)
    if (!item) return
    const newStock = Math.max(0, item.current_stock + delta)
    setAdjusting(id)
    await supabase.from("inventory").update({ current_stock: newStock, updated_at: new Date().toISOString() }).eq("id", id)
    setItems(prev => prev.map(i => i.id === id ? { ...i, current_stock: newStock } : i))
    setAdjusting(null)
  }

  function openAddItem() {
    setEditItem(null)
    setItemForm({ item_name: "", category: "Proteins", current_stock: "0", unit: "kg", reorder_threshold: "5", cost_per_unit: "", supplier_id: "" })
    setShowItemModal(true)
  }
  function openEditItem(item: InventoryItem) {
    setEditItem(item)
    setItemForm({ item_name: item.item_name, category: item.category || "Proteins", current_stock: String(item.current_stock), unit: item.unit || "kg", reorder_threshold: String(item.reorder_threshold), cost_per_unit: item.cost_per_unit ? String(item.cost_per_unit) : "", supplier_id: item.supplier_id || "" })
    setShowItemModal(true)
  }
  async function saveItem() {
    if (!itemForm.item_name || !tenantId) return
    setSavingItem(true)
    const payload = { tenant_id: tenantId, item_name: itemForm.item_name, category: itemForm.category, current_stock: parseFloat(itemForm.current_stock) || 0, unit: itemForm.unit, reorder_threshold: parseFloat(itemForm.reorder_threshold) || 5, cost_per_unit: itemForm.cost_per_unit ? parseFloat(itemForm.cost_per_unit) : null, supplier_id: itemForm.supplier_id || null, updated_at: new Date().toISOString() }
    if (editItem) {
      const { data } = await supabase.from("inventory").update(payload).eq("id", editItem.id).select().single()
      if (data) setItems(prev => prev.map(i => i.id === editItem.id ? data : i))
    } else {
      const { data, error } = await supabase.from("inventory").insert(payload).select().single()
      if (error) { alert("Failed: " + error.message); setSavingItem(false); return }
      if (data) setItems(prev => [...prev, data].sort((a, b) => a.item_name.localeCompare(b.item_name)))
    }
    setSavingItem(false); setShowItemModal(false)
  }
  async function deleteItem(id: string) {
    if (!confirm("Remove from inventory?")) return
    await supabase.from("inventory").delete().eq("id", id)
    setItems(prev => prev.filter(i => i.id !== id))
  }

  function openAddSup() { setEditSup(null); setSupForm({ name: "", phone: "", email: "", category: "", notes: "" }); setShowSupModal(true) }
  function openEditSup(s: Supplier) { setEditSup(s); setSupForm({ name: s.name, phone: s.phone || "", email: s.email || "", category: s.category || "", notes: s.notes || "" }); setShowSupModal(true) }
  async function saveSup() {
    if (!supForm.name || !tenantId) return
    setSavingSup(true)
    const payload = { tenant_id: tenantId, name: supForm.name, phone: supForm.phone || null, email: supForm.email || null, category: supForm.category || null, notes: supForm.notes || null }
    if (editSup) {
      const { data } = await supabase.from("suppliers").update(payload).eq("id", editSup.id).select().single()
      if (data) setSuppliers(prev => prev.map(s => s.id === editSup.id ? data : s))
    } else {
      const { data, error } = await supabase.from("suppliers").insert(payload).select().single()
      if (error) { alert("Failed: " + error.message); setSavingSup(false); return }
      if (data) setSuppliers(prev => [...prev, data])
    }
    setSavingSup(false); setShowSupModal(false)
  }
  async function deleteSup(id: string) {
    if (!confirm("Remove supplier?")) return
    await supabase.from("suppliers").delete().eq("id", id)
    setSuppliers(prev => prev.filter(s => s.id !== id))
  }

  const stockColor = (item: InventoryItem) => item.current_stock <= 0 ? "#e05555" : item.current_stock <= item.reorder_threshold ? "#f5a623" : "#50c8a0"
  const stockLabel = (item: InventoryItem) => item.current_stock <= 0 ? "Out" : item.current_stock <= item.reorder_threshold ? "Low" : "OK"
  const supplierName = (id: string | null) => suppliers.find(s => s.id === id)?.name ?? null
  const lowStock = items.filter(i => i.current_stock <= i.reorder_threshold)
  const categories = [...new Set(items.map(i => i.category || "Other"))]

  if (loading) return <div style={{ padding: 40, color: "#555", fontSize: 14 }}>Loading...</div>

  return (
    <div style={{ padding: 24, maxWidth: 900, margin: "0 auto" }}>
      <div style={{ display: "flex", alignItems: "flex-start", justifyContent: "space-between", marginBottom: 20, flexWrap: "wrap", gap: 12 }}>
        <div>
          <h1 style={{ fontSize: 22, fontWeight: 700, margin: 0 }}>Inventory</h1>
          <p style={{ color: "var(--c-dim)", fontSize: 13, marginTop: 4 }}>Track stock · Get reorder alerts · Manage suppliers</p>
        </div>
        <button onClick={tab === "stock" ? openAddItem : openAddSup} style={{ background: ACCENT, border: "none", borderRadius: 8, padding: "8px 16px", color: "#fff", fontSize: 13, fontWeight: 700, cursor: "pointer", display: "flex", alignItems: "center", gap: 6 }}>
          <Plus size={14} /> {tab === "stock" ? "Add Item" : "Add Supplier"}
        </button>
      </div>

      {lowStock.length > 0 && tab === "stock" && (
        <div style={{ background: "#f5a62315", border: "1px solid #f5a62340", borderRadius: 10, padding: "12px 16px", marginBottom: 20, display: "flex", gap: 10, alignItems: "flex-start" }}>
          <AlertTriangle size={16} color="#f5a623" style={{ marginTop: 1, flexShrink: 0 }} />
          <span style={{ color: "#f5a623", fontSize: 13, fontWeight: 600 }}>
            {lowStock.length} item{lowStock.length !== 1 ? "s" : ""} need restocking: {lowStock.map(i => i.item_name).join(", ")}
          </span>
        </div>
      )}

      <div style={{ display: "flex", borderBottom: "1px solid #1a1a1a", marginBottom: 20 }}>
        {(["stock", "suppliers"] as const).map(t => (
          <button key={t} onClick={() => setTab(t)} style={{ background: "none", border: "none", borderBottom: tab === t ? `2px solid ${ACCENT}` : "2px solid transparent", color: tab === t ? "var(--c-text)" : "var(--c-dim)", fontSize: 13, fontWeight: tab === t ? 600 : 400, cursor: "pointer", padding: "8px 16px", marginBottom: -1, textTransform: "capitalize" }}>
            {t === "stock" ? `Stock (${items.length})` : `Suppliers (${suppliers.length})`}
          </button>
        ))}
      </div>

      {/* Stock tab */}
      {tab === "stock" && (
        items.length === 0
          ? <div style={{ textAlign: "center", padding: "48px 24px", color: "#555", fontSize: 13 }}>No items yet. Add ingredients to start tracking stock levels.</div>
          : categories.map(cat => (
            <div key={cat} style={{ marginBottom: 24 }}>
              <div style={{ fontSize: 10, fontWeight: 700, color: "#444", letterSpacing: 1, textTransform: "uppercase", marginBottom: 10 }}>{cat}</div>
              <div style={{ display: "flex", flexDirection: "column", gap: 6 }}>
                {items.filter(i => (i.category || "Other") === cat).map(item => {
                  const color = stockColor(item)
                  const sup = supplierName(item.supplier_id)
                  return (
                    <div key={item.id} style={{ background: "var(--c-surface)", border: "1px solid var(--c-raised)", borderRadius: 10, padding: "12px 16px", display: "flex", alignItems: "center", gap: 12 }}>
                      <div style={{ width: 3, height: 36, borderRadius: 2, background: color, flexShrink: 0 }} />
                      <div style={{ flex: 1, minWidth: 0 }}>
                        <div style={{ display: "flex", alignItems: "center", gap: 8, flexWrap: "wrap" }}>
                          <span style={{ color: "var(--c-text)", fontSize: 14, fontWeight: 500 }}>{item.item_name}</span>
                          <span style={{ background: `${color}20`, color, padding: "1px 7px", borderRadius: 5, fontSize: 10, fontWeight: 700 }}>{stockLabel(item)}</span>
                        </div>
                        <div style={{ color: "var(--c-faint)", fontSize: 12, marginTop: 2, display: "flex", gap: 10, flexWrap: "wrap" }}>
                          {sup && <span> {sup}</span>}
                          <span>Reorder at {item.reorder_threshold} {item.unit}</span>
                          {item.cost_per_unit && <span>${item.cost_per_unit}/{item.unit}</span>}
                        </div>
                      </div>
                      <div style={{ display: "flex", alignItems: "center", gap: 6 }}>
                        <button onClick={() => adjustStock(item.id, -1)} disabled={adjusting === item.id || item.current_stock <= 0}
                          style={{ background: "var(--c-raised)", border: "1px solid var(--c-border)", borderRadius: 6, width: 28, height: 28, color: "var(--c-muted)", cursor: "pointer", fontSize: 18, display: "flex", alignItems: "center", justifyContent: "center" }}>−</button>
                        <span style={{ color: "var(--c-text)", fontSize: 14, fontWeight: 700, minWidth: 40, textAlign: "center" }}>
                          {item.current_stock}<span style={{ color: "var(--c-faint)", fontSize: 11, marginLeft: 2 }}>{item.unit}</span>
                        </span>
                        <button onClick={() => adjustStock(item.id, 1)} disabled={adjusting === item.id}
                          style={{ background: "var(--c-raised)", border: "1px solid var(--c-border)", borderRadius: 6, width: 28, height: 28, color: "var(--c-muted)", cursor: "pointer", fontSize: 18, display: "flex", alignItems: "center", justifyContent: "center" }}>+</button>
                      </div>
                      <div style={{ display: "flex", gap: 2 }}>
                        <button onClick={() => openEditItem(item)} style={{ background: "none", border: "none", color: "#555", cursor: "pointer", padding: 4 }}><Edit2 size={14} /></button>
                        <button onClick={() => deleteItem(item.id)} style={{ background: "none", border: "none", color: "var(--c-faint)", cursor: "pointer", padding: 4 }}><Trash2 size={14} /></button>
                      </div>
                    </div>
                  )
                })}
              </div>
            </div>
          ))
      )}

      {/* Suppliers tab */}
      {tab === "suppliers" && (
        suppliers.length === 0
          ? <div style={{ textAlign: "center", padding: "48px 24px", color: "#555", fontSize: 13 }}>No suppliers yet. Add your vendors so you know who to call when you need to reorder.</div>
          : <div style={{ display: "flex", flexDirection: "column", gap: 8 }}>
            {suppliers.map(sup => (
              <div key={sup.id} style={{ background: "var(--c-surface)", border: "1px solid var(--c-raised)", borderRadius: 10, padding: "14px 16px", display: "flex", alignItems: "flex-start", gap: 14 }}>
                <div style={{ background: "var(--c-subtle)", borderRadius: 8, padding: 8, flexShrink: 0 }}><Truck size={16} color="var(--c-dim)" /></div>
                <div style={{ flex: 1 }}>
                  <div style={{ color: "var(--c-text)", fontSize: 14, fontWeight: 600 }}>{sup.name}</div>
                  {sup.category && <div style={{ color: "var(--c-dim)", fontSize: 12, marginTop: 1 }}>{sup.category}</div>}
                  <div style={{ display: "flex", gap: 16, marginTop: 6, flexWrap: "wrap" }}>
                    {sup.phone && <a href={`tel:${sup.phone}`} style={{ color: "#4a9edd", fontSize: 12, display: "flex", alignItems: "center", gap: 4, textDecoration: "none" }}><Phone size={12} />{sup.phone}</a>}
                    {sup.email && <a href={`mailto:${sup.email}`} style={{ color: "#4a9edd", fontSize: 12, display: "flex", alignItems: "center", gap: 4, textDecoration: "none" }}><Mail size={12} />{sup.email}</a>}
                  </div>
                  {sup.notes && <div style={{ color: "var(--c-faint)", fontSize: 12, marginTop: 4 }}>{sup.notes}</div>}
                </div>
                <div style={{ display: "flex", gap: 2 }}>
                  <button onClick={() => openEditSup(sup)} style={{ background: "none", border: "none", color: "#555", cursor: "pointer", padding: 4 }}><Edit2 size={14} /></button>
                  <button onClick={() => deleteSup(sup.id)} style={{ background: "none", border: "none", color: "var(--c-faint)", cursor: "pointer", padding: 4 }}><Trash2 size={14} /></button>
                </div>
              </div>
            ))}
          </div>
      )}

      {/* Item Modal */}
      {showItemModal && (
        <div style={{ position: "fixed", inset: 0, background: "rgba(0,0,0,0.85)", zIndex: 200, display: "flex", alignItems: "flex-end", justifyContent: "center" }} onClick={e => { if (e.target === e.currentTarget) setShowItemModal(false) }}>
          <div style={{ background: "var(--c-surface)", border: "1px solid var(--c-border)", borderRadius: "20px 20px 0 0", padding: 24, width: "100%", maxWidth: 480, maxHeight: "85vh", overflowY: "auto" }}>
            <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: 20 }}>
              <div style={{ fontSize: 16, fontWeight: 700 }}>{editItem ? "Edit Item" : "Add Item"}</div>
              <button onClick={() => setShowItemModal(false)} style={{ background: "var(--c-raised)", border: "1px solid var(--c-border)", borderRadius: 8, width: 32, height: 32, color: "var(--c-muted)", cursor: "pointer", fontSize: 16 }}>×</button>
            </div>
            <div style={{ display: "flex", flexDirection: "column", gap: 12 }}>
              <div><div style={{ fontSize: 11, color: "#555", marginBottom: 4 }}>Item Name *</div><input value={itemForm.item_name} onChange={e => setItemForm(p => ({ ...p, item_name: e.target.value }))} placeholder="e.g. Chicken Breast" style={inp} /></div>
              <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 10 }}>
                <div><div style={{ fontSize: 11, color: "#555", marginBottom: 4 }}>Category</div><select value={itemForm.category} onChange={e => setItemForm(p => ({ ...p, category: e.target.value }))} style={inp}>{CATEGORIES.map(c => <option key={c}>{c}</option>)}</select></div>
                <div><div style={{ fontSize: 11, color: "#555", marginBottom: 4 }}>Unit</div><select value={itemForm.unit} onChange={e => setItemForm(p => ({ ...p, unit: e.target.value }))} style={inp}>{UNITS.map(u => <option key={u}>{u}</option>)}</select></div>
              </div>
              <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 10 }}>
                <div><div style={{ fontSize: 11, color: "#555", marginBottom: 4 }}>Current Stock</div><input type="number" value={itemForm.current_stock} onChange={e => setItemForm(p => ({ ...p, current_stock: e.target.value }))} min="0" step="0.5" style={inp} /></div>
                <div><div style={{ fontSize: 11, color: "#555", marginBottom: 4 }}>Reorder When Below</div><input type="number" value={itemForm.reorder_threshold} onChange={e => setItemForm(p => ({ ...p, reorder_threshold: e.target.value }))} min="0" step="0.5" style={inp} /></div>
              </div>
              <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 10 }}>
                <div><div style={{ fontSize: 11, color: "#555", marginBottom: 4 }}>Cost per unit ($)</div><input type="number" value={itemForm.cost_per_unit} onChange={e => setItemForm(p => ({ ...p, cost_per_unit: e.target.value }))} min="0" step="0.01" placeholder="0.00" style={inp} /></div>
                <div><div style={{ fontSize: 11, color: "#555", marginBottom: 4 }}>Supplier</div><select value={itemForm.supplier_id} onChange={e => setItemForm(p => ({ ...p, supplier_id: e.target.value }))} style={inp}><option value="">None</option>{suppliers.map(s => <option key={s.id} value={s.id}>{s.name}</option>)}</select></div>
              </div>
              <button onClick={saveItem} disabled={savingItem || !itemForm.item_name} style={{ background: ACCENT, border: "none", borderRadius: 10, padding: "13px 0", color: "#fff", fontSize: 14, fontWeight: 700, cursor: "pointer", opacity: !itemForm.item_name ? 0.5 : 1, marginTop: 4 }}>
                {savingItem ? "Saving..." : editItem ? "Save Changes" : "Add to Inventory"}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Supplier Modal */}
      {showSupModal && (
        <div style={{ position: "fixed", inset: 0, background: "rgba(0,0,0,0.85)", zIndex: 200, display: "flex", alignItems: "flex-end", justifyContent: "center" }} onClick={e => { if (e.target === e.currentTarget) setShowSupModal(false) }}>
          <div style={{ background: "var(--c-surface)", border: "1px solid var(--c-border)", borderRadius: "20px 20px 0 0", padding: 24, width: "100%", maxWidth: 480 }}>
            <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: 20 }}>
              <div style={{ fontSize: 16, fontWeight: 700 }}>{editSup ? "Edit Supplier" : "Add Supplier"}</div>
              <button onClick={() => setShowSupModal(false)} style={{ background: "var(--c-raised)", border: "1px solid var(--c-border)", borderRadius: 8, width: 32, height: 32, color: "var(--c-muted)", cursor: "pointer", fontSize: 16 }}>×</button>
            </div>
            <div style={{ display: "flex", flexDirection: "column", gap: 12 }}>
              <div><div style={{ fontSize: 11, color: "#555", marginBottom: 4 }}>Supplier Name *</div><input value={supForm.name} onChange={e => setSupForm(p => ({ ...p, name: e.target.value }))} placeholder="e.g. Fresh Valley Produce" style={inp} /></div>
              <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 10 }}>
                <div><div style={{ fontSize: 11, color: "#555", marginBottom: 4 }}>Phone</div><input value={supForm.phone} onChange={e => setSupForm(p => ({ ...p, phone: e.target.value }))} placeholder="+1..." style={inp} /></div>
                <div><div style={{ fontSize: 11, color: "#555", marginBottom: 4 }}>Email</div><input value={supForm.email} onChange={e => setSupForm(p => ({ ...p, email: e.target.value }))} placeholder="orders@..." style={inp} /></div>
              </div>
              <div><div style={{ fontSize: 11, color: "#555", marginBottom: 4 }}>What they supply</div><input value={supForm.category} onChange={e => setSupForm(p => ({ ...p, category: e.target.value }))} placeholder="e.g. Proteins, Dairy, Dry Goods" style={inp} /></div>
              <div><div style={{ fontSize: 11, color: "#555", marginBottom: 4 }}>Notes</div><input value={supForm.notes} onChange={e => setSupForm(p => ({ ...p, notes: e.target.value }))} placeholder="Delivery days, minimums, etc." style={inp} /></div>
              <button onClick={saveSup} disabled={savingSup || !supForm.name} style={{ background: ACCENT, border: "none", borderRadius: 10, padding: "13px 0", color: "#fff", fontSize: 14, fontWeight: 700, cursor: "pointer", opacity: !supForm.name ? 0.5 : 1, marginTop: 4 }}>
                {savingSup ? "Saving..." : editSup ? "Save Changes" : "Add Supplier"}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  )
}
