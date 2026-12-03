"use client"

import { useRouter } from "next/navigation"

export default function SignupSuccessPage() {
  const router = useRouter()

  return (
    <div style={{ background: "#030303", minHeight: "100vh", color: "#fff", fontFamily: "system-ui, -apple-system, sans-serif", display: "flex", alignItems: "center", justifyContent: "center", padding: 24 }}>
      <div style={{ textAlign: "center", maxWidth: 480 }}>
        <div style={{ width: 64, height: 64, borderRadius: "50%", background: "#0d1a0d", border: "2px solid #22c55e55", display: "flex", alignItems: "center", justifyContent: "center", margin: "0 auto 28px", fontSize: 28 }}>
          
        </div>
        <h1 style={{ fontSize: 32, fontWeight: 900, marginBottom: 14 }}>You&apos;re in!</h1>
        <p style={{ color: "#555", fontSize: 16, lineHeight: 1.75, marginBottom: 32 }}>
          Your 14-day free trial has started. We&apos;ll send a confirmation to your email with your login link.
        </p>
        <div style={{ background: "#0a0a0a", border: "1px solid #111", borderRadius: 16, padding: "24px 28px", marginBottom: 32, textAlign: "left" }}>
          <div style={{ fontSize: 13, fontWeight: 700, color: "#e05555", marginBottom: 16, letterSpacing: 0.5 }}>WHAT HAPPENS NEXT</div>
          {[
            { num: "1", text: "Check your email for your login link" },
            { num: "2", text: "Connect your Instagram & Facebook (takes 2 minutes)" },
            { num: "3", text: "Your AI starts posting and monitoring reviews" },
          ].map((s, i) => (
            <div key={i} style={{ display: "flex", gap: 14, alignItems: "flex-start", marginBottom: i < 2 ? 14 : 0 }}>
              <div style={{ width: 24, height: 24, borderRadius: "50%", background: "#1a0000", border: "1px solid #cc202033", display: "flex", alignItems: "center", justifyContent: "center", fontSize: 11, fontWeight: 800, color: "#e05555", flexShrink: 0 }}>{s.num}</div>
              <span style={{ color: "#555", fontSize: 14, lineHeight: 1.5, marginTop: 3 }}>{s.text}</span>
            </div>
          ))}
        </div>
        <button
          onClick={() => router.push("/login")}
          style={{ width: "100%", padding: "14px 0", borderRadius: 12, background: "#cc2020", color: "#fff", fontWeight: 700, fontSize: 15, border: "none", cursor: "pointer", marginBottom: 12 }}
        >
          Go to Dashboard →
        </button>
        <p style={{ color: "#333", fontSize: 12 }}>
          Questions? Email us at{" "}
          <a href="mailto:hello@creaivelabs.com" style={{ color: "#555", textDecoration: "none" }}>hello@creaivelabs.com</a>
        </p>
      </div>
    </div>
  )
}
