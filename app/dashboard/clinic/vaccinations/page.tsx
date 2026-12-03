"use client"

import { useEffect, useState } from "react"
import { supabase } from "@/lib/supabase"
import { X } from "lucide-react"

const BLUE = "#0ea5e9"
const BLUE_DARK = "#0c1a2e"

interface VaccinationRecord {
  id: string
  tenant_id: string
  patient_name: string
  patient_phone: string
  patient_dob?: string | null
  vaccine_name: string
  dose_number: number
  batch_number?: string | null
  administered_date: string
  next_due_date?: string | null
  administered_by?: string | null
  notes?: string | null
  created_at: string
}

const VACCINES = [
  "Flu", "COVID-19", "Hepatitis A", "Hepatitis B", "MMR",
  "Tdap", "Varicella", "HPV", "Pneumococcal", "Meningococcal", "Shingles", "COVID Booster"
]

function todayStr() { return new Date().toISOString().split("T")[0] }
function in30Days() { return new Date(Date.now() + 30 * 24 * 60 * 60 * 1000).toISOString().split("T")[0] }

function getStatus(next_due_date: string | null | undefined): "overdue" | "due-soon" | "ok" {
  if (!next_due_date) return "ok"
  const today = todayStr()
  const soon = in30Days()
  if (next_due_date < today) return "overdue"
  if (next_due_date <= soon) return "due-soon"
  return "ok"
}

const inputStyle: React.CSSProperties = {
  background: "#111", border: "1px solid #222", borderRadius: 8,
  padding: "9px 12px", color: "#fff", fontSize: 13, width: "100%",
  outline: "none", boxSizing: "border-box",
}

export default function VaccinationsPage() {
  const [records, setRecords] = useState<VaccinationRecord[]>([])
  const [loading, setLoading] = useState(true)
  const [tenantId, setTenantId] = useState<string | null>(null)
  const [token, setToken] = useState("")
  const [search, setSearch] = useState("")
  const [filter, setFilter] = useState<"all" | "overdue" | "due-soon">("all")
  const [showAdd, setShowAdd] = useState(false)
  const [quickVaccine, setQuickVaccine] = useState<string | null>(null)
  const [saving, setSaving] = useState(false)
  const [sendingReminder, setSendingReminder] = useState<string | null>(null)
  const [form, setForm] = useState({
    patient_name: "", patient_phone: "", patient_dob: "",
    vaccine_name: "", dose_number: "1", batch_number: "",
    administered_date: todayStr(), next_due_date: "", administered_by: "", notes: "",
  })

  useEffect(() => {
    supabase.auth.getSession().then(({ data: { session } }) => {
      setToken(session?.access_token ?? "")
    })
    supabase.auth.getUser().then(async ({ data: { user } }) => {
      if (!user) return
      const { data: prof } = await supabase.from("profiles").select("tenant_id").eq("id", user.id).single()
      const tid = prof?.tenant_id ?? null
      setTenantId(tid)
      if (tid) {
        const { data } = await supabase.from("vaccination_records").select("*").eq("tenant_id", tid).order("administered_date", { ascending: false })
        setRecords(data ?? [])
      }
      setLoading(false)
    })
  }, [])

  async function addRecord(e: React.FormEvent) {
    e.preventDefault()
    if (!tenantId) return
    setSaving(true)
    const { data } = await supabase.from("vaccination_records").insert({
      tenant_id: tenantId,
      patient_name: form.patient_name.trim(),
      patient_phone: form.patient_phone.trim(),
      patient_dob: form.patient_dob || null,
      vaccine_name: form.vaccine_name.trim(),
      dose_number: parseInt(form.dose_number) || 1,
      batch_number: form.batch_number.trim() || null,
      administered_date: form.administered_date,
      next_due_date: form.next_due_date || null,
      administered_by: form.administered_by.trim() || null,
      notes: form.notes.trim() || null,
    }).select().single()
    if (data) setRecords(prev => [data as VaccinationRecord, ...prev])
    setForm({ patient_name: "", patient_phone: "", patient_dob: "", vaccine_name: "", dose_number: "1", batch_number: "", administered_date: todayStr(), next_due_date: "", administered_by: "", notes: "" })
    setShowAdd(false)
    setQuickVaccine(null)
    setSaving(false)
  }

  async function sendReminder(record: VaccinationRecord) {
    setSendingReminder(record.id)
    try {
      const { data: { session } } = await supabase.auth.getSession()
      await fetch("/api/sms/send", {
        method: "POST",
        headers: { "Content-Type": "application/json", "Authorization": `Bearer ${session?.access_token}` },
        body: JSON.stringify({
          to: record.patient_phone,
          message: `Hi ${record.patient_name}! A reminder that your ${record.vaccine_name} vaccination${record.next_due_date ? ` is due on ${record.next_due_date}` : " is coming up"}. Please call us to schedule your appointment.`,
        }),
      })
    } catch {}
    setSendingReminder(null)
  }

  const today = todayStr()
  const weekLater = new Date(Date.now() + 7 * 24 * 60 * 60 * 1000).toISOString().split("T")[0]

  const filtered = records.filter(r => {
    const q = search.toLowerCase()
    const matchSearch = !q || r.patient_name.toLowerCase().includes(q) || r.patient_phone.includes(q) || r.vaccine_name.toLowerCase().includes(q)
    if (!matchSearch) return false
    if (filter === "overdue") return r.next_due_date && r.next_due_date < today
    if (filter === "due-soon") return r.next_due_date && r.next_due_date >= today && r.next_due_date <= in30Days()
    return true
  })

  const overdueCount = records.filter(r => r.next_due_date && r.next_due_date < today).length
  const dueSoonCount = records.filter(r => r.next_due_date && r.next_due_date >= today && r.next_due_date <= in30Days()).length
  const dueThisWeek = records.filter(r => r.next_due_date && r.next_due_date >= today && r.next_due_date <= weekLater).length

  return (
    <div style={{ padding: "24px 16px", maxWidth: 1000, margin: "0 auto" }}>
      <div style={{ display: "flex", justifyContent: "space-between", alignItems: "flex-start", marginBottom: 8 }}>
        <div>
          <h1 style={{ fontSize: 22, fontWeight: 900, marginBottom: 4 }}>Vaccinations</h1>
          <p style={{ color: "#555", fontSize: 13 }}>Track patient vaccination records and send reminders</p>
        </div>
        <button onClick={() => { setShowAdd(true); setQuickVaccine(null) }}
          style={{ background: BLUE_DARK, border: `1px solid ${BLUE}`, borderRadius: 10, padding: "10px 18px", color: BLUE, fontSize: 13, fontWeight: 700, cursor: "pointer" }}>
          + Add Record
        </button>
      </div>

      <div style={{ display: "flex", gap: 12, margin: "20px 0" }}>
        {[
          { label: "Total Records",   value: records.length,  color: BLUE },
          { label: "Due This Week",   value: dueThisWeek,     color: "#e07030" },
          { label: "Overdue",         value: overdueCount,    color: overdueCount > 0 ? "#e05555" : "#50c8a0" },
        ].map(s => (
          <div key={s.label} style={{ background: "#0a0a0a", border: "1px solid #111", borderRadius: 12, padding: "12px 20px", flex: 1, textAlign: "center" }}>
            <div style={{ fontSize: 24, fontWeight: 900, color: s.color }}>{s.value}</div>
            <div style={{ fontSize: 10, color: "#444", fontWeight: 700, textTransform: "uppercase", letterSpacing: 0.5, marginTop: 2 }}>{s.label}</div>
          </div>
        ))}
      </div>

      <div style={{ marginBottom: 16 }}>
        <div style={{ fontSize: 11, color: "#555", fontWeight: 700, textTransform: "uppercase", marginBottom: 10 }}>Quick Log Vaccine</div>
        <div style={{ display: "flex", gap: 6, flexWrap: "wrap" }}>
          {VACCINES.map(v => (
            <button key={v} onClick={() => { setQuickVaccine(v); setShowAdd(true); setForm(f => ({ ...f, vaccine_name: v })) }}
              style={{ padding: "6px 14px", borderRadius: 20, fontSize: 12, fontWeight: 600, cursor: "pointer", background: quickVaccine === v ? BLUE_DARK : "#0a0a0a", border: `1px solid ${quickVaccine === v ? BLUE : "#1a1a1a"}`, color: quickVaccine === v ? BLUE : "#666" }}>
              {v}
            </button>
          ))}
        </div>
      </div>

      {showAdd && (
        <form onSubmit={addRecord} style={{ background: "#0a0a0a", border: `1px solid ${BLUE}30`, borderRadius: 14, padding: 20, marginBottom: 20 }}>
          <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: 16 }}>
            <h3 style={{ fontSize: 14, fontWeight: 700 }}>New Vaccination Record{quickVaccine ? ` — ${quickVaccine}` : ""}</h3>
            <button type="button" onClick={() => { setShowAdd(false); setQuickVaccine(null) }} style={{ background: "none", border: "none", color: "#555", cursor: "pointer" }}><X size={16} /></button>
          </div>
          <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(180px, 1fr))", gap: 12, marginBottom: 12 }}>
            {[
              { label: "Patient Name", key: "patient_name", placeholder: "Jane Smith", required: true },
              { label: "Phone", key: "patient_phone", placeholder: "+1...", required: true },
              { label: "Date of Birth", key: "patient_dob", type: "date" },
              { label: "Vaccine Name", key: "vaccine_name", placeholder: "Flu", required: true },
              { label: "Dose Number", key: "dose_number", type: "number", placeholder: "1" },
              { label: "Batch Number", key: "batch_number", placeholder: "LOT-12345" },
              { label: "Administered Date", key: "administered_date", type: "date", required: true },
              { label: "Next Due Date", key: "next_due_date", type: "date" },
              { label: "Administered By", key: "administered_by", placeholder: "Dr. Smith" },
            ].map(f => (
              <div key={f.key}>
                <div style={{ fontSize: 11, color: "#555", fontWeight: 700, textTransform: "uppercase", marginBottom: 5 }}>{f.label}</div>
                <input required={f.required} type={f.type ?? "text"} placeholder={(f as any).placeholder} min={f.type === "number" ? 1 : undefined}
                  value={(form as any)[f.key]} onChange={e => setForm(p => ({ ...p, [f.key]: e.target.value }))} style={inputStyle} />
              </div>
            ))}
          </div>
          <div style={{ marginBottom: 12 }}>
            <div style={{ fontSize: 11, color: "#555", fontWeight: 700, textTransform: "uppercase", marginBottom: 5 }}>Notes</div>
            <input placeholder="Reactions, side effects, special notes..." value={form.notes} onChange={e => setForm(p => ({ ...p, notes: e.target.value }))} style={inputStyle} />
          </div>
          <div style={{ display: "flex", gap: 8 }}>
            <button type="submit" disabled={saving}
              style={{ background: BLUE_DARK, border: `1px solid ${BLUE}`, borderRadius: 8, padding: "10px 20px", color: BLUE, fontSize: 13, fontWeight: 700, cursor: "pointer", opacity: saving ? 0.6 : 1 }}>
              {saving ? "Saving..." : "Save Record"}
            </button>
            <button type="button" onClick={() => { setShowAdd(false); setQuickVaccine(null) }}
              style={{ background: "#111", border: "1px solid #222", borderRadius: 8, padding: "10px 16px", color: "#666", fontSize: 13, cursor: "pointer" }}>Cancel</button>
          </div>
        </form>
      )}

      <div style={{ display: "flex", gap: 10, marginBottom: 16, flexWrap: "wrap" }}>
        <input
          placeholder="Search by patient name, phone, or vaccine..."
          value={search} onChange={e => setSearch(e.target.value)}
          style={{ ...inputStyle, flex: 1, minWidth: 200 }}
        />
        <div style={{ display: "flex", gap: 6 }}>
          {(["all", "overdue", "due-soon"] as const).map(f => (
            <button key={f} onClick={() => setFilter(f)} style={{
              padding: "8px 14px", borderRadius: 8, fontSize: 12, fontWeight: 600, cursor: "pointer",
              background: filter === f ? BLUE_DARK : "#111", border: `1px solid ${filter === f ? BLUE : "#222"}`,
              color: filter === f ? BLUE : "#666",
            }}>
              {f === "all" ? "All" : f === "overdue" ? `Overdue (${overdueCount})` : `Due Soon (${dueSoonCount})`}
            </button>
          ))}
        </div>
      </div>

      {loading && <p style={{ color: "#555", fontSize: 14 }}>Loading...</p>}

      {!loading && filtered.length === 0 && (
        <div style={{ background: "#0a0a0a", border: "1px solid #111", borderRadius: 14, padding: 48, textAlign: "center" }}>
          <p style={{ color: "#555", fontSize: 14, marginBottom: 8 }}>No vaccination records found.</p>
          <p style={{ color: "#333", fontSize: 13 }}>Add records above or tap a vaccine name to quick-log.</p>
        </div>
      )}

      {filtered.length > 0 && (
        <div style={{ background: "#0a0a0a", border: "1px solid #111", borderRadius: 14, overflow: "hidden" }}>
          <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr 1fr 120px 100px 120px", gap: 8, padding: "10px 20px", borderBottom: "1px solid #111", background: "#080808" }}>
            {["Patient", "Vaccine", "Administered", "Next Due", "Status", "Actions"].map(h => (
              <div key={h} style={{ fontSize: 10, color: "#444", fontWeight: 700, textTransform: "uppercase", letterSpacing: 0.5 }}>{h}</div>
            ))}
          </div>
          {filtered.map((r, i) => {
            const status = getStatus(r.next_due_date)
            return (
              <div key={r.id} style={{ display: "grid", gridTemplateColumns: "1fr 1fr 1fr 120px 100px 120px", gap: 8, padding: "14px 20px", alignItems: "center", borderBottom: i < filtered.length - 1 ? "1px solid #0d0d0d" : "none", background: status === "overdue" ? "#1a0a0a" : "transparent" }}>
                <div>
                  <div style={{ fontSize: 14, fontWeight: 600, color: "#fff" }}>{r.patient_name}</div>
                  <div style={{ fontSize: 11, color: "#444", marginTop: 2 }}>{r.patient_phone}{r.patient_dob ? ` · DOB: ${r.patient_dob}` : ""}</div>
                </div>
                <div>
                  <div style={{ fontSize: 13, fontWeight: 600, color: "#ccc" }}>{r.vaccine_name}</div>
                  <div style={{ fontSize: 11, color: "#444", marginTop: 2 }}>Dose {r.dose_number}{r.batch_number ? ` · ${r.batch_number}` : ""}</div>
                </div>
                <div>
                  <div style={{ fontSize: 13, color: "#ccc" }}>{r.administered_date}</div>
                  {r.administered_by && <div style={{ fontSize: 11, color: "#444", marginTop: 2 }}>by {r.administered_by}</div>}
                </div>
                <div style={{ fontSize: 13, color: status === "overdue" ? "#e05555" : status === "due-soon" ? "#e07030" : "#ccc" }}>
                  {r.next_due_date || "—"}
                </div>
                <div>
                  {status === "overdue" && <span style={{ background: "#e0555522", color: "#e05555", padding: "3px 8px", borderRadius: 20, fontSize: 10, fontWeight: 700 }}>Overdue</span>}
                  {status === "due-soon" && <span style={{ background: "#e0703022", color: "#e07030", padding: "3px 8px", borderRadius: 20, fontSize: 10, fontWeight: 700 }}>Due Soon</span>}
                  {status === "ok" && <span style={{ background: "#50c8a022", color: "#50c8a0", padding: "3px 8px", borderRadius: 20, fontSize: 10, fontWeight: 700 }}>Current</span>}
                </div>
                <div>
                  {(status === "overdue" || status === "due-soon") && r.patient_phone && (
                    <button onClick={() => sendReminder(r)} disabled={sendingReminder === r.id}
                      style={{ background: BLUE_DARK, border: `1px solid ${BLUE}40`, borderRadius: 8, padding: "5px 10px", color: BLUE, fontSize: 11, fontWeight: 700, cursor: "pointer", opacity: sendingReminder === r.id ? 0.5 : 1, whiteSpace: "nowrap" }}>
                      {sendingReminder === r.id ? "Sending..." : "Send SMS"}
                    </button>
                  )}
                </div>
              </div>
            )
          })}
          <div style={{ padding: "10px 20px", borderTop: "1px solid #111", background: "#080808" }}>
            <span style={{ fontSize: 12, color: "#444" }}>{filtered.length} records · {overdueCount} overdue · {dueSoonCount} due soon</span>
          </div>
        </div>
      )}
    </div>
  )
}
