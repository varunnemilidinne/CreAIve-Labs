"use client"

import { AdminMfaGate } from "@/lib/admin-mfa-gate"
import { useEffect, useState } from "react"
import { supabase } from "@/lib/supabase"
import { Users, MessageSquare, TrendingUp, Calendar, LogOut, ArrowRight, ChevronDown, ChevronUp, Clock, CheckCircle, AlertCircle, Loader2, Zap, Building2, Play, RefreshCw, X, Trash2, StopCircle, DollarSign, Cpu } from "lucide-react"

type BuildRow = {
  id: string
  business_type: string
  business_name: string
  status: string
  created_at: string
  built_at: string | null
  dashboard_url: string | null
  research_data: any | null
  agent_report: string | null
  test_score: string | null
  total_input_tokens: number | null
  total_output_tokens: number | null
  total_cost_usd: number | null
  files_generated: number | null
}

const STATUS_COLOR: Record<string, string> = {
  queued:      "#888",
  researching: "#e07030",
  building:    "#4a9edd",
  deploying:   "#9b6edc",
  complete:    "#50c8a0",
  failed:      "#e05555",
}

const STATUS_ICON: Record<string, React.ReactNode> = {
  queued:      <Clock size={13} />,
  researching: <Loader2 size={13} style={{ animation: "spin 1s linear infinite" }} />,
  building:    <Loader2 size={13} style={{ animation: "spin 1s linear infinite" }} />,
  deploying:   <Loader2 size={13} style={{ animation: "spin 1s linear infinite" }} />,
  complete:    <CheckCircle size={13} />,
  failed:      <AlertCircle size={13} />,
}

function AdminDashboardInner() {
  const [user, setUser] = useState<{ email: string } | null>(null)
  const [counts, setCounts] = useState({ clients: 0, leads: 0, messages: 0, calls: 0 })
  const [builds, setBuilds] = useState<BuildRow[]>([])
  const [expanded, setExpanded] = useState<string | null>(null)
  const [triggering, setTriggering] = useState<string | null>(null)
  const [deleting, setDeleting] = useState<string | null>(null)
  const [pipelineRuns, setPipelineRuns] = useState<any[]>([])
  const [expandedRun, setExpandedRun] = useState<string | null>(null)

  useEffect(() => {
    supabase.auth.getUser().then(({ data }) => {
      if (!data.user) { window.location.href = "/login"; return }
      setUser({ email: data.user.email ?? "" })
    })

    const now = new Date()
    const firstOfMonth = new Date(now.getFullYear(), now.getMonth(), 1).toISOString()

    Promise.all([
      supabase.from("tenants").select("id", { count: "exact", head: true }),
      supabase.from("leads").select("id", { count: "exact", head: true }).gte("created_at", firstOfMonth),
      supabase.from("leads").select("id", { count: "exact", head: true }),
      supabase.from("deals").select("id", { count: "exact", head: true }).eq("stage", "Discovery Call"),
    ]).then(([clients, leadsMonth, messages, calls]) => {
      setCounts({ clients: clients.count ?? 0, leads: leadsMonth.count ?? 0, messages: messages.count ?? 0, calls: calls.count ?? 0 })
    })

    supabase.from("pipeline_runs")
      .select("id,email,business_name,business_type,status,created_at,completed_at,token_usage,total_input_tokens,total_output_tokens,total_cost_usd,error_message")
      .order("created_at", { ascending: false })
      .limit(20)
      .then(({ data }) => setPipelineRuns(data ?? []))

    // Load build queue — try service-role API first (bypasses RLS), fall back to direct query
    supabase.auth.getSession().then(async ({ data: { session } }) => {
      if (!session) return
      try {
        const res = await fetch("/api/admin/builds", {
          headers: { "Authorization": `Bearer ${session.access_token}` },
        })
        const json = await res.json()
        if (json.builds) {
          setBuilds(json.builds)
          return
        }
        console.warn("Builds API error:", json.error, json.detail ?? json.role ?? "")
      } catch (e) {
        console.warn("Builds API fetch failed:", e)
      }
      // Fallback: direct Supabase query (works if RLS allows or is disabled on this table)
      const { data } = await supabase
        .from("business_build_queue")
        .select("id,business_type,business_name,status,created_at,built_at,dashboard_url,research_data,agent_report,test_score,total_input_tokens,total_output_tokens,total_cost_usd,files_generated")
        .order("created_at", { ascending: false })
        .limit(50)
      if (data && data.length > 0) setBuilds(data)
    })
  }, [])

  async function signOut() {
    await supabase.auth.signOut()
    window.location.href = "/login"
  }

  async function stopBuild(buildId: string) {
    const { error } = await supabase
      .from("business_build_queue")
      .update({ status: "failed" })
      .eq("id", buildId)
    if (!error) setBuilds(prev => prev.map(b => b.id === buildId ? { ...b, status: "failed" } : b))
  }

  async function deleteBuild(buildId: string) {
    if (!confirm("Delete this build entry? This cannot be undone.")) return
    setDeleting(buildId)
    try {
      const { data: { session } } = await supabase.auth.getSession()
      await fetch("/api/admin/delete-build", {
        method: "DELETE",
        headers: {
          "Content-Type": "application/json",
          "Authorization": `Bearer ${session?.access_token}`,
        },
        body: JSON.stringify({ buildId }),
      })
      setBuilds(prev => prev.filter(b => b.id !== buildId))
    } finally {
      setDeleting(null)
    }
  }

  async function triggerBuild(buildId: string) {
    setTriggering(buildId)
    try {
      const { data: { session } } = await supabase.auth.getSession()
      const res = await fetch("/api/admin/trigger-build", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          "Authorization": `Bearer ${session?.access_token}`,
        },
        body: JSON.stringify({ buildId }),
      })
      const json = await res.json()
      if (json.ok) {
        setBuilds(prev => prev.map(b => b.id === buildId ? { ...b, status: "queued" } : b))
      } else {
        alert("Error: " + (json.error || "Unknown"))
      }
    } finally {
      setTriggering(null)
    }
  }

  const stats = [
    { label: "Total Clients",      value: String(counts.clients),  icon: Users,         color: "#e05555", href: "/dashboard/clients" },
    { label: "Leads This Month",   value: String(counts.leads),    icon: TrendingUp,    color: "#e07030", href: "/dashboard/leads" },
    { label: "Messages Received",  value: String(counts.messages), icon: MessageSquare, color: "#8060e0", href: "/dashboard/leads" },
    { label: "Calls Booked",       value: String(counts.calls),    icon: Calendar,      color: "#50c8a0", href: "/dashboard/crm" },
  ]

  const activeBuild = builds.find(b => ["researching","building","deploying"].includes(b.status))

  return (
    <div style={{ minHeight: "100vh", background: "#030303", color: "#fff", fontFamily: "system-ui,-apple-system,sans-serif" }}>
      {/* Navbar */}
      <header style={{ borderBottom: "1px solid #111", background: "#0a0a0a", padding: "16px 24px", display: "flex", alignItems: "center", justifyContent: "space-between", flexWrap: "wrap", gap: 12 }}>
        <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
          <div style={{ width: 32, height: 32, background: "linear-gradient(135deg,#cc2020,#ff4444)", borderRadius: 8, display: "flex", alignItems: "center", justifyContent: "center", fontWeight: 900, fontSize: 16, color: "#fff" }}>C</div>
          <span style={{ fontWeight: 800, fontSize: 15, letterSpacing: -0.5 }}>
            creAIveLabs <span style={{ color: "#444", fontWeight: 400, fontSize: 13 }}>— Admin</span>
          </span>
        </div>
        <div style={{ display: "flex", alignItems: "center", gap: "8px 16px", flexWrap: "wrap", minWidth: 0 }}>
          <a href="/dashboard/ops" style={{ fontSize: 12, fontWeight: 700, color: "#50c8a0", textDecoration: "none" }}>Production health</a>
          <a href="/dashboard/notifications" style={{ fontSize: 12, fontWeight: 700, color: "#4a9edd", textDecoration: "none" }}>Notifications</a>
          <a href="/ai/overview" style={{ fontSize: 12, fontWeight: 700, color: "#8250df", textDecoration: "none" }}>AI Control Center</a>
          <span style={{ fontSize: 12, color: "#444", overflowWrap: "anywhere" }}>{user?.email}</span>
          <button onClick={signOut} style={{ display: "flex", alignItems: "center", gap: 6, fontSize: 12, color: "#555", background: "none", border: "none", cursor: "pointer" }}>
            <LogOut size={14} /> Sign out
          </button>
        </div>
      </header>

      <main style={{ maxWidth: 1100, margin: "0 auto", padding: "40px 24px" }}>
        <div style={{ marginBottom: 36 }}>
          <h1 style={{ fontSize: 24, fontWeight: 900, margin: 0 }}>Dashboard</h1>
          <p style={{ color: "#444", fontSize: 13, marginTop: 4 }}>Welcome back, Varun. Here's what's happening.</p>
        </div>

        {/* Active build banner */}
        {activeBuild && (
          <div style={{ background: "#0d0d0d", border: "1px solid #222", borderRadius: 12, padding: "14px 18px", marginBottom: 28, display: "flex", alignItems: "center", gap: 12 }}>
            <Loader2 size={16} color="#e07030" style={{ animation: "spin 1s linear infinite", flexShrink: 0 }} />
            <div>
              <span style={{ fontSize: 13, fontWeight: 600, color: "#e8e8e8" }}>Building {activeBuild.business_name}</span>
              <span style={{ fontSize: 12, color: "#555", marginLeft: 8 }}>({activeBuild.status})</span>
            </div>
          </div>
        )}

        {/* Stats */}
        <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(150px, 1fr))", gap: 16, marginBottom: 36 }}>
          {stats.map((s) => (
            <a key={s.label} href={s.href} style={{ background: "#0a0a0a", border: "1px solid #111", borderRadius: 16, padding: 20, textDecoration: "none", display: "block" }}>
              <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", marginBottom: 16 }}>
                <span style={{ fontSize: 11, color: "#444", fontWeight: 600, textTransform: "uppercase", letterSpacing: 0.5 }}>{s.label}</span>
                <div style={{ width: 32, height: 32, borderRadius: 10, background: `${s.color}18`, display: "flex", alignItems: "center", justifyContent: "center", color: s.color }}>
                  <s.icon size={15} />
                </div>
              </div>
              <p style={{ fontSize: 30, fontWeight: 900, color: "#fff", margin: 0 }}>{s.value}</p>
            </a>
          ))}
        </div>

        {/* Quick links */}
        <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fill, minmax(280px, 1fr))", gap: 14, marginBottom: 40 }}>
          {[
            { title: "Clients",            desc: "Manage all client accounts",                href: "/dashboard/clients" },
            { title: "Client Setup Status",desc: "See what each client still needs to set up", href: "/dashboard/setup" },
            { title: "Leads",              desc: "View all incoming leads",                   href: "/dashboard/leads" },
            { title: "CRM Pipeline",       desc: "Track deals and follow-ups",                href: "/dashboard/crm" },
            { title: "AI Calls",           desc: "All Retell AI call transcripts",            href: "/dashboard/landscaping/calls" },
          ].map((item) => (
            <a key={item.title} href={item.href} style={{ background: "#0a0a0a", border: "1px solid #111", borderRadius: 16, padding: 20, textDecoration: "none", display: "block" }}>
              <h3 style={{ fontSize: 13, fontWeight: 700, color: "#fff", margin: "0 0 4px" }}>{item.title}</h3>
              <p style={{ fontSize: 12, color: "#444", margin: "0 0 16px" }}>{item.desc}</p>
              <span style={{ display: "flex", alignItems: "center", gap: 4, fontSize: 12, color: "#cc2020" }}>
                Open <ArrowRight size={12} />
              </span>
            </a>
          ))}
        </div>

        {/* Build Queue */}
        <div>
          <div style={{ display: "flex", alignItems: "center", gap: 10, marginBottom: 16 }}>
            <Building2 size={16} color="#cc2020" />
            <h2 style={{ fontSize: 16, fontWeight: 800, margin: 0 }}>Custom Business Builds</h2>
            <span style={{ fontSize: 11, color: "#444", background: "#111", padding: "2px 8px", borderRadius: 99 }}>
              {builds.length} total
            </span>
          </div>

          {builds.length === 0 && (
            <div style={{ background: "#0a0a0a", border: "1px solid #111", borderRadius: 12, padding: 32, textAlign: "center", color: "#333" }}>
              <Zap size={24} style={{ marginBottom: 8 }} />
              <p style={{ margin: 0, fontSize: 13 }}>No custom builds yet. When a new business type signs up, they'll appear here.</p>
            </div>
          )}

          <div style={{ display: "flex", flexDirection: "column", gap: 10 }}>
            {builds.map((b) => {
              const color = STATUS_COLOR[b.status] ?? "#555"
              const isOpen = expanded === b.id
              const r = b.research_data

              return (
                <div key={b.id} style={{ background: "#0a0a0a", border: `1px solid ${isOpen ? "#1a1a1a" : "#111"}`, borderRadius: 12, overflow: "hidden" }}>
                  {/* Header row */}
                  <button
                    onClick={() => setExpanded(isOpen ? null : b.id)}
                    style={{ width: "100%", display: "flex", alignItems: "center", flexWrap: "wrap", gap: 14, padding: "14px 18px", background: "none", border: "none", cursor: "pointer", textAlign: "left" }}
                  >
                    <div style={{ width: 36, height: 36, borderRadius: 10, background: `${color}18`, display: "flex", alignItems: "center", justifyContent: "center", color, flexShrink: 0 }}>
                      {STATUS_ICON[b.status]}
                    </div>
                    <div style={{ flex: "1 1 160px", minWidth: 0 }}>
                      <div style={{ fontSize: 14, fontWeight: 700, color: "#e8e8e8" }}>{b.business_name}</div>
                      <div style={{ fontSize: 12, color: "#444", marginTop: 2 }}>
                        {b.business_type} · {new Date(b.created_at).toLocaleDateString("en-US", { month: "short", day: "numeric", hour: "2-digit", minute: "2-digit" })}
                        {b.dashboard_url && <span style={{ marginLeft: 8, color: "#50c8a0", overflowWrap: "anywhere" }}>→ {b.dashboard_url}</span>}
                      </div>
                    </div>
                    <span style={{ display: "flex", alignItems: "center", gap: 5, fontSize: 11, fontWeight: 600, color, padding: "3px 10px", background: `${color}18`, borderRadius: 99 }}>
                      {b.status}
                    </span>
                    {(() => {
                      const isActive = ["researching","building","deploying","queued"].includes(b.status)
                      const isComplete = b.status === "complete" || b.status === "complete_with_warnings"
                      const label = triggering === b.id ? "Starting..." : isComplete ? "Rebuild" : isActive ? "Running..." : "Build"
                      const btnColor = isComplete ? "#6366f1" : isActive ? "#4a9edd" : "#cc2020"
                      return (
                        <div style={{ display: "flex", gap: 6, alignItems: "center", flexWrap: "wrap" }} onClick={e => e.stopPropagation()}>
                          {/* Stop — always visible for active builds */}
                          {isActive && (
                            <button
                              onClick={() => stopBuild(b.id)}
                              title="Stop this build — marks as failed so you can retry"
                              style={{ display: "flex", alignItems: "center", gap: 4, fontSize: 11, color: "#e05555", background: "#e0555515", border: "1px solid #e0555530", borderRadius: 6, padding: "4px 9px", cursor: "pointer" }}
                            >
                              <StopCircle size={11} /> Stop
                            </button>
                          )}
                          {/* Build / Rebuild */}
                          <button
                            onClick={() => { if (!isActive) triggerBuild(b.id) }}
                            disabled={triggering === b.id || isActive}
                            title={isActive ? "Build is already running" : undefined}
                            style={{ display: "flex", alignItems: "center", gap: 4, fontSize: 11, color: isActive ? "#555" : btnColor, background: isActive ? "#1a1a1a" : `${btnColor}15`, border: `1px solid ${isActive ? "#222" : btnColor + "40"}`, borderRadius: 6, padding: "4px 9px", cursor: isActive ? "not-allowed" : "pointer" }}
                          >
                            {triggering === b.id
                              ? <RefreshCw size={11} style={{ animation: "spin 1s linear infinite" }} />
                              : isActive ? <RefreshCw size={11} style={{ animation: "spin 1s linear infinite" }} />
                              : isComplete ? <RefreshCw size={11} /> : <Play size={11} />}
                            {label}
                          </button>
                          {/* Delete */}
                          <button
                            onClick={() => deleteBuild(b.id)}
                            disabled={deleting === b.id}
                            title="Delete this build entry"
                            style={{ display: "flex", alignItems: "center", gap: 4, fontSize: 11, color: "#444", background: "#0d0d0d", border: "1px solid #1a1a1a", borderRadius: 6, padding: "4px 7px", cursor: "pointer" }}
                          >
                            {deleting === b.id ? <Loader2 size={11} style={{ animation: "spin 1s linear infinite" }} /> : <Trash2 size={11} />}
                          </button>
                        </div>
                      )
                    })()}
                    <span style={{ color: "#333", marginLeft: 4 }}>
                      {isOpen ? <ChevronUp size={16} /> : <ChevronDown size={16} />}
                    </span>
                  </button>

                  {/* Expanded research view */}
                  {isOpen && (
                    <div style={{ borderTop: "1px solid #111", padding: "20px 18px" }}>
                      {!r ? (
                        <p style={{ fontSize: 12, color: "#444", margin: 0 }}>
                          {["queued","researching"].includes(b.status)
                            ? "Research in progress — check back in a moment."
                            : "No research data saved for this build."}
                        </p>
                      ) : (
                        <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(min(100%, 420px), 1fr))", gap: 16 }}>

                          {/* Core workflow */}
                          {r.coreWorkflow?.length > 0 && (
                            <Section title="Core Workflow">
                              <ol style={{ margin: 0, paddingLeft: 18 }}>
                                {r.coreWorkflow.map((s: string, i: number) => (
                                  <li key={i} style={{ fontSize: 12, color: "#aaa", marginBottom: 4 }}>{s}</li>
                                ))}
                              </ol>
                            </Section>
                          )}

                          {/* Automations */}
                          {r.automations?.length > 0 && (
                            <Section title={`Automations (${r.automations.length})`}>
                              {r.automations.map((a: any, i: number) => (
                                <div key={i} style={{ marginBottom: 8, paddingBottom: 8, borderBottom: "1px solid #0d0d0d" }}>
                                  <div style={{ fontSize: 11, color: "#e07030", marginBottom: 2 }}> {a.trigger}</div>
                                  <div style={{ fontSize: 12, color: "#aaa" }}>{a.action}</div>
                                  <div style={{ fontSize: 11, color: "#333", marginTop: 2 }}>{a.timing} · {a.channel}</div>
                                </div>
                              ))}
                            </Section>
                          )}

                          {/* Customer journey */}
                          {r.customerJourney && (
                            <Section title="Customer Journey">
                              {Object.entries(r.customerJourney).map(([k, v]: [string, any]) => (
                                <div key={k} style={{ marginBottom: 6 }}>
                                  <span style={{ fontSize: 11, fontWeight: 600, color: "#555", textTransform: "capitalize" }}>{k}: </span>
                                  <span style={{ fontSize: 12, color: "#888" }}>{v}</span>
                                </div>
                              ))}
                            </Section>
                          )}

                          {/* Industry features */}
                          {r.industrySpecificFeatures?.length > 0 && (
                            <Section title={`Industry Features (${r.industrySpecificFeatures.length})`}>
                              {r.industrySpecificFeatures.map((f: any, i: number) => (
                                <div key={i} style={{ marginBottom: 6 }}>
                                  <span style={{ fontSize: 12, fontWeight: 600, color: "#cc2020" }}>{f.name}</span>
                                  <div style={{ fontSize: 11, color: "#555" }}>{f.why}</div>
                                </div>
                              ))}
                            </Section>
                          )}

                          {/* Pain points */}
                          {r.topPainPoints?.length > 0 && (
                            <Section title="Pain Points Solved">
                              {r.topPainPoints.map((p: string, i: number) => (
                                <div key={i} style={{ fontSize: 12, color: "#888", marginBottom: 4 }}> {p}</div>
                              ))}
                            </Section>
                          )}

                          {/* Compliance */}
                          {r.compliance?.length > 0 && (
                            <Section title="Compliance Requirements">
                              {r.compliance.map((c: string, i: number) => (
                                <div key={i} style={{ fontSize: 12, color: "#888", marginBottom: 4 }}> {c}</div>
                              ))}
                            </Section>
                          )}

                          {/* Pricing + cron summary */}
                          <Section title="Business Model">
                            {r.pricingModel && <div style={{ fontSize: 12, color: "#888", marginBottom: 6 }}><b style={{ color: "#555" }}>Pricing:</b> {r.pricingModel}</div>}
                            {r.accentColor && <div style={{ fontSize: 12, color: "#888", display: "flex", alignItems: "center", gap: 6 }}>
                              <b style={{ color: "#555" }}>Brand color:</b>
                              <span style={{ display: "inline-block", width: 14, height: 14, borderRadius: 4, background: r.accentColor }} />
                              {r.accentColor}
                            </div>}
                          </Section>

                          {/* Cron automations */}
                          {r.cronAutomations?.length > 0 && (
                            <Section title={`Scheduled Automations (${r.cronAutomations.length})`}>
                              {r.cronAutomations.map((c: any, i: number) => (
                                <div key={i} style={{ fontSize: 12, color: "#888", marginBottom: 4 }}>
                                  <span style={{ color: "#4a9edd" }}>{c.frequency}</span>: {c.what}
                                </div>
                              ))}
                            </Section>
                          )}

                        </div>
                      )}
                    </div>
                  )}
                </div>
              )
            })}
          </div>
        </div>
        {/* Pipeline Runs — Token & Cost Monitor (sourced from business_build_queue) */}
        {builds.length > 0 && (() => {
          const completedBuilds = builds.filter(b => b.status === "complete" || b.status === "complete_with_warnings" || b.status === "failed")
          const totalCost = builds.reduce((s, b) => s + Number(b.total_cost_usd ?? 0), 0)
          const totalTokens = builds.reduce((s, b) => s + (b.total_input_tokens ?? 0) + (b.total_output_tokens ?? 0), 0)
          const buildsWithCost = builds.filter(b => b.total_cost_usd)
          const avgCost = buildsWithCost.length > 0 ? totalCost / buildsWithCost.length : 0

          return (
            <div style={{ background: "#0d0d0d", border: "1px solid #1a1a1a", borderRadius: 12, padding: 24, marginTop: 24 }}>
              <div style={{ display: "flex", alignItems: "center", gap: 10, marginBottom: 20 }}>
                <Cpu size={16} color="#cc2020" />
                <h2 style={{ fontSize: 16, fontWeight: 800, margin: 0 }}>Pipeline Runs — Token & Cost Monitor</h2>
              </div>

              {/* Summary row */}
              <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(140px, 1fr))", gap: 12, marginBottom: 20 }}>
                {[
                  { label: "Total Builds", value: builds.length, color: "#e8e8e8", fmt: (v: number) => String(v) },
                  { label: "Completed", value: completedBuilds.filter(b => b.status !== "failed").length, color: "#50c8a0", fmt: (v: number) => String(v) },
                  { label: "Total Tokens", value: totalTokens, color: "#4a9edd", fmt: (v: number) => v > 0 ? v.toLocaleString() : "—" },
                  { label: "Total AI Cost", value: totalCost, color: "#e07030", fmt: (v: number) => v > 0 ? `$${v.toFixed(3)}` : "—" },
                ].map(s => (
                  <div key={s.label} style={{ background: "#0a0a0a", border: "1px solid #111", borderRadius: 10, padding: "12px 14px" }}>
                    <div style={{ fontSize: 10, color: "#555", fontWeight: 700, textTransform: "uppercase", letterSpacing: 0.5, marginBottom: 6 }}>{s.label}</div>
                    <div style={{ fontSize: 20, fontWeight: 900, color: s.color }}>{s.fmt(s.value)}</div>
                  </div>
                ))}
              </div>

              {/* Per-build rows */}
              <div style={{ display: "flex", flexDirection: "column", gap: 8 }}>
                {builds.slice(0, 15).map(b => {
                  const isOpen = expandedRun === b.id
                  const durationMs = b.built_at ? new Date(b.built_at).getTime() - new Date(b.created_at).getTime() : null
                  const duration = durationMs ? durationMs > 60000 ? `${Math.round(durationMs / 60000)}m` : `${Math.round(durationMs / 1000)}s` : "—"
                  const tokens = (b.total_input_tokens ?? 0) + (b.total_output_tokens ?? 0)
                  const cost = b.total_cost_usd ? `$${Number(b.total_cost_usd).toFixed(3)}` : "—"
                  const statusColor = STATUS_COLOR[b.status] ?? "#555"

                  return (
                    <div key={b.id} style={{ background: "#0a0a0a", border: "1px solid #111", borderRadius: 10, overflow: "hidden" }}>
                      <div
                        style={{ display: "flex", alignItems: "center", gap: 12, padding: "11px 14px", cursor: "pointer" }}
                        onClick={() => setExpandedRun(isOpen ? null : b.id)}
                      >
                        <div style={{ flex: 1, minWidth: 0 }}>
                          <div style={{ fontSize: 13, fontWeight: 700, color: "#e8e8e8" }}>{b.business_name}</div>
                          <div style={{ fontSize: 11, color: "#444", marginTop: 1 }}>
                            {b.business_type} · {new Date(b.created_at).toLocaleDateString("en-US", { month: "short", day: "numeric", hour: "2-digit", minute: "2-digit" })}
                          </div>
                        </div>
                        <span style={{ fontSize: 11, fontWeight: 600, color: statusColor, padding: "2px 8px", background: `${statusColor}18`, borderRadius: 99 }}>{b.status}</span>
                        <div style={{ textAlign: "right", minWidth: 50 }}>
                          <div style={{ fontSize: 13, fontWeight: 700, color: "#e07030" }}>{cost}</div>
                          <div style={{ fontSize: 10, color: "#555" }}>cost</div>
                        </div>
                        <div style={{ textAlign: "right", minWidth: 60 }}>
                          <div style={{ fontSize: 13, fontWeight: 700, color: "#4a9edd" }}>{tokens > 0 ? tokens.toLocaleString() : "—"}</div>
                          <div style={{ fontSize: 10, color: "#555" }}>tokens</div>
                        </div>
                        <div style={{ textAlign: "right", minWidth: 40 }}>
                          <div style={{ fontSize: 13, fontWeight: 700, color: "#aaa" }}>{duration}</div>
                          <div style={{ fontSize: 10, color: "#555" }}>time</div>
                        </div>
                        <div style={{ textAlign: "right", minWidth: 36 }}>
                          <div style={{ fontSize: 13, fontWeight: 700, color: "#50c8a0" }}>{b.test_score ?? "—"}</div>
                          <div style={{ fontSize: 10, color: "#555" }}>score</div>
                        </div>
                        <span style={{ color: "#333" }}>{isOpen ? <ChevronUp size={14} /> : <ChevronDown size={14} />}</span>
                      </div>

                      {isOpen && (
                        <div style={{ borderTop: "1px solid #111", padding: "14px 14px", background: "#070707" }}>
                          {/* Token breakdown */}
                          {(b.total_input_tokens || b.total_output_tokens) ? (
                            <div style={{ display: "flex", gap: 20, marginBottom: 12, flexWrap: "wrap" }}>
                              <span style={{ fontSize: 12, color: "#888" }}>Input: <b style={{ color: "#e8e8e8" }}>{b.total_input_tokens?.toLocaleString()}</b></span>
                              <span style={{ fontSize: 12, color: "#888" }}>Output: <b style={{ color: "#e8e8e8" }}>{b.total_output_tokens?.toLocaleString()}</b></span>
                              <span style={{ fontSize: 12, color: "#888" }}>Cost: <b style={{ color: "#e07030" }}>{cost}</b></span>
                              {b.files_generated && <span style={{ fontSize: 12, color: "#888" }}>Files: <b style={{ color: "#e8e8e8" }}>{b.files_generated}</b></span>}
                            </div>
                          ) : (
                            <p style={{ fontSize: 12, color: "#444", margin: "0 0 10px" }}>Token data not tracked for this build (older run). Future builds will show full stats.</p>
                          )}
                          {/* Agent report */}
                          {b.agent_report && (
                            <pre style={{ fontSize: 11, color: "#555", margin: 0, whiteSpace: "pre-wrap", lineHeight: 1.6, maxHeight: 200, overflowY: "auto" }}>{b.agent_report}</pre>
                          )}
                        </div>
                      )}
                    </div>
                  )
                })}
              </div>

              {avgCost > 0 && (
                <div style={{ marginTop: 14, paddingTop: 14, borderTop: "1px solid #1a1a1a", fontSize: 12, color: "#555" }}>
                  Avg cost per build: <span style={{ color: "#e07030", fontWeight: 700 }}>${avgCost.toFixed(3)}</span>
                  {" · "}Avg tokens: <span style={{ color: "#4a9edd", fontWeight: 700 }}>{Math.round(totalTokens / Math.max(buildsWithCost.length, 1)).toLocaleString()}</span>
                </div>
              )}
            </div>
          )
        })()}

      </main>
      <style>{`@keyframes spin { from{transform:rotate(0deg)} to{transform:rotate(360deg)} }`}</style>
    </div>
  )
}

function Section({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <div style={{ background: "#070707", border: "1px solid #111", borderRadius: 10, padding: "12px 14px" }}>
      <div style={{ fontSize: 11, fontWeight: 700, color: "#333", textTransform: "uppercase", letterSpacing: 0.8, marginBottom: 10 }}>{title}</div>
      {children}
    </div>
  )
}

export default function AdminDashboard() {
  return (
    <AdminMfaGate>
      <AdminDashboardInner />
    </AdminMfaGate>
  )
}
