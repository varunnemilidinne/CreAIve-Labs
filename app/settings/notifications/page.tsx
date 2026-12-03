"use client"

import { useEffect, useState } from "react"
import { supabase } from "@/lib/supabase"

// Per-user notification preferences. Promotions are off until the user turns
// them on (Apple guideline 4.5.4); service updates always arrive.
export default function NotificationSettings() {
  const [state, setState] = useState<{ promotions: boolean; devices: number } | null>(null)
  const [error, setError] = useState("")
  const [saving, setSaving] = useState(false)

  async function token() {
    const { data } = await supabase.auth.getSession()
    if (!data.session) { window.location.href = "/login"; return null }
    return data.session.access_token
  }

  useEffect(() => {
    (async () => {
      const t = await token(); if (!t) return
      const res = await fetch("/api/notify/prefs", { headers: { Authorization: `Bearer ${t}` } })
      const data = await res.json().catch(() => ({}))
      if (!res.ok) { setError(data.error || "Could not load your settings"); return }
      setState({ promotions: !!data.promotions, devices: data.devices ?? 0 })
      fetch("/api/notify/prefs", { method: "POST", headers: { "Content-Type": "application/json", Authorization: `Bearer ${t}` }, body: JSON.stringify({ tz: Intl.DateTimeFormat().resolvedOptions().timeZone }) }).catch(() => {})
    })()
  }, [])

  async function toggle() {
    if (!state) return
    setSaving(true); setError("")
    const t = await token(); if (!t) return
    const next = !state.promotions
    const res = await fetch("/api/notify/prefs", { method: "POST", headers: { "Content-Type": "application/json", Authorization: `Bearer ${t}` }, body: JSON.stringify({ promotions: next }) })
    setSaving(false)
    if (!res.ok) { setError("Could not save. Please try again."); return }
    setState({ ...state, promotions: next })
  }

  return (
    <div style={{ minHeight: "100vh", background: "#030303", color: "#ccc", fontFamily: "system-ui", padding: "calc(env(safe-area-inset-top) + 40px) 24px 60px" }}>
      <div style={{ maxWidth: 560, margin: "0 auto" }}>
        <a href="/login" style={{ color: "#888", fontSize: 13, textDecoration: "none" }}>Back to dashboard</a>
        <h1 style={{ fontSize: 26, fontWeight: 800, color: "#fff", margin: "16px 0 6px" }}>Notifications</h1>
        <p style={{ color: "#777", fontSize: 14, marginBottom: 28 }}>Choose what creAIve Labs can send to this account.</p>

        {error && <p style={{ color: "#e05555", fontSize: 14, marginBottom: 16 }}>{error}</p>}

        <div style={{ border: "1px solid #1f1f1f", borderRadius: 12, overflow: "hidden" }}>
          <Row title="Orders, calls and account updates" desc="New orders, calls your AI answered, and important service notices. Always on." right={<span style={{ color: "#50c8a0", fontSize: 13, fontWeight: 700 }}>On</span>} />
          <Row
            title="Offers and tips"
            desc="Occasional product tips, new features and offers from creAIve Labs."
            right={
              <button onClick={toggle} disabled={!state || saving} aria-pressed={state?.promotions ?? false}
                style={{ width: 52, height: 30, borderRadius: 16, border: "none", cursor: "pointer", background: state?.promotions ? "#50c8a0" : "#333", position: "relative", opacity: state ? 1 : 0.5 }}>
                <span style={{ position: "absolute", top: 3, left: state?.promotions ? 25 : 3, width: 24, height: 24, borderRadius: 12, background: "#fff", transition: "left .15s" }} />
              </button>
            }
          />
        </div>

        {state && state.devices === 0 && (
          <p style={{ color: "#888", fontSize: 13, marginTop: 16, lineHeight: 1.6 }}>
            No device is set up for notifications on this account yet. Open the creAIve Labs iPhone app and allow notifications, or allow them in this browser.
          </p>
        )}
      </div>
    </div>
  )
}

function Row({ title, desc, right }: { title: string; desc: string; right: React.ReactNode }) {
  return (
    <div style={{ display: "flex", alignItems: "center", gap: 16, padding: "16px 18px", borderTop: "1px solid #141414" }}>
      <div style={{ flex: 1 }}>
        <div style={{ color: "#fff", fontWeight: 700, fontSize: 15 }}>{title}</div>
        <div style={{ color: "#777", fontSize: 13, marginTop: 4, lineHeight: 1.5 }}>{desc}</div>
      </div>
      {right}
    </div>
  )
}
