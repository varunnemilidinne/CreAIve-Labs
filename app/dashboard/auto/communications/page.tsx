"use client"

import { useState, useEffect, useCallback } from "react"
import { supabase } from "@/lib/supabase"
import { MessageSquare, Phone, Plus, X, Send } from "lucide-react"

const ACCENT = "#E74C3C"
const INPUT: React.CSSProperties = { width: "100%", padding: "10px 12px", background: "#1a1a1a", border: "1px solid #2a2a2a", borderRadius: 8, color: "#fff", fontSize: 14, outline: "none", boxSizing: "border-box" }
const LABEL: React.CSSProperties = { display: "block", fontSize: 12, color: "#888", marginBottom: 6, fontWeight: 500 }
const TYPE_COLOR: Record<string, string> = { sms: "#3498db", call: "#27ae60", email: "#9b59b6", note: "#888" }

function Modal({ open, onClose, title, children }: any) {
  if (!open) return null
  return (
    <div style={{ position: "fixed", inset: 0, background: "rgba(0,0,0,0.85)", zIndex: 100, display: "flex", alignItems: "center", justifyContent: "center", padding: 20 }}>
      <div style={{ background: "#0d0d0d", border: "1px solid #1a1a1a", borderRadius: 16, padding: 28, width: "100%", maxWidth: 520, maxHeight: "90vh", overflowY: "auto" }}>
        <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", marginBottom: 24 }}>
          <h2 style={{ fontSize: 18, fontWeight: 700, color: "#fff", margin: 0 }}>{title}</h2>
          <button onClick={onClose} style={{ background: "none", border: "none", color: "#666", cursor: "pointer" }}><X size={20} /></button>
        </div>
        {children}
      </div>
    </div>
  )
}

const blank = { customer_name: "", phone: "", type: "sms", direction: "outbound", body: "", status: "sent", contacted_at: new Date().toISOString().slice(0, 16) }

export default function CommunicationsPage() {
  const [userId, setUserId] = useState("")
  const [tenantId, setTenantId] = useState("")
  const [logs, setLogs] = useState<any[]>([])
  const [customers, setCustomers] = useState<any[]>([])
  const [loading, setLoading] = useState(true)
  const [filter, setFilter] = useState("all")
  const [modal, setModal] = useState(false)
  const [form, setForm] = useState({ ...blank })
  const [saving, setSaving] = useState(false)

  const load = useCallback(async (uid: string) => {
    const [c, comms] = await Promise.all([
      supabase.from("auto_customers").select("id, name, phone").eq("user_id", uid).order("name"),
      supabase.from("auto_communications").select("*").eq("user_id", uid).order("contacted_at", { ascending: false }).limit(100),
    ])
    setCustomers(c.data ?? [])
    setLogs(comms.data ?? [])
    setLoading(false)
  }, [])

  useEffect(() => {
    supabase.auth.getUser().then(async ({ data }) => {
      if (!data.user) return
      const uid = data.user.id; setUserId(uid)
      const { data: p } = await supabase.from("profiles").select("tenant_id").eq("id", uid).single()
      setTenantId(p?.tenant_id ?? "")
      load(uid)
    })
  }, [load])

  async function save() {
    if (!form.body.trim() && !form.customer_name.trim()) return
    setSaving(true)
    const payload = { ...form, user_id: userId, tenant_id: tenantId }
    const { data } = await supabase.from("auto_communications").insert([payload]).select().single()
    if (data) setLogs(prev => [data, ...prev])
    setSaving(false); setModal(false)
  }

  const filtered = filter === "all" ? logs : logs.filter(l => l.type === filter)

  const todayCount = logs.filter(l => l.contacted_at?.startsWith(new Date().toISOString().split("T")[0])).length

  return (
    <div>
      <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", marginBottom: 28, flexWrap: "wrap", gap: 12 }}>
        <div>
          <h1 style={{ fontSize: 24, fontWeight: 700, margin: 0 }}>Communications</h1>
          <p style={{ color: "#666", fontSize: 14, margin: "4px 0 0" }}>{todayCount} contacts today · {logs.length} total logged</p>
        </div>
        <button onClick={() => { setForm({ ...blank }); setModal(true) }} style={{ display: "flex", alignItems: "center", gap: 8, padding: "10px 18px", background: ACCENT, border: "none", borderRadius: 8, color: "#fff", cursor: "pointer", fontSize: 14, fontWeight: 600 }}>
          <Plus size={16} /> Log Contact
        </button>
      </div>

      {/* Summary */}
      <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(120px, 1fr))", gap: 12, marginBottom: 24 }}>
        {[
          { label: "SMS", key: "sms", color: "#3498db" },
          { label: "Calls", key: "call", color: "#27ae60" },
          { label: "Emails", key: "email", color: "#9b59b6" },
          { label: "Notes", key: "note", color: "#888" },
        ].map(t => (
          <div key={t.key} style={{ background: "#0d0d0d", border: "1px solid #1a1a1a", borderRadius: 10, padding: "12px 14px", cursor: "pointer" }} onClick={() => setFilter(filter === t.key ? "all" : t.key)}>
            <div style={{ fontSize: 11, color: "#555", fontWeight: 700, textTransform: "uppercase", letterSpacing: 0.5, marginBottom: 6 }}>{t.label}</div>
            <div style={{ fontSize: 22, fontWeight: 800, color: filter === t.key ? t.color : "#ccc" }}>{logs.filter(l => l.type === t.key).length}</div>
          </div>
        ))}
      </div>

      {/* Filter tabs */}
      <div style={{ display: "flex", gap: 8, marginBottom: 20 }}>
        {["all", "sms", "call", "email", "note"].map(f => (
          <button key={f} onClick={() => setFilter(f)} style={{ padding: "8px 14px", background: filter === f ? ACCENT : "#1a1a1a", border: `1px solid ${filter === f ? ACCENT : "#2a2a2a"}`, borderRadius: 8, color: filter === f ? "#fff" : "#888", cursor: "pointer", fontSize: 12, fontWeight: 500, textTransform: "capitalize" }}>
            {f}
          </button>
        ))}
      </div>

      {loading ? <div style={{ textAlign: "center", padding: 60, color: "#555" }}>Loading...</div> :
        filtered.length === 0 ? (
          <div style={{ background: "#0d0d0d", border: "1px solid #1a1a1a", borderRadius: 12, padding: 48, textAlign: "center" }}>
            <MessageSquare size={40} color="#333" style={{ marginBottom: 12 }} />
            <p style={{ color: "#666", margin: "0 0 16px", fontSize: 14 }}>No communications logged yet.</p>
          </div>
        ) : (
          <div style={{ display: "flex", flexDirection: "column", gap: 8 }}>
            {filtered.map(log => {
              const color = TYPE_COLOR[log.type] ?? "#888"
              return (
                <div key={log.id} style={{ background: "#0d0d0d", border: "1px solid #1a1a1a", borderRadius: 10, padding: "14px 18px", display: "flex", alignItems: "flex-start", gap: 14, flexWrap: "wrap" }}>
                  <div style={{ width: 36, height: 36, borderRadius: 10, background: color + "18", display: "flex", alignItems: "center", justifyContent: "center", flexShrink: 0 }}>
                    {log.type === "call" ? <Phone size={15} color={color} /> : log.type === "sms" ? <MessageSquare size={15} color={color} /> : <Send size={15} color={color} />}
                  </div>
                  <div style={{ flex: 1, minWidth: 200 }}>
                    <div style={{ display: "flex", alignItems: "center", gap: 8, flexWrap: "wrap" }}>
                      <span style={{ fontWeight: 600, fontSize: 14, color: "#e8e8e8" }}>{log.customer_name || "Unknown"}</span>
                      {log.phone && <span style={{ fontSize: 12, color: "#666" }}>{log.phone}</span>}
                      <span style={{ fontSize: 12, fontWeight: 600, color, padding: "2px 8px", background: color + "18", borderRadius: 99, textTransform: "capitalize" }}>{log.type}</span>
                      <span style={{ fontSize: 11, color: "#555", textTransform: "capitalize" }}>{log.direction}</span>
                    </div>
                    {log.body && <div style={{ fontSize: 13, color: "#aaa", marginTop: 6, lineHeight: 1.5 }}>{log.body}</div>}
                    <div style={{ fontSize: 11, color: "#444", marginTop: 4 }}>
                      {log.contacted_at ? new Date(log.contacted_at).toLocaleString("en-US", { month: "short", day: "numeric", hour: "numeric", minute: "2-digit" }) : ""}
                    </div>
                  </div>
                </div>
              )
            })}
          </div>
        )}

      <Modal open={modal} onClose={() => setModal(false)} title="Log Communication">
        <div style={{ display: "flex", flexDirection: "column", gap: 14 }}>
          <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 12 }}>
            <div>
              <label style={LABEL}>Customer Name</label>
              <input style={INPUT} value={form.customer_name} onChange={e => setForm(p => ({ ...p, customer_name: e.target.value }))} placeholder="Customer name" />
            </div>
            <div>
              <label style={LABEL}>Phone</label>
              <input style={INPUT} value={form.phone} onChange={e => setForm(p => ({ ...p, phone: e.target.value }))} placeholder="(555) 000-0000" />
            </div>
          </div>
          <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 12 }}>
            <div>
              <label style={LABEL}>Type</label>
              <select style={{ ...INPUT, appearance: "none" }} value={form.type} onChange={e => setForm(p => ({ ...p, type: e.target.value }))}>
                {["sms", "call", "email", "note"].map(t => <option key={t} value={t}>{t.toUpperCase()}</option>)}
              </select>
            </div>
            <div>
              <label style={LABEL}>Direction</label>
              <select style={{ ...INPUT, appearance: "none" }} value={form.direction} onChange={e => setForm(p => ({ ...p, direction: e.target.value }))}>
                <option value="outbound">Outbound</option>
                <option value="inbound">Inbound</option>
              </select>
            </div>
          </div>
          <div>
            <label style={LABEL}>Message / Notes</label>
            <textarea style={{ ...INPUT, minHeight: 80, resize: "vertical" }} value={form.body} onChange={e => setForm(p => ({ ...p, body: e.target.value }))} placeholder="What was discussed..." />
          </div>
          <div>
            <label style={LABEL}>Date & Time</label>
            <input style={INPUT} type="datetime-local" value={form.contacted_at} onChange={e => setForm(p => ({ ...p, contacted_at: e.target.value }))} />
          </div>
          <div style={{ display: "flex", gap: 10, justifyContent: "flex-end", marginTop: 8 }}>
            <button onClick={() => setModal(false)} style={{ padding: "10px 20px", background: "transparent", border: "1px solid #2a2a2a", borderRadius: 8, color: "#888", cursor: "pointer", fontSize: 14 }}>Cancel</button>
            <button onClick={save} disabled={saving} style={{ padding: "10px 20px", background: ACCENT, border: "none", borderRadius: 8, color: "#fff", cursor: "pointer", fontSize: 14, fontWeight: 600 }}>
              {saving ? "Saving..." : "Log Contact"}
            </button>
          </div>
        </div>
      </Modal>
    </div>
  )
}
