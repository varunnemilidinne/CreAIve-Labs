"use client"

import { useEffect, useState } from "react"
import { supabase } from "@/lib/supabase"

const BROWN = "#c47a2b"

interface Pet { name: string; breed?: string; notes?: string }
interface CustomerProfile {
  id: string
  phone: string
  name: string | null
  pets: Pet[]
  preferences: string | null
  last_service: string | null
  last_call_date: string | null
  visit_count: number
  notes: string | null
  updated_at: string
}

export default function CustomersPage() {
  const [profiles, setProfiles] = useState<CustomerProfile[]>([])
  const [loading, setLoading] = useState(true)
  const [search, setSearch] = useState("")
  const [expanded, setExpanded] = useState<string | null>(null)

  useEffect(() => {
    loadProfiles()
  }, [])

  async function loadProfiles() {
    setLoading(true)
    const { data: { user } } = await supabase.auth.getUser()
    if (!user) return

    const { data: ownerProfile } = await supabase.from("profiles").select("tenant_id").eq("id", user.id).single()
    const tenantId = ownerProfile?.tenant_id
    if (!tenantId) { setLoading(false); return }
    const { data } = await supabase.from("customer_profiles").select("*").eq("tenant_id", tenantId).order("updated_at", { ascending: false })
    setProfiles(data ?? [])
    setLoading(false)
  }

  const filtered = profiles.filter(p => {
    const q = search.toLowerCase()
    if (!q) return true
    const petNames = (p.pets ?? []).map((pt: Pet) => pt.name).join(" ").toLowerCase()
    return (
      p.phone.includes(q) ||
      (p.name ?? "").toLowerCase().includes(q) ||
      petNames.includes(q)
    )
  })

  function formatPhone(phone: string) {
    const digits = phone.replace(/\D/g, "")
    if (digits.length === 11 && digits[0] === "1") {
      return `(${digits.slice(1, 4)}) ${digits.slice(4, 7)}-${digits.slice(7)}`
    }
    if (digits.length === 10) {
      return `(${digits.slice(0, 3)}) ${digits.slice(3, 6)}-${digits.slice(6)}`
    }
    return phone
  }

  return (
    <div style={{ padding: "20px 16px", maxWidth: 860, margin: "0 auto" }}>
      <div style={{ marginBottom: 24 }}>
        <h1 style={{ fontSize: 22, fontWeight: 900, marginBottom: 4 }}>Customer Memory</h1>
        <p style={{ color: "#555", fontSize: 13 }}>
          {profiles.length} customer{profiles.length !== 1 ? "s" : ""} — profiles built automatically from AI calls
        </p>
      </div>

      <input
        placeholder="Search by name, phone, or pet name..."
        value={search}
        onChange={e => setSearch(e.target.value)}
        style={{
          width: "100%", background: "#0a0a0a", border: "1px solid #1a1a1a",
          borderRadius: 10, padding: "10px 14px", color: "#fff", fontSize: 14,
          outline: "none", marginBottom: 16, boxSizing: "border-box",
        }}
      />

      {loading && <div style={{ color: "#555", fontSize: 14, paddingTop: 40, textAlign: "center" }}>Loading...</div>}

      {!loading && filtered.length === 0 && (
        <div style={{ color: "#333", fontSize: 14, paddingTop: 40, textAlign: "center" }}>
          {search ? "No results." : "No customer profiles yet — they appear automatically after AI calls."}
        </div>
      )}

      <div style={{ display: "flex", flexDirection: "column", gap: 8 }}>
        {filtered.map(p => {
          const pets: Pet[] = p.pets ?? []
          const isOpen = expanded === p.id
          return (
            <div
              key={p.id}
              style={{ background: "#0a0a0a", border: `1px solid ${isOpen ? BROWN + "44" : "#111"}`, borderRadius: 14, overflow: "hidden" }}
            >
              {/* Header row */}
              <button
                onClick={() => setExpanded(isOpen ? null : p.id)}
                style={{
                  width: "100%", display: "flex", alignItems: "center", gap: 14,
                  padding: "16px 18px", background: "none", border: "none", cursor: "pointer", textAlign: "left",
                }}
              >
                {/* Avatar */}
                <div style={{
                  width: 40, height: 40, borderRadius: 10, flexShrink: 0,
                  background: BROWN + "22", display: "flex", alignItems: "center", justifyContent: "center",
                  fontSize: 18,
                }}>
                  <span style={{ fontSize: 13, fontWeight: 900, color: BROWN }}>{pets.length > 0 ? "D" : "C"}</span>
                </div>

                <div style={{ flex: 1, minWidth: 0 }}>
                  <div style={{ fontWeight: 700, fontSize: 15, color: "#fff", marginBottom: 2 }}>
                    {p.name || formatPhone(p.phone)}
                  </div>
                  <div style={{ fontSize: 12, color: "#555", display: "flex", gap: 8, flexWrap: "wrap" }}>
                    {p.name && <span>{formatPhone(p.phone)}</span>}
                    {pets.length > 0 && <span>{pets.map((pt: Pet) => pt.name).filter(Boolean).join(", ")}</span>}
                    {p.last_service && <span style={{ color: BROWN }}>{p.last_service}</span>}
                  </div>
                </div>

                <div style={{ display: "flex", flexDirection: "column", alignItems: "flex-end", gap: 4, flexShrink: 0 }}>
                  <div style={{ background: BROWN + "22", color: BROWN, fontSize: 11, fontWeight: 700, padding: "3px 9px", borderRadius: 20 }}>
                    {p.visit_count ?? 1} visit{(p.visit_count ?? 1) === 1 ? "" : "s"}
                  </div>
                  {p.last_call_date && (
                    <div style={{ fontSize: 11, color: "#444" }}>{p.last_call_date}</div>
                  )}
                </div>
              </button>

              {/* Expanded details */}
              {isOpen && (
                <div style={{ borderTop: "1px solid #151515", padding: "16px 18px", display: "flex", flexDirection: "column", gap: 12 }}>
                  {pets.length > 0 && (
                    <div>
                      <div style={{ fontSize: 11, color: "#444", fontWeight: 700, textTransform: "uppercase", letterSpacing: 0.5, marginBottom: 8 }}>Pets</div>
                      <div style={{ display: "flex", flexDirection: "column", gap: 6 }}>
                        {pets.map((pet: Pet, i: number) => (
                          <div key={i} style={{ background: "#111", borderRadius: 8, padding: "10px 12px" }}>
                            <div style={{ fontWeight: 600, fontSize: 14, color: "#fff", marginBottom: pet.notes ? 4 : 0 }}>
                              {pet.name} {pet.breed ? <span style={{ color: "#555", fontWeight: 400 }}>({pet.breed})</span> : null}
                            </div>
                            {pet.notes && <div style={{ fontSize: 12, color: "#666" }}>{pet.notes}</div>}
                          </div>
                        ))}
                      </div>
                    </div>
                  )}

                  {p.preferences && (
                    <div>
                      <div style={{ fontSize: 11, color: "#444", fontWeight: 700, textTransform: "uppercase", letterSpacing: 0.5, marginBottom: 4 }}>Preferences</div>
                      <div style={{ fontSize: 13, color: "#aaa" }}>{p.preferences}</div>
                    </div>
                  )}

                  {p.notes && (
                    <div>
                      <div style={{ fontSize: 11, color: "#444", fontWeight: 700, textTransform: "uppercase", letterSpacing: 0.5, marginBottom: 4 }}>Notes</div>
                      <div style={{ fontSize: 13, color: "#aaa" }}>{p.notes}</div>
                    </div>
                  )}

                  <div style={{ display: "flex", gap: 16, fontSize: 12, color: "#444", paddingTop: 4, borderTop: "1px solid #111" }}>
                    <span>Phone: {formatPhone(p.phone)}</span>
                    {p.last_service && <span>Last: {p.last_service}</span>}
                  </div>
                </div>
              )}
            </div>
          )
        })}
      </div>
    </div>
  )
}
