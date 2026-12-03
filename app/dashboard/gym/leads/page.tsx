"use client"

import { Suspense, useState, useEffect, useCallback } from "react"
import { useRouter, useSearchParams } from "next/navigation"
import { supabase } from "@/lib/supabase"
import { UserPlus, Plus, X, RefreshCw, Edit2, Trash2, ChevronRight, Phone, Mail } from "lucide-react"

const ACCENT = "#16a34a"
const STAGES = [
  { key: "new", label: "New Leads", color: "#3b82f6" },
  { key: "contacted", label: "Contacted", color: "#f59e0b" },
  { key: "trial", label: "On Trial", color: "#8b5cf6" },
  { key: "converted", label: "Converted", color: "#22c55e" },
  { key: "lost", label: "Lost", color: "#ef4444" },
]
const SOURCES = ["walk-in", "referral", "social", "google", "phone", "website", "other"]
const INPUT = { width: "100%", padding: "10px 12px", backgroundColor: "#1a1a1a", border: "1px solid #2a2a2a", borderRadius: 8, color: "#fff", fontSize: 14, outline: "none", boxSizing: "border-box" as const }
const BTN_PRIMARY = { padding: "10px 20px", backgroundColor: ACCENT, color: "#fff", border: "none", borderRadius: 8, cursor: "pointer", fontSize: 14, fontWeight: 600 as const }
const BTN_GHOST = { padding: "8px 12px", backgroundColor: "transparent", color: "#666", border: "1px solid #2a2a2a", borderRadius: 8, cursor: "pointer", fontSize: 13 }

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

function LeadsPageInner() {
  const router = useRouter()
  const searchParams = useSearchParams()
  const [userId, setUserId] = useState("")
  const [tenantId, setTenantId] = useState("")
  const [leads, setLeads] = useState<any[]>([])
  const [loading, setLoading] = useState(true)
  const [modal, setModal] = useState(false)
  const [editing, setEditing] = useState<any>(null)
  const [saving, setSaving] = useState(false)
  const [form, setForm] = useState({ name: "", phone: "", email: "", source: "walk-in", status: "new", notes: "" })

  const load = useCallback(async (uid: string) => {
    const data = await fetch(`/api/gym/leads?user_id=${uid}`).then(r => r.json())
    setLeads(Array.isArray(data) ? data : [])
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
      if (searchParams.get("add") === "1") setModal(true)
    })
  }, [router, load, searchParams])

  const openAdd = () => {
    setEditing(null)
    setForm({ name: "", phone: "", email: "", source: "walk-in", status: "new", notes: "" })
    setModal(true)
  }

  const openEdit = (l: any) => {
    setEditing(l)
    setForm({ name: l.name, phone: l.phone ?? "", email: l.email ?? "", source: l.source ?? "walk-in", status: l.status, notes: l.notes ?? "" })
    setModal(true)
  }

  const save = async () => {
    if (!form.name.trim()) return
    setSaving(true)
    const payload = { ...form, user_id: userId, tenant_id: tenantId }
    if (editing) {
      await fetch("/api/gym/leads", { method: "PATCH", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ ...payload, id: editing.id }) })
    } else {
      await fetch("/api/gym/leads", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(payload) })
    }
    setSaving(false)
    setModal(false)
    load(userId)
  }

  const advance = async (lead: any) => {
    const order = ["new", "contacted", "trial", "converted"]
    const idx = order.indexOf(lead.status)
    if (idx === -1 || idx === order.length - 1) return
    const nextStatus = order[idx + 1]
    await fetch("/api/gym/leads", { method: "PATCH", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ id: lead.id, user_id: userId, status: nextStatus }) })
    load(userId)
  }

  const convertToMember = async (lead: any) => {
    await fetch("/api/gym/leads", { method: "PATCH", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ id: lead.id, user_id: userId, status: "converted" }) })
    await fetch("/api/gym/members", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ user_id: userId, tenant_id: tenantId, name: lead.name, phone: lead.phone, email: lead.email, status: "active" }) })
    load(userId)
    router.push("/dashboard/gym/members")
  }

  const deleteLead = async (id: string) => {
    if (!confirm("Delete this lead?")) return
    await fetch(`/api/gym/leads?id=${id}&user_id=${userId}`, { method: "DELETE" })
    load(userId)
  }

  if (loading) return (
    <div style={{ display: "flex", alignItems: "center", justifyContent: "center", minHeight: "60vh" }}>
      <RefreshCw size={28} color={ACCENT} style={{ animation: "spin 1s linear infinite" }} />
      <style>{`@keyframes spin { from { transform: rotate(0deg); } to { transform: rotate(360deg); } }`}</style>
    </div>
  )

  const total = leads.length
  const conversionRate = total > 0 ? Math.round((leads.filter(l => l.status === "converted").length / total) * 100) : 0

  return (
    <div style={{ padding: "24px 20px", maxWidth: 1400, margin: "0 auto" }}>
      <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", marginBottom: 24, flexWrap: "wrap", gap: 12 }}>
        <div>
          <h1 style={{ fontSize: 24, fontWeight: 700, color: "#fff", margin: 0 }}>Lead Pipeline</h1>
          <p style={{ color: "#666", fontSize: 14, margin: "4px 0 0" }}>{total} leads · {conversionRate}% conversion rate</p>
        </div>
        <button onClick={openAdd} style={BTN_PRIMARY}><span style={{ display: "flex", alignItems: "center", gap: 8 }}><Plus size={16} />Add Lead</span></button>
      </div>

      {/* Pipeline board */}
      <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(240px, 1fr))", gap: 16 }}>
        {STAGES.map(stage => {
          const stageLeads = leads.filter(l => l.status === stage.key)
          return (
            <div key={stage.key} style={{ backgroundColor: "#0d0d0d", border: "1px solid #1a1a1a", borderRadius: 12, overflow: "hidden" }}>
              <div style={{ padding: "12px 16px", borderBottom: "1px solid #1a1a1a", display: "flex", alignItems: "center", justifyContent: "space-between" }}>
                <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
                  <div style={{ width: 8, height: 8, borderRadius: 4, backgroundColor: stage.color }} />
                  <span style={{ fontSize: 13, fontWeight: 600, color: "#ccc" }}>{stage.label}</span>
                </div>
                <span style={{ fontSize: 12, color: "#555", backgroundColor: "#111", padding: "2px 8px", borderRadius: 100 }}>{stageLeads.length}</span>
              </div>
              <div style={{ padding: 12, display: "flex", flexDirection: "column", gap: 10, minHeight: 80 }}>
                {stageLeads.length === 0 ? (
                  <div style={{ color: "#444", fontSize: 13, textAlign: "center", padding: "20px 0" }}>No leads</div>
                ) : stageLeads.map(lead => (
                  <div key={lead.id} style={{ backgroundColor: "#111", border: "1px solid #1a1a1a", borderRadius: 10, padding: "12px 14px" }}>
                    <div style={{ display: "flex", alignItems: "flex-start", justifyContent: "space-between", marginBottom: 8 }}>
                      <div style={{ fontSize: 14, fontWeight: 600, color: "#fff" }}>{lead.name}</div>
                      <div style={{ display: "flex", gap: 4 }}>
                        <button onClick={() => openEdit(lead)} style={{ background: "none", border: "none", color: "#555", cursor: "pointer", padding: 2 }}><Edit2 size={12} /></button>
                        <button onClick={() => deleteLead(lead.id)} style={{ background: "none", border: "none", color: "#555", cursor: "pointer", padding: 2 }}><Trash2 size={12} /></button>
                      </div>
                    </div>
                    {lead.phone && <div style={{ display: "flex", alignItems: "center", gap: 5, fontSize: 12, color: "#666", marginBottom: 4 }}><Phone size={11} />{lead.phone}</div>}
                    {lead.email && <div style={{ display: "flex", alignItems: "center", gap: 5, fontSize: 12, color: "#666", marginBottom: 4 }}><Mail size={11} />{lead.email}</div>}
                    <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", marginTop: 10 }}>
                      <span style={{ fontSize: 11, color: "#555", backgroundColor: "#1a1a1a", padding: "2px 6px", borderRadius: 100 }}>{lead.source}</span>
                      {lead.status === "trial" ? (
                        <button onClick={() => convertToMember(lead)} style={{ fontSize: 11, fontWeight: 700, color: "#22c55e", backgroundColor: "#22c55e15", border: "1px solid #22c55e40", borderRadius: 6, padding: "3px 8px", cursor: "pointer" }}>
                          Convert to Member
                        </button>
                      ) : lead.status !== "converted" && lead.status !== "lost" ? (
                        <button onClick={() => advance(lead)} style={{ display: "flex", alignItems: "center", gap: 3, fontSize: 11, color: stage.color, backgroundColor: `${stage.color}15`, border: `1px solid ${stage.color}40`, borderRadius: 6, padding: "3px 8px", cursor: "pointer" }}>
                          Advance <ChevronRight size={12} />
                        </button>
                      ) : null}
                    </div>
                  </div>
                ))}
              </div>
            </div>
          )
        })}
      </div>

      <Modal open={modal} onClose={() => setModal(false)} title={editing ? "Edit Lead" : "Add Lead"}>
        <div style={{ display: "flex", flexDirection: "column", gap: 16 }}>
          {[
            { label: "Full Name *", key: "name", type: "text", placeholder: "Jane Smith" },
            { label: "Phone", key: "phone", type: "tel", placeholder: "+1 (555) 000-0000" },
            { label: "Email", key: "email", type: "email", placeholder: "jane@email.com" },
          ].map(({ label, key, type, placeholder }) => (
            <div key={key}>
              <label style={{ fontSize: 13, color: "#888", display: "block", marginBottom: 6 }}>{label}</label>
              <input type={type} value={(form as any)[key]} onChange={e => setForm(f => ({ ...f, [key]: e.target.value }))} placeholder={placeholder} style={INPUT} />
            </div>
          ))}
          <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 12 }}>
            <div>
              <label style={{ fontSize: 13, color: "#888", display: "block", marginBottom: 6 }}>Source</label>
              <select value={form.source} onChange={e => setForm(f => ({ ...f, source: e.target.value }))} style={INPUT}>
                {SOURCES.map(s => <option key={s} value={s} style={{ textTransform: "capitalize" }}>{s.replace("-", " ").replace(/\b\w/g, l => l.toUpperCase())}</option>)}
              </select>
            </div>
            <div>
              <label style={{ fontSize: 13, color: "#888", display: "block", marginBottom: 6 }}>Status</label>
              <select value={form.status} onChange={e => setForm(f => ({ ...f, status: e.target.value }))} style={INPUT}>
                {STAGES.map(s => <option key={s.key} value={s.key}>{s.label}</option>)}
              </select>
            </div>
          </div>
          <div>
            <label style={{ fontSize: 13, color: "#888", display: "block", marginBottom: 6 }}>Notes</label>
            <textarea value={form.notes} onChange={e => setForm(f => ({ ...f, notes: e.target.value }))} placeholder="Interested in personal training, asked about yoga..." rows={3} style={{ ...INPUT, resize: "vertical" }} />
          </div>
          <div style={{ display: "flex", gap: 10, justifyContent: "flex-end", marginTop: 8 }}>
            <button onClick={() => setModal(false)} style={BTN_GHOST}>Cancel</button>
            <button onClick={save} disabled={saving || !form.name.trim()} style={{ ...BTN_PRIMARY, opacity: saving || !form.name.trim() ? 0.6 : 1 }}>
              {saving ? "Saving..." : editing ? "Save Changes" : "Add Lead"}
            </button>
          </div>
        </div>
      </Modal>
    </div>
  )
}

export default function LeadsPage() { return <Suspense fallback={null}><LeadsPageInner /></Suspense> }
