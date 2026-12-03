"use client"

import { useEffect, useState } from "react"
import { supabase } from "@/lib/supabase"
import { Users, Mail, Phone } from "lucide-react"
import type { DashConfig } from "../layout"

export default function UniversalStaff() {
  const [items, setItems] = useState<any[]>([])
  const [config, setConfig] = useState<DashConfig | null>(null)
  const [loading, setLoading] = useState(true)

  useEffect(() => {
    supabase.auth.getUser().then(async ({ data }) => {
      if (!data.user) return
      const { data: profile } = await supabase.from("profiles").select("tenant_id").eq("id", data.user.id).single()
      if (!profile?.tenant_id) { setLoading(false); return }
      const tid = profile.tenant_id
      const [{ data: rows }, { data: settings }] = await Promise.all([
        supabase.from("profiles").select("*").eq("tenant_id", tid),
        supabase.from("tenant_settings").select("dashboard_config").eq("tenant_id", tid).single(),
      ])
      setItems(rows ?? [])
      setConfig(settings?.dashboard_config as DashConfig)
      setLoading(false)
    })
  }, [])

  const label = config?.terminology?.staff ?? "Staff"
  const color = config?.color ?? "#6366f1"
  if (loading) return <div style={{ padding: 40, color: "#555", fontSize: 14, textAlign: "center" }}>Loading...</div>

  const ROLE_COLORS: Record<string, string> = {
    admin: "#6366f1", manager: "#f59e0b", staff: "#50c8a0",
    owner: "#e05555", universal: "#50c8a0",
  }

  return (
    <div style={{ padding: "24px 20px", maxWidth: 860, margin: "0 auto" }}>
      <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: 20 }}>
        <h2 style={{ fontSize: 20, fontWeight: 800, margin: 0 }}>{label}</h2>
        <div style={{ textAlign: "right" }}>
          <div style={{ fontSize: 20, fontWeight: 900, color }}>{items.length}</div>
          <div style={{ fontSize: 11, color: "#333" }}>members</div>
        </div>
      </div>

      {items.length === 0 ? (
        <div style={{ textAlign: "center", padding: "80px 0", color: "#333" }}>
          <Users size={36} style={{ marginBottom: 16, opacity: 0.2 }} />
          <p style={{ fontSize: 15, fontWeight: 600, color: "#444", marginBottom: 6 }}>No {label.toLowerCase()} members yet</p>
          <p style={{ fontSize: 13 }}>Team members will appear here when they join</p>
        </div>
      ) : (
        <div style={{ display: "flex", flexDirection: "column", gap: 6 }}>
          {items.map(s => {
            const roleColor = ROLE_COLORS[s.role?.toLowerCase()] ?? "#444"
            return (
              <div key={s.id} style={{ background: "#080808", border: "1px solid #111", borderRadius: 12, padding: "14px 16px", display: "flex", justifyContent: "space-between", alignItems: "center" }}>
                <div style={{ flex: 1 }}>
                  <div style={{ display: "flex", alignItems: "center", gap: 10, marginBottom: 6 }}>
                    <div style={{ width: 34, height: 34, borderRadius: 10, background: `${color}20`, display: "flex", alignItems: "center", justifyContent: "center", fontSize: 13, fontWeight: 800, color }}>
                      {(s.name || "?")[0].toUpperCase()}
                    </div>
                    <div>
                      <div style={{ fontSize: 14, fontWeight: 700 }}>{s.name || "Team Member"}</div>
                      {s.role && (
                        <span style={{ fontSize: 10, fontWeight: 700, color: roleColor, textTransform: "uppercase", letterSpacing: 0.5, background: `${roleColor}15`, padding: "1px 7px", borderRadius: 5 }}>
                          {s.role}
                        </span>
                      )}
                    </div>
                  </div>
                  <div style={{ display: "flex", gap: 14, flexWrap: "wrap", marginLeft: 44 }}>
                    {s.email && (
                      <div style={{ display: "flex", alignItems: "center", gap: 5, fontSize: 12, color: "#444" }}>
                        <Mail size={11} /> {s.email}
                      </div>
                    )}
                    {s.phone && (
                      <div style={{ display: "flex", alignItems: "center", gap: 5, fontSize: 12, color: "#444" }}>
                        <Phone size={11} /> {s.phone}
                      </div>
                    )}
                  </div>
                </div>
                <div style={{ fontSize: 11, color: "#50c8a0", fontWeight: 700, flexShrink: 0 }}>Active</div>
              </div>
            )
          })}
        </div>
      )}
    </div>
  )
}
