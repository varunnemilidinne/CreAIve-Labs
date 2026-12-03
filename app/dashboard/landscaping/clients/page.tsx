"use client"

import { useEffect, useState } from "react"
import { supabase } from "@/lib/supabase"

interface Client {
  id: string; user_id: string; name: string; phone: string; email: string; address: string; notes: string; created_at: string
}

const inputStyle = { background: "#111", border: "1px solid #222", borderRadius: 8, padding: "10px 12px", color: "#fff", fontSize: 14, width: "100%", outline: "none" } as const

export default function LandscapingClients() {
  const [clients, setClients] = useState<Client[]>([])
  const [userId, setUserId] = useState("")
  const [showAdd, setShowAdd] = useState(false)
  const [form, setForm] = useState({ name: "", phone: "", email: "", address: "", notes: "" })

  useEffect(() => {
    supabase.auth.getUser().then(({ data }) => {
      if (!data.user) return
      setUserId(data.user.id)
      supabase.from("landscaping_clients").select("*").eq("user_id", data.user.id).order("created_at", { ascending: false })
        .then(({ data: rows }) => setClients(rows ?? []))
    })
  }, [])

  async function addClient(e: React.FormEvent) {
    e.preventDefault()
    const { data } = await supabase.from("landscaping_clients").insert([{ ...form, user_id: userId }]).select().single()
    if (data) {
      setClients(prev => [data, ...prev])
      setShowAdd(false)
      setForm({ name: "", phone: "", email: "", address: "", notes: "" })
    }
  }

  return (
    <div style={{ padding: 32 }}>
      <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: 28 }}>
        <div>
          <h1 style={{ fontSize: 24, fontWeight: 800, marginBottom: 4 }}>Clients</h1>
          <p style={{ color: "#555", fontSize: 14 }}>All your landscaping clients</p>
        </div>
        <button onClick={() => setShowAdd(!showAdd)} style={{ background: "#1a3a1a", border: "none", borderRadius: 10, padding: "10px 20px", color: "#fff", fontSize: 14, fontWeight: 700, cursor: "pointer" }}>
          + Add Client
        </button>
      </div>

      {showAdd && (
        <form onSubmit={addClient} style={{ background: "#0a0a0a", border: "1px solid #1a3a1a", borderRadius: 14, padding: 24, marginBottom: 24, display: "grid", gridTemplateColumns: "1fr 1fr", gap: 14 }}>
          {[
            { label: "Name", key: "name", type: "text", required: true },
            { label: "Phone", key: "phone", type: "text", required: false },
            { label: "Email", key: "email", type: "email", required: false },
            { label: "Address", key: "address", type: "text", required: false },
          ].map(({ label, key, type, required }) => (
            <div key={key} style={{ display: "flex", flexDirection: "column", gap: 6 }}>
              <label style={{ color: "#888", fontSize: 12, fontWeight: 600 }}>{label}</label>
              <input required={required} type={type} style={inputStyle} value={(form as any)[key]}
                onChange={e => setForm(p => ({ ...p, [key]: e.target.value }))} />
            </div>
          ))}
          <div style={{ gridColumn: "1 / -1", display: "flex", flexDirection: "column", gap: 6 }}>
            <label style={{ color: "#888", fontSize: 12, fontWeight: 600 }}>Notes</label>
            <input style={inputStyle} value={form.notes} onChange={e => setForm(p => ({ ...p, notes: e.target.value }))} />
          </div>
          <div style={{ gridColumn: "1 / -1", display: "flex", gap: 10 }}>
            <button type="submit" style={{ background: "#1a3a1a", border: "none", borderRadius: 8, padding: "10px 20px", color: "#fff", fontSize: 14, fontWeight: 700, cursor: "pointer" }}>Save</button>
            <button type="button" onClick={() => setShowAdd(false)} style={{ background: "#111", border: "1px solid #222", borderRadius: 8, padding: "10px 20px", color: "#888", fontSize: 14, cursor: "pointer" }}>Cancel</button>
          </div>
        </form>
      )}

      <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fill, minmax(280px, 1fr))", gap: 14 }}>
        {clients.length === 0 && <p style={{ color: "#333", fontSize: 14 }}>No clients yet.</p>}
        {clients.map(client => (
          <div key={client.id} style={{ background: "#0a0a0a", border: "1px solid #111", borderRadius: 12, padding: 18 }}>
            <div style={{ fontSize: 15, fontWeight: 700, color: "#fff", marginBottom: 8 }}>{client.name}</div>
            {client.phone && <div style={{ color: "#666", fontSize: 13, marginBottom: 3 }}>{client.phone}</div>}
            {client.email && <div style={{ color: "#666", fontSize: 13, marginBottom: 3 }}>{client.email}</div>}
            {client.address && <div style={{ color: "#666", fontSize: 13, marginBottom: 3 }}>{client.address}</div>}
            {client.notes && <div style={{ color: "#555", fontSize: 12, marginTop: 8, fontStyle: "italic" }}>{client.notes}</div>}
            <div style={{ color: "#333", fontSize: 11, marginTop: 10 }}>Added {new Date(client.created_at).toLocaleDateString()}</div>
          </div>
        ))}
      </div>
    </div>
  )
}
