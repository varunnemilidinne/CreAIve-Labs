"use client"

import { useEffect, useState } from "react"
import { supabase } from "@/lib/supabase"
import { useRouter } from "next/navigation"
import { ArrowLeft, CheckCircle, XCircle, RefreshCw, AlertTriangle, ExternalLink } from "lucide-react"

const TYPE_COLORS: Record<string, string> = {
  grooming: "#c47a2b", restaurant: "#e05555", landscaping: "#50c8a0",
  contractor: "#4a9edd", spa: "#9b6edc", clinic: "#40b0d0",
}

const DASHBOARD_PATHS: Record<string, string> = {
  grooming: "/dashboard/grooming", restaurant: "/dashboard/restaurant",
  landscaping: "/dashboard/landscaping", contractor: "/dashboard/contractor",
  spa: "/dashboard/spa", clinic: "/dashboard/clinic",
}

interface PendingTenant {
  id: string
  name: string
  business_type: string
  description: string | null
  needs_custom: boolean
  email: string | null
  created_at: string
}

function timeAgo(iso: string) {
  const m = Math.floor((Date.now() - new Date(iso).getTime()) / 60000)
  if (m < 1) return "just now"
  if (m < 60) return `${m}m ago`
  const h = Math.floor(m / 60)
  if (h < 24) return `${h}h ago`
  return `${Math.floor(h / 24)}d ago`
}

export default function PendingPortalPage() {
  const router = useRouter()
  const [tenants, setTenants] = useState<PendingTenant[]>([])
  const [loading, setLoading] = useState(true)
  const [acting, setActing] = useState<string | null>(null)

  async function load() {
    setLoading(true)
    const { data: { session } } = await supabase.auth.getSession()
    if (!session) { router.push("/login"); return }
    const res = await fetch("/api/admin/pending", {
      headers: { authorization: `Bearer ${session.access_token}` },
    })
    const json = await res.json()
    setTenants(json.tenants ?? [])
    setLoading(false)
  }

  useEffect(() => { load() }, [])

  async function act(tenantId: string, action: "approve" | "reject") {
    setActing(tenantId + action)
    const { data: { session } } = await supabase.auth.getSession()
    await fetch("/api/admin/pending", {
      method: "POST",
      headers: { "Content-Type": "application/json", authorization: `Bearer ${session?.access_token}` },
      body: JSON.stringify({ tenantId, action }),
    })
    await load()
    setActing(null)
  }

  return (
    <div style={{ minHeight: "100vh", background: "#030303", color: "#fff", fontFamily: "system-ui, sans-serif", padding: "24px 20px" }}>

      {/* Header */}
      <div style={{ display: "flex", alignItems: "center", gap: 12, marginBottom: 28 }}>
        <button onClick={() => router.push("/dashboard/master")}
          style={{ background: "none", border: "none", color: "#555", cursor: "pointer", padding: 4 }}>
          <ArrowLeft size={18} />
        </button>
        <div>
          <h1 style={{ fontSize: 20, fontWeight: 800, margin: 0 }}>Pending Review</h1>
          <p style={{ fontSize: 12, color: "#444", margin: 0, marginTop: 2 }}>New signups waiting for your approval</p>
        </div>
        <button onClick={load} style={{ marginLeft: "auto", background: "#111", border: "1px solid #1a1a1a", borderRadius: 8, padding: "6px 12px", color: "#555", cursor: "pointer", display: "flex", alignItems: "center", gap: 6, fontSize: 13 }}>
          <RefreshCw size={13} />
          Refresh
        </button>
      </div>

      {loading ? (
        <div style={{ textAlign: "center", color: "#333", paddingTop: 80, fontSize: 14 }}>Loading...</div>
      ) : tenants.length === 0 ? (
        <div style={{ textAlign: "center", paddingTop: 80 }}>
          <div style={{ fontSize: 40, marginBottom: 12 }}></div>
          <p style={{ color: "#333", fontSize: 14 }}>No pending signups — you're all caught up.</p>
        </div>
      ) : (
        <div style={{ display: "flex", flexDirection: "column", gap: 12 }}>
          {tenants.map(t => (
            <div key={t.id} style={{ background: "#080808", border: `1px solid ${t.needs_custom ? "#f59e0b30" : "#111"}`, borderRadius: 14, padding: "18px 20px" }}>

              {/* Top row */}
              <div style={{ display: "flex", alignItems: "flex-start", gap: 14, marginBottom: 14 }}>
                {/* Business type badge */}
                <div style={{ width: 42, height: 42, borderRadius: 12, background: `${TYPE_COLORS[t.business_type] ?? "#444"}15`, border: `1px solid ${TYPE_COLORS[t.business_type] ?? "#444"}30`, display: "flex", alignItems: "center", justifyContent: "center", fontSize: 18, flexShrink: 0 }}>
                  {t.business_type === "grooming" ? "" : t.business_type === "restaurant" ? "" : t.business_type === "landscaping" ? "" : t.business_type === "contractor" ? "" : t.business_type === "spa" ? "" : ""}
                </div>

                <div style={{ flex: 1, minWidth: 0 }}>
                  <div style={{ display: "flex", alignItems: "center", gap: 8, flexWrap: "wrap" }}>
                    <span style={{ fontSize: 15, fontWeight: 800 }}>{t.name}</span>
                    <span style={{ fontSize: 11, fontWeight: 700, padding: "2px 8px", borderRadius: 20, background: `${TYPE_COLORS[t.business_type] ?? "#444"}15`, color: TYPE_COLORS[t.business_type] ?? "#888", border: `1px solid ${TYPE_COLORS[t.business_type] ?? "#444"}30` }}>
                      {t.business_type}
                    </span>
                    {t.needs_custom && (
                      <span style={{ display: "flex", alignItems: "center", gap: 4, fontSize: 11, fontWeight: 700, padding: "2px 8px", borderRadius: 20, background: "#f59e0b15", color: "#f59e0b", border: "1px solid #f59e0b30" }}>
                        <AlertTriangle size={10} /> NEEDS CUSTOM DASHBOARD
                      </span>
                    )}
                  </div>
                  <div style={{ fontSize: 12, color: "#555", marginTop: 3 }}>
                    {t.email ?? "no email"} · {timeAgo(t.created_at)}
                  </div>
                </div>
              </div>

              {/* Description */}
              {t.description && (
                <div style={{ background: "#050505", border: "1px solid #0e0e0e", borderRadius: 10, padding: "10px 14px", marginBottom: 14, fontSize: 12, color: "#555", lineHeight: 1.7 }}>
                  "{t.description}"
                </div>
              )}

              {/* Dashboard preview */}
              <div style={{ display: "flex", alignItems: "center", gap: 8, marginBottom: 14, padding: "8px 12px", background: "#050505", border: "1px solid #0e0e0e", borderRadius: 10 }}>
                <span style={{ fontSize: 11, color: "#333" }}>Will get dashboard:</span>
                <span style={{ fontSize: 12, fontWeight: 700, color: TYPE_COLORS[t.business_type] ?? "#888" }}>{DASHBOARD_PATHS[t.business_type] ?? "/dashboard/contractor"}</span>
                {t.needs_custom && <span style={{ fontSize: 11, color: "#f59e0b", marginLeft: 4 }}>← wrong type, needs custom</span>}
              </div>

              {/* Actions */}
              <div style={{ display: "flex", gap: 10 }}>
                <button
                  disabled={!!acting}
                  onClick={() => act(t.id, "approve")}
                  style={{ flex: 1, display: "flex", alignItems: "center", justifyContent: "center", gap: 8, padding: "11px", borderRadius: 10, background: "#50c8a015", border: "1px solid #50c8a030", color: "#50c8a0", fontWeight: 700, fontSize: 13, cursor: acting ? "not-allowed" : "pointer", opacity: acting === t.id + "approve" ? 0.5 : 1 }}>
                  <CheckCircle size={15} />
                  {acting === t.id + "approve" ? "Approving..." : "Approve & Activate"}
                </button>
                <button
                  disabled={!!acting}
                  onClick={() => act(t.id, "reject")}
                  style={{ flex: 1, display: "flex", alignItems: "center", justifyContent: "center", gap: 8, padding: "11px", borderRadius: 10, background: "#e0555510", border: "1px solid #e0555530", color: "#e05555", fontWeight: 700, fontSize: 13, cursor: acting ? "not-allowed" : "pointer", opacity: acting === t.id + "reject" ? 0.5 : 1 }}>
                  <XCircle size={15} />
                  {acting === t.id + "reject" ? "Rejecting..." : "Reject & Delete"}
                </button>
              </div>
            </div>
          ))}
        </div>
      )}
    </div>
  )
}
