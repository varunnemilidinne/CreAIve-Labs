"use client"

import { useEffect, useState } from "react"
import { supabase } from "@/lib/supabase"
import PostComposer from "@/lib/post-composer"
import ContentCalendarPage from "@/lib/content-calendar-page"
import MetaAdsLib, { GENERIC_GOALS } from "@/lib/meta-ads"
import GoogleAdsPanel from "@/lib/google-ads-panel"
import GoogleBusinessPanel from "@/lib/google-business-panel"
import SmsCampaignPage from "@/lib/sms-campaign-page"
import type { DashConfig } from "../layout"

type Tab = "compose" | "calendar" | "meta" | "google" | "gbp" | "sms" | "reviews"

const TABS: { key: Tab; label: string }[] = [
  { key: "compose",  label: "Compose"         },
  { key: "calendar", label: "Post Schedule"   },
  { key: "meta",     label: "Meta Ads"        },
  { key: "google",   label: "Google Ads"      },
  { key: "gbp",      label: "Google Business" },
  { key: "sms",      label: "SMS"             },
  { key: "reviews",  label: "Reviews"         },
]

export default function UniversalMarketing() {
  const [tab, setTab] = useState<Tab>("compose")
  const [tenantId, setTenantId] = useState("")
  const [token, setToken] = useState("")
  const [color, setColor] = useState("#6366f1")
  const [loading, setLoading] = useState(true)

  useEffect(() => {
    supabase.auth.getSession().then(async ({ data: { session } }) => {
      if (!session) { setLoading(false); return }
      setToken(session.access_token)
      const { data: profile } = await supabase
        .from("profiles").select("tenant_id").eq("id", session.user.id).single()
      if (!profile?.tenant_id) { setLoading(false); return }
      setTenantId(profile.tenant_id)
      const { data: settings } = await supabase
        .from("tenant_settings").select("dashboard_config").eq("tenant_id", profile.tenant_id).single()
      const cfg = settings?.dashboard_config as DashConfig | null
      if (cfg?.color) setColor(cfg.color)
      setLoading(false)
    })
  }, [])

  const ready = !loading && !!tenantId && !!token

  return (
    <div style={{ minHeight: "100vh", background: "#030303", color: "#fff", fontFamily: "system-ui,sans-serif" }}>
      {/* Tab bar */}
      <div style={{ borderBottom: "1px solid #111", padding: "0 20px", display: "flex", gap: 2, overflowX: "auto" }}>
        {TABS.map(t => (
          <button key={t.key} onClick={() => setTab(t.key)} style={{
            background: "none", border: "none",
            padding: "13px 14px",
            fontSize: 12, fontWeight: tab === t.key ? 700 : 500,
            color: tab === t.key ? color : "#444",
            cursor: "pointer", whiteSpace: "nowrap",
            borderBottom: tab === t.key ? `2px solid ${color}` : "2px solid transparent",
            marginBottom: -1,
          }}>
            {t.label}
          </button>
        ))}
      </div>

      {loading && (
        <div style={{ padding: 48, textAlign: "center", color: "#333", fontSize: 14 }}>Loading...</div>
      )}

      {!loading && (
        <>
          {tab === "compose"  && <PostComposer accent={color} businessType="universal" />}
          {tab === "calendar" && <ContentCalendarPage accent={color} composeHref="/dashboard/universal/marketing" onNewPost={() => setTab("compose")} />}
          {tab === "meta"     && (ready ? <MetaAdsLib tenantId={tenantId} token={token} goals={GENERIC_GOALS} /> : <ConnectPrompt color={color} msg="Connect your Facebook account to run Meta ads." />)}
          {tab === "google"   && (ready ? <GoogleAdsPanel tenantId={tenantId} token={token} /> : <ConnectPrompt color={color} msg="Loading..." />)}
          {tab === "gbp"      && (ready ? <GoogleBusinessPanel tenantId={tenantId} /> : <ConnectPrompt color={color} msg="Loading..." />)}
          {tab === "sms"      && <SmsCampaignPage accent={color} />}
          {tab === "reviews"  && <ReviewsShortcut color={color} />}
        </>
      )}
    </div>
  )
}

function ConnectPrompt({ color, msg }: { color: string; msg: string }) {
  return (
    <div style={{ padding: "60px 20px", textAlign: "center", color: "#444" }}>
      <div style={{ width: 48, height: 48, borderRadius: 12, background: `${color}15`, display: "flex", alignItems: "center", justifyContent: "center", margin: "0 auto 16px", fontSize: 22 }}>📡</div>
      <p style={{ fontSize: 14, color: "#555" }}>{msg}</p>
    </div>
  )
}

function ReviewsShortcut({ color }: { color: string }) {
  return (
    <div style={{ padding: "48px 20px", maxWidth: 600, margin: "0 auto", textAlign: "center" }}>
      <div style={{ width: 56, height: 56, borderRadius: 16, background: `${color}15`, display: "flex", alignItems: "center", justifyContent: "center", margin: "0 auto 16px", fontSize: 26 }}>★</div>
      <h3 style={{ fontSize: 18, fontWeight: 800, margin: "0 0 8px" }}>Review Automation</h3>
      <p style={{ fontSize: 13, color: "#555", marginBottom: 24, lineHeight: 1.6 }}>
        Send automatic review requests after every job, draft AI replies, and track your rating — all from one place.
      </p>
      <a href="/dashboard/universal/reviews" style={{ display: "inline-block", background: color, color: "#fff", textDecoration: "none", borderRadius: 8, padding: "11px 24px", fontSize: 13, fontWeight: 700 }}>
        Open Review Manager
      </a>
    </div>
  )
}
