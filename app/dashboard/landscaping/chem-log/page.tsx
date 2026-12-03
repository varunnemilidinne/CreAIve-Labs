"use client"

import { useEffect, useState } from "react"
import { supabase } from "@/lib/supabase"
import { Plus, Download, Trash2, X, FlaskConical } from "lucide-react"

const ACCENT = "#50c8a0"
const ACCENT_BG = "#1a3a1a"

interface ChemLog {
  id: string; property_address: string | null; date: string; applicator_name: string | null
  product_name: string; epa_reg_number: string | null; application_rate: string | null
  area_sqft: number | null; notes: string | null; created_at: string
}

const blank = {
  property_address: "", date: new Date().toISOString().split("T")[0],
  applicator_name: "", product_name: "", epa_reg_number: "",
  application_rate: "", area_sqft: "", notes: "",
}

export default function ChemLogPage() {
  const [logs, setLogs] = useState<ChemLog[]>([])
  const [loading, setLoading] = useState(true)
  const [tenantId, setTenantId] = useState("")
  const [userId, setUserId] = useState("")
  const [showModal, setShowModal] = useState(false)
  const [saving, setSaving] = useState(false)
  const [form, setForm] = useState(blank)
  const [from, setFrom] = useState("")
  const [to, setTo] = useState("")

  useEffect(() => { load() }, [])

  async function load() {
    setLoading(true)
    const { data: { user } } = await supabase.auth.getUser()
    if (!user) return
    setUserId(user.id)
    const { data: profile } = await supabase.from("profiles").select("tenant_id").eq("id", user.id).single()
    const tid = profile?.tenant_id ?? ""
    setTenantId(tid)
    if (!tid) { setLoading(false); return }
    let url = `/api/landscaping/chem-log?tenant_id=${tid}`
    if (from) url += `&from=${from}`
    if (to) url += `&to=${to}`
    const res = await fetch(url)
    const json = await res.json()
    setLogs(json.logs ?? [])
    setLoading(false)
  }

  async function save() {
    if (!form.product_name || !form.date) return
    setSaving(true)
    await fetch("/api/landscaping/chem-log", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ ...form, tenant_id: tenantId, user_id: userId, area_sqft: form.area_sqft ? parseInt(form.area_sqft) : null }),
    })
    setShowModal(false)
    setForm(blank)
    await load()
    setSaving(false)
  }

  async function del(id: string) {
    await fetch("/api/landscaping/chem-log", { method: "DELETE", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ id }) })
    setLogs(prev => prev.filter(l => l.id !== id))
  }

  function exportCSV() {
    const headers = ["Date", "Property Address", "Product Name", "EPA Reg #", "Application Rate", "Area (sqft)", "Applicator", "Notes"]
    const rows = logs.map(l => [
      l.date, l.property_address ?? "", l.product_name, l.epa_reg_number ?? "",
      l.application_rate ?? "", l.area_sqft ?? "", l.applicator_name ?? "", l.notes ?? "",
    ])
    const csv = [headers, ...rows].map(r => r.map(v => `"${v}"`).join(",")).join("\n")
    const blob = new Blob([csv], { type: "text/csv" })
    const url = URL.createObjectURL(blob)
    const a = document.createElement("a"); a.href = url; a.download = `chem-log-${new Date().toISOString().split("T")[0]}.csv`; a.click()
    URL.revokeObjectURL(url)
  }

  const inp = { background: "#111", border: "1px solid #222", borderRadius: 8, padding: "9px 12px", color: "#fff", fontSize: 14, outline: "none", width: "100%" } as const

  return (
    <div style={{ padding: 24, maxWidth: 900, margin: "0 auto" }}>
      <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", marginBottom: 24 }}>
        <div>
          <h1 style={{ fontSize: 22, fontWeight: 700, margin: 0 }}>Chemical / Fertilization Log</h1>
          <p style={{ color: "#555", fontSize: 13, margin: "4px 0 0" }}>Track all pesticide and fertilizer applications for state compliance.</p>
        </div>
        <div style={{ display: "flex", gap: 10 }}>
          <button onClick={exportCSV} style={{ display: "flex", alignItems: "center", gap: 7, background: "#111", border: "1px solid #333", borderRadius: 10, padding: "9px 16px", color: "#888", fontSize: 14, cursor: "pointer" }}>
            <Download size={15} /> Export CSV
          </button>
          <button onClick={() => setShowModal(true)} style={{ display: "flex", alignItems: "center", gap: 7, background: ACCENT, border: "none", borderRadius: 10, padding: "9px 16px", color: "#000", fontWeight: 700, fontSize: 14, cursor: "pointer" }}>
            <Plus size={15} /> Log Application
          </button>
        </div>
      </div>

      {/* Date filter */}
      <div style={{ display: "flex", gap: 10, marginBottom: 16, alignItems: "center" }}>
        <input type="date" value={from} onChange={e => setFrom(e.target.value)} style={{ ...inp, width: 150, colorScheme: "dark" }} placeholder="From" />
        <span style={{ color: "#555" }}>–</span>
        <input type="date" value={to} onChange={e => setTo(e.target.value)} style={{ ...inp, width: 150, colorScheme: "dark" }} placeholder="To" />
        <button onClick={load} style={{ background: ACCENT_BG, border: `1px solid ${ACCENT}`, borderRadius: 8, padding: "9px 16px", color: ACCENT, fontSize: 13, cursor: "pointer" }}>Filter</button>
        {(from || to) && <button onClick={() => { setFrom(""); setTo(""); }} style={{ background: "none", border: "none", color: "#555", fontSize: 13, cursor: "pointer" }}>Clear</button>}
      </div>

      {loading ? (
        <div style={{ color: "#555", padding: 32 }}>Loading...</div>
      ) : logs.length === 0 ? (
        <div style={{ background: "#0d0d0d", border: "1px solid #1a1a1a", borderRadius: 12, padding: 48, textAlign: "center" }}>
          <FlaskConical size={32} style={{ color: "#333", marginBottom: 12 }} />
          <div style={{ color: "#555", fontSize: 14 }}>No chemical applications logged yet.</div>
        </div>
      ) : (
        <div style={{ overflowX: "auto" }}>
          <table style={{ width: "100%", borderCollapse: "collapse", fontSize: 13 }}>
            <thead>
              <tr style={{ borderBottom: "1px solid #1a1a1a" }}>
                {["Date", "Property", "Product", "EPA #", "Rate", "Area (sqft)", "Applicator", ""].map(h => (
                  <th key={h} style={{ textAlign: "left", padding: "10px 12px", color: "#555", fontWeight: 600, whiteSpace: "nowrap" }}>{h}</th>
                ))}
              </tr>
            </thead>
            <tbody>
              {logs.map(l => (
                <tr key={l.id} style={{ borderBottom: "1px solid #111" }}>
                  <td style={{ padding: "11px 12px", color: "#fff", whiteSpace: "nowrap" }}>{l.date}</td>
                  <td style={{ padding: "11px 12px", color: "#aaa" }}>{l.property_address ?? "—"}</td>
                  <td style={{ padding: "11px 12px", color: ACCENT, fontWeight: 600 }}>{l.product_name}</td>
                  <td style={{ padding: "11px 12px", color: "#666" }}>{l.epa_reg_number ?? "—"}</td>
                  <td style={{ padding: "11px 12px", color: "#aaa" }}>{l.application_rate ?? "—"}</td>
                  <td style={{ padding: "11px 12px", color: "#aaa" }}>{l.area_sqft?.toLocaleString() ?? "—"}</td>
                  <td style={{ padding: "11px 12px", color: "#aaa" }}>{l.applicator_name ?? "—"}</td>
                  <td style={{ padding: "11px 8px" }}>
                    <button onClick={() => del(l.id)} style={{ background: "none", border: "none", color: "#333", cursor: "pointer", padding: 4 }}><Trash2 size={14} /></button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      {/* Add Modal */}
      {showModal && (
        <div style={{ position: "fixed", inset: 0, background: "rgba(0,0,0,0.8)", zIndex: 200, display: "flex", alignItems: "center", justifyContent: "center", padding: 16 }}>
          <div style={{ background: "#0d0d0d", border: "1px solid #1a1a1a", borderRadius: 16, padding: 24, width: "100%", maxWidth: 520, maxHeight: "90vh", overflowY: "auto" }}>
            <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", marginBottom: 20 }}>
              <h2 style={{ margin: 0, fontSize: 18, fontWeight: 700 }}>Log Chemical Application</h2>
              <button onClick={() => setShowModal(false)} style={{ background: "none", border: "none", color: "#555", cursor: "pointer" }}><X size={20} /></button>
            </div>
            <div style={{ display: "flex", flexDirection: "column", gap: 12 }}>
              <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 10 }}>
                <input type="date" value={form.date} onChange={e => setForm(f => ({ ...f, date: e.target.value }))} style={{ ...inp, colorScheme: "dark" }} />
                <input placeholder="Applicator name" value={form.applicator_name} onChange={e => setForm(f => ({ ...f, applicator_name: e.target.value }))} style={inp} />
              </div>
              <input placeholder="Property address" value={form.property_address} onChange={e => setForm(f => ({ ...f, property_address: e.target.value }))} style={inp} />
              <input placeholder="Product name *" value={form.product_name} onChange={e => setForm(f => ({ ...f, product_name: e.target.value }))} style={inp} />
              <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 10 }}>
                <input placeholder="EPA Reg # (e.g. 62719-596)" value={form.epa_reg_number} onChange={e => setForm(f => ({ ...f, epa_reg_number: e.target.value }))} style={inp} />
                <input placeholder="Rate (e.g. 2 oz/1000 sqft)" value={form.application_rate} onChange={e => setForm(f => ({ ...f, application_rate: e.target.value }))} style={inp} />
              </div>
              <input type="number" placeholder="Area treated (sqft)" value={form.area_sqft} onChange={e => setForm(f => ({ ...f, area_sqft: e.target.value }))} style={inp} />
              <textarea placeholder="Notes (weather conditions, target pest, etc.)" value={form.notes} onChange={e => setForm(f => ({ ...f, notes: e.target.value }))} rows={3} style={{ ...inp, resize: "vertical" }} />
              <button onClick={save} disabled={saving || !form.product_name} style={{ background: ACCENT, border: "none", borderRadius: 10, padding: "12px 0", color: "#000", fontWeight: 700, fontSize: 15, cursor: "pointer", marginTop: 4 }}>
                {saving ? "Saving..." : "Save Log Entry"}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  )
}
