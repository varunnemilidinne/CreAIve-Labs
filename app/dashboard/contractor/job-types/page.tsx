"use client"

import { useEffect, useState } from "react"
import { supabase } from "@/lib/supabase"
import ScanPhotoModal, { ScannedItem, ScannedServiceItem } from "@/app/components/ScanPhotoModal"

const ACCENT = "#4a9edd"
const ACCENT_BG = "#1a3a5c"
const ACCENT_BORDER = "#4a9edd40"

interface JobType {
  id: string; tenant_id: string; name: string; active: boolean; sort_order: number
}

const inputStyle: React.CSSProperties = {
  background: "#111", border: "1px solid #222", borderRadius: 8,
  padding: "10px 14px", color: "#fff", fontSize: 14, width: "100%",
  outline: "none", boxSizing: "border-box",
}

const DEFAULT_TYPES = [
  "Plumbing", "Electrical", "HVAC", "Roofing", "Flooring",
  "Painting", "Drywall", "Concrete", "Demolition", "Other",
]

export default function ContractorJobTypesPage() {
  const [types, setTypes] = useState<JobType[]>([])
  const [loading, setLoading] = useState(true)
  const [tenantId, setTenantId] = useState<string | null>(null)
  const [showAdd, setShowAdd] = useState(false)
  const [editingId, setEditingId] = useState<string | null>(null)
  const [saving, setSaving] = useState(false)
  const [newName, setNewName] = useState("")
  const [editName, setEditName] = useState("")

  useEffect(() => {
    supabase.auth.getUser().then(async ({ data: { user } }) => {
      if (!user) return
      const { data: prof } = await supabase.from("profiles").select("tenant_id").eq("id", user.id).single()
      const tid = prof?.tenant_id ?? null
      setTenantId(tid)
      if (tid) {
        const { data } = await supabase.from("service_catalog")
          .select("*").eq("tenant_id", tid).order("sort_order").order("name")
        setTypes(data ?? [])
      }
      setLoading(false)
    })
  }, [])

  async function addType(e: React.FormEvent) {
    e.preventDefault()
    if (!tenantId || !newName.trim()) return
    setSaving(true)
    const { data } = await supabase.from("service_catalog").insert({
      tenant_id: tenantId,
      name: newName.trim(),
      price: 0,
      duration_mins: 0,
      sort_order: types.length,
    }).select().single()
    if (data) setTypes(prev => [...prev, data as JobType])
    setNewName("")
    setShowAdd(false)
    setSaving(false)
  }

  async function saveEdit(id: string) {
    if (!editName.trim()) return
    setSaving(true)
    const { data } = await supabase.from("service_catalog")
      .update({ name: editName.trim() }).eq("id", id).select().single()
    if (data) setTypes(prev => prev.map(t => t.id === id ? data as JobType : t))
    setEditingId(null)
    setSaving(false)
  }

  async function toggleActive(jt: JobType) {
    const { data } = await supabase.from("service_catalog")
      .update({ active: !jt.active }).eq("id", jt.id).select().single()
    if (data) setTypes(prev => prev.map(t => t.id === jt.id ? data as JobType : t))
  }

  async function deleteType(id: string) {
    if (!confirm("Delete this job type?")) return
    await supabase.from("service_catalog").delete().eq("id", id)
    setTypes(prev => prev.filter(t => t.id !== id))
  }

  const [showScan, setShowScan] = useState(false)

  async function handleScanConfirm(scanned: ScannedItem[]) {
    if (!tenantId) return
    const toInsert = scanned.map((item, i) => {
      const s = item as ScannedServiceItem
      return { tenant_id: tenantId, name: s.name.trim(), price: s.price ?? 0, duration_mins: 0, sort_order: types.length + i }
    }).filter(x => x.name)
    const { data } = await supabase.from("service_catalog").insert(toInsert).select()
    if (data) setTypes(prev => [...prev, ...(data as JobType[])])
    setShowScan(false)
  }

  async function loadDefaults() {
    if (!tenantId) return
    setSaving(true)
    const toInsert = DEFAULT_TYPES.map((name, i) => ({ tenant_id: tenantId, name, price: 0, duration_mins: 0, sort_order: i }))
    const { data } = await supabase.from("service_catalog").insert(toInsert).select()
    if (data) setTypes(prev => [...prev, ...(data as JobType[])])
    setSaving(false)
  }

  const activeCount = types.filter(t => t.active).length

  return (
    <div style={{ padding: 32, maxWidth: 640, margin: "0 auto" }}>
      <div style={{ display: "flex", justifyContent: "space-between", alignItems: "flex-start", marginBottom: 8 }}>
        <div>
          <h1 style={{ fontSize: 24, fontWeight: 800, marginBottom: 4 }}>Job Types</h1>
          <p style={{ color: "#555", fontSize: 14 }}>Configure job type options used when creating or scheduling jobs</p>
        </div>
        <div style={{ display: "flex", gap: 8, marginTop: 4 }}>
          {types.length === 0 && !loading && (
            <button onClick={loadDefaults} disabled={saving}
              style={{ background: "#111", border: "1px solid #222", borderRadius: 8, padding: "10px 16px", color: "#888", fontSize: 13, cursor: "pointer" }}>
              Load Defaults
            </button>
          )}
          <button onClick={() => setShowScan(true)}
            style={{ background: "#0d1117", border: "1px solid #30363d", borderRadius: 8, padding: "10px 16px", color: "#888", fontSize: 13, cursor: "pointer" }}>
            📷 Scan
          </button>
          <button onClick={() => { setShowAdd(!showAdd); setNewName("") }}
            style={{ background: ACCENT_BG, border: `1px solid ${ACCENT}`, borderRadius: 8, padding: "10px 18px", color: ACCENT, fontSize: 13, fontWeight: 700, cursor: "pointer" }}>
            + Add Type
          </button>
        </div>
      </div>

      {activeCount > 0 && (
        <div style={{ display: "flex", gap: 12, marginBottom: 20, marginTop: 16 }}>
          {[
            { label: "Total Types", value: types.length, color: ACCENT },
            { label: "Active", value: activeCount, color: "#50c8a0" },
          ].map(s => (
            <div key={s.label} style={{ background: "#0a0a0a", border: "1px solid #111", borderRadius: 12, padding: "12px 20px", flex: 1, textAlign: "center" }}>
              <div style={{ fontSize: 22, fontWeight: 900, color: s.color }}>{s.value}</div>
              <div style={{ fontSize: 10, color: "#444", fontWeight: 700, textTransform: "uppercase", letterSpacing: 0.5, marginTop: 2 }}>{s.label}</div>
            </div>
          ))}
        </div>
      )}

      {showAdd && (
        <form onSubmit={addType} style={{ background: "#0a0a0a", border: `1px solid ${ACCENT_BORDER}`, borderRadius: 12, padding: 20, marginBottom: 20 }}>
          <div style={{ fontSize: 11, color: "#555", fontWeight: 700, textTransform: "uppercase", marginBottom: 5 }}>Job Type Name</div>
          <div style={{ display: "flex", gap: 10 }}>
            <input required value={newName} onChange={e => setNewName(e.target.value)}
              placeholder="e.g. Plumbing" autoFocus style={{ ...inputStyle, flex: 1 }} />
            <button type="submit" disabled={saving}
              style={{ background: ACCENT_BG, border: `1px solid ${ACCENT}`, borderRadius: 8, padding: "10px 20px", color: ACCENT, fontSize: 13, fontWeight: 700, cursor: "pointer", whiteSpace: "nowrap" }}>
              {saving ? "Saving..." : "Add"}
            </button>
            <button type="button" onClick={() => setShowAdd(false)}
              style={{ background: "#111", border: "1px solid #222", borderRadius: 8, padding: "10px 16px", color: "#666", fontSize: 13, cursor: "pointer" }}>
              Cancel
            </button>
          </div>
        </form>
      )}

      {loading && <p style={{ color: "#555", fontSize: 14 }}>Loading...</p>}

      {!loading && types.length === 0 && (
        <div style={{ background: "#0a0a0a", border: "1px solid #111", borderRadius: 14, padding: 48, textAlign: "center" }}>
          <p style={{ color: "#555", fontSize: 14, marginBottom: 8 }}>No job types configured yet.</p>
          <p style={{ color: "#333", fontSize: 13, marginBottom: 20 }}>
            Click "Load Defaults" to start with common job types,<br />or add your own with "+ Add Type".
          </p>
          <button onClick={loadDefaults} disabled={saving}
            style={{ background: ACCENT_BG, border: `1px solid ${ACCENT}`, borderRadius: 8, padding: "10px 20px", color: ACCENT, fontSize: 13, fontWeight: 700, cursor: "pointer" }}>
            {saving ? "Loading..." : "Load Default Types"}
          </button>
        </div>
      )}

      {types.length > 0 && (
        <div style={{ background: "#0a0a0a", border: "1px solid #111", borderRadius: 14, overflow: "hidden" }}>
          <div style={{ display: "grid", gridTemplateColumns: "1fr 120px 90px", gap: 8, padding: "10px 20px", borderBottom: "1px solid #111", background: "#080808" }}>
            {["Job Type", "Status", ""].map(h => (
              <div key={h} style={{ fontSize: 10, color: "#444", fontWeight: 700, textTransform: "uppercase", letterSpacing: 0.5 }}>{h}</div>
            ))}
          </div>

          {types.map((jt, i) => (
            <div key={jt.id} style={{ borderBottom: i < types.length - 1 ? "1px solid #0d0d0d" : "none" }}>
              {editingId === jt.id ? (
                <div style={{ display: "grid", gridTemplateColumns: "1fr 120px 90px", gap: 8, padding: "10px 16px", alignItems: "center" }}>
                  <input autoFocus value={editName} onChange={e => setEditName(e.target.value)}
                    style={{ ...inputStyle, padding: "7px 10px", fontSize: 13 }} />
                  <div />
                  <div style={{ display: "flex", gap: 5 }}>
                    <button onClick={() => saveEdit(jt.id)} disabled={saving}
                      style={{ background: ACCENT_BG, border: `1px solid ${ACCENT}`, borderRadius: 6, padding: "6px 12px", color: ACCENT, fontSize: 12, fontWeight: 700, cursor: "pointer" }}>
                      {saving ? "..." : "Save"}
                    </button>
                    <button onClick={() => setEditingId(null)}
                      style={{ background: "#111", border: "1px solid #222", borderRadius: 6, padding: "6px 10px", color: "#666", fontSize: 12, cursor: "pointer" }}>×</button>
                  </div>
                </div>
              ) : (
                <div style={{ display: "grid", gridTemplateColumns: "1fr 120px 90px", gap: 8, padding: "16px 20px", alignItems: "center" }}>
                  <div style={{ fontSize: 14, fontWeight: 600, color: jt.active ? "#fff" : "#444" }}>{jt.name}</div>
                  <div>
                    <button onClick={() => toggleActive(jt)} style={{
                      background: jt.active ? "#50c8a015" : "#111",
                      border: `1px solid ${jt.active ? "#50c8a040" : "#222"}`,
                      borderRadius: 20, padding: "4px 12px",
                      color: jt.active ? "#50c8a0" : "#555", fontSize: 11, fontWeight: 700, cursor: "pointer",
                    }}>
                      {jt.active ? "Active" : "Hidden"}
                    </button>
                  </div>
                  <div style={{ display: "flex", gap: 5 }}>
                    <button onClick={() => { setEditingId(jt.id); setEditName(jt.name) }}
                      style={{ background: "#111", border: "1px solid #1a1a1a", borderRadius: 6, padding: "5px 10px", color: "#666", fontSize: 11, cursor: "pointer" }}>Edit</button>
                    <button onClick={() => deleteType(jt.id)}
                      style={{ background: "none", border: "none", color: "#333", fontSize: 16, cursor: "pointer", padding: "0 2px" }}>×</button>
                  </div>
                </div>
              )}
            </div>
          ))}

          <div style={{ padding: "12px 20px", borderTop: "1px solid #111", background: "#080808" }}>
            <span style={{ fontSize: 12, color: "#444" }}>{types.length} types · {activeCount} active</span>
          </div>
        </div>
      )}

      {showScan && (
        <ScanPhotoModal
          businessType="contractor"
          accent={ACCENT}
          onConfirm={handleScanConfirm}
          onClose={() => setShowScan(false)}
        />
      )}
    </div>
  )
}
