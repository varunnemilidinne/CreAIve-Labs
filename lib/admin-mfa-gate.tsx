"use client"

// Two-factor gate for admin pages. If the signed-in admin has an
// authenticator enrolled but this session has not passed it yet (aal1),
// ask for the 6-digit code before showing the page. Admin APIs enforce the
// same rule server side (lib/admin-auth.ts, api/ops_metrics.py).

import { useEffect, useState, type ReactNode } from "react"
import { supabase } from "@/lib/supabase"
import { ShieldCheck } from "lucide-react"

type State = "checking" | "challenge" | "ok" | "no-factor"

export function AdminMfaGate({ children }: { children: ReactNode }) {
  const [state, setState] = useState<State>("checking")
  const [code, setCode] = useState("")
  const [error, setError] = useState("")
  const [busy, setBusy] = useState(false)

  useEffect(() => {
    // If the check itself fails, show the page: admin APIs still enforce
    // two-factor on the server, so nothing is exposed.
    supabase.auth.mfa.getAuthenticatorAssuranceLevel().then(({ data }) => {
      if (!data) return setState("ok")
      if (data.nextLevel === "aal2" && data.currentLevel !== "aal2") return setState("challenge")
      setState(data.nextLevel === "aal2" ? "ok" : "no-factor")
    }).catch(() => setState("ok"))
  }, [])

  async function verify() {
    setBusy(true)
    setError("")
    const { data: factors } = await supabase.auth.mfa.listFactors()
    const totp = factors?.totp?.find((f) => f.status === "verified")
    if (!totp) { setBusy(false); setState("ok"); return }
    const { error: err } = await supabase.auth.mfa.challengeAndVerify({ factorId: totp.id, code: code.trim() })
    setBusy(false)
    if (err) { setError("That code did not work. Check your authenticator app and try again."); return }
    setState("ok")
  }

  if (state === "checking") return null

  if (state === "challenge") {
    return (
      <div style={{ minHeight: "100vh", background: "#030303", color: "#fff", display: "flex", alignItems: "center", justifyContent: "center", padding: 24, fontFamily: "var(--font-geist-sans), system-ui, sans-serif" }}>
        <form onSubmit={(e) => { e.preventDefault(); verify() }} style={{ width: "100%", maxWidth: 380, background: "#0a0a0a", border: "1px solid #1c1c1c", borderRadius: 16, padding: 28 }}>
          <div style={{ display: "flex", alignItems: "center", gap: 10, marginBottom: 10, color: "#50c8a0" }}><ShieldCheck size={20} /><strong style={{ color: "#fff", fontSize: 18 }}>Two-factor check</strong></div>
          <p style={{ color: "#777", fontSize: 13.5, lineHeight: 1.6, margin: "0 0 18px" }}>Enter the 6-digit code from your authenticator app to open the admin area.</p>
          <input
            autoFocus inputMode="numeric" autoComplete="one-time-code" maxLength={6} value={code}
            onChange={(e) => setCode(e.target.value.replace(/\D/g, ""))} placeholder="123456" aria-label="Authentication code"
            style={{ width: "100%", boxSizing: "border-box", background: "#0d0d0d", border: "1px solid " + (error ? "#e05555" : "#222"), borderRadius: 10, padding: "13px 14px", color: "#fff", fontSize: 20, letterSpacing: 6, outline: "none", textAlign: "center" }}
          />
          {error && <p style={{ color: "#e05555", fontSize: 12.5, margin: "10px 0 0" }}>{error}</p>}
          <button type="submit" disabled={busy || code.length !== 6} style={{ width: "100%", marginTop: 16, padding: "12px 0", borderRadius: 10, border: "none", background: "#cc2020", color: "#fff", fontWeight: 700, fontSize: 14, cursor: "pointer", opacity: busy || code.length !== 6 ? 0.5 : 1 }}>
            {busy ? "Checking…" : "Verify"}
          </button>
        </form>
      </div>
    )
  }

  return (
    <>
      {state === "no-factor" && (
        <div style={{ background: "#1a1200", borderBottom: "1px solid #f59e0b44", color: "#f5c46b", fontSize: 13, padding: "10px 24px", textAlign: "center", fontFamily: "var(--font-geist-sans), system-ui, sans-serif" }}>
          Your admin account has no two-factor login. <a href="/dashboard/security" style={{ color: "#fff", fontWeight: 700 }}>Set it up now</a>
        </div>
      )}
      {children}
    </>
  )
}
