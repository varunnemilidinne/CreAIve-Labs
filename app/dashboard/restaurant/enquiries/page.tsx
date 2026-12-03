"use client"

import { useEffect, useState } from "react"
import { supabase } from "@/lib/supabase"
import { Phone, Calendar, MapPin, Users, MessageSquare, CheckCircle, Clock, ChevronDown, ChevronUp } from "lucide-react"

interface Enquiry {
  id: string
  customer_name: string | null
  customer_phone: string
  inquiry_type: string
  details: string | null
  requested_date: string | null
  requested_time: string | null
  address: string | null
  guest_count: string | null
  status: string
  created_at: string
}

const TYPE_LABEL: Record<string, string> = {
  banquet: "Banquet Hall",
  catering: "Catering",
  pricing: "Pricing",
  general: "General",
}

function cleanDetails(details: string | null): string {
  if (!details) return ""
  const trimmed = details.trim()
  // If stored as raw JSON or markdown-wrapped JSON, extract the human-readable "details" field
  const jsonStr = trimmed.replace(/^```json\s*|\s*```$/g, "").trim()
  try {
    const obj = JSON.parse(jsonStr)
    if (typeof obj === "object" && obj.details) return obj.details
    return trimmed
  } catch {
    return trimmed
  }
}

function getNameFromDetails(enq: { customer_name: string | null; details: string | null }): string | null {
  if (enq.customer_name) return enq.customer_name
  const jsonStr = (enq.details ?? "").replace(/^```json\s*|\s*```$/g, "").trim()
  try {
    const obj = JSON.parse(jsonStr)
    return obj.customer_name || null
  } catch { return null }
}

const STATUS_STYLE: Record<string, { bg: string; color: string; label: string }> = {
  new: { bg: "#e0555520", color: "#e05555", label: "New" },
  contacted: { bg: "#e0703020", color: "#e07030", label: "Contacted" },
  resolved: { bg: "#50c8a020", color: "#50c8a0", label: "Resolved" },
}

export default function EnquiriesPage() {
  const [enquiries, setEnquiries] = useState<Enquiry[]>([])
  const [loading, setLoading] = useState(true)
  const [expanded, setExpanded] = useState<string | null>(null)
  const [updating, setUpdating] = useState<string | null>(null)
  const [filter, setFilter] = useState<string>("all")

  useEffect(() => {
    loadEnquiries()

    const channel = supabase.channel("enquiries-realtime")
      .on("postgres_changes", { event: "INSERT", schema: "public", table: "enquiries" }, (payload) => {
        setEnquiries(prev => [payload.new as Enquiry, ...prev])
      })
      .subscribe()

    return () => { supabase.removeChannel(channel) }
  }, [])

  async function loadEnquiries() {
    const { data: { session } } = await supabase.auth.getSession()
    const res = await fetch("/api/restaurant/enquiries", {
      headers: { "Authorization": `Bearer ${session?.access_token ?? ""}` }
    })
    const data = await res.json()
    setEnquiries(data.enquiries ?? [])
    setLoading(false)
  }

  async function updateStatus(id: string, status: string) {
    setUpdating(id)
    const { data: { session } } = await supabase.auth.getSession()
    await fetch("/api/restaurant/enquiries", {
      method: "PATCH",
      headers: { "Content-Type": "application/json", "Authorization": `Bearer ${session?.access_token ?? ""}` },
      body: JSON.stringify({ id, status }),
    })
    setEnquiries(prev => prev.map(e => e.id === id ? { ...e, status } : e))
    setUpdating(null)
  }

  const filtered = filter === "all" ? enquiries : enquiries.filter(e => e.status === filter)
  const newCount = enquiries.filter(e => e.status === "new").length

  const typeIcons: Record<string, React.ReactNode> = {
    banquet: <Users size={14} />,
    catering: <MessageSquare size={14} />,
    pricing: <MessageSquare size={14} />,
    reservation: <Calendar size={14} />,
    general: <MessageSquare size={14} />,
  }

  return (
    <div style={{ padding: 32, maxWidth: 900 }}>
      <div style={{ display: "flex", justifyContent: "space-between", alignItems: "flex-start", marginBottom: 28 }}>
        <div>
          <h1 style={{ fontSize: 24, fontWeight: 800, marginBottom: 4 }}>Enquiries</h1>
          <p style={{ color: "var(--c-dim)", fontSize: 14 }}>Banquet, catering, pricing and general inquiries from AI calls</p>
        </div>
        {newCount > 0 && (
          <div style={{ background: "#e0555520", border: "1px solid #e05555", borderRadius: 10, padding: "8px 16px", color: "#e05555", fontWeight: 700, fontSize: 14 }}>
            {newCount} new
          </div>
        )}
      </div>

      {/* Stats */}
      <div style={{ display: "grid", gridTemplateColumns: "repeat(4, 1fr)", gap: 12, marginBottom: 24 }}>
        {[
          { label: "Total", value: enquiries.length, color: "var(--c-muted)" },
          { label: "New", value: enquiries.filter(e => e.status === "new").length, color: "#e05555" },
          { label: "Contacted", value: enquiries.filter(e => e.status === "contacted").length, color: "#e07030" },
          { label: "Resolved", value: enquiries.filter(e => e.status === "resolved").length, color: "#50c8a0" },
        ].map(s => (
          <div key={s.label} style={{ background: "var(--c-bg)", border: "1px solid var(--c-raised)", borderRadius: 12, padding: 16 }}>
            <div style={{ fontSize: 22, fontWeight: 800, color: s.color }}>{s.value}</div>
            <div style={{ fontSize: 12, color: "var(--c-dim)", marginTop: 2 }}>{s.label}</div>
          </div>
        ))}
      </div>

      {/* Filter */}
      <div style={{ display: "flex", gap: 8, marginBottom: 20 }}>
        {["all", "new", "contacted", "resolved"].map(f => (
          <button key={f} onClick={() => setFilter(f)} style={{
            padding: "6px 14px", borderRadius: 8, border: "1px solid",
            borderColor: filter === f ? "#800000" : "var(--c-subtle)",
            background: filter === f ? "#800000" : "transparent",
            color: filter === f ? "#fff" : "var(--c-dim)",
            fontSize: 13, fontWeight: 600, cursor: "pointer", textTransform: "capitalize"
          }}>{f}</button>
        ))}
      </div>

      {loading && <p style={{ color: "#555", fontSize: 14 }}>Loading enquiries...</p>}

      {!loading && filtered.length === 0 && (
        <div style={{ background: "var(--c-bg)", border: "1px solid var(--c-raised)", borderRadius: 14, padding: 48, textAlign: "center" }}>
          <MessageSquare size={32} color="var(--c-border)" style={{ margin: "0 auto 12px" }} />
          <p style={{ color: "var(--c-dim)", fontSize: 14 }}>No enquiries yet. They appear here automatically when someone calls about banquets, catering, or pricing.</p>
        </div>
      )}

      <div style={{ display: "flex", flexDirection: "column", gap: 10 }}>
        {filtered.map(enq => {
          const s = STATUS_STYLE[enq.status] ?? STATUS_STYLE.new
          const isOpen = expanded === enq.id
          return (
            <div key={enq.id} style={{ background: "var(--c-bg)", border: `1px solid ${enq.status === "new" ? "#e0555540" : "var(--c-raised)"}`, borderRadius: 12, overflow: "hidden" }}>
              {/* Header row */}
              <div
                onClick={() => setExpanded(isOpen ? null : enq.id)}
                style={{ padding: "14px 16px", display: "flex", alignItems: "center", gap: 12, cursor: "pointer" }}
              >
                <div style={{ display: "flex", alignItems: "center", gap: 6, background: "#161616", borderRadius: 6, padding: "4px 10px", fontSize: 12, color: "#888", whiteSpace: "nowrap" }}>
                  {typeIcons[enq.inquiry_type] ?? <MessageSquare size={14} />}
                  <span style={{ marginLeft: 4 }}>{TYPE_LABEL[enq.inquiry_type] ?? enq.inquiry_type}</span>
                </div>

                <div style={{ flex: 1, minWidth: 0 }}>
                  <div style={{ fontSize: 14, fontWeight: 600, color: "var(--c-text)" }}>
                    {getNameFromDetails(enq) || enq.customer_phone}
                  </div>
                  {getNameFromDetails(enq) && <div style={{ fontSize: 12, color: "var(--c-dim)" }}>{enq.customer_phone}</div>}
                </div>

                <div style={{ fontSize: 11, color: "var(--c-faint)", whiteSpace: "nowrap" }}>
                  {new Date(enq.created_at).toLocaleDateString([], { month: "short", day: "numeric" })}
                  {" "}
                  {new Date(enq.created_at).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" })}
                </div>

                <span style={{ background: s.bg, color: s.color, borderRadius: 20, padding: "2px 10px", fontSize: 11, fontWeight: 700, whiteSpace: "nowrap" }}>
                  {s.label}
                </span>

                {isOpen ? <ChevronUp size={16} color="#555" /> : <ChevronDown size={16} color="#555" />}
              </div>

              {/* Expanded details */}
              {isOpen && (
                <div style={{ borderTop: "1px solid var(--c-raised)", padding: "16px" }}>
                  {enq.details && (
                    <div style={{ background: "var(--c-surface)", borderRadius: 8, padding: "10px 14px", marginBottom: 14, fontSize: 13, color: "var(--c-muted)", lineHeight: 1.6 }}>
                      {cleanDetails(enq.details)}
                    </div>
                  )}
                  <div style={{ display: "grid", gridTemplateColumns: "repeat(2, 1fr)", gap: 10, marginBottom: 14 }}>
                    {[
                      { icon: <Calendar size={13} />, label: "Date", value: enq.requested_date },
                      { icon: <Clock size={13} />, label: "Time", value: enq.requested_time },
                      { icon: <MapPin size={13} />, label: "Address", value: enq.address },
                      { icon: <Users size={13} />, label: "Guests", value: enq.guest_count },
                    ].filter(f => f.value).map(f => (
                      <div key={f.label} style={{ display: "flex", alignItems: "center", gap: 8, fontSize: 13, color: "#888" }}>
                        <span style={{ color: "#555" }}>{f.icon}</span>
                        <span style={{ color: "#555" }}>{f.label}:</span>
                        <span style={{ color: "#ccc" }}>{f.value}</span>
                      </div>
                    ))}
                  </div>
                  <div style={{ display: "flex", gap: 8, alignItems: "center" }}>
                    <a href={`tel:${enq.customer_phone}`} style={{
                      display: "flex", alignItems: "center", gap: 6, background: "var(--c-raised)", border: "1px solid var(--c-border)",
                      borderRadius: 8, padding: "7px 14px", color: "#4a9edd", fontSize: 13, fontWeight: 600, textDecoration: "none"
                    }}>
                      <Phone size={13} /> Call Back
                    </a>
                    {enq.status !== "contacted" && (
                      <button onClick={() => updateStatus(enq.id, "contacted")} disabled={updating === enq.id} style={{
                        background: "#e0703020", border: "1px solid #e0703040", borderRadius: 8,
                        padding: "7px 14px", color: "#e07030", fontSize: 13, fontWeight: 600, cursor: "pointer",
                        opacity: updating === enq.id ? 0.5 : 1
                      }}>Mark Contacted</button>
                    )}
                    {enq.status !== "resolved" && (
                      <button onClick={() => updateStatus(enq.id, "resolved")} disabled={updating === enq.id} style={{
                        background: "#50c8a020", border: "1px solid #50c8a040", borderRadius: 8,
                        padding: "7px 14px", color: "#50c8a0", fontSize: 13, fontWeight: 600, cursor: "pointer",
                        opacity: updating === enq.id ? 0.5 : 1
                      }}>
                        <CheckCircle size={13} style={{ display: "inline", marginRight: 4 }} />
                        Resolve
                      </button>
                    )}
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
