"use client"

import { useEffect, useState } from "react"
import { supabase } from "@/lib/supabase"
import Link from "next/link"

export default function RestaurantOverview() {
  const [stats, setStats] = useState({ ordersToday: 0, newOrders: 0, callsToday: 0, reservationsToday: 0 })
  const [recentOrders, setRecentOrders] = useState<any[]>([])
  const [recentCalls, setRecentCalls] = useState<any[]>([])
  const [loading, setLoading] = useState(true)
  const [forecast, setForecast] = useState<{ thisWeek: number; lastWeek: number } | null>(null)
  const dayName = new Date().toLocaleDateString("en-US", { weekday: "long", month: "long", day: "numeric" })
  const statusColor: Record<string, string> = { new: "#e05555", confirmed: "#e07030", ready: "#8060e0", completed: "#50c8a0" }

  useEffect(() => {
    const today = new Date(); today.setHours(0, 0, 0, 0)
    const todayDate = new Date().toISOString().split("T")[0]
    const weekAgo = new Date(Date.now() - 7 * 86400000).toISOString()
    const twoWeeksAgo = new Date(Date.now() - 14 * 86400000).toISOString()
    supabase.auth.getUser().then(async ({ data: { user } }) => {
      const tenantId = user
        ? (await supabase.from("profiles").select("tenant_id").eq("id", user.id).single()).data?.tenant_id
        : null
      if (!tenantId) { setLoading(false); return }
      Promise.all([
        supabase.from("orders").select("id", { count: "exact", head: true }).eq("tenant_id", tenantId).gte("created_at", today.toISOString()),
        supabase.from("orders").select("id", { count: "exact", head: true }).eq("tenant_id", tenantId).eq("status", "new"),
        supabase.from("calls").select("id", { count: "exact", head: true }).eq("tenant_id", tenantId).gte("created_at", today.toISOString()),
        supabase.from("reservations").select("id", { count: "exact", head: true }).eq("tenant_id", tenantId).eq("date", todayDate),
        supabase.from("orders").select("*").eq("tenant_id", tenantId).order("created_at", { ascending: false }).limit(5),
        supabase.from("calls").select("*").eq("tenant_id", tenantId).order("created_at", { ascending: false }).limit(4),
        supabase.from("orders").select("id", { count: "exact", head: true }).eq("tenant_id", tenantId).eq("status", "completed").gte("created_at", weekAgo),
        supabase.from("orders").select("id", { count: "exact", head: true }).eq("tenant_id", tenantId).eq("status", "completed").gte("created_at", twoWeeksAgo).lt("created_at", weekAgo),
      ]).then(([ot, no, ct, rt, orders, calls, twOrders, lwOrders]) => {
        setStats({ ordersToday: ot.count ?? 0, newOrders: no.count ?? 0, callsToday: ct.count ?? 0, reservationsToday: rt.count ?? 0 })
        setRecentOrders(orders.data ?? [])
        setRecentCalls(calls.data ?? [])
        setForecast({ thisWeek: twOrders.count ?? 0, lastWeek: lwOrders.count ?? 0 })
        setLoading(false)
      })
    })
  }, [])

  if (loading) return <div style={{ padding: 24, color: "#555", fontSize: 14, textAlign: "center" }}>Loading...</div>

  return (
    <div style={{ padding: "20px 16px", maxWidth: 900, margin: "0 auto" }}>
      <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 12, marginBottom: 24 }}>
        {[
          { label: "Orders Today", value: stats.ordersToday, color: "#e05555", href: "/dashboard/restaurant/orders" },
          { label: "New Orders", value: stats.newOrders, color: "#e07030", href: "/dashboard/restaurant/orders" },
          { label: "Calls Today", value: stats.callsToday, color: "#8060e0", href: "/dashboard/restaurant/calls" },
          { label: "Reservations Today", value: stats.reservationsToday, color: "#50c8a0", href: "/dashboard/restaurant/reservations" },
        ].map(s => (
          <Link key={s.label} href={s.href} style={{ textDecoration: "none" }}>
            <div style={{ background: "var(--c-bg)", border: "1px solid var(--c-raised)", borderRadius: 14, padding: 16 }}>
              <div style={{ marginBottom: 10 }}>
                <span style={{ color: "var(--c-dim)", fontSize: 11, fontWeight: 600, textTransform: "uppercase", letterSpacing: 0.5 }}>{s.label}</span>
              </div>
              <div style={{ fontSize: 32, fontWeight: 900, color: s.color }}>{s.value}</div>
            </div>
          </Link>
        ))}
      </div>

      {/* Revenue Forecast */}
      {forecast !== null && (
        <div style={{ background: "var(--c-bg)", border: "1px solid var(--c-raised)", borderRadius: 14, padding: 16, marginBottom: 16, display: "flex", alignItems: "center", justifyContent: "space-between", flexWrap: "wrap", gap: 8 }}>
          <div>
            <div style={{ fontSize: 11, color: "var(--c-dim)", fontWeight: 600, textTransform: "uppercase", letterSpacing: 0.5, marginBottom: 6 }}>Completed Orders (this week)</div>
            <div style={{ fontSize: 28, fontWeight: 900, color: "#50c8a0" }}>{forecast.thisWeek} orders</div>
            <div style={{ fontSize: 12, color: "var(--c-dim)", marginTop: 4 }}>
              {forecast.lastWeek > 0
                ? forecast.thisWeek >= forecast.lastWeek
                  ? `↑ ${forecast.thisWeek - forecast.lastWeek} more than last week`
                  : `↓ ${forecast.lastWeek - forecast.thisWeek} fewer than last week`
                : "First week of tracking"}
            </div>
          </div>
          <div style={{ textAlign: "right" }}>
            <div style={{ fontSize: 11, color: "var(--c-dim)", marginBottom: 4 }}>Last week</div>
            <div style={{ fontSize: 20, fontWeight: 700, color: "var(--c-dim)" }}>{forecast.lastWeek} orders</div>
          </div>
        </div>
      )}

      <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(280px, 1fr))", gap: 12, marginBottom: 16 }}>
        <div style={{ background: "var(--c-bg)", border: "1px solid var(--c-raised)", borderRadius: 14, overflow: "hidden" }}>
          <div style={{ padding: "14px 16px", borderBottom: "1px solid var(--c-raised)", display: "flex", justifyContent: "space-between" }}>
            <span style={{ fontSize: 14, fontWeight: 700, color: "var(--c-text)" }}>Recent Orders</span>
            <Link href="/dashboard/restaurant/orders" style={{ color: "#e05555", fontSize: 12, textDecoration: "none" }}>All →</Link>
          </div>
          {recentOrders.length === 0
            ? <div style={{ padding: 20, color: "var(--c-faint)", fontSize: 13, textAlign: "center" }}>No orders yet</div>
            : recentOrders.map(o => (
              <div key={o.id} style={{ padding: "10px 16px", borderBottom: "1px solid var(--c-bg)", display: "flex", justifyContent: "space-between", alignItems: "center" }}>
                <div>
                  <div style={{ fontSize: 13, fontWeight: 600, color: "var(--c-text)" }}>{o.customer_phone}</div>
                  <div style={{ fontSize: 11, color: "var(--c-dim)" }}>{new Date(o.created_at).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" })}</div>
                </div>
                <span style={{ background: (statusColor[o.status] ?? "#555") + "22", color: statusColor[o.status] ?? "#888", padding: "2px 8px", borderRadius: 20, fontSize: 10, fontWeight: 700, textTransform: "capitalize" }}>{o.status}</span>
              </div>
            ))
          }
        </div>

        <div style={{ background: "var(--c-bg)", border: "1px solid var(--c-raised)", borderRadius: 14, overflow: "hidden" }}>
          <div style={{ padding: "14px 16px", borderBottom: "1px solid var(--c-raised)", display: "flex", justifyContent: "space-between" }}>
            <span style={{ fontSize: 14, fontWeight: 700, color: "var(--c-text)" }}>Recent Calls</span>
            <Link href="/dashboard/restaurant/calls" style={{ color: "#e05555", fontSize: 12, textDecoration: "none" }}>All →</Link>
          </div>
          {recentCalls.length === 0
            ? <div style={{ padding: 20, color: "var(--c-faint)", fontSize: 13, textAlign: "center" }}>No calls yet</div>
            : recentCalls.map(c => (
              <div key={c.id} style={{ padding: "10px 16px", borderBottom: "1px solid var(--c-bg)" }}>
                <div style={{ fontSize: 13, fontWeight: 600, color: "var(--c-text)" }}>{c.from_number || "Unknown"}</div>
                <div style={{ fontSize: 11, color: "var(--c-dim)" }}>{c.duration}s · {new Date(c.created_at).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" })}</div>
              </div>
            ))
          }
        </div>
      </div>

      <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 10 }}>
        {[
          { label: "Orders", href: "/dashboard/restaurant/orders" },
          { label: "Reservations", href: "/dashboard/restaurant/reservations" },
          { label: "Call Logs", href: "/dashboard/restaurant/calls" },
          { label: "Manual Order", href: "/dashboard/restaurant/orders" },
        ].map(item => (
          <Link key={item.label} href={item.href} style={{ textDecoration: "none" }}>
            <div style={{ background: "var(--c-bg)", border: "1px solid var(--c-raised)", borderRadius: 12, padding: "14px 16px" }}>
              <span style={{ fontSize: 14, fontWeight: 600, color: "var(--c-muted)" }}>{item.label}</span>
            </div>
          </Link>
        ))}
      </div>
    </div>
  )
}
