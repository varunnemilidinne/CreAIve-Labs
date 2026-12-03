"use client"

import { useEffect, useState } from "react"
import { supabase } from "@/lib/supabase"
import { X, ChevronDown, ChevronUp } from "lucide-react"

const BLUE = "#0ea5e9"
const BLUE_DARK = "#0c1a2e"

interface PatientProfile {
  id: string
  tenant_id: string
  patient_name: string
  patient_phone: string
  patient_dob?: string | null
  blood_type?: string | null
  allergies?: string | null
  insurance_provider?: string | null
  insurance_id?: string | null
  emergency_contact?: string | null
  medical_conditions?: string | null
  last_visit?: string | null
  visit_count: number
  notes?: string | null
  created_at: string
}

const BLOOD_TYPES = ["A+", "A-", "B+", "B-", "AB+", "AB-", "O+", "O-", "Unknown"]

const inputStyle: React.CSSProperties = {
  background: "#111", border: "1px solid #222", borderRadius: 8,
  padding: "9px 12px", color: "#fff", fontSize: 13, width: "100%",
  outline: "none", boxSizing: "border-box",
}

export default function PatientsPage() {
  const [patients, setPatients] = useState<PatientProfile[]>([])
  const [loading, setLoading] = useState(true)
  const [tenantId, setTenantId] = useState<string | null>(null)
  const [search, setSearch] = useState("")
  const [expanded, setExpanded] = useState<string | null>(null)
  const [showAdd, setShowAdd] = useState(false)
  const [saving, setSaving] = useState(false)
  const [form, setForm] = useState({
    patient_name: "", patient_phone: "", patient_dob: "", blood_type: "Unknown",
    allergies: "", insurance_provider: "", insurance_id: "", emergency_contact: "",
    medical_conditions: "", notes: "",
  })

  useEffect(() => {
    supabase.auth.getUser().then(async ({ data: { user } }) => {
      if (!user) return
      const { data: prof } = await supabase.from("profiles").select("tenant_id").eq("id", user.id).single()
      const tid = prof?.tenant_id ?? null
      setTenantId(tid)
      if (tid) {
        const { data } = await supabase.from("patient_profiles").select("*").eq("tenant_id", tid).order("patient_name")
        setPatients(data ?? [])
      }
      setLoading(false)
    })
  }, [])

  async function addPatient(e: React.FormEvent) {
    e.preventDefault()
    if (!tenantId) return
    setSaving(true)
    const { data } = await supabase.from("patient_profiles").insert({
      tenant_id: tenantId,
      patient_name: form.patient_name.trim(),
      patient_phone: form.patient_phone.trim(),
      patient_dob: form.patient_dob || null,
      blood_type: form.blood_type || null,
      allergies: form.allergies.trim() || null,
      insurance_provider: form.insurance_provider.trim() || null,
      insurance_id: form.insurance_id.trim() || null,
      emergency_contact: form.emergency_contact.trim() || null,
      medical_conditions: form.medical_conditions.trim() || null,
      notes: form.notes.trim() || null,
      visit_count: 0,
    }).select().single()
    if (data) setPatients(prev => [...prev, data as PatientProfile].sort((a, b) => a.patient_name.localeCompare(b.patient_name)))
    setForm({ patient_name: "", patient_phone: "", patient_dob: "", blood_type: "Unknown", allergies: "", insurance_provider: "", insurance_id: "", emergency_contact: "", medical_conditions: "", notes: "" })
    setShowAdd(false)
    setSaving(false)
  }

  const filtered = patients.filter(p => {
    if (!search) return true
    const q = search.toLowerCase()
    return p.patient_name.toLowerCase().includes(q) || p.patient_phone.includes(q) || (p.insurance_provider ?? "").toLowerCase().includes(q)
  })

  function parseAllergies(allergies: string | null | undefined): string[] {
    if (!allergies) return []
    return allergies.split(",").map(a => a.trim()).filter(Boolean)
  }

  const bloodTypeColor: Record<string, string> = {
    "A+": "#4a9edd", "A-": "#7a6edd", "B+": "#e07030", "B-": "#e05555",
    "AB+": "#50c8a0", "AB-": "#c8a050", "O+": BLUE, "O-": "#9b6dca", "Unknown": "#555",
  }

  return (
    <div style={{ padding: "24px 16px", maxWidth: 1000, margin: "0 auto" }}>
      <div style={{ display: "flex", justifyContent: "space-between", alignItems: "flex-start", marginBottom: 20 }}>
        <div>
          <h1 style={{ fontSize: 22, fontWeight: 900, marginBottom: 4 }}>Patients</h1>
          <p style={{ color: "#555", fontSize: 13 }}>{patients.length} patient{patients.length !== 1 ? "s" : ""} registered</p>
        </div>
        <button onClick={() => setShowAdd(!showAdd)}
          style={{ background: BLUE_DARK, border: `1px solid ${BLUE}`, borderRadius: 10, padding: "10px 18px", color: BLUE, fontSize: 13, fontWeight: 700, cursor: "pointer" }}>
          + Add Patient
        </button>
      </div>

      {showAdd && (
        <form onSubmit={addPatient} style={{ background: "#0a0a0a", border: `1px solid ${BLUE}30`, borderRadius: 14, padding: 20, marginBottom: 20 }}>
          <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: 16 }}>
            <h3 style={{ fontSize: 14, fontWeight: 700 }}>New Patient</h3>
            <button type="button" onClick={() => setShowAdd(false)} style={{ background: "none", border: "none", color: "#555", cursor: "pointer" }}><X size={16} /></button>
          </div>
          <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(200px, 1fr))", gap: 12, marginBottom: 12 }}>
            {[
              { label: "Full Name", key: "patient_name", placeholder: "John Smith", required: true },
              { label: "Phone", key: "patient_phone", placeholder: "+1...", required: true },
              { label: "Date of Birth", key: "patient_dob", type: "date" },
              { label: "Insurance Provider", key: "insurance_provider", placeholder: "Blue Cross" },
              { label: "Insurance ID", key: "insurance_id", placeholder: "BC123456" },
              { label: "Emergency Contact", key: "emergency_contact", placeholder: "Name: 555-1234" },
              { label: "Allergies", key: "allergies", placeholder: "Penicillin, Aspirin (comma-separated)" },
              { label: "Medical Conditions", key: "medical_conditions", placeholder: "Hypertension, Diabetes..." },
            ].map(f => (
              <div key={f.key}>
                <div style={{ fontSize: 11, color: "#555", fontWeight: 700, textTransform: "uppercase", marginBottom: 5 }}>{f.label}</div>
                <input required={f.required} type={f.type ?? "text"} placeholder={f.placeholder}
                  value={(form as any)[f.key]} onChange={e => setForm(p => ({ ...p, [f.key]: e.target.value }))} style={inputStyle} />
              </div>
            ))}
            <div>
              <div style={{ fontSize: 11, color: "#555", fontWeight: 700, textTransform: "uppercase", marginBottom: 5 }}>Blood Type</div>
              <select value={form.blood_type} onChange={e => setForm(p => ({ ...p, blood_type: e.target.value }))} style={inputStyle}>
                {BLOOD_TYPES.map(bt => <option key={bt} value={bt}>{bt}</option>)}
              </select>
            </div>
          </div>
          <div style={{ marginBottom: 12 }}>
            <div style={{ fontSize: 11, color: "#555", fontWeight: 700, textTransform: "uppercase", marginBottom: 5 }}>Notes</div>
            <input placeholder="Additional notes..." value={form.notes} onChange={e => setForm(p => ({ ...p, notes: e.target.value }))} style={inputStyle} />
          </div>
          <div style={{ display: "flex", gap: 8 }}>
            <button type="submit" disabled={saving}
              style={{ background: BLUE_DARK, border: `1px solid ${BLUE}`, borderRadius: 8, padding: "10px 20px", color: BLUE, fontSize: 13, fontWeight: 700, cursor: "pointer", opacity: saving ? 0.6 : 1 }}>
              {saving ? "Saving..." : "Add Patient"}
            </button>
            <button type="button" onClick={() => setShowAdd(false)}
              style={{ background: "#111", border: "1px solid #222", borderRadius: 8, padding: "10px 16px", color: "#666", fontSize: 13, cursor: "pointer" }}>Cancel</button>
          </div>
        </form>
      )}

      <input placeholder="Search by name, phone, or insurance..." value={search} onChange={e => setSearch(e.target.value)}
        style={{ ...inputStyle, marginBottom: 16 }} />

      {loading && <p style={{ color: "#555", fontSize: 14 }}>Loading...</p>}

      {!loading && filtered.length === 0 && (
        <div style={{ background: "#0a0a0a", border: "1px solid #111", borderRadius: 14, padding: 48, textAlign: "center" }}>
          <p style={{ color: "#555", fontSize: 14, marginBottom: 8 }}>No patients found.</p>
          <p style={{ color: "#333", fontSize: 13 }}>Add your first patient above.</p>
        </div>
      )}

      <div style={{ display: "flex", flexDirection: "column", gap: 8 }}>
        {filtered.map(patient => {
          const isExpanded = expanded === patient.id
          const allergiesList = parseAllergies(patient.allergies)
          return (
            <div key={patient.id} style={{ background: "#0a0a0a", border: "1px solid #111", borderRadius: 14, overflow: "hidden" }}>
              <div style={{ padding: "16px 20px", display: "flex", alignItems: "center", justifyContent: "space-between", cursor: "pointer" }}
                onClick={() => setExpanded(isExpanded ? null : patient.id)}>
                <div style={{ display: "flex", alignItems: "center", gap: 16, minWidth: 0 }}>
                  <div style={{ width: 40, height: 40, borderRadius: "50%", background: BLUE_DARK, border: `1px solid ${BLUE}30`, display: "flex", alignItems: "center", justifyContent: "center", fontSize: 15, fontWeight: 800, color: BLUE, flexShrink: 0 }}>
                    {patient.patient_name.charAt(0).toUpperCase()}
                  </div>
                  <div style={{ minWidth: 0 }}>
                    <div style={{ fontSize: 15, fontWeight: 700, color: "#fff", marginBottom: 2 }}>{patient.patient_name}</div>
                    <div style={{ fontSize: 12, color: "#555" }}>
                      {patient.patient_phone}
                      {patient.patient_dob ? ` · DOB: ${patient.patient_dob}` : ""}
                      {patient.last_visit ? ` · Last visit: ${patient.last_visit}` : ""}
                    </div>
                  </div>
                  {allergiesList.length > 0 && (
                    <div style={{ display: "flex", gap: 4, flexWrap: "wrap", marginLeft: 8 }}>
                      {allergiesList.slice(0, 3).map(a => (
                        <span key={a} style={{ background: "#e0555522", color: "#e05555", padding: "2px 8px", borderRadius: 20, fontSize: 10, fontWeight: 700 }}>{a}</span>
                      ))}
                      {allergiesList.length > 3 && <span style={{ fontSize: 10, color: "#555" }}>+{allergiesList.length - 3}</span>}
                    </div>
                  )}
                </div>
                <div style={{ display: "flex", alignItems: "center", gap: 12, flexShrink: 0 }}>
                  {patient.blood_type && patient.blood_type !== "Unknown" && (
                    <span style={{ background: (bloodTypeColor[patient.blood_type] ?? BLUE) + "22", color: bloodTypeColor[patient.blood_type] ?? BLUE, padding: "3px 10px", borderRadius: 20, fontSize: 12, fontWeight: 800 }}>
                      {patient.blood_type}
                    </span>
                  )}
                  <span style={{ fontSize: 12, color: "#555" }}>{patient.visit_count} visit{patient.visit_count !== 1 ? "s" : ""}</span>
                  {isExpanded ? <ChevronUp size={16} color="#555" /> : <ChevronDown size={16} color="#555" />}
                </div>
              </div>

              {isExpanded && (
                <div style={{ padding: "16px 20px", borderTop: "1px solid #111", background: "#080808" }}>
                  <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(200px, 1fr))", gap: 16 }}>
                    {[
                      { label: "Insurance Provider", value: patient.insurance_provider },
                      { label: "Insurance ID", value: patient.insurance_id },
                      { label: "Emergency Contact", value: patient.emergency_contact },
                    ].filter(f => f.value).map(f => (
                      <div key={f.label}>
                        <div style={{ fontSize: 10, color: "#444", fontWeight: 700, textTransform: "uppercase", letterSpacing: 0.5, marginBottom: 4 }}>{f.label}</div>
                        <div style={{ fontSize: 13, color: "#ccc" }}>{f.value}</div>
                      </div>
                    ))}
                    {patient.medical_conditions && (
                      <div>
                        <div style={{ fontSize: 10, color: "#444", fontWeight: 700, textTransform: "uppercase", letterSpacing: 0.5, marginBottom: 4 }}>Medical Conditions</div>
                        <div style={{ fontSize: 13, color: "#ccc" }}>{patient.medical_conditions}</div>
                      </div>
                    )}
                    {allergiesList.length > 0 && (
                      <div>
                        <div style={{ fontSize: 10, color: "#e05555", fontWeight: 700, textTransform: "uppercase", letterSpacing: 0.5, marginBottom: 6 }}>Allergies</div>
                        <div style={{ display: "flex", gap: 6, flexWrap: "wrap" }}>
                          {allergiesList.map(a => (
                            <span key={a} style={{ background: "#e0555522", color: "#e05555", padding: "3px 10px", borderRadius: 20, fontSize: 12, fontWeight: 600 }}>{a}</span>
                          ))}
                        </div>
                      </div>
                    )}
                    {patient.notes && (
                      <div>
                        <div style={{ fontSize: 10, color: "#444", fontWeight: 700, textTransform: "uppercase", letterSpacing: 0.5, marginBottom: 4 }}>Notes</div>
                        <div style={{ fontSize: 13, color: "#888" }}>{patient.notes}</div>
                      </div>
                    )}
                  </div>
                  <div style={{ marginTop: 12, paddingTop: 12, borderTop: "1px solid #111", display: "flex", gap: 8 }}>
                    <a href={`tel:${patient.patient_phone}`} style={{ background: BLUE_DARK, border: `1px solid ${BLUE}30`, borderRadius: 8, padding: "7px 14px", color: BLUE, fontSize: 12, fontWeight: 600, textDecoration: "none" }}>Call</a>
                  </div>
                </div>
              )}
            </div>
          )
        })}
      </div>
    </div>
  )
}
