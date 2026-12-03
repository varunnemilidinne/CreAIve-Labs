"use client"

import { useState, useEffect } from "react"
import { supabase } from "@/lib/supabase"
import { BarChart2, DollarSign, Wrench, Users, TrendingUp, Calendar } from "lucide-react"

const ACCENT = "#E74C3C"
const $ = (n: number) => new Intl.NumberFormat("en-US", { style: "currency", currency: "USD", maximumFractionDigits: 0 }).format(n)

export default function ReportsPage() {
  const [userId, setUserId] = useState("")
  const [loading, setLoading] = useState(true)
  const [range, setRange] = useState<"week" | "month" | "year">("month")
  const [stats, setStats] = useState({
    revenue: 0, jobsCompleted: 0, newCustomers: 0, avgJobValue: 0,
    revenueByService: [] as { name: string; total: number }[],
    topCustomers: [] as { name: string; total: number }[],
    jobsByStatus: [] as { status: string; count: number }[],
  })

  useEffect(() => {
    supabase.auth.getUser().then(async ({ data }) => {
      if (!data.user) return
      const uid = data.user.id; setUserId(uid)
      loadStats(uid, range)
    })
  }, [range])

  async function loadStats(uid: string, r: string) {
    setLoading(true)
    const now = new Date()
    let start: string
    if (r === "week") { const d = new Date(now); d.setDate(d.getDate() - 7); start = d.toISOString() }
    else if (r === "month") { start = new Date(now.getFullYear(), now.getMonth(), 1).toISOString() }
    else { start = new Date(now.getFullYear(), 0, 1).toISOString() }

    const [invoices, workOrders, customers] = await Promise.all([
      supabase.from("auto_invoices").select("*").eq("user_id", uid).eq("status", "paid").gte("paid_date", start.split("T")[0]),
      supabase.from("auto_work_orders").select("*").eq("user_id", uid).gte("created_at", start),
      supabase.from("auto_customers").select("*").eq("user_id", uid).gte("created_at", start),
    ])

    const invData = invoices.data ?? []
    const woData = workOrders.data ?? []
    const custData = customers.data ?? []

    const revenue = invData.reduce((s: number, i: any) => s + (parseFloat(i.total) || 0), 0)
    const completed = woData.filter((w: any) => w.status === "completed").length
    const avgJobValue = completed > 0 ? revenue / completed : 0

    const statusCounts = woData.reduce((acc: any, w: any) => { acc[w.status] = (acc[w.status] ?? 0) + 1; return acc }, {})
    const jobsByStatus = Object.entries(statusCounts).map(([status, count]) => ({ status, count: count as number }))

    // Revenue by customer
    const byCustomer: Record<string, number> = {}
    invData.forEach((i: any) => {
      const name = i.customer_name || "Unknown"
      byCustomer[name] = (byCustomer[name] ?? 0) + (parseFloat(i.total) || 0)
    })
    const topCustomers = Object.entries(byCustomer).sort((a, b) => b[1] - a[1]).slice(0, 5).map(([name, total]) => ({ name, total }))

    setStats({ revenue, jobsCompleted: completed, newCustomers: custData.length, avgJobValue, revenueByService: [], topCustomers, jobsByStatus })
    setLoading(false)
  }

  const STATUS_COLOR: Record<string, string> = { open: "#3498db", "in-progress": "#f39c12", "waiting-parts": "#9b59b6", completed: "#27ae60", invoiced: "#50c8a0", cancelled: "#888" }

  return (
    <div>
      <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", marginBottom: 28, flexWrap: "wrap", gap: 12 }}>
        <div>
          <h1 style={{ fontSize: 24, fontWeight: 700, margin: 0 }}>Reports</h1>
          <p style={{ color: "#666", fontSize: 14, margin: "4px 0 0" }}>Shop performance overview</p>
        </div>
        <div style={{ display: "flex", gap: 8 }}>
          {(["week", "month", "year"] as const).map(r => (
            <button key={r} onClick={() => setRange(r)} style={{ padding: "9px 16px", background: range === r ? ACCENT : "#1a1a1a", border: `1px solid ${range === r ? ACCENT : "#2a2a2a"}`, borderRadius: 8, color: range === r ? "#fff" : "#888", cursor: "pointer", fontSize: 13, fontWeight: 500, textTransform: "capitalize" }}>
              {r === "week" ? "7 Days" : r === "month" ? "This Month" : "This Year"}
            </button>
          ))}
        </div>
      </div>

      {loading ? (
        <div style={{ textAlign: "center", padding: 60, color: "#555" }}>Loading...</div>
      ) : (
        <>
          <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(200px, 1fr))", gap: 16, marginBottom: 28 }}>
            {[
              { label: "Revenue", value: $(stats.revenue), icon: DollarSign, color: "#27ae60" },
              { label: "Jobs Completed", value: stats.jobsCompleted, icon: Wrench, color: "#3498db" },
              { label: "New Customers", value: stats.newCustomers, icon: Users, color: "#9b59b6" },
              { label: "Avg Job Value", value: $(stats.avgJobValue), icon: TrendingUp, color: "#f39c12" },
            ].map(card => {
              const Icon = card.icon
              return (
                <div key={card.label} style={{ background: "#0d0d0d", border: "1px solid #1a1a1a", borderRadius: 12, padding: 20 }}>
                  <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", marginBottom: 12 }}>
                    <span style={{ fontSize: 12, color: "#888" }}>{card.label}</span>
                    <div style={{ width: 32, height: 32, borderRadius: 8, background: card.color + "22", display: "flex", alignItems: "center", justifyContent: "center" }}>
                      <Icon size={16} color={card.color} />
                    </div>
                  </div>
                  <div style={{ fontSize: 26, fontWeight: 800, color: "#fff" }}>{card.value}</div>
                </div>
              )
            })}
          </div>

          <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 20 }}>
            {/* Jobs by status */}
            <div style={{ background: "#0d0d0d", border: "1px solid #1a1a1a", borderRadius: 12, padding: 20 }}>
              <h2 style={{ fontSize: 15, fontWeight: 700, marginBottom: 16, margin: "0 0 16px" }}>Work Orders by Status</h2>
              {stats.jobsByStatus.length === 0 ? (
                <div style={{ color: "#555", fontSize: 14, textAlign: "center", padding: "24px 0" }}>No data for this period</div>
              ) : (
                <div style={{ display: "flex", flexDirection: "column", gap: 10 }}>
                  {stats.jobsByStatus.sort((a, b) => b.count - a.count).map(row => {
                    const max = Math.max(...stats.jobsByStatus.map(r => r.count))
                    const pct = max > 0 ? (row.count / max) * 100 : 0
                    const color = STATUS_COLOR[row.status] ?? "#888"
                    return (
                      <div key={row.status}>
                        <div style={{ display: "flex", justifyContent: "space-between", marginBottom: 4 }}>
                          <span style={{ fontSize: 13, color: "#aaa", textTransform: "capitalize" }}>{row.status.replace("-", " ")}</span>
                          <span style={{ fontSize: 13, fontWeight: 700, color }}>{row.count}</span>
                        </div>
                        <div style={{ height: 6, background: "#1a1a1a", borderRadius: 99 }}>
                          <div style={{ width: `${pct}%`, height: "100%", background: color, borderRadius: 99, transition: "width 0.4s" }} />
                        </div>
                      </div>
                    )
                  })}
                </div>
              )}
            </div>

            {/* Top customers */}
            <div style={{ background: "#0d0d0d", border: "1px solid #1a1a1a", borderRadius: 12, padding: 20 }}>
              <h2 style={{ fontSize: 15, fontWeight: 700, marginBottom: 16, margin: "0 0 16px" }}>Top Customers by Revenue</h2>
              {stats.topCustomers.length === 0 ? (
                <div style={{ color: "#555", fontSize: 14, textAlign: "center", padding: "24px 0" }}>No paid invoices for this period</div>
              ) : (
                <div style={{ display: "flex", flexDirection: "column", gap: 10 }}>
                  {stats.topCustomers.map((c, i) => (
                    <div key={c.name} style={{ display: "flex", alignItems: "center", gap: 12 }}>
                      <div style={{ width: 24, height: 24, borderRadius: 6, background: "#1a1a1a", display: "flex", alignItems: "center", justifyContent: "center", fontSize: 11, fontWeight: 700, color: "#555" }}>{i + 1}</div>
                      <div style={{ flex: 1, fontSize: 13, color: "#ddd" }}>{c.name}</div>
                      <div style={{ fontSize: 14, fontWeight: 700, color: "#27ae60" }}>{$(c.total)}</div>
                    </div>
                  ))}
                </div>
              )}
            </div>
          </div>
        </>
      )}
    </div>
  )
}
