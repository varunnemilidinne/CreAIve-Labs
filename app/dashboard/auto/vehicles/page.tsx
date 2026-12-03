"use client"

import { Suspense, useState, useEffect, useCallback } from "react"
import { useRouter, useSearchParams } from "next/navigation"
import { supabase } from "@/lib/supabase"
import { Car, Plus, X, Search, RefreshCw, Edit2, Trash2 } from "lucide-react"

const INPUT = { width: "100%", padding: "10px 12px", backgroundColor: "#1a1a1a", border: "1px solid #2a2a2a", borderRadius: 8, color: "#fff", fontSize: 14, outline: "none", boxSizing: "border-box" as const }
const BTN = { padding: "10px 20px", backgroundColor: "#374151", color: "#fff", border: "none", borderRadius: 8, cursor: "pointer", fontSize: 14, fontWeight: 600 as const }
const BTN_GHOST = { padding: "8px 12px", backgroundColor: "transparent", color: "#666", border: "1px solid #2a2a2a", borderRadius: 8, cursor: "pointer", fontSize: 13 }

function Modal({ open, onClose, title, children }: any) {
  if (!open) return null
  return (
    <div style={{ position: "fixed", inset: 0, backgroundColor: "rgba(0,0,0,0.85)", zIndex: 100, display: "flex", alignItems: "center", justifyContent: "center", padding: 20 }}>
      <div style={{ backgroundColor: "#0d0d0d", border: "1px solid #1a1a1a", borderRadius: 16, padding: 28, width: "100%", maxWidth: 520, maxHeight: "90vh", overflowY: "auto" }}>
        <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", marginBottom: 24 }}>
          <h2 style={{ fontSize: 18, fontWeight: 700, color: "#fff", margin: 0 }}>{title}</h2>
          <button onClick={onClose} style={{ background: "none", border: "none", color: "#666", cursor: "pointer" }}><X size={20} /></button>
        </div>
        {children}
      </div>
    </div>
  )
}

function VehiclesPageInner() {
  const router = useRouter()
  const searchParams = useSearchParams()
  const [userId, setUserId] = useState("")
  const [tenantId, setTenantId] = useState("")
  const [vehicles, setVehicles] = useState<any[]>([])
  const [customers, setCustomers] = useState<any[]>([])
  const [loading, setLoading] = useState(true)
  const [search, setSearch] = useState("")
  const [modal, setModal] = useState(false)
  const [editing, setEditing] = useState<any>(null)
  const [saving, setSaving] = useState(false)
  const [form, setForm] = useState({ customer_id: "", year: "", make: "", model: "", vin: "", license_plate: "", color: "", mileage: "", notes: "" })

  const load = useCallback(async (uid: string) => {
    const [v, c] = await Promise.all([
      fetch(`/api/auto/vehicles?user_id=${uid}`).then(r => r.json()),
      fetch(`/api/auto/customers?user_id=${uid}`).then(r => r.json()),
    ])
    setVehicles(Array.isArray(v) ? v : [])
    setCustomers(Array.isArray(c) ? c : [])
    setLoading(false)
  }, [])

  useEffect(() => {
    supabase.auth.getUser().then(async ({ data }) => {
      if (!data.user) { router.push("/login"); return }
      const uid = data.user.id; setUserId(uid)
      const { data: p } = await supabase.from("profiles").select("tenant_id").eq("id", uid).single()
      setTenantId(p?.tenant_id ?? uid)
      load(uid)
      if (searchParams.get("add") === "1") setModal(true)
    })
  }, [router, load, searchParams])

  const openAdd = () => { setEditing(null); setForm({ customer_id: "", year: "", make: "", model: "", vin: "", license_plate: "", color: "", mileage: "", notes: "" }); setModal(true) }
  const openEdit = (v: any) => { setEditing(v); setForm({ customer_id: v.customer_id ?? "", year: String(v.year ?? ""), make: v.make, model: v.model, vin: v.vin ?? "", license_plate: v.license_plate ?? "", color: v.color ?? "", mileage: String(v.mileage ?? 0), notes: v.notes ?? "" }); setModal(true) }

  const save = async () => {
    if (!form.make.trim() || !form.model.trim()) return
    setSaving(true)
    const payload = { ...form, year: parseInt(form.year) || null, mileage: parseInt(form.mileage) || 0, customer_id: form.customer_id || null, user_id: userId, tenant_id: tenantId }
    if (editing) await fetch("/api/auto/vehicles", { method: "PATCH", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ ...payload, id: editing.id }) })
    else await fetch("/api/auto/vehicles", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(payload) })
    setSaving(false); setModal(false); load(userId)
  }

  const del = async (id: string) => { if (!confirm("Delete vehicle?")) return; await fetch(`/api/auto/vehicles?id=${id}&user_id=${userId}`, { method: "DELETE" }); load(userId) }

  const filtered = vehicles.filter(v => !search || `${v.year} ${v.make} ${v.model} ${v.license_plate} ${v.vin}`.toLowerCase().includes(search.toLowerCase()) || v.auto_customers?.name?.toLowerCase().includes(search.toLowerCase()))

  if (loading) return <div style={{ display: "flex", alignItems: "center", justifyContent: "center", minHeight: "60vh" }}><RefreshCw size={28} color="#9ca3af" style={{ animation: "spin 1s linear infinite" }} /><style>{`@keyframes spin{from{transform:rotate(0deg)}to{transform:rotate(360deg)}}`}</style></div>

  return (
    <div style={{ padding: "24px 20px", maxWidth: 1100, margin: "0 auto" }}>
      <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", marginBottom: 24, flexWrap: "wrap", gap: 12 }}>
        <div>
          <h1 style={{ fontSize: 24, fontWeight: 700, color: "#fff", margin: 0 }}>Vehicles</h1>
          <p style={{ color: "#666", fontSize: 14, margin: "4px 0 0" }}>{vehicles.length} vehicles on file</p>
        </div>
        <button onClick={openAdd} style={BTN}><span style={{ display: "flex", alignItems: "center", gap: 8 }}><Plus size={16} />Add Vehicle</span></button>
      </div>

      <div style={{ position: "relative", marginBottom: 20 }}>
        <Search size={16} color="#555" style={{ position: "absolute", left: 12, top: "50%", transform: "translateY(-50%)" }} />
        <input value={search} onChange={e => setSearch(e.target.value)} placeholder="Search by make, model, plate, VIN, customer..." style={{ ...INPUT, paddingLeft: 36 }} />
      </div>

      <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fill, minmax(280px, 1fr))", gap: 14 }}>
        {filtered.length === 0 ? (
          <div style={{ gridColumn: "1/-1", display: "flex", flexDirection: "column", alignItems: "center", padding: 64, gap: 12, backgroundColor: "#0d0d0d", border: "1px solid #1a1a1a", borderRadius: 12 }}>
            <Car size={40} color="#333" />
            <div style={{ color: "#555", fontSize: 14 }}>{search ? "No vehicles match" : "No vehicles yet"}</div>
            {!search && <button onClick={openAdd} style={BTN}>Add First Vehicle</button>}
          </div>
        ) : filtered.map(v => (
          <div key={v.id} style={{ backgroundColor: "#0d0d0d", border: "1px solid #1a1a1a", borderRadius: 12, padding: 20 }}>
            <div style={{ display: "flex", alignItems: "flex-start", justifyContent: "space-between", marginBottom: 12 }}>
              <div style={{ display: "flex", alignItems: "center", gap: 10 }}>
                <div style={{ width: 40, height: 40, borderRadius: 10, backgroundColor: "#37415120", display: "flex", alignItems: "center", justifyContent: "center" }}><Car size={20} color="#9ca3af" /></div>
                <div>
                  <div style={{ fontSize: 15, fontWeight: 700, color: "#fff" }}>{v.year} {v.make} {v.model}</div>
                  {v.color && <div style={{ fontSize: 12, color: "#666" }}>{v.color}</div>}
                </div>
              </div>
              <div style={{ display: "flex", gap: 6 }}>
                <button onClick={() => openEdit(v)} style={BTN_GHOST}><Edit2 size={14} /></button>
                <button onClick={() => del(v.id)} style={{ ...BTN_GHOST, color: "#ef4444" }}><Trash2 size={14} /></button>
              </div>
            </div>
            <div style={{ display: "flex", flexDirection: "column", gap: 4 }}>
              {v.license_plate && <div style={{ fontSize: 13, color: "#888" }}>Plate: <span style={{ color: "#ccc" }}>{v.license_plate}</span></div>}
              {v.vin && <div style={{ fontSize: 12, color: "#555" }}>VIN: {v.vin}</div>}
              {v.mileage > 0 && <div style={{ fontSize: 13, color: "#888" }}>Mileage: <span style={{ color: "#ccc" }}>{v.mileage.toLocaleString()}</span></div>}
              {v.auto_customers?.name && <div style={{ fontSize: 13, color: "#888", marginTop: 4 }}>Owner: <span style={{ color: "#9ca3af", fontWeight: 600 }}>{v.auto_customers.name}</span></div>}
            </div>
          </div>
        ))}
      </div>

      <Modal open={modal} onClose={() => setModal(false)} title={editing ? "Edit Vehicle" : "Add Vehicle"}>
        <div style={{ display: "flex", flexDirection: "column", gap: 14 }}>
          <div>
            <label style={{ fontSize: 13, color: "#888", display: "block", marginBottom: 6 }}>Customer (owner)</label>
            <select value={form.customer_id} onChange={e => setForm(f => ({ ...f, customer_id: e.target.value }))} style={INPUT}>
              <option value="">No customer linked</option>
              {customers.map(c => <option key={c.id} value={c.id}>{c.name}</option>)}
            </select>
          </div>
          <div style={{ display: "grid", gridTemplateColumns: "80px 1fr 1fr", gap: 12 }}>
            {[{ label: "Year", key: "year", placeholder: "2020" }, { label: "Make *", key: "make", placeholder: "Toyota" }, { label: "Model *", key: "model", placeholder: "Camry" }].map(({ label, key, placeholder }) => (
              <div key={key}>
                <label style={{ fontSize: 13, color: "#888", display: "block", marginBottom: 6 }}>{label}</label>
                <input value={(form as any)[key]} onChange={e => setForm(f => ({ ...f, [key]: e.target.value }))} placeholder={placeholder} style={INPUT} />
              </div>
            ))}
          </div>
          <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr 1fr", gap: 12 }}>
            {[{ label: "Color", key: "color", placeholder: "Silver" }, { label: "License Plate", key: "license_plate", placeholder: "ABC-1234" }, { label: "Mileage", key: "mileage", placeholder: "45000" }].map(({ label, key, placeholder }) => (
              <div key={key}>
                <label style={{ fontSize: 13, color: "#888", display: "block", marginBottom: 6 }}>{label}</label>
                <input value={(form as any)[key]} onChange={e => setForm(f => ({ ...f, [key]: e.target.value }))} placeholder={placeholder} style={INPUT} />
              </div>
            ))}
          </div>
          <div>
            <label style={{ fontSize: 13, color: "#888", display: "block", marginBottom: 6 }}>VIN</label>
            <input value={form.vin} onChange={e => setForm(f => ({ ...f, vin: e.target.value }))} placeholder="1HGBH41JXMN109186" style={INPUT} />
          </div>
          <div>
            <label style={{ fontSize: 13, color: "#888", display: "block", marginBottom: 6 }}>Notes</label>
            <textarea value={form.notes} onChange={e => setForm(f => ({ ...f, notes: e.target.value }))} rows={2} placeholder="Known issues, customer preferences..." style={{ ...INPUT, resize: "vertical" }} />
          </div>
          <div style={{ display: "flex", gap: 10, justifyContent: "flex-end", marginTop: 4 }}>
            <button onClick={() => setModal(false)} style={BTN_GHOST}>Cancel</button>
            <button onClick={save} disabled={saving || !form.make.trim() || !form.model.trim()} style={{ ...BTN, opacity: saving || !form.make.trim() || !form.model.trim() ? 0.6 : 1 }}>
              {saving ? "Saving..." : editing ? "Save Changes" : "Add Vehicle"}
            </button>
          </div>
        </div>
      </Modal>
    </div>
  )
}

export default function VehiclesPage() { return <Suspense fallback={null}><VehiclesPageInner /></Suspense> }
