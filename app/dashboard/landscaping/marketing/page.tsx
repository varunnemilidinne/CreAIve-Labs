"use client"

import { useEffect, useState } from "react"
import { supabase } from "@/lib/supabase"
import PostComposer from "@/lib/post-composer"
import ContentCalendarPage from "@/lib/content-calendar-page"
import MetaAds, { LANDSCAPING_GOALS } from "@/lib/meta-ads"
import GoogleAdsPanel from "@/lib/google-ads-panel"
import GoogleBusinessPanel from "@/lib/google-business-panel"

const ACCENT = "#50c8a0"

export default function LandscapingMarketing() {
  const [tenantId, setTenantId] = useState<string | null>(null)
  const [token, setToken] = useState<string | null>(null)
  const [loading, setLoading] = useState(true)
  const [tab, setTab] = useState<"compose" | "calendar" | "meta" | "gads" | "google">("compose")

  useEffect(() => {
    Promise.all([
      supabase.auth.getSession(),
      supabase.auth.getUser(),
    ]).then(async ([{ data: { session } }, { data: { user } }]) => {
      setToken(session?.access_token ?? null)
      if (user) {
        const { data: p } = await supabase.from("profiles").select("tenant_id").eq("id", user.id).single()
        setTenantId(p?.tenant_id ?? null)
      }
      setLoading(false)
    })
  }, [])

  const tabs = [
    { key: "compose",  label: "Compose"    },
    { key: "calendar", label: "Scheduler"  },
    { key: "google",   label: "Google Biz" },
    { key: "gads",     label: "Google Ads" },
    { key: "meta",     label: "Meta Ads"   },
  ] as { key: typeof tab; label: string }[]

  function LoadingPanel() {
    return (
      <div style={{ padding: "48px 0", textAlign: "center", color: "var(--c-dim)", fontSize: 13 }}>
        Loading...
      </div>
    )
  }

  return (
    <div style={{ maxWidth: 860, margin: "0 auto", padding: "16px 12px 80px" }}>
      <div style={{ display: "flex", gap: 3, background: "var(--c-surface)", border: "1px solid var(--c-subtle)", borderRadius: 12, padding: 4, marginBottom: 24, flexWrap: "wrap" }}>
        {tabs.map(t => (
          <button key={t.key} onClick={() => setTab(t.key)} style={{ flex: 1, minWidth: 70, padding: "10px 4px", borderRadius: 9, border: "none", cursor: "pointer", fontSize: 11, fontWeight: 700, background: tab === t.key ? ACCENT : "transparent", color: tab === t.key ? "#fff" : "var(--c-dim)" }}>
            {t.label}
          </button>
        ))}
      </div>

      {tab === "compose"  && <PostComposer accent={ACCENT} businessType="landscaping" />}
      {tab === "calendar" && <ContentCalendarPage accent={ACCENT} composeHref="/dashboard/landscaping/marketing" onNewPost={() => setTab("compose")} />}
      {tab === "google"   && (loading ? <LoadingPanel /> : tenantId ? <GoogleBusinessPanel tenantId={tenantId} /> : <LoadingPanel />)}
      {tab === "gads"     && (loading ? <LoadingPanel /> : tenantId && token ? <GoogleAdsPanel tenantId={tenantId} token={token} /> : <LoadingPanel />)}
      {tab === "meta"     && (loading ? <LoadingPanel /> : tenantId && token ? <MetaAds tenantId={tenantId} token={token} goals={LANDSCAPING_GOALS} /> : <LoadingPanel />)}
    </div>
  )
}
