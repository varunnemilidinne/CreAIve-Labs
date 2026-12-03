"use client"

import { useEffect, useState } from "react"
import { useRouter } from "next/navigation"
import { supabase } from "@/lib/supabase"

interface Design {
  id: string
  tenant_id: string
  image_url?: string
  style_category?: string
  complexity_level?: string
  estimated_duration?: number
  artist_id?: string
  is_custom?: boolean
  client_request_count?: number
  title?: string
  description?: string
  status?: string
  created_at?: string
  tags?: string
}

const COMPLEXITIES = ["Simple", "Moderate", "Complex", "Hyper-Realistic"]
const STYLES = ["Traditional", "Neo-Traditional", "Realism", "Watercolor", "Geometric", "Tribal", "Japanese", "Blackwork", "Minimalist", "Other"]
const STATUSES = ["active", "archived", "draft"]

const statusColor: Record<string, string> = {
  active: "#10b981",
  archived: "#555",
  draft: "#f59e0b",
}

const emptyForm = {
  title: "",
  image_url: "",
  style_category: "",
  complexity_level: "",
  estimated_duration: "",
  artist_id: "",
  is_custom: false,
  client_request_count: 0,
  description: "",
  status: "active",
  tags: "",
}

export default function DesignPortfolioPage() {
  const router = useRouter()
  const [tenantId, setTenantId] = useState<string | null>(null)
  const [brandName, setBrandName] = useState("")
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState("")
  const [designs, setDesigns] = useState<Design[]>([])
  const [search, setSearch] = useState("")
  const [sortBy, setSortBy] = useState("created_at")
  const [showModal, setShowModal] = useState(false)
  const [editingId, setEditingId] = useState<string | null>(null)
  const [form, setForm] = useState({ ...emptyForm })
  const [formErrors, setFormErrors] = useState<Record<string, string>>({})
  const [saving, setSaving] = useState(false)
  const [deleteConfirm, setDeleteConfirm] = useState<string | null>(null)

  useEffect(() => {
    const init = async () => {
      const { data: { user } } = await supabase.auth.getUser()
      if (!user) { router.push("/login"); return }
      const { data: profile } = await supabase.from("profiles").select("tenant_id").eq("id", user.id).single()
      if (!profile?.tenant_id) { setError("No tenant"); setLoading(false); return }
      setTenantId(profile.tenant_id)
      const { data: settings } = await supabase.from("tenant_settings").select("dashboard_config").eq("tenant_id", profile.tenant_id).single()
      if (settings?.dashboard_config?.brandName) setBrandName(settings.dashboard_config.brandName)
      await loadDesigns(profile.tenant_id)
      setLoading(false)
    }
    init()
  }, [router])

  const loadDesigns = async (tid: string) => {
    const { data, error: err } = await supabase
      .from("designs")
      .select("*")
      .eq("tenant_id", tid)
      .order(sortBy, { ascending: false })
    if (err) setError(err.message)
    else setDesigns(data || [])
  }

  const filtered = designs.filter(d =>
    !search || d.title?.toLowerCase().includes(search.toLowerCase()) ||
    d.style_category?.toLowerCase().includes(search.toLowerCase()) ||
    d.tags?.toLowerCase().includes(search.toLowerCase())
  )

  const totalDesigns = designs.length
  const customDesigns = designs.filter(d => d.is_custom).length
  const avgRequests = designs.length ? (designs.reduce((s, d) => s + (d.client_request_count || 0), 0) / designs.length).toFixed(1) : "0"

  const openCreate = () => {
    setEditingId(null)
    setForm({ ...emptyForm })
    setFormErrors({})
    setShowModal(true)
  }

  const openEdit = (d: Design) => {
    setEditingId(d.id)
    setForm({
      title: d.title || "",
      image_url: d.image_url || "",
      style_category: d.style_category || "",
      complexity_level: d.complexity_level || "",
      estimated_duration: d.estimated_duration?.toString() || "",
      artist_id: d.artist_id || "",
      is_custom: d.is_custom || false,
      client_request_count: d.client_request_count || 0,
      description: d.description || "",
      status: d.status || "active",
      tags: d.tags || "",
    })
    setFormErrors({})
    setShowModal(true)
  }

  const validate = () => {
    const errs: Record<string, string> = {}
    if (!form.title.trim()) errs.title = "Title required"
    if (!form.style_category) errs.style_category = "Style required"
    setFormErrors(errs)
    return Object.keys(errs).length === 0
  }

  const handleSave = async () => {
    if (!validate() || !tenantId) return
    setSaving(true)
    const payload = {
      tenant_id: tenantId,
      title: form.title.trim(),
      image_url: form.image_url.trim(),
      style_category: form.style_category,
      complexity_level: form.complexity_level,
      estimated_duration: form.estimated_duration ? Number(form.estimated_duration) : null,
      artist_id: form.artist_id.trim() || null,
      is_custom: form.is_custom,
      client_request_count: Number(form.client_request_count),
      description: form.description.trim(),
      status: form.status,
      tags: form.tags.trim(),
    }
    if (editingId) {
      const { error: err } = await supabase.from("designs").update(payload).eq("id", editingId).eq("tenant_id", tenantId)
      if (err) { setFormErrors({ _: err.message }); setSaving(false); return }
    } else {
      const { error: err } = await supabase.from("designs").insert([payload])
      if (err) { setFormErrors({ _: err.message }); setSaving(false); return }
    }
    await loadDesigns(tenantId)
    setShowModal(false)
    setSaving(false)
  }

  const handleDelete = async (id: string) => {
    if (!tenantId) return
    await supabase.from("designs").delete().eq("id", id).eq("tenant_id", tenantId)
    setDeleteConfirm(null)
    await loadDesigns(tenantId)
  }

  const exportCSV = () => {
    const rows = [["Title", "Style", "Complexity", "Duration (min)", "Custom", "Requests", "Status", "Created"]]
    filtered.forEach(d => rows.push([
      d.title || "", d.style_category || "", d.complexity_level || "",
      d.estimated_duration?.toString() || "", d.is_custom ? "Yes" : "No",
      d.client_request_count?.toString() || "0", d.status || "",
      d.created_at ? new Date(d.created_at).toLocaleDateString("en-US", { month: "short", day: "numeric", year: "numeric" }) : ""
    ]))
    const csv = rows.map(r => r.map(c => `"${c}"`).join(",")).join("\n")
    const a = document.createElement("a"); a.href = "data:text/csv," + encodeURIComponent(csv); a.download = "designs.csv"; a.click()
  }

  const formatDate = (iso?: string) => iso ? new Date(iso).toLocaleDateString("en-US", { month: "short", day: "numeric", year: "numeric" }) : "—"

  if (loading) return (
    <div style={{ background: "#030303", minHeight: "100vh", display: "flex", alignItems: "center", justifyContent: "center" }}>
      <div style={{ color: "#555" }}>Loading portfolio...</div>
    </div>
  )

  return (
    <div style={{ background: "#030303", minHeight: "100vh", color: "#fff", fontFamily: "system-ui, sans-serif" }}>
      <div style={{ maxWidth: 1100, margin: "0 auto", padding: "32px 24px" }}>

        <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", marginBottom: 28 }}>
          <div>
            <h1 style={{ fontSize: 24, fontWeight: 700, margin: 0 }}>Design Portfolio</h1>
            <p style={{ color: "#555", fontSize: 13, marginTop: 4 }}>{brandName || "TATI"} — Design Library</p>
          </div>
          <div style={{ display: "flex", gap: 10 }}>
            <button onClick={exportCSV} style={{ background: "#0a0a0a", border: "1px solid #222", color: "#888", borderRadius: 8, padding: "10px 16px", cursor: "pointer", fontSize: 13 }}>Export CSV</button>
            <button onClick={openCreate} style={{ background: "#fff", color: "#000", border: "none", borderRadius: 8, padding: "10px 20px", cursor: "pointer", fontWeight: 700, fontSize: 14 }}>+ Add Design</button>
          </div>
        </div>

        {error && <div style={{ background: "#ef444422", border: "1px solid #ef444440", borderRadius: 8, padding: "12px 16px", color: "#ef4444", marginBottom: 16 }}>{error}</div>}

        {/* Stats */}
        <div style={{ display: "grid", gridTemplateColumns: "repeat(3, 1fr)", gap: 12, marginBottom: 24 }}>
          {[
            { label: "Total Designs", value: totalDesigns.toString(), icon: "🎨" },
            { label: "Custom Designs", value: customDesigns.toString(), icon: "✏️" },
            { label: "Avg Requests", value: avgRequests, icon: "🔥" },
          ].map(s => (
            <div key={s.label} style={{ background: "#0a0a0a", border: "1px solid #111", borderRadius: 10, padding: "16px 20px" }}>
              <div style={{ fontSize: 24, marginBottom: 4 }}>{s.icon}</div>
              <div style={{ fontSize: 24, fontWeight: 700, color: "#fff" }}>{s.value}</div>
              <div style={{ fontSize: 12, color: "#555" }}>{s.label}</div>
            </div>
          ))}
        </div>

        {/* Search & Sort */}
        <div style={{ display: "flex", gap: 10, marginBottom: 20 }}>
          <input
            type="text"
            placeholder="Search designs..."
            value={search}
            onChange={e => setSearch(e.target.value)}
            style={{ flex: 1, background: "#0a0a0a", border: "1px solid #222", borderRadius: 8, padding: "10px 14px", color: "#fff", fontSize: 14 }}
          />
          <select
            value={sortBy}
            onChange={e => { setSortBy(e.target.value); if (tenantId) loadDesigns(tenantId) }}
            style={{ background: "#0a0a0a", border: "1px solid #222", borderRadius: 8, padding: "10px 14px", color: "#ccc", fontSize: 14 }}
          >
            <option value="created_at">Newest</option>
            <option value="client_request_count">Most Requested</option>
            <option value="title">Title A-Z</option>
          </select>
        </div>

        {/* Design list */}
        {filtered.length === 0 ? (
          <div style={{ textAlign: "center", padding: "60px 0", background: "#0a0a0a", borderRadius: 12, border: "1px solid #111" }}>
            <div style={{ fontSize: 48, marginBottom: 12 }}>🎨</div>
            <div style={{ color: "#555", fontSize: 16, marginBottom: 8 }}>No designs in portfolio</div>
            <div style={{ color: "#333", fontSize: 13, marginBottom: 16 }}>Add your first design to showcase your work</div>
            <button onClick={openCreate} style={{ background: "#fff", color: "#000", border: "none", borderRadius: 8, padding: "10px 20px", cursor: "pointer", fontWeight: 700 }}>Add Design</button>
          </div>
        ) : (
          <div style={{ display: "flex", flexDirection: "column", gap: 6 }}>
            {filtered.map(d => (
              <div key={d.id} style={{ background: "#0a0a0a", border: "1px solid #111", borderRadius: 10, padding: "16px 20px", display: "flex", alignItems: "center", gap: 16 }}>
                <div style={{
                  width: 52, height: 52, borderRadius: 8, background: "#111",
                  backgroundImage: d.image_url ? `url(${d.image_url})` : undefined,
                  backgroundSize: "cover", backgroundPosition: "center",
                  display: d.image_url ? undefined : "flex", alignItems: "center", justifyContent: "center",
                  fontSize: 22, flexShrink: 0
                }}>
                  {!d.image_url && "🎨"}
                </div>
                <div style={{ flex: 1, minWidth: 0 }}>
                  <div style={{ display: "flex", alignItems: "center", gap: 8, flexWrap: "wrap" }}>
                    <span style={{ fontWeight: 600, color: "#fff", fontSize: 15 }}>{d.title}</span>
                    {d.is_custom && <span style={{ fontSize: 11, padding: "2px 7px", borderRadius: 4, background: "#8b5cf622", color: "#8b5cf6" }}>Custom</span>}
                    <span style={{ fontSize: 11, padding: "2px 7px", borderRadius: 4, background: (statusColor[d.status || "active"]) + "22", color: statusColor[d.status || "active"] }}>
                      {d.status || "active"}
                    </span>
                  </div>
                  <div style={{ color: "#555", fontSize: 13, marginTop: 3 }}>
                    {d.style_category} · {d.complexity_level || "—"} · {d.estimated_duration ? `${d.estimated_duration} min` : "—"}
                  </div>
                </div>
                <div style={{ textAlign: "right", minWidth: 80 }}>
                  <div style={{ color: "#f59e0b", fontSize: 14, fontWeight: 600 }}>{d.client_request_count || 0} requests</div>
                  <div style={{ color: "#444", fontSize: 12 }}>{formatDate(d.created_at)}</div>
                </div>
                <div style={{ display: "flex", gap: 6 }}>
                  <button onClick={() => openEdit(d)} style={{ background: "#1a1a1a", border: "1px solid #333", color: "#ccc", borderRadius: 6, padding: "6px 12px", cursor: "pointer", fontSize: 13 }}>Edit</button>
                  <button onClick={() => setDeleteConfirm(d.id)} style={{ background: "#ef444422", border: "1px solid #ef444440", color: "#ef4444", borderRadius: 6, padding: "6px 12px", cursor: "pointer", fontSize: 13 }}>Delete</button>
                </div>
              </div>
            ))}
          </div>
        )}
      </div>

      {/* Delete Confirm */}
      {deleteConfirm && (
        <div style={{ position: "fixed", inset: 0, background: "rgba(0,0,0,0.85)", display: "flex", alignItems: "center", justifyContent: "center", zIndex: 1000 }}>
          <div style={{ background: "#0a0a0a", border: "1px solid #222", borderRadius: 16, padding: 32, maxWidth: 400, width: "90%" }}>
            <h3 style={{ fontSize: 18, fontWeight: 700, margin: "0 0 12px 0" }}>Delete Design?</h3>
            <p style={{ color: "#888", fontSize: 14, marginBottom: 24 }}>This action cannot be undone.</p>
            <div style={{ display: "flex", gap: 10 }}>
              <button onClick={() => handleDelete(deleteConfirm)} style={{ flex: 1, background: "#ef4444", color: "#fff", border: "none", borderRadius: 8, padding: "12px", cursor: "pointer", fontWeight: 700 }}>Delete</button>
              <button onClick={() => setDeleteConfirm(null)} style={{ flex: 1, background: "#111", color: "#888", border: "1px solid #222", borderRadius: 8, padding: "12px", cursor: "pointer" }}>Cancel</button>
            </div>
          </div>
        </div>
      )}

      {/* Create/Edit Modal */}
      {showModal && (
        <div style={{ position: "fixed", inset: 0, background: "rgba(0,0,0,0.85)", display: "flex", alignItems: "flex-end", justifyContent: "center", zIndex: 1000 }}>
          <div style={{ background: "#0a0a0a", border: "1px solid #222", borderTopLeftRadius: 20, borderTopRightRadius: 20, padding: 32, width: "100%", maxWidth: 640, maxHeight: "90vh", overflowY: "auto" }}>
            <h2 style={{ fontSize: 18, fontWeight: 700, margin: "0 0 24px 0" }}>{editingId ? "Edit Design" : "Add Design"}</h2>
            {formErrors._ && <div style={{ background: "#ef444422", borderRadius: 8, padding: "10px 14px", color: "#ef4444", marginBottom: 16, fontSize: 13 }}>{formErrors._}</div>}

            <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 14 }}>
              {[
                { key: "title", label: "Title *", type: "text", full: true },
                { key: "image_url", label: "Image URL", type: "text", full: true },
                { key: "estimated_duration", label: "Est. Duration (min)", type: "number" },
                { key: "artist_id", label: "Artist ID", type: "text" },
                { key: "client_request_count", label: "Request Count", type: "number" },
              ].map(f => (
                <div key={f.key} style={{ gridColumn: f.full ? "1/-1" : undefined }}>
                  <label style={{ display: "block", fontSize: 12, color: "#888", marginBottom: 5 }}>{f.label}</label>
                  <input
                    type={f.type}
                    value={(form as any)[f.key]}
                    onChange={e => setForm(ff => ({ ...ff, [f.key]: e.target.value }))}
                    style={{ width: "100%", background: "#111", border: `1px solid ${formErrors[f.key] ? "#ef4444" : "#222"}`, borderRadius: 8, padding: "10px 12px", color: "#fff", fontSize: 14, boxSizing: "border-box" }}
                  />
                  {formErrors[f.key] && <div style={{ color: "#ef4444", fontSize: 11, marginTop: 3 }}>{formErrors[f.key]}</div>}
                </div>
              ))}

              <div>
                <label style={{ display: "block", fontSize: 12, color: "#888", marginBottom: 5 }}>Style Category *</label>
                <select value={form.style_category} onChange={e => setForm(f => ({ ...f, style_category: e.target.value }))}
                  style={{ width: "100%", background: "#111", border: `1px solid ${formErrors.style_category ? "#ef4444" : "#222"}`, borderRadius: 8, padding: "10px 12px", color: "#fff", fontSize: 14 }}>
                  <option value="">Select style</option>
                  {STYLES.map(s => <option key={s} value={s}>{s}</option>)}
                </select>
                {formErrors.style_category && <div style={{ color: "#ef4444", fontSize: 11, marginTop: 3 }}>{formErrors.style_category}</div>}
              </div>

              <div>
                <label style={{ display: "block", fontSize: 12, color: "#888", marginBottom: 5 }}>Complexity</label>
                <select value={form.complexity_level} onChange={e => setForm(f => ({ ...f, complexity_level: e.target.value }))}
                  style={{ width: "100%", background: "#111", border: "1px solid #222", borderRadius: 8, padding: "10px 12px", color: "#fff", fontSize: 14 }}>
                  <option value="">Select complexity</option>
                  {COMPLEXITIES.map(c => <option key={c} value={c}>{c}</option>)}
                </select>
              </div>

              <div>
                <label style={{ display: "block", fontSize: 12, color: "#888", marginBottom: 5 }}>Status</label>
                <select value={form.status} onChange={e => setForm(f => ({ ...f, status: e.target.value }))}
                  style={{ width: "100%", background: "#111", border: "1px solid #222", borderRadius: 8, padding: "10px 12px", color: "#fff", fontSize: 14 }}>
                  {STATUSES.map(s => <option key={s} value={s}>{s}</option>)}
                </select>
              </div>

              <div style={{ display: "flex", alignItems: "center", gap: 10 }}>
                <input type="checkbox" id="is_custom" checked={form.is_custom} onChange={e => setForm(f => ({ ...f, is_custom: e.target.checked }))} />
                <label htmlFor="is_custom" style={{ fontSize: 14, color: "#ccc" }}>Custom Design</label>
              </div>

              <div style={{ gridColumn: "1/-1" }}>
                <label style={{ display: "block", fontSize: 12, color: "#888", marginBottom: 5 }}>Tags (comma-separated)</label>
                <input type="text" value={form.tags} onChange={e => setForm(f => ({ ...f, tags: e.target.value }))}
                  style={{ width: "100%", background: "#111", border: "1px solid #222", borderRadius: 8, padding: "10px 12px", color: "#fff", fontSize: 14, boxSizing: "border-box" }} />
              </div>

              <div style={{ gridColumn: "1/-1" }}>
                <label style={{ display: "block", fontSize: 12, color: "#888", marginBottom: 5 }}>Description</label>
                <textarea value={form.description} onChange={e => setForm(f => ({ ...f, description: e.target.value }))} rows={3}
                  style={{ width: "100%", background: "#111", border: "1px solid #222", borderRadius: 8, padding: "10px 12px", color: "#fff", fontSize: 14, resize: "vertical", boxSizing: "border-box" }} />
              </div>
            </div>

            <div style={{ display: "flex", gap: 10, marginTop: 24 }}>
              <button onClick={handleSave} disabled={saving} style={{ flex: 1, background: saving ? "#333" : "#fff", color: "#000", border: "none", borderRadius: 8, padding: "12px", cursor: saving ? "not-allowed" : "pointer", fontWeight: 700 }}>
                {saving ? "Saving..." : editingId ? "Update" : "Create"}
              </button>
              <button onClick={() => setShowModal(false)} style={{ flex: 1, background: "#111", color: "#888", border: "1px solid #222", borderRadius: 8, padding: "12px", cursor: "pointer" }}>Cancel</button>
            </div>
          </div>
        </div>
      )}
    </div>
  )
}