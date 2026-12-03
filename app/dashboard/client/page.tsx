"use client"

import { useEffect, useState } from "react"
import { supabase } from "@/lib/supabase"
import Link from "next/link"

const ACCENT = "#4a9edd"

export default function ClientOverview() {
  const [bizName, setBizName]   = useState("My Business")
  const [bizType, setBizType]   = useState("")
  const [callsThisWeek, setCallsThisWeek] = useState(0)
  const [recentCalls, setRecentCalls]     = useState<any[]>([])
  const [loading, setLoading]   = useState(true)
  const dayName = new Date().toLocaleDateString("en-US", { weekday: "long", month: "long", day: "numeric" })

  useEffect(() => {
    supabase.auth.getUser().then(async ({ data: { user } }) => {
      if (!user) return
      const { data: profile } = await supabase
        .from("profiles")
        .select("role, tenant_id, name")
        .eq("id", user.id)
        .single()

      let tenantId = profile?.tenant_id ?? null

      if (tenantId) {
        const { data: tenant } = await supabase.from("tenants").select("name, business_type").eq("id", tenantId).single()
        if (tenant?.name) setBizName(tenant.name)
        if (tenant?.business_type) setBizType(tenant.business_type)
      } else if (profile?.name) {
        setBizName(profile.name)
        setBizType(profile.role ?? "")
      }

      const weekAgo = new Date(Date.now() - 7 * 24 * 60 * 60 * 1000).toISOString()
      const session = await supabase.auth.getSession()
      const token = session.data.session?.access_token ?? ""

      const res = await fetch("/api/client/calls?limit=4", { headers: { authorization: `Bearer ${token}` } })
      const d = await res.json()
      const calls = d.calls ?? []
      setRecentCalls(calls.slice(0, 4))

      const resCount = await fetch(`/api/client/calls?since=${encodeURIComponent(weekAgo)}&countOnly=1`, { headers: { authorization: `Bearer ${token}` } })
      const dc = await resCount.json()
      setCallsThisWeek(dc.count ?? calls.length)
      setLoading(false)
    })
  }, [])

  const sentimentColor: Record<string, string> = { Positive: "#50c8a0", Neutral: "#888", Negative: "#e05555" }

  return (
    <div style={{ padding: "20px 16px", maxWidth: 900, margin: "0 auto" }}>
      <div style={{ marginBottom: 24 }}>
        <h1 style={{ fontSize: 22, fontWeight: 900, marginBottom: 4, color: "#fff" }}>{bizName}</h1>
        <p style={{ color: "#555", fontSize: 13 }}>
          {bizType && <span style={{ textTransform: "capitalize", marginRight: 8, background: "#111", border: "1px solid #1a1a1a", borderRadius: 6, padding: "2px 8px", fontSize: 11 }}>{bizType}</span>}
          {dayName}
        </p>
      </div>

      {/* Stat cards */}
      <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 12, marginBottom: 28 }}>
        {[
          { label: "AI Calls This Week", value: callsThisWeek, color: ACCENT, href: "/dashboard/client/calls" },
          { label: "Marketing", value: "Post", color: "#8060e0", href: "/dashboard/client/photos" },
          { label: "Customers", value: "View", color: "#50c8a0", href: "/dashboard/client/customers" },
          { label: "Reviews", value: "Manage", color: "#e07030", href: "/dashboard/client/reviews" },
        ].map(s => (
          <Link key={s.label} href={s.href} style={{ textDecoration: "none" }}>
            <div style={{ background: "#0a0a0a", border: "1px solid #111", borderRadius: 14, padding: 16, cursor: "pointer" }}>
              <div style={{ marginBottom: 10 }}>
                <span style={{ color: "#555", fontSize: 11, fontWeight: 600, textTransform: "uppercase", letterSpacing: 0.5 }}>{s.label}</span>
              </div>
              <div style={{ fontSize: 28, fontWeight: 900, color: s.color }}>{loading && typeof s.value === "number" ? "—" : s.value}</div>
            </div>
          </Link>
        ))}
      </div>

      {/* Recent calls */}
      <div style={{ background: "#0a0a0a", border: "1px solid #111", borderRadius: 14, overflow: "hidden", marginBottom: 20 }}>
        <div style={{ padding: "16px 20px", borderBottom: "1px solid #111", display: "flex", justifyContent: "space-between", alignItems: "center" }}>
          <span style={{ fontWeight: 700, fontSize: 14, color: "#fff" }}>Recent AI Calls</span>
          <Link href="/dashboard/client/calls" style={{ color: ACCENT, fontSize: 12, textDecoration: "none", fontWeight: 600 }}>All calls →</Link>
        </div>
        {loading && <div style={{ padding: 20, color: "#555", fontSize: 13 }}>Loading...</div>}
        {!loading && recentCalls.length === 0 && (
          <div style={{ padding: 24, color: "#333", fontSize: 13, textAlign: "center" }}>No calls yet — they'll appear here automatically.</div>
        )}
        {recentCalls.map((c, i) => (
          <div key={c.id ?? i} style={{ padding: "14px 20px", borderBottom: i < recentCalls.length - 1 ? "1px solid #0f0f0f" : "none", display: "flex", justifyContent: "space-between", alignItems: "center" }}>
            <div>
              <div style={{ fontSize: 14, fontWeight: 600, color: "#fff", marginBottom: 2 }}>{c.from_number ?? "Unknown"}</div>
              <div style={{ fontSize: 12, color: "#555" }}>{c.summary ? c.summary.slice(0, 80) + (c.summary.length > 80 ? "…" : "") : "No summary"}</div>
            </div>
            <div style={{ textAlign: "right", flexShrink: 0, marginLeft: 12 }}>
              <div style={{ fontSize: 12, fontWeight: 600, color: sentimentColor[c.sentiment ?? ""] ?? "#555" }}>
                {c.sentiment ?? "—"}
              </div>
              <div style={{ fontSize: 11, color: "#444", marginTop: 2 }}>
                {c.duration ? `${Math.round(c.duration / 60)}m ${c.duration % 60}s` : ""}
              </div>
            </div>
          </div>
        ))}
      </div>

      {/* Quick actions */}
      <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 10 }}>
        {[
          { label: "Post to Social Media", href: "/dashboard/client/photos", desc: "AI writes captions, post everywhere" },
          { label: "View Customers", href: "/dashboard/client/customers", desc: "Profiles built from AI calls" },
        ].map(q => (
          <Link key={q.label} href={q.href} style={{ textDecoration: "none" }}>
            <div style={{ background: "#0a0a0a", border: "1px solid #111", borderRadius: 12, padding: "14px 16px" }}>
              <div style={{ fontSize: 13, fontWeight: 700, color: "#fff", marginBottom: 3 }}>{q.label}</div>
              <div style={{ fontSize: 11, color: "#444" }}>{q.desc}</div>
            </div>
          </Link>
        ))}
      </div>
    </div>
  )
}
