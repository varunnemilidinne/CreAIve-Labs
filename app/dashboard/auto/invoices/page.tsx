"use client"

import { useState, useEffect, useCallback } from "react"
import { useRouter } from "next/navigation"
import { supabase } from "@/lib/supabase"
import { FileText, RefreshCw } from "lucide-react"
import Link from "next/link"

const $ = (n: number) => new Intl.NumberFormat("en-US", { style: "currency", currency: "USD" }).format(n)
const STATUS_COLOR: Record<string, string> = { draft: "#666", sent: "#3b82f6", paid: "#22c55e", overdue: "#ef4444", invoiced: "#8b5cf6" }

export default function AutoInvoicesPage() {
  const router = useRouter()
  const [userId, setUserId] = useState("")
  const [jobs, setJobs] = useState<any[]>([])
  const [loading, setLoading] = useState(true)

  const load = useCallback(async (uid: string) => {
    const data = await fetch(`/api/auto/jobs?user_id=${uid}&status=invoiced`).then(r => r.json())
    setJobs(Array.isArray(data) ? data : [])
    setLoading(false)
  }, [])

  useEffect(() => {
    supabase.auth.getUser().then(async ({ data }) => {
      if (!data.user) { router.push("/login"); return }
      const uid = data.user.id; setUserId(uid); load(uid)
    })
  }, [router, load])

  if (loading) return <div style={{ display: "flex", alignItems: "center", justifyContent: "center", minHeight: "60vh" }}><RefreshCw size={28} color="#9ca3af" style={{ animation: "spin 1s linear infinite" }} /><style>{`@keyframes spin{from{transform:rotate(0deg)}to{transform:rotate(360deg)}}`}</style></div>

  const total = jobs.reduce((s, j) => s + (j.total ?? 0), 0)

  return (
    <div style={{ padding: "24px 20px", maxWidth: 1000, margin: "0 auto" }}>
      <div style={{ marginBottom: 24 }}>
        <h1 style={{ fontSize: 24, fontWeight: 700, color: "#fff", margin: 0 }}>Invoices</h1>
        <p style={{ color: "#666", fontSize: 14, margin: "4px 0 0" }}>{jobs.length} invoiced jobs · {$(total)} total</p>
      </div>
      <div style={{ backgroundColor: "#0d0d0d", border: "1px solid #1a1a1a", borderRadius: 12, overflow: "hidden" }}>
        {jobs.length === 0 ? (
          <div style={{ display: "flex", flexDirection: "column", alignItems: "center", padding: 64, gap: 12 }}>
            <FileText size={40} color="#333" />
            <div style={{ color: "#555", fontSize: 14 }}>No invoiced jobs yet</div>
            <div style={{ color: "#444", fontSize: 13 }}>Mark repair orders as "Invoiced" from the Repair Orders page</div>
            <Link href="/dashboard/auto/jobs" style={{ padding: "8px 20px", backgroundColor: "#374151", color: "#fff", borderRadius: 8, textDecoration: "none", fontSize: 14, fontWeight: 600 }}>View Repair Orders</Link>
          </div>
        ) : jobs.map((job, idx) => (
          <div key={job.id} style={{ display: "flex", alignItems: "center", justifyContent: "space-between", padding: "14px 20px", borderBottom: idx < jobs.length - 1 ? "1px solid #111" : "none" }}>
            <div>
              <div style={{ fontSize: 14, fontWeight: 600, color: "#fff" }}>{job.ro_number} · {job.auto_customers?.name ?? "—"}</div>
              <div style={{ fontSize: 12, color: "#555" }}>{job.auto_vehicles ? `${job.auto_vehicles.year ?? ""} ${job.auto_vehicles.make} ${job.auto_vehicles.model}` : ""} · {new Date(job.created_at).toLocaleDateString()}</div>
            </div>
            <div style={{ display: "flex", alignItems: "center", gap: 12 }}>
              <span style={{ fontSize: 15, fontWeight: 700, color: "#fff" }}>{$(job.total ?? 0)}</span>
              <span style={{ fontSize: 11, fontWeight: 600, color: STATUS_COLOR.invoiced, backgroundColor: `${STATUS_COLOR.invoiced}20`, padding: "3px 10px", borderRadius: 100 }}>Invoiced</span>
            </div>
          </div>
        ))}
      </div>
    </div>
  )
}
