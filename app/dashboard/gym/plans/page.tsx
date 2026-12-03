"use client"

import { useState, useEffect, useCallback } from "react"
import { useRouter } from "next/navigation"
import { supabase } from "@/lib/supabase"
import { CreditCard, Plus, X, RefreshCw, Edit2, Trash2, Check } from "lucide-react"
import ScanPhotoModal, { ScannedItem, ScannedServiceItem } from "@/app/components/ScanPhotoModal"

const ACCENT = "#16a34a"
const CYCLES = ["monthly", "quarterly", "annual", "drop_in"]
const CYCLE_LABEL: Record<string, string> = { monthly: "/ month", quarterly: "/ quarter", annual: "/ year", drop_in: "per visit" }

const INPUT = { width: "100%", padding: "10px 12px", backgroundColor: "#1a1a1a", border: "1px solid #2a2a2a", borderRadius: 8, color: "#fff", fontSize: 14, outline: "none", boxSizing: "border-box" as const }
const BTN_PRIMARY = { padding: "10px 20px", backgroundColor: ACCENT, color: "#fff", border: "none", borderRadius: 8, cursor: "pointer", fontSize: 14, fontWeight: 600 as const }
const BTN_GHOST = { padding: "10px 12px", backgroundColor: "transparent", color: "#666", border: "1px solid #2a2a2a", borderRadius: 8, cursor: "pointer", fontSize: 14 }

function Modal({ open, onClose, title, children }: { open: boolean; onClose: () => void; title: string; children: React.ReactNode }) {
  if (!open) return null
  return (
    <div style={{ position: "fixed", inset: 0, backgroundColor: "rgba(0,0,0,0.8)", zIndex: 100, display: "flex", alignItems: "center", justifyContent: "center", padding: 20 }}>
      <div style={{ backgroundColor: "#0d0d0d", border: "1px solid #1a1a1a", borderRadius: 16, padding: 28, width: "100%", maxWidth: 480, maxHeight: "90vh", overflowY: "auto" }}>
        <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", marginBottom: 24 }}>
          <h2 style={{ fontSize: 18, fontWeight: 700, color: "#fff", margin: 0 }}>{title}</h2>
          <button onClick={onClose} style={{ background: "none", border: "none", color: "#666", cursor: "pointer", padding: 4 }}><X size={20} /></button>
        </div>
        {children}
      </div>
    </div>
  )
}

export default function PlansPage() {
  const router = useRouter()
  const [userId, setUserId] = useState("")
  const [tenantId, setTenantId] = useState("")
  const [plans, setPlans] = useState<any[]>([])
  const [loading, setLoading] = useState(true)
  const [modal, setModal] = useState(false)
  const [editing, setEditing] = useState<any>(null)
  const [saving, setSaving] = useState(false)
  const [featureInput, setFeatureInput] = useState("")
  const [form, setForm] = useState({ name: "", price: "", billing_cycle: "monthly", features: [] as string[], active: true })

  const load = useCallback(async (uid: string) => {
    const data = await fetch(`/api/gym/plans?user_id=${uid}`).then(r => r.json())
    setPlans(Array.isArray(data) ? data : [])
    setLoading(false)
  }, [])

  useEffect(() => {
    supabase.auth.getUser().then(async ({ data }) => {
      if (!data.user) { router.push("/login"); return }
      const uid = data.user.id
      setUserId(uid)
      const { data: profile } = await supabase.from("profiles").select("tenant_id").eq("id", uid).single()
      setTenantId(profile?.tenant_id ?? uid)
      load(uid)
    })
  }, [router, load])

  const openAdd = () => {
    setEditing(null)
    setForm({ name: "", price: "", billing_cycle: "monthly", features: [], active: true })
    setFeatureInput("")
    setModal(true)
  }

  const openEdit = (p: any) => {
    setEditing(p)
    setForm({ name: p.name, price: String(p.price), billing_cycle: p.billing_cycle, features: p.features ?? [], active: p.active })
    setFeatureInput("")
    setModal(true)
  }

  const addFeature = () => {
    const f = featureInput.trim()
    if (f && !form.features.includes(f)) setForm(prev => ({ ...prev, features: [...prev.features, f] }))
    setFeatureInput("")
  }

  const save = async () => {
    if (!form.name.trim() || !form.price) return
    setSaving(true)
    const payload = { ...form, price: parseFloat(form.price), user_id: userId, tenant_id: tenantId }
    if (editing) {
      await fetch("/api/gym/plans", { method: "PATCH", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ ...payload, id: editing.id }) })
    } else {
      await fetch("/api/gym/plans", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(payload) })
    }
    setSaving(false)
    setModal(false)
    load(userId)
  }

  const [showScan, setShowScan] = useState(false)

  async function handleScanConfirm(scanned: ScannedItem[]) {
    for (const item of scanned) {
      const s = item as ScannedServiceItem
      if (!s.name.trim()) continue
      await fetch("/api/gym/plans", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ user_id: userId, name: s.name.trim(), price: s.price ?? 0, billing_cycle: "monthly", features: [], active: true }),
      })
    }
    setShowScan(false)
    load(userId)
  }

  const deletePlan = async (id: string) => {
    if (!confirm("Delete this plan?")) return
    await fetch(`/api/gym/plans?id=${id}&user_id=${userId}`, { method: "DELETE" })
    load(userId)
  }

  const toggleActive = async (p: any) => {
    await fetch("/api/gym/plans", { method: "PATCH", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ id: p.id, user_id: userId, active: !p.active }) })
    load(userId)
  }

  if (loading) return (
    <div style={{ display: "flex", alignItems: "center", justifyContent: "center", minHeight: "60vh" }}>
      <RefreshCw size={28} color={ACCENT} style={{ animation: "spin 1s linear infinite" }} />
      <style>{`@keyframes spin { from { transform: rotate(0deg); } to { transform: rotate(360deg); } }`}</style>
    </div>
  )

  return (
    <div style={{ padding: "24px 20px", maxWidth: 900, margin: "0 auto" }}>
      <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", marginBottom: 28, flexWrap: "wrap", gap: 12 }}>
        <div>
          <h1 style={{ fontSize: 24, fontWeight: 700, color: "#fff", margin: 0 }}>Membership Plans</h1>
          <p style={{ color: "#666", fontSize: 14, margin: "4px 0 0" }}>{plans.filter(p => p.active).length} active plans</p>
        </div>
        <div style={{ display: "flex", gap: 8 }}>
          <button onClick={() => setShowScan(true)} style={{ ...BTN_GHOST, display: "flex", alignItems: "center", gap: 6 }}>📷 Scan</button>
          <button onClick={openAdd} style={BTN_PRIMARY}><span style={{ display: "flex", alignItems: "center", gap: 8 }}><Plus size={16} />New Plan</span></button>
        </div>
      </div>

      {plans.length === 0 ? (
        <div style={{ display: "flex", flexDirection: "column", alignItems: "center", justifyContent: "center", padding: 80, gap: 16, backgroundColor: "#0d0d0d", border: "1px solid #1a1a1a", borderRadius: 12 }}>
          <CreditCard size={48} color="#333" />
          <div style={{ color: "#555", fontSize: 16, fontWeight: 600 }}>No membership plans yet</div>
          <div style={{ color: "#444", fontSize: 14, textAlign: "center" }}>Create plans like Monthly, Annual, or Drop-in to assign to members</div>
          <button onClick={openAdd} style={BTN_PRIMARY}>Create First Plan</button>
        </div>
      ) : (
        <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fill, minmax(260px, 1fr))", gap: 16 }}>
          {plans.map(p => (
            <div key={p.id} style={{ backgroundColor: "#0d0d0d", border: `1px solid ${p.active ? ACCENT + "40" : "#1a1a1a"}`, borderRadius: 12, padding: 24, position: "relative", opacity: p.active ? 1 : 0.6 }}>
              {!p.active && (
                <span style={{ position: "absolute", top: 12, right: 12, fontSize: 11, fontWeight: 600, color: "#666", backgroundColor: "#1a1a1a", padding: "3px 8px", borderRadius: 100 }}>Inactive</span>
              )}
              <div style={{ marginBottom: 16 }}>
                <div style={{ fontSize: 18, fontWeight: 700, color: "#fff", marginBottom: 4 }}>{p.name}</div>
                <div style={{ display: "flex", alignItems: "baseline", gap: 4 }}>
                  <span style={{ fontSize: 32, fontWeight: 800, color: ACCENT }}>${p.price}</span>
                  <span style={{ fontSize: 14, color: "#666" }}>{CYCLE_LABEL[p.billing_cycle] ?? `/ ${p.billing_cycle}`}</span>
                </div>
              </div>
              {p.features?.length > 0 && (
                <ul style={{ margin: "0 0 16px 0", padding: 0, listStyle: "none", display: "flex", flexDirection: "column", gap: 6 }}>
                  {p.features.map((f: string) => (
                    <li key={f} style={{ display: "flex", alignItems: "center", gap: 8, fontSize: 13, color: "#aaa" }}>
                      <Check size={14} color={ACCENT} />{f}
                    </li>
                  ))}
                </ul>
              )}
              <div style={{ display: "flex", gap: 8, borderTop: "1px solid #1a1a1a", paddingTop: 16, marginTop: p.features?.length ? 0 : 16 }}>
                <button onClick={() => openEdit(p)} style={{ ...BTN_GHOST, flex: 1, display: "flex", alignItems: "center", justifyContent: "center", gap: 6 }}><Edit2 size={14} />Edit</button>
                <button onClick={() => toggleActive(p)} style={{ ...BTN_GHOST, flex: 1, color: p.active ? "#f59e0b" : ACCENT }}>{p.active ? "Deactivate" : "Activate"}</button>
                <button onClick={() => deletePlan(p.id)} style={{ ...BTN_GHOST, padding: "10px 12px", color: "#ef4444" }}><Trash2 size={14} /></button>
              </div>
            </div>
          ))}
        </div>
      )}

      <Modal open={modal} onClose={() => setModal(false)} title={editing ? "Edit Plan" : "New Membership Plan"}>
        <div style={{ display: "flex", flexDirection: "column", gap: 16 }}>
          <div>
            <label style={{ fontSize: 13, color: "#888", display: "block", marginBottom: 6 }}>Plan Name *</label>
            <input value={form.name} onChange={e => setForm(f => ({ ...f, name: e.target.value }))} placeholder="e.g. Monthly Unlimited" style={INPUT} />
          </div>
          <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 12 }}>
            <div>
              <label style={{ fontSize: 13, color: "#888", display: "block", marginBottom: 6 }}>Price *</label>
              <input type="number" value={form.price} onChange={e => setForm(f => ({ ...f, price: e.target.value }))} placeholder="49.99" style={INPUT} />
            </div>
            <div>
              <label style={{ fontSize: 13, color: "#888", display: "block", marginBottom: 6 }}>Billing Cycle</label>
              <select value={form.billing_cycle} onChange={e => setForm(f => ({ ...f, billing_cycle: e.target.value }))} style={INPUT}>
                {CYCLES.map(c => <option key={c} value={c}>{c.replace("_", " ").replace(/\b\w/g, l => l.toUpperCase())}</option>)}
              </select>
            </div>
          </div>
          <div>
            <label style={{ fontSize: 13, color: "#888", display: "block", marginBottom: 6 }}>Features</label>
            <div style={{ display: "flex", gap: 8, marginBottom: 8 }}>
              <input value={featureInput} onChange={e => setFeatureInput(e.target.value)} onKeyDown={e => e.key === "Enter" && addFeature()} placeholder="Unlimited classes, Guest passes..." style={{ ...INPUT, flex: 1 }} />
              <button onClick={addFeature} style={{ ...BTN_PRIMARY, padding: "10px 14px" }}><Plus size={16} /></button>
            </div>
            {form.features.map(f => (
              <div key={f} style={{ display: "flex", alignItems: "center", justifyContent: "space-between", padding: "6px 10px", backgroundColor: "#1a1a1a", borderRadius: 6, marginBottom: 4 }}>
                <span style={{ fontSize: 13, color: "#ccc" }}>{f}</span>
                <button onClick={() => setForm(p => ({ ...p, features: p.features.filter(x => x !== f) }))} style={{ background: "none", border: "none", color: "#555", cursor: "pointer", padding: 2 }}><X size={14} /></button>
              </div>
            ))}
          </div>
          <div style={{ display: "flex", gap: 10, justifyContent: "flex-end", marginTop: 8 }}>
            <button onClick={() => setModal(false)} style={BTN_GHOST}>Cancel</button>
            <button onClick={save} disabled={saving || !form.name.trim() || !form.price} style={{ ...BTN_PRIMARY, opacity: saving || !form.name.trim() || !form.price ? 0.6 : 1 }}>
              {saving ? "Saving..." : editing ? "Save Changes" : "Create Plan"}
            </button>
          </div>
        </div>
      </Modal>

      {showScan && (
        <ScanPhotoModal
          businessType="gym"
          accent={ACCENT}
          onConfirm={handleScanConfirm}
          onClose={() => setShowScan(false)}
        />
      )}
    </div>
  )
}
