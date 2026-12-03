"use client"

import { Suspense, useState, useEffect, useCallback } from "react"
import { useRouter, useSearchParams } from "next/navigation"
import { supabase } from "@/lib/supabase"
import { Wrench, Plus, X, Search, RefreshCw, Edit2, Trash2 } from "lucide-react"

const STATUSES = ["open", "in_progress", "complete", "invoiced"]
const STATUS_COLOR: Record<string, string> = { open: "#3b82f6", in_progress: "#f59e0b", complete: "#22c55e", invoiced: "#8b5cf6" }
const STATUS_LABEL: Record<string, string> = { open: "Open", in_progress: "In Progress", complete: "Complete", invoiced: "Invoiced" }
const $ = (n: number) => new Intl.NumberFormat("en-US", { style: "currency", currency: "USD", maximumFractionDigits: 0 }).format(n)
const INPUT = { width: "100%", padding: "10px 12px", backgroundColor: "#1a1a1a", border: "1px solid #2a2a2a", borderRadius: 8, color: "#fff", fontSize: 14, outline: "none", boxSizing: "border-box" as const }
const BTN = { padding: "10px 20px", backgroundColor: "#374151", color: "#fff", border: "none", borderRadius: 8, cursor: "pointer", fontSize: 14, fontWeight: 600 as const }
const BTN_GHOST = { padding: "8px 12px", backgroundColor: "transparent", color: "#666", border: "1px solid #2a2a2a", borderRadius: 8, cursor: "pointer", fontSize: 13 }

function Modal({ open, onClose, title, children }: any) {
  if (!open) return null
  return (
    <div style={{ position: "fixed", inset: 0, backgroundColor: "rgba(0,0,0,0.85)", zIndex: 100, display: "flex", alignItems: "center", justifyContent: "center", padding: 20 }}>
      <div style={{ backgroundColor: "#0d0d0d", border: "1px solid #1a1a1a", borderRadius: 16, padding: 28, width: "100%", maxWidth: 560, maxHeight: "90vh", overflowY: "auto" }}>
        <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", marginBottom: 24 }}>
          <h2 style={{ fontSize: 18, fontWeight: 700, color: "#fff", margin: 0 }}>{title}</h2>
          <button onClick={onClose} style={{ background: "none", border: "none", color: "#666", cursor: "pointer" }}><X size={20} /></button>
        </div>
        {children}
      </div>
    </div>
  )
}

function JobsPageInner() {
  const router = useRouter()
  const searchParams = useSearchParams()
  const [userId, setUserId] = useState("")
  const [tenantId, setTenantId] = useState("")
  const [jobs, setJobs] = useState<any[]>([])
  const [customers, setCustomers] = useState<any[]>([])
  const [vehicles, setVehicles] = useState<any[]>([])
  const [loading, setLoading] = useState(true)
  const [search, setSearch] = useState("")
  const [filterStatus, setFilterStatus] = useState("all")
  const [modal, setModal] = useState(false)
  const [editing, setEditing] = useState<any>(null)
  const [saving, setSaving] = useState(false)
  const [form, setForm] = useState({ customer_id: "", vehicle_id: "", description: "", status: "open", technician: "", labor_hours: "0", labor_rate: "85", parts_cost: "0", promised_date: "", notes: "" })

  const load = useCallback(async (uid: string) => {
    const [j, c, v] = await Promise.all([
      fetch(`/api/auto/jobs?user_id=${uid}`).then(r => r.json()),
      fetch(`/api/auto/customers?user_id=${uid}`).then(r => r.json()),
      fetch(`/api/auto/vehicles?user_id=${uid}`).then(r => r.json()),
    ])
    setJobs(Array.isArray(j) ? j : [])
    setCustomers(Array.isArray(c) ? c : [])
    setVehicles(Array.isArray(v) ? v : [])
    setLoading(false)
  }, [])

  useEffect(() => {
    supabase.auth.getUser().then(async ({ data }) => {
      if (!data.user) { router.push("/login"); return }
      const uid = data.user.id
      setUserId(uid)
      const { data: p } = await supabase.from("profiles").select("tenant_id").eq("id", uid).single()
      setTenantId(p?.tenant_id ?? uid)
      load(uid)
      if (searchParams.get("add") === "1") setModal(true)
    })
  }, [router, load, searchParams])

  const openAdd = () => { setEditing(null); setForm({ customer_id: "", vehicle_id: "", description: "", status: "open", technician: "", labor_hours: "0", labor_rate: "85", parts_cost: "0", promised_date: "", notes: "" }); setModal(true) }
  const openEdit = (j: any) => { setEditing(j); setForm({ customer_id: j.customer_id ?? "", vehicle_id: j.vehicle_id ?? "", description: j.description, status: j.status, technician: j.technician ?? "", labor_hours: String(j.labor_hours ?? 0), labor_rate: String(j.labor_rate ?? 85), parts_cost: String(j.parts_cost ?? 0), promised_date: j.promised_date ?? "", notes: j.notes ?? "" }); setModal(true) }

  const save = async () => {
    if (!form.description.trim()) return
    setSaving(true)
    const payload = { ...form, labor_hours: parseFloat(form.labor_hours) || 0, labor_rate: parseFloat(form.labor_rate) || 85, parts_cost: parseFloat(form.parts_cost) || 0, customer_id: form.customer_id || null, vehicle_id: form.vehicle_id || null, user_id: userId, tenant_id: tenantId }
    if (editing) await fetch("/api/auto/jobs", { method: "PATCH", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ ...payload, id: editing.id }) })
    else await fetch("/api/auto/jobs", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(payload) })
    setSaving(false); setModal(false); load(userId)
  }

  const del = async (id: string) => { if (!confirm("Delete repair order?")) return; await fetch(`/api/auto/jobs?id=${id}&user_id=${userId}`, { method: "DELETE" }); load(userId) }

  const filtered = jobs.filter(j => {
    const ms = !search || j.ro_number?.includes(search) || j.description?.toLowerCase().includes(search.toLowerCase()) || j.auto_customers?.name?.toLowerCase().includes(search.toLowerCase())
    const mst = filterStatus === "all" || j.status === filterStatus
    return ms && mst
  })

  const customerVehicles = vehicles.filter(v => !form.customer_id || v.customer_id === form.customer_id)

  if (loading) return <div style={{ display: "flex", alignItems: "center", justifyContent: "center", minHeight: "60vh" }}><RefreshCw size={28} color="#9ca3af" style={{ animation: "spin 1s linear infinite" }} /><style>{`@keyframes spin{from{transform:rotate(0deg)}to{transform:rotate(360deg)}}`}</style></div>

  return (
    <div style={{ padding: "24px 20px", maxWidth: 1200, margin: "0 auto" }}>
      <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", marginBottom: 24, flexWrap: "wrap", gap: 12 }}>
        <div>
          <h1 style={{ fontSize: 24, fontWeight: 700, color: "#fff", margin: 0 }}>Repair Orders</h1>
          <p style={{ color: "#666", fontSize: 14, margin: "4px 0 0" }}>{jobs.filter(j => j.status === "open").length} open · {jobs.filter(j => j.status === "in_progress").length} in progress</p>
        </div>
        <button onClick={openAdd} style={BTN}><span style={{ display: "flex", alignItems: "center", gap: 8 }}><Plus size={16} />New Repair Order</span></button>
      </div>

      <div style={{ display: "flex", gap: 12, marginBottom: 20, flexWrap: "wrap" }}>
        <div style={{ position: "relative", flex: 1, minWidth: 200 }}>
          <Search size={16} color="#555" style={{ position: "absolute", left: 12, top: "50%", transform: "translateY(-50%)" }} />
          <input value={search} onChange={e => setSearch(e.target.value)} placeholder="Search RO#, customer, description..." style={{ ...INPUT, paddingLeft: 36 }} />
        </div>
        <div style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
          {(["all", ...STATUSES] as const).map(s => (
            <button key={s} onClick={() => setFilterStatus(s)} style={{ padding: "8px 14px", borderRadius: 8, border: `1px solid ${filterStatus === s ? "#9ca3af" : "#2a2a2a"}`, backgroundColor: filterStatus === s ? "#37415120" : "transparent", color: filterStatus === s ? "#9ca3af" : "#666", cursor: "pointer", fontSize: 13, textTransform: "capitalize" }}>
              {s === "all" ? `All (${jobs.length})` : STATUS_LABEL[s]}
            </button>
          ))}
        </div>
      </div>

      <div style={{ backgroundColor: "#0d0d0d", border: "1px solid #1a1a1a", borderRadius: 12, overflow: "hidden" }}>
        {filtered.length === 0 ? (
          <div style={{ display: "flex", flexDirection: "column", alignItems: "center", padding: 64, gap: 12 }}>
            <Wrench size={40} color="#333" />
            <div style={{ color: "#555", fontSize: 14 }}>{search || filterStatus !== "all" ? "No jobs match" : "No repair orders yet"}</div>
            {!search && filterStatus === "all" && <button onClick={openAdd} style={BTN}>Create First RO</button>}
          </div>
        ) : filtered.map((job, idx) => (
          <div key={job.id} style={{ display: "flex", alignItems: "center", justifyContent: "space-between", padding: "14px 20px", borderBottom: idx < filtered.length - 1 ? "1px solid #111" : "none", flexWrap: "wrap", gap: 10 }}>
            <div style={{ display: "flex", alignItems: "center", gap: 12 }}>
              <div style={{ width: 36, height: 36, borderRadius: 8, backgroundColor: `${STATUS_COLOR[job.status] ?? "#666"}20`, display: "flex", alignItems: "center", justifyContent: "center" }}>
                <Wrench size={16} color={STATUS_COLOR[job.status] ?? "#666"} />
              </div>
              <div>
                <div style={{ fontSize: 14, fontWeight: 600, color: "#fff" }}>{job.ro_number} · {job.auto_customers?.name ?? "—"}</div>
                <div style={{ fontSize: 12, color: "#555" }}>
                  {job.auto_vehicles ? `${job.auto_vehicles.year ?? ""} ${job.auto_vehicles.make} ${job.auto_vehicles.model}` : "No vehicle"} · {job.description?.slice(0, 50)}{job.description?.length > 50 ? "..." : ""}
                </div>
                {job.technician && <div style={{ fontSize: 11, color: "#444", marginTop: 2 }}>Tech: {job.technician}</div>}
              </div>
            </div>
            <div style={{ display: "flex", alignItems: "center", gap: 12 }}>
              <span style={{ fontSize: 15, fontWeight: 700, color: "#fff" }}>{$(job.total ?? 0)}</span>
              <span style={{ fontSize: 11, fontWeight: 600, color: STATUS_COLOR[job.status] ?? "#666", backgroundColor: `${STATUS_COLOR[job.status] ?? "#666"}20`, padding: "3px 10px", borderRadius: 100 }}>{STATUS_LABEL[job.status]}</span>
              <button onClick={() => openEdit(job)} style={BTN_GHOST}><Edit2 size={14} /></button>
              <button onClick={() => del(job.id)} style={{ ...BTN_GHOST, color: "#ef4444" }}><Trash2 size={14} /></button>
            </div>
          </div>
        ))}
      </div>

      <Modal open={modal} onClose={() => setModal(false)} title={editing ? "Edit Repair Order" : "New Repair Order"}>
        <div style={{ display: "flex", flexDirection: "column", gap: 14 }}>
          <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 12 }}>
            <div>
              <label style={{ fontSize: 13, color: "#888", display: "block", marginBottom: 6 }}>Customer</label>
              <select value={form.customer_id} onChange={e => setForm(f => ({ ...f, customer_id: e.target.value, vehicle_id: "" }))} style={INPUT}>
                <option value="">Select customer</option>
                {customers.map(c => <option key={c.id} value={c.id}>{c.name}</option>)}
              </select>
            </div>
            <div>
              <label style={{ fontSize: 13, color: "#888", display: "block", marginBottom: 6 }}>Vehicle</label>
              <select value={form.vehicle_id} onChange={e => setForm(f => ({ ...f, vehicle_id: e.target.value }))} style={INPUT}>
                <option value="">Select vehicle</option>
                {customerVehicles.map(v => <option key={v.id} value={v.id}>{v.year} {v.make} {v.model} {v.license_plate ? `(${v.license_plate})` : ""}</option>)}
              </select>
            </div>
          </div>
          <div>
            <label style={{ fontSize: 13, color: "#888", display: "block", marginBottom: 6 }}>Description of Work *</label>
            <textarea value={form.description} onChange={e => setForm(f => ({ ...f, description: e.target.value }))} placeholder="Oil change, brake inspection, tire rotation..." rows={3} style={{ ...INPUT, resize: "vertical" }} />
          </div>
          <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 12 }}>
            <div>
              <label style={{ fontSize: 13, color: "#888", display: "block", marginBottom: 6 }}>Technician</label>
              <input value={form.technician} onChange={e => setForm(f => ({ ...f, technician: e.target.value }))} placeholder="Tech name" style={INPUT} />
            </div>
            <div>
              <label style={{ fontSize: 13, color: "#888", display: "block", marginBottom: 6 }}>Status</label>
              <select value={form.status} onChange={e => setForm(f => ({ ...f, status: e.target.value }))} style={INPUT}>
                {STATUSES.map(s => <option key={s} value={s}>{STATUS_LABEL[s]}</option>)}
              </select>
            </div>
          </div>
          <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr 1fr", gap: 12 }}>
            {[{ label: "Labor Hours", key: "labor_hours" }, { label: "Labor Rate ($/hr)", key: "labor_rate" }, { label: "Parts Cost ($)", key: "parts_cost" }].map(({ label, key }) => (
              <div key={key}>
                <label style={{ fontSize: 13, color: "#888", display: "block", marginBottom: 6 }}>{label}</label>
                <input type="number" value={(form as any)[key]} onChange={e => setForm(f => ({ ...f, [key]: e.target.value }))} style={INPUT} />
              </div>
            ))}
          </div>
          <div style={{ padding: "10px 14px", backgroundColor: "#111", borderRadius: 8, fontSize: 14, color: "#fff" }}>
            Estimated Total: <strong>{$(((parseFloat(form.labor_hours) || 0) * (parseFloat(form.labor_rate) || 85)) + (parseFloat(form.parts_cost) || 0))}</strong>
          </div>
          <div style={{ display: "flex", gap: 10, justifyContent: "flex-end", marginTop: 4 }}>
            <button onClick={() => setModal(false)} style={BTN_GHOST}>Cancel</button>
            <button onClick={save} disabled={saving || !form.description.trim()} style={{ ...BTN, opacity: saving || !form.description.trim() ? 0.6 : 1 }}>
              {saving ? "Saving..." : editing ? "Save Changes" : "Create RO"}
            </button>
          </div>
        </div>
      </Modal>
    </div>
  )
}

export default function JobsPage() { return <Suspense fallback={null}><JobsPageInner /></Suspense> }
