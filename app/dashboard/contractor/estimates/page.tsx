"use client"

import { useEffect, useState } from "react"
import { supabase } from "@/lib/supabase"

interface Estimate {
  id: string; user_id: string; client_name: string; client_phone: string; client_email: string
  title: string; description: string; amount: number; status: string; created_at: string
}

const statusColor: Record<string, string> = { sent: "#4a9edd", approved: "#50c8a0", declined: "#e05555", draft: "#888" }
const inputStyle = { background: "#111", border: "1px solid #222", borderRadius: 8, padding: "10px 12px", color: "#fff", fontSize: 14, width: "100%", outline: "none" } as const

export default function ContractorEstimates() {
  const [estimates, setEstimates] = useState<Estimate[]>([])
  const [userId, setUserId] = useState("")
  const [showAdd, setShowAdd] = useState(false)
  const [form, setForm] = useState({ client_name: "", client_phone: "", client_email: "", title: "", description: "", amount: "", status: "draft" })

  useEffect(() => {
    supabase.auth.getUser().then(({ data }) => {
      if (!data.user) return
      setUserId(data.user.id)
      supabase.from("contractor_estimates").select("*").eq("user_id", data.user.id).order("created_at", { ascending: false })
        .then(({ data: rows }) => setEstimates(rows ?? []))
    })
  }, [])

  async function addEstimate(e: React.FormEvent) {
    e.preventDefault()
    const { data } = await supabase.from("contractor_estimates").insert([{
      ...form, user_id: userId, amount: parseFloat(form.amount) || 0
    }]).select().single()
    if (data) {
      setEstimates(prev => [data, ...prev])
      setShowAdd(false)
      setForm({ client_name: "", client_phone: "", client_email: "", title: "", description: "", amount: "", status: "draft" })
    }
  }

  async function updateStatus(id: string, status: string) {
    await supabase.from("contractor_estimates").update({ status }).eq("id", id)
    setEstimates(prev => prev.map(e => e.id === id ? { ...e, status } : e))
  }

  return (
    <div style={{ padding: 32 }}>
      <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: 28 }}>
        <div>
          <h1 style={{ fontSize: 24, fontWeight: 800, marginBottom: 4 }}>Estimates</h1>
          <p style={{ color: "#555", fontSize: 14 }}>Manage quotes and proposals</p>
        </div>
        <button onClick={() => setShowAdd(!showAdd)} style={{ background: "#1a3a5c", border: "none", borderRadius: 10, padding: "10px 20px", color: "#fff", fontSize: 14, fontWeight: 700, cursor: "pointer" }}>
          + New Estimate
        </button>
      </div>

      {showAdd && (
        <form onSubmit={addEstimate} style={{ background: "#0a0a0a", border: "1px solid #1a3a5c", borderRadius: 14, padding: 24, marginBottom: 24, display: "grid", gridTemplateColumns: "1fr 1fr", gap: 14 }}>
          {[
            { label: "Client Name", key: "client_name", type: "text", required: true },
            { label: "Client Phone", key: "client_phone", type: "text", required: false },
            { label: "Client Email", key: "client_email", type: "email", required: false },
            { label: "Job Title", key: "title", type: "text", required: true },
            { label: "Amount ($)", key: "amount", type: "number", required: true },
          ].map(({ label, key, type, required }) => (
            <div key={key} style={{ display: "flex", flexDirection: "column", gap: 6 }}>
              <label style={{ color: "#888", fontSize: 12, fontWeight: 600 }}>{label}</label>
              <input required={required} type={type} style={inputStyle} value={(form as any)[key]}
                onChange={e => setForm(p => ({ ...p, [key]: e.target.value }))} />
            </div>
          ))}
          <div style={{ display: "flex", flexDirection: "column", gap: 6 }}>
            <label style={{ color: "#888", fontSize: 12, fontWeight: 600 }}>Status</label>
            <select style={{ ...inputStyle }} value={form.status} onChange={e => setForm(p => ({ ...p, status: e.target.value }))}>
              <option value="draft">Draft</option>
              <option value="sent">Sent</option>
              <option value="approved">Approved</option>
              <option value="declined">Declined</option>
            </select>
          </div>
          <div style={{ gridColumn: "1 / -1", display: "flex", flexDirection: "column", gap: 6 }}>
            <label style={{ color: "#888", fontSize: 12, fontWeight: 600 }}>Description</label>
            <input style={inputStyle} value={form.description} onChange={e => setForm(p => ({ ...p, description: e.target.value }))} />
          </div>
          <div style={{ gridColumn: "1 / -1", display: "flex", gap: 10 }}>
            <button type="submit" style={{ background: "#1a3a5c", border: "none", borderRadius: 8, padding: "10px 20px", color: "#fff", fontSize: 14, fontWeight: 700, cursor: "pointer" }}>Save</button>
            <button type="button" onClick={() => setShowAdd(false)} style={{ background: "#111", border: "1px solid #222", borderRadius: 8, padding: "10px 20px", color: "#888", fontSize: 14, cursor: "pointer" }}>Cancel</button>
          </div>
        </form>
      )}

      <div style={{ display: "flex", flexDirection: "column", gap: 10 }}>
        {estimates.length === 0 && <p style={{ color: "#333", fontSize: 14 }}>No estimates yet.</p>}
        {estimates.map(est => (
          <div key={est.id} style={{ background: "#0a0a0a", border: "1px solid #111", borderRadius: 12, padding: 20, display: "flex", justifyContent: "space-between", alignItems: "center" }}>
            <div>
              <div style={{ display: "flex", alignItems: "center", gap: 10, marginBottom: 6 }}>
                <span style={{ fontSize: 15, fontWeight: 700, color: "#fff" }}>{est.title}</span>
                <span style={{ background: (statusColor[est.status] ?? "#555") + "22", color: statusColor[est.status] ?? "#888", padding: "2px 10px", borderRadius: 20, fontSize: 11, fontWeight: 700, textTransform: "capitalize" }}>{est.status}</span>
              </div>
              <div style={{ color: "#666", fontSize: 13 }}>{est.client_name} {est.client_phone && `· ${est.client_phone}`}</div>
              {est.description && <div style={{ color: "#555", fontSize: 12, marginTop: 4 }}>{est.description}</div>}
              <div style={{ color: "#555", fontSize: 11, marginTop: 6 }}>{new Date(est.created_at).toLocaleDateString()}</div>
            </div>
            <div style={{ display: "flex", flexDirection: "column", alignItems: "flex-end", gap: 10, marginLeft: 20 }}>
              <span style={{ fontSize: 20, fontWeight: 800, color: "#50c8a0" }}>${est.amount.toLocaleString()}</span>
              <div style={{ display: "flex", gap: 6 }}>
                {est.status === "draft" && <button onClick={() => updateStatus(est.id, "sent")} style={{ background: "#4a9edd22", border: "1px solid #4a9edd", borderRadius: 7, padding: "5px 10px", color: "#4a9edd", fontSize: 11, fontWeight: 700, cursor: "pointer" }}>Mark Sent</button>}
                {est.status === "sent" && <button onClick={() => updateStatus(est.id, "approved")} style={{ background: "#50c8a022", border: "1px solid #50c8a0", borderRadius: 7, padding: "5px 10px", color: "#50c8a0", fontSize: 11, fontWeight: 700, cursor: "pointer" }}>Approved</button>}
                {est.status === "sent" && <button onClick={() => updateStatus(est.id, "declined")} style={{ background: "#e0555522", border: "1px solid #e05555", borderRadius: 7, padding: "5px 10px", color: "#e05555", fontSize: 11, fontWeight: 700, cursor: "pointer" }}>Declined</button>}
              </div>
            </div>
          </div>
        ))}
      </div>
    </div>
  )
}
