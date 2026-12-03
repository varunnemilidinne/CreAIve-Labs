"use client"

import { useEffect, useState } from "react"
import { supabase } from "@/lib/supabase"
import ScanPhotoModal, { ScannedItem, ScannedServiceItem } from "@/app/components/ScanPhotoModal"

const ACCENT = "#c47a2b"
const ACCENT_BG = "#c47a2b20"
const ACCENT_BORDER = "#c47a2b40"
const ACCENT_DARK = "#3a2010"

interface Service {
  id: string; tenant_id: string; name: string; price: number
  duration_mins: number; active: boolean; sort_order: number
}

const inputStyle: React.CSSProperties = {
  background: "#111", border: "1px solid #222", borderRadius: 8,
  padding: "10px 14px", color: "#fff", fontSize: 14, width: "100%",
  outline: "none", boxSizing: "border-box",
}

const DEFAULT_SERVICES = [
  { name: "Full Groom", price: 85, duration_mins: 90 },
  { name: "Mini Groom", price: 55, duration_mins: 60 },
  { name: "Luxury Bath", price: 45, duration_mins: 45 },
  { name: "Nail Trim", price: 18, duration_mins: 15 },
  { name: "Teeth Brushing", price: 15, duration_mins: 15 },
  { name: "De-matting", price: 35, duration_mins: 30 },
]

export default function GroomingServicesPage() {
  const [services, setServices] = useState<Service[]>([])
  const [loading, setLoading] = useState(true)
  const [tenantId, setTenantId] = useState<string | null>(null)
  const [showAdd, setShowAdd] = useState(false)
  const [editingId, setEditingId] = useState<string | null>(null)
  const [saving, setSaving] = useState(false)
  const [form, setForm] = useState({ name: "", price: "", duration_mins: "60" })
  const [editForm, setEditForm] = useState({ name: "", price: "", duration_mins: "60" })
  const [showScan, setShowScan] = useState(false)

  useEffect(() => {
    supabase.auth.getUser().then(async ({ data: { user } }) => {
      if (!user) return
      const { data: prof } = await supabase.from("profiles").select("tenant_id").eq("id", user.id).single()
      const tid = prof?.tenant_id ?? null
      setTenantId(tid)
      if (tid) {
        const { data } = await supabase.from("service_catalog")
          .select("*").eq("tenant_id", tid).order("sort_order").order("name")
        setServices(data ?? [])
      }
      setLoading(false)
    })
  }, [])

  async function addService(e: React.FormEvent) {
    e.preventDefault()
    if (!tenantId) return
    setSaving(true)
    const { data } = await supabase.from("service_catalog").insert({
      tenant_id: tenantId,
      name: form.name.trim(),
      price: parseFloat(form.price) || 0,
      duration_mins: parseInt(form.duration_mins) || 60,
      sort_order: services.length,
    }).select().single()
    if (data) setServices(prev => [...prev, data as Service])
    setForm({ name: "", price: "", duration_mins: "60" })
    setShowAdd(false)
    setSaving(false)
  }

  async function saveEdit(id: string) {
    setSaving(true)
    const { data } = await supabase.from("service_catalog").update({
      name: editForm.name.trim(),
      price: parseFloat(editForm.price) || 0,
      duration_mins: parseInt(editForm.duration_mins) || 60,
    }).eq("id", id).select().single()
    if (data) setServices(prev => prev.map(s => s.id === id ? data as Service : s))
    setEditingId(null)
    setSaving(false)
  }

  async function toggleActive(svc: Service) {
    const { data } = await supabase.from("service_catalog")
      .update({ active: !svc.active }).eq("id", svc.id).select().single()
    if (data) setServices(prev => prev.map(s => s.id === svc.id ? data as Service : s))
  }

  async function deleteService(id: string) {
    if (!confirm("Delete this service?")) return
    await supabase.from("service_catalog").delete().eq("id", id)
    setServices(prev => prev.filter(s => s.id !== id))
  }

  async function handleScanConfirm(scanned: ScannedItem[]) {
    if (!tenantId) return
    const toInsert = scanned.map((item, i) => {
      const s = item as ScannedServiceItem
      return {
        tenant_id: tenantId,
        name: s.name.trim(),
        price: s.price ?? 0,
        duration_mins: s.duration_mins ?? 60,
        sort_order: services.length + i,
      }
    })
    const { data } = await supabase.from("service_catalog").insert(toInsert).select()
    if (data) setServices(prev => [...prev, ...(data as Service[])])
    setShowScan(false)
  }

  async function loadDefaults() {
    if (!tenantId) return
    setSaving(true)
    const toInsert = DEFAULT_SERVICES.map((s, i) => ({ tenant_id: tenantId, ...s, sort_order: i }))
    const { data } = await supabase.from("service_catalog").insert(toInsert).select()
    if (data) setServices(prev => [...prev, ...(data as Service[])])
    setSaving(false)
  }

  const activeServices = services.filter(s => s.active)
  const avgPrice = activeServices.length > 0
    ? activeServices.reduce((s, sv) => s + sv.price, 0) / activeServices.length
    : 0

  return (
    <>
    <div style={{ padding: 32, maxWidth: 720, margin: "0 auto" }}>
      <div style={{ display: "flex", justifyContent: "space-between", alignItems: "flex-start", marginBottom: 8 }}>
        <div>
          <h1 style={{ fontSize: 24, fontWeight: 800, marginBottom: 4 }}>Services & Pricing</h1>
          <p style={{ color: "#555", fontSize: 14 }}>Your service catalog — prices are used for revenue forecasting on the dashboard</p>
        </div>
        <div style={{ display: "flex", gap: 8, marginTop: 4 }}>
          {services.length === 0 && !loading && (
            <button onClick={loadDefaults} disabled={saving}
              style={{ background: "#111", border: "1px solid #222", borderRadius: 8, padding: "10px 16px", color: "#888", fontSize: 13, cursor: "pointer" }}>
              Load Defaults
            </button>
          )}
          <button onClick={() => setShowScan(true)}
            style={{ background: "#0d1117", border: "1px solid #30363d", borderRadius: 8, padding: "10px 16px", color: "#888", fontSize: 13, cursor: "pointer", display: "flex", alignItems: "center", gap: 6 }}>
            📷 Scan Photo
          </button>
          <button onClick={() => { setShowAdd(!showAdd); setForm({ name: "", price: "", duration_mins: "60" }) }}
            style={{ background: ACCENT_DARK, border: `1px solid ${ACCENT}`, borderRadius: 8, padding: "10px 18px", color: ACCENT, fontSize: 13, fontWeight: 700, cursor: "pointer" }}>
            + Add Service
          </button>
        </div>
      </div>

      {/* Summary */}
      {activeServices.length > 0 && (
        <div style={{ display: "flex", gap: 12, marginBottom: 20, marginTop: 16 }}>
          {[
            { label: "Active Services", value: activeServices.length, color: ACCENT },
            { label: "Avg Price", value: `$${avgPrice.toFixed(0)}`, color: "#50c8a0" },
            { label: "Weekly Capacity Est.", value: `$${(avgPrice * activeServices.length * 5).toFixed(0)}`, color: "#4a9edd" },
          ].map(s => (
            <div key={s.label} style={{ background: "#0a0a0a", border: "1px solid #111", borderRadius: 12, padding: "12px 16px", flex: 1, textAlign: "center" }}>
              <div style={{ fontSize: 20, fontWeight: 900, color: s.color }}>{s.value}</div>
              <div style={{ fontSize: 10, color: "#444", fontWeight: 700, textTransform: "uppercase", letterSpacing: 0.5, marginTop: 2 }}>{s.label}</div>
            </div>
          ))}
        </div>
      )}

      {/* Add form */}
      {showAdd && (
        <form onSubmit={addService} style={{ background: "#0a0a0a", border: `1px solid ${ACCENT_BORDER}`, borderRadius: 12, padding: 20, marginBottom: 20 }}>
          <div style={{ display: "grid", gridTemplateColumns: "1fr 140px 140px", gap: 12, marginBottom: 12 }}>
            <div>
              <div style={{ fontSize: 11, color: "#555", fontWeight: 700, textTransform: "uppercase" as const, marginBottom: 5 }}>Service Name</div>
              <input required value={form.name} onChange={e => setForm(f => ({ ...f, name: e.target.value }))} placeholder="e.g. Full Groom" style={inputStyle} />
            </div>
            <div>
              <div style={{ fontSize: 11, color: "#555", fontWeight: 700, textTransform: "uppercase" as const, marginBottom: 5 }}>Price ($)</div>
              <input required type="number" min="0" step="0.01" value={form.price} onChange={e => setForm(f => ({ ...f, price: e.target.value }))} placeholder="85" style={inputStyle} />
            </div>
            <div>
              <div style={{ fontSize: 11, color: "#555", fontWeight: 700, textTransform: "uppercase" as const, marginBottom: 5 }}>Duration (min)</div>
              <input type="number" min="1" value={form.duration_mins} onChange={e => setForm(f => ({ ...f, duration_mins: e.target.value }))} placeholder="60" style={inputStyle} />
            </div>
          </div>
          <div style={{ display: "flex", gap: 8 }}>
            <button type="submit" disabled={saving}
              style={{ background: ACCENT_DARK, border: `1px solid ${ACCENT}`, borderRadius: 8, padding: "10px 20px", color: ACCENT, fontSize: 13, fontWeight: 700, cursor: "pointer" }}>
              {saving ? "Saving..." : "Add Service"}
            </button>
            <button type="button" onClick={() => setShowAdd(false)}
              style={{ background: "#111", border: "1px solid #222", borderRadius: 8, padding: "10px 16px", color: "#666", fontSize: 13, cursor: "pointer" }}>
              Cancel
            </button>
          </div>
        </form>
      )}

      {loading && <p style={{ color: "#555", fontSize: 14 }}>Loading...</p>}

      {!loading && services.length === 0 && (
        <div style={{ background: "#0a0a0a", border: "1px solid #111", borderRadius: 14, padding: 48, textAlign: "center" }}>
          <p style={{ color: "#555", fontSize: 14, marginBottom: 8 }}>No services configured yet.</p>
          <p style={{ color: "#333", fontSize: 13, marginBottom: 20 }}>
            Click "Load Defaults" to start with common grooming services,<br />or add your own with "+ Add Service".
          </p>
          <button onClick={loadDefaults} disabled={saving}
            style={{ background: ACCENT_DARK, border: `1px solid ${ACCENT}`, borderRadius: 8, padding: "10px 20px", color: ACCENT, fontSize: 13, fontWeight: 700, cursor: "pointer" }}>
            {saving ? "Loading..." : "Load Default Services"}
          </button>
        </div>
      )}

      {services.length > 0 && (
        <div style={{ background: "#0a0a0a", border: "1px solid #111", borderRadius: 14, overflow: "hidden" }}>
          {/* Header */}
          <div style={{ display: "grid", gridTemplateColumns: "1fr 110px 110px 110px 90px", gap: 8, padding: "10px 20px", borderBottom: "1px solid #111", background: "#080808" }}>
            {["Service Name", "Price", "Duration", "Status", ""].map(h => (
              <div key={h} style={{ fontSize: 10, color: "#444", fontWeight: 700, textTransform: "uppercase" as const, letterSpacing: 0.5 }}>{h}</div>
            ))}
          </div>

          {services.map((svc, i) => (
            <div key={svc.id} style={{ borderBottom: i < services.length - 1 ? "1px solid #0d0d0d" : "none" }}>
              {editingId === svc.id ? (
                <div style={{ display: "grid", gridTemplateColumns: "1fr 110px 110px 110px 90px", gap: 8, padding: "10px 16px", alignItems: "center" }}>
                  <input autoFocus value={editForm.name} onChange={e => setEditForm(f => ({ ...f, name: e.target.value }))}
                    style={{ ...inputStyle, padding: "7px 10px", fontSize: 13 }} />
                  <input type="number" min="0" step="0.01" value={editForm.price}
                    onChange={e => setEditForm(f => ({ ...f, price: e.target.value }))}
                    style={{ ...inputStyle, padding: "7px 10px", fontSize: 13 }} />
                  <input type="number" min="1" value={editForm.duration_mins}
                    onChange={e => setEditForm(f => ({ ...f, duration_mins: e.target.value }))}
                    style={{ ...inputStyle, padding: "7px 10px", fontSize: 13 }} />
                  <div />
                  <div style={{ display: "flex", gap: 5 }}>
                    <button onClick={() => saveEdit(svc.id)} disabled={saving}
                      style={{ background: ACCENT_DARK, border: `1px solid ${ACCENT}`, borderRadius: 6, padding: "6px 12px", color: ACCENT, fontSize: 12, fontWeight: 700, cursor: "pointer" }}>
                      {saving ? "..." : "Save"}
                    </button>
                    <button onClick={() => setEditingId(null)}
                      style={{ background: "#111", border: "1px solid #222", borderRadius: 6, padding: "6px 10px", color: "#666", fontSize: 12, cursor: "pointer" }}>×</button>
                  </div>
                </div>
              ) : (
                <div style={{ display: "grid", gridTemplateColumns: "1fr 110px 110px 110px 90px", gap: 8, padding: "16px 20px", alignItems: "center" }}>
                  <div style={{ fontSize: 14, fontWeight: 600, color: svc.active ? "#fff" : "#444" }}>{svc.name}</div>
                  <div style={{ fontSize: 15, fontWeight: 800, color: svc.active ? "#50c8a0" : "#444" }}>${Number(svc.price).toFixed(2)}</div>
                  <div style={{ fontSize: 13, color: "#555" }}>{svc.duration_mins} min</div>
                  <div>
                    <button onClick={() => toggleActive(svc)} style={{
                      background: svc.active ? "#50c8a015" : "#111",
                      border: `1px solid ${svc.active ? "#50c8a040" : "#222"}`,
                      borderRadius: 20, padding: "4px 12px",
                      color: svc.active ? "#50c8a0" : "#555", fontSize: 11, fontWeight: 700, cursor: "pointer",
                    }}>
                      {svc.active ? "Active" : "Hidden"}
                    </button>
                  </div>
                  <div style={{ display: "flex", gap: 5 }}>
                    <button onClick={() => { setEditingId(svc.id); setEditForm({ name: svc.name, price: String(svc.price), duration_mins: String(svc.duration_mins) }) }}
                      style={{ background: "#111", border: "1px solid #1a1a1a", borderRadius: 6, padding: "5px 10px", color: "#666", fontSize: 11, cursor: "pointer" }}>Edit</button>
                    <button onClick={() => deleteService(svc.id)}
                      style={{ background: "none", border: "none", color: "#333", fontSize: 16, cursor: "pointer", padding: "0 2px" }}>×</button>
                  </div>
                </div>
              )}
            </div>
          ))}

          <div style={{ padding: "12px 20px", borderTop: "1px solid #111", background: "#080808", display: "flex", justifyContent: "space-between", alignItems: "center" }}>
            <span style={{ fontSize: 12, color: "#444" }}>{services.length} services · {activeServices.length} active</span>
            <span style={{ fontSize: 12, color: "#444" }}>
              Avg ${avgPrice.toFixed(0)} per appointment
            </span>
          </div>
        </div>
      )}
    </div>

    {showScan && (
      <ScanPhotoModal
        businessType="grooming"
        accent={ACCENT}
        onConfirm={handleScanConfirm}
        onClose={() => setShowScan(false)}
      />
    )}
    </>
  )
}
