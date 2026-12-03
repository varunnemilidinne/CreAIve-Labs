"use client"

import { useEffect, useState } from "react"
import { supabase } from "@/lib/supabase"
import { Plus, Pencil, Trash2, Check, X, ToggleLeft, ToggleRight, Tag, Clock } from "lucide-react"

type Service = {
  id: string
  tenant_id: string
  name: string
  description: string | null
  category: string | null
  price: number | null
  duration_minutes: number | null
  is_active: boolean
  created_at: string
}

type EditState = {
  name: string
  description: string
  category: string
  price: string
  duration_minutes: string
}

const EMPTY_EDIT: EditState = { name: "", description: "", category: "", price: "", duration_minutes: "" }

export default function ServicesPage() {
  const [tenantId, setTenantId] = useState("")
  const [services, setServices] = useState<Service[]>([])
  const [loading, setLoading] = useState(true)
  const [editingId, setEditingId] = useState<string | null>(null)
  const [editState, setEditState] = useState<EditState>(EMPTY_EDIT)
  const [adding, setAdding] = useState(false)
  const [newService, setNewService] = useState<EditState>(EMPTY_EDIT)
  const [saving, setSaving] = useState(false)

  useEffect(() => {
    supabase.auth.getUser().then(async ({ data }) => {
      if (!data.user) return
      const { data: profile } = await supabase
        .from("profiles").select("tenant_id").eq("id", data.user.id).single()
      if (!profile?.tenant_id) return
      setTenantId(profile.tenant_id)
      loadServices(profile.tenant_id)
    })
  }, [])

  async function loadServices(tid: string) {
    setLoading(true)
    const res = await fetch(`/api/services?tenant_id=${tid}`)
    const data = await res.json()
    setServices(Array.isArray(data) ? data : [])
    setLoading(false)
  }

  function startEdit(s: Service) {
    setEditingId(s.id)
    setEditState({
      name: s.name,
      description: s.description ?? "",
      category: s.category ?? "",
      price: s.price != null ? String(s.price) : "",
      duration_minutes: s.duration_minutes != null ? String(s.duration_minutes) : "",
    })
  }

  async function saveEdit(id: string) {
    setSaving(true)
    await fetch("/api/services", {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        id,
        name: editState.name,
        description: editState.description || null,
        category: editState.category || null,
        price: editState.price !== "" ? parseFloat(editState.price) : null,
        duration_minutes: editState.duration_minutes !== "" ? parseInt(editState.duration_minutes) : null,
      }),
    })
    setEditingId(null)
    setSaving(false)
    loadServices(tenantId)
  }

  async function toggleActive(s: Service) {
    await fetch("/api/services", {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ id: s.id, is_active: !s.is_active }),
    })
    loadServices(tenantId)
  }

  async function deleteService(id: string) {
    if (!confirm("Delete this service?")) return
    await fetch(`/api/services?id=${id}`, { method: "DELETE" })
    loadServices(tenantId)
  }

  async function addService() {
    if (!newService.name.trim()) return
    setSaving(true)
    await fetch("/api/services", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        tenant_id: tenantId,
        name: newService.name,
        description: newService.description || null,
        category: newService.category || null,
        price: newService.price !== "" ? parseFloat(newService.price) : null,
        duration_minutes: newService.duration_minutes !== "" ? parseInt(newService.duration_minutes) : null,
      }),
    })
    setAdding(false)
    setNewService(EMPTY_EDIT)
    setSaving(false)
    loadServices(tenantId)
  }

  const active = services.filter(s => s.is_active)
  const inactive = services.filter(s => !s.is_active)

  function EditRow({ state, onChange }: { state: EditState; onChange: (k: keyof EditState, v: string) => void }) {
    return (
      <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr 80px 80px", gap: 8, alignItems: "start" }}>
        <div style={{ gridColumn: "1 / -1", display: "grid", gridTemplateColumns: "1fr 1fr", gap: 8 }}>
          <div>
            <div style={{ fontSize: 10, color: "#555", marginBottom: 4 }}>SERVICE NAME *</div>
            <input
              value={state.name}
              onChange={e => onChange("name", e.target.value)}
              placeholder="e.g. Haircut"
              style={inputStyle}
            />
          </div>
          <div>
            <div style={{ fontSize: 10, color: "#555", marginBottom: 4 }}>CATEGORY</div>
            <input
              value={state.category}
              onChange={e => onChange("category", e.target.value)}
              placeholder="e.g. Grooming"
              style={inputStyle}
            />
          </div>
        </div>
        <div>
          <div style={{ fontSize: 10, color: "#555", marginBottom: 4 }}>DESCRIPTION</div>
          <input
            value={state.description}
            onChange={e => onChange("description", e.target.value)}
            placeholder="Short description"
            style={inputStyle}
          />
        </div>
        <div>
          <div style={{ fontSize: 10, color: "#555", marginBottom: 4 }}>PRICE ($)</div>
          <input
            type="number"
            value={state.price}
            onChange={e => onChange("price", e.target.value)}
            placeholder="0.00"
            min="0"
            step="0.01"
            style={inputStyle}
          />
        </div>
        <div>
          <div style={{ fontSize: 10, color: "#555", marginBottom: 4 }}>MINS</div>
          <input
            type="number"
            value={state.duration_minutes}
            onChange={e => onChange("duration_minutes", e.target.value)}
            placeholder="30"
            min="1"
            style={inputStyle}
          />
        </div>
      </div>
    )
  }

  return (
    <div style={{ padding: "28px 24px", maxWidth: 800 }}>
      {/* Header */}
      <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", marginBottom: 24 }}>
        <div>
          <h1 style={{ fontSize: 20, fontWeight: 800, color: "#fff", margin: 0 }}>Services & Pricing</h1>
          <p style={{ fontSize: 13, color: "#444", margin: "4px 0 0" }}>
            {active.length} active service{active.length !== 1 ? "s" : ""} · Your AI receptionist quotes these prices on calls
          </p>
        </div>
        <button
          onClick={() => { setAdding(true); setNewService(EMPTY_EDIT) }}
          style={{ display: "flex", alignItems: "center", gap: 6, background: "#e05555", color: "#fff", border: "none", borderRadius: 8, padding: "9px 14px", fontSize: 13, fontWeight: 700, cursor: "pointer" }}
        >
          <Plus size={14} /> Add Service
        </button>
      </div>

      {/* Add form */}
      {adding && (
        <div style={{ background: "#0d0d0d", border: "1px solid #1a1a1a", borderRadius: 12, padding: 16, marginBottom: 16 }}>
          <div style={{ fontSize: 12, fontWeight: 700, color: "#e05555", marginBottom: 12 }}>NEW SERVICE</div>
          <EditRow state={newService} onChange={(k, v) => setNewService(p => ({ ...p, [k]: v }))} />
          <div style={{ display: "flex", gap: 8, marginTop: 12 }}>
            <button onClick={addService} disabled={saving} style={btnPrimary}>
              <Check size={13} /> {saving ? "Saving..." : "Add Service"}
            </button>
            <button onClick={() => setAdding(false)} style={btnGhost}>
              <X size={13} /> Cancel
            </button>
          </div>
        </div>
      )}

      {loading ? (
        <div style={{ color: "#333", fontSize: 13, textAlign: "center", padding: 40 }}>Loading services...</div>
      ) : services.length === 0 ? (
        <div style={{ background: "#0a0a0a", border: "1px dashed #1a1a1a", borderRadius: 12, padding: 40, textAlign: "center" }}>
          <Tag size={32} style={{ color: "#222", marginBottom: 12 }} />
          <div style={{ color: "#444", fontSize: 14, marginBottom: 6 }}>No services yet</div>
          <div style={{ color: "#2a2a2a", fontSize: 12 }}>Add your services so your AI receptionist knows what to offer callers</div>
        </div>
      ) : (
        <>
          {/* Active services */}
          {active.map(s => (
            <div key={s.id} style={{ background: "#0a0a0a", border: "1px solid #111", borderRadius: 10, padding: "14px 16px", marginBottom: 8 }}>
              {editingId === s.id ? (
                <>
                  <EditRow state={editState} onChange={(k, v) => setEditState(p => ({ ...p, [k]: v }))} />
                  <div style={{ display: "flex", gap: 8, marginTop: 12 }}>
                    <button onClick={() => saveEdit(s.id)} disabled={saving} style={btnPrimary}>
                      <Check size={13} /> {saving ? "Saving..." : "Save"}
                    </button>
                    <button onClick={() => setEditingId(null)} style={btnGhost}>
                      <X size={13} /> Cancel
                    </button>
                  </div>
                </>
              ) : (
                <div style={{ display: "flex", alignItems: "center", gap: 12 }}>
                  <div style={{ flex: 1, minWidth: 0 }}>
                    <div style={{ display: "flex", alignItems: "center", gap: 8, flexWrap: "wrap" }}>
                      <span style={{ fontSize: 14, fontWeight: 700, color: "#fff" }}>{s.name}</span>
                      {s.category && (
                        <span style={{ fontSize: 10, color: "#555", background: "#111", borderRadius: 4, padding: "2px 6px" }}>{s.category}</span>
                      )}
                    </div>
                    {s.description && (
                      <div style={{ fontSize: 12, color: "#444", marginTop: 2 }}>{s.description}</div>
                    )}
                    <div style={{ display: "flex", gap: 14, marginTop: 6 }}>
                      {s.price != null ? (
                        <span style={{ fontSize: 13, color: "#50c8a0", fontWeight: 700 }}>${s.price.toFixed(2)}</span>
                      ) : (
                        <span style={{ fontSize: 12, color: "#2a2a2a", fontStyle: "italic" }}>No price set</span>
                      )}
                      {s.duration_minutes != null && (
                        <span style={{ display: "flex", alignItems: "center", gap: 4, fontSize: 12, color: "#444" }}>
                          <Clock size={11} /> {s.duration_minutes} min
                        </span>
                      )}
                    </div>
                  </div>
                  <div style={{ display: "flex", gap: 6, flexShrink: 0 }}>
                    <button onClick={() => startEdit(s)} style={iconBtn} title="Edit">
                      <Pencil size={13} />
                    </button>
                    <button onClick={() => toggleActive(s)} style={iconBtn} title="Deactivate">
                      <ToggleRight size={13} style={{ color: "#50c8a0" }} />
                    </button>
                    <button onClick={() => deleteService(s.id)} style={{ ...iconBtn, color: "#e05555" }} title="Delete">
                      <Trash2 size={13} />
                    </button>
                  </div>
                </div>
              )}
            </div>
          ))}

          {/* Inactive services */}
          {inactive.length > 0 && (
            <div style={{ marginTop: 20 }}>
              <div style={{ fontSize: 10, color: "#2a2a2a", letterSpacing: 1, textTransform: "uppercase", marginBottom: 8 }}>
                Inactive ({inactive.length})
              </div>
              {inactive.map(s => (
                <div key={s.id} style={{ background: "#080808", border: "1px solid #0d0d0d", borderRadius: 10, padding: "12px 16px", marginBottom: 6, opacity: 0.6 }}>
                  <div style={{ display: "flex", alignItems: "center", gap: 12 }}>
                    <div style={{ flex: 1 }}>
                      <span style={{ fontSize: 13, color: "#555", textDecoration: "line-through" }}>{s.name}</span>
                      {s.price != null && (
                        <span style={{ fontSize: 12, color: "#333", marginLeft: 8 }}>${s.price.toFixed(2)}</span>
                      )}
                    </div>
                    <div style={{ display: "flex", gap: 6 }}>
                      <button onClick={() => toggleActive(s)} style={iconBtn} title="Reactivate">
                        <ToggleLeft size={13} style={{ color: "#555" }} />
                      </button>
                      <button onClick={() => deleteService(s.id)} style={{ ...iconBtn, color: "#333" }} title="Delete">
                        <Trash2 size={13} />
                      </button>
                    </div>
                  </div>
                </div>
              ))}
            </div>
          )}
        </>
      )}

      {/* AI notice */}
      {services.length > 0 && (
        <div style={{ marginTop: 24, background: "#0a0a0a", border: "1px solid #111", borderRadius: 10, padding: "12px 16px", display: "flex", gap: 10, alignItems: "flex-start" }}>
          <div style={{ fontSize: 16 }}></div>
          <div>
            <div style={{ fontSize: 12, fontWeight: 700, color: "#e05555", marginBottom: 2 }}>Your AI receptionist uses this list</div>
            <div style={{ fontSize: 12, color: "#333" }}>
              When a caller asks "how much is a haircut?" your AI will quote the price you set here. Keep prices up to date so callers always get accurate info.
            </div>
          </div>
        </div>
      )}
    </div>
  )
}

const inputStyle: React.CSSProperties = {
  width: "100%",
  background: "#111",
  border: "1px solid #1a1a1a",
  borderRadius: 6,
  padding: "8px 10px",
  color: "#fff",
  fontSize: 13,
  outline: "none",
  boxSizing: "border-box",
}

const btnPrimary: React.CSSProperties = {
  display: "flex", alignItems: "center", gap: 6,
  background: "#e05555", color: "#fff", border: "none",
  borderRadius: 6, padding: "7px 12px", fontSize: 12, fontWeight: 700, cursor: "pointer",
}

const btnGhost: React.CSSProperties = {
  display: "flex", alignItems: "center", gap: 6,
  background: "none", color: "#444", border: "1px solid #1a1a1a",
  borderRadius: 6, padding: "7px 12px", fontSize: 12, cursor: "pointer",
}

const iconBtn: React.CSSProperties = {
  background: "none", border: "none", color: "#333",
  cursor: "pointer", padding: "4px 6px", borderRadius: 4,
  display: "flex", alignItems: "center",
}
