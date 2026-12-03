"use client"

import { useEffect, useState } from "react"
import { supabase } from "@/lib/supabase"
import { Calendar, Clock, User } from "lucide-react"
import type { DashConfig } from "../layout"

export default function UniversalAppointments() {
  const [items, setItems] = useState<any[]>([])
  const [config, setConfig] = useState<DashConfig | null>(null)
  const [stats, setStats] = useState({ today: 0, week: 0, total: 0 })
  const [loading, setLoading] = useState(true)

  useEffect(() => {
    supabase.auth.getUser().then(async ({ data }) => {
      if (!data.user) return
      const { data: profile } = await supabase.from("profiles").select("tenant_id").eq("id", data.user.id).single()
      if (!profile?.tenant_id) { setLoading(false); return }
      const tid = profile.tenant_id
      const today = new Date().toISOString().split("T")[0]
      const weekAgo = new Date(Date.now() - 7 * 86400000).toISOString().split("T")[0]
      const [{ data: rows }, { data: settings }, { count: todayCount }, { count: weekCount }, { count: totalCount }] = await Promise.all([
        supabase.from("appointments").select("*").eq("tenant_id", tid).order("date", { ascending: false }).limit(100),
        supabase.from("tenant_settings").select("dashboard_config").eq("tenant_id", tid).single(),
        supabase.from("appointments").select("id", { count: "exact", head: true }).eq("tenant_id", tid).eq("date", today),
        supabase.from("appointments").select("id", { count: "exact", head: true }).eq("tenant_id", tid).gte("date", weekAgo),
        supabase.from("appointments").select("id", { count: "exact", head: true }).eq("tenant_id", tid),
      ])
      setItems(rows ?? [])
      setConfig(settings?.dashboard_config as DashConfig)
      setStats({ today: todayCount ?? 0, week: weekCount ?? 0, total: totalCount ?? 0 })
      setLoading(false)
    })
  }, [])

  const label = config?.terminology?.appointments ?? "Appointments"
  const color = config?.color ?? "#6366f1"
  if (loading) return <div style={{ padding: 40, color: "#555", fontSize: 14, textAlign: "center" }}>Loading...</div>

  const STATUS_COLORS: Record<string, string> = {
    confirmed: "#50c8a0", scheduled: "#6366f1", pending: "#f59e0b",
    cancelled: "#e05555", completed: "#444", done: "#444",
  }

  return (
    <div style={{ padding: "24px 20px", maxWidth: 860, margin: "0 auto" }}>
      <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: 20 }}>
        <h2 style={{ fontSize: 20, fontWeight: 800, margin: 0 }}>{label}</h2>
        <div style={{ display: "flex", gap: 12 }}>
          <div style={{ textAlign: "right" }}>
            <div style={{ fontSize: 20, fontWeight: 900, color }}>{stats.today}</div>
            <div style={{ fontSize: 11, color: "#333" }}>today</div>
          </div>
          <div style={{ textAlign: "right" }}>
            <div style={{ fontSize: 20, fontWeight: 900, color: "#50c8a0" }}>{stats.week}</div>
            <div style={{ fontSize: 11, color: "#333" }}>this week</div>
          </div>
          <div style={{ textAlign: "right" }}>
            <div style={{ fontSize: 20, fontWeight: 900, color: "#888" }}>{stats.total}</div>
            <div style={{ fontSize: 11, color: "#333" }}>total</div>
          </div>
        </div>
      </div>

      {items.length === 0 ? (
        <div style={{ textAlign: "center", padding: "80px 0", color: "#333" }}>
          <Calendar size={36} style={{ marginBottom: 16, opacity: 0.2 }} />
          <p style={{ fontSize: 15, fontWeight: 600, color: "#444", marginBottom: 6 }}>No {label.toLowerCase()} yet</p>
          <p style={{ fontSize: 13 }}>They'll appear here after AI calls book them</p>
        </div>
      ) : (
        <div style={{ display: "flex", flexDirection: "column", gap: 6 }}>
          {items.map(a => {
            const statusColor = STATUS_COLORS[a.status?.toLowerCase()] ?? "#444"
            return (
              <div key={a.id} style={{ background: "#080808", border: "1px solid #111", borderRadius: 12, padding: "14px 16px" }}>
                <div style={{ display: "flex", justifyContent: "space-between", alignItems: "flex-start" }}>
                  <div style={{ flex: 1 }}>
                    <div style={{ display: "flex", alignItems: "center", gap: 8, marginBottom: 6 }}>
                      <div style={{ width: 30, height: 30, borderRadius: 8, background: `${color}15`, display: "flex", alignItems: "center", justifyContent: "center" }}>
                        <User size={13} color={color} />
                      </div>
                      <div style={{ fontSize: 14, fontWeight: 700 }}>{a.customer_name || "Customer"}</div>
                    </div>
                    {a.service && <div style={{ fontSize: 13, color: "#555", marginBottom: 4 }}>{a.service}</div>}
                    {a.notes && <div style={{ fontSize: 12, color: "#333" }}>{a.notes}</div>}
                  </div>
                  <div style={{ textAlign: "right", flexShrink: 0, marginLeft: 12 }}>
                    <div style={{ display: "flex", alignItems: "center", gap: 4, justifyContent: "flex-end", marginBottom: 4 }}>
                      <Calendar size={11} color="#444" />
                      <span style={{ fontSize: 12, color: "#555" }}>{a.date || "—"}</span>
                    </div>
                    {a.time && (
                      <div style={{ display: "flex", alignItems: "center", gap: 4, justifyContent: "flex-end", marginBottom: 6 }}>
                        <Clock size={11} color="#444" />
                        <span style={{ fontSize: 12, color: "#555" }}>{a.time}</span>
                      </div>
                    )}
                    {a.status && (
                      <span style={{ fontSize: 10, fontWeight: 700, color: statusColor, textTransform: "uppercase", letterSpacing: 0.5, background: `${statusColor}15`, padding: "2px 8px", borderRadius: 6 }}>
                        {a.status}
                      </span>
                    )}
                  </div>
                </div>
              </div>
            )
          })}
        </div>
      )}
    </div>
  )
}
