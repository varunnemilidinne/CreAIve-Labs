"use client"

import { useEffect, useState } from "react"
import { supabase } from "@/lib/supabase"
import PostComposer from "@/lib/post-composer"
import ContentCalendarPage from "@/lib/content-calendar-page"
import MetaAdsLib, { GENERIC_GOALS } from "@/lib/meta-ads"
import GoogleAdsPanel from "@/lib/google-ads-panel"
import GoogleBusinessPanel from "@/lib/google-business-panel"
import SmsCampaignPage from "@/lib/sms-campaign-page"

type Tab = "compose" | "calendar" | "meta" | "google" | "gbp" | "sms"

const TABS: { key: Tab; label: string }[] = [
  { key: "compose",  label: "Compose"         },
  { key: "calendar", label: "Post Schedule"   },
  { key: "meta",     label: "Meta Ads"        },
  { key: "google",   label: "Google Ads"      },
  { key: "gbp",      label: "Google Business" },
  { key: "sms",      label: "SMS"             },
]

/** Marketing and ads for any business: compose, schedule, Meta and Google ads, Google Business, texts. */
export default function MarketingPage({ accent: COLOR, businessType, base }: { accent: string; businessType: string; base: string }) {
  const [tab, setTab] = useState<Tab>("compose")
  const [tenantId, setTenantId] = useState("")
  const [token, setToken] = useState("")

  useEffect(() => {
    supabase.auth.getSession().then(async ({ data: { session } }) => {
      if (!session) return
      setToken(session.access_token)
      const { data: profile } = await supabase.from("profiles").select("tenant_id").eq("id", session.user.id).single()
      if (profile?.tenant_id) setTenantId(profile.tenant_id)
    })
  }, [])

  const ready = !!tenantId && !!token

  return (
    <div style={{ minHeight: "100vh", background: "#030303", color: "#fff", fontFamily: "system-ui,sans-serif" }}>
      <div style={{ borderBottom: "1px solid #111", padding: "0 20px", display: "flex", gap: 2, overflowX: "auto" }}>
        {TABS.map(t => (
          <button key={t.key} onClick={() => setTab(t.key)} style={{
            background: "none", border: "none", padding: "13px 14px",
            fontSize: 12, fontWeight: tab === t.key ? 700 : 500,
            color: tab === t.key ? COLOR : "#444",
            cursor: "pointer", whiteSpace: "nowrap",
            borderBottom: tab === t.key ? "2px solid " + COLOR : "2px solid transparent",
            marginBottom: -1,
          }}>{t.label}</button>
        ))}
      </div>
      {tab === "compose"  && <PostComposer accent={COLOR} businessType={businessType} />}
      {tab === "calendar" && <ContentCalendarPage accent={COLOR} composeHref={`${base}/marketing`} onNewPost={() => setTab("compose")} />}
      {tab === "meta"     && (ready ? <MetaAdsLib tenantId={tenantId} token={token} goals={GENERIC_GOALS} /> : <p style={{ padding: "60px 20px", textAlign: "center", color: "#555", fontSize: 14 }}>Connect your Facebook account to run Meta ads.</p>)}
      {tab === "google"   && (ready ? <GoogleAdsPanel tenantId={tenantId} token={token} /> : <p style={{ padding: "60px 20px", textAlign: "center", color: "#555", fontSize: 14 }}>Loading...</p>)}
      {tab === "gbp"      && (ready ? <GoogleBusinessPanel tenantId={tenantId} /> : <p style={{ padding: "60px 20px", textAlign: "center", color: "#555", fontSize: 14 }}>Loading...</p>)}
      {tab === "sms"      && <SmsCampaignPage accent={COLOR} />}
    </div>
  )
}
