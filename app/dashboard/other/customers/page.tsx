"use client"

import { useEffect, useState } from "react"
import { useRouter } from "next/navigation"
import { supabase } from "@/lib/supabase"

interface Customer {
  id: string
  tenant_id: string
  name: string
  phone: string
  email: string
  notes: string
  tags: string[]
  visit_count: number
  total_spent: number
  last_visit: string
  created_at: string
}

type FilterType = "all" | "vip" | "at-risk" | "new"

const EMPTY_FORM = { name: "", phone: "", email: "", notes: "", tags: [] as string[] }

export default function CustomersPage() {
  const router = useRouter()
  const [tenantId, setTenantId] = useState<string | null>(null)
  const [customers, setCustomers] = useState<Customer[]>([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState("")
  const [search, setSearch] = useState("")
  const [filter, setFilter] = useState<FilterType>("all")
  const [expanded, setExpanded] = useState<string | null>(null)
  const [modalOpen, setModalOpen] = useState(false)
  const [editing, setEditing] = useState<Customer | null>(null)
  const [form, setForm] = useState({ ...EMPTY_FORM })
  const [formErrors, setFormErrors] = useState<Record<string, string>>({})
  const [saving, setSaving] = useState(false)
  const [saveError, setSaveError] = useState("")
  const [apptHistory, setApptHistory] = useState<Record<string, any[]>>({})

  const now = new Date()
  const thisMonthStart = new Date(now.getFullYear(), now.getMonth(), 1).toISOString().split("T")[0]

  useEffect(() => {
    async function init() {
      const { data: { user } } = await supabase.auth.getUser()
      if (!user) { router.push("/login"); return }
      const { data: profile } = await supabase.from("tenant_settings").select("tenant_id").eq("user_id", user.id).single()
      if (!profile) { setError("Tenant not found"); setLoading(false); return }
      setTenantId(profile.tenant_id)
      await fetchCustomers(profile.tenant_id)
      setLoading(false)
    }
    init()
  }, [])

  async function fetchCustomers(tId: string) {
    const { data, error: e } = await supabase.from("other_customers").select("*").eq("tenant_id", tId).order("name")
    if (e) { setError(e.message); return }
    setCustomers(data || [])
  }

  async function fetchHistory(customerId: string, tId: string) {
    if (apptHistory[customerId]) return
    const { data } = await supabase.from("other_appointments").select("*").eq("tenant_id", tId).eq("customer_id", customerId).order("appointment_date", { ascending: false }).limit(3)
    setApptHistory(prev => ({ ...prev, [customerId]: data || [] }))
  }

  function getTag(c: Customer): string {
    const lastVisit = c.last_visit ? new Date(c.last_visit) : null
    const daysSince = lastVisit ? Math.floor((now.getTime() - lastVisit.getTime()) / 86400000) : 999
    if (c.visit_count >= 3) return "VIP"
    if (daysSince > 45) return "At-Risk"
    if (c.created_at >= thisMonthStart) return "New"
    return ""
  }

  const filtered = customers.filter(c => {
    const tag = getTag(c)
    const matchSearch = !search || c.name.toLowerCase().includes(search.toLowerCase()) || (c.phone || "").includes(search)
    const matchFilter = filter === "all" || (filter === "vip" && tag === "VIP") || (filter === "at-risk" && tag === "At-Risk") || (filter === "new" && tag === "New")
    return matchSearch && matchFilter
  })

  function openCreate() {
    setEditing(null); setForm({ ...EMPTY_FORM }); setFormErrors({}); setSaveError(""); setModalOpen(true)
  }

  function openEdit(c: Customer) {
    setEditing(c); setForm({ name: c.name, phone: c.phone || "", email: c.email || "", notes: c.notes || "", tags: c.tags || [] }); setFormErrors({}); setSaveError(""); setModalOpen(true)
  }

  function validate() {
    const errs: Record<string, string> = {}
    if (!form.name.trim()) errs.name = "Required"
    setFormErrors(errs)
    return Object.keys(errs).length === 0
  }

  async function handleSave() {
    if (!validate() || !tenantId) return
    setSaving(true); setSaveError("")
    try {
      if (editing?.id) {
        const { error: e } = await supabase.from("other_customers").update({ ...form }).eq("id", editing.id).eq("tenant_id", tenantId)
        if (e) throw e
      } else {
        const { error: e } = await supabase.from("other_customers").insert({ ...form, tenant_id: tenantId, visit_count: 0, total_spent: 0 })
        if (e) throw e
      }
      await fetchCustomers(tenantId)
      setModalOpen(false)
    } catch (e: any) {
      setSaveError(e.message || "Save failed")
    } finally { setSaving(false) }
  }

  function tagColor(tag: string) {
    if (tag === "VIP") return { bg: "#F59E0B18", border: "#F59E0B40", text: "#F59E0B" }
    if (tag === "At-Risk") return { bg: "#EF444418", border: "#EF444440", text: "#EF4444" }
    if (tag === "New") return { bg: "#10B98118", border: "#10B98140", text: "#10B981" }
    return { bg: "#55555518", border: "#55555540", text: "#555" }
  }

  function formatCurrency(v: number) { return "$" + (v || 0).toFixed(2).replace(/\B(?=(\d{3})+(?!\d))/g, ",") }
  function formatDate(d: string) {
    if (!d) return "—"
    return new Date(d + "T00:00:00").toLocaleDateString("en-US", { month: "short", day: "numeric", year: "numeric" })
  }

  if (loading) return <div style={{ background: "#030303", minHeight: "100vh", display: "flex", alignItems: "center", justifyContent: "center", color: "#555" }}>Loading customers…</div>

  return (
    <div style={{ background: "#030303", minHeight: "100vh", padding: "32px 24px", fontFamily: "system-ui, -apple-system, sans-serif" }}>
      <div style={{ maxWidth: 1100, margin: "0 auto" }}>
        {error && <div style={{ background: "#D32F2F18", border: "1px solid #D32F2F40", color: "#D32F2F", borderRadius: 8, padding: "12px 16px", marginBottom: 16 }}>{error}</div>}

        <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", marginBottom: 28 }}>
          <h1 style={{ color: "#fff", fontSize: 24, fontWeight: 700, margin: 0 }}>Customers</h1>
          <button onClick={openCreate} style={{ background: "#D32F2F", color: "#fff", border: "none", borderRadius: 8, padding: "10px 20px", cursor: "pointer", fontWeight: 600, fontSize: 14 }}>+ Add Customer</button>
        </div>

        {/* Search + Filter */}
        <div style={{ display: "flex", gap: 12, marginBottom: 20, flexWrap: "wrap", alignItems: "center" }}>
          <input
            placeholder="Search by name or phone…"
            value={search} onChange={e => setSearch(e.target.value)}
            style={{ flex: 1, minWidth: 200, background: "#0a0a0a", border: "1px solid #111", borderRadius: 8, padding: "10px 14px", color: "#fff", fontSize: 14 }}
          />
          {(["all", "vip", "at-risk", "new"] as FilterType[]).map(f => (
            <button key={f} onClick={() => setFilter(f)} style={{
              background: filter === f ? "#D32F2F18" : "#0a0a0a",
              border: filter === f ? "1px solid #D32F2F40" : "1px solid #111",
              color: filter === f ? "#D32F2F" : "#888",
              borderRadius: 20, padding: "6px 16px", cursor: "pointer", fontSize: 13, fontWeight: 600, textTransform: "capitalize"
            }}>
              {f === "at-risk" ? "At-Risk" : f.charAt(0).toUpperCase() + f.slice(1)}
            </button>
          ))}
        </div>

        {/* Customer List */}
        {filtered.length === 0 ? (
          <div style={{ textAlign: "center", padding: "64px 0", color: "#555" }}>
            <div style={{ fontSize: 48, marginBottom: 12 }}>👥</div>
            <div style={{ fontSize: 18, marginBottom: 8 }}>No customers found</div>
            <div style={{ marginBottom: 20, fontSize: 14 }}>Add your first customer to get started</div>
            <button onClick={openCreate} style={{ background: "#D32F2F", color: "#fff", border: "none", borderRadius: 8, padding: "10px 24px", cursor: "pointer", fontWeight: 600 }}>+ Add Customer</button>
          </div>
        ) : (
          <div style={{ display: "flex", flexDirection: "column", gap: 8 }}>
            {filtered.map(c => {
              const tag = getTag(c)
              const tc = tagColor(tag)
              const isExpanded = expanded === c.id
              return (
                <div key={c.id} style={{ background: "#0a0a0a", border: "1px solid #111", borderRadius: 10, overflow: "hidden" }}>
                  <div
                    onClick={() => {
                      setExpanded(isExpanded ? null : c.id)
                      if (!isExpanded && tenantId) fetchHistory(c.id, tenantId)
                    }}
                    style={{ display: "flex", alignItems: "center", gap: 14, padding: "14px 18px", cursor: "pointer" }}
                  >
                    <div style={{ width: 42, height: 42, borderRadius: "50%", background: "#D32F2F18", border: "1px solid #D32F2F40", display: "flex", alignItems: "center", justifyContent: "center", color: "#D32F2F", fontWeight: 700, fontSize: 14, flexShrink: 0 }}>
                      {c.name.split(" ").map((n: string) => n[0]).join("").toUpperCase().slice(0, 2)}
                    </div>
                    <div style={{ flex: 1, minWidth: 0 }}>
                      <div style={{ color: "#fff", fontSize: 15, fontWeight: 600 }}>{c.name}</div>
                      <div style={{ color: "#555", fontSize: 13 }}>{c.phone || "No phone"}</div>
                    </div>
                    <div style={{ textAlign: "center", display: "none" }}>
                      <div style={{ color: "#fff", fontWeight: 700 }}>{c.visit_count || 0}</div>
                      <div style={{ color: "#555", fontSize: 11 }}>visits</div>
                    </div>
                    <div style={{ textAlign: "right", marginRight: 8 }}>
                      <div style={{ color: "#D32F2F", fontWeight: 700, fontSize: 15 }}>{formatCurrency(c.total_spent)}</div>
                      <div style={{ color: "#555", fontSize: 12 }}>last: {formatDate(c.last_visit)}</div>
                    </div>
                    {tag && (
                      <span style={{ fontSize: 11, fontWeight: 700, padding: "3px 10px", borderRadius: 20, background: tc.bg, border: `1px solid ${tc.border}`, color: tc.text }}>
                        {tag}
                      </span>
                    )}
                    <span style={{ color: "#555", fontSize: 18, marginLeft: 4 }}>{isExpanded ? "▲" : "▼"}</span>
                  </div>

                  {isExpanded && (
                    <div style={{ padding: "0 18px 18px", borderTop: "1px solid #111" }}>
                      <div style={{ paddingTop: 16, display: "grid", gridTemplateColumns: "1fr 1fr", gap: 12, marginBottom: 16 }}>
                        <div><div style={{ color: "#555", fontSize: 11 }}>EMAIL</div><div style={{ color: "#fff", fontSize: 14 }}>{c.email || "—"}</div></div>
                        <div><div style={{ color: "#555", fontSize: 11 }}>VISITS</div><div style={{ color: "#fff", fontSize: 14 }}>{c.visit_count || 0}</div></div>
                        <div style={{ gridColumn: "1 / -1" }}><div style={{ color: "#555", fontSize: 11 }}>NOTES</div><div style={{ color: "#ccc", fontSize: 14 }}>{c.notes || "—"}</div></div>
                      </div>

                      {/* Appointment History */}
                      <div style={{ marginBottom: 16 }}>
                        <div style={{ color: "#555", fontSize: 11, marginBottom: 8 }}>RECENT APPOINTMENTS</div>
                        {(apptHistory[c.id] || []).length === 0 ? (
                          <div style={{ color: "#555", fontSize: 13 }}>No appointments on record</div>
                        ) : (
                          (apptHistory[c.id] || []).map((a: any) => (
                            <div key={a.id} style={{ display: "flex", gap: 12, padding: "8px 12px", background: "#030303", borderRadius: 6, marginBottom: 4 }}>
                              <div style={{ color: "#888", fontSize: 13 }}>{formatDate(a.appointment_date)}</div>
                              <div style={{ color: "#fff", fontSize: 13 }}>{a.service_type}</div>
                              <div style={{ color: "#D32F2F", fontSize: 13, marginLeft: "auto" }}>{formatCurrency(a.price)}</div>
                            </div>
                          ))
                        )}
                      </div>

                      <div style={{ display: "flex", gap: 10 }}>
                        <button onClick={() => openEdit(c)} style={{ background: "#111", border: "1px solid #222", color: "#aaa", borderRadius: 6, padding: "7px 16px", cursor: "pointer", fontSize: 13 }}>Edit</button>
                        <a href={`sms:${c.phone}?body=Hi ${encodeURIComponent(c.name)}, thanks for choosing us!`} style={{ background: "#10B98118", border: "1px solid #10B98140", color: "#10B981", borderRadius: 6, padding: "7px 16px", cursor: "pointer", fontSize: 13, textDecoration: "none", display: "inline-block" }}>📱 SMS</a>
                      </div>
                    </div>
                  )}
                </div>
              )
            })}
          </div>
        )}
      </div>

      {/* Modal */}
      {modalOpen && (
        <div style={{ position: "fixed", inset: 0, background: "rgba(0,0,0,0.85)", display: "flex", alignItems: "flex-end", justifyContent: "center", zIndex: 1000 }}>
          <div style={{ background: "#0a0a0a", border: "1px solid #111", borderRadius: "16px 16px 0 0", padding: 32, width: "100%", maxWidth: 500, maxHeight: "85vh", overflowY: "auto" }}>
            <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: 24 }}>
              <h2 style={{ color: "#fff", fontSize: 18, fontWeight: 700, margin: 0 }}>{editing ? "Edit Customer" : "New Customer"}</h2>
              <button onClick={() => setModalOpen(false)} style={{ background: "transparent", border: "none", color: "#555", fontSize: 24, cursor: "pointer" }}>×</button>
            </div>
            {saveError && <div style={{ background: "#D32F2F18", border: "1px solid #D32F2F40", color: "#D32F2F", borderRadius: 6, padding: "8px 12px", marginBottom: 16, fontSize: 13 }}>{saveError}</div>}

            {[{ key: "name", label: "Name *", type: "text" }, { key: "phone", label: "Phone", type: "tel" }, { key: "email", label: "Email", type: "email" }].map(field => (
              <div key={field.key} style={{ marginBottom: 16 }}>
                <label style={{ color: "#888", fontSize: 12, display: "block", marginBottom: 4 }}>{field.label}</label>
                <input type={field.type} value={(form as any)[field.key]} onChange={e => setForm(f => ({ ...f, [field.key]: e.target.value }))}
                  style={{ width: "100%", background: "#030303", border: formErrors[field.key] ? "1px solid #D32F2F" : "1px solid #111", borderRadius: 6, padding: "9px 12px", color: "#fff", fontSize: 14, boxSizing: "border-box" }} />
                {formErrors[field.key] && <div style={{ color: "#D32F2F", fontSize: 11, marginTop: 3 }}>{formErrors[field.key]}</div>}
              </div>
            ))}
            <div style={{ marginBottom: 20 }}>
              <label style={{ color: "#888", fontSize: 12, display: "block", marginBottom: 4 }}>Notes</label>
              <textarea value={form.notes} onChange={e => setForm(f => ({ ...f, notes: e.target.value }))} rows={3} style={{ width: "100%", background: "#030303", border: "1px solid #111", borderRadius: 6, padding: "9px 12px", color: "#fff", fontSize: 14, resize: "vertical", boxSizing: "border-box" }} />
            </div>
            <div style={{ display: "flex", gap: 12 }}>
              <button onClick={() => setModalOpen(false)} style={{ flex: 1, background: "#111", border: "1px solid #222", color: "#888", borderRadius: 8, padding: "12px", cursor: "pointer" }}>Cancel</button>
              <button onClick={handleSave} disabled={saving} style={{ flex: 2, background: saving ? "#555" : "#D32F2F", border: "none", color: "#fff", borderRadius: 8, padding: "12px", cursor: saving ? "not-allowed" : "pointer", fontWeight: 600 }}>
                {saving ? "Saving…" : "Save Customer"}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  )
}