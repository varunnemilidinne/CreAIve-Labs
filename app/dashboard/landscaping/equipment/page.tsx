"use client"

import { useEffect, useState } from "react"
import { supabase } from "@/lib/supabase"
import { Plus, Wrench, AlertTriangle, CheckCircle, X, ChevronDown, ChevronUp } from "lucide-react"

const ACCENT = "#50c8a0"
const ACCENT_BG = "#1a3a1a"
const EQUIPMENT_TYPES = ["Mower (Riding)", "Mower (Push)", "Zero-Turn Mower", "String Trimmer", "Blower", "Edger", "Chainsaw", "Hedge Trimmer", "Truck/Trailer", "Sprayer", "Other"]
const SERVICE_TYPES = ["Oil Change", "Blade Sharpening", "Air Filter", "Spark Plug", "Belt Replacement", "Tire Service", "Full Service", "Repair", "Other"]

interface Equipment {
  id: string; name: string; type: string | null; serial_number: string | null
  purchase_date: string | null; last_service_date: string | null; next_service_date: string | null; notes: string | null
}
interface ServiceLog {
  id: string; equipment_id: string; date: string; service_type: string
  description: string | null; cost: number | null; performed_by: string | null; notes: string | null
}

function serviceStatus(nextDate: string | null): "ok" | "soon" | "overdue" {
  if (!nextDate) return "ok"
  const diff = (new Date(nextDate).getTime() - Date.now()) / 86400000
  if (diff < 0) return "overdue"
  if (diff <= 7) return "soon"
  return "ok"
}

const STATUS_ICON = {
  ok:      { icon: CheckCircle, color: ACCENT },
  soon:    { icon: AlertTriangle, color: "#f59e0b" },
  overdue: { icon: AlertTriangle, color: "#e05555" },
}

export default function EquipmentPage() {
  const [equipment, setEquipment] = useState<Equipment[]>([])
  const [logs, setLogs] = useState<Record<string, ServiceLog[]>>({})
  const [expanded, setExpanded] = useState<string | null>(null)
  const [loading, setLoading] = useState(true)
  const [tenantId, setTenantId] = useState("")
  const [showAddEquip, setShowAddEquip] = useState(false)
  const [showLogModal, setShowLogModal] = useState<string | null>(null)
  const [saving, setSaving] = useState(false)

  const equipBlank = { name: "", type: "Mower (Push)", serial_number: "", purchase_date: "", next_service_date: "", notes: "" }
  const logBlank = { date: new Date().toISOString().split("T")[0], service_type: "Oil Change", description: "", cost: "", performed_by: "", notes: "", next_service_date: "" }
  const [equipForm, setEquipForm] = useState(equipBlank)
  const [logForm, setLogForm] = useState(logBlank)

  useEffect(() => { load() }, [])

  async function load() {
    setLoading(true)
    const { data: { user } } = await supabase.auth.getUser()
    if (!user) return
    const { data: profile } = await supabase.from("profiles").select("tenant_id").eq("id", user.id).single()
    const tid = profile?.tenant_id ?? ""
    setTenantId(tid)
    if (!tid) { setLoading(false); return }
    const res = await fetch(`/api/landscaping/equipment?tenant_id=${tid}`)
    const json = await res.json()
    setEquipment(json.equipment ?? [])
    setLoading(false)
  }

  async function loadLogs(equipId: string) {
    if (logs[equipId]) return
    const res = await fetch(`/api/landscaping/equipment?tenant_id=${tenantId}&equipment_id=${equipId}`)
    const json = await res.json()
    setLogs(prev => ({ ...prev, [equipId]: json.logs ?? [] }))
  }

  function toggleExpand(id: string) {
    if (expanded === id) { setExpanded(null); return }
    setExpanded(id)
    loadLogs(id)
  }

  async function saveEquipment() {
    if (!equipForm.name) return
    setSaving(true)
    await fetch("/api/landscaping/equipment", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ ...equipForm, tenant_id: tenantId }),
    })
    setShowAddEquip(false); setEquipForm(equipBlank)
    await load()
    setSaving(false)
  }

  async function saveLog(equipId: string) {
    if (!logForm.service_type || !logForm.date) return
    setSaving(true)
    const res = await fetch("/api/landscaping/equipment", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ action: "log", equipment_id: equipId, tenant_id: tenantId, ...logForm, cost: logForm.cost ? parseFloat(logForm.cost) : null }),
    })
    if (res.ok) {
      setShowLogModal(null); setLogForm(logBlank)
      setLogs(prev => ({ ...prev, [equipId]: [] })) // reset so it reloads
      await load(); loadLogs(equipId)
    }
    setSaving(false)
  }

  async function deleteEquip(id: string) {
    if (!confirm("Delete this equipment and all its service history?")) return
    await fetch("/api/landscaping/equipment", { method: "DELETE", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ id }) })
    setEquipment(prev => prev.filter(e => e.id !== id))
  }

  const inp = { background: "#111", border: "1px solid #222", borderRadius: 8, padding: "9px 12px", color: "#fff", fontSize: 14, outline: "none", width: "100%" } as const
  const sel = { ...inp, appearance: "none" as const }

  const overdue = equipment.filter(e => serviceStatus(e.next_service_date) === "overdue").length
  const dueSoon = equipment.filter(e => serviceStatus(e.next_service_date) === "soon").length

  return (
    <div style={{ padding: 24, maxWidth: 900, margin: "0 auto" }}>
      <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", marginBottom: 24 }}>
        <div>
          <h1 style={{ fontSize: 22, fontWeight: 700, margin: 0 }}>Equipment</h1>
          <p style={{ color: "#555", fontSize: 13, margin: "4px 0 0" }}>Track maintenance schedules and service history for all equipment.</p>
        </div>
        <button onClick={() => setShowAddEquip(true)} style={{ display: "flex", alignItems: "center", gap: 7, background: ACCENT, border: "none", borderRadius: 10, padding: "9px 16px", color: "#000", fontWeight: 700, fontSize: 14, cursor: "pointer" }}>
          <Plus size={15} /> Add Equipment
        </button>
      </div>

      {/* Alert bar */}
      {(overdue > 0 || dueSoon > 0) && (
        <div style={{ background: overdue > 0 ? "#2a1500" : "#1a1800", border: `1px solid ${overdue > 0 ? "#e05555" : "#f59e0b"}`, borderRadius: 10, padding: "12px 16px", marginBottom: 20, display: "flex", alignItems: "center", gap: 10 }}>
          <AlertTriangle size={16} color={overdue > 0 ? "#e05555" : "#f59e0b"} />
          <span style={{ color: overdue > 0 ? "#e05555" : "#f59e0b", fontSize: 14 }}>
            {overdue > 0 ? `${overdue} equipment overdue for service. ` : ""}
            {dueSoon > 0 ? `${dueSoon} equipment due for service within 7 days.` : ""}
          </span>
        </div>
      )}

      {loading ? (
        <div style={{ color: "#555", padding: 32 }}>Loading...</div>
      ) : equipment.length === 0 ? (
        <div style={{ background: "#0d0d0d", border: "1px solid #1a1a1a", borderRadius: 12, padding: 48, textAlign: "center" }}>
          <Wrench size={32} style={{ color: "#333", marginBottom: 12 }} />
          <div style={{ color: "#555", fontSize: 14 }}>No equipment added yet. Add your mowers, trimmers, and other tools.</div>
        </div>
      ) : (
        <div style={{ display: "flex", flexDirection: "column", gap: 10 }}>
          {equipment.map(eq => {
            const st = serviceStatus(eq.next_service_date)
            const { icon: Icon, color } = STATUS_ICON[st]
            const isExpanded = expanded === eq.id
            return (
              <div key={eq.id} style={{ background: "#0d0d0d", border: `1px solid ${st === "ok" ? "#1a1a1a" : color + "40"}`, borderRadius: 12 }}>
                <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", padding: 16, cursor: "pointer" }} onClick={() => toggleExpand(eq.id)}>
                  <div style={{ display: "flex", alignItems: "center", gap: 12 }}>
                    <Icon size={18} color={color} />
                    <div>
                      <div style={{ fontWeight: 600, fontSize: 15 }}>{eq.name}</div>
                      <div style={{ fontSize: 12, color: "#555" }}>{eq.type ?? "Equipment"}{eq.serial_number ? ` · S/N: ${eq.serial_number}` : ""}</div>
                    </div>
                  </div>
                  <div style={{ display: "flex", alignItems: "center", gap: 10 }}>
                    <div style={{ textAlign: "right" }}>
                      {eq.last_service_date && <div style={{ fontSize: 12, color: "#555" }}>Last: {eq.last_service_date}</div>}
                      {eq.next_service_date && <div style={{ fontSize: 12, color }}>{st === "overdue" ? " Overdue: " : st === "soon" ? "Due: " : "Next: "}{eq.next_service_date}</div>}
                    </div>
                    <button onClick={e => { e.stopPropagation(); setShowLogModal(eq.id); setLogForm(logBlank) }} style={{ background: ACCENT_BG, border: `1px solid ${ACCENT}`, borderRadius: 8, padding: "6px 12px", color: ACCENT, fontSize: 12, cursor: "pointer", whiteSpace: "nowrap" }}>
                      + Service
                    </button>
                    {isExpanded ? <ChevronUp size={16} color="#555" /> : <ChevronDown size={16} color="#555" />}
                  </div>
                </div>

                {isExpanded && (
                  <div style={{ borderTop: "1px solid #111", padding: 16 }}>
                    {(logs[eq.id] ?? []).length === 0 ? (
                      <div style={{ color: "#444", fontSize: 13 }}>No service history yet.</div>
                    ) : (
                      <div style={{ display: "flex", flexDirection: "column", gap: 8 }}>
                        {(logs[eq.id] ?? []).map(l => (
                          <div key={l.id} style={{ display: "flex", justifyContent: "space-between", background: "#111", borderRadius: 8, padding: "10px 14px" }}>
                            <div>
                              <span style={{ fontWeight: 600, fontSize: 13 }}>{l.service_type}</span>
                              {l.description && <span style={{ color: "#666", fontSize: 13 }}> — {l.description}</span>}
                              {l.performed_by && <span style={{ color: "#555", fontSize: 12 }}> by {l.performed_by}</span>}
                            </div>
                            <div style={{ textAlign: "right" }}>
                              <div style={{ fontSize: 12, color: "#555" }}>{l.date}</div>
                              {l.cost && <div style={{ fontSize: 12, color: ACCENT }}>${l.cost}</div>}
                            </div>
                          </div>
                        ))}
                      </div>
                    )}
                    <button onClick={() => deleteEquip(eq.id)} style={{ marginTop: 12, background: "none", border: "none", color: "#333", fontSize: 12, cursor: "pointer" }}>Delete equipment</button>
                  </div>
                )}
              </div>
            )
          })}
        </div>
      )}

      {/* Add Equipment Modal */}
      {showAddEquip && (
        <div style={{ position: "fixed", inset: 0, background: "rgba(0,0,0,0.8)", zIndex: 200, display: "flex", alignItems: "center", justifyContent: "center", padding: 16 }}>
          <div style={{ background: "#0d0d0d", border: "1px solid #1a1a1a", borderRadius: 16, padding: 24, width: "100%", maxWidth: 480 }}>
            <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", marginBottom: 20 }}>
              <h2 style={{ margin: 0, fontSize: 18, fontWeight: 700 }}>Add Equipment</h2>
              <button onClick={() => setShowAddEquip(false)} style={{ background: "none", border: "none", color: "#555", cursor: "pointer" }}><X size={20} /></button>
            </div>
            <div style={{ display: "flex", flexDirection: "column", gap: 12 }}>
              <input placeholder="Equipment name *" value={equipForm.name} onChange={e => setEquipForm(f => ({ ...f, name: e.target.value }))} style={inp} />
              <select value={equipForm.type} onChange={e => setEquipForm(f => ({ ...f, type: e.target.value }))} style={sel}>
                {EQUIPMENT_TYPES.map(t => <option key={t} value={t}>{t}</option>)}
              </select>
              <input placeholder="Serial number" value={equipForm.serial_number} onChange={e => setEquipForm(f => ({ ...f, serial_number: e.target.value }))} style={inp} />
              <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 10 }}>
                <div><label style={{ fontSize: 11, color: "#555", display: "block", marginBottom: 4 }}>Purchase Date</label><input type="date" value={equipForm.purchase_date} onChange={e => setEquipForm(f => ({ ...f, purchase_date: e.target.value }))} style={{ ...inp, colorScheme: "dark" }} /></div>
                <div><label style={{ fontSize: 11, color: "#555", display: "block", marginBottom: 4 }}>Next Service Date</label><input type="date" value={equipForm.next_service_date} onChange={e => setEquipForm(f => ({ ...f, next_service_date: e.target.value }))} style={{ ...inp, colorScheme: "dark" }} /></div>
              </div>
              <textarea placeholder="Notes" value={equipForm.notes} onChange={e => setEquipForm(f => ({ ...f, notes: e.target.value }))} rows={2} style={{ ...inp, resize: "vertical" }} />
              <button onClick={saveEquipment} disabled={saving || !equipForm.name} style={{ background: ACCENT, border: "none", borderRadius: 10, padding: "12px 0", color: "#000", fontWeight: 700, fontSize: 15, cursor: "pointer", marginTop: 4 }}>
                {saving ? "Saving..." : "Add Equipment"}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Log Service Modal */}
      {showLogModal && (
        <div style={{ position: "fixed", inset: 0, background: "rgba(0,0,0,0.8)", zIndex: 200, display: "flex", alignItems: "center", justifyContent: "center", padding: 16 }}>
          <div style={{ background: "#0d0d0d", border: "1px solid #1a1a1a", borderRadius: 16, padding: 24, width: "100%", maxWidth: 480 }}>
            <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", marginBottom: 20 }}>
              <h2 style={{ margin: 0, fontSize: 18, fontWeight: 700 }}>Log Service</h2>
              <button onClick={() => setShowLogModal(null)} style={{ background: "none", border: "none", color: "#555", cursor: "pointer" }}><X size={20} /></button>
            </div>
            <div style={{ display: "flex", flexDirection: "column", gap: 12 }}>
              <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 10 }}>
                <input type="date" value={logForm.date} onChange={e => setLogForm(f => ({ ...f, date: e.target.value }))} style={{ ...inp, colorScheme: "dark" }} />
                <select value={logForm.service_type} onChange={e => setLogForm(f => ({ ...f, service_type: e.target.value }))} style={sel}>
                  {SERVICE_TYPES.map(t => <option key={t} value={t}>{t}</option>)}
                </select>
              </div>
              <input placeholder="Description" value={logForm.description} onChange={e => setLogForm(f => ({ ...f, description: e.target.value }))} style={inp} />
              <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 10 }}>
                <input type="number" placeholder="Cost ($)" value={logForm.cost} onChange={e => setLogForm(f => ({ ...f, cost: e.target.value }))} style={inp} />
                <input placeholder="Performed by" value={logForm.performed_by} onChange={e => setLogForm(f => ({ ...f, performed_by: e.target.value }))} style={inp} />
              </div>
              <div><label style={{ fontSize: 11, color: "#555", display: "block", marginBottom: 4 }}>Next Service Date</label><input type="date" value={logForm.next_service_date} onChange={e => setLogForm(f => ({ ...f, next_service_date: e.target.value }))} style={{ ...inp, colorScheme: "dark" }} /></div>
              <textarea placeholder="Notes" value={logForm.notes} onChange={e => setLogForm(f => ({ ...f, notes: e.target.value }))} rows={2} style={{ ...inp, resize: "vertical" }} />
              <button onClick={() => saveLog(showLogModal)} disabled={saving} style={{ background: ACCENT, border: "none", borderRadius: 10, padding: "12px 0", color: "#000", fontWeight: 700, fontSize: 15, cursor: "pointer", marginTop: 4 }}>
                {saving ? "Saving..." : "Save Service Record"}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  )
}
