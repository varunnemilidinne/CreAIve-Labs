"use client"

import { useEffect, useState } from "react"
import { supabase } from "@/lib/supabase"
import { CheckCircle, Loader2, Brain, Code2, Rocket, Search } from "lucide-react"

const STEPS = [
  { id: "queued",      icon: Search,       label: "Researching your business",    sub: "Analyzing industry workflows, compliance, and automation opportunities" },
  { id: "researching", icon: Brain,        label: "Designing your platform",       sub: "Mapping every workflow, customer journey, and automation your business needs" },
  { id: "building",    icon: Code2,        label: "Building your dashboard",       sub: "Generating custom pages, API routes, and database tables" },
  { id: "deploying",   icon: Rocket,       label: "Deploying to production",       sub: "Pushing code to GitHub and deploying live" },
  { id: "complete",    icon: CheckCircle,  label: "Your dashboard is ready",       sub: "Redirecting you now..." },
]

export default function BuildingPage() {
  const [status, setStatus] = useState("queued")
  const [tenantId, setTenantId] = useState("")
  const [bizName, setBizName] = useState("")
  const [dashboardUrl, setDashboardUrl] = useState("")
  const [eta, setEta] = useState(180) // seconds
  const [stuckSince, setStuckSince] = useState(0) // seconds at current status
  const [retrying, setRetrying] = useState(false)
  const lastStatusRef = { value: "" }

  useEffect(() => {
    supabase.auth.getUser().then(async ({ data: { user } }) => {
      if (!user) return
      const { data: profile } = await supabase.from("profiles").select("tenant_id,name").eq("id", user.id).single()
      if (profile?.tenant_id) {
        setTenantId(profile.tenant_id)
        setBizName(profile.name ?? "")
      }
    })
  }, [])

  useEffect(() => {
    if (!tenantId) return
    const poll = setInterval(async () => {
      const res = await fetch(`/api/build-business/status?tenant_id=${tenantId}`)
      const json = await res.json()
      if (json.status) {
        if (json.status !== lastStatusRef.value) {
          lastStatusRef.value = json.status
          setStuckSince(0)
        } else {
          setStuckSince(s => s + 8)
        }
        setStatus(json.status)
      }
      if (json.dashboardUrl) setDashboardUrl(json.dashboardUrl)
      if (json.isDone) {
        clearInterval(poll)
        setTimeout(() => {
          window.location.href = json.dashboardUrl ?? "/dashboard"
        }, 2000)
      }
    }, 8000)

    // ETA countdown
    const countdown = setInterval(() => setEta(e => Math.max(0, e - 1)), 1000)

    return () => { clearInterval(poll); clearInterval(countdown) }
  }, [tenantId])

  async function handleRetry() {
    setRetrying(true)
    const { data: { session } } = await supabase.auth.getSession()
    await fetch("/api/build-business/reset", {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "Authorization": `Bearer ${session?.access_token}`,
      },
      body: JSON.stringify({ tenant_id: tenantId }),
    })
    setStatus("queued")
    setStuckSince(0)
    setEta(180)
    setRetrying(false)
  }

  const currentIdx = STEPS.findIndex(s => s.id === status)
  const activeIdx = currentIdx === -1 ? 0 : currentIdx
  const progress = Math.round(((activeIdx + 1) / STEPS.length) * 100)

  const fmtEta = eta > 60
    ? `~${Math.ceil(eta / 60)} min remaining`
    : eta > 0 ? `~${eta}s remaining` : "Almost done..."

  return (
    <div style={{ minHeight: "100vh", background: "#030303", color: "#fff", fontFamily: "system-ui,-apple-system,sans-serif", display: "flex", alignItems: "center", justifyContent: "center", padding: 24 }}>
      <div style={{ width: "100%", maxWidth: 520 }}>
        {/* Logo */}
        <div style={{ textAlign: "center", marginBottom: 40 }}>
          <div style={{ display: "inline-flex", alignItems: "center", gap: 8, marginBottom: 8 }}>
            <div style={{ width: 32, height: 32, background: "linear-gradient(135deg,#cc2020,#ff4444)", borderRadius: 8, display: "flex", alignItems: "center", justifyContent: "center", fontWeight: 900, fontSize: 16, color: "#fff" }}>C</div>
            <span style={{ fontWeight: 800, fontSize: 18, letterSpacing: -0.5 }}>CreAIveLabs</span>
          </div>
        </div>

        {/* Header */}
        <div style={{ textAlign: "center", marginBottom: 36 }}>
          <h1 style={{ fontSize: 26, fontWeight: 900, marginBottom: 8 }}>
            Building your {bizName || "business"} platform
          </h1>
          <p style={{ color: "#444", fontSize: 14 }}>
            Our AI is researching your industry and building a fully automated dashboard — customized exactly for how your business works.
          </p>
        </div>

        {/* Progress bar */}
        <div style={{ background: "#111", borderRadius: 99, height: 6, marginBottom: 32, overflow: "hidden" }}>
          <div style={{
            height: "100%", borderRadius: 99,
            background: "linear-gradient(90deg, #cc2020, #ff6b35)",
            width: `${progress}%`,
            transition: "width 1s ease",
          }} />
        </div>

        {/* Steps */}
        <div style={{ display: "flex", flexDirection: "column", gap: 12, marginBottom: 32 }}>
          {STEPS.map((step, i) => {
            const done = i < activeIdx
            const active = i === activeIdx
            const pending = i > activeIdx
            const Icon = step.icon

            return (
              <div key={step.id} style={{
                display: "flex", alignItems: "flex-start", gap: 14, padding: "14px 16px",
                background: done ? "#0a1a0a" : active ? "#0d0d0d" : "#070707",
                border: `1px solid ${done ? "#1a3a1a" : active ? "#222" : "#0d0d0d"}`,
                borderRadius: 12, transition: "all 0.4s",
              }}>
                <div style={{
                  width: 36, height: 36, borderRadius: "50%", flexShrink: 0,
                  background: done ? "#1a3a1a" : active ? "#1a1a1a" : "#0d0d0d",
                  border: `2px solid ${done ? "#50c8a0" : active ? "#333" : "#111"}`,
                  display: "flex", alignItems: "center", justifyContent: "center",
                  transition: "all 0.4s",
                }}>
                  {done
                    ? <CheckCircle size={16} color="#50c8a0" />
                    : active
                    ? <Loader2 size={16} color="#888" style={{ animation: "spin 1s linear infinite" }} />
                    : <Icon size={16} color="#222" />
                  }
                </div>
                <div style={{ flex: 1 }}>
                  <div style={{
                    fontSize: 14, fontWeight: done ? 700 : active ? 600 : 400,
                    color: done ? "#50c8a0" : active ? "#e8e8e8" : "#333",
                    marginBottom: 3, transition: "color 0.4s",
                  }}>{step.label}</div>
                  {(done || active) && (
                    <div style={{ fontSize: 12, color: done ? "#2a5a2a" : "#444", lineHeight: 1.5 }}>{step.sub}</div>
                  )}
                </div>
              </div>
            )
          })}
        </div>

        {/* ETA */}
        {status !== "complete" && status !== "complete_with_warnings" && (
          <div style={{ textAlign: "center", color: "#333", fontSize: 13 }}>
            {fmtEta}
            <span style={{ display: "block", marginTop: 6, fontSize: 11, color: "#222" }}>
              We'll SMS you when it's ready — you don't need to stay on this page
            </span>
          </div>
        )}

        {/* Stuck detection — show retry after 5 min at same status */}
        {stuckSince > 300 && status !== "complete" && status !== "complete_with_warnings" && (
          <div style={{ marginTop: 20, textAlign: "center", background: "#0d0d0d", border: "1px solid #1a1a1a", borderRadius: 12, padding: "16px 20px" }}>
            <p style={{ color: "#666", fontSize: 13, marginBottom: 12 }}>
              This is taking longer than expected. You can retry the build.
            </p>
            <button
              onClick={handleRetry}
              disabled={retrying}
              style={{ padding: "9px 20px", background: "#cc2020", border: "none", borderRadius: 9, color: "#fff", fontSize: 13, fontWeight: 700, cursor: "pointer", opacity: retrying ? 0.6 : 1 }}
            >
              {retrying ? "Restarting..." : "Retry Build"}
            </button>
          </div>
        )}

        <style>{`@keyframes spin { from{transform:rotate(0deg)} to{transform:rotate(360deg)} }`}</style>
      </div>
    </div>
  )
}
