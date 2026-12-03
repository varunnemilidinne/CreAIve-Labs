"use client"

import { useEffect, useState } from "react"
import { supabase } from "@/lib/supabase"
import ScanPhotoModal, { ScannedItem, ScannedServiceItem } from "@/app/components/ScanPhotoModal"

const ACCENT = "#50c8a0"

const ICONS = ["","","","","","","","","","","","","","","",""]
const PRICING_TYPES = [
  { value: "per_sqft",       label: "Per sq ft",        desc: "rate × lawn area" },
  { value: "per_tree_hedge", label: "Per tree + hedge",  desc: "$X per tree + $Y per hedge ft" },
  { value: "per_bed",        label: "Per garden bed",   desc: "$X per bed" },
  { value: "flat",           label: "Flat rate",         desc: "fixed price regardless of size" },
  { value: "per_unit",       label: "Per unit (custom)", desc: "rate × count you set" },
]

interface ServiceConfig {
  id: string; label: string; icon: string; active: boolean
  pricing_type: string
  rate?: number; min_price?: number
  tree_rate?: number; hedge_rate?: number
  bed_rate?: number; flat_rate?: number
  unit_label?: string; unit_rate?: number
  custom: boolean
}

function calcPreview(svc: ServiceConfig, sqft = 10000): string {
  switch (svc.pricing_type) {
    case "per_sqft": {
      const p = Math.max(svc.min_price ?? 0, sqft * (svc.rate ?? 0))
      return `${sqft.toLocaleString()} sqft → $${p.toFixed(0)}`
    }
    case "per_tree_hedge":
      return `3 trees + 60 ft hedge → $${(3 * (svc.tree_rate ?? 0) + 60 * (svc.hedge_rate ?? 0)).toFixed(0)}`
    case "per_bed":
      return `2 garden beds → $${(2 * (svc.bed_rate ?? 0)).toFixed(0)}`
    case "flat":
      return `Flat rate → $${(svc.flat_rate ?? 0).toFixed(0)}`
    case "per_unit":
      return `5 ${svc.unit_label || "units"} → $${(5 * (svc.unit_rate ?? 0)).toFixed(0)}`
    default: return ""
  }
}

export default function ServicesPage() {
  const [userId, setUserId]     = useState("")
  const [services, setServices] = useState<ServiceConfig[]>([])
  const [expanded, setExpanded] = useState<string | null>(null)
  const [iconPicker, setIconPicker] = useState<string | null>(null)
  const [saving, setSaving]     = useState(false)
  const [saved, setSaved]       = useState(false)
  const [loading, setLoading]   = useState(true)
  const [showScan, setShowScan] = useState(false)

  useEffect(() => {
    supabase.auth.getUser().then(async ({ data: { user } }) => {
      if (!user) return
      setUserId(user.id)
      const res = await fetch(`/api/landscaping/services?user_id=${user.id}`)
      const data = await res.json()
      setServices(data.services ?? [])
      setLoading(false)
    })
  }, [])

  function update(id: string, patch: Partial<ServiceConfig>) {
    setServices(s => s.map(svc => svc.id === id ? { ...svc, ...patch } : svc))
    setSaved(false)
  }

  function toggleActive(id: string) {
    setServices(s => s.map(svc => svc.id === id ? { ...svc, active: !svc.active } : svc))
    setSaved(false)
  }

  function addCustom() {
    const id = `custom_${Date.now()}`
    const newSvc: ServiceConfig = {
      id, label: "New Service", icon: "", active: true,
      pricing_type: "flat", flat_rate: 100, custom: true,
    }
    setServices(s => [...s, newSvc])
    setExpanded(id)
    setSaved(false)
  }

  function handleScanConfirm(scanned: ScannedItem[]) {
    const newServices: ServiceConfig[] = scanned
      .filter(item => (item as ScannedServiceItem).name?.trim())
      .map((item, i) => {
        const s = item as ScannedServiceItem
        return { id: `scan_${Date.now()}_${i}`, label: s.name.trim(), icon: "", active: true, pricing_type: "flat", flat_rate: s.price ?? 0, custom: true }
      })
    setServices(prev => [...prev, ...newServices])
    setSaved(false)
    setShowScan(false)
  }

  function deleteService(id: string) {
    setServices(s => s.filter(svc => svc.id !== id))
    if (expanded === id) setExpanded(null)
    setSaved(false)
  }

  async function saveAll() {
    if (!userId) return
    setSaving(true)
    await fetch("/api/landscaping/services", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ user_id: userId, services }),
    })
    setSaving(false)
    setSaved(true)
    setTimeout(() => setSaved(false), 3000)
  }

  if (loading) return (
    <div style={{ padding: 32, color: "#555", fontSize: 14 }}>Loading services...</div>
  )

  const activeCount = services.filter(s => s.active).length

  return (
    <div style={{ padding: "24px 20px", maxWidth: 640, margin: "0 auto" }}>
      {/* Header */}
      <div style={{ marginBottom: 28 }}>
        <h1 style={{ fontSize: 22, fontWeight: 900, marginBottom: 6, margin: "0 0 6px" }}>Services & Pricing</h1>
        <p style={{ color: "#555", fontSize: 13, margin: 0, lineHeight: 1.6 }}>
          Set your rates once — every estimate auto-calculates from these. Changes apply to all new estimates immediately.
        </p>
      </div>

      {/* Info banner */}
      <div style={{ background: "#0a1a0a", border: `1px solid ${ACCENT}33`, borderRadius: 12, padding: "14px 18px", marginBottom: 24, display: "flex", gap: 12, alignItems: "flex-start" }}>
        <div style={{ fontSize: 20 }}></div>
        <div>
          <div style={{ fontSize: 13, fontWeight: 700, color: ACCENT, marginBottom: 3 }}>How it works</div>
          <div style={{ fontSize: 12, color: "#555", lineHeight: 1.7 }}>
            When the AI scans a property, it identifies lawn sqft, tree count, hedge footage, and bed count.
            Your rates here convert those measurements into dollar amounts automatically.
          </div>
        </div>
      </div>

      {/* Active count */}
      <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: 14 }}>
        <div style={{ fontSize: 13, color: "#555" }}>{activeCount} active service{activeCount !== 1 ? "s" : ""}</div>
        <div style={{ display: "flex", gap: 8 }}>
          <button onClick={() => setShowScan(true)}
            style={{ background: "#0d1117", border: "1px solid #30363d", borderRadius: 10, padding: "8px 14px", color: "#888", fontSize: 13, cursor: "pointer" }}>
            📷 Scan
          </button>
          <button onClick={addCustom}
            style={{ background: "#0a1a0a", border: `1px solid ${ACCENT}44`, borderRadius: 10, padding: "8px 16px", color: ACCENT, fontSize: 13, fontWeight: 700, cursor: "pointer", display: "flex", alignItems: "center", gap: 6 }}>
            + Add Service
          </button>
        </div>
      </div>

      {/* Service cards */}
      <div style={{ display: "flex", flexDirection: "column" as const, gap: 10, marginBottom: 24 }}>
        {services.map(svc => {
          const isExpanded = expanded === svc.id
          const preview = calcPreview(svc)
          return (
            <div key={svc.id} style={{ background: "#0e0e0e", border: `1.5px solid ${svc.active ? (isExpanded ? ACCENT : "#1e1e1e") : "#111"}`, borderRadius: 16, overflow: "hidden", transition: "border-color 0.2s" }}>

              {/* Service header row */}
              <div style={{ display: "flex", alignItems: "center", gap: 12, padding: "14px 18px" }}>
                {/* Toggle */}
                <button
                  onClick={() => toggleActive(svc.id)}
                  style={{ width: 40, height: 22, borderRadius: 11, border: "none", cursor: "pointer", background: svc.active ? ACCENT : "#222", position: "relative" as const, flexShrink: 0, transition: "background 0.2s" }}>
                  <div style={{ width: 18, height: 18, borderRadius: "50%", background: "#fff", position: "absolute" as const, top: 2, left: svc.active ? 20 : 2, transition: "left 0.2s", boxShadow: "0 1px 3px rgba(0,0,0,0.3)" }} />
                </button>

                {/* Icon button */}
                <button onClick={() => setIconPicker(iconPicker === svc.id ? null : svc.id)}
                  style={{ fontSize: 24, background: "#1a1a1a", border: "1px solid #222", borderRadius: 10, width: 44, height: 44, cursor: "pointer", flexShrink: 0 }}>
                  {svc.icon}
                </button>

                {/* Name */}
                <div style={{ flex: 1, minWidth: 0 }}>
                  <input
                    value={svc.label}
                    onChange={e => update(svc.id, { label: e.target.value })}
                    style={{ background: "transparent", border: "none", outline: "none", fontSize: 15, fontWeight: 700, color: svc.active ? "#fff" : "#444", width: "100%" }}
                  />
                  {svc.active && preview && (
                    <div style={{ fontSize: 11, color: "#555", marginTop: 1 }}>{preview}</div>
                  )}
                </div>

                {/* Expand / collapse */}
                <button onClick={() => setExpanded(isExpanded ? null : svc.id)}
                  style={{ background: "none", border: "none", color: "#444", fontSize: 18, cursor: "pointer", padding: "0 4px", flexShrink: 0 }}>
                  {isExpanded ? "" : ""}
                </button>
              </div>

              {/* Icon picker */}
              {iconPicker === svc.id && (
                <div style={{ padding: "0 18px 14px", display: "flex", flexWrap: "wrap" as const, gap: 8 }}>
                  {ICONS.map(ic => (
                    <button key={ic} onClick={() => { update(svc.id, { icon: ic }); setIconPicker(null) }}
                      style={{ fontSize: 22, background: svc.icon === ic ? "#1a3a1a" : "#111", border: `1px solid ${svc.icon === ic ? ACCENT : "#222"}`, borderRadius: 8, width: 40, height: 40, cursor: "pointer" }}>
                      {ic}
                    </button>
                  ))}
                </div>
              )}

              {/* Expanded pricing editor */}
              {isExpanded && (
                <div style={{ borderTop: "1px solid #1a1a1a", padding: "18px 18px" }}>
                  {/* Pricing type selector */}
                  <div style={{ marginBottom: 18 }}>
                    <div style={{ fontSize: 11, color: "#444", fontWeight: 700, textTransform: "uppercase" as const, letterSpacing: 1, marginBottom: 10 }}>Pricing Type</div>
                    <div style={{ display: "flex", flexDirection: "column" as const, gap: 6 }}>
                      {PRICING_TYPES.map(pt => (
                        <button key={pt.value} onClick={() => update(svc.id, { pricing_type: pt.value })}
                          style={{ display: "flex", alignItems: "center", gap: 10, background: svc.pricing_type === pt.value ? "#0a2a1a" : "#111", border: `1.5px solid ${svc.pricing_type === pt.value ? ACCENT : "#1a1a1a"}`, borderRadius: 10, padding: "10px 14px", cursor: "pointer", textAlign: "left" as const }}>
                          <div style={{ width: 16, height: 16, borderRadius: "50%", border: `2px solid ${svc.pricing_type === pt.value ? ACCENT : "#333"}`, background: svc.pricing_type === pt.value ? ACCENT : "transparent", flexShrink: 0 }} />
                          <div>
                            <div style={{ fontSize: 13, color: svc.pricing_type === pt.value ? "#fff" : "#666", fontWeight: 600 }}>{pt.label}</div>
                            <div style={{ fontSize: 11, color: "#444" }}>{pt.desc}</div>
                          </div>
                        </button>
                      ))}
                    </div>
                  </div>

                  {/* Rate inputs — based on pricing type */}
                  <div style={{ background: "#0a0a0a", border: "1px solid #1a1a1a", borderRadius: 12, padding: "16px 16px", marginBottom: 14 }}>
                    <div style={{ fontSize: 11, color: "#444", fontWeight: 700, textTransform: "uppercase" as const, letterSpacing: 1, marginBottom: 14 }}>Your Rates</div>

                    {svc.pricing_type === "per_sqft" && (
                      <div style={{ display: "flex", gap: 12 }}>
                        <div style={{ flex: 1 }}>
                          <div style={{ fontSize: 11, color: "#555", marginBottom: 6 }}>Rate per sq ft</div>
                          <div style={{ display: "flex", alignItems: "center", gap: 6 }}>
                            <span style={{ color: "#555", fontSize: 14 }}>$</span>
                            <input type="number" step="0.001" min="0"
                              value={svc.rate ?? ""}
                              onChange={e => update(svc.id, { rate: parseFloat(e.target.value) || 0 })}
                              style={{ flex: 1, background: "#111", border: "1px solid #222", borderRadius: 8, padding: "10px 12px", color: ACCENT, fontSize: 16, fontWeight: 700, outline: "none" }} />
                            <span style={{ color: "#444", fontSize: 12 }}>/ sqft</span>
                          </div>
                        </div>
                        <div style={{ flex: 1 }}>
                          <div style={{ fontSize: 11, color: "#555", marginBottom: 6 }}>Minimum charge</div>
                          <div style={{ display: "flex", alignItems: "center", gap: 6 }}>
                            <span style={{ color: "#555", fontSize: 14 }}>$</span>
                            <input type="number" step="5" min="0"
                              value={svc.min_price ?? ""}
                              onChange={e => update(svc.id, { min_price: parseFloat(e.target.value) || 0 })}
                              style={{ flex: 1, background: "#111", border: "1px solid #222", borderRadius: 8, padding: "10px 12px", color: "#fff", fontSize: 16, fontWeight: 700, outline: "none" }} />
                          </div>
                        </div>
                      </div>
                    )}

                    {svc.pricing_type === "per_tree_hedge" && (
                      <div style={{ display: "flex", flexDirection: "column" as const, gap: 12 }}>
                        <div>
                          <div style={{ fontSize: 11, color: "#555", marginBottom: 6 }}>Per tree</div>
                          <div style={{ display: "flex", alignItems: "center", gap: 6 }}>
                            <span style={{ color: "#555", fontSize: 14 }}>$</span>
                            <input type="number" step="5" min="0"
                              value={svc.tree_rate ?? ""}
                              onChange={e => update(svc.id, { tree_rate: parseFloat(e.target.value) || 0 })}
                              style={{ flex: 1, background: "#111", border: "1px solid #222", borderRadius: 8, padding: "10px 12px", color: ACCENT, fontSize: 16, fontWeight: 700, outline: "none", width: "100%" }} />
                            <span style={{ color: "#444", fontSize: 12, whiteSpace: "nowrap" as const }}>per tree</span>
                          </div>
                        </div>
                        <div>
                          <div style={{ fontSize: 11, color: "#555", marginBottom: 6 }}>Per linear foot of hedge</div>
                          <div style={{ display: "flex", alignItems: "center", gap: 6 }}>
                            <span style={{ color: "#555", fontSize: 14 }}>$</span>
                            <input type="number" step="0.25" min="0"
                              value={svc.hedge_rate ?? ""}
                              onChange={e => update(svc.id, { hedge_rate: parseFloat(e.target.value) || 0 })}
                              style={{ flex: 1, background: "#111", border: "1px solid #222", borderRadius: 8, padding: "10px 12px", color: ACCENT, fontSize: 16, fontWeight: 700, outline: "none", width: "100%" }} />
                            <span style={{ color: "#444", fontSize: 12, whiteSpace: "nowrap" as const }}>/ linear ft</span>
                          </div>
                        </div>
                      </div>
                    )}

                    {svc.pricing_type === "per_bed" && (
                      <div>
                        <div style={{ fontSize: 11, color: "#555", marginBottom: 6 }}>Per garden bed</div>
                        <div style={{ display: "flex", alignItems: "center", gap: 6 }}>
                          <span style={{ color: "#555", fontSize: 14 }}>$</span>
                          <input type="number" step="5" min="0"
                            value={svc.bed_rate ?? ""}
                            onChange={e => update(svc.id, { bed_rate: parseFloat(e.target.value) || 0 })}
                            style={{ flex: 1, background: "#111", border: "1px solid #222", borderRadius: 8, padding: "10px 12px", color: ACCENT, fontSize: 16, fontWeight: 700, outline: "none" }} />
                          <span style={{ color: "#444", fontSize: 12 }}>per bed</span>
                        </div>
                      </div>
                    )}

                    {svc.pricing_type === "flat" && (
                      <div>
                        <div style={{ fontSize: 11, color: "#555", marginBottom: 6 }}>Flat rate</div>
                        <div style={{ display: "flex", alignItems: "center", gap: 6 }}>
                          <span style={{ color: "#555", fontSize: 14 }}>$</span>
                          <input type="number" step="5" min="0"
                            value={svc.flat_rate ?? ""}
                            onChange={e => update(svc.id, { flat_rate: parseFloat(e.target.value) || 0 })}
                            style={{ flex: 1, background: "#111", border: "1px solid #222", borderRadius: 8, padding: "10px 12px", color: ACCENT, fontSize: 16, fontWeight: 700, outline: "none" }} />
                          <span style={{ color: "#444", fontSize: 12 }}>per visit</span>
                        </div>
                      </div>
                    )}

                    {svc.pricing_type === "per_unit" && (
                      <div style={{ display: "flex", flexDirection: "column" as const, gap: 12 }}>
                        <div>
                          <div style={{ fontSize: 11, color: "#555", marginBottom: 6 }}>Unit name (e.g. "sprinkler head", "zone")</div>
                          <input
                            value={svc.unit_label ?? ""}
                            onChange={e => update(svc.id, { unit_label: e.target.value })}
                            placeholder="unit"
                            style={{ background: "#111", border: "1px solid #222", borderRadius: 8, padding: "10px 12px", color: "#fff", fontSize: 14, outline: "none", width: "100%", boxSizing: "border-box" as const }} />
                        </div>
                        <div>
                          <div style={{ fontSize: 11, color: "#555", marginBottom: 6 }}>Rate per unit</div>
                          <div style={{ display: "flex", alignItems: "center", gap: 6 }}>
                            <span style={{ color: "#555", fontSize: 14 }}>$</span>
                            <input type="number" step="5" min="0"
                              value={svc.unit_rate ?? ""}
                              onChange={e => update(svc.id, { unit_rate: parseFloat(e.target.value) || 0 })}
                              style={{ flex: 1, background: "#111", border: "1px solid #222", borderRadius: 8, padding: "10px 12px", color: ACCENT, fontSize: 16, fontWeight: 700, outline: "none" }} />
                            <span style={{ color: "#444", fontSize: 12 }}>per {svc.unit_label || "unit"}</span>
                          </div>
                        </div>
                      </div>
                    )}
                  </div>

                  {/* Preview */}
                  {preview && (
                    <div style={{ background: "#0a1a0a", border: `1px solid ${ACCENT}33`, borderRadius: 10, padding: "10px 14px", marginBottom: 14, display: "flex", justifyContent: "space-between", alignItems: "center" }}>
                      <span style={{ fontSize: 12, color: "#555" }}>Example calculation</span>
                      <span style={{ fontSize: 13, fontWeight: 700, color: ACCENT }}>{preview}</span>
                    </div>
                  )}

                  {/* Delete for custom services */}
                  {svc.custom && (
                    <button onClick={() => deleteService(svc.id)}
                      style={{ background: "#1a0808", border: "1px solid #e0555544", borderRadius: 10, padding: "9px 16px", color: "#e05555", fontSize: 13, cursor: "pointer" }}>
                      Delete Service
                    </button>
                  )}
                </div>
              )}
            </div>
          )
        })}
      </div>

      {/* Add custom */}
      <button onClick={addCustom}
        style={{ width: "100%", background: "#0a0a0a", border: "1.5px dashed #222", borderRadius: 14, padding: "14px 0", color: "#444", fontSize: 14, fontWeight: 600, cursor: "pointer", marginBottom: 20 }}>
        + Add Custom Service
      </button>

      {/* Save */}
      <button onClick={saveAll} disabled={saving}
        style={{ width: "100%", background: saved ? "#0a2a1a" : ACCENT, border: `1.5px solid ${saved ? ACCENT : "transparent"}`, borderRadius: 14, padding: "16px 0", color: saved ? ACCENT : "#000", fontSize: 16, fontWeight: 800, cursor: "pointer", opacity: saving ? 0.7 : 1, transition: "all 0.3s" }}>
        {saving ? "Saving..." : saved ? " Saved — All estimates will use these rates" : "Save Service Rates"}
      </button>

      <p style={{ color: "#333", fontSize: 12, textAlign: "center" as const, marginTop: 12 }}>
        Rates update instantly — no restart needed
      </p>

      {showScan && (
        <ScanPhotoModal
          businessType="landscaping"
          accent={ACCENT}
          onConfirm={handleScanConfirm}
          onClose={() => setShowScan(false)}
        />
      )}
    </div>
  )
}
