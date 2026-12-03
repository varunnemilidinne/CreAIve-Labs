"use client"

import { useEffect, useState } from "react"
import { supabase } from "@/lib/supabase"
import { X } from "lucide-react"

const BLUE = "#0ea5e9"
const BLUE_DARK = "#0c1a2e"

interface Bill {
  id: string
  tenant_id: string
  patient_name: string
  patient_phone?: string | null
  appointment_id?: string | null
  service_type: string
  amount: number
  insurance_provider?: string | null
  insurance_covered: number
  patient_owes: number
  status: "pending" | "paid" | "insurance-pending" | "written-off"
  billing_date: string
  notes?: string | null
  created_at: string
}

const STATUSES: Bill["status"][] = ["pending", "paid", "insurance-pending", "written-off"]
const SERVICES = ["Consultation", "Annual Checkup", "Vaccination", "Blood Test", "Follow-up", "Physical Exam", "Urgent Care", "Lab Work"]

const STATUS_COLOR: Record<string, string> = {
  pending: "#e07030", paid: "#50c8a0", "insurance-pending": BLUE, "written-off": "#555",
}

const inputStyle: React.CSSProperties = {
  background: "#111", border: "1px solid #222", borderRadius: 8,
  padding: "9px 12px", color: "#fff", fontSize: 13, width: "100%",
  outline: "none", boxSizing: "border-box",
}

export default function BillingPage() {
  const [bills, setBills] = useState<Bill[]>([])
  const [loading, setLoading] = useState(true)
  const [tenantId, setTenantId] = useState<string | null>(null)
  const [filterStatus, setFilterStatus] = useState<"all" | Bill["status"]>("all")
  const [showAdd, setShowAdd] = useState(false)
  const [saving, setSaving] = useState(false)
  const [form, setForm] = useState({
    patient_name: "", patient_phone: "", service_type: "", amount: "",
    insurance_provider: "", insurance_covered: "0",
    billing_date: new Date().toISOString().split("T")[0], notes: "",
  })

  useEffect(() => {
    supabase.auth.getUser().then(async ({ data: { user } }) => {
      if (!user) return
      const { data: prof } = await supabase.from("profiles").select("tenant_id").eq("id", user.id).single()
      const tid = prof?.tenant_id ?? null
      setTenantId(tid)
      if (tid) {
        const { data } = await supabase.from("clinic_billing").select("*").eq("tenant_id", tid).order("billing_date", { ascending: false })
        setBills(data ?? [])
      }
      setLoading(false)
    })
  }, [])

  async function addBill(e: React.FormEvent) {
    e.preventDefault()
    if (!tenantId) return
    setSaving(true)
    const amount = parseFloat(form.amount) || 0
    const insuranceCovered = parseFloat(form.insurance_covered) || 0
    const patientOwes = Math.max(0, amount - insuranceCovered)
    const { data } = await supabase.from("clinic_billing").insert({
      tenant_id: tenantId,
      patient_name: form.patient_name.trim(),
      patient_phone: form.patient_phone.trim() || null,
      service_type: form.service_type,
      amount,
      insurance_provider: form.insurance_provider.trim() || null,
      insurance_covered: insuranceCovered,
      patient_owes: patientOwes,
      status: insuranceCovered > 0 ? "insurance-pending" : "pending",
      billing_date: form.billing_date,
      notes: form.notes.trim() || null,
    }).select().single()
    if (data) setBills(prev => [data as Bill, ...prev])
    setForm({ patient_name: "", patient_phone: "", service_type: "", amount: "", insurance_provider: "", insurance_covered: "0", billing_date: new Date().toISOString().split("T")[0], notes: "" })
    setShowAdd(false)
    setSaving(false)
  }

  async function markPaid(id: string) {
    await supabase.from("clinic_billing").update({ status: "paid" }).eq("id", id)
    setBills(prev => prev.map(b => b.id === id ? { ...b, status: "paid" } : b))
  }

  async function updateBillStatus(id: string, status: Bill["status"]) {
    await supabase.from("clinic_billing").update({ status }).eq("id", id)
    setBills(prev => prev.map(b => b.id === id ? { ...b, status } : b))
  }

  const today = new Date().toISOString().split("T")[0]
  const todayBills = bills.filter(b => b.billing_date === today)
  const todayRevenue = todayBills.filter(b => b.status === "paid").reduce((s, b) => s + b.patient_owes, 0)
  const pendingInsurance = bills.filter(b => b.status === "insurance-pending").reduce((s, b) => s + b.insurance_covered, 0)
  const totalCollected = bills.filter(b => b.status === "paid").reduce((s, b) => s + b.patient_owes, 0)

  const filtered = bills.filter(b => filterStatus === "all" || b.status === filterStatus)

  return (
    <div style={{ padding: "24px 16px", maxWidth: 1000, margin: "0 auto" }}>
      <div style={{ display: "flex", justifyContent: "space-between", alignItems: "flex-start", marginBottom: 20 }}>
        <div>
          <h1 style={{ fontSize: 22, fontWeight: 900, marginBottom: 4 }}>Billing</h1>
          <p style={{ color: "#555", fontSize: 13 }}>Track payments, insurance claims, and outstanding balances</p>
        </div>
        <button onClick={() => setShowAdd(!showAdd)}
          style={{ background: BLUE_DARK, border: `1px solid ${BLUE}`, borderRadius: 10, padding: "10px 18px", color: BLUE, fontSize: 13, fontWeight: 700, cursor: "pointer" }}>
          + Add Bill
        </button>
      </div>

      <div style={{ display: "flex", gap: 12, marginBottom: 20 }}>
        {[
          { label: "Today's Revenue",     value: `$${todayRevenue.toFixed(2)}`,      color: "#50c8a0" },
          { label: "Pending Insurance",   value: `$${pendingInsurance.toFixed(2)}`,  color: BLUE },
          { label: "Total Collected",     value: `$${totalCollected.toFixed(2)}`,    color: "#50c8a0" },
        ].map(s => (
          <div key={s.label} style={{ background: "#0a0a0a", border: "1px solid #111", borderRadius: 12, padding: "12px 20px", flex: 1, textAlign: "center" }}>
            <div style={{ fontSize: 22, fontWeight: 900, color: s.color }}>{s.value}</div>
            <div style={{ fontSize: 10, color: "#444", fontWeight: 700, textTransform: "uppercase", letterSpacing: 0.5, marginTop: 2 }}>{s.label}</div>
          </div>
        ))}
      </div>

      {showAdd && (
        <form onSubmit={addBill} style={{ background: "#0a0a0a", border: `1px solid ${BLUE}30`, borderRadius: 14, padding: 20, marginBottom: 20 }}>
          <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: 16 }}>
            <h3 style={{ fontSize: 14, fontWeight: 700 }}>New Bill</h3>
            <button type="button" onClick={() => setShowAdd(false)} style={{ background: "none", border: "none", color: "#555", cursor: "pointer" }}><X size={16} /></button>
          </div>
          <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(180px, 1fr))", gap: 12, marginBottom: 12 }}>
            {[
              { label: "Patient Name", key: "patient_name", placeholder: "John Smith", required: true },
              { label: "Phone", key: "patient_phone", placeholder: "+1..." },
              { label: "Total Amount ($)", key: "amount", type: "number", placeholder: "150.00", required: true },
              { label: "Insurance Provider", key: "insurance_provider", placeholder: "Blue Cross" },
              { label: "Insurance Covers ($)", key: "insurance_covered", type: "number", placeholder: "0.00" },
              { label: "Billing Date", key: "billing_date", type: "date" },
            ].map(f => (
              <div key={f.key}>
                <div style={{ fontSize: 11, color: "#555", fontWeight: 700, textTransform: "uppercase", marginBottom: 5 }}>{f.label}</div>
                <input required={f.required} type={f.type ?? "text"} placeholder={(f as any).placeholder} min={f.type === "number" ? 0 : undefined} step={f.type === "number" ? "0.01" : undefined}
                  value={(form as any)[f.key]} onChange={e => setForm(p => ({ ...p, [f.key]: e.target.value }))} style={inputStyle} />
              </div>
            ))}
            <div>
              <div style={{ fontSize: 11, color: "#555", fontWeight: 700, textTransform: "uppercase", marginBottom: 5 }}>Service Type</div>
              <select required value={form.service_type} onChange={e => setForm(p => ({ ...p, service_type: e.target.value }))} style={inputStyle}>
                <option value="">Select...</option>
                {SERVICES.map(s => <option key={s} value={s}>{s}</option>)}
              </select>
            </div>
          </div>
          {form.amount && (
            <div style={{ background: "#111", border: "1px solid #1a1a1a", borderRadius: 8, padding: "10px 14px", marginBottom: 12 }}>
              <div style={{ fontSize: 12, color: "#555" }}>
                Patient owes: <span style={{ color: "#fff", fontWeight: 700 }}>
                  ${Math.max(0, (parseFloat(form.amount) || 0) - (parseFloat(form.insurance_covered) || 0)).toFixed(2)}
                </span>
              </div>
            </div>
          )}
          <div style={{ marginBottom: 12 }}>
            <div style={{ fontSize: 11, color: "#555", fontWeight: 700, textTransform: "uppercase", marginBottom: 5 }}>Notes</div>
            <input placeholder="Additional notes..." value={form.notes} onChange={e => setForm(p => ({ ...p, notes: e.target.value }))} style={inputStyle} />
          </div>
          <div style={{ display: "flex", gap: 8 }}>
            <button type="submit" disabled={saving}
              style={{ background: BLUE_DARK, border: `1px solid ${BLUE}`, borderRadius: 8, padding: "10px 20px", color: BLUE, fontSize: 13, fontWeight: 700, cursor: "pointer", opacity: saving ? 0.6 : 1 }}>
              {saving ? "Saving..." : "Add Bill"}
            </button>
            <button type="button" onClick={() => setShowAdd(false)}
              style={{ background: "#111", border: "1px solid #222", borderRadius: 8, padding: "10px 16px", color: "#666", fontSize: 13, cursor: "pointer" }}>Cancel</button>
          </div>
        </form>
      )}

      <div style={{ display: "flex", gap: 6, flexWrap: "wrap", marginBottom: 16 }}>
        {(["all", ...STATUSES] as const).map(s => (
          <button key={s} onClick={() => setFilterStatus(s as any)} style={{
            padding: "6px 14px", borderRadius: 20, fontSize: 12, fontWeight: 600, cursor: "pointer",
            background: filterStatus === s ? BLUE_DARK : "#111", border: `1px solid ${filterStatus === s ? BLUE : "#222"}`,
            color: filterStatus === s ? BLUE : "#666",
          }}>
            {s === "all" ? "All" : s.charAt(0).toUpperCase() + s.slice(1).replace("-", " ")}
          </button>
        ))}
      </div>

      {loading && <p style={{ color: "#555", fontSize: 14 }}>Loading...</p>}

      {!loading && filtered.length === 0 && (
        <div style={{ background: "#0a0a0a", border: "1px solid #111", borderRadius: 14, padding: 48, textAlign: "center" }}>
          <p style={{ color: "#555", fontSize: 14 }}>No bills found. Add one above.</p>
        </div>
      )}

      {filtered.length > 0 && (
        <div style={{ background: "#0a0a0a", border: "1px solid #111", borderRadius: 14, overflow: "hidden" }}>
          <div style={{ display: "grid", gridTemplateColumns: "1.2fr 1fr 80px 80px 80px 100px 120px", gap: 8, padding: "10px 20px", borderBottom: "1px solid #111", background: "#080808" }}>
            {["Patient", "Service", "Total", "Insurance", "Patient Owes", "Status", "Actions"].map(h => (
              <div key={h} style={{ fontSize: 10, color: "#444", fontWeight: 700, textTransform: "uppercase", letterSpacing: 0.5 }}>{h}</div>
            ))}
          </div>
          {filtered.map((bill, i) => (
            <div key={bill.id} style={{ display: "grid", gridTemplateColumns: "1.2fr 1fr 80px 80px 80px 100px 120px", gap: 8, padding: "14px 20px", alignItems: "center", borderBottom: i < filtered.length - 1 ? "1px solid #0d0d0d" : "none" }}>
              <div>
                <div style={{ fontSize: 14, fontWeight: 600, color: "#fff" }}>{bill.patient_name}</div>
                <div style={{ fontSize: 11, color: "#444", marginTop: 2 }}>{bill.billing_date}{bill.insurance_provider ? ` · ${bill.insurance_provider}` : ""}</div>
              </div>
              <div style={{ fontSize: 13, color: "#888" }}>{bill.service_type}</div>
              <div style={{ fontSize: 13, fontWeight: 600, color: "#fff" }}>${bill.amount.toFixed(2)}</div>
              <div style={{ fontSize: 13, color: BLUE }}>${bill.insurance_covered.toFixed(2)}</div>
              <div style={{ fontSize: 14, fontWeight: 700, color: bill.patient_owes > 0 ? "#e07030" : "#50c8a0" }}>${bill.patient_owes.toFixed(2)}</div>
              <div>
                <span style={{ background: (STATUS_COLOR[bill.status] ?? "#555") + "22", color: STATUS_COLOR[bill.status] ?? "#555", padding: "3px 8px", borderRadius: 20, fontSize: 10, fontWeight: 700 }}>
                  {bill.status.replace("-", " ")}
                </span>
              </div>
              <div style={{ display: "flex", gap: 4 }}>
                {bill.status !== "paid" && bill.status !== "written-off" && (
                  <button onClick={() => markPaid(bill.id)}
                    style={{ background: "#50c8a015", border: "1px solid #50c8a040", borderRadius: 6, padding: "5px 10px", color: "#50c8a0", fontSize: 11, fontWeight: 700, cursor: "pointer", whiteSpace: "nowrap" }}>
                    Mark Paid
                  </button>
                )}
                {bill.status === "insurance-pending" && (
                  <button onClick={() => updateBillStatus(bill.id, "paid")}
                    style={{ background: BLUE_DARK, border: `1px solid ${BLUE}40`, borderRadius: 6, padding: "5px 8px", color: BLUE, fontSize: 11, fontWeight: 700, cursor: "pointer" }}>
                    Settled
                  </button>
                )}
              </div>
            </div>
          ))}
          <div style={{ padding: "10px 20px", borderTop: "1px solid #111", background: "#080808" }}>
            <span style={{ fontSize: 12, color: "#444" }}>{filtered.length} bills</span>
          </div>
        </div>
      )}
    </div>
  )
}
