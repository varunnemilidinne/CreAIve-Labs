"use client"

import { useEffect, useState } from "react"
import { supabase } from "@/lib/supabase"

interface RebookRequest {
  id: string; customer_phone: string; customer_name: string; business_type: string; sent_at: string
}

const bizColor: Record<string, string> = { landscaping: "#50c8a0", contractor: "#e07030", restaurant: "#e05555", grooming: "#c47a2b" }
const bizAbbr: Record<string, string> = { landscaping: "LS", contractor: "CT", restaurant: "RS", grooming: "WG" }

export default function SMSActivityPage() {
  const [rebooks, setRebooks] = useState<RebookRequest[]>([])
  const [reviews, setReviews] = useState<any[]>([])
  const [loading, setLoading] = useState(true)
  const [tab, setTab] = useState<"rebook" | "review">("rebook")

  useEffect(() => {
    Promise.all([
      supabase.from("rebook_requests").select("*").order("sent_at", { ascending: false }).limit(200),
      supabase.from("review_requests").select("*").order("sent_at", { ascending: false }).limit(200),
    ]).then(([r, rev]) => {
      setRebooks(r.data ?? [])
      setReviews(rev.data ?? [])
      setLoading(false)
    })
  }, [])

  const data = tab === "rebook" ? rebooks : reviews
  const total = tab === "rebook" ? rebooks.length : reviews.length

  return (
    <div style={{ padding: 32 }}>
      <div style={{ marginBottom: 28 }}>
        <h1 style={{ fontSize: 24, fontWeight: 800, marginBottom: 4 }}>SMS Activity</h1>
        <p style={{ color: "#555", fontSize: 14 }}>All automated SMS messages sent by your AI system</p>
      </div>

      <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr 1fr", gap: 12, marginBottom: 28 }}>
        {[
          { label: "Rebook Reminders", value: rebooks.length, color: "#e07030", desc: "Sent 6–7 weeks after last service" },
          { label: "Review Requests", value: reviews.length, color: "#8060e0", desc: "Sent after every completed job" },
          { label: "Total SMS Sent", value: rebooks.length + reviews.length, color: "#4a9edd", desc: "All automated messages" },
        ].map(s => (
          <div key={s.label} style={{ background: "#0a0a0a", border: "1px solid #1a1a1a", borderRadius: 14, padding: 18 }}>
            <div style={{ marginBottom: 10 }}>
              <span style={{ fontSize: 28, fontWeight: 900, color: s.color }}>{loading ? "—" : s.value}</span>
            </div>
            <div style={{ fontSize: 13, fontWeight: 700, color: "#fff", marginBottom: 4 }}>{s.label}</div>
            <div style={{ fontSize: 11, color: "#444" }}>{s.desc}</div>
          </div>
        ))}
      </div>

      <div style={{ display: "flex", gap: 8, marginBottom: 20 }}>
        {([["rebook", "Rebook Reminders"], ["review", "Review Requests"]] as const).map(([key, label]) => (
          <button key={key} onClick={() => setTab(key)} style={{
            padding: "8px 18px", borderRadius: 8, border: "1px solid",
            borderColor: tab === key ? "#8060e0" : "#1a1a1a",
            background: tab === key ? "#8060e022" : "transparent",
            color: tab === key ? "#8060e0" : "#555",
            fontSize: 13, fontWeight: 600, cursor: "pointer"
          }}>{label} ({key === "rebook" ? rebooks.length : reviews.length})</button>
        ))}
      </div>

      <div style={{ background: "#0a0a0a", border: "1px solid #1a1a1a", borderRadius: 14, overflow: "hidden" }}>
        <div style={{ padding: "12px 20px", borderBottom: "1px solid #111", display: "flex", justifyContent: "space-between", alignItems: "center" }}>
          <span style={{ fontSize: 12, fontWeight: 700, color: "#555", textTransform: "uppercase", letterSpacing: 0.5 }}>
            {tab === "rebook" ? "Rebook Reminders" : "Review Requests"} — {total} total
          </span>
        </div>

        {loading && <div style={{ padding: 24, color: "#555", fontSize: 14 }}>Loading...</div>}
        {!loading && data.length === 0 && <div style={{ padding: 24, color: "#333", fontSize: 14 }}>No SMS sent yet.</div>}

        {data.map((item, i) => (
          <div key={item.id} style={{ padding: "13px 20px", borderBottom: i < data.length - 1 ? "1px solid #111" : "none", display: "flex", justifyContent: "space-between", alignItems: "center" }}>
            <div style={{ display: "flex", alignItems: "center", gap: 14 }}>
              <div style={{ width: 32, height: 32, borderRadius: 8, background: (bizColor[item.business_type] ?? "#555") + "22", display: "flex", alignItems: "center", justifyContent: "center", flexShrink: 0 }}>
                <span style={{ fontSize: 10, fontWeight: 900, color: bizColor[item.business_type] ?? "#555" }}>{bizAbbr[item.business_type] ?? "TX"}</span>
              </div>
              <div>
                <div style={{ fontSize: 14, fontWeight: 600, color: "#fff" }}>
                  {item.customer_name || item.customer_phone}
                </div>
                <div style={{ fontSize: 12, color: "#555" }}>
                  {item.customer_phone}
                  {(item as any).pet_name ? ` · ${(item as any).pet_name}` : ""}
                  {(item as any).business_name ? ` · ${(item as any).business_name}` : ""}
                </div>
              </div>
            </div>
            <div style={{ textAlign: "right" }}>
              <div style={{ fontSize: 11, color: bizColor[item.business_type] ?? "#555", fontWeight: 700, textTransform: "uppercase", marginBottom: 2 }}>{item.business_type}</div>
              <div style={{ fontSize: 11, color: "#444" }}>
                {new Date(item.sent_at).toLocaleDateString()} {new Date(item.sent_at).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" })}
              </div>
            </div>
          </div>
        ))}
      </div>
    </div>
  )
}
