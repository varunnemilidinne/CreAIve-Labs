"use client"

import { Suspense, useState, useEffect, useCallback } from "react"
import { useRouter, useSearchParams } from "next/navigation"
import { supabase } from "@/lib/supabase"
import { Users, Plus, X, Search, RefreshCw, Dumbbell, Edit2, Trash2, Phone, Mail } from "lucide-react"

const ACCENT = "#16a34a"
const STATUSES = ["active", "trial", "inactive", "cancelled"]
const STATUS_COLOR: Record<string, string> = { active: "#22c55e", trial: "#f59e0b", inactive: "#6b7280", cancelled: "#ef4444" }

const INPUT = { width: "100%", padding: "10px 12px", backgroundColor: "#1a1a1a", border: "1px solid #2a2a2a", borderRadius: 8, color: "#fff", fontSize: 14, outline: "none", boxSizing: "border-box" as const }
const BTN_PRIMARY = { padding: "10px 20px", backgroundColor: ACCENT, color: "#fff", border: "none", borderRadius: 8, cursor: "pointer", fontSize: 14, fontWeight: 600 as const }
const BTN_GHOST = { padding: "10px 12px", backgroundColor: "transparent", color: "#666", border: "1px solid #2a2a2a", borderRadius: 8, cursor: "pointer", fontSize: 14 }

function Modal({ open, onClose, title, children }: { open: boolean; onClose: () => void; title: string; children: React.ReactNode }) {
  if (!open) return null
  return (
    <div style={{ position: "fixed", inset: 0, backgroundColor: "rgba(0,0,0,0.8)", zIndex: 100, display: "flex", alignItems: "center", justifyContent: "center", padding: 20 }}>
      <div style={{ backgroundColor: "#0d0d0d", border: "1px solid #1a1a1a", borderRadius: 16, padding: 28, width: "100%", maxWidth: 500, maxHeight: "90vh", overflowY: "auto" }}>
        <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", marginBottom: 24 }}>
          <h2 style={{ fontSize: 18, fontWeight: 700, color: "#fff", margin: 0 }}>{title}</h2>
          <button onClick={onClose} style={{ background: "none", border: "none", color: "#666", cursor: "pointer", padding: 4 }}><X size={20} /></button>
        </div>
        {children}
      </div>
    </div>
  )
}

function MembersPageInner() {
  const router = useRouter()
  const searchParams = useSearchParams()
  const [userId, setUserId] = useState("")
  const [tenantId, setTenantId] = useState("")
  const [members, setMembers] = useState<any[]>([])
  const [plans, setPlans] = useState<any[]>([])
  const [loading, setLoading] = useState(true)
  const [search, setSearch] = useState("")
  const [filterStatus, setFilterStatus] = useState("all")
  const [modal, setModal] = useState(false)
  const [editing, setEditing] = useState<any>(null)
  const [saving, setSaving] = useState(false)
  const [form, setForm] = useState({ name: "", phone: "", email: "", plan_id: "", join_date: new Date().toISOString().split("T")[0], status: "active", notes: "" })

  const load = useCallback(async (uid: string) => {
    const [m, p] = await Promise.all([
      fetch(`/api/gym/members?user_id=${uid}`).then(r => r.json()),
      fetch(`/api/gym/plans?user_id=${uid}`).then(r => r.json()),
    ])
    setMembers(Array.isArray(m) ? m : [])
    setPlans(Array.isArray(p) ? p : [])
    setLoading(false)
  }, [])

  useEffect(() => {
    supabase.auth.getUser().then(async ({ data }) => {
      if (!data.user) { router.push("/login"); return }
      const uid = data.user.id
      setUserId(uid)
      const { data: profile } = await supabase.from("profiles").select("tenant_id").eq("id", uid).single()
      const tid = profile?.tenant_id ?? uid
      setTenantId(tid)
      load(uid)
      if (searchParams.get("add") === "1") setModal(true)
    })
  }, [router, load, searchParams])

  const openAdd = () => {
    setEditing(null)
    setForm({ name: "", phone: "", email: "", plan_id: "", join_date: new Date().toISOString().split("T")[0], status: "active", notes: "" })
    setModal(true)
  }

  const openEdit = (m: any) => {
    setEditing(m)
    setForm({ name: m.name, phone: m.phone ?? "", email: m.email ?? "", plan_id: m.plan_id ?? "", join_date: m.join_date ?? new Date().toISOString().split("T")[0], status: m.status, notes: m.notes ?? "" })
    setModal(true)
  }

  const save = async () => {
    if (!form.name.trim()) return
    setSaving(true)
    const payload = { ...form, plan_id: form.plan_id || null, user_id: userId, tenant_id: tenantId }
    const url = editing ? "/api/gym/members" : "/api/gym/members"
    const method = editing ? "PATCH" : "POST"
    const body = editing ? { ...payload, id: editing.id } : payload
    await fetch(url, { method, headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) })
    setSaving(false)
    setModal(false)
    load(userId)
  }

  const deleteMember = async (id: string) => {
    if (!confirm("Remove this member?")) return
    await fetch(`/api/gym/members?id=${id}&user_id=${userId}`, { method: "DELETE" })
    load(userId)
  }

  const filtered = members.filter(m => {
    const matchSearch = !search || m.name?.toLowerCase().includes(search.toLowerCase()) || m.phone?.includes(search) || m.email?.toLowerCase().includes(search.toLowerCase())
    const matchStatus = filterStatus === "all" || m.status === filterStatus
    return matchSearch && matchStatus
  })

  const counts = { all: members.length, active: members.filter(m => m.status === "active").length, trial: members.filter(m => m.status === "trial").length, inactive: members.filter(m => m.status === "inactive").length, cancelled: members.filter(m => m.status === "cancelled").length }

  if (loading) return (
    <div style={{ display: "flex", alignItems: "center", justifyContent: "center", minHeight: "60vh", flexDirection: "column", gap: 16 }}>
      <RefreshCw size={28} color={ACCENT} style={{ animation: "spin 1s linear infinite" }} />
      <style>{`@keyframes spin { from { transform: rotate(0deg); } to { transform: rotate(360deg); } }`}</style>
    </div>
  )

  return (
    <div style={{ padding: "24px 20px", maxWidth: 1200, margin: "0 auto" }}>
      <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", marginBottom: 24, flexWrap: "wrap", gap: 12 }}>
        <div>
          <h1 style={{ fontSize: 24, fontWeight: 700, color: "#fff", margin: 0 }}>Members</h1>
          <p style={{ color: "#666", fontSize: 14, margin: "4px 0 0" }}>{counts.active} active · {counts.trial} on trial · {members.length} total</p>
        </div>
        <button onClick={openAdd} style={BTN_PRIMARY}><span style={{ display: "flex", alignItems: "center", gap: 8 }}><Plus size={16} />Add Member</span></button>
      </div>

      {/* Filters */}
      <div style={{ display: "flex", gap: 12, marginBottom: 20, flexWrap: "wrap" }}>
        <div style={{ position: "relative", flex: 1, minWidth: 200 }}>
          <Search size={16} color="#555" style={{ position: "absolute", left: 12, top: "50%", transform: "translateY(-50%)" }} />
          <input value={search} onChange={e => setSearch(e.target.value)} placeholder="Search members..." style={{ ...INPUT, paddingLeft: 36 }} />
        </div>
        <div style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
          {(["all", ...STATUSES] as const).map(s => (
            <button key={s} onClick={() => setFilterStatus(s)} style={{ padding: "8px 14px", borderRadius: 8, border: `1px solid ${filterStatus === s ? ACCENT : "#2a2a2a"}`, backgroundColor: filterStatus === s ? `${ACCENT}20` : "transparent", color: filterStatus === s ? ACCENT : "#666", cursor: "pointer", fontSize: 13, fontWeight: 500, textTransform: "capitalize" }}>
              {s === "all" ? `All (${counts.all})` : `${s} (${counts[s as keyof typeof counts] ?? 0})`}
            </button>
          ))}
        </div>
      </div>

      {/* Members List */}
      <div style={{ backgroundColor: "#0d0d0d", border: "1px solid #1a1a1a", borderRadius: 12, overflow: "hidden" }}>
        {filtered.length === 0 ? (
          <div style={{ display: "flex", flexDirection: "column", alignItems: "center", justifyContent: "center", padding: 64, gap: 12 }}>
            <Dumbbell size={40} color="#333" />
            <div style={{ color: "#555", fontSize: 14 }}>{search || filterStatus !== "all" ? "No members match your filter" : "No members yet"}</div>
            {!search && filterStatus === "all" && <button onClick={openAdd} style={BTN_PRIMARY}>Add First Member</button>}
          </div>
        ) : (
          <div>
            {/* Header */}
            <div style={{ display: "grid", gridTemplateColumns: "1fr 140px 160px 100px 80px", gap: 12, padding: "12px 20px", borderBottom: "1px solid #1a1a1a" }}>
              {["Member", "Phone", "Plan", "Status", ""].map(h => (
                <div key={h} style={{ fontSize: 11, fontWeight: 600, color: "#555", letterSpacing: 0.5, textTransform: "uppercase" }}>{h}</div>
              ))}
            </div>
            {filtered.map((m, idx) => (
              <div key={m.id} style={{ display: "grid", gridTemplateColumns: "1fr 140px 160px 100px 80px", gap: 12, padding: "14px 20px", borderBottom: idx < filtered.length - 1 ? "1px solid #111" : "none", alignItems: "center" }}>
                <div style={{ display: "flex", alignItems: "center", gap: 10 }}>
                  <div style={{ width: 36, height: 36, borderRadius: 18, backgroundColor: `${ACCENT}20`, display: "flex", alignItems: "center", justifyContent: "center", fontSize: 14, fontWeight: 700, color: ACCENT, flexShrink: 0 }}>
                    {m.name?.charAt(0).toUpperCase()}
                  </div>
                  <div>
                    <div style={{ fontSize: 14, color: "#fff", fontWeight: 500 }}>{m.name}</div>
                    {m.email && <div style={{ fontSize: 12, color: "#555", display: "flex", alignItems: "center", gap: 4 }}><Mail size={11} />{m.email}</div>}
                  </div>
                </div>
                <div style={{ fontSize: 13, color: "#aaa", display: "flex", alignItems: "center", gap: 4 }}>{m.phone ? <><Phone size={12} />{m.phone}</> : <span style={{ color: "#444" }}>—</span>}</div>
                <div style={{ fontSize: 13, color: "#aaa" }}>{m.gym_membership_plans?.name ?? <span style={{ color: "#444" }}>No plan</span>}</div>
                <span style={{ fontSize: 11, fontWeight: 600, color: STATUS_COLOR[m.status] ?? "#666", backgroundColor: `${STATUS_COLOR[m.status] ?? "#666"}20`, padding: "3px 8px", borderRadius: 100, textTransform: "capitalize", display: "inline-block" }}>
                  {m.status}
                </span>
                <div style={{ display: "flex", gap: 6, justifyContent: "flex-end" }}>
                  <button onClick={() => openEdit(m)} style={{ ...BTN_GHOST, padding: "6px 10px" }}><Edit2 size={14} /></button>
                  <button onClick={() => deleteMember(m.id)} style={{ ...BTN_GHOST, padding: "6px 10px", color: "#ef4444" }}><Trash2 size={14} /></button>
                </div>
              </div>
            ))}
          </div>
        )}
      </div>

      {/* Add/Edit Modal */}
      <Modal open={modal} onClose={() => setModal(false)} title={editing ? "Edit Member" : "Add Member"}>
        <div style={{ display: "flex", flexDirection: "column", gap: 16 }}>
          {[
            { label: "Full Name *", key: "name", type: "text", placeholder: "John Smith" },
            { label: "Phone", key: "phone", type: "tel", placeholder: "+1 (555) 000-0000" },
            { label: "Email", key: "email", type: "email", placeholder: "john@email.com" },
            { label: "Join Date", key: "join_date", type: "date", placeholder: "" },
          ].map(({ label, key, type, placeholder }) => (
            <div key={key}>
              <label style={{ fontSize: 13, color: "#888", display: "block", marginBottom: 6 }}>{label}</label>
              <input type={type} value={(form as any)[key]} onChange={e => setForm(f => ({ ...f, [key]: e.target.value }))} placeholder={placeholder} style={INPUT} />
            </div>
          ))}

          <div>
            <label style={{ fontSize: 13, color: "#888", display: "block", marginBottom: 6 }}>Membership Plan</label>
            <select value={form.plan_id} onChange={e => setForm(f => ({ ...f, plan_id: e.target.value }))} style={{ ...INPUT }}>
              <option value="">No plan</option>
              {plans.map(p => <option key={p.id} value={p.id}>{p.name} — ${p.price}/{p.billing_cycle}</option>)}
            </select>
          </div>

          <div>
            <label style={{ fontSize: 13, color: "#888", display: "block", marginBottom: 6 }}>Status</label>
            <select value={form.status} onChange={e => setForm(f => ({ ...f, status: e.target.value }))} style={{ ...INPUT }}>
              {STATUSES.map(s => <option key={s} value={s} style={{ textTransform: "capitalize" }}>{s.charAt(0).toUpperCase() + s.slice(1)}</option>)}
            </select>
          </div>

          <div>
            <label style={{ fontSize: 13, color: "#888", display: "block", marginBottom: 6 }}>Notes</label>
            <textarea value={form.notes} onChange={e => setForm(f => ({ ...f, notes: e.target.value }))} placeholder="Any notes about this member..." rows={3} style={{ ...INPUT, resize: "vertical" }} />
          </div>

          <div style={{ display: "flex", gap: 10, justifyContent: "flex-end", marginTop: 8 }}>
            <button onClick={() => setModal(false)} style={BTN_GHOST}>Cancel</button>
            <button onClick={save} disabled={saving || !form.name.trim()} style={{ ...BTN_PRIMARY, opacity: saving || !form.name.trim() ? 0.6 : 1 }}>
              {saving ? "Saving..." : editing ? "Save Changes" : "Add Member"}
            </button>
          </div>
        </div>
      </Modal>
    </div>
  )
}

export default function MembersPage() { return <Suspense fallback={null}><MembersPageInner /></Suspense> }
