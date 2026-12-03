"use client"

// Admin two-factor setup (TOTP with any authenticator app).

import { useEffect, useState } from "react"
import { supabase } from "@/lib/supabase"
import { ArrowLeft, ShieldCheck } from "lucide-react"

type Enroll = { factorId: string; qr: string; secret: string }

export default function SecurityPage() {
  const [loading, setLoading] = useState(true)
  const [enabled, setEnabled] = useState(false)
  const [enroll, setEnroll] = useState<Enroll | null>(null)
  const [code, setCode] = useState("")
  const [msg, setMsg] = useState("")
  const [busy, setBusy] = useState(false)

  async function refresh() {
    const { data: { session } } = await supabase.auth.getSession()
    if (!session) { window.location.href = "/login"; return }
    const { data } = await supabase.auth.mfa.listFactors()
    setEnabled(!!data?.totp?.some((f) => f.status === "verified"))
    setLoading(false)
  }

  // refresh() only sets state after awaiting Supabase.
  // eslint-disable-next-line react-hooks/set-state-in-effect
  useEffect(() => { refresh() }, [])

  async function start() {
    setBusy(true); setMsg("")
    // Clear any half-finished setup from an earlier attempt.
    const { data } = await supabase.auth.mfa.listFactors()
    for (const f of data?.all ?? []) if (f.status !== "verified") await supabase.auth.mfa.unenroll({ factorId: f.id })
    const { data: e, error } = await supabase.auth.mfa.enroll({ factorType: "totp", friendlyName: "Authenticator " + new Date().toISOString().slice(0, 10) })
    setBusy(false)
    if (error || !e) { setMsg(error?.message || "Could not start setup."); return }
    setEnroll({ factorId: e.id, qr: e.totp.qr_code, secret: e.totp.secret })
  }

  async function confirm() {
    if (!enroll) return
    setBusy(true); setMsg("")
    const { error } = await supabase.auth.mfa.challengeAndVerify({ factorId: enroll.factorId, code: code.trim() })
    setBusy(false)
    if (error) { setMsg("That code did not work. Wait for a fresh code and try again."); return }
    setEnroll(null); setCode(""); setEnabled(true)
  }

  const card: React.CSSProperties = { background: "#0a0a0a", border: "1px solid #141414", borderRadius: 16, padding: 24, maxWidth: 520 }
  const btn: React.CSSProperties = { padding: "11px 18px", borderRadius: 10, border: "none", background: "#cc2020", color: "#fff", fontWeight: 700, fontSize: 14, cursor: "pointer" }

  return (
    <div style={{ minHeight: "100vh", background: "#030303", color: "#fff", fontFamily: "var(--font-geist-sans), system-ui, sans-serif" }}>
      <header style={{ borderBottom: "1px solid #111", background: "#0a0a0a", padding: "16px 24px" }}>
        <a href="/dashboard" style={{ display: "inline-flex", alignItems: "center", gap: 8, color: "#888", fontSize: 13, textDecoration: "none" }}><ArrowLeft size={14} /> Admin dashboard</a>
      </header>
      <main style={{ maxWidth: 900, margin: "0 auto", padding: "32px 24px" }}>
        <h1 style={{ fontSize: 26, fontWeight: 900, margin: "0 0 6px" }}>Account security</h1>
        <p style={{ color: "#555", fontSize: 13.5, margin: "0 0 24px" }}>Two-factor login protects the admin area even if your password leaks.</p>
        {loading ? null : enabled ? (
          <div style={card}>
            <div style={{ display: "flex", alignItems: "center", gap: 10, color: "#50c8a0", fontWeight: 800 }}><ShieldCheck size={20} /> Two-factor login is on</div>
            <p style={{ color: "#777", fontSize: 13.5, lineHeight: 1.6, margin: "10px 0 0" }}>Admin pages and admin APIs now ask for a code from your authenticator app once per session.</p>
          </div>
        ) : enroll ? (
          <div style={card}>
            <p style={{ color: "#ccc", fontSize: 14, margin: "0 0 14px" }}>1. Scan this with Google Authenticator, 1Password, Authy or similar.</p>
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img src={enroll.qr} alt="Two-factor QR code" width={200} height={200} style={{ background: "#fff", borderRadius: 12, padding: 8 }} />
            <p style={{ color: "#555", fontSize: 12, margin: "10px 0 18px", wordBreak: "break-all" }}>Can&apos;t scan? Enter this key: <code style={{ color: "#aaa" }}>{enroll.secret}</code></p>
            <p style={{ color: "#ccc", fontSize: 14, margin: "0 0 10px" }}>2. Enter the 6-digit code it shows.</p>
            <div style={{ display: "flex", gap: 10, flexWrap: "wrap" }}>
              <input inputMode="numeric" autoComplete="one-time-code" maxLength={6} value={code} onChange={(e) => setCode(e.target.value.replace(/\D/g, ""))} placeholder="123456" aria-label="Authentication code"
                style={{ flex: "1 1 160px", background: "#0d0d0d", border: "1px solid #222", borderRadius: 10, padding: "11px 14px", color: "#fff", fontSize: 18, letterSpacing: 5, outline: "none" }} />
              <button onClick={confirm} disabled={busy || code.length !== 6} style={{ ...btn, opacity: busy || code.length !== 6 ? 0.5 : 1 }}>{busy ? "Checking…" : "Turn on"}</button>
            </div>
          </div>
        ) : (
          <div style={card}>
            <p style={{ color: "#ccc", fontSize: 14, lineHeight: 1.6, margin: "0 0 16px" }}>Two-factor login is off. Setup takes about a minute with any authenticator app.</p>
            <button onClick={start} disabled={busy} style={btn}>{busy ? "Starting…" : "Set up two-factor login"}</button>
          </div>
        )}
        {msg && <p style={{ color: "#e05555", fontSize: 13, marginTop: 14 }}>{msg}</p>}
      </main>
    </div>
  )
}
