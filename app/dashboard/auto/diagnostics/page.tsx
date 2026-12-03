"use client"

import { useState, useEffect, useCallback } from "react"
import { supabase } from "@/lib/supabase"
import { Stethoscope, Plus, X, Search, CheckCircle, AlertCircle, AlertTriangle, Car } from "lucide-react"

const ACCENT = "#E74C3C"
const SEVERITY = ["Low", "Medium", "High", "Critical"]
const SEVERITY_COLOR: Record<string, string> = { Low: "#3498db", Medium: "#f39c12", High: "#e07030", Critical: "#E74C3C" }

const INPUT: React.CSSProperties = { width: "100%", padding: "10px 12px", background: "#1a1a1a", border: "1px solid #2a2a2a", borderRadius: 8, color: "#fff", fontSize: 14, outline: "none", boxSizing: "border-box" }
const LABEL: React.CSSProperties = { display: "block", fontSize: 12, color: "#888", marginBottom: 6, fontWeight: 500 }

function Modal({ open, onClose, title, children }: any) {
  if (!open) return null
  return (
    <div style={{ position: "fixed", inset: 0, background: "rgba(0,0,0,0.85)", zIndex: 100, display: "flex", alignItems: "center", justifyContent: "center", padding: 20 }}>
      <div style={{ background: "#0d0d0d", border: "1px solid #1a1a1a", borderRadius: 16, padding: 28, width: "100%", maxWidth: 580, maxHeight: "90vh", overflowY: "auto" }}>
        <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", marginBottom: 24 }}>
          <h2 style={{ fontSize: 18, fontWeight: 700, color: "#fff", margin: 0 }}>{title}</h2>
          <button onClick={onClose} style={{ background: "none", border: "none", color: "#666", cursor: "pointer" }}><X size={20} /></button>
        </div>
        {children}
      </div>
    </div>
  )
}

const blank = { vehicle_id: "", dtc_code: "", description: "", severity: "Medium", scan_date: new Date().toISOString().split("T")[0], technician: "", symptoms: "", recommended_repair: "", work_order_id: "", resolved: false, notes: "" }

export default function DiagnosticsPage() {
  const [userId, setUserId] = useState("")
  const [tenantId, setTenantId] = useState("")
  const [scans, setScans] = useState<any[]>([])
  const [vehicles, setVehicles] = useState<any[]>([])
  const [loading, setLoading] = useState(true)
  const [search, setSearch] = useState("")
  const [filter, setFilter] = useState("open")
  const [modal, setModal] = useState(false)
  const [form, setForm] = useState({ ...blank })
  const [saving, setSaving] = useState(false)

  const load = useCallback(async (uid: string) => {
    const [s, v] = await Promise.all([
      supabase.from("auto_diagnostics").select("*, auto_vehicles(year, make, model, license_plate)").eq("user_id", uid).order("scan_date", { ascending: false }),
      supabase.from("auto_vehicles").select("id, year, make, model, license_plate").eq("user_id", uid).order("make"),
    ])
    setScans(s.data ?? [])
    setVehicles(v.data ?? [])
    setLoading(false)
  }, [])

  useEffect(() => {
    supabase.auth.getUser().then(async ({ data }) => {
      if (!data.user) return
      const uid = data.user.id
      setUserId(uid)
      const { data: profile } = await supabase.from("profiles").select("tenant_id").eq("id", uid).single()
      setTenantId(profile?.tenant_id ?? "")
      load(uid)
    })
  }, [load])

  async function save() {
    if (!form.dtc_code.trim() && !form.description.trim()) return
    setSaving(true)
    const payload = { ...form, user_id: userId, tenant_id: tenantId, vehicle_id: form.vehicle_id || null, work_order_id: form.work_order_id || null }
    const { data } = await supabase.from("auto_diagnostics").insert([payload]).select("*, auto_vehicles(year, make, model, license_plate)").single()
    if (data) setScans(prev => [data, ...prev])
    setSaving(false)
    setModal(false)
  }

  async function toggleResolved(scan: any) {
    const { data } = await supabase.from("auto_diagnostics").update({ resolved: !scan.resolved }).eq("id", scan.id).select().single()
    if (data) setScans(prev => prev.map(s => s.id === scan.id ? { ...s, resolved: !s.resolved } : s))
  }

  async function remove(id: string) {
    if (!confirm("Delete this diagnostic record?")) return
    await supabase.from("auto_diagnostics").delete().eq("id", id)
    setScans(prev => prev.filter(s => s.id !== id))
  }

  const filtered = scans.filter(s => {
    if (filter === "open" && s.resolved) return false
    if (filter === "resolved" && !s.resolved) return false
    const q = search.toLowerCase()
    if (!q) return true
    return (s.dtc_code ?? "").toLowerCase().includes(q) || (s.description ?? "").toLowerCase().includes(q) ||
      (s.auto_vehicles?.make ?? "").toLowerCase().includes(q) || (s.auto_vehicles?.model ?? "").toLowerCase().includes(q)
  })

  const openCount = scans.filter(s => !s.resolved).length
  const criticalCount = scans.filter(s => !s.resolved && s.severity === "Critical").length

  return (
    <div>
      <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", marginBottom: 28, flexWrap: "wrap", gap: 12 }}>
        <div>
          <h1 style={{ fontSize: 24, fontWeight: 700, margin: 0 }}>Diagnostics</h1>
          <p style={{ color: "#666", fontSize: 14, margin: "4px 0 0" }}>
            {openCount} open {criticalCount > 0 && <span style={{ color: ACCENT, fontWeight: 600 }}>· {criticalCount} critical</span>}
          </p>
        </div>
        <button onClick={() => { setForm({ ...blank }); setModal(true) }} style={{ display: "flex", alignItems: "center", gap: 8, padding: "10px 18px", background: ACCENT, border: "none", borderRadius: 8, color: "#fff", cursor: "pointer", fontSize: 14, fontWeight: 600 }}>
          <Plus size={16} /> Log Scan
        </button>
      </div>

      {/* Summary cards */}
      <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(140px, 1fr))", gap: 14, marginBottom: 24 }}>
        {SEVERITY.map(sev => {
          const count = scans.filter(s => !s.resolved && s.severity === sev).length
          return (
            <div key={sev} style={{ background: "#0d0d0d", border: `1px solid ${SEVERITY_COLOR[sev]}22`, borderRadius: 10, padding: "14px 16px" }}>
              <div style={{ fontSize: 11, color: "#666", fontWeight: 600, textTransform: "uppercase", letterSpacing: 0.5, marginBottom: 6 }}>{sev}</div>
              <div style={{ fontSize: 26, fontWeight: 800, color: count > 0 ? SEVERITY_COLOR[sev] : "#333" }}>{count}</div>
              <div style={{ fontSize: 11, color: "#444" }}>open</div>
            </div>
          )
        })}
      </div>

      {/* Filters */}
      <div style={{ display: "flex", gap: 10, marginBottom: 20, flexWrap: "wrap" }}>
        <div style={{ position: "relative", flex: 1, minWidth: 200 }}>
          <Search size={14} style={{ position: "absolute", left: 12, top: "50%", transform: "translateY(-50%)", color: "#555" }} />
          <input style={{ ...INPUT, paddingLeft: 36 }} placeholder="Search DTC code, vehicle..." value={search} onChange={e => setSearch(e.target.value)} />
        </div>
        {["all", "open", "resolved"].map(f => (
          <button key={f} onClick={() => setFilter(f)} style={{ padding: "10px 16px", background: filter === f ? ACCENT : "#1a1a1a", border: `1px solid ${filter === f ? ACCENT : "#2a2a2a"}`, borderRadius: 8, color: filter === f ? "#fff" : "#888", cursor: "pointer", fontSize: 13, fontWeight: 500, textTransform: "capitalize" }}>
            {f}
          </button>
        ))}
      </div>

      {loading ? (
        <div style={{ textAlign: "center", padding: 60, color: "#555" }}>Loading...</div>
      ) : filtered.length === 0 ? (
        <div style={{ background: "#0d0d0d", border: "1px solid #1a1a1a", borderRadius: 12, padding: 48, textAlign: "center" }}>
          <Stethoscope size={40} color="#333" style={{ marginBottom: 12 }} />
          <p style={{ color: "#666", margin: "0 0 16px", fontSize: 14 }}>No diagnostic scans logged yet.</p>
          <button onClick={() => { setForm({ ...blank }); setModal(true) }} style={{ padding: "10px 20px", background: ACCENT, border: "none", borderRadius: 8, color: "#fff", cursor: "pointer", fontSize: 14, fontWeight: 600 }}>Log First Scan</button>
        </div>
      ) : (
        <div style={{ display: "flex", flexDirection: "column", gap: 10 }}>
          {filtered.map(scan => {
            const sev = scan.severity ?? "Medium"
            const sevColor = SEVERITY_COLOR[sev] ?? "#888"
            const v = scan.auto_vehicles
            return (
              <div key={scan.id} style={{ background: "#0d0d0d", border: `1px solid ${scan.resolved ? "#111" : "#1a1a1a"}`, borderRadius: 12, padding: 20, opacity: scan.resolved ? 0.65 : 1 }}>
                <div style={{ display: "flex", alignItems: "flex-start", gap: 14, flexWrap: "wrap" }}>
                  <div style={{ width: 40, height: 40, borderRadius: 10, background: sevColor + "18", display: "flex", alignItems: "center", justifyContent: "center", flexShrink: 0 }}>
                    {sev === "Critical" ? <AlertCircle size={18} color={sevColor} /> : sev === "High" ? <AlertTriangle size={18} color={sevColor} /> : <Stethoscope size={18} color={sevColor} />}
                  </div>
                  <div style={{ flex: 1, minWidth: 200 }}>
                    <div style={{ display: "flex", alignItems: "center", gap: 10, flexWrap: "wrap" }}>
                      {scan.dtc_code && (
                        <span style={{ fontSize: 14, fontWeight: 800, color: "#fff", fontFamily: "monospace", background: "#1a1a1a", padding: "2px 8px", borderRadius: 4 }}>{scan.dtc_code}</span>
                      )}
                      <span style={{ fontSize: 12, fontWeight: 600, color: sevColor, padding: "2px 8px", background: sevColor + "18", borderRadius: 99 }}>{sev}</span>
                      {scan.resolved && <span style={{ fontSize: 12, fontWeight: 600, color: "#27ae60", padding: "2px 8px", background: "#27ae6018", borderRadius: 99 }}>Resolved</span>}
                    </div>
                    <div style={{ fontSize: 14, color: "#ddd", marginTop: 6 }}>{scan.description}</div>
                    {v && (
                      <div style={{ display: "flex", alignItems: "center", gap: 5, marginTop: 4, fontSize: 13, color: "#888" }}>
                        <Car size={12} color="#555" />
                        {v.year} {v.make} {v.model}{v.license_plate ? ` · ${v.license_plate}` : ""}
                      </div>
                    )}
                    {scan.recommended_repair && (
                      <div style={{ marginTop: 8, padding: "8px 12px", background: "#111", borderRadius: 8, fontSize: 13, color: "#aaa", borderLeft: `3px solid ${sevColor}` }}>
                        <strong style={{ color: "#ccc" }}>Recommended: </strong>{scan.recommended_repair}
                      </div>
                    )}
                    {scan.symptoms && <div style={{ marginTop: 4, fontSize: 12, color: "#666" }}>Symptoms: {scan.symptoms}</div>}
                    <div style={{ marginTop: 4, fontSize: 11, color: "#555" }}>
                      Scanned {scan.scan_date}{scan.technician ? ` · ${scan.technician}` : ""}
                    </div>
                  </div>
                  <div style={{ display: "flex", gap: 8, flexShrink: 0 }}>
                    <button onClick={() => toggleResolved(scan)} title={scan.resolved ? "Mark Open" : "Mark Resolved"} style={{ padding: "7px 12px", background: "#1a1a1a", border: "1px solid #2a2a2a", borderRadius: 8, color: scan.resolved ? "#888" : "#27ae60", cursor: "pointer", fontSize: 13 }}>
                      <CheckCircle size={14} />
                    </button>
                    <button onClick={() => remove(scan.id)} style={{ padding: "7px 12px", background: "#1a1a1a", border: "1px solid #2a2a2a", borderRadius: 8, color: "#e05555", cursor: "pointer", fontSize: 13 }}>
                      <X size={14} />
                    </button>
                  </div>
                </div>
              </div>
            )
          })}
        </div>
      )}

      <Modal open={modal} onClose={() => setModal(false)} title="Log Diagnostic Scan">
        <div style={{ display: "flex", flexDirection: "column", gap: 16 }}>
          <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 12 }}>
            <div>
              <label style={LABEL}>DTC Code</label>
              <input style={{ ...INPUT, fontFamily: "monospace", textTransform: "uppercase" }} value={form.dtc_code} onChange={e => setForm(p => ({ ...p, dtc_code: e.target.value.toUpperCase() }))} placeholder="P0301, C1234..." />
            </div>
            <div>
              <label style={LABEL}>Severity</label>
              <select style={{ ...INPUT, appearance: "none" }} value={form.severity} onChange={e => setForm(p => ({ ...p, severity: e.target.value }))}>
                {SEVERITY.map(s => <option key={s}>{s}</option>)}
              </select>
            </div>
          </div>
          <div>
            <label style={LABEL}>Description / Fault</label>
            <input style={INPUT} value={form.description} onChange={e => setForm(p => ({ ...p, description: e.target.value }))} placeholder="Cylinder 1 misfire detected" />
          </div>
          <div>
            <label style={LABEL}>Vehicle</label>
            <select style={{ ...INPUT, appearance: "none" }} value={form.vehicle_id} onChange={e => setForm(p => ({ ...p, vehicle_id: e.target.value }))}>
              <option value="">-- Select vehicle --</option>
              {vehicles.map(v => <option key={v.id} value={v.id}>{v.year} {v.make} {v.model}{v.license_plate ? ` (${v.license_plate})` : ""}</option>)}
            </select>
          </div>
          <div>
            <label style={LABEL}>Customer Symptoms</label>
            <input style={INPUT} value={form.symptoms} onChange={e => setForm(p => ({ ...p, symptoms: e.target.value }))} placeholder="Engine light on, rough idle at startup..." />
          </div>
          <div>
            <label style={LABEL}>Recommended Repair</label>
            <input style={INPUT} value={form.recommended_repair} onChange={e => setForm(p => ({ ...p, recommended_repair: e.target.value }))} placeholder="Replace ignition coil on cylinder 1" />
          </div>
          <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 12 }}>
            <div>
              <label style={LABEL}>Scan Date</label>
              <input style={INPUT} type="date" value={form.scan_date} onChange={e => setForm(p => ({ ...p, scan_date: e.target.value }))} />
            </div>
            <div>
              <label style={LABEL}>Technician</label>
              <input style={INPUT} value={form.technician} onChange={e => setForm(p => ({ ...p, technician: e.target.value }))} placeholder="Tech name" />
            </div>
          </div>
          <div>
            <label style={LABEL}>Notes</label>
            <textarea style={{ ...INPUT, minHeight: 72, resize: "vertical" }} value={form.notes} onChange={e => setForm(p => ({ ...p, notes: e.target.value }))} />
          </div>
          <div style={{ display: "flex", gap: 10, justifyContent: "flex-end", marginTop: 8 }}>
            <button onClick={() => setModal(false)} style={{ padding: "10px 20px", background: "transparent", border: "1px solid #2a2a2a", borderRadius: 8, color: "#888", cursor: "pointer", fontSize: 14 }}>Cancel</button>
            <button onClick={save} disabled={saving} style={{ padding: "10px 20px", background: ACCENT, border: "none", borderRadius: 8, color: "#fff", cursor: "pointer", fontSize: 14, fontWeight: 600 }}>
              {saving ? "Saving..." : "Log Scan"}
            </button>
          </div>
        </div>
      </Modal>
    </div>
  )
}
