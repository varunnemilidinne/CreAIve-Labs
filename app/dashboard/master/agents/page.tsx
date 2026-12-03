"use client"

import { useEffect, useState } from "react"
import { supabase } from "@/lib/supabase"

// ── Agent registry (mirrors agent/app/AGENTS.py) ──────────────────────────────

type AgentLayer = "real-time" | "scheduled" | "on-demand" | "agentic" | "meta" | "test"

interface AgentDef {
  id: string
  name: string
  layer: AgentLayer
  trigger: string
  file: string
  poweredBy: string
  businessTypes: string[]
  whatItDoes: string[]
  tablesRead?: string[]
  tablesWritten?: string[]
  outputs?: string[]
}

const LAYER_META: Record<AgentLayer, { label: string; color: string; desc: string }> = {
  "real-time": { label: "Real-time",  color: "#e05555", desc: "Fire instantly on events" },
  "scheduled":  { label: "Scheduled", color: "#4a9edd", desc: "Vercel Cron jobs" },
  "on-demand":  { label: "On-demand", color: "#9b6edc", desc: "Owner triggers from dashboard" },
  "agentic":    { label: "Agentic",   color: "#50c8a0", desc: "Claude tool_use loops" },
  "meta":       { label: "Meta",      color: "#e07030", desc: "Facebook / Instagram pipeline" },
  "test":       { label: "Test",      color: "#f59e0b", desc: "Python CI test agents" },
}

const ALL_AGENTS: AgentDef[] = [
  // ── Real-time ──────────────────────────────────────────────────────────────
  {
    id: "ai-phone-agent",
    name: "AI Phone Agent",
    layer: "real-time",
    trigger: "Every incoming phone call",
    file: "app/api/retell-webhook/route.ts",
    poweredBy: "Retell AI + Claude Haiku",
    businessTypes: ["all"],
    whatItDoes: [
      "Answers every call 24/7 — never misses a lead",
      "Takes reservations, orders, and bookings by voice",
      "Qualifies the caller per business type",
      "Sends SMS confirmation after booking",
      "Logs transcript + extracted data to Supabase",
      "Analyzes caller sentiment and intent",
    ],
    tablesRead: ["tenants", "retell_agents"],
    tablesWritten: ["calls", "reservations", "appointments"],
    outputs: ["call transcript", "customer SMS", "booking record"],
  },
  {
    id: "call-insight-agent",
    name: "Call Insight Agent",
    layer: "real-time",
    trigger: "After every phone call completes",
    file: "app/api/ai/call-insight/route.ts",
    poweredBy: "Claude Haiku",
    businessTypes: ["all"],
    whatItDoes: [
      "Reads the call transcript from Retell",
      "Determines caller sentiment: happy / neutral / frustrated",
      "Extracts key insight: what they wanted + outcome",
      "Stores result in Calls dashboard",
    ],
    tablesWritten: ["calls"],
    outputs: ["sentiment score", "call insight summary"],
  },
  {
    id: "stripe-webhook-agent",
    name: "Stripe Payment Agent",
    layer: "real-time",
    trigger: "Stripe checkout.session.completed webhook",
    file: "app/api/stripe-webhook/route.ts",
    poweredBy: "Stripe",
    businessTypes: ["all"],
    whatItDoes: [
      "Receives payment confirmation from Stripe",
      "Activates subscription + updates billing status",
      "Handles cancellations and downgrades",
    ],
    tablesWritten: ["tenants"],
    outputs: ["subscription activated"],
  },

  // ── Scheduled ─────────────────────────────────────────────────────────────
  {
    id: "daily-brain-agent",
    name: "Daily Brain Agent",
    layer: "scheduled",
    trigger: "Every morning at 9am UTC",
    file: "app/api/cron/daily-brain/route.ts",
    poweredBy: "Claude Haiku + Vercel Cron",
    businessTypes: ["grooming", "restaurant", "landscaping", "contractor"],
    whatItDoes: [
      "Fetches today's appointments, reservations, and orders",
      "Reads crew schedules for the day",
      "Generates personalized morning briefing for the owner",
      "Triggers predict-intervals to recalculate customer return windows",
      "Triggers proactive-outreach for customers due for a visit",
    ],
    tablesRead: ["appointments", "reservations", "customers"],
    outputs: ["morning briefing", "predict-intervals trigger", "outreach trigger"],
  },
  {
    id: "social-fire-agent",
    name: "Social Media Post Agent",
    layer: "scheduled",
    trigger: "Every hour",
    file: "app/api/cron/social-fire/route.ts",
    poweredBy: "Meta Graph API + Claude Haiku + Cron",
    businessTypes: ["all"],
    whatItDoes: [
      "Checks scheduled_posts for posts due right now",
      "Posts to Facebook (/PAGE_ID/feed) or Instagram",
      "Marks posts as 'posted' or 'failed' with timestamp",
      "Sends push notification to owner when post goes live",
      "Auto-refreshes Meta tokens within 7 days of expiry",
    ],
    tablesRead: ["scheduled_posts", "tenants"],
    tablesWritten: ["scheduled_posts", "tenants"],
    outputs: ["Facebook post", "Instagram post", "push notification"],
  },
  {
    id: "sms-fire-agent",
    name: "SMS Campaign Agent",
    layer: "scheduled",
    trigger: "Every hour",
    file: "app/api/cron/sms-fire/route.ts",
    poweredBy: "Twilio + Vercel Cron",
    businessTypes: ["all"],
    whatItDoes: [
      "Checks for one-time campaigns scheduled for right now",
      "Checks for recurring campaigns (weekly, monthly) due to fire",
      "Sends SMS to entire customer list via Twilio",
      "Handles opt-out compliance — skips STOP numbers",
      "Marks campaigns as sent with delivery count",
    ],
    tablesRead: ["sms_campaigns", "customers", "sms_optouts"],
    tablesWritten: ["sms_campaigns"],
    outputs: ["bulk SMS", "campaign delivery report"],
  },
  {
    id: "monthly-report-agent",
    name: "Monthly Report Agent",
    layer: "scheduled",
    trigger: "1st of every month",
    file: "app/api/cron/monthly-report/route.ts",
    poweredBy: "Claude Haiku + Resend + Cron",
    businessTypes: ["all"],
    whatItDoes: [
      "Aggregates last month's revenue, calls, bookings, and customer counts",
      "Generates plain-English monthly summary",
      "Sends report via email (Resend)",
      "Highlights month-over-month trends and anomalies",
    ],
    outputs: ["monthly email report"],
  },
  {
    id: "overdue-agent",
    name: "Overdue Invoice Agent",
    layer: "scheduled",
    trigger: "Daily",
    file: "app/api/cron/overdue/route.ts",
    poweredBy: "Twilio + Vercel Cron",
    businessTypes: ["all"],
    whatItDoes: [
      "Checks for invoices past their due date",
      "Marks invoices as 'overdue'",
      "Sends overdue reminder SMS to customer",
      "Notifies owner of outstanding invoices",
    ],
    tablesWritten: ["invoices"],
    outputs: ["overdue SMS to customer"],
  },
  {
    id: "health-check-agent",
    name: "Health Check Agent",
    layer: "scheduled",
    trigger: "Every 5 minutes",
    file: "app/api/cron/health-check/route.ts",
    poweredBy: "Vercel Cron",
    businessTypes: ["platform"],
    whatItDoes: [
      "Pings all critical API routes",
      "Checks Supabase connectivity",
      "Alerts on 500 errors or timeouts",
      "Records uptime metrics",
    ],
    tablesWritten: ["health_logs"],
    outputs: ["uptime status", "error alerts"],
  },
  {
    id: "build-trigger-agent",
    name: "Build Trigger Agent",
    layer: "scheduled",
    trigger: "On demand via cron API",
    file: "app/api/cron/build-trigger/route.ts",
    poweredBy: "Vercel API",
    businessTypes: ["platform"],
    whatItDoes: ["Triggers Vercel rebuild for cache invalidation or post-migration redeploys"],
    outputs: ["Vercel deployment triggered"],
  },

  // ── On-demand ─────────────────────────────────────────────────────────────
  {
    id: "onboarding-agent",
    name: "Onboarding Agent",
    layer: "on-demand",
    trigger: "Every new business signup",
    file: "app/api/signup/route.ts",
    poweredBy: "Claude Haiku + Retell AI",
    businessTypes: ["all"],
    whatItDoes: [
      "Reads owner's 2-sentence business description",
      "Uses Claude Haiku to extract: type, menu, services, hours, tone",
      "Creates fully configured Retell AI phone agent",
      "Sets up correct dashboard + feature flags",
      "Provisions tenant record + all related Supabase tables",
      "Seeds initial service/menu items",
    ],
    tablesWritten: ["tenants", "services", "retell_agents"],
    outputs: ["tenant created", "Retell agent provisioned"],
  },
  {
    id: "review-reply-agent",
    name: "Review Reply Agent",
    layer: "on-demand",
    trigger: "Owner clicks Reply on a Google Review",
    file: "app/api/ai/review-reply/route.ts",
    poweredBy: "Claude Haiku",
    businessTypes: ["all"],
    whatItDoes: [
      "Reads the Google review text + business context",
      "Writes professional, warm owner reply under 80 words",
      "Adapts tone: empathetic for negative, thankful for positive",
      "Sounds like the actual owner wrote it",
    ],
    outputs: ["review reply text"],
  },
  {
    id: "predict-intervals-agent",
    name: "Predict Intervals Agent",
    layer: "on-demand",
    trigger: "Triggered by Daily Brain at 9am, or on demand",
    file: "app/api/brain/predict-intervals/route.ts",
    poweredBy: "Claude Haiku",
    businessTypes: ["grooming", "restaurant", "landscaping", "spa", "clinic"],
    whatItDoes: [
      "Analyzes each customer's full visit history",
      "Calculates average return interval in days",
      "Predicts next expected visit date",
      "Stores predicted_next_visit on customer record",
    ],
    tablesWritten: ["customers"],
    outputs: ["predicted_next_visit per customer"],
  },
  {
    id: "proactive-outreach-agent",
    name: "Proactive Outreach Agent",
    layer: "on-demand",
    trigger: "Triggered by Daily Brain at 9am",
    file: "app/api/brain/proactive-outreach/route.ts",
    poweredBy: "Claude Haiku + Twilio",
    businessTypes: ["grooming", "restaurant", "landscaping", "contractor"],
    whatItDoes: [
      "Identifies customers due for a visit in 3–5 days",
      "Writes personalized 'you're due' SMS per customer",
      "Sends via Twilio — respects STOP opt-outs",
      "Skips recently contacted customers",
    ],
    tablesWritten: ["sms_log"],
    outputs: ["personalized outreach SMS"],
  },
  {
    id: "retention-agent",
    name: "Retention Agent",
    layer: "on-demand",
    trigger: "On demand or triggered by Daily Brain",
    file: "app/api/brain/retention/route.ts",
    poweredBy: "Claude Haiku",
    businessTypes: ["all"],
    whatItDoes: [
      "Identifies at-risk customers overdue by 2× their average interval",
      "Generates win-back SMS messages",
      "Tracks re-engagement after message sent",
    ],
    outputs: ["at-risk customer list", "win-back messages"],
  },
  {
    id: "voice-of-market-agent",
    name: "Voice of Market Agent",
    layer: "on-demand",
    trigger: "On demand from AI Intelligence dashboard",
    file: "app/api/brain/voice-of-market/route.ts",
    poweredBy: "Claude Haiku",
    businessTypes: ["restaurant", "grooming", "spa", "gym"],
    whatItDoes: [
      "Analyzes aggregated customer feedback + call transcripts",
      "Identifies trending complaints and compliments",
      "Surfaces top requested services/menu items",
      "Generates actionable market insight report",
    ],
    outputs: ["market insight report"],
  },
  {
    id: "briefing-agent",
    name: "Morning Briefing Agent",
    layer: "on-demand",
    trigger: "Called by Daily Brain at 9am; also on demand",
    file: "app/api/brain/briefing/route.ts",
    poweredBy: "Claude Haiku",
    businessTypes: ["all"],
    whatItDoes: [
      "Reads today's bookings, crew schedule, pending tasks",
      "Generates personalized morning briefing for the owner",
      "Highlights risks: no-shows, low inventory, equipment overdue",
      "Delivers via push notification",
    ],
    tablesWritten: ["notifications"],
    outputs: ["morning briefing push notification"],
  },

  // ── Agentic ───────────────────────────────────────────────────────────────
  {
    id: "website-builder-agent",
    name: "Website Builder Agent",
    layer: "agentic",
    trigger: "Owner opens Website Builder",
    file: "app/api/website/agent-v2/route.ts",
    poweredBy: "Claude Sonnet (loop) + Claude Haiku (gen)",
    businessTypes: ["all"],
    whatItDoes: [
      "Converses with owner — asks questions one at a time",
      "Scrapes existing website automatically if URL provided",
      "Decides autonomously what to ask and when to generate",
      "Generates complete website JSON: headline, about, menu, hours",
      "Publishes site live at /sites/[slug]",
      "Uses Claude tool_use loop — not a pre-programmed state machine",
    ],
    tablesWritten: ["websites"],
    outputs: ["published website at /sites/[slug]"],
  },

  // ── Meta ──────────────────────────────────────────────────────────────────
  {
    id: "meta-oauth-flow",
    name: "Meta OAuth Flow",
    layer: "meta",
    trigger: "Owner clicks Connect Facebook",
    file: "app/api/meta/connect + callback",
    poweredBy: "Meta OAuth 2.0 v19.0",
    businessTypes: ["all"],
    whatItDoes: [
      "Builds OAuth URL with scopes: ads_management, ads_read, business_management, pages_read_engagement",
      "Exchanges code for long-lived token via Graph API",
      "Stores token + expiry + page_id + ad_account_id in tenants",
      "Redirects to Meta Ads dashboard after connection",
    ],
    tablesWritten: ["tenants"],
    outputs: ["Meta access token stored", "tenant connected"],
  },
  {
    id: "meta-ad-account",
    name: "Meta Ad Account Agent",
    layer: "meta",
    trigger: "Owner views Meta Ads dashboard",
    file: "app/api/meta/adaccounts + campaigns",
    poweredBy: "Meta Graph API v19.0",
    businessTypes: ["all"],
    whatItDoes: [
      "Discovers connected ad accounts for this tenant",
      "Fetches campaign list with performance insights",
      "Returns: impressions, clicks, spend (USD), reach, CTR",
      "Powers the Meta Ads stat cards",
    ],
    outputs: ["campaign performance data"],
  },
  {
    id: "meta-pages",
    name: "Meta Pages Agent",
    layer: "meta",
    trigger: "Owner views Social dashboard",
    file: "app/api/meta/pages",
    poweredBy: "Meta Graph API /me/accounts",
    businessTypes: ["all"],
    whatItDoes: [
      "Fetches all Facebook Pages connected to owner's account",
      "Returns page name, ID, category, and follower count",
      "Used to select which page to post to",
    ],
    outputs: ["pages list"],
  },
  {
    id: "meta-upload-image",
    name: "Meta Image Upload Agent",
    layer: "meta",
    trigger: "Owner attaches image to a social post or ad",
    file: "app/api/meta/upload-image",
    poweredBy: "Meta Graph API /adimages",
    businessTypes: ["all"],
    whatItDoes: [
      "Uploads creative asset to Meta ad account",
      "Returns image hash for use in ad creative objects",
    ],
    outputs: ["Meta image hash"],
  },

  // ── Python Test Agents ────────────────────────────────────────────────────
  {
    id: "test-dashboard",
    name: "Dashboard Test Agent",
    layer: "test",
    trigger: "CI / manual run",
    file: "agent/app/agents/agent_01_dashboard.py",
    poweredBy: "Python asyncio",
    businessTypes: ["all"],
    whatItDoes: [
      "Classifies all 11 business types → correct /dashboard route",
      "Tests dashboard creation returns tenant_id + route",
      "Verifies seed data and sections per type",
    ],
    outputs: ["AgentReport with pass/fail per step"],
  },
  {
    id: "test-gym",       name: "Gym Test Agent",         layer: "test", trigger: "CI / manual run", file: "agent/app/agents/agent_02_gym.py",         poweredBy: "Python asyncio", businessTypes: ["gym"],         whatItDoes: ["Member CRUD", "class scheduling", "check-in tracking"], outputs: ["AgentReport"],
  },
  {
    id: "test-auto",      name: "Auto Test Agent",        layer: "test", trigger: "CI / manual run", file: "agent/app/agents/agent_03_auto.py",        poweredBy: "Python asyncio", businessTypes: ["auto"],        whatItDoes: ["Repair order flow", "vehicle history", "invoice generation"], outputs: ["AgentReport"],
  },
  {
    id: "test-grooming",  name: "Grooming Test Agent",    layer: "test", trigger: "CI / manual run", file: "agent/app/agents/agent_04_grooming.py",    poweredBy: "Python asyncio", businessTypes: ["grooming"],    whatItDoes: ["Appointment booking", "reminder SMS", "AI phone booking"], outputs: ["AgentReport"],
  },
  {
    id: "test-spa",       name: "Spa Test Agent",         layer: "test", trigger: "CI / manual run", file: "agent/app/agents/agent_05_spa.py",         poweredBy: "Python asyncio", businessTypes: ["spa"],         whatItDoes: ["Appointment + therapist", "package redemption", "online booking"], outputs: ["AgentReport"],
  },
  {
    id: "test-clinic",    name: "Clinic Test Agent",      layer: "test", trigger: "CI / manual run", file: "agent/app/agents/agent_06_clinic.py",      poweredBy: "Python asyncio", businessTypes: ["clinic"],      whatItDoes: ["Patient records", "provider scheduling", "visit notes"], outputs: ["AgentReport"],
  },
  {
    id: "test-photography", name: "Photography Test Agent", layer: "test", trigger: "CI / manual run", file: "agent/app/agents/agent_07_photography.py", poweredBy: "Python asyncio", businessTypes: ["photography"], whatItDoes: ["Client booking", "gallery delivery", "invoice from session"], outputs: ["AgentReport"],
  },
  {
    id: "test-landscaping", name: "Landscaping Test Agent", layer: "test", trigger: "CI / manual run", file: "agent/app/agents/agent_08_landscaping.py", poweredBy: "Python asyncio", businessTypes: ["landscaping"], whatItDoes: ["Job creation", "estimate PDF", "auto-measure area", "job → invoice"], outputs: ["AgentReport"],
  },
  {
    id: "test-foodtruck", name: "Foodtruck Test Agent",   layer: "test", trigger: "CI / manual run", file: "agent/app/agents/agent_09_foodtruck.py",   poweredBy: "Python asyncio", businessTypes: ["foodtruck"],   whatItDoes: ["Order status machine", "inventory deduction", "location/permit"], outputs: ["AgentReport"],
  },
  {
    id: "test-restaurant", name: "Restaurant Test Agent", layer: "test", trigger: "CI / manual run", file: "agent/app/agents/agent_10_restaurant.py",  poweredBy: "Python asyncio", businessTypes: ["restaurant"],  whatItDoes: ["Reservation flow", "online ordering", "kitchen ticket", "AI phone reservation"], outputs: ["AgentReport"],
  },
  {
    id: "test-meta",      name: "Meta Integration Test",  layer: "test", trigger: "CI / manual run", file: "agent/app/agents/agent_11_meta.py",        poweredBy: "Python asyncio", businessTypes: ["all"],         whatItDoes: ["OAuth flow validation", "token health", "campaign insights shape", "social-fire pipeline"], outputs: ["AgentReport"],
  },
]

const LAYERS_ORDER: AgentLayer[] = ["real-time", "scheduled", "on-demand", "agentic", "meta", "test"]

// ── Component ─────────────────────────────────────────────────────────────────

export default function AgentsPage() {
  const [user, setUser] = useState<any>(null)
  const [expanded, setExpanded] = useState<string | null>(null)
  const [activeLayer, setActiveLayer] = useState<AgentLayer | "all">("all")
  const [search, setSearch] = useState("")

  useEffect(() => {
    supabase.auth.getUser().then(({ data }) => {
      if (!data.user) window.location.href = "/login"
      else setUser(data.user)
    })
  }, [])

  if (!user) return null

  const filtered = ALL_AGENTS.filter(a => {
    const matchLayer = activeLayer === "all" || a.layer === activeLayer
    const q = search.toLowerCase()
    const matchSearch = !q || a.name.toLowerCase().includes(q) || a.id.includes(q) ||
      a.poweredBy.toLowerCase().includes(q) || a.whatItDoes.some(w => w.toLowerCase().includes(q)) ||
      a.businessTypes.some(b => b.includes(q))
    return matchLayer && matchSearch
  })

  const layerGroups: Record<AgentLayer, AgentDef[]> = {
    "real-time": [], "scheduled": [], "on-demand": [], "agentic": [], "meta": [], "test": [],
  }
  filtered.forEach(a => layerGroups[a.layer].push(a))

  return (
    <div style={{ background: "#030303", minHeight: "100vh", color: "#fff", fontFamily: "system-ui,-apple-system,sans-serif" }}>

      {/* ── HEADER ──────────────────────────────────────────────────────────── */}
      <div style={{ borderBottom: "1px solid #111", padding: "24px 32px" }}>
        <div style={{ display: "flex", alignItems: "center", gap: 14, marginBottom: 6, flexWrap: "wrap" }}>
          <h1 style={{ fontSize: 24, fontWeight: 900, margin: 0 }}>Agent Monitor</h1>
          <span style={{ background: "#0a1a0a", border: "1px solid #50c8a033", borderRadius: 20, padding: "3px 12px", fontSize: 11, color: "#50c8a0", fontWeight: 700 }}>
            {ALL_AGENTS.length} agents total
          </span>
          <span style={{ background: "#050a0f", border: "1px solid #4a9edd33", borderRadius: 20, padding: "3px 12px", fontSize: 11, color: "#4a9edd", fontWeight: 700 }}>
            {ALL_AGENTS.filter(a => a.layer !== "test").length} live agents
          </span>
        </div>
        <p style={{ color: "#444", fontSize: 13, margin: 0 }}>
          Every AI agent and automation running on the platform — real-time, scheduled, on-demand, Meta, and Python test agents.
        </p>
      </div>

      {/* ── STATS ROW ────────────────────────────────────────────────────────── */}
      <div style={{ display: "flex", gap: 12, padding: "16px 32px", borderBottom: "1px solid #0e0e0e", flexWrap: "wrap" }}>
        {LAYERS_ORDER.map(layer => {
          const meta = LAYER_META[layer]
          const count = ALL_AGENTS.filter(a => a.layer === layer).length
          return (
            <div key={layer} style={{ background: "#080808", border: `1px solid ${meta.color}22`, borderRadius: 12, padding: "12px 18px", flex: 1, minWidth: 120 }}>
              <div style={{ fontSize: 22, fontWeight: 900, color: meta.color }}>{count}</div>
              <div style={{ fontSize: 12, fontWeight: 700, color: "#888", marginTop: 2 }}>{meta.label}</div>
              <div style={{ fontSize: 10, color: "#333", marginTop: 1 }}>{meta.desc}</div>
            </div>
          )
        })}
      </div>

      {/* ── FILTERS ──────────────────────────────────────────────────────────── */}
      <div style={{ padding: "14px 32px", borderBottom: "1px solid #0a0a0a", display: "flex", gap: 8, flexWrap: "wrap", alignItems: "center" }}>
        <button
          onClick={() => setActiveLayer("all")}
          style={{ padding: "5px 14px", borderRadius: 20, border: "1px solid", fontSize: 12, fontWeight: 700, cursor: "pointer",
            background: activeLayer === "all" ? "#fff" : "transparent",
            color: activeLayer === "all" ? "#000" : "#555",
            borderColor: activeLayer === "all" ? "#fff" : "#222",
          }}
        >All</button>
        {LAYERS_ORDER.map(layer => {
          const meta = LAYER_META[layer]
          const active = activeLayer === layer
          return (
            <button key={layer} onClick={() => setActiveLayer(layer)}
              style={{ padding: "5px 14px", borderRadius: 20, border: "1px solid", fontSize: 12, fontWeight: 700, cursor: "pointer",
                background: active ? meta.color + "22" : "transparent",
                color: active ? meta.color : "#555",
                borderColor: active ? meta.color + "55" : "#222",
              }}
            >{meta.label}</button>
          )
        })}
        <input
          value={search}
          onChange={e => setSearch(e.target.value)}
          placeholder="Search agents, models, tables…"
          style={{ marginLeft: "auto", background: "#0a0a0a", border: "1px solid #1a1a1a", borderRadius: 10, padding: "6px 14px", color: "#ccc", fontSize: 12, outline: "none", width: 240 }}
        />
      </div>

      {/* ── AGENT GROUPS ─────────────────────────────────────────────────────── */}
      <div style={{ padding: "20px 32px 48px", display: "flex", flexDirection: "column", gap: 32 }}>
        {LAYERS_ORDER.filter(l => layerGroups[l].length > 0).map(layer => {
          const meta = LAYER_META[layer]
          const agents = layerGroups[layer]
          return (
            <div key={layer}>
              {/* Layer header */}
              <div style={{ display: "flex", alignItems: "center", gap: 10, marginBottom: 12 }}>
                <div style={{ width: 10, height: 10, borderRadius: "50%", background: meta.color, boxShadow: `0 0 6px ${meta.color}88` }} />
                <span style={{ fontSize: 12, fontWeight: 900, color: meta.color, letterSpacing: 1.5, textTransform: "uppercase" }}>{meta.label}</span>
                <span style={{ fontSize: 11, color: "#333" }}>—</span>
                <span style={{ fontSize: 12, color: "#333" }}>{meta.desc}</span>
                <span style={{ marginLeft: "auto", fontSize: 11, color: "#2a2a2a", fontWeight: 700 }}>{agents.length} agent{agents.length !== 1 ? "s" : ""}</span>
              </div>

              {/* Agents in this layer */}
              <div style={{ display: "flex", flexDirection: "column", gap: 6 }}>
                {agents.map(agent => {
                  const isOpen = expanded === agent.id
                  return (
                    <div key={agent.id}
                      style={{ background: "#070707", border: `1px solid ${isOpen ? meta.color + "44" : "#111"}`, borderRadius: 14, overflow: "hidden", transition: "border-color 0.2s" }}
                    >
                      {/* Row */}
                      <button
                        onClick={() => setExpanded(isOpen ? null : agent.id)}
                        style={{ width: "100%", background: "none", border: "none", padding: "14px 18px", cursor: "pointer", display: "flex", alignItems: "center", gap: 14, textAlign: "left" }}
                      >
                        {/* Color bar */}
                        <div style={{ width: 3, height: 36, borderRadius: 2, background: meta.color, flexShrink: 0 }} />

                        {/* Name + trigger */}
                        <div style={{ flex: 1, minWidth: 0 }}>
                          <div style={{ fontSize: 14, fontWeight: 800, color: "#e0e0e0" }}>{agent.name}</div>
                          <div style={{ fontSize: 11, color: "#3a3a3a", marginTop: 2 }}>{agent.trigger}</div>
                        </div>

                        {/* Business types pills */}
                        <div style={{ display: "flex", gap: 4, flexWrap: "wrap", maxWidth: 200 }}>
                          {agent.businessTypes.slice(0, 3).map(bt => (
                            <span key={bt} style={{ fontSize: 9, fontWeight: 700, color: "#555", background: "#111", border: "1px solid #1e1e1e", borderRadius: 8, padding: "2px 7px" }}>
                              {bt}
                            </span>
                          ))}
                          {agent.businessTypes.length > 3 && (
                            <span style={{ fontSize: 9, color: "#333", padding: "2px 4px" }}>+{agent.businessTypes.length - 3}</span>
                          )}
                        </div>

                        {/* Model badge */}
                        <span style={{ fontSize: 10, color: "#444", background: "#0d0d0d", border: "1px solid #1a1a1a", borderRadius: 8, padding: "3px 9px", whiteSpace: "nowrap", flexShrink: 0, maxWidth: 180, overflow: "hidden", textOverflow: "ellipsis" }}>
                          {agent.poweredBy}
                        </span>

                        {/* Status dot */}
                        <div style={{ display: "flex", alignItems: "center", gap: 5, flexShrink: 0 }}>
                          <div style={{ width: 6, height: 6, borderRadius: "50%", background: "#50c8a0", boxShadow: "0 0 4px #50c8a066" }} />
                          <span style={{ fontSize: 10, color: "#50c8a0", fontWeight: 700 }}>active</span>
                        </div>

                        <span style={{ color: "#2a2a2a", fontSize: 16, transform: isOpen ? "rotate(90deg)" : "none", transition: "transform 0.2s", flexShrink: 0 }}>›</span>
                      </button>

                      {/* Expanded detail */}
                      {isOpen && (
                        <div style={{ borderTop: "1px solid #0d0d0d", padding: "18px 18px 20px 18px" }}>
                          <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 20 }}>
                            {/* Left: What it does */}
                            <div>
                              <div style={{ fontSize: 10, fontWeight: 700, color: "#333", letterSpacing: 1.5, textTransform: "uppercase", marginBottom: 10 }}>What this agent does</div>
                              <div style={{ display: "flex", flexDirection: "column", gap: 6 }}>
                                {agent.whatItDoes.map((task, i) => (
                                  <div key={i} style={{ display: "flex", gap: 8, alignItems: "flex-start" }}>
                                    <div style={{ width: 4, height: 4, borderRadius: "50%", background: meta.color, flexShrink: 0, marginTop: 7 }} />
                                    <span style={{ fontSize: 12, color: "#666", lineHeight: 1.6 }}>{task}</span>
                                  </div>
                                ))}
                              </div>
                            </div>

                            {/* Right: Meta */}
                            <div style={{ display: "flex", flexDirection: "column", gap: 10 }}>
                              <div style={{ background: "#0a0a0a", border: "1px solid #141414", borderRadius: 10, padding: "10px 14px" }}>
                                <div style={{ fontSize: 9, color: "#2a2a2a", fontWeight: 700, letterSpacing: 1.2, textTransform: "uppercase", marginBottom: 5 }}>Powered by</div>
                                <div style={{ fontSize: 12, color: "#555" }}>{agent.poweredBy}</div>
                              </div>

                              <div style={{ background: "#0a0a0a", border: "1px solid #141414", borderRadius: 10, padding: "10px 14px" }}>
                                <div style={{ fontSize: 9, color: "#2a2a2a", fontWeight: 700, letterSpacing: 1.2, textTransform: "uppercase", marginBottom: 5 }}>Source file</div>
                                <div style={{ fontSize: 11, color: "#444", fontFamily: "monospace", wordBreak: "break-all" }}>{agent.file}</div>
                              </div>

                              {agent.outputs && agent.outputs.length > 0 && (
                                <div style={{ background: "#0a0a0a", border: "1px solid #141414", borderRadius: 10, padding: "10px 14px" }}>
                                  <div style={{ fontSize: 9, color: "#2a2a2a", fontWeight: 700, letterSpacing: 1.2, textTransform: "uppercase", marginBottom: 6 }}>Outputs</div>
                                  <div style={{ display: "flex", flexWrap: "wrap", gap: 5 }}>
                                    {agent.outputs.map((o, i) => (
                                      <span key={i} style={{ fontSize: 10, color: meta.color, background: meta.color + "11", border: `1px solid ${meta.color}22`, borderRadius: 6, padding: "2px 8px" }}>{o}</span>
                                    ))}
                                  </div>
                                </div>
                              )}

                              {(agent.tablesRead?.length || agent.tablesWritten?.length) ? (
                                <div style={{ background: "#0a0a0a", border: "1px solid #141414", borderRadius: 10, padding: "10px 14px" }}>
                                  <div style={{ fontSize: 9, color: "#2a2a2a", fontWeight: 700, letterSpacing: 1.2, textTransform: "uppercase", marginBottom: 6 }}>DB tables</div>
                                  {agent.tablesRead && agent.tablesRead.length > 0 && (
                                    <div style={{ marginBottom: 4 }}>
                                      <span style={{ fontSize: 9, color: "#333", fontWeight: 700 }}>READ: </span>
                                      <span style={{ fontSize: 10, color: "#444", fontFamily: "monospace" }}>{agent.tablesRead.join(", ")}</span>
                                    </div>
                                  )}
                                  {agent.tablesWritten && agent.tablesWritten.length > 0 && (
                                    <div>
                                      <span style={{ fontSize: 9, color: "#333", fontWeight: 700 }}>WRITE: </span>
                                      <span style={{ fontSize: 10, color: "#444", fontFamily: "monospace" }}>{agent.tablesWritten.join(", ")}</span>
                                    </div>
                                  )}
                                </div>
                              ) : null}
                            </div>
                          </div>
                        </div>
                      )}
                    </div>
                  )
                })}
              </div>
            </div>
          )
        })}

        {filtered.length === 0 && (
          <div style={{ textAlign: "center", padding: "60px 0", color: "#333", fontSize: 14 }}>
            No agents match your search.
          </div>
        )}
      </div>

      {/* ── PIPELINE MAP ─────────────────────────────────────────────────────── */}
      <div style={{ padding: "0 32px 48px" }}>
        <div style={{ background: "#060606", border: "1px solid #111", borderRadius: 16, padding: "24px 28px" }}>
          <div style={{ fontSize: 11, fontWeight: 900, color: "#333", letterSpacing: 2, textTransform: "uppercase", marginBottom: 20 }}>
            Automation Pipeline Map
          </div>
          <div style={{ display: "flex", flexDirection: "column", gap: 14 }}>
            {/* Pipeline 1: Phone call flow */}
            <PipelineRow label="Incoming Call" steps={[
              { name: "Phone Call", color: "#e05555" },
              { name: "AI Phone Agent", color: "#e05555" },
              { name: "Booking Created", color: "#50c8a0" },
              { name: "Call Insight Agent", color: "#e05555" },
              { name: "Sentiment + Insight Stored", color: "#50c8a0" },
            ]} />

            {/* Pipeline 2: Morning brain */}
            <PipelineRow label="9am Daily" steps={[
              { name: "Daily Brain Cron", color: "#4a9edd" },
              { name: "Briefing Agent", color: "#9b6edc" },
              { name: "Predict Intervals", color: "#9b6edc" },
              { name: "Proactive Outreach", color: "#9b6edc" },
              { name: "Owner SMS + Push", color: "#50c8a0" },
            ]} />

            {/* Pipeline 3: Social post */}
            <PipelineRow label="Hourly Social" steps={[
              { name: "social-fire Cron", color: "#4a9edd" },
              { name: "Check scheduled_posts", color: "#4a9edd" },
              { name: "Meta Graph API Post", color: "#e07030" },
              { name: "Post Live", color: "#50c8a0" },
              { name: "Owner Push Notif", color: "#50c8a0" },
            ]} />

            {/* Pipeline 4: Signup onboarding */}
            <PipelineRow label="New Signup" steps={[
              { name: "Owner Signs Up", color: "#9b6edc" },
              { name: "Onboarding Agent", color: "#9b6edc" },
              { name: "Claude: classify biz", color: "#50c8a0" },
              { name: "Retell Agent Created", color: "#50c8a0" },
              { name: "Dashboard Ready", color: "#50c8a0" },
            ]} />

            {/* Pipeline 5: Meta OAuth */}
            <PipelineRow label="Meta Connect" steps={[
              { name: "Connect Facebook", color: "#e07030" },
              { name: "OAuth Redirect", color: "#e07030" },
              { name: "Code → Token", color: "#e07030" },
              { name: "Token + IDs Stored", color: "#e07030" },
              { name: "Ads Dashboard Live", color: "#50c8a0" },
            ]} />
          </div>
        </div>
      </div>
    </div>
  )
}

function PipelineRow({ label, steps }: { label: string; steps: { name: string; color: string }[] }) {
  return (
    <div style={{ display: "flex", alignItems: "center", gap: 0 }}>
      <div style={{ fontSize: 10, fontWeight: 700, color: "#2a2a2a", width: 100, flexShrink: 0 }}>{label}</div>
      <div style={{ display: "flex", alignItems: "center", gap: 0, flex: 1, flexWrap: "wrap" }}>
        {steps.map((step, i) => (
          <div key={i} style={{ display: "flex", alignItems: "center" }}>
            <div style={{ background: step.color + "12", border: `1px solid ${step.color}33`, borderRadius: 8, padding: "5px 11px", fontSize: 10, fontWeight: 600, color: step.color, whiteSpace: "nowrap" }}>
              {step.name}
            </div>
            {i < steps.length - 1 && (
              <div style={{ width: 18, height: 1, background: "#1e1e1e", position: "relative", flexShrink: 0 }}>
                <div style={{ position: "absolute", right: -2, top: -3, width: 0, height: 0, borderLeft: "5px solid #1e1e1e", borderTop: "3px solid transparent", borderBottom: "3px solid transparent" }} />
              </div>
            )}
          </div>
        ))}
      </div>
    </div>
  )
}
