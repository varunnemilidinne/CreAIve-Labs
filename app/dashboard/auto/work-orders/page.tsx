"use client"

import { useState, useEffect, useCallback } from "react"
import { supabase } from "@/lib/supabase"
import { ClipboardList, Plus, X, Search, Edit2 } from "lucide-react"

const ACCENT = "#E74C3C"
const STATUSES = ["open", "in-progress", "waiting-parts", "completed", "invoiced", "cancelled"]
const STATUS_COLOR: Record<string, string> = { open: "#3498db", "in-progress": "#f39c12", "waiting-parts": "#9b59b6", completed: "#27ae60", invoiced: "#50c8a0", cancelled: "#888" }
const INPUT: React.CSSProperties = { width: "100%", padding: "10px 12px", background: "#1a1a1a", border: "1px solid #2a2a2a", borderRadius: 8, color: "#fff", fontSize: 14, outline: "none", boxSizing: "border-box" }
const LABEL: React.CSSProperties = { display: "block", fontSize: 12, color: "#888", marginBottom: 6, fontWeight: 500 }

function Modal({ open, onClose, title, children }: any) {
  if (!open) return null
  return (
    <div style={{ position: "fixed", inset: 0, background: "rgba(0,0,0,0.85)", zIndex: 100, display: "flex", alignItems: "center", justifyContent: "center", padding: 20 }}>
      <div style={{ background: "#0d0d0d", border: "1px solid #1a1a1a", borderRadius: 16, padding: 28, width: "100%", maxWidth: 600, maxHeight: "90vh", overflowY: "auto" }}>
        <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", marginBottom: 24 }}>
          <h2 style={{ fontSize: 18, fontWeight: 700, color: "#fff", margin: 0 }}>{title}</h2>
          <button onClick={onClose} style={{ background: "none", border: "none", color: "#666", cursor: "pointer" }}><X size={20} /></button>
        </div>
        {children}
      </div>
    </div>
  )
}

const blank = { customer_name: "", vehicle_desc: "", customer_id: "", vehicle_id: "", description: "", status: "open", technician: "", labor_hours: "0", labor_rate: "85", parts_cost: "0", promised_date: "", notes: "" }

export default function WorkOrdersPage() {
  const [userId, setUserId] = useState("")
  const [tenantId, setTenantId] = useState("")
  const [orders, setOrders] = useState<any[]>([])
  const [customers, setCustomers] = useState<any[]>([])
  const [vehicles, setVehicles] = useState<any[]>([])
  const [loading, setLoading] = useState(true)
  const [search, setSearch] = useState("")
  const [filterStatus, setFilterStatus] = useState("all")
  const [modal, setModal] = useState(false)
  const [editing, setEditing] = useState<any>(null)
  const [form, setForm] = useState({ ...blank })
  const [saving, setSaving] = useState(false)

  const load = useCallback(async (uid: string) => {
    const [w, c, v] = await Promise.all([
      supabase.from("auto_work_orders").select("*").eq("user_id", uid).order("created_at", { ascending: false }),
      supabase.from("auto_customers").select("id, name, phone").eq("user_id", uid).order("name"),
      supabase.from("auto_vehicles").select("id, year, make, model, license_plate").eq("user_id", uid).order("make"),
    ])
    setOrders(w.data ?? [])
    setCustomers(c.data ?? [])
    setVehicles(v.data ?? [])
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
  function openEdit(o: any) {
    setEditing(o)
    setForm({ customer_name: o.customer_name ?? "", vehicle_desc: o.vehicle_desc ?? "", customer_id: o.customer_id ?? "", vehicle_id: o.vehicle_id ?? "", description: o.description ?? "", status: o.status ?? "open", technician: o.technician ?? "", labor_hours: String(o.labor_hours ?? 0), labor_rate: String(o.labor_rate ?? 85), parts_cost: String(o.parts_cost ?? 0), promised_date: o.promised_date ?? "", notes: o.notes ?? "" })
    setModal(true)
  }

  async function save() {
    if (!form.description.trim()) return
    setSaving(true)
    const labor = (parseFloat(form.labor_hours) || 0) * (parseFloat(form.labor_rate) || 0)
    const total = labor + (parseFloat(form.parts_cost) || 0)
    const payload = { ...form, user_id: userId, tenant_id: tenantId, customer_id: form.customer_id || null, vehicle_id: form.vehicle_id || null, labor_hours: parseFloat(form.labor_hours) || 0, labor_rate: parseFloat(form.labor_rate) || 0, parts_cost: parseFloat(form.parts_cost) || 0, total, promised_date: form.promised_date || null }
    if (editing) {
      const { data } = await supabase.from("auto_work_orders").update(payload).eq("id", editing.id).select().single()
      if (data) setOrders(prev => prev.map(o => o.id === editing.id ? data : o))
    } else {
      const { data } = await supabase.from("auto_work_orders").insert([payload]).select().single()
      if (data) setOrders(prev => [data, ...prev])
    }
    setSaving(false); setModal(false)
  }

  async function updateStatus(id: string, status: string) {
    const patch: any = { status }
    if (status === "completed") patch.completion_date = new Date().toISOString().split("T")[0]
    await supabase.from("auto_work_orders").update(patch).eq("id", id)
    setOrders(prev => prev.map(o => o.id === id ? { ...o, ...patch } : o))
  }

  const filtered = orders.filter(o => {
    if (filterStatus !== "all" && o.status !== filterStatus) return false
    if (!search) return true
    const q = search.toLowerCase()
    return (o.description ?? "").toLowerCase().includes(q) || (o.customer_name ?? "").toLowerCase().includes(q) || (o.vehicle_desc ?? "").toLowerCase().includes(q) || (o.order_number ?? "").toLowerCase().includes(q)
  })

  const openCount = orders.filter(o => ["open", "in-progress", "waiting-parts"].includes(o.status)).length

  return (
    <div>
      <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", marginBottom: 28, flexWrap: "wrap", gap: 12 }}>
        <div>
          <h1 style={{ fontSize: 24, fontWeight: 700, margin: 0 }}>Work Orders</h1>
          <p style={{ color: "#666", fontSize: 14, margin: "4px 0 0" }}>{openCount} active · {orders.length} total</p>
        </div>
        <button onClick={openNew} style={{ display: "flex", alignItems: "center", gap: 8, padding: "10px 18px", background: ACCENT, border: "none", borderRadius: 8, color: "#fff", cursor: "pointer", fontSize: 14, fontWeight: 600 }}>
          <Plus size={16} /> New Work Order
        </button>
      </div>

      <div style={{ display: "flex", gap: 10, marginBottom: 20, flexWrap: "wrap" }}>
        <div style={{ position: "relative", flex: 1, minWidth: 200 }}>
          <Search size={14} style={{ position: "absolute", left: 12, top: "50%", transform: "translateY(-50%)", color: "#555" }} />
          <input style={{ ...INPUT, paddingLeft: 36 }} placeholder="Search orders..." value={search} onChange={e => setSearch(e.target.value)} />
        </div>
        {["all", ...STATUSES].map(s => (
          <button key={s} onClick={() => setFilterStatus(s)} style={{ padding: "10px 14px", background: filterStatus === s ? ACCENT : "#1a1a1a", border: `1px solid ${filterStatus === s ? ACCENT : "#2a2a2a"}`, borderRadius: 8, color: filterStatus === s ? "#fff" : "#888", cursor: "pointer", fontSize: 12, fontWeight: 500, textTransform: "capitalize", whiteSpace: "nowrap" }}>
            {s === "all" ? "All" : s.replace("-", " ")}
          </button>
        ))}
      </div>

      {loading ? <div style={{ textAlign: "center", padding: 60, color: "#555" }}>Loading...</div> :
        filtered.length === 0 ? (
          <div style={{ background: "#0d0d0d", border: "1px solid #1a1a1a", borderRadius: 12, padding: 48, textAlign: "center" }}>
            <ClipboardList size={40} color="#333" style={{ marginBottom: 12 }} />
            <p style={{ color: "#666", margin: "0 0 16px", fontSize: 14 }}>No work orders found.</p>
            <button onClick={openNew} style={{ padding: "10px 20px", background: ACCENT, border: "none", borderRadius: 8, color: "#fff", cursor: "pointer", fontSize: 14, fontWeight: 600 }}>Create First Work Order</button>
          </div>
        ) : (
          <div style={{ display: "flex", flexDirection: "column", gap: 8 }}>
            {filtered.map(o => {
              const color = STATUS_COLOR[o.status] ?? "#888"
              const total = (o.labor_hours || 0) * (o.labor_rate || 0) + (o.parts_cost || 0)
              return (
                <div key={o.id} style={{ background: "#0d0d0d", border: "1px solid #1a1a1a", borderRadius: 10, padding: "16px 18px", display: "flex", alignItems: "center", gap: 14, flexWrap: "wrap" }}>
                  <div style={{ width: 10, height: 10, borderRadius: "50%", background: color, flexShrink: 0 }} />
                  <div style={{ flex: 1, minWidth: 180 }}>
                    <div style={{ fontWeight: 600, fontSize: 14, color: "#e8e8e8" }}>{o.description}</div>
                    <div style={{ fontSize: 12, color: "#888", marginTop: 2 }}>
                      {o.customer_name && <span>{o.customer_name} · </span>}
                      {o.vehicle_desc && <span>{o.vehicle_desc}</span>}
                    </div>
                    {o.technician && <div style={{ fontSize: 12, color: "#666", marginTop: 1 }}>Tech: {o.technician}</div>}
                  </div>
                  {total > 0 && <div style={{ fontSize: 14, fontWeight: 700, color: "#27ae60" }}>${total.toFixed(0)}</div>}
                  <span style={{ fontSize: 12, fontWeight: 600, color, padding: "3px 10px", background: color + "18", borderRadius: 99, textTransform: "capitalize", whiteSpace: "nowrap" }}>{o.status.replace("-", " ")}</span>
                  <div style={{ display: "flex", gap: 6 }}>
                    <select value={o.status} onChange={e => updateStatus(o.id, e.target.value)} style={{ background: "#1a1a1a", border: "1px solid #2a2a2a", borderRadius: 6, color: "#888", fontSize: 12, padding: "4px 8px", cursor: "pointer" }}>
                      {STATUSES.map(s => <option key={s} value={s}>{s.replace("-", " ")}</option>)}
                    </select>
                    <button onClick={() => openEdit(o)} style={{ padding: "5px 10px", background: "#1a1a1a", border: "1px solid #2a2a2a", borderRadius: 6, color: "#ccc", cursor: "pointer" }}><Edit2 size={13} /></button>
                  </div>
                </div>
              )
            })}
          </div>
        )}

      <Modal open={modal} onClose={() => setModal(false)} title={editing ? "Edit Work Order" : "New Work Order"}>
        <div style={{ display: "flex", flexDirection: "column", gap: 16 }}>
          <div>
            <label style={LABEL}>Job Description *</label>
            <textarea style={{ ...INPUT, minHeight: 72, resize: "vertical" }} value={form.description} onChange={e => setForm(p => ({ ...p, description: e.target.value }))} placeholder="Describe the work needed..." />
          </div>
          <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 12 }}>
            <div>
              <label style={LABEL}>Customer</label>
              <select style={{ ...INPUT, appearance: "none" }} value={form.customer_id} onChange={e => { const c = customers.find(c => c.id === e.target.value); setForm(p => ({ ...p, customer_id: e.target.value, customer_name: c?.name ?? p.customer_name })) }}>
                <option value="">-- Select customer --</option>
                {customers.map(c => <option key={c.id} value={c.id}>{c.name}</option>)}
              </select>
              <input style={{ ...INPUT, marginTop: 8 }} value={form.customer_name} onChange={e => setForm(p => ({ ...p, customer_name: e.target.value }))} placeholder="Or enter customer name" />
            </div>
            <div>
              <label style={LABEL}>Vehicle</label>
              <select style={{ ...INPUT, appearance: "none" }} value={form.vehicle_id} onChange={e => { const v = vehicles.find(v => v.id === e.target.value); setForm(p => ({ ...p, vehicle_id: e.target.value, vehicle_desc: v ? `${v.year} ${v.make} ${v.model}` : p.vehicle_desc })) }}>
                <option value="">-- Select vehicle --</option>
                {vehicles.map(v => <option key={v.id} value={v.id}>{v.year} {v.make} {v.model}</option>)}
              </select>
              <input style={{ ...INPUT, marginTop: 8 }} value={form.vehicle_desc} onChange={e => setForm(p => ({ ...p, vehicle_desc: e.target.value }))} placeholder="Or describe vehicle" />
            </div>
          </div>
          <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr 1fr", gap: 12 }}>
            <div>
              <label style={LABEL}>Labor Hours</label>
              <input style={INPUT} type="number" step="0.5" value={form.labor_hours} onChange={e => setForm(p => ({ ...p, labor_hours: e.target.value }))} />
            </div>
            <div>
              <label style={LABEL}>Labor Rate ($/hr)</label>
              <input style={INPUT} type="number" value={form.labor_rate} onChange={e => setForm(p => ({ ...p, labor_rate: e.target.value }))} />
            </div>
            <div>
              <label style={LABEL}>Parts Cost ($)</label>
              <input style={INPUT} type="number" value={form.parts_cost} onChange={e => setForm(p => ({ ...p, parts_cost: e.target.value }))} />
            </div>
          </div>
          <div style={{ background: "#111", borderRadius: 8, padding: "10px 14px", fontSize: 14, color: "#aaa" }}>
            Total estimate: <strong style={{ color: "#fff" }}>${((parseFloat(form.labor_hours) || 0) * (parseFloat(form.labor_rate) || 0) + (parseFloat(form.parts_cost) || 0)).toFixed(0)}</strong>
          </div>
          <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 12 }}>
            <div>
              <label style={LABEL}>Technician</label>
              <input style={INPUT} value={form.technician} onChange={e => setForm(p => ({ ...p, technician: e.target.value }))} placeholder="Assigned tech" />
            </div>
            <div>
              <label style={LABEL}>Promised Date</label>
              <input style={INPUT} type="date" value={form.promised_date} onChange={e => setForm(p => ({ ...p, promised_date: e.target.value }))} />
            </div>
          </div>
          <div>
            <label style={LABEL}>Status</label>
            <select style={{ ...INPUT, appearance: "none" }} value={form.status} onChange={e => setForm(p => ({ ...p, status: e.target.value }))}>
              {STATUSES.map(s => <option key={s} value={s}>{s.replace("-", " ")}</option>)}
            </select>
          </div>
          <div>
            <label style={LABEL}>Notes</label>
            <textarea style={{ ...INPUT, minHeight: 72, resize: "vertical" }} value={form.notes} onChange={e => setForm(p => ({ ...p, notes: e.target.value }))} />
          </div>
          <div style={{ display: "flex", gap: 10, justifyContent: "flex-end", marginTop: 8 }}>
            <button onClick={() => setModal(false)} style={{ padding: "10px 20px", background: "transparent", border: "1px solid #2a2a2a", borderRadius: 8, color: "#888", cursor: "pointer", fontSize: 14 }}>Cancel</button>
            <button onClick={save} disabled={saving} style={{ padding: "10px 20px", background: ACCENT, border: "none", borderRadius: 8, color: "#fff", cursor: "pointer", fontSize: 14, fontWeight: 600 }}>
              {saving ? "Saving..." : editing ? "Save Changes" : "Create Work Order"}
            </button>
          </div>
        </div>
      </Modal>
    </div>
  )
}
