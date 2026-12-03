"use client"

import { useEffect, useState } from "react"
import { supabase } from "@/lib/supabase"
import Link from "next/link"

export default function ContractorOverview() {
  const [stats, setStats] = useState({ activeJobs: 0, pendingEstimates: 0, unpaidInvoices: 0, totalClients: 0 })
  const [recentJobs, setRecentJobs] = useState<any[]>([])
  const [loading, setLoading] = useState(true)
  const dayName = new Date().toLocaleDateString("en-US", { weekday: "long", month: "long", day: "numeric" })
  const statusColor: Record<string, string> = { estimate: "#e07030", scheduled: "#4a9edd", in_progress: "#8060e0", completed: "#50c8a0" }

  useEffect(() => {
    supabase.auth.getUser().then(async ({ data }) => {
      if (!data.user) return
      const uid = data.user.id
      const [active, estimates, invoices, clients, jobs] = await Promise.all([
        supabase.from("contractor_jobs").select("id", { count: "exact", head: true }).eq("user_id", uid).in("status", ["scheduled", "in_progress"]),
        supabase.from("contractor_jobs").select("id", { count: "exact", head: true }).eq("user_id", uid).eq("status", "estimate"),
        supabase.from("contractor_invoices").select("id", { count: "exact", head: true }).eq("user_id", uid).in("status", ["draft", "sent"]),
        supabase.from("contractor_clients").select("id", { count: "exact", head: true }).eq("user_id", uid),
        supabase.from("contractor_jobs").select("*").eq("user_id", uid).order("created_at", { ascending: false }).limit(6),
      ])
      setStats({ activeJobs: active.count ?? 0, pendingEstimates: estimates.count ?? 0, unpaidInvoices: invoices.count ?? 0, totalClients: clients.count ?? 0 })
      setRecentJobs(jobs.data ?? [])
      setLoading(false)
    })
  }, [])

  if (loading) return <div style={{ padding: 24, color: "#555", fontSize: 14, textAlign: "center" }}>Loading...</div>

  return (
    <div style={{ padding: "20px 16px", maxWidth: 900, margin: "0 auto" }}>
      <div style={{ marginBottom: 20 }}>
        <p style={{ color: "#555", fontSize: 13 }}>{dayName}</p>
      </div>

      <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 12, marginBottom: 24 }}>
        {[
          { label: "Active Jobs", value: stats.activeJobs, color: "#4a9edd", href: "/dashboard/contractor/jobs" },
          { label: "Pending Estimates", value: stats.pendingEstimates, color: "#e07030", href: "/dashboard/contractor/estimates" },
          { label: "Unpaid Invoices", value: stats.unpaidInvoices, color: "#e05555", href: "/dashboard/contractor/invoices" },
          { label: "Total Clients", value: stats.totalClients, color: "#50c8a0", href: "/dashboard/contractor/clients" },
        ].map(s => (
          <Link key={s.label} href={s.href} style={{ textDecoration: "none" }}>
            <div style={{ background: "#0a0a0a", border: "1px solid #111", borderRadius: 14, padding: 16 }}>
              <div style={{ marginBottom: 10 }}>
                <span style={{ color: "#555", fontSize: 11, fontWeight: 600, textTransform: "uppercase", letterSpacing: 0.5 }}>{s.label}</span>
              </div>
              <div style={{ fontSize: 32, fontWeight: 900, color: s.color }}>{s.value}</div>
            </div>
          </Link>
        ))}
      </div>

      <div style={{ background: "#0a0a0a", border: "1px solid #111", borderRadius: 14, marginBottom: 16, overflow: "hidden" }}>
        <div style={{ padding: "14px 16px", borderBottom: "1px solid #111", display: "flex", justifyContent: "space-between" }}>
          <span style={{ fontSize: 14, fontWeight: 700, color: "#fff" }}>Recent Jobs</span>
          <Link href="/dashboard/contractor/jobs" style={{ color: "#4a9edd", fontSize: 12, textDecoration: "none" }}>All →</Link>
        </div>
        {recentJobs.length === 0
          ? <div style={{ padding: 24, color: "#333", fontSize: 13, textAlign: "center" }}>No jobs yet — add your first one</div>
          : recentJobs.map(j => (
            <div key={j.id} style={{ padding: "12px 16px", borderBottom: "1px solid #0f0f0f", display: "flex", justifyContent: "space-between", alignItems: "center" }}>
              <div>
                <div style={{ fontSize: 13, fontWeight: 600, color: "#fff", marginBottom: 2 }}>{j.title}</div>
                <div style={{ fontSize: 11, color: "#666" }}>{j.client_name}{j.scheduled_date ? ` · ${j.scheduled_date}` : ""}</div>
              </div>
              <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
                {j.value > 0 && <span style={{ fontSize: 13, fontWeight: 700, color: "#50c8a0" }}>${j.value.toLocaleString()}</span>}
                <span style={{ background: (statusColor[j.status] ?? "#555") + "22", color: statusColor[j.status] ?? "#888", padding: "2px 8px", borderRadius: 20, fontSize: 10, fontWeight: 700, textTransform: "capitalize" }}>{j.status.replace("_", " ")}</span>
              </div>
            </div>
          ))
        }
      </div>

      <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fill, minmax(90px, 1fr))", gap: 10 }}>
        {[
          { label: "New Job", href: "/dashboard/contractor/jobs" },
          { label: "Estimates", href: "/dashboard/contractor/estimates" },
          { label: "Invoices", href: "/dashboard/contractor/invoices" },
          { label: "Clients", href: "/dashboard/contractor/clients" },
          { label: "Call Logs", href: "/dashboard/contractor/calls" },
        ].map(item => (
          <Link key={item.label} href={item.href} style={{ textDecoration: "none" }}>
            <div style={{ background: "#0a0a0a", border: "1px solid #111", borderRadius: 12, padding: "14px 10px", textAlign: "center" }}>
              <div style={{ fontSize: 11, fontWeight: 600, color: "#888" }}>{item.label}</div>
            </div>
          </Link>
        ))}
      </div>
    </div>
  )
}
