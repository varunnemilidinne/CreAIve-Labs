"use client"

import { useEffect, useState } from "react"
import { supabase } from "@/lib/supabase"

type Step = 1 | 2 | 3

const BIZ_CONFIG: Record<string, { label: string; accent: string; dashboard: string; namePlaceholder: string }> = {
  restaurant:  { label: "Restaurant",    accent: "#e05555", dashboard: "/dashboard/restaurant",  namePlaceholder: "e.g. Mario's Italian Kitchen" },
  grooming:    { label: "Grooming Salon",accent: "#c47a2b", dashboard: "/dashboard/grooming",    namePlaceholder: "e.g. Pawsome Pet Grooming" },
  barbershop:  { label: "Barbershop",    accent: "#c47a2b", dashboard: "/dashboard/grooming",    namePlaceholder: "e.g. Precision Cuts Barbershop" },
  spa:         { label: "Spa & Wellness",accent: "#9b6dca", dashboard: "/dashboard/spa",         namePlaceholder: "e.g. Serenity Spa & Wellness" },
  clinic:      { label: "Clinic",        accent: "#0ea5e9", dashboard: "/dashboard/clinic",      namePlaceholder: "e.g. Family Health Clinic" },
  landscaping: { label: "Landscaping",   accent: "#22c55e", dashboard: "/dashboard/landscaping", namePlaceholder: "e.g. Green Thumb Landscaping" },
  contractor:  { label: "Contractor",    accent: "#e07030", dashboard: "/dashboard/contractor",  namePlaceholder: "e.g. Smith's Home Services" },
  gym:         { label: "Gym",           accent: "#f43f5e", dashboard: "/dashboard/gym",         namePlaceholder: "e.g. Iron Peak Fitness" },
  auto:        { label: "Auto Repair",   accent: "#64748b", dashboard: "/dashboard/auto",        namePlaceholder: "e.g. QuickFix Auto Repair" },
  foodtruck:   { label: "Food Truck",    accent: "#fb923c", dashboard: "/dashboard/foodtruck",   namePlaceholder: "e.g. Smoke & Fire BBQ Truck" },
  photography: { label: "Photography",   accent: "#a78bfa", dashboard: "/dashboard/photography", namePlaceholder: "e.g. Golden Hour Photography" },
}

function getConfig(type: string) {
  return BIZ_CONFIG[type] ?? { label: "Business", accent: "#cc2020", dashboard: "/dashboard/universal", namePlaceholder: "e.g. My Business" }
}

export default function OnboardingPage() {
  const [step, setStep] = useState<Step>(1)
  const [tenantId, setTenantId] = useState("")
  const [businessType, setBusinessType] = useState("")
  const [loading, setLoading] = useState(true)
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState("")

  const [businessName, setBusinessName] = useState("")
  const [phone, setPhone] = useState("")

  const [platforms, setPlatforms] = useState({ instagram: false, facebook: false })
  const [connectingMeta, setConnectingMeta] = useState(false)

  const cfg = getConfig(businessType)

  useEffect(() => {
    supabase.auth.getUser().then(async ({ data: { user } }) => {
      if (!user) { window.location.href = "/login"; return }
      const { data: profile } = await supabase.from("profiles").select("tenant_id, role").eq("id", user.id).single()
      if (!profile?.tenant_id) { window.location.href = "/login"; return }
      setTenantId(profile.tenant_id)

      const { data: tenant } = await supabase.from("tenants").select("name, business_type, onboarding_complete").eq("id", profile.tenant_id).single()
      const bType = tenant?.business_type ?? profile.role ?? "restaurant"
      setBusinessType(bType)

      if (tenant?.onboarding_complete) {
        window.location.href = getConfig(bType).dashboard
        return
      }
      if (tenant?.name && tenant.name !== "My Restaurant" && tenant.name !== "My Business") {
        setBusinessName(tenant.name)
      }
      setLoading(false)
    })
  }, [])

  async function saveStep1(e: React.FormEvent) {
    e.preventDefault()
    if (!businessName.trim()) { setError(`Please enter your ${cfg.label.toLowerCase()} name`); return }
    setSaving(true); setError("")
    const { error: err } = await supabase.from("tenants").update({
      name: businessName.trim(),
      phone: phone.trim() || null,
    }).eq("id", tenantId)
    if (err) { setError(err.message); setSaving(false); return }
    setSaving(false)
    setStep(2)
  }

  async function connectMeta() {
    setConnectingMeta(true)
    const { data: { session } } = await supabase.auth.getSession()
    if (!session?.access_token) { setConnectingMeta(false); return }
    const res = await fetch(`/api/meta/connect?tenantId=${tenantId}`)
    const data = await res.json()
    if (data.url) window.location.href = data.url
    setConnectingMeta(false)
  }

  async function checkPlatforms() {
    const { data: { session } } = await supabase.auth.getSession()
    if (!session?.access_token) return
    const res = await fetch("/api/restaurant/platforms", { headers: { Authorization: `Bearer ${session.access_token}` } })
    const data = await res.json()
    setPlatforms(data)
  }

  useEffect(() => {
    if (step === 2) checkPlatforms()
  }, [step])

  async function completeOnboarding() {
    setSaving(true)
    await supabase.from("tenants").update({ onboarding_complete: true }).eq("id", tenantId)
    window.location.href = cfg.dashboard
  }

  if (loading) return (
    <div style={{ minHeight: "100vh", background: "#030303", display: "flex", alignItems: "center", justifyContent: "center" }}>
      <div style={{ color: "#333", fontSize: 14 }}>Setting up your account...</div>
    </div>
  )

  return (
    <div style={{ minHeight: "100vh", background: "#030303", color: "#fff", fontFamily: "system-ui, -apple-system, sans-serif", display: "flex", alignItems: "center", justifyContent: "center", padding: 24 }}>
      <div style={{ width: "100%", maxWidth: 480 }}>

        {/* Logo */}
        <div style={{ display: "flex", alignItems: "center", gap: 10, marginBottom: 40, justifyContent: "center" }}>
          <svg width="36" height="36" viewBox="0 0 52 52" fill="none">
            <rect width="52" height="52" rx="14" fill="#111"/>
            <path d="M34 17a12 12 0 1 0 0 18" stroke={cfg.accent} strokeWidth="2.8" strokeLinecap="round"/>
            <circle cx="34" cy="26" r="4" fill={cfg.accent}/>
          </svg>
          <span style={{ fontWeight: 800, fontSize: 18 }}>cre<span style={{ color: cfg.accent }}>AI</span>ve <span style={{ color: "#444" }}>Labs</span></span>
        </div>

        {/* Step indicators */}
        <div style={{ display: "flex", alignItems: "center", justifyContent: "center", gap: 8, marginBottom: 36 }}>
          {([1, 2, 3] as Step[]).map((s) => (
            <div key={s} style={{ display: "flex", alignItems: "center", gap: 8 }}>
              <div style={{
                width: 28, height: 28, borderRadius: "50%",
                background: step > s ? "#22c55e" : step === s ? cfg.accent : "#111",
                border: `2px solid ${step > s ? "#22c55e" : step === s ? cfg.accent : "#222"}`,
                display: "flex", alignItems: "center", justifyContent: "center",
                fontSize: 11, fontWeight: 800,
                color: step > s ? "#fff" : step === s ? "#fff" : "#333",
                transition: "all 0.3s",
              }}>
                {step > s ? "" : s}
              </div>
              {s < 3 && <div style={{ width: 32, height: 2, background: step > s ? "#22c55e22" : "#111", borderRadius: 1 }} />}
            </div>
          ))}
        </div>

        {/* Step 1 — Business Details */}
        {step === 1 && (
          <div>
            <h1 style={{ fontSize: 26, fontWeight: 900, marginBottom: 8, textAlign: "center" }}>
              Welcome! Let&apos;s set up your {cfg.label.toLowerCase()}
            </h1>
            <p style={{ color: "#444", fontSize: 14, textAlign: "center", marginBottom: 32, lineHeight: 1.6 }}>
              This takes 2 minutes. We&apos;ll have your AI tools running by the end.
            </p>
            <form onSubmit={saveStep1} style={{ display: "flex", flexDirection: "column", gap: 14 }}>
              <div>
                <label style={{ display: "block", fontSize: 12, fontWeight: 700, color: "#555", marginBottom: 6, letterSpacing: 0.5, textTransform: "uppercase" as const }}>
                  {cfg.label} NAME *
                </label>
                <input
                  value={businessName}
                  onChange={e => setBusinessName(e.target.value)}
                  placeholder={cfg.namePlaceholder}
                  style={{ width: "100%", background: "#0d0d0d", border: "1px solid #222", borderRadius: 10, padding: "13px 14px", color: "#fff", fontSize: 15, outline: "none" }}
                />
              </div>
              <div>
                <label style={{ display: "block", fontSize: 12, fontWeight: 700, color: "#555", marginBottom: 6, letterSpacing: 0.5, textTransform: "uppercase" as const }}>PHONE NUMBER (optional)</label>
                <input
                  value={phone}
                  onChange={e => setPhone(e.target.value)}
                  placeholder="e.g. (555) 123-4567"
                  type="tel"
                  style={{ width: "100%", background: "#0d0d0d", border: "1px solid #222", borderRadius: 10, padding: "13px 14px", color: "#fff", fontSize: 15, outline: "none" }}
                />
              </div>
              {error && <div style={{ background: "#1a0000", border: "1px solid #cc202044", borderRadius: 8, padding: "10px 14px", color: "#e05555", fontSize: 13 }}>{error}</div>}
              <button
                type="submit"
                disabled={saving}
                style={{ marginTop: 8, width: "100%", padding: "14px 0", borderRadius: 12, background: cfg.accent, color: "#fff", fontWeight: 700, fontSize: 15, border: "none", cursor: "pointer", opacity: saving ? 0.7 : 1 }}
              >
                {saving ? "Saving..." : "Continue →"}
              </button>
            </form>
          </div>
        )}

        {/* Step 2 — Connect Instagram & Facebook */}
        {step === 2 && (
          <div>
            <h1 style={{ fontSize: 26, fontWeight: 900, marginBottom: 8, textAlign: "center" }}>Connect Social Media</h1>
            <p style={{ color: "#444", fontSize: 14, textAlign: "center", marginBottom: 32, lineHeight: 1.6 }}>
              Connect Instagram & Facebook so your AI can post for you. You can skip and connect later.
            </p>

            <div style={{ display: "flex", flexDirection: "column", gap: 12, marginBottom: 24 }}>
              <div style={{ background: "#080808", border: `1px solid ${platforms.facebook ? "#22c55e44" : "#111"}`, borderRadius: 14, padding: "16px 18px", display: "flex", alignItems: "center", justifyContent: "space-between" }}>
                <div style={{ display: "flex", alignItems: "center", gap: 12 }}>
                  <div style={{ width: 36, height: 36, borderRadius: 10, background: "#1877F222", display: "flex", alignItems: "center", justifyContent: "center", fontSize: 18 }}>f</div>
                  <div>
                    <div style={{ fontSize: 14, fontWeight: 700 }}>Facebook</div>
                    <div style={{ fontSize: 12, color: "#444" }}>{platforms.facebook ? "Connected" : "Not connected"}</div>
                  </div>
                </div>
                <div style={{ fontSize: 18 }}>{platforms.facebook ? "" : ""}</div>
              </div>

              <div style={{ background: "#080808", border: `1px solid ${platforms.instagram ? "#22c55e44" : "#111"}`, borderRadius: 14, padding: "16px 18px", display: "flex", alignItems: "center", justifyContent: "space-between" }}>
                <div style={{ display: "flex", alignItems: "center", gap: 12 }}>
                  <div style={{ width: 36, height: 36, borderRadius: 10, background: "#E1306C22", display: "flex", alignItems: "center", justifyContent: "center", fontSize: 18 }}></div>
                  <div>
                    <div style={{ fontSize: 14, fontWeight: 700 }}>Instagram</div>
                    <div style={{ fontSize: 12, color: "#444" }}>{platforms.instagram ? "Connected" : "Not connected"}</div>
                  </div>
                </div>
                <div style={{ fontSize: 18 }}>{platforms.instagram ? "" : ""}</div>
              </div>
            </div>

            {!platforms.facebook && (
              <button
                onClick={connectMeta}
                disabled={connectingMeta}
                style={{ width: "100%", padding: "13px 0", borderRadius: 12, background: "#1877F2", color: "#fff", fontWeight: 700, fontSize: 14, border: "none", cursor: "pointer", marginBottom: 10, opacity: connectingMeta ? 0.7 : 1 }}
              >
                {connectingMeta ? "Redirecting..." : "Connect with Facebook →"}
              </button>
            )}

            <button
              onClick={completeOnboarding}
              disabled={saving}
              style={{ width: "100%", padding: "13px 0", borderRadius: 12, background: platforms.facebook ? cfg.accent : "transparent", border: platforms.facebook ? "none" : "1px solid #222", color: platforms.facebook ? "#fff" : "#555", fontWeight: 700, fontSize: 14, cursor: "pointer", opacity: saving ? 0.7 : 1 }}
            >
              {saving ? "Setting up..." : platforms.facebook ? "Finish Setup →" : "Skip for now →"}
            </button>
            <p style={{ color: "#333", fontSize: 11, textAlign: "center", marginTop: 10 }}>You can connect social media later from your dashboard settings.</p>
          </div>
        )}

        {/* Step 3 — Auto-complete redirect */}
        {step === 3 && (
          <div style={{ textAlign: "center" }}>
            <div style={{ fontSize: 56, marginBottom: 20 }}></div>
            <h1 style={{ fontSize: 28, fontWeight: 900, marginBottom: 12 }}>You&apos;re all set!</h1>
            <p style={{ color: "#444", fontSize: 15, lineHeight: 1.7 }}>Redirecting you to your dashboard...</p>
          </div>
        )}

      </div>
    </div>
  )
}
