"use client"

import { useEffect, useState } from "react"
import { supabase } from "@/lib/supabase"

function DeleteNow() {
  const [email, setEmail] = useState<string | null | undefined>(undefined)
  const [typed, setTyped] = useState("")
  const [busy, setBusy] = useState(false)
  const [done, setDone] = useState(false)
  const [error, setError] = useState("")

  useEffect(() => {
    supabase.auth.getSession().then(({ data }) => setEmail(data.session?.user.email ?? null))
  }, [])

  async function remove() {
    setBusy(true); setError("")
    const { data: { session } } = await supabase.auth.getSession()
    const res = await fetch("/api/account/delete", {
      method: "POST",
      headers: { "Content-Type": "application/json", Authorization: `Bearer ${session?.access_token ?? ""}` },
      body: JSON.stringify({ confirm: typed.trim().toUpperCase() }),
    })
    const data = await res.json().catch(() => ({}))
    setBusy(false)
    if (!res.ok) { setError(data.error || "Something went wrong. Please email hello@creaivelabs.com."); return }
    await supabase.auth.signOut()
    setDone(true)
  }

  const h2 = { fontSize: 18, fontWeight: 700, color: "#fff", marginBottom: 12 } as const
  if (done) return (
    <section style={{ marginBottom: 32, background: "#0d1a12", border: "1px solid #1f4d33", borderRadius: 12, padding: 20 }}>
      <h2 style={h2}>Your account has been deleted</h2>
      <p style={{ lineHeight: 1.7, fontSize: 15 }}>You have been signed out and can no longer log in. Your business data will be permanently erased within 7 business days.</p>
    </section>
  )
  if (email === undefined) return null
  if (email === null) return (
    <section style={{ marginBottom: 32 }}>
      <h2 style={h2}>How to Delete Your Account</h2>
      <p style={{ lineHeight: 1.7, fontSize: 15, marginBottom: 16 }}>
        <a href="/login" style={{ color: "#50c8a0" }}>Sign in</a> and open this page again to delete your account right away, or email us from your registered address:
      </p>
      <a href="mailto:hello@creaivelabs.com?subject=Account Deletion Request"
        style={{ display: "inline-block", background: "#e05555", color: "#fff", padding: "12px 24px", borderRadius: 8, fontWeight: 700, fontSize: 15, textDecoration: "none" }}>
        hello@creaivelabs.com
      </a>
    </section>
  )
  return (
    <section style={{ marginBottom: 32, border: "1px solid #3a1414", borderRadius: 12, padding: 20 }}>
      <h2 style={h2}>Delete {email}</h2>
      <p style={{ lineHeight: 1.7, fontSize: 15, marginBottom: 16 }}>
        This signs you out and disables this login immediately. Your business data is permanently erased within 7 business days. This cannot be undone.
      </p>
      <label style={{ display: "block", fontSize: 13, color: "#888", marginBottom: 6 }}>Type DELETE to confirm</label>
      <input value={typed} onChange={(e) => setTyped(e.target.value)} autoCapitalize="characters" autoComplete="off"
        style={{ width: "100%", maxWidth: 280, background: "#0b0b0b", border: "1px solid #2a2a2a", borderRadius: 8, padding: "10px 12px", color: "#fff", fontSize: 15, marginBottom: 12 }} />
      {error && <p style={{ color: "#e05555", fontSize: 14, marginBottom: 12 }}>{error}</p>}
      <div>
        <button onClick={remove} disabled={busy || typed.trim().toUpperCase() !== "DELETE"}
          style={{ background: typed.trim().toUpperCase() === "DELETE" ? "#cc2020" : "#2a1111", color: "#fff", border: "none", borderRadius: 8, padding: "12px 20px", fontWeight: 700, fontSize: 15, cursor: "pointer" }}>
          {busy ? "Deleting..." : "Permanently delete my account"}
        </button>
      </div>
    </section>
  )
}

export default function DeleteAccount() {
  return (
    <div style={{ maxWidth: 720, margin: "0 auto", padding: "60px 24px", fontFamily: "system-ui", color: "#ccc", background: "#030303", minHeight: "100vh" }}>
      <h1 style={{ fontSize: 28, fontWeight: 800, color: "#fff", marginBottom: 8 }}>Delete Your Account</h1>
      <p style={{ color: "#555", fontSize: 14, marginBottom: 40 }}>creAIve Labs — Account Deletion Request</p>

      <DeleteNow />

      <section style={{ marginBottom: 32 }}>
        <h2 style={{ fontSize: 18, fontWeight: 700, color: "#fff", marginBottom: 12 }}>What Gets Deleted</h2>
        <ul style={{ lineHeight: 2, fontSize: 15, paddingLeft: 20 }}>
          <li>Your account credentials and profile</li>
          <li>All business data (jobs, clients, appointments, invoices)</li>
          <li>Uploaded photos and documents</li>
          <li>Staff and crew records associated with your account</li>
          <li>All AI call history and transcripts</li>
        </ul>
      </section>

      <section style={{ marginBottom: 32 }}>
        <h2 style={{ fontSize: 18, fontWeight: 700, color: "#fff", marginBottom: 12 }}>What May Be Retained</h2>
        <ul style={{ lineHeight: 2, fontSize: 15, paddingLeft: 20 }}>
          <li>Transaction records required by law (up to 7 years for tax/legal compliance)</li>
          <li>Anonymized, aggregated analytics data with no personal identifiers</li>
        </ul>
      </section>

      <section style={{ marginBottom: 32 }}>
        <h2 style={{ fontSize: 18, fontWeight: 700, color: "#fff", marginBottom: 12 }}>Contact</h2>
        <p style={{ lineHeight: 1.7, fontSize: 15 }}>
          For any questions about data deletion:<br />
          <a href="mailto:hello@creaivelabs.com" style={{ color: "#50c8a0" }}>hello@creaivelabs.com</a>
        </p>
      </section>
    </div>
  )
}
