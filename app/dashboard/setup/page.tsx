"use client"

import { useEffect, useState } from "react"
import { supabase } from "@/lib/supabase"
import Link from "next/link"
import { ArrowLeft } from "lucide-react"

interface ClientSetup {
  id: string
  name: string
  businessType: string
  createdAt: string
  completedSteps: number
  totalSteps: number
  pct: number
  missing: string[]
}

const bizColor: Record<string, string> = {
  restaurant: "#e05555",
  grooming: "#e07030",
  contractor: "#4a9edd",
  landscaping: "#50c8a0",
}

function ProgressBar({ pct }: { pct: number }) {
  const color = pct === 100 ? "#50c8a0" : pct >= 60 ? "#e07030" : "#e05555"
  return (
    <div style={{ background: "#1a1a1a", borderRadius: 99, height: 6, width: "100%", overflow: "hidden" }}>
      <div style={{ height: "100%", width: `${pct}%`, background: color, borderRadius: 99, transition: "width 0.3s" }} />
    </div>
  )
}

export default function AdminSetupPage() {
  const [clients, setClients] = useState<ClientSetup[]>([])
  const [loading, setLoading] = useState(true)
  const [filter, setFilter] = useState<"all" | "incomplete" | "complete">("all")

  useEffect(() => {
    async function load() {
      const { data: { session } } = await supabase.auth.getSession()
      if (!session?.access_token) return
      const res = await fetch("/api/admin/clients-setup", {
        headers: { Authorization: `Bearer ${session.access_token}` },
      })
      if (res.ok) setClients(await res.json())
      setLoading(false)
    }
    load()
  }, [])

  const filtered = clients.filter(c =>
    filter === "all" ? true :
    filter === "complete" ? c.pct === 100 :
    c.pct < 100
  )

  const completeCount = clients.filter(c => c.pct === 100).length
  const incompleteCount = clients.filter(c => c.pct < 100).length

  return (
    <div className="min-h-screen bg-[#030303] text-white">
      <header className="border-b border-white/6 bg-[#0a0a0a] px-6 py-4 flex items-center gap-4">
        <Link href="/dashboard" style={{ color: "#555", display: "flex", alignItems: "center", gap: 6, fontSize: 13, textDecoration: "none" }}>
          <ArrowLeft size={14} /> Dashboard
        </Link>
        <span style={{ color: "#333" }}>/</span>
        <span style={{ fontSize: 14, fontWeight: 700 }}>Client Setup Status</span>
      </header>

      <main style={{ maxWidth: 900, margin: "0 auto", padding: "32px 24px" }}>
        <div style={{ marginBottom: 28 }}>
          <h1 style={{ fontSize: 22, fontWeight: 800, marginBottom: 4 }}>Client Setup Status</h1>
          <p style={{ color: "#555", fontSize: 14 }}>See what each client has configured and what's still missing.</p>
        </div>

        {/* Summary */}
        <div style={{ display: "grid", gridTemplateColumns: "repeat(3, 1fr)", gap: 12, marginBottom: 28 }}>
          {[
            { label: "Total Clients", value: clients.length, color: "#888" },
            { label: "Fully Set Up", value: completeCount, color: "#50c8a0" },
            { label: "Incomplete", value: incompleteCount, color: "#e05555" },
          ].map(s => (
            <div key={s.label} style={{ background: "#0a0a0a", border: "1px solid #111", borderRadius: 14, padding: "18px 20px" }}>
              <div style={{ fontSize: 11, color: "#555", fontWeight: 700, textTransform: "uppercase", letterSpacing: 0.6, marginBottom: 8 }}>{s.label}</div>
              <div style={{ fontSize: 28, fontWeight: 900, color: s.color }}>{s.value}</div>
            </div>
          ))}
        </div>

        {/* Filter tabs */}
        <div style={{ display: "flex", gap: 8, marginBottom: 20 }}>
          {(["all", "incomplete", "complete"] as const).map(f => (
            <button key={f} onClick={() => setFilter(f)} style={{
              padding: "6px 16px", borderRadius: 8, fontSize: 12, fontWeight: 700, cursor: "pointer",
              background: filter === f ? "#800000" : "#0a0a0a",
              border: `1px solid ${filter === f ? "#e05555" : "#1a1a1a"}`,
              color: filter === f ? "#e05555" : "#555",
            }}>
              {f === "all" ? "All" : f === "incomplete" ? `Incomplete (${incompleteCount})` : `Complete (${completeCount})`}
            </button>
          ))}
        </div>

        {loading && <p style={{ color: "#444", fontSize: 14 }}>Loading...</p>}

        {!loading && filtered.length === 0 && (
          <div style={{ background: "#0a0a0a", border: "1px solid #111", borderRadius: 14, padding: 40, textAlign: "center", color: "#333", fontSize: 14 }}>
            No clients
          </div>
        )}

        <div style={{ display: "flex", flexDirection: "column", gap: 12 }}>
          {filtered.map(client => {
            const color = bizColor[client.businessType] ?? "#888"
            return (
              <div key={client.id} style={{
                background: "#0a0a0a", border: "1px solid #111", borderRadius: 16, padding: "18px 20px",
              }}>
                <div style={{ display: "flex", alignItems: "flex-start", gap: 14, marginBottom: 12 }}>
                  <div style={{ width: 38, height: 38, borderRadius: 10, background: `${color}18`, border: `1px solid ${color}30`, display: "flex", alignItems: "center", justifyContent: "center", flexShrink: 0, fontSize: 16 }}>
                    {client.businessType === "restaurant" ? "" : client.businessType === "grooming" ? "" : client.businessType === "contractor" ? "" : ""}
                  </div>
                  <div style={{ flex: 1, minWidth: 0 }}>
                    <div style={{ display: "flex", alignItems: "center", gap: 10, marginBottom: 4, flexWrap: "wrap" }}>
                      <span style={{ fontSize: 15, fontWeight: 800, color: "#fff" }}>{client.name}</span>
                      <span style={{ fontSize: 11, color, background: `${color}15`, border: `1px solid ${color}30`, borderRadius: 6, padding: "2px 8px", fontWeight: 700, textTransform: "capitalize" }}>
                        {client.businessType}
                      </span>
                      <span style={{ fontSize: 11, color: "#444", marginLeft: "auto" }}>
                        Joined {new Date(client.createdAt).toLocaleDateString("en-US", { month: "short", day: "numeric", year: "numeric" })}
                      </span>
                    </div>
                    <div style={{ display: "flex", alignItems: "center", gap: 10, marginBottom: 8 }}>
                      <ProgressBar pct={client.pct} />
                      <span style={{ fontSize: 12, fontWeight: 700, color: client.pct === 100 ? "#50c8a0" : "#555", whiteSpace: "nowrap" }}>
                        {client.completedSteps}/{client.totalSteps}
                      </span>
                    </div>
                    {client.missing.length > 0 && (
                      <div style={{ display: "flex", flexWrap: "wrap", gap: 6 }}>
                        {client.missing.map(m => (
                          <span key={m} style={{ fontSize: 11, color: "#e05555", background: "#e0555512", border: "1px solid #e0555530", borderRadius: 6, padding: "2px 8px" }}>
                            {m}
                          </span>
                        ))}
                      </div>
                    )}
                    {client.pct === 100 && (
                      <span style={{ fontSize: 12, color: "#50c8a0", fontWeight: 600 }}> Fully configured</span>
                    )}
                  </div>
                </div>
              </div>
            )
          })}
        </div>
      </main>
    </div>
  )
}
