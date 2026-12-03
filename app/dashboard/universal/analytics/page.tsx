"use client"

import { useEffect, useState } from "react"
import { supabase } from "@/lib/supabase"
import { TrendingUp, Phone, Users, Calendar, Package } from "lucide-react"
import type { DashConfig } from "../layout"

export default function UniversalAnalytics() {
  const [config, setConfig] = useState<DashConfig | null>(null)
  const [stats, setStats] = useState({
    callsTotal: 0, callsWeek: 0, callsToday: 0,
    customersTotal: 0, customersWeek: 0,
    appointmentsTotal: 0, appointmentsToday: 0,
    inventoryLow: 0,
  })
  const [loading, setLoading] = useState(true)

  useEffect(() => {
    supabase.auth.getUser().then(async ({ data }) => {
      if (!data.user) return
      const { data: profile } = await supabase.from("profiles").select("tenant_id").eq("id", data.user.id).single()
      if (!profile?.tenant_id) { setLoading(false); return }
      const tid = profile.tenant_id
      const today = new Date(); today.setHours(0, 0, 0, 0)
      const todayStr = today.toISOString().split("T")[0]
      const weekAgo = new Date(Date.now() - 7 * 86400000).toISOString()
      const [{ data: settings }, ct, cw, cd, xt, xw, at, ad, inv] = await Promise.all([
        supabase.from("tenant_settings").select("dashboard_config").eq("tenant_id", tid).single(),
        supabase.from("calls").select("id", { count: "exact", head: true }).eq("tenant_id", tid),
        supabase.from("calls").select("id", { count: "exact", head: true }).eq("tenant_id", tid).gte("created_at", weekAgo),
        supabase.from("calls").select("id", { count: "exact", head: true }).eq("tenant_id", tid).gte("created_at", today.toISOString()),
        supabase.from("customers").select("id", { count: "exact", head: true }).eq("tenant_id", tid),
        supabase.from("customers").select("id", { count: "exact", head: true }).eq("tenant_id", tid).gte("created_at", weekAgo),
        supabase.from("appointments").select("id", { count: "exact", head: true }).eq("tenant_id", tid),
        supabase.from("appointments").select("id", { count: "exact", head: true }).eq("tenant_id", tid).eq("date", todayStr),
        supabase.from("inventory").select("id", { count: "exact", head: true }).eq("tenant_id", tid).lt("quantity", 5),
      ])
      setConfig(settings?.dashboard_config as DashConfig)
      setStats({
        callsTotal: ct.count ?? 0, callsWeek: cw.count ?? 0, callsToday: cd.count ?? 0,
        customersTotal: xt.count ?? 0, customersWeek: xw.count ?? 0,
        appointmentsTotal: at.count ?? 0, appointmentsToday: ad.count ?? 0,
        inventoryLow: inv.count ?? 0,
      })
      setLoading(false)
    })
  }, [])

  const color = config?.color ?? "#6366f1"
  const custLabel = config?.terminology?.customers ?? "Customers"
  const apptLabel = config?.terminology?.appointments ?? "Appointments"
  if (loading) return <div style={{ padding: 40, color: "#555", fontSize: 14, textAlign: "center" }}>Loading...</div>

  const blocks = [
    {
      icon: <Phone size={16} color={color} />,
      label: "AI Calls", color,
      primary: stats.callsTotal, primaryLabel: "total",
      rows: [{ label: "Today", value: stats.callsToday }, { label: "This Week", value: stats.callsWeek }],
    },
    {
      icon: <Users size={16} color="#50c8a0" />,
      label: custLabel, color: "#50c8a0",
      primary: stats.customersTotal, primaryLabel: "total",
      rows: [{ label: "This Week", value: stats.customersWeek }],
    },
    {
      icon: <Calendar size={16} color="#f59e0b" />,
      label: apptLabel, color: "#f59e0b",
      primary: stats.appointmentsTotal, primaryLabel: "total",
      rows: [{ label: "Today", value: stats.appointmentsToday }],
    },
    {
      icon: <Package size={16} color="#e05555" />,
      label: "Low Stock", color: "#e05555",
      primary: stats.inventoryLow, primaryLabel: "items",
      rows: [],
    },
  ]

  return (
    <div style={{ padding: "24px 20px", maxWidth: 860, margin: "0 auto" }}>
      <div style={{ display: "flex", alignItems: "center", gap: 10, marginBottom: 24 }}>
        <TrendingUp size={20} color={color} />
        <h2 style={{ fontSize: 20, fontWeight: 800, margin: 0 }}>Analytics</h2>
      </div>

      <div style={{ display: "grid", gridTemplateColumns: "repeat(2, 1fr)", gap: 12 }}>
        {blocks.map(b => (
          <div key={b.label} style={{ background: "#080808", border: `1px solid ${b.color}18`, borderRadius: 16, padding: "20px" }}>
            <div style={{ display: "flex", alignItems: "center", gap: 8, marginBottom: 14 }}>
              {b.icon}
              <span style={{ fontSize: 11, fontWeight: 700, color: "#444", textTransform: "uppercase", letterSpacing: 0.5 }}>{b.label}</span>
            </div>
            <div style={{ fontSize: 42, fontWeight: 900, color: b.color, lineHeight: 1, marginBottom: 4 }}>{b.primary}</div>
            <div style={{ fontSize: 11, color: "#333", marginBottom: b.rows.length ? 14 : 0 }}>{b.primaryLabel}</div>
            {b.rows.length > 0 && (
              <div style={{ borderTop: "1px solid #111", paddingTop: 12, display: "flex", flexDirection: "column", gap: 6 }}>
                {b.rows.map(r => (
                  <div key={r.label} style={{ display: "flex", justifyContent: "space-between" }}>
                    <span style={{ fontSize: 12, color: "#444" }}>{r.label}</span>
                    <span style={{ fontSize: 12, fontWeight: 700, color: "#888" }}>{r.value}</span>
                  </div>
                ))}
              </div>
            )}
          </div>
        ))}
      </div>
    </div>
  )
}
