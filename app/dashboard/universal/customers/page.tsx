"use client"

import { useEffect, useState } from "react"
import { supabase } from "@/lib/supabase"
import { Users, Phone, Mail, Search } from "lucide-react"
import type { DashConfig } from "../layout"

export default function UniversalCustomers() {
  const [customers, setCustomers] = useState<any[]>([])
  const [filtered, setFiltered] = useState<any[]>([])
  const [config, setConfig] = useState<DashConfig | null>(null)
  const [search, setSearch] = useState("")
  const [stats, setStats] = useState({ total: 0, thisWeek: 0 })
  const [loading, setLoading] = useState(true)

  useEffect(() => {
    supabase.auth.getUser().then(async ({ data }) => {
      if (!data.user) return
      const { data: profile } = await supabase.from("profiles").select("tenant_id").eq("id", data.user.id).single()
      if (!profile?.tenant_id) { setLoading(false); return }
      const tid = profile.tenant_id
      const weekAgo = new Date(Date.now() - 7 * 86400000).toISOString()
      const [{ data: rows }, { data: settings }, { count: weekCount }] = await Promise.all([
        supabase.from("customers").select("*").eq("tenant_id", tid).order("created_at", { ascending: false }).limit(200),
        supabase.from("tenant_settings").select("dashboard_config").eq("tenant_id", tid).single(),
        supabase.from("customers").select("id", { count: "exact", head: true }).eq("tenant_id", tid).gte("created_at", weekAgo),
      ])
      const list = rows ?? []
      setCustomers(list)
      setFiltered(list)
      setConfig(settings?.dashboard_config as DashConfig)
      setStats({ total: list.length, thisWeek: weekCount ?? 0 })
      setLoading(false)
    })
  }, [])

  useEffect(() => {
    if (!search.trim()) { setFiltered(customers); return }
    const q = search.toLowerCase()
    setFiltered(customers.filter(c =>
      c.name?.toLowerCase().includes(q) || c.phone?.includes(q) || c.email?.toLowerCase().includes(q)
    ))
  }, [search, customers])

  const label = config?.terminology?.customers ?? "Customers"
  const color = config?.color ?? "#6366f1"
  if (loading) return <div style={{ padding: 40, color: "#555", fontSize: 14, textAlign: "center" }}>Loading...</div>

  return (
    <div style={{ padding: "24px 20px", maxWidth: 860, margin: "0 auto" }}>
      <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: 20 }}>
        <h2 style={{ fontSize: 20, fontWeight: 800, margin: 0 }}>{label}</h2>
        <div style={{ display: "flex", gap: 12 }}>
          <div style={{ textAlign: "right" }}>
            <div style={{ fontSize: 20, fontWeight: 900, color }}>{stats.total}</div>
            <div style={{ fontSize: 11, color: "#333" }}>total</div>
          </div>
          <div style={{ textAlign: "right" }}>
            <div style={{ fontSize: 20, fontWeight: 900, color: "#50c8a0" }}>{stats.thisWeek}</div>
            <div style={{ fontSize: 11, color: "#333" }}>this week</div>
          </div>
        </div>
      </div>

      {/* Search */}
      <div style={{ position: "relative", marginBottom: 16 }}>
        <Search size={14} style={{ position: "absolute", left: 12, top: "50%", transform: "translateY(-50%)", color: "#444" }} />
        <input
          value={search} onChange={e => setSearch(e.target.value)}
          placeholder={`Search ${label.toLowerCase()}...`}
          style={{ width: "100%", background: "#080808", border: "1px solid #111", borderRadius: 10, padding: "10px 12px 10px 34px", color: "#fff", fontSize: 13, outline: "none", boxSizing: "border-box" }}
          onFocus={e => (e.target.style.borderColor = color)}
          onBlur={e => (e.target.style.borderColor = "#111")}
        />
      </div>

      {filtered.length === 0 ? (
        <div style={{ textAlign: "center", padding: "80px 0", color: "#333" }}>
          <Users size={36} style={{ marginBottom: 16, opacity: 0.2 }} />
          <p style={{ fontSize: 15, fontWeight: 600, color: "#444", marginBottom: 6 }}>No {label.toLowerCase()} yet</p>
          <p style={{ fontSize: 13 }}>They'll appear here automatically after AI calls</p>
        </div>
      ) : (
        <div style={{ display: "flex", flexDirection: "column", gap: 6 }}>
          {filtered.map(c => (
            <div key={c.id} style={{ background: "#080808", border: "1px solid #111", borderRadius: 12, padding: "14px 16px", display: "flex", justifyContent: "space-between", alignItems: "center" }}>
              <div>
                <div style={{ fontSize: 14, fontWeight: 700, marginBottom: 4 }}>{c.name || "Unknown"}</div>
                <div style={{ display: "flex", gap: 14, flexWrap: "wrap" }}>
                  {c.phone && (
                    <div style={{ display: "flex", alignItems: "center", gap: 5, fontSize: 12, color: "#444" }}>
                      <Phone size={11} /> {c.phone}
                    </div>
                  )}
                  {c.email && (
                    <div style={{ display: "flex", alignItems: "center", gap: 5, fontSize: 12, color: "#444" }}>
                      <Mail size={11} /> {c.email}
                    </div>
                  )}
                </div>
                {c.notes && <div style={{ fontSize: 12, color: "#333", marginTop: 4 }}>{c.notes}</div>}
              </div>
              <div style={{ fontSize: 11, color: "#2a2a2a", textAlign: "right", flexShrink: 0 }}>
                {new Date(c.created_at).toLocaleDateString("en-US", { month: "short", day: "numeric" })}
              </div>
            </div>
          ))}
        </div>
      )}
    </div>
  )
}
