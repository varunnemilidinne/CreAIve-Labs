"use client"

import { useEffect, useState } from "react"
import { supabase } from "@/lib/supabase"
import { Briefcase, User } from "lucide-react"
import type { DashConfig } from "../layout"

export default function UniversalJobs() {
  const [items, setItems] = useState<any[]>([])
  const [config, setConfig] = useState<DashConfig | null>(null)
  const [stats, setStats] = useState({ active: 0, completed: 0, total: 0 })
  const [loading, setLoading] = useState(true)

  useEffect(() => {
    supabase.auth.getUser().then(async ({ data }) => {
      if (!data.user) return
      const { data: profile } = await supabase.from("profiles").select("tenant_id").eq("id", data.user.id).single()
      if (!profile?.tenant_id) { setLoading(false); return }
      const tid = profile.tenant_id
      const [{ data: rows }, { data: settings }, { count: activeCount }, { count: doneCount }, { count: totalCount }] = await Promise.all([
        supabase.from("jobs").select("*").eq("tenant_id", tid).order("created_at", { ascending: false }).limit(100),
        supabase.from("tenant_settings").select("dashboard_config").eq("tenant_id", tid).single(),
        supabase.from("jobs").select("id", { count: "exact", head: true }).eq("tenant_id", tid).eq("status", "active"),
        supabase.from("jobs").select("id", { count: "exact", head: true }).eq("tenant_id", tid).eq("status", "completed"),
        supabase.from("jobs").select("id", { count: "exact", head: true }).eq("tenant_id", tid),
      ])
      setItems(rows ?? [])
      setConfig(settings?.dashboard_config as DashConfig)
      setStats({ active: activeCount ?? 0, completed: doneCount ?? 0, total: totalCount ?? 0 })
      setLoading(false)
    })
  }, [])

  const label = config?.terminology?.jobs ?? "Jobs"
  const color = config?.color ?? "#6366f1"
  if (loading) return <div style={{ padding: 40, color: "#555", fontSize: 14, textAlign: "center" }}>Loading...</div>

  const STATUS_COLORS: Record<string, string> = {
    active: "#50c8a0", open: "#6366f1", pending: "#f59e0b",
    completed: "#444", done: "#444", cancelled: "#e05555", closed: "#333",
  }

  return (
    <div style={{ padding: "24px 20px", maxWidth: 860, margin: "0 auto" }}>
      <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: 20 }}>
        <h2 style={{ fontSize: 20, fontWeight: 800, margin: 0 }}>{label}</h2>
        <div style={{ display: "flex", gap: 12 }}>
          <div style={{ textAlign: "right" }}>
            <div style={{ fontSize: 20, fontWeight: 900, color: "#50c8a0" }}>{stats.active}</div>
            <div style={{ fontSize: 11, color: "#333" }}>active</div>
          </div>
          <div style={{ textAlign: "right" }}>
            <div style={{ fontSize: 20, fontWeight: 900, color: "#444" }}>{stats.completed}</div>
            <div style={{ fontSize: 11, color: "#333" }}>completed</div>
          </div>
          <div style={{ textAlign: "right" }}>
            <div style={{ fontSize: 20, fontWeight: 900, color }}>{stats.total}</div>
            <div style={{ fontSize: 11, color: "#333" }}>total</div>
          </div>
        </div>
      </div>

      {items.length === 0 ? (
        <div style={{ textAlign: "center", padding: "80px 0", color: "#333" }}>
          <Briefcase size={36} style={{ marginBottom: 16, opacity: 0.2 }} />
          <p style={{ fontSize: 15, fontWeight: 600, color: "#444", marginBottom: 6 }}>No {label.toLowerCase()} yet</p>
          <p style={{ fontSize: 13 }}>They'll appear here after AI calls log them</p>
        </div>
      ) : (
        <div style={{ display: "flex", flexDirection: "column", gap: 6 }}>
          {items.map(j => {
            const statusColor = STATUS_COLORS[j.status?.toLowerCase()] ?? "#444"
            return (
              <div key={j.id} style={{ background: "#080808", border: `1px solid ${j.status === "active" || j.status === "open" ? "#50c8a015" : "#111"}`, borderRadius: 12, padding: "14px 16px" }}>
                <div style={{ display: "flex", justifyContent: "space-between", alignItems: "flex-start" }}>
                  <div style={{ flex: 1 }}>
                    <div style={{ display: "flex", alignItems: "center", gap: 8, marginBottom: 4 }}>
                      <div style={{ width: 30, height: 30, borderRadius: 8, background: `${color}15`, display: "flex", alignItems: "center", justifyContent: "center" }}>
                        <Briefcase size={13} color={color} />
                      </div>
                      <div style={{ fontSize: 14, fontWeight: 700 }}>{j.title || j.description || label.slice(0, -1)}</div>
                    </div>
                    {j.customer_name && (
                      <div style={{ display: "flex", alignItems: "center", gap: 5, fontSize: 12, color: "#444", marginBottom: 2 }}>
                        <User size={11} /> {j.customer_name}
                      </div>
                    )}
                    {j.description && j.title && <div style={{ fontSize: 12, color: "#333", marginTop: 4 }}>{j.description}</div>}
                  </div>
                  <div style={{ textAlign: "right", flexShrink: 0, marginLeft: 12 }}>
                    {j.status && (
                      <span style={{ fontSize: 10, fontWeight: 700, color: statusColor, textTransform: "uppercase", letterSpacing: 0.5, background: `${statusColor}15`, padding: "2px 8px", borderRadius: 6, display: "inline-block", marginBottom: 6 }}>
                        {j.status}
                      </span>
                    )}
                    <div style={{ fontSize: 11, color: "#222" }}>
                      {new Date(j.created_at).toLocaleDateString("en-US", { month: "short", day: "numeric" })}
                    </div>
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
