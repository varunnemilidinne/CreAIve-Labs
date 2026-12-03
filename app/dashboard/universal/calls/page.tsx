"use client"

import { useEffect, useState } from "react"
import { supabase } from "@/lib/supabase"
import { Phone, Clock, User } from "lucide-react"

export default function UniversalCalls() {
  const [calls, setCalls] = useState<any[]>([])
  const [stats, setStats] = useState({ today: 0, week: 0, total: 0 })
  const [loading, setLoading] = useState(true)

  useEffect(() => {
    supabase.auth.getUser().then(async ({ data }) => {
      if (!data.user) return
      const { data: profile } = await supabase.from("profiles").select("tenant_id").eq("id", data.user.id).single()
      if (!profile?.tenant_id) { setLoading(false); return }
      const tid = profile.tenant_id
      const today = new Date(); today.setHours(0, 0, 0, 0)
      const weekAgo = new Date(Date.now() - 7 * 86400000).toISOString()
      const [{ data: rows }, { count: todayCount }, { count: weekCount }, { count: totalCount }] = await Promise.all([
        supabase.from("calls").select("*").eq("tenant_id", tid).order("created_at", { ascending: false }).limit(50),
        supabase.from("calls").select("id", { count: "exact", head: true }).eq("tenant_id", tid).gte("created_at", today.toISOString()),
        supabase.from("calls").select("id", { count: "exact", head: true }).eq("tenant_id", tid).gte("created_at", weekAgo),
        supabase.from("calls").select("id", { count: "exact", head: true }).eq("tenant_id", tid),
      ])
      setCalls(rows ?? [])
      setStats({ today: todayCount ?? 0, week: weekCount ?? 0, total: totalCount ?? 0 })
      setLoading(false)
    })
  }, [])

  if (loading) return <div style={{ padding: 40, color: "#555", fontSize: 14, textAlign: "center" }}>Loading...</div>

  return (
    <div style={{ padding: "24px 20px", maxWidth: 860, margin: "0 auto" }}>
      <h2 style={{ fontSize: 20, fontWeight: 800, marginBottom: 20 }}>AI Call Logs</h2>

      {/* Stats */}
      <div style={{ display: "grid", gridTemplateColumns: "repeat(3, 1fr)", gap: 10, marginBottom: 24 }}>
        {[
          { label: "Today", value: stats.today, color: "#6366f1" },
          { label: "This Week", value: stats.week, color: "#50c8a0" },
          { label: "All Time", value: stats.total, color: "#888" },
        ].map(s => (
          <div key={s.label} style={{ background: "#080808", border: "1px solid #111", borderRadius: 14, padding: "16px" }}>
            <div style={{ fontSize: 11, color: "#444", fontWeight: 600, textTransform: "uppercase", letterSpacing: 0.5, marginBottom: 8 }}>{s.label}</div>
            <div style={{ fontSize: 28, fontWeight: 900, color: s.color }}>{s.value}</div>
          </div>
        ))}
      </div>

      {calls.length === 0 ? (
        <div style={{ textAlign: "center", padding: "80px 0", color: "#333" }}>
          <Phone size={36} style={{ marginBottom: 16, opacity: 0.2 }} />
          <p style={{ fontSize: 15, fontWeight: 600, color: "#444", marginBottom: 6 }}>No calls yet</p>
          <p style={{ fontSize: 13 }}>Your AI receptionist will log every call here automatically</p>
        </div>
      ) : (
        <div style={{ display: "flex", flexDirection: "column", gap: 8 }}>
          {calls.map(c => (
            <div key={c.id} style={{ background: "#080808", border: "1px solid #111", borderRadius: 12, padding: "16px" }}>
              <div style={{ display: "flex", justifyContent: "space-between", alignItems: "flex-start", gap: 12 }}>
                <div style={{ flex: 1 }}>
                  <div style={{ display: "flex", alignItems: "center", gap: 8, marginBottom: 6 }}>
                    <div style={{ width: 32, height: 32, borderRadius: 10, background: "#6366f115", display: "flex", alignItems: "center", justifyContent: "center" }}>
                      <User size={14} color="#6366f1" />
                    </div>
                    <div>
                      <div style={{ fontSize: 14, fontWeight: 700 }}>{c.caller_name || c.from_number || "Unknown Caller"}</div>
                      {c.from_number && c.caller_name && <div style={{ fontSize: 11, color: "#444" }}>{c.from_number}</div>}
                    </div>
                  </div>
                  {c.summary && <p style={{ fontSize: 13, color: "#555", lineHeight: 1.6, margin: 0 }}>{c.summary}</p>}
                </div>
                <div style={{ textAlign: "right", flexShrink: 0 }}>
                  {c.duration_seconds && (
                    <div style={{ display: "flex", alignItems: "center", gap: 4, justifyContent: "flex-end", color: "#50c8a0", fontSize: 12, fontWeight: 700, marginBottom: 4 }}>
                      <Clock size={11} />
                      {Math.floor(c.duration_seconds / 60)}m {c.duration_seconds % 60}s
                    </div>
                  )}
                  <div style={{ fontSize: 11, color: "#333" }}>
                    {new Date(c.created_at).toLocaleDateString("en-US", { month: "short", day: "numeric" })}
                  </div>
                  <div style={{ fontSize: 11, color: "#222" }}>
                    {new Date(c.created_at).toLocaleTimeString("en-US", { hour: "numeric", minute: "2-digit" })}
                  </div>
                </div>
              </div>
            </div>
          ))}
        </div>
      )}
    </div>
  )
}
