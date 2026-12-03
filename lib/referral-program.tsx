"use client"
// Shared across dashboards (restaurant, generated business systems). Accent and goals are per business.
/* eslint-disable @typescript-eslint/no-explicit-any, react-hooks/exhaustive-deps -- moved as-is from the restaurant marketing page */
import React, { useEffect, useState } from "react"
import { supabase } from "@/lib/supabase"

export default function ReferralProgram({ tenantId, accent }: { tenantId: string; accent: string }) {
  const ACCENT = accent
  const [cards, setCards] = useState<any[]>([])
  const [loading, setLoading] = useState(true)
  const [copied, setCopied] = useState<string | null>(null)

  useEffect(() => { load() }, [tenantId])

  async function load() {
    setLoading(true)
    const { data } = await supabase.from("loyalty_cards")
      .select("id,customer_name,customer_phone,total_points,referral_code,referral_count")
      .eq("tenant_id", tenantId)
      .order("referral_count", { ascending: false })
    setCards(data ?? [])
    setLoading(false)
  }

  async function generateCode(cardId: string, phone: string) {
    const code = phone.replace(/\D/g, "").slice(-6) + Math.random().toString(36).slice(2, 5).toUpperCase()
    await supabase.from("loyalty_cards").update({ referral_code: code }).eq("id", cardId)
    setCards(p => p.map(c => c.id === cardId ? { ...c, referral_code: code } : c))
  }

  function copyLink(code: string) {
    const link = `${window.location.origin}/ref/${code}`
    navigator.clipboard.writeText(link)
    setCopied(code)
    setTimeout(() => setCopied(null), 2000)
  }

  const totalReferrals = cards.reduce((s, c) => s + (c.referral_count || 0), 0)
  const topReferrer = cards.find(c => (c.referral_count || 0) > 0)

  if (loading) return <div style={{ padding: "32px 0", textAlign: "center", color: "var(--c-dim)", fontSize: 13 }}>Loading...</div>

  return (
    <div>
      <div style={{ fontSize: 15, fontWeight: 800, color: "var(--c-text)", marginBottom: 4 }}>Referral Program</div>
      <div style={{ fontSize: 12, color: "var(--c-dim)", marginBottom: 20 }}>Every customer gets a unique link. When a friend uses it, both earn bonus points.</div>

      <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr 1fr", gap: 10, marginBottom: 24 }}>
        {[
          { label: "Total Referrals", value: String(totalReferrals), color: ACCENT },
          { label: "Active Referrers", value: String(cards.filter(c => c.referral_count > 0).length), color: "#50c8a0" },
          { label: "Top Referrer", value: topReferrer?.customer_name?.split(" ")[0] ?? "—", color: "#f59e0b" },
        ].map(s => (
          <div key={s.label} style={{ background: "var(--c-surface)", border: "1px solid var(--c-subtle)", borderRadius: 14, padding: "14px 12px", textAlign: "center" }}>
            <div style={{ fontSize: 20, fontWeight: 900, color: s.color, marginBottom: 4 }}>{s.value}</div>
            <div style={{ fontSize: 10, color: "var(--c-dim)", fontWeight: 600, textTransform: "uppercase", letterSpacing: 0.4 }}>{s.label}</div>
          </div>
        ))}
      </div>

      <div style={{ display: "flex", flexDirection: "column", gap: 10 }}>
        {cards.map(c => (
          <div key={c.id} style={{ background: "var(--c-surface)", border: "1px solid var(--c-subtle)", borderRadius: 14, padding: 16, display: "flex", alignItems: "center", gap: 14 }}>
            <div style={{ flex: 1, minWidth: 0 }}>
              <div style={{ fontSize: 14, fontWeight: 700, color: "var(--c-text)", marginBottom: 2 }}>{c.customer_name}</div>
              <div style={{ fontSize: 11, color: "var(--c-dim)" }}>{c.customer_phone} · {c.total_points} pts · {c.referral_count || 0} referrals</div>
              {c.referral_code && (
                <div style={{ fontSize: 11, color: "#4a9edd", marginTop: 4, fontFamily: "monospace" }}>
                  /ref/{c.referral_code}
                </div>
              )}
            </div>
            {c.referral_code ? (
              <button onClick={() => copyLink(c.referral_code)} style={{ background: copied === c.referral_code ? "#1a3a1a" : "var(--c-raised)", border: `1px solid ${copied === c.referral_code ? "#2d6a2d" : "var(--c-border)"}`, borderRadius: 8, padding: "8px 14px", color: copied === c.referral_code ? "#4ade80" : "var(--c-muted)", fontSize: 12, fontWeight: 700, cursor: "pointer", whiteSpace: "nowrap" }}>
                {copied === c.referral_code ? "Copied!" : "Copy Link"}
              </button>
            ) : (
              <button onClick={() => generateCode(c.id, c.customer_phone)} style={{ background: ACCENT, border: "none", borderRadius: 8, padding: "8px 14px", color: "#fff", fontSize: 12, fontWeight: 700, cursor: "pointer", whiteSpace: "nowrap" }}>
                Generate
              </button>
            )}
          </div>
        ))}
      </div>
    </div>
  )
}

//  META ADS 
