"use client"

import { useEffect, useState } from "react"
import { useRouter } from "next/navigation"
import { supabase } from "@/lib/supabase"

interface Design {
  id: string
  tenant_id: string
  design_id: string
  artist_id: string
  style_category: string
  stencil_template: string
  reference_images: string[]
  completion_date: string
  client_approval_status: string
  notes: string
  created_at: string
}

const APPROVAL_STATUSES = ["pending", "approved", "revision_requested", "rejected"]

const STATUS_STYLE: Record<string, { bg: string; border: string; text: string }> = {
  pending: { bg: "#F59E0B18", border: "#F59E0B40", text: "#F59E0B" },
  approved: { bg: "#10B98118", border: "#10B98140", text: "#10B981" },
  revision_requested: { bg: "#3B82F618", border: "#3B82F640", text: "#3B82F6" },
  rejected: { bg: "#EF444418", border: "#EF444440", text: "#EF4444" },
}

const EMPTY_FORM = { artist_id: "", style_category: "", stencil_template: "", reference_images: [] as string[], completion_date: "", client_approval_status: "pending", notes: "" }

export default function DesignGalleryPage() {
  const router = useRouter()
  const [brandName, setBrandName] = useState("")
  const [tenantId, setTenantId] = useState<string | null>(null)
  const [designs, setDesigns] = useState<Design[]>([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState("")
  const [search, setSearch] = useState("")
  const [modalOpen, setModalOpen] = useState(false)
  const [editing, setEditing] = useState<Design | null>(null)
  const [form, setForm] = useState({ ...EMPTY_FORM })
  const [formErrors, setFormErrors] = useState<Record<string, string>>({})
  const [saving, setSaving] = useState(false)
  const [saveError, setSaveError] = useState("")
  const [deleteConfirm, setDeleteConfirm] = useState<string | null>(null)
  const [refImageInput, setRefImageInput] = useState("")
  const [sortField, setSortField] = useState<"completion_date" | "style_category">("completion_date")
  const [sortDir, setSortDir] = useState<"asc" | "desc">("desc")

  useEffect(() => {
    async function init() {
      const { data: { user } } = await supabase.auth.getUser()
      if (!user) { router.push("/login"); return }
      const { data: profile } = await supabase.from("tenant_settings").select("tenant_id, dashboard_config").eq("user_id", user.id).single()
      if (!profile) { setError("Tenant not found"); setLoading(false); return }
      setTenantId(profile.tenant_id)
      setBrandName(profile.dashboard_config?.brandName || "")
      await fetchDesigns(profile.tenant_id)
      setLoading(false)
    }
    init()
  }, [])

  async function fetchDesigns(tId: string) {
    const { data, error: e } = await supabase.from("designs").select("*").eq("tenant_id", tId)
    if (e) { setError(e.message); return }
    setDesigns(data || [])
  }

  function openCreate() {
    setEditing(null); setForm({ ...EMPTY_FORM }); setRefImageInput(""); setFormErrors({}); setSaveError(""); setModalOpen(true)
  }

  function openEdit(d: Design) {
    setEditing(d)
    setForm({ artist_id: d.artist_id || "", style_category: d.style_category || "", stencil_template: d.stencil_template || "", reference_images: d.reference_images || [], completion_date: d.completion_date || "", client_approval_status: d.client_approval_status || "pending", notes: d.notes || "" })
    setRefImageInput(""); setFormErrors({}); setSaveError(""); setModalOpen(true)
  }

  function validate() {
    const errs: Record<string, string> = {}
    if (!form.style_category.trim()) errs.style_category = "Required"
    setFormErrors(errs)
    return Object.keys(errs).length === 0
  }

  async function handleSave() {
    if (!validate() || !tenantId) return
    setSaving(true); setSaveError("")
    try {
      if (editing?.id) {
        const { error: e } = await supabase.from("designs").update({ ...form, tenant_id: tenantId }).eq("id", editing.id).eq("tenant_id", tenantId)
        if (e) throw e
      } else {
        const { error: e } = await supabase.from("designs").insert({ ...form, tenant_id: tenantId })
        if (e) throw e
      }
      await fetchDesigns(tenantId)
      setModalOpen(false)
    } catch (e: any) { setSaveError(e.message) } finally { setSaving(false) }
  }

  async function handleDelete(id: string) {
    if (!tenantId) return
    const { error: e } = await supabase.from("designs").delete().eq("id", id).eq("tenant_id", tenantId)
    if (e) { setError(e.message); return }
    setDeleteConfirm(null)
    await fetchDesigns(tenantId)
  }

  function exportCSV() {
    const headers = ["Design ID", "Artist ID", "Style", "Stencil", "Completion Date", "Approval Status", "Notes"]
    const rows = filtered.map(d => [d.design_id || d.id, d.artist_id, d.style_category, d.stencil_template, d.completion_date, d.client_approval_status, d.notes].map(v => `"${(v || "").replace(/"/g, '""')}"`).join(","))
    const csv = [headers.join(","), ...rows].join("\n")
    const blob = new Blob([csv], { type: "text/csv" })
    const url = URL.createObjectURL(blob)
    const a = document.createElement("a"); a.href = url; a.download = "design-gallery.csv"; a.click(); URL.revokeObjectURL(url)
  }

  const filtered = designs
    .filter(d => !search || d.style_category?.toLowerCase().includes(search.toLowerCase()) || d.artist_id?.toLowerCase().includes(search.toLowerCase()))
    .sort((a, b) => {
      const av = (a as any)[sortField] || ""; const bv = (b as any)[sortField] || ""
      return sortDir === "asc" ? av.localeCompare(bv) : bv.localeCompare(av)
    })

  const stats = {
    total: designs.length,
    approved: designs.filter(d => d.client_approval_status === "approved").length,
    pending: designs.filter(d => d.client_approval_status === "pending").length,
  }

  function formatDate(d: string) {
    if (!d) return "—"
    return new Date(d + "T00:00:00").toLocaleDateString("en-US", { month: "short", day: "numeric", year: "numeric" })
  }

  if (loading) return <div style={{ background: "#030303", minHeight: "100vh", display: "flex", alignItems: "center", justifyContent: "center", color: "#555" }}>Loading design gallery…</div>

  return (
    <div style={{ background: "#030303", minHeight: "100vh", padding: "32px 24px", fontFamily: "system-ui, -apple-system, sans-serif" }}>
      <div style={{ maxWidth: 1100, margin: "0 auto" }}>
        {error && <div style={{ background: "#D32F2F18", border: "1px solid #D32F2F40", color: "#D32F2F", borderRadius: 8, padding: "12px 16px", marginBottom: 16 }}>{error}</div>}

        <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", marginBottom: 8 }}>
          <div>
            <h1 style={{ color: "#fff", fontSize: 24, fontWeight: 700, margin: 0 }}>Design Gallery</h1>
            <p style={{ color: "#555", fontSize: 13, margin: "4px 0 0" }}>{brandName || "TATI"} — Portfolio & Stencil Management</p>
          </div>
          <div style={{ display: "flex", gap: 10 }}>
            <button onClick={exportCSV} style={{ background: "#0a0a0a", border: "1px solid #111", color: "#888", borderRadius: 8, padding: "9px 16px", cursor: "pointer", fontSize: 13 }}>Export CSV</button>
            <button onClick={openCreate} style={{ background: "#D32F2F", color: "#fff", border: "none", borderRadius: 8, padding: "10px 20px", cursor: "pointer", fontWeight: 600, fontSize: 14 }}>+ Add Design</button>
          </div>
        </div>

        {/* Stats */}
        <div style={{ display: "grid", gridTemplateColumns: "repeat(3, 1fr)", gap: 14, margin: "24px 0" }}>
          {[{ label: "Total Designs", value: stats.total }, { label: "Approved", value: stats.approved }, { label: "Pending Approval", value: stats.pending }].map(s => (
            <div key={s.label} style={{ background: "#0a0a0a", border: "1px solid #111", borderRadius: 10, padding: "14px 18px" }}>
              <div style={{ color: "#555", fontSize: 12 }}>{s.label}</div>
              <div style={{ color: "#fff", fontSize: 28, fontWeight: 700 }}>{s.value}</div>
            </div>
          ))}
        </div>

        {/* Search + Sort */}
        <div style={{ display: "flex", gap: 12, marginBottom: 20, alignItems: "center" }}>
          <input placeholder="Search by style or artist…" value={search} onChange={e => setSearch(e.target.value)}
            style={{ flex: 1, background: "#0a0a0a", border: "1px solid #111", borderRadius: 8, padding: "9px 14px", color: "#fff", fontSize: 14 }} />
          <select value={sortField} onChange={e => setSortField(e.target.value as any)} style={{ background: "#0a0a0a", border: "1px solid #111", borderRadius: 8, padding: "9px 12px", color: "#888", fontSize: 13 }}>
            <option value="completion_date">Sort: Date</option>
            <option value="style_category">Sort: Style</option>
          </select>
          <button onClick={() => setSortDir(d => d === "asc" ? "desc" : "asc")} style={{ background: "#0a0a0a", border: "1px solid #111", color: "#888", borderRadius: 8, padding: "9px 14px", cursor: "pointer", fontSize: 13 }}>
            {sortDir === "asc" ? "↑ Asc" : "↓ Desc"}
          </button>
        </div>

        {/* Design List */}
        {filtered.length === 0 ? (
          <div style={{ textAlign: "center", padding: "64px 0", color: "#555" }}>
            <div style={{ fontSize: 48, marginBottom: 12 }}>🎨</div>
            <div style={{ fontSize: 18, marginBottom: 8 }}>No designs yet</div>
            <div style={{ fontSize: 14, marginBottom: 20 }}>Start building your portfolio by adding completed designs</div>
            <button onClick={openCreate} style={{ background: "#D32F2F", color: "#fff", border: "none", borderRadius: 8, padding: "10px 24px", cursor: "pointer", fontWeight: 600 }}>+ Add First Design</button>
          </div>
        ) : (
          <div style={{ display: "flex", flexDirection: "column", gap: 8 }}>
            {filtered.map(d => {
              const ss = STATUS_STYLE[d.client_approval_status] || STATUS_STYLE.pending
              return (
                <div key={d.id} style={{ background: "#0a0a0a", border: "1px solid #111", borderRadius: 10, padding: "16px 20px", display: "flex", alignItems: "center", gap: 16 }}>
                  <div style={{ flex: 1, minWidth: 0 }}>
                    <div style={{ display: "flex", alignItems: "center", gap: 10, marginBottom: 4 }}>
                      <div style={{ color: "#fff", fontSize: 15, fontWeight: 600 }}>{d.style_category || "Untitled"}</div>
                      <span style={{ fontSize: 11, fontWeight: 700, padding: "2px 10px", borderRadius: 20, background: ss.bg, border: `1px solid ${ss.border}`, color: ss.text }}>
                        {d.client_approval_status?.replace("_", " ")}
                      </span>
                    </div>
                    <div style={{ color: "#555", fontSize: 13 }}>Artist: {d.artist_id || "—"} · Stencil: {d.stencil_template || "—"}</div>
                    <div style={{ color: "#444", fontSize: 12 }}>Completed: {formatDate(d.completion_date)}</div>
                  </div>
                  <div style={{ display: "flex", gap: 8 }}>
                    <button onClick={() => openEdit(d)} style={{ background: "#111", border: "1px solid #222", color: "#aaa", borderRadius: 6, padding: "5px 12px", cursor: "pointer", fontSize: 12 }}>Edit</button>
                    <button onClick={() => setDeleteConfirm(d.id)} style={{ background: "#EF444418", border: "1px solid #EF444440", color: "#EF4444", borderRadius: 6, padding: "5px 12px", cursor: "pointer", fontSize: 12 }}>Delete</button>
                  </div>
                </div>
              )
            })}
          </div>
        )}
      </div>

      {/* Delete Confirm */}
      {deleteConfirm && (
        <div style={{ position: "fixed", inset: 0, background: "rgba(0,0,0,0.85)", display: "flex", alignItems: "center", justifyContent: "center", zIndex: 1001 }}>
          <div style={{ background: "#0a0a0a", border: "1px solid #111", borderRadius: 12, padding: 32, maxWidth: 400, width: "90%" }}>
            <div style={{ color: "#fff", fontSize: 18, fontWeight: 700, marginBottom: 12 }}>Delete Design?</div>
            <div style={{ color: "#888", fontSize: 14, marginBottom: 24 }}>This action cannot be undone.</div>
            <div style={{ display: "flex", gap: 12 }}>
              <button onClick={() => setDeleteConfirm(null)} style={{ flex: 1, background: "#111", border: "1px solid #222", color: "#888", borderRadius: 8, padding: "10px", cursor: "pointer" }}>Cancel</button>
              <button onClick={() => handleDelete(deleteConfirm)} style={{ flex: 1, background: "#EF4444", border: "none", color: "#fff", borderRadius: 8, padding: "10px", cursor: "pointer", fontWeight: 600 }}>Delete</button>
            </div>
          </div>
        </div>
      )}

      {/* Modal */}
      {modalOpen && (
        <div style={{ position: "fixed", inset: 0, background: "rgba(0,0,0,0.85)", display: "flex", alignItems: "flex-end", justifyContent: "center", zIndex: 1000 }}>
          <div style={{ background: "#0a0a0a", border: "1px solid #111", borderRadius: "16px 16px 0 0", padding: 32, width: "100%", maxWidth: 580, maxHeight: "90vh", overflowY: "auto" }}>
            <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: 24 }}>
              <h2 style={{ color: "#fff", fontSize: 18, fontWeight: 700, margin: 0 }}>{editing ? "Edit Design" : "New Design"}</h2>
              <button onClick={() => setModalOpen(false)} style={{ background: "transparent", border: "none", color: "#555", fontSize: 24, cursor: "pointer" }}>×</button>
            </div>
            {saveError && <div style={{ background: "#D32F2F18", border: "1px solid #D32F2F40", color: "#D32F2F", borderRadius: 6, padding: "8px 12px", marginBottom: 16, fontSize: 13 }}>{saveError}</div>}

            <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 14 }}>
              {[
                { key: "style_category", label: "Style Category *", type: "text", full: false },
                { key: "artist_id", label: "Artist ID", type: "text", full: false },
                { key: "stencil_template", label: "Stencil Template", type: "text", full: false },
                { key: "completion_date", label: "Completion Date", type: "date", full: false },
              ].map((f: any) => (
                <div key={f.key} style={{ gridColumn: f.full ? "1 / -1" : undefined }}>
                  <label style={{ color: "#888", fontSize: 12, display: "block", marginBottom: 4 }}>{f.label}</label>
                  <input type={f.type} value={(form as any)[f.key]} onChange={e => setForm(p => ({ ...p, [f.key]: e.target.value }))}
                    style={{ width: "100%", background: "#030303", border: formErrors[f.key] ? "1px solid #D32F2F" : "1px solid #111", borderRadius: 6, padding: "9px 12px", color: "#fff", fontSize: 14, boxSizing: "border-box" }} />
                  {formErrors[f.key] && <div style={{ color: "#D32F2F", fontSize: 11, marginTop: 3 }}>{formErrors[f.key]}</div>}
                </div>
              ))}
              <div style={{ gridColumn: "1 / -1" }}>
                <label style={{ color: "#888", fontSize: 12, display: "block", marginBottom: 4 }}>Approval Status</label>
                <select value={form.client_approval_status} onChange={e => setForm(p => ({ ...p, client_approval_status: e.target.value }))} style={{ width: "100%", background: "#030303", border: "1px solid #111", borderRadius: 6, padding: "9px 12px", color: "#fff", fontSize: 14 }}>
                  {APPROVAL_STATUSES.map(s => <option key={s} value={s}>{s.replace("_", " ")}</option>)}
                </select>
              </div>
              <div style={{ gridColumn: "1 / -1" }}>
                <label style={{ color: "#888", fontSize: 12, display: "block", marginBottom: 4 }}>Reference Images (URLs, press Enter)</label>
                <div style={{ display: "flex", gap: 8, marginBottom: 8 }}>
                  <input value={refImageInput} onChange={e => setRefImageInput(e.target.value)}
                    onKeyDown={e => { if (e.key === "Enter" && refImageInput.trim()) { setForm(p => ({ ...p, reference_images: [...p.reference_images, refImageInput.trim()] })); setRefImageInput("") } }}
                    placeholder="Paste URL and press Enter"
                    style={{ flex: 1, background: "#030303", border: "1px solid #111", borderRadius: 6, padding: "8px 12px", color: "#fff", fontSize: 13 }} />
                </div>
                <div style={{ display: "flex", flexWrap: "wrap", gap: 6 }}>
                  {form.reference_images.map((url, i) => (
                    <div key={i} style={{ background: "#111", border: "1px solid #222", borderRadius: 6, padding: "4px 10px", display: "flex", alignItems: "center", gap: 6 }}>
                      <span style={{ color: "#888", fontSize: 12, maxWidth: 180, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>{url}</span>
                      <button onClick={() => setForm(p => ({ ...p, reference_images: p.reference_images.filter((_, j) => j !== i) }))} style={{ background: "transparent", border: "none", color: "#EF4444", cursor: "pointer", fontSize: 14 }}>×</button>
                    </div>
                  ))}
                </div>
              </div>
              <div style={{ gridColumn: "1 / -1" }}>
                <label style={{ color: "#888", fontSize: 12, display: "block", marginBottom: 4 }}>Notes</label>
                <textarea value={form.notes} onChange={e => setForm(p => ({ ...p, notes: e.target.value }))} rows={3} style={{ width: "100%", background: "#030303", border: "1px solid #111", borderRadius: 6, padding: "9px 12px", color: "#fff", fontSize: 14, resize: "vertical", boxSizing: "border-box" }} />
              </div>
            </div>

            <div style={{ display: "flex", gap: 12, marginTop: 24 }}>
              <button onClick={() => setModalOpen(false)} style={{ flex: 1, background: "#111", border: "1px solid #222", color: "#888", borderRadius: 8, padding: "12px", cursor: "pointer" }}>Cancel</button>
              <button onClick={handleSave} disabled={saving} style={{ flex: 2, background: saving ? "#555" : "#D32F2F", border: "none", color: "#fff", borderRadius: 8, padding: "12px", cursor: saving ? "not-allowed" : "pointer", fontWeight: 600 }}>
                {saving ? "Saving…" : "Save Design"}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  )
}