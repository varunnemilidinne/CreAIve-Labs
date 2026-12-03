"use client"

import { useEffect, useState } from "react"
import { supabase } from "@/lib/supabase"

interface CustomerProfile {
  id: string
  name: string | null
  phone: string
  email: string | null
  visit_count: number
  last_call_date: string | null
  notes: string | null
  created_at: string
}

export default function ClientCustomersPage() {
  const [profiles, setProfiles] = useState<CustomerProfile[]>([])
  const [loading, setLoading]   = useState(true)
  const [search, setSearch]     = useState("")

  useEffect(() => {
    supabase.auth.getUser().then(async ({ data: { user } }) => {
      if (!user) return
      const { data: ownerProfile } = await supabase.from("profiles").select("tenant_id").eq("id", user.id).single()
      const tenantId = ownerProfile?.tenant_id
      if (!tenantId) { setLoading(false); return }
      const { data } = await supabase.from("customer_profiles").select("*").eq("tenant_id", tenantId).order("last_call_date", { ascending: false })
      setProfiles(data ?? [])
      setLoading(false)
    })
  }, [])

  const filtered = profiles.filter(p =>
    !search ||
    p.name?.toLowerCase().includes(search.toLowerCase()) ||
    p.phone?.includes(search) ||
    p.email?.toLowerCase().includes(search.toLowerCase())
  )

  return (
    <div style={{ padding: "20px 16px", maxWidth: 800, margin: "0 auto" }}>
      <div style={{ marginBottom: 20 }}>
        <h1 style={{ fontSize: 20, fontWeight: 900, color: "#fff", margin: 0 }}>Customers</h1>
        <p style={{ color: "#555", fontSize: 13, marginTop: 4 }}>{profiles.length} profiles — built automatically from AI calls</p>
      </div>

      <input
        value={search} onChange={e => setSearch(e.target.value)}
        placeholder="Search by name, phone, or email..."
        style={{ width: "100%", background: "#0a0a0a", border: "1px solid #1a1a1a", borderRadius: 10, padding: "10px 14px", color: "#fff", fontSize: 13, outline: "none", marginBottom: 16, boxSizing: "border-box" }}
      />

      {loading && <div style={{ padding: 40, textAlign: "center", color: "#555", fontSize: 14 }}>Loading...</div>}
      {!loading && filtered.length === 0 && (
        <div style={{ padding: 40, textAlign: "center", color: "#333", fontSize: 14 }}>
          {search ? "No matching customers." : "No customer profiles yet — they appear after AI calls."}
        </div>
      )}

      <div style={{ display: "flex", flexDirection: "column", gap: 8 }}>
        {filtered.map(p => (
          <div key={p.id} style={{ background: "#0a0a0a", border: "1px solid #111", borderRadius: 12, padding: "14px 16px", display: "flex", justifyContent: "space-between", alignItems: "center" }}>
            <div style={{ display: "flex", alignItems: "center", gap: 12 }}>
              <div style={{ width: 38, height: 38, borderRadius: "50%", background: "#111", display: "flex", alignItems: "center", justifyContent: "center", fontSize: 13, fontWeight: 900, color: "#555", flexShrink: 0 }}>C</div>
              <div>
                <div style={{ fontSize: 14, fontWeight: 600, color: "#fff" }}>{p.name ?? p.phone}</div>
                <div style={{ fontSize: 12, color: "#555", marginTop: 2 }}>
                  {p.phone}{p.email ? ` · ${p.email}` : ""}
                </div>
                {p.notes && <div style={{ fontSize: 11, color: "#444", marginTop: 3, maxWidth: 300 }}>{p.notes.slice(0, 80)}</div>}
              </div>
            </div>
            <div style={{ textAlign: "right", flexShrink: 0, marginLeft: 12 }}>
              <div style={{ fontSize: 13, fontWeight: 700, color: "#4a9edd" }}>{p.visit_count ?? 0} visits</div>
              {p.last_call_date && (
                <div style={{ fontSize: 11, color: "#444", marginTop: 2 }}>
                  Last: {new Date(p.last_call_date).toLocaleDateString("en-US", { month: "short", day: "numeric" })}
                </div>
              )}
            </div>
          </div>
        ))}
      </div>
    </div>
  )
}
