"use client"

import { useEffect, useState } from "react"
import { supabase } from "@/lib/supabase"
import { Receipt, TrendingDown } from "lucide-react"
import type { DashConfig } from "../layout"

export default function UniversalExpenses() {
  const [expenses, setExpenses] = useState<any[]>([])
  const [config, setConfig] = useState<DashConfig | null>(null)
  const [stats, setStats] = useState({ total: 0, thisMonth: 0, thisWeek: 0 })
  const [loading, setLoading] = useState(true)

  useEffect(() => {
    supabase.auth.getUser().then(async ({ data }) => {
      if (!data.user) return
      const { data: profile } = await supabase.from("profiles").select("tenant_id").eq("id", data.user.id).single()
      if (!profile?.tenant_id) { setLoading(false); return }
      const tid = profile.tenant_id
      const weekAgo = new Date(Date.now() - 7 * 86400000).toISOString()
      const monthAgo = new Date(Date.now() - 30 * 86400000).toISOString()
      const [{ data: rows }, { data: settings }] = await Promise.all([
        supabase.from("expenses").select("*").eq("tenant_id", tid).order("created_at", { ascending: false }).limit(200),
        supabase.from("tenant_settings").select("dashboard_config").eq("tenant_id", tid).single(),
      ])
      const list = rows ?? []
      setExpenses(list)
      setConfig(settings?.dashboard_config as DashConfig)
      const total = list.reduce((s: number, e: any) => s + (e.amount ?? 0), 0)
      const thisWeek = list.filter((e: any) => e.created_at >= weekAgo).reduce((s: number, e: any) => s + (e.amount ?? 0), 0)
      const thisMonth = list.filter((e: any) => e.created_at >= monthAgo).reduce((s: number, e: any) => s + (e.amount ?? 0), 0)
      setStats({ total, thisWeek, thisMonth })
      setLoading(false)
    })
  }, [])

  const color = config?.color ?? "#6366f1"
  if (loading) return <div style={{ padding: 40, color: "#555", fontSize: 14, textAlign: "center" }}>Loading...</div>

  const categories = expenses.reduce((acc: Record<string, number>, e: any) => {
    const cat = e.category || "Other"
    acc[cat] = (acc[cat] ?? 0) + (e.amount ?? 0)
    return acc
  }, {})
  const topCats = Object.entries(categories).sort((a, b) => b[1] - a[1]).slice(0, 4)

  return (
    <div style={{ padding: "24px 20px", maxWidth: 860, margin: "0 auto" }}>
      <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: 20 }}>
        <h2 style={{ fontSize: 20, fontWeight: 800, margin: 0 }}>Expenses</h2>
        <div style={{ display: "flex", gap: 12 }}>
          <div style={{ textAlign: "right" }}>
            <div style={{ fontSize: 20, fontWeight: 900, color: "#e05555" }}>${stats.thisWeek.toFixed(0)}</div>
            <div style={{ fontSize: 11, color: "#333" }}>this week</div>
          </div>
          <div style={{ textAlign: "right" }}>
            <div style={{ fontSize: 20, fontWeight: 900, color: "#f59e0b" }}>${stats.thisMonth.toFixed(0)}</div>
            <div style={{ fontSize: 11, color: "#333" }}>this month</div>
          </div>
          <div style={{ textAlign: "right" }}>
            <div style={{ fontSize: 20, fontWeight: 900, color: "#888" }}>${stats.total.toFixed(0)}</div>
            <div style={{ fontSize: 11, color: "#333" }}>all time</div>
          </div>
        </div>
      </div>

      {topCats.length > 0 && (
        <div style={{ background: "#080808", border: "1px solid #111", borderRadius: 14, padding: "16px 18px", marginBottom: 20 }}>
          <div style={{ fontSize: 11, fontWeight: 700, color: "#333", textTransform: "uppercase", letterSpacing: 0.5, marginBottom: 12 }}>By Category</div>
          <div style={{ display: "grid", gridTemplateColumns: "repeat(2, 1fr)", gap: 10 }}>
            {topCats.map(([cat, amt]) => (
              <div key={cat} style={{ display: "flex", justifyContent: "space-between", alignItems: "center" }}>
                <span style={{ fontSize: 12, color: "#555" }}>{cat}</span>
                <span style={{ fontSize: 13, fontWeight: 700, color: "#e05555" }}>${(amt as number).toFixed(0)}</span>
              </div>
            ))}
          </div>
        </div>
      )}

      {expenses.length === 0 ? (
        <div style={{ textAlign: "center", padding: "80px 0", color: "#333" }}>
          <Receipt size={36} style={{ marginBottom: 16, opacity: 0.2 }} />
          <p style={{ fontSize: 15, fontWeight: 600, color: "#444", marginBottom: 6 }}>No expenses recorded yet</p>
          <p style={{ fontSize: 13 }}>Track your business spending here</p>
        </div>
      ) : (
        <div style={{ display: "flex", flexDirection: "column", gap: 6 }}>
          {expenses.map(e => (
            <div key={e.id} style={{ background: "#080808", border: "1px solid #111", borderRadius: 12, padding: "14px 16px", display: "flex", justifyContent: "space-between", alignItems: "center" }}>
              <div style={{ flex: 1 }}>
                <div style={{ display: "flex", alignItems: "center", gap: 8, marginBottom: 2 }}>
                  <TrendingDown size={13} color="#e05555" />
                  <span style={{ fontSize: 14, fontWeight: 700 }}>{e.description || e.category || "Expense"}</span>
                </div>
                {e.category && e.description && <div style={{ fontSize: 12, color: "#444", marginLeft: 21 }}>{e.category}</div>}
                <div style={{ fontSize: 11, color: "#222", marginLeft: 21, marginTop: 2 }}>
                  {new Date(e.created_at).toLocaleDateString("en-US", { month: "short", day: "numeric", year: "numeric" })}
                </div>
              </div>
              <div style={{ fontSize: 18, fontWeight: 900, color: "#e05555", flexShrink: 0 }}>
                ${(e.amount ?? 0).toFixed(2)}
              </div>
            </div>
          ))}
        </div>
      )}
    </div>
  )
}
