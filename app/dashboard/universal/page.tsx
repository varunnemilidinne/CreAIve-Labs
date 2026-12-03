"use client"

import { useEffect, useState } from "react"
import { supabase } from "@/lib/supabase"
import Link from "next/link"
import type { DashConfig } from "./layout"

const METRIC_QUERIES: Record<string, (tid: string) => Promise<number>> = {
  calls_today: async (tid) => {
    const today = new Date(); today.setHours(0, 0, 0, 0)
    const { count } = await supabase.from("calls").select("id", { count: "exact", head: true }).eq("tenant_id", tid).gte("created_at", today.toISOString())
    return count ?? 0
  },
  customers_today: async (tid) => {
    const today = new Date(); today.setHours(0, 0, 0, 0)
    const { count } = await supabase.from("customers").select("id", { count: "exact", head: true }).eq("tenant_id", tid).gte("created_at", today.toISOString())
    return count ?? 0
  },
  inventory_low: async (tid) => {
    const { count } = await supabase.from("inventory").select("id", { count: "exact", head: true }).eq("tenant_id", tid).lt("quantity", 5)
    return count ?? 0
  },
  revenue_today: async (_tid) => 0,
  jobs_active: async (tid) => {
    const { count } = await supabase.from("jobs").select("id", { count: "exact", head: true }).eq("tenant_id", tid).eq("status", "active")
    return count ?? 0
  },
  appointments_today: async (tid) => {
    const today = new Date().toISOString().split("T")[0]
    const { count } = await supabase.from("appointments").select("id", { count: "exact", head: true }).eq("tenant_id", tid).eq("date", today)
    return count ?? 0
  },
  calls_week: async (tid) => {
    const weekAgo = new Date(Date.now() - 7 * 86400000).toISOString()
    const { count } = await supabase.from("calls").select("id", { count: "exact", head: true }).eq("tenant_id", tid).gte("created_at", weekAgo)
    return count ?? 0
  },
}

export default function UniversalOverview() {
  const [config, setConfig] = useState<DashConfig | null>(null)
  const [metrics, setMetrics] = useState<Record<string, number>>({})
  const [tenantName, setTenantName] = useState("")
  const [loading, setLoading] = useState(true)
  const dayName = new Date().toLocaleDateString("en-US", { weekday: "long", month: "long", day: "numeric" })

  useEffect(() => {
    supabase.auth.getUser().then(async ({ data }) => {
      if (!data.user) return
      const { data: profile } = await supabase.from("profiles").select("tenant_id, name").eq("id", data.user.id).single()
      if (!profile?.tenant_id) { setLoading(false); return }

      setTenantName(profile.name ?? "")

      const { data: settings } = await supabase.from("tenant_settings").select("dashboard_config").eq("tenant_id", profile.tenant_id).single()
      const cfg = settings?.dashboard_config as DashConfig | null
      setConfig(cfg)

      if (cfg?.overviewCards?.length) {
        const results: Record<string, number> = {}
        await Promise.all(
          cfg.overviewCards.map(async (card) => {
            const fn = METRIC_QUERIES[card.metric]
            results[card.metric] = fn ? await fn(profile.tenant_id) : 0
          })
        )
        setMetrics(results)
      }
      setLoading(false)
    })
  }, [])

  if (loading) return <div style={{ padding: 40, color: "#555", fontSize: 14, textAlign: "center" }}>Loading your dashboard...</div>

  const color = config?.color ?? "#6366f1"
  const cards = config?.overviewCards ?? [
    { label: "AI Calls Today", metric: "calls_today", color: "#6366f1" },
    { label: "Customers Today", metric: "customers_today", color: "#50c8a0" },
    { label: "Low Stock", metric: "inventory_low", color: "#f59e0b" },
    { label: "Active Jobs", metric: "jobs_active", color: "#e05555" },
  ]
  const visibleSections = config?.sections?.filter(s => s.show && s.id !== "overview") ?? []

  return (
    <div style={{ padding: "24px 20px", maxWidth: 860, margin: "0 auto" }}>

      {/* Header */}
      <div style={{ marginBottom: 28 }}>
        <h1 style={{ fontSize: 24, fontWeight: 900, margin: 0, color: "#fff" }}>
          {tenantName || config?.brandName || "Your Business"}
        </h1>
        <p style={{ color: "#444", fontSize: 13, margin: "6px 0 0" }}>{dayName}</p>
        {config?.welcomeMessage && (
          <p style={{ color: "#333", fontSize: 13, margin: "8px 0 0", lineHeight: 1.6 }}>{config.welcomeMessage}</p>
        )}
      </div>

      {/* Metric cards */}
      <div style={{ display: "grid", gridTemplateColumns: "repeat(2, 1fr)", gap: 12, marginBottom: 32 }}>
        {cards.map((card, i) => {
          const cardColor = card.color || color
          const sectionId = card.metric.replace(/_today$|_low$|_active$|_week$/, "").replace("calls", "calls").replace("customers", "customers").replace("inventory", "inventory").replace("jobs", "jobs").replace("appointments", "appointments")
          return (
            <Link key={i} href={`/dashboard/universal/${sectionId === "calls" ? "calls" : sectionId === "customers" ? "customers" : sectionId === "inventory" ? "inventory" : sectionId === "jobs" ? "jobs" : sectionId === "appointments" ? "appointments" : sectionId}`} style={{ textDecoration: "none" }}>
              <div style={{ background: "#080808", border: `1px solid ${cardColor}15`, borderRadius: 16, padding: "18px 20px", transition: "border-color 0.2s" }}
                onMouseEnter={e => (e.currentTarget.style.borderColor = `${cardColor}35`)}
                onMouseLeave={e => (e.currentTarget.style.borderColor = `${cardColor}15`)}>
                <div style={{ fontSize: 11, fontWeight: 600, color: "#333", textTransform: "uppercase", letterSpacing: 0.6, marginBottom: 12 }}>{card.label}</div>
                <div style={{ fontSize: 40, fontWeight: 900, color: cardColor, lineHeight: 1 }}>{metrics[card.metric] ?? 0}</div>
              </div>
            </Link>
          )
        })}
      </div>

      {/* Section grid */}
      {visibleSections.length > 0 && (
        <>
          <div style={{ fontSize: 11, color: "#2a2a2a", fontWeight: 700, textTransform: "uppercase", letterSpacing: 0.6, marginBottom: 10 }}>Quick Access</div>
          <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fill, minmax(150px, 1fr))", gap: 8 }}>
            {visibleSections.map((s: any) => (
              <Link key={s.id} href={`/dashboard/universal/${s.id}`} style={{ textDecoration: "none" }}>
                <div style={{ background: "#080808", border: "1px solid #0e0e0e", borderRadius: 12, padding: "14px 16px", display: "flex", alignItems: "center", justifyContent: "space-between", transition: "border-color 0.2s" }}
                  onMouseEnter={e => (e.currentTarget.style.borderColor = `${color}30`)}
                  onMouseLeave={e => (e.currentTarget.style.borderColor = "#0e0e0e")}>
                  <span style={{ fontSize: 13, fontWeight: 600, color: "#aaa" }}>{s.label}</span>
                  <span style={{ color: color, fontSize: 14, fontWeight: 700 }}>→</span>
                </div>
              </Link>
            ))}
          </div>
        </>
      )}
    </div>
  )
}
