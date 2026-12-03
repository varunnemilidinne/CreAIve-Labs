"use client"

import { useEffect, useState } from "react"
import { supabase } from "@/lib/supabase"

interface Project {
  id: string; user_id: string; title: string; client_name: string; client_phone: string
  service_type: string; status: string; scheduled_date: string; notes: string; crew_id: string | null; created_at: string
}
interface CrewMember { id: string; name: string; email: string }

const statusColor: Record<string, string> = { scheduled: "#4a9edd", in_progress: "#e07030", completed: "#50c8a0", cancelled: "#555" }
const serviceLabel: Record<string, string> = { lawn_mowing: "Mowing", landscaping: "Landscaping", irrigation: "Irrigation", cleanup: "Cleanup", other: "Other" }
const inputStyle = { background: "#111", border: "1px solid #222", borderRadius: 8, padding: "10px 12px", color: "#fff", fontSize: 14, width: "100%", outline: "none" } as const
const blank = { title: "", client_name: "", client_phone: "", service_type: "lawn_mowing", status: "scheduled", scheduled_date: "", scheduled_time: "", address: "", notes: "", crew_id: "" }

export default function LandscapingProjects() {
  const [projects, setProjects] = useState<Project[]>([])
  const [crew, setCrew] = useState<CrewMember[]>([])
  const [userId, setUserId] = useState("")
  const [showForm, setShowForm] = useState(false)
  const [editing, setEditing] = useState<Project | null>(null)
  const [filter, setFilter] = useState("all")
  const [form, setForm] = useState(blank)
  const [error, setError] = useState("")
  const [loading, setLoading] = useState(true)

  useEffect(() => {
    supabase.auth.getSession().then(async ({ data: { session } }) => {
      if (!session) return
      setUserId(session.user.id)
      const tok = session.access_token
      const [proj, r1, r2] = await Promise.all([
        supabase.from("landscaping_projects").select("*").eq("user_id", session.user.id).order("scheduled_date", { ascending: true }),
        fetch("/api/crew?role=landscaping_crew", { headers: { authorization: `Bearer ${tok}` } }).then(r => r.json()),
        fetch("/api/crew?role=landscaping_staff", { headers: { authorization: `Bearer ${tok}` } }).then(r => r.json()),
      ])
      setProjects(proj.data ?? [])
      setCrew([...(r1.crew ?? []), ...(r2.crew ?? [])])
      setLoading(false)
    })
  }, [])

  function openEdit(p: Project) {
    setEditing(p)
    setForm({ title: p.title, client_name: p.client_name, client_phone: p.client_phone ?? "", service_type: p.service_type, status: p.status, scheduled_date: p.scheduled_date ?? "", scheduled_time: (p as any).scheduled_time ?? "", address: (p as any).address ?? "", notes: p.notes ?? "", crew_id: (p as any).crew_member_id ?? p.crew_id ?? "" })
    setShowForm(true)
  }

  function openAdd() { setEditing(null); setForm(blank); setShowForm(true) }

  async function saveProject(e: React.FormEvent) {
    e.preventDefault(); setError("")
    const isNew = !editing
    const payload = { ...form, crew_member_id: form.crew_id || null, crew_id: form.crew_id || null }
    if (editing) {
      const { error } = await supabase.from("landscaping_projects").update(payload).eq("id", editing.id)
      if (error) { setError(error.message); return }
      setProjects(prev => prev.map(p => p.id === editing.id ? { ...p, ...payload } : p))
    } else {
      const { data: { user } } = await supabase.auth.getUser()
      if (!user) { setError("Not logged in"); return }
      const { data, error } = await supabase.from("landscaping_projects").insert([{ ...payload, user_id: user.id }]).select().single()
      if (error) { setError(error.message); return }
      if (data) setProjects(prev => [...prev, data])
    }
    // Notify assigned crew member
    if (payload.crew_member_id) {
      fetch("/api/push/notify", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          userId: payload.crew_member_id,
          title: isNew ? "New Job Assigned" : "Job Updated",
          body: `${payload.title} — ${payload.scheduled_date}`,
          tag: "landscaping-job",
        }),
      }).catch(() => {})
    }
    setShowForm(false); setEditing(null)
  }

  async function updateStatus(id: string, status: string) {
    await supabase.from("landscaping_projects").update({ status }).eq("id", id)
    setProjects(prev => prev.map(p => p.id === id ? { ...p, status } : p))
  }

  async function deleteProject(id: string) {
    if (!confirm("Delete this project? This cannot be undone.")) return
    await supabase.from("landscaping_projects").delete().eq("id", id)
    setProjects(prev => prev.filter(p => p.id !== id))
  }

  const filtered = filter === "all" ? projects : projects.filter(p => p.status === filter)
  const crewMap = Object.fromEntries(crew.map(c => [c.id, c.name]))

  return (
    <div style={{ padding: 32 }}>
      <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: 28 }}>
        <div>
          <h1 style={{ fontSize: 24, fontWeight: 800, marginBottom: 4 }}>Projects</h1>
          <p style={{ color: "#555", fontSize: 14 }}>All your landscaping jobs</p>
        </div>
        <button onClick={openAdd} style={{ background: "#1a3a1a", border: "none", borderRadius: 10, padding: "10px 20px", color: "#fff", fontSize: 14, fontWeight: 700, cursor: "pointer" }}>+ New Project</button>
      </div>

      {showForm && (
        <div style={{ background: "#0a0a0a", border: "1px solid #1a3a1a", borderRadius: 14, padding: 24, marginBottom: 24 }}>
          <h3 style={{ fontSize: 15, fontWeight: 700, marginBottom: 18 }}>{editing ? "Edit Project" : "New Project"}</h3>
          {error && <div style={{ background: "#e0555520", border: "1px solid #e05555", borderRadius: 8, padding: "8px 12px", color: "#e05555", fontSize: 13, marginBottom: 14 }}>{error}</div>}
          <form onSubmit={saveProject} style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 14 }}>
            {[
              { label: "Job Title", key: "title", type: "text", required: true },
              { label: "Client Name", key: "client_name", type: "text", required: true },
              { label: "Client Phone", key: "client_phone", type: "text", required: false },
            ].map(({ label, key, type, required }) => (
              <div key={key} style={{ display: "flex", flexDirection: "column", gap: 6 }}>
                <label style={{ color: "#888", fontSize: 12, fontWeight: 600 }}>{label}</label>
                <input required={required} type={type} style={inputStyle} value={(form as any)[key]}
                  onChange={e => setForm(p => ({ ...p, [key]: e.target.value }))} />
              </div>
            ))}
            <div style={{ display: "flex", flexDirection: "column", gap: 6 }}>
              <label style={{ color: "#888", fontSize: 12, fontWeight: 600 }}>Scheduled Date</label>
              <input type="date" style={inputStyle} value={form.scheduled_date}
                onChange={e => setForm(p => ({ ...p, scheduled_date: e.target.value }))} />
            </div>
            <div style={{ display: "flex", flexDirection: "column", gap: 6 }}>
              <label style={{ color: "#888", fontSize: 12, fontWeight: 600 }}>Booking Time</label>
              <input type="time" style={inputStyle} value={form.scheduled_time}
                onChange={e => setForm(p => ({ ...p, scheduled_time: e.target.value }))} />
            </div>
            <div style={{ display: "flex", flexDirection: "column", gap: 6 }}>
              <label style={{ color: "#888", fontSize: 12, fontWeight: 600 }}>Service Type</label>
              <select style={{ ...inputStyle }} value={form.service_type} onChange={e => setForm(p => ({ ...p, service_type: e.target.value }))}>
                <option value="lawn_mowing">Lawn Mowing</option>
                <option value="landscaping">Landscaping</option>
                <option value="irrigation">Irrigation</option>
                <option value="cleanup">Cleanup</option>
                <option value="other">Other</option>
              </select>
            </div>
            <div style={{ display: "flex", flexDirection: "column", gap: 6 }}>
              <label style={{ color: "#888", fontSize: 12, fontWeight: 600 }}>Status</label>
              <select style={{ ...inputStyle }} value={form.status} onChange={e => setForm(p => ({ ...p, status: e.target.value }))}>
                <option value="scheduled">Scheduled</option>
                <option value="in_progress">In Progress</option>
                <option value="completed">Completed</option>
                <option value="cancelled">Cancelled</option>
              </select>
            </div>
            <div style={{ display: "flex", flexDirection: "column", gap: 6 }}>
              <label style={{ color: "#888", fontSize: 12, fontWeight: 600 }}>Assign Crew Member</label>
              <select style={{ ...inputStyle }} value={form.crew_id} onChange={e => setForm(p => ({ ...p, crew_id: e.target.value }))}>
                <option value="">— Unassigned —</option>
                {crew.map(c => <option key={c.id} value={c.id}>{c.name}</option>)}
              </select>
            </div>
            <div style={{ gridColumn: "1 / -1", display: "flex", flexDirection: "column", gap: 6 }}>
              <label style={{ color: "#888", fontSize: 12, fontWeight: 600 }}>Notes</label>
              <input style={inputStyle} value={form.notes} onChange={e => setForm(p => ({ ...p, notes: e.target.value }))} />
            </div>
            <div style={{ display: "flex", flexDirection: "column", gap: 6 }}>
              <label style={{ color: "#888", fontSize: 12, fontWeight: 600 }}>Address</label>
              <input type="text" style={inputStyle} placeholder="123 Main St, City" value={(form as any).address ?? ""}
                onChange={e => setForm(p => ({ ...p, address: e.target.value }))} />
            </div>
            <div style={{ gridColumn: "1 / -1", display: "flex", gap: 10 }}>
              <button type="submit" style={{ background: "#1a3a1a", border: "none", borderRadius: 8, padding: "10px 20px", color: "#fff", fontSize: 14, fontWeight: 700, cursor: "pointer" }}>{editing ? "Save Changes" : "Create Project"}</button>
              <button type="button" onClick={() => { setShowForm(false); setEditing(null) }} style={{ background: "#111", border: "1px solid #222", borderRadius: 8, padding: "10px 20px", color: "#888", fontSize: 14, cursor: "pointer" }}>Cancel</button>
            </div>
          </form>
        </div>
      )}

      <div style={{ display: "flex", gap: 8, marginBottom: 20 }}>
        {["all", "scheduled", "in_progress", "completed"].map(f => (
          <button key={f} onClick={() => setFilter(f)} style={{
            padding: "6px 14px", borderRadius: 8, border: "1px solid",
            borderColor: filter === f ? "#1a3a1a" : "#1a1a1a",
            background: filter === f ? "#1a3a1a" : "transparent",
            color: filter === f ? "#fff" : "#666",
            fontSize: 12, fontWeight: 600, cursor: "pointer", textTransform: "capitalize"
          }}>{f.replace("_", " ")}</button>
        ))}
      </div>

      {loading && <p style={{ color: "#555", fontSize: 14 }}>Loading...</p>}
      {!loading && filtered.length === 0 && (
        <div style={{ background: "#0a0a0a", border: "1px solid #111", borderRadius: 14, padding: 40, textAlign: "center" }}>
          <p style={{ color: "#555", fontSize: 14 }}>No projects found. Add one above.</p>
        </div>
      )}

      <div style={{ display: "flex", flexDirection: "column", gap: 10 }}>
        {filtered.map(p => (
          <div key={p.id} style={{ background: "#0a0a0a", border: "1px solid #111", borderRadius: 12, padding: 20, display: "flex", justifyContent: "space-between", alignItems: "center" }}>
            <div style={{ flex: 1 }}>
              <div style={{ display: "flex", alignItems: "center", gap: 10, marginBottom: 6 }}>
                <span style={{ fontSize: 15, fontWeight: 700, color: "#fff" }}>{p.title}</span>
                <span style={{ background: (statusColor[p.status] ?? "#555") + "22", color: statusColor[p.status] ?? "#888", padding: "2px 10px", borderRadius: 20, fontSize: 11, fontWeight: 700, textTransform: "capitalize" }}>{p.status.replace("_", " ")}</span>
                <span style={{ color: "#555", fontSize: 12 }}>{serviceLabel[p.service_type] ?? p.service_type}</span>
              </div>
              <div style={{ color: "#666", fontSize: 13 }}>{p.client_name} {p.client_phone && `· ${p.client_phone}`}</div>
              {p.scheduled_date && <div style={{ color: "#666", fontSize: 13, marginTop: 2 }}>{p.scheduled_date}{(p as any).scheduled_time ? ` at ${(p as any).scheduled_time.slice(0, 5)}` : ""}</div>}
              {(p as any).address && <div style={{ color: "#666", fontSize: 13, marginTop: 2 }}>{(p as any).address}</div>}
              {p.crew_id && <div style={{ color: "#50c8a0", fontSize: 12, marginTop: 2 }}>{crewMap[p.crew_id] ?? "Assigned"}</div>}
              {p.notes && <div style={{ color: "#555", fontSize: 12, marginTop: 4 }}>{p.notes}</div>}
            </div>
            <div style={{ display: "flex", gap: 6, marginLeft: 20, flexWrap: "wrap", justifyContent: "flex-end" }}>
              {p.status === "scheduled" && <button onClick={() => updateStatus(p.id, "in_progress")} style={{ background: "#e0703022", border: "1px solid #e07030", borderRadius: 7, padding: "5px 10px", color: "#e07030", fontSize: 11, fontWeight: 700, cursor: "pointer" }}>Start</button>}
              {p.status === "in_progress" && <button onClick={() => updateStatus(p.id, "completed")} style={{ background: "#50c8a022", border: "1px solid #50c8a0", borderRadius: 7, padding: "5px 10px", color: "#50c8a0", fontSize: 11, fontWeight: 700, cursor: "pointer" }}>Complete</button>}
              {p.status === "completed" && p.client_phone && (
                <button onClick={async () => {
                  await fetch("/api/notify/ready", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ phone: p.client_phone, customerName: p.client_name, businessName: "LawnAI", businessType: "landscaping" }) })
                  alert(`Notified ${p.client_name}!`)
                }} style={{ background: "#50c8a022", border: "1px solid #50c8a0", borderRadius: 7, padding: "5px 10px", color: "#50c8a0", fontSize: 11, fontWeight: 700, cursor: "pointer" }}>Notify</button>
              )}
              <button onClick={() => openEdit(p)} style={{ background: "#4a9edd22", border: "1px solid #4a9edd", borderRadius: 7, padding: "5px 10px", color: "#4a9edd", fontSize: 11, fontWeight: 700, cursor: "pointer" }}>Edit</button>
              <button onClick={() => deleteProject(p.id)} style={{ background: "#55555515", border: "1px solid #333", borderRadius: 7, padding: "5px 10px", color: "#555", fontSize: 11, cursor: "pointer" }}>Delete</button>
            </div>
          </div>
        ))}
      </div>
    </div>
  )
}
