"use client"
// AI Ad Studio for any business: three ready-to-use ad variations written from the business's
// own name, trade and services (/api/ads/creative). Restaurants keep their menu-based studio.
/* eslint-disable @typescript-eslint/no-explicit-any -- ad variations are free-form JSON */
import React, { useState } from "react"

export default function AdStudio({ tenantId, token, accent, goals, offerHint = "e.g. 15% off your first visit this month", audienceHint = "e.g. homeowners nearby, new movers, busy families" }: {
  tenantId: string; token: string; accent: string; goals: { value: string; label: string }[]; offerHint?: string; audienceHint?: string
}) {
  const ACCENT = accent
  const [goal, setGoal] = useState(goals[0]?.value ?? "brand awareness")
  const [platform, setPlatform] = useState("instagram")
  const [offer, setOffer] = useState("")
  const [audience, setAudience] = useState("")
  const [loading, setLoading] = useState(false)
  const [variations, setVariations] = useState<any[]>([])
  const [copied, setCopied] = useState<number | null>(null)
  const [error, setError] = useState<string | null>(null)

  async function generate() {
    setLoading(true); setError(null); setVariations([])
    try {
      const res = await fetch("/api/ads/creative", {
        method: "POST",
        headers: { "Content-Type": "application/json", Authorization: `Bearer ${token}` },
        body: JSON.stringify({ tenantId, goal, platform, offer, audience }),
      })
      const json = await res.json()
      if (json.error) { setError(json.error); return }
      setVariations(json.variations ?? [])
    } catch (e: any) { setError(e.message) }
    setLoading(false)
  }

  function copyAll(v: any) {
    const text = `${v.hook}\n\n${v.body}\n\n${v.cta}\n\n${v.hashtags}`
    navigator.clipboard.writeText(text)
    setCopied(v.variation)
    setTimeout(() => setCopied(null), 2000)
  }

  const inputStyle = { width: "100%", background: "var(--c-surface)", border: "1px solid var(--c-border)", borderRadius: 10, padding: "10px 14px", color: "var(--c-text)", fontSize: 13, outline: "none", boxSizing: "border-box" as const }
  const labelStyle = { fontSize: 11, fontWeight: 700, color: "var(--c-dim)", textTransform: "uppercase" as const, letterSpacing: 0.5, marginBottom: 6, display: "block" }

  return (
    <div>
      <div style={{ fontSize: 15, fontWeight: 800, color: "var(--c-text)", marginBottom: 4 }}>AI Ad Studio</div>
      <div style={{ fontSize: 12, color: "var(--c-dim)", marginBottom: 20 }}>Generate 3 ready-to-use ad copy variations for your campaign</div>

      <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 14, marginBottom: 14 }}>
        <div>
          <label style={labelStyle}>Campaign Goal</label>
          <select value={goal} onChange={e => setGoal(e.target.value)} style={inputStyle}>
            {goals.map((g) => <option key={g.value} value={g.value}>{g.label}</option>)}
            <option value="special event">Special Event</option>
          </select>
        </div>
        <div>
          <label style={labelStyle}>Platform</label>
          <select value={platform} onChange={e => setPlatform(e.target.value)} style={inputStyle}>
            <option value="instagram">Instagram</option>
            <option value="facebook">Facebook</option>
            <option value="tiktok">TikTok</option>
            <option value="google">Google</option>
          </select>
        </div>
      </div>

      <div style={{ marginBottom: 14 }}>
        <label style={labelStyle}>Special Offer (optional)</label>
        <input value={offer} onChange={e => setOffer(e.target.value)} placeholder={offerHint} style={inputStyle} />
      </div>
      <div style={{ marginBottom: 20 }}>
        <label style={labelStyle}>Target Audience (optional)</label>
        <input value={audience} onChange={e => setAudience(e.target.value)} placeholder={audienceHint} style={inputStyle} />
      </div>

      <button onClick={generate} disabled={loading} style={{ width: "100%", background: ACCENT, border: "none", borderRadius: 12, padding: "14px 0", color: "#fff", fontSize: 14, fontWeight: 800, cursor: loading ? "not-allowed" : "pointer", opacity: loading ? 0.7 : 1, marginBottom: 24 }}>
        {loading ? "Generating 3 variations..." : "Generate Ad Copy"}
      </button>

      {error && <div style={{ color: "#f87171", fontSize: 13, marginBottom: 16 }}>{error}</div>}

      {variations.map(v => (
        <div key={v.variation} style={{ background: "var(--c-surface)", border: "1px solid var(--c-subtle)", borderRadius: 16, padding: 20, marginBottom: 14 }}>
          <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: 14 }}>
            <div style={{ display: "flex", gap: 8, alignItems: "center" }}>
              <span style={{ background: ACCENT + "22", border: `1px solid ${ACCENT}44`, borderRadius: 6, padding: "3px 10px", fontSize: 11, fontWeight: 700, color: ACCENT }}>#{v.variation}</span>
              <span style={{ fontSize: 12, color: "var(--c-dim)", fontWeight: 600 }}>{v.angle}</span>
            </div>
            <button onClick={() => copyAll(v)} style={{ background: copied === v.variation ? "#1a3a1a" : "var(--c-raised)", border: `1px solid ${copied === v.variation ? "#2d6a2d" : "var(--c-border)"}`, borderRadius: 8, padding: "6px 14px", color: copied === v.variation ? "#4ade80" : "var(--c-muted)", fontSize: 12, fontWeight: 700, cursor: "pointer" }}>
              {copied === v.variation ? "Copied!" : "Copy All"}
            </button>
          </div>
          <div style={{ marginBottom: 10 }}>
            <div style={{ fontSize: 10, color: "var(--c-dim)", fontWeight: 700, textTransform: "uppercase", marginBottom: 4 }}>Hook</div>
            <div style={{ fontSize: 15, fontWeight: 800, color: "var(--c-text)" }}>{v.hook}</div>
          </div>
          <div style={{ marginBottom: 10 }}>
            <div style={{ fontSize: 10, color: "var(--c-dim)", fontWeight: 700, textTransform: "uppercase", marginBottom: 4 }}>Body</div>
            <div style={{ fontSize: 13, color: "var(--c-muted)", lineHeight: 1.6 }}>{v.body}</div>
          </div>
          <div style={{ marginBottom: 10 }}>
            <div style={{ fontSize: 10, color: "var(--c-dim)", fontWeight: 700, textTransform: "uppercase", marginBottom: 4 }}>Call to Action</div>
            <div style={{ fontSize: 13, fontWeight: 700, color: "var(--c-text)" }}>{v.cta}</div>
          </div>
          <div style={{ fontSize: 12, color: "#4a9edd" }}>{v.hashtags}</div>
        </div>
      ))}
    </div>
  )
}

//  SPEND ANALYZER
