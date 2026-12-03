"use client"

import { useEffect, useState } from "react"
import { supabase } from "@/lib/supabase"
import { UserSquare, Plus, Phone, Mail, Edit2, Trash2, X, Loader2 } from "lucide-react"

const COLOR = "#FF6B00"

interface Staff {
  id: string
  name: string
  role: string
  phone: string
  email: string
  hire_date: string
  status: string
  notes: string
}

const BLANK: Omit<Staff,"id"> = { name:"", role:"", phone:"", email:"", hire_date:"", status:"active", notes:"" }

function fmt(d: string) {
  if (!d) return ""
  const [y,m,day] = d.split("-").map(Number)
  return new Date(y,m-1,day).toLocaleDateString("en-US",{ month:"short", day:"numeric", year:"numeric" })
}

export default function StaffPage() {
  const [staff, setStaff] = useState<Staff[]>([])
  const [tenantId, setTenantId] = useState("")
  const [loading, setLoading] = useState(true)
  const [saving, setSaving] = useState(false)
  const [showModal, setShowModal] = useState(false)
  const [editing, setEditing] = useState<Staff | null>(null)
  const [form, setForm] = useState<Omit<Staff,"id">>(BLANK)
  const [error, setError] = useState("")
  const [filter, setFilter] = useState<"all"|"active"|"inactive">("all")

  useEffect(() => {
    supabase.auth.getUser().then(async ({ data }) => {
      if (!data.user) return
      const { data: prof } = await supabase.from("profiles").select("tenant_id").eq("id", data.user.id).single()
      if (!prof?.tenant_id) { setLoading(false); return }
      setTenantId(prof.tenant_id)
      load(prof.tenant_id)
    })
  }, [])

  async function load(tid: string) {
    setLoading(true)
    const { data } = await supabase.from("indiabazar_staff").select("*").eq("tenant_id", tid).order("name")
    setStaff(data ?? [])
    setLoading(false)
  }

  function openAdd() { setEditing(null); setForm(BLANK); setError(""); setShowModal(true) }
  function openEdit(s: Staff) { setEditing(s); setForm({ name:s.name, role:s.role, phone:s.phone, email:s.email, hire_date:s.hire_date, status:s.status, notes:s.notes }); setError(""); setShowModal(true) }

  async function save() {
    if (!form.name.trim()) { setError("Name is required"); return }
    setSaving(true); setError("")
    if (editing) {
      const { error: err } = await supabase.from("indiabazar_staff").update({ ...form }).eq("id", editing.id).eq("tenant_id", tenantId)
      if (err) { setError(err.message); setSaving(false); return }
      setStaff(prev => prev.map(s => s.id === editing.id ? { ...s, ...form } : s))
    } else {
      const { data, error: err } = await supabase.from("indiabazar_staff").insert({ ...form, tenant_id: tenantId }).select().single()
      if (err) { setError(err.message); setSaving(false); return }
      if (data) setStaff(prev => [...prev, data])
    }
    setSaving(false); setShowModal(false)
  }

  async function del(id: string) {
    if (!confirm("Remove this staff member?")) return
    await supabase.from("indiabazar_staff").delete().eq("id", id).eq("tenant_id", tenantId)
    setStaff(prev => prev.filter(s => s.id !== id))
  }

  const filtered = filter === "all" ? staff : staff.filter(s => s.status === filter)

  return (
    <div style={{ padding:"24px 20px", maxWidth:900, margin:"0 auto", fontFamily:"system-ui,sans-serif" }}>
      <div style={{ display:"flex", alignItems:"center", justifyContent:"space-between", marginBottom:24 }}>
        <div>
          <h2 style={{ fontSize:20, fontWeight:800, margin:0, color:"#fff" }}>Staff</h2>
          <p style={{ fontSize:13, color:"#555", margin:"4px 0 0" }}>{staff.length} team member{staff.length !== 1 ? "s" : ""}</p>
        </div>
        <button onClick={openAdd} style={{ display:"flex", alignItems:"center", gap:6, background:COLOR, border:"none", borderRadius:10, padding:"9px 16px", color:"#fff", fontSize:13, fontWeight:700, cursor:"pointer" }}>
          <Plus size={15} /> Add Staff
        </button>
      </div>

      <div style={{ display:"flex", gap:6, marginBottom:16 }}>
        {(["all","active","inactive"] as const).map(f => (
          <button key={f} onClick={() => setFilter(f)} style={{ fontSize:11, fontWeight:600, padding:"5px 10px", borderRadius:8, border:"1px solid", borderColor: filter===f ? COLOR : "#1a1a1a", background: filter===f ? COLOR+"18" : "#0a0a0a", color: filter===f ? COLOR : "#555", cursor:"pointer", textTransform:"capitalize" }}>{f}</button>
        ))}
      </div>

      {loading ? (
        <div style={{ textAlign:"center", padding:"60px 0", color:"#555", fontSize:14 }}>Loading...</div>
      ) : filtered.length === 0 ? (
        <div style={{ textAlign:"center", padding:"60px 0" }}>
          <UserSquare size={36} style={{ display:"block", margin:"0 auto 12px", opacity:0.15 }} />
          <p style={{ fontSize:14, color:"#555" }}>No staff members yet.</p>
          <button onClick={openAdd} style={{ marginTop:12, background:COLOR, border:"none", borderRadius:10, padding:"9px 18px", color:"#fff", fontSize:13, fontWeight:700, cursor:"pointer" }}>Add First Staff Member</button>
        </div>
      ) : (
        <div style={{ display:"flex", flexDirection:"column", gap:8 }}>
          {filtered.map(s => (
            <div key={s.id} style={{ background:"#0a0a0a", border:"1px solid #111", borderRadius:12, padding:"14px 16px", display:"flex", alignItems:"center", gap:14 }}>
              <div style={{ width:40, height:40, borderRadius:10, background:COLOR+"15", display:"flex", alignItems:"center", justifyContent:"center", flexShrink:0, fontSize:16, fontWeight:800, color:COLOR }}>
                {s.name.charAt(0).toUpperCase()}
              </div>
              <div style={{ flex:1, minWidth:0 }}>
                <div style={{ display:"flex", alignItems:"center", gap:8 }}>
                  <span style={{ fontSize:14, fontWeight:700, color:"#fff" }}>{s.name}</span>
                  {s.role && <span style={{ fontSize:11, color:"#555", background:"#111", borderRadius:5, padding:"2px 7px" }}>{s.role}</span>}
                  <span style={{ fontSize:10, color: s.status==="active" ? "#50c8a0" : "#555", background: s.status==="active" ? "#50c8a015" : "#111", borderRadius:5, padding:"2px 7px", fontWeight:600 }}>{s.status}</span>
                </div>
                <div style={{ display:"flex", gap:14, marginTop:4 }}>
                  {s.phone && <span style={{ fontSize:12, color:"#555", display:"flex", alignItems:"center", gap:4 }}><Phone size={10} />{s.phone}</span>}
                  {s.email && <span style={{ fontSize:12, color:"#555", display:"flex", alignItems:"center", gap:4 }}><Mail size={10} />{s.email}</span>}
                  {s.hire_date && <span style={{ fontSize:12, color:"#555" }}>Hired {fmt(s.hire_date)}</span>}
                </div>
              </div>
              <div style={{ display:"flex", gap:6 }}>
                <button onClick={() => openEdit(s)} style={{ background:"#111", border:"1px solid #1a1a1a", borderRadius:8, padding:"6px 10px", color:"#666", cursor:"pointer" }}><Edit2 size={13} /></button>
                <button onClick={() => del(s.id)} style={{ background:"#111", border:"1px solid #1a1a1a", borderRadius:8, padding:"6px 10px", color:"#555", cursor:"pointer" }}><Trash2 size={13} /></button>
              </div>
            </div>
          ))}
        </div>
      )}

      {showModal && (
        <div style={{ position:"fixed", inset:0, background:"rgba(0,0,0,0.7)", zIndex:50, display:"flex", alignItems:"center", justifyContent:"center", padding:16 }} onClick={e => e.target===e.currentTarget && setShowModal(false)}>
          <div style={{ background:"#0a0a0a", border:"1px solid #1a1a1a", borderRadius:16, padding:24, width:"100%", maxWidth:460, maxHeight:"90vh", overflowY:"auto" }}>
            <div style={{ display:"flex", alignItems:"center", justifyContent:"space-between", marginBottom:20 }}>
              <h3 style={{ fontSize:16, fontWeight:800, margin:0, color:"#fff" }}>{editing ? "Edit Staff" : "Add Staff Member"}</h3>
              <button onClick={() => setShowModal(false)} style={{ background:"none", border:"none", color:"#555", cursor:"pointer" }}><X size={18} /></button>
            </div>
            {[
              { key:"name", label:"Name *", type:"text", placeholder:"Full name" },
              { key:"role", label:"Role / Title", type:"text", placeholder:"e.g. Technician, Manager" },
              { key:"phone", label:"Phone", type:"tel", placeholder:"(555) 555-5555" },
              { key:"email", label:"Email", type:"email", placeholder:"staff@email.com" },
              { key:"hire_date", label:"Hire Date", type:"date" },
            ].map(({ key, label, type, placeholder }) => (
              <div key={key} style={{ marginBottom:14 }}>
                <label style={{ display:"block", fontSize:11, color:"#555", fontWeight:600, marginBottom:5 }}>{label}</label>
                <input type={type} value={(form as any)[key]} onChange={e => setForm(f => ({ ...f, [key]: e.target.value }))} placeholder={placeholder||""} style={{ width:"100%", boxSizing:"border-box", background:"#111", border:"1px solid #1a1a1a", borderRadius:10, padding:"9px 12px", color:"#fff", fontSize:13 }} />
              </div>
            ))}
            <div style={{ marginBottom:14 }}>
              <label style={{ display:"block", fontSize:11, color:"#555", fontWeight:600, marginBottom:5 }}>Status</label>
              <select value={form.status} onChange={e => setForm(f => ({ ...f, status: e.target.value }))} style={{ width:"100%", boxSizing:"border-box", background:"#111", border:"1px solid #1a1a1a", borderRadius:10, padding:"9px 12px", color:"#fff", fontSize:13 }}>
                <option value="active">Active</option>
                <option value="inactive">Inactive</option>
              </select>
            </div>
            <div style={{ marginBottom:14 }}>
              <label style={{ display:"block", fontSize:11, color:"#555", fontWeight:600, marginBottom:5 }}>Notes</label>
              <textarea value={form.notes} onChange={e => setForm(f => ({ ...f, notes: e.target.value }))} rows={2} placeholder="Skills, certifications, notes..." style={{ width:"100%", boxSizing:"border-box", background:"#111", border:"1px solid #1a1a1a", borderRadius:10, padding:"9px 12px", color:"#fff", fontSize:13, resize:"vertical" }} />
            </div>
            {error && <p style={{ fontSize:12, color:"#e05555", marginBottom:12 }}>{error}</p>}
            <button onClick={save} disabled={saving} style={{ width:"100%", padding:"11px", background:COLOR, border:"none", borderRadius:10, color:"#fff", fontSize:14, fontWeight:700, cursor:saving?"not-allowed":"pointer", opacity:saving?0.6:1, display:"flex", alignItems:"center", justifyContent:"center", gap:6 }}>
              {saving && <Loader2 size={14} className="animate-spin" />}
              {saving ? "Saving..." : (editing ? "Save Changes" : "Add Staff Member")}
            </button>
          </div>
        </div>
      )}
    </div>
  )
}
