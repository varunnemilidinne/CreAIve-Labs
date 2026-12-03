"use client"

import { useEffect, useState } from "react"
import { supabase } from "@/lib/supabase"
import { X } from "lucide-react"

const BLUE = "#0ea5e9"
const BLUE_DARK = "#0c1a2e"

interface Prescription {
  id: string
  tenant_id: string
  patient_name: string
  patient_phone: string
  medication_name: string
  dosage: string
  frequency: string
  prescribed_by: string
  prescribed_date: string
  refills_remaining: number
  status: "active" | "completed" | "cancelled"
  notes?: string | null
  created_at: string
}

interface FormularyMed {
  name: string
  category: string
  dosage: string
  notes: string
}

const FORMULARY: FormularyMed[] = [
  // Antibiotics
  { name: "Amoxicillin", category: "Antibiotics", dosage: "500mg 3x/day", notes: "Common bacterial infections" },
  { name: "Azithromycin", category: "Antibiotics", dosage: "500mg then 250mg/day", notes: "Z-Pack, respiratory infections" },
  { name: "Ciprofloxacin", category: "Antibiotics", dosage: "500mg 2x/day", notes: "UTI, bacterial infections" },
  { name: "Doxycycline", category: "Antibiotics", dosage: "100mg 2x/day", notes: "Lyme disease, acne, STIs" },
  { name: "Trimethoprim/Sulfamethoxazole", category: "Antibiotics", dosage: "1 tab 2x/day", notes: "UTI, skin infections" },
  // Pain Relief
  { name: "Ibuprofen", category: "Pain Relief", dosage: "400-800mg 3x/day", notes: "NSAID, anti-inflammatory" },
  { name: "Naproxen", category: "Pain Relief", dosage: "500mg 2x/day", notes: "NSAID, longer-acting" },
  { name: "Acetaminophen", category: "Pain Relief", dosage: "500-1000mg 4x/day", notes: "Max 4g/day" },
  { name: "Cyclobenzaprine", category: "Pain Relief", dosage: "5-10mg 3x/day", notes: "Muscle relaxant" },
  { name: "Tramadol", category: "Pain Relief", dosage: "50-100mg 4x/day", notes: "Controlled substance" },
  // Cardiovascular
  { name: "Lisinopril", category: "Cardiovascular", dosage: "10-40mg/day", notes: "ACE inhibitor, hypertension" },
  { name: "Amlodipine", category: "Cardiovascular", dosage: "5-10mg/day", notes: "Calcium channel blocker" },
  { name: "Metoprolol", category: "Cardiovascular", dosage: "25-100mg 2x/day", notes: "Beta blocker" },
  { name: "Atorvastatin", category: "Cardiovascular", dosage: "10-80mg/day", notes: "Statin, cholesterol" },
  { name: "Aspirin (low dose)", category: "Cardiovascular", dosage: "81mg/day", notes: "Antiplatelet" },
  // Diabetes
  { name: "Metformin", category: "Diabetes", dosage: "500-1000mg 2x/day", notes: "Type 2 diabetes, first-line" },
  { name: "Glipizide", category: "Diabetes", dosage: "5-20mg/day", notes: "Sulfonylurea" },
  { name: "Sitagliptin", category: "Diabetes", dosage: "100mg/day", notes: "DPP-4 inhibitor" },
  { name: "Insulin Glargine", category: "Diabetes", dosage: "Individualized", notes: "Long-acting insulin" },
  // Mental Health
  { name: "Sertraline", category: "Mental Health", dosage: "50-200mg/day", notes: "SSRI, depression/anxiety" },
  { name: "Escitalopram", category: "Mental Health", dosage: "10-20mg/day", notes: "SSRI, anxiety/depression" },
  { name: "Bupropion", category: "Mental Health", dosage: "150-300mg/day", notes: "Depression, smoking cessation" },
  { name: "Alprazolam", category: "Mental Health", dosage: "0.25-0.5mg 3x/day", notes: "Controlled substance, anxiety" },
  { name: "Lorazepam", category: "Mental Health", dosage: "0.5-2mg 3x/day", notes: "Controlled substance, anxiety" },
  // Vitamins & Supplements
  { name: "Vitamin D3", category: "Vitamins & Supplements", dosage: "1000-5000 IU/day", notes: "Bone health, immunity" },
  { name: "Vitamin B12", category: "Vitamins & Supplements", dosage: "1000mcg/day", notes: "Nerve function, energy" },
  { name: "Folic Acid", category: "Vitamins & Supplements", dosage: "400-800mcg/day", notes: "Prenatal, anemia prevention" },
  { name: "Iron (Ferrous Sulfate)", category: "Vitamins & Supplements", dosage: "325mg/day", notes: "Iron deficiency anemia" },
  { name: "Calcium + Vitamin D", category: "Vitamins & Supplements", dosage: "500-600mg 2x/day", notes: "Bone health" },
  { name: "Omega-3 Fish Oil", category: "Vitamins & Supplements", dosage: "1-2g/day", notes: "Cardiovascular health" },
]

const FORMULARY_CATEGORIES = ["All", "Antibiotics", "Pain Relief", "Cardiovascular", "Diabetes", "Mental Health", "Vitamins & Supplements"]

const inputStyle: React.CSSProperties = {
  background: "#111", border: "1px solid #222", borderRadius: 8,
  padding: "9px 12px", color: "#fff", fontSize: 13, width: "100%",
  outline: "none", boxSizing: "border-box",
}

export default function MedicationsPage() {
  const [tab, setTab] = useState<"prescriptions" | "formulary">("prescriptions")
  const [prescriptions, setPrescriptions] = useState<Prescription[]>([])
  const [loading, setLoading] = useState(true)
  const [tenantId, setTenantId] = useState<string | null>(null)
  const [search, setSearch] = useState("")
  const [showAdd, setShowAdd] = useState(false)
  const [saving, setSaving] = useState(false)
  const [formularySearch, setFormularySearch] = useState("")
  const [formularyCategory, setFormularyCategory] = useState("All")
  const [form, setForm] = useState({
    patient_name: "", patient_phone: "", medication_name: "", dosage: "",
    frequency: "", prescribed_by: "", prescribed_date: new Date().toISOString().split("T")[0],
    refills_remaining: "0", notes: "",
  })

  useEffect(() => {
    supabase.auth.getUser().then(async ({ data: { user } }) => {
      if (!user) return
      const { data: prof } = await supabase.from("profiles").select("tenant_id").eq("id", user.id).single()
      const tid = prof?.tenant_id ?? null
      setTenantId(tid)
      if (tid) {
        const { data } = await supabase.from("prescriptions").select("*").eq("tenant_id", tid).order("prescribed_date", { ascending: false })
        setPrescriptions(data ?? [])
      }
      setLoading(false)
    })
  }, [])

  async function addPrescription(e: React.FormEvent) {
    e.preventDefault()
    if (!tenantId) return
    setSaving(true)
    const { data } = await supabase.from("prescriptions").insert({
      tenant_id: tenantId,
      patient_name: form.patient_name.trim(),
      patient_phone: form.patient_phone.trim(),
      medication_name: form.medication_name.trim(),
      dosage: form.dosage.trim(),
      frequency: form.frequency.trim(),
      prescribed_by: form.prescribed_by.trim(),
      prescribed_date: form.prescribed_date,
      refills_remaining: parseInt(form.refills_remaining) || 0,
      status: "active",
      notes: form.notes.trim() || null,
    }).select().single()
    if (data) setPrescriptions(prev => [data as Prescription, ...prev])
    setForm({ patient_name: "", patient_phone: "", medication_name: "", dosage: "", frequency: "", prescribed_by: "", prescribed_date: new Date().toISOString().split("T")[0], refills_remaining: "0", notes: "" })
    setShowAdd(false)
    setSaving(false)
  }

  async function updateStatus(id: string, status: string) {
    await supabase.from("prescriptions").update({ status }).eq("id", id)
    setPrescriptions(prev => prev.map(p => p.id === id ? { ...p, status: status as any } : p))
  }

  async function addRefill(id: string) {
    const rx = prescriptions.find(p => p.id === id)
    if (!rx) return
    const newRefills = rx.refills_remaining + 1
    await supabase.from("prescriptions").update({ refills_remaining: newRefills }).eq("id", id)
    setPrescriptions(prev => prev.map(p => p.id === id ? { ...p, refills_remaining: newRefills } : p))
  }

  const filtered = prescriptions.filter(p => {
    if (!search) return true
    const q = search.toLowerCase()
    return p.patient_name.toLowerCase().includes(q) || p.medication_name.toLowerCase().includes(q) || p.patient_phone.includes(q)
  })

  const activeRx = prescriptions.filter(p => p.status === "active")
  const refillsDue = prescriptions.filter(p => p.status === "active" && p.refills_remaining === 0).length
  const patientsOnMeds = new Set(prescriptions.filter(p => p.status === "active").map(p => p.patient_phone)).size

  const filteredFormulary = FORMULARY.filter(m => {
    const catMatch = formularyCategory === "All" || m.category === formularyCategory
    const searchMatch = !formularySearch || m.name.toLowerCase().includes(formularySearch.toLowerCase()) || m.notes.toLowerCase().includes(formularySearch.toLowerCase())
    return catMatch && searchMatch
  })

  const groupedFormulary: Record<string, FormularyMed[]> = {}
  filteredFormulary.forEach(m => {
    if (!groupedFormulary[m.category]) groupedFormulary[m.category] = []
    groupedFormulary[m.category].push(m)
  })

  const statusColor: Record<string, string> = { active: "#50c8a0", completed: "#555", cancelled: "#e05555" }

  return (
    <div style={{ padding: "24px 16px", maxWidth: 1000, margin: "0 auto" }}>
      <div style={{ display: "flex", justifyContent: "space-between", alignItems: "flex-start", marginBottom: 24 }}>
        <div>
          <h1 style={{ fontSize: 22, fontWeight: 900, marginBottom: 4 }}>Medications</h1>
          <p style={{ color: "#555", fontSize: 13 }}>Manage prescriptions and reference the formulary</p>
        </div>
        {tab === "prescriptions" && (
          <button onClick={() => setShowAdd(!showAdd)}
            style={{ background: BLUE_DARK, border: `1px solid ${BLUE}`, borderRadius: 10, padding: "10px 18px", color: BLUE, fontSize: 13, fontWeight: 700, cursor: "pointer" }}>
            + Add Prescription
          </button>
        )}
      </div>

      <div style={{ display: "flex", background: "#0a0a0a", border: "1px solid #111", borderRadius: 12, overflow: "hidden", marginBottom: 24 }}>
        {(["prescriptions", "formulary"] as const).map(t => (
          <button key={t} onClick={() => setTab(t)} style={{
            flex: 1, padding: "12px 0", background: tab === t ? BLUE_DARK : "transparent",
            border: "none", borderRight: t === "prescriptions" ? "1px solid #111" : "none",
            color: tab === t ? BLUE : "#555", fontSize: 13, fontWeight: 700, cursor: "pointer",
          }}>
            {t === "prescriptions" ? "Prescriptions" : "Formulary"}
          </button>
        ))}
      </div>

      {tab === "prescriptions" && (
        <>
          <div style={{ display: "flex", gap: 12, marginBottom: 20 }}>
            {[
              { label: "Active Prescriptions", value: activeRx.length,     color: "#50c8a0" },
              { label: "Refills Due",           value: refillsDue,          color: refillsDue > 0 ? "#e07030" : "#555" },
              { label: "Patients on Meds",      value: patientsOnMeds,      color: BLUE },
            ].map(s => (
              <div key={s.label} style={{ background: "#0a0a0a", border: "1px solid #111", borderRadius: 12, padding: "12px 20px", flex: 1, textAlign: "center" }}>
                <div style={{ fontSize: 24, fontWeight: 900, color: s.color }}>{s.value}</div>
                <div style={{ fontSize: 10, color: "#444", fontWeight: 700, textTransform: "uppercase", letterSpacing: 0.5, marginTop: 2 }}>{s.label}</div>
              </div>
            ))}
          </div>

          {showAdd && (
            <form onSubmit={addPrescription} style={{ background: "#0a0a0a", border: `1px solid ${BLUE}30`, borderRadius: 14, padding: 20, marginBottom: 20 }}>
              <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: 16 }}>
                <h3 style={{ fontSize: 14, fontWeight: 700 }}>New Prescription</h3>
                <button type="button" onClick={() => setShowAdd(false)} style={{ background: "none", border: "none", color: "#555", cursor: "pointer" }}><X size={16} /></button>
              </div>
              <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(180px, 1fr))", gap: 12, marginBottom: 12 }}>
                {[
                  { label: "Patient Name", key: "patient_name", placeholder: "Jane Smith", required: true },
                  { label: "Phone", key: "patient_phone", placeholder: "+1..." },
                  { label: "Medication", key: "medication_name", placeholder: "Amoxicillin", required: true },
                  { label: "Dosage", key: "dosage", placeholder: "500mg", required: true },
                  { label: "Frequency", key: "frequency", placeholder: "3x/day", required: true },
                  { label: "Prescribed By", key: "prescribed_by", placeholder: "Dr. Smith" },
                  { label: "Date", key: "prescribed_date", type: "date" },
                  { label: "Refills", key: "refills_remaining", type: "number", placeholder: "0" },
                ].map(f => (
                  <div key={f.key}>
                    <div style={{ fontSize: 11, color: "#555", fontWeight: 700, textTransform: "uppercase", marginBottom: 5 }}>{f.label}</div>
                    <input required={f.required} type={f.type ?? "text"} placeholder={(f as any).placeholder} min={f.type === "number" ? 0 : undefined}
                      value={(form as any)[f.key]} onChange={e => setForm(p => ({ ...p, [f.key]: e.target.value }))} style={inputStyle} />
                  </div>
                ))}
              </div>
              <div style={{ marginBottom: 12 }}>
                <div style={{ fontSize: 11, color: "#555", fontWeight: 700, textTransform: "uppercase", marginBottom: 5 }}>Notes</div>
                <input placeholder="Special instructions, warnings..." value={form.notes} onChange={e => setForm(p => ({ ...p, notes: e.target.value }))} style={inputStyle} />
              </div>
              <div style={{ display: "flex", gap: 8 }}>
                <button type="submit" disabled={saving}
                  style={{ background: BLUE_DARK, border: `1px solid ${BLUE}`, borderRadius: 8, padding: "10px 20px", color: BLUE, fontSize: 13, fontWeight: 700, cursor: "pointer", opacity: saving ? 0.6 : 1 }}>
                  {saving ? "Saving..." : "Save Prescription"}
                </button>
                <button type="button" onClick={() => setShowAdd(false)}
                  style={{ background: "#111", border: "1px solid #222", borderRadius: 8, padding: "10px 16px", color: "#666", fontSize: 13, cursor: "pointer" }}>Cancel</button>
              </div>
            </form>
          )}

          <input placeholder="Search by patient or medication..." value={search} onChange={e => setSearch(e.target.value)} style={{ ...inputStyle, marginBottom: 16 }} />

          {loading && <p style={{ color: "#555", fontSize: 14 }}>Loading...</p>}

          {!loading && filtered.length === 0 && (
            <div style={{ background: "#0a0a0a", border: "1px solid #111", borderRadius: 14, padding: 48, textAlign: "center" }}>
              <p style={{ color: "#555", fontSize: 14 }}>No prescriptions found. Add one above.</p>
            </div>
          )}

          {filtered.length > 0 && (
            <div style={{ background: "#0a0a0a", border: "1px solid #111", borderRadius: 14, overflow: "hidden" }}>
              <div style={{ display: "grid", gridTemplateColumns: "1.2fr 1.2fr 1fr 80px 80px 140px", gap: 8, padding: "10px 20px", borderBottom: "1px solid #111", background: "#080808" }}>
                {["Patient", "Medication", "Dosage/Frequency", "Refills", "Status", "Actions"].map(h => (
                  <div key={h} style={{ fontSize: 10, color: "#444", fontWeight: 700, textTransform: "uppercase", letterSpacing: 0.5 }}>{h}</div>
                ))}
              </div>
              {filtered.map((rx, i) => (
                <div key={rx.id} style={{ display: "grid", gridTemplateColumns: "1.2fr 1.2fr 1fr 80px 80px 140px", gap: 8, padding: "14px 20px", alignItems: "center", borderBottom: i < filtered.length - 1 ? "1px solid #0d0d0d" : "none" }}>
                  <div>
                    <div style={{ fontSize: 14, fontWeight: 600, color: "#fff" }}>{rx.patient_name}</div>
                    <div style={{ fontSize: 11, color: "#444", marginTop: 2 }}>{rx.patient_phone}</div>
                  </div>
                  <div>
                    <div style={{ fontSize: 13, fontWeight: 600, color: "#ccc" }}>{rx.medication_name}</div>
                    {rx.prescribed_by && <div style={{ fontSize: 11, color: "#444", marginTop: 2 }}>by {rx.prescribed_by}</div>}
                    {rx.notes && <div style={{ fontSize: 11, color: "#444", marginTop: 1, fontStyle: "italic" }}>{rx.notes}</div>}
                  </div>
                  <div>
                    <div style={{ fontSize: 13, color: "#ccc" }}>{rx.dosage}</div>
                    <div style={{ fontSize: 11, color: "#555", marginTop: 2 }}>{rx.frequency}</div>
                  </div>
                  <div style={{ fontSize: 14, fontWeight: 700, color: rx.refills_remaining === 0 ? "#e07030" : "#50c8a0" }}>
                    {rx.refills_remaining}
                  </div>
                  <div>
                    <span style={{ background: (statusColor[rx.status] ?? "#555") + "22", color: statusColor[rx.status] ?? "#555", padding: "3px 8px", borderRadius: 20, fontSize: 10, fontWeight: 700 }}>
                      {rx.status}
                    </span>
                  </div>
                  <div style={{ display: "flex", gap: 4, flexWrap: "wrap" }}>
                    {rx.status === "active" && (
                      <>
                        <button onClick={() => addRefill(rx.id)} style={{ background: BLUE_DARK, border: `1px solid ${BLUE}40`, borderRadius: 6, padding: "4px 8px", color: BLUE, fontSize: 10, fontWeight: 700, cursor: "pointer", whiteSpace: "nowrap" }}>+Refill</button>
                        <button onClick={() => updateStatus(rx.id, "completed")} style={{ background: "#50c8a015", border: "1px solid #50c8a040", borderRadius: 6, padding: "4px 8px", color: "#50c8a0", fontSize: 10, fontWeight: 700, cursor: "pointer" }}>Done</button>
                        <button onClick={() => updateStatus(rx.id, "cancelled")} style={{ background: "#e0555515", border: "1px solid #e0555540", borderRadius: 6, padding: "4px 8px", color: "#e05555", fontSize: 10, fontWeight: 700, cursor: "pointer" }}>Cancel</button>
                      </>
                    )}
                    {rx.status !== "active" && (
                      <button onClick={() => updateStatus(rx.id, "active")} style={{ background: "#111", border: "1px solid #222", borderRadius: 6, padding: "4px 8px", color: "#666", fontSize: 10, fontWeight: 700, cursor: "pointer" }}>Reactivate</button>
                    )}
                  </div>
                </div>
              ))}
            </div>
          )}
        </>
      )}

      {tab === "formulary" && (
        <>
          <div style={{ display: "flex", gap: 10, marginBottom: 16, flexWrap: "wrap" }}>
            <input placeholder="Search medications..." value={formularySearch} onChange={e => setFormularySearch(e.target.value)} style={{ ...inputStyle, flex: 1, minWidth: 200 }} />
          </div>
          <div style={{ display: "flex", gap: 6, flexWrap: "wrap", marginBottom: 20 }}>
            {FORMULARY_CATEGORIES.map(c => (
              <button key={c} onClick={() => setFormularyCategory(c)} style={{
                padding: "6px 12px", borderRadius: 20, fontSize: 12, fontWeight: 600, cursor: "pointer",
                background: formularyCategory === c ? BLUE_DARK : "#111", border: `1px solid ${formularyCategory === c ? BLUE : "#222"}`,
                color: formularyCategory === c ? BLUE : "#666",
              }}>{c}</button>
            ))}
          </div>

          {Object.entries(groupedFormulary).map(([category, meds]) => (
            <div key={category} style={{ marginBottom: 20 }}>
              <div style={{ fontSize: 11, fontWeight: 700, color: BLUE, textTransform: "uppercase", letterSpacing: 0.5, marginBottom: 12 }}>{category}</div>
              <div style={{ background: "#0a0a0a", border: "1px solid #111", borderRadius: 14, overflow: "hidden" }}>
                {meds.map((med, i) => (
                  <div key={med.name} style={{ display: "grid", gridTemplateColumns: "1.5fr 1fr 1fr", gap: 8, padding: "12px 20px", borderBottom: i < meds.length - 1 ? "1px solid #0d0d0d" : "none" }}>
                    <div style={{ fontSize: 14, fontWeight: 600, color: "#fff" }}>{med.name}</div>
                    <div style={{ fontSize: 12, color: "#888" }}>{med.dosage}</div>
                    <div style={{ fontSize: 12, color: "#555" }}>{med.notes}</div>
                  </div>
                ))}
              </div>
            </div>
          ))}

          {filteredFormulary.length === 0 && (
            <div style={{ background: "#0a0a0a", border: "1px solid #111", borderRadius: 14, padding: 48, textAlign: "center" }}>
              <p style={{ color: "#555", fontSize: 14 }}>No medications found for this search.</p>
            </div>
          )}
        </>
      )}
    </div>
  )
}
