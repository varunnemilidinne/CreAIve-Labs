"use client"
// Platform features inside a generated system. Each is an existing, shared, tested page
// or one computed from this business's own records.
import { use, useEffect, useState } from "react"
import Link from "next/link"
import { supabase } from "@/lib/supabase"
import AiCallsPage from "@/lib/ai-calls-page"
import SmsCampaignPage from "@/lib/sms-campaign-page"
import ExpensesPage from "@/lib/expenses-page"
import CrewPage from "@/lib/crew-page"
import PostComposer from "@/lib/post-composer"
import ContentCalendarPage from "@/lib/content-calendar-page"
import MetaAds, { GENERIC_GOALS } from "@/lib/meta-ads"
import GoogleAdsPanel from "@/lib/google-ads-panel"
import GoogleBusinessPanel from "@/lib/google-business-panel"
import AdStudio from "@/lib/ad-studio"
import SpendAnalyzer, { SERVICE_AD_GOALS } from "@/lib/ad-spend"
import ReferralProgram from "@/lib/referral-program"
import { FEATURE_LABELS, type Forecast } from "@/lib/os/types"
import { osApi, useOS } from "@/components/os/context"
import { Button, Card, Empty, Grid, Kpi, PageHeader, Pill, T, inputStyle, money } from "@/components/os/kit"

export default function FeaturePage({ params }: { params: Promise<{ feature: string }> }) {
  const { feature } = use(params)
  const os = useOS()
  if (!os.bp.features.includes(feature)) return <Empty title="This feature is not switched on for your business" />
  const a = os.accent
  const title = FEATURE_LABELS[feature] ?? feature
  switch (feature) {
    case "calls": return <><PageHeader title={title} sub="Every call to your AI receptionist, summarized." /><AiCallsPage apiEndpoint="/api/os/calls" accent={a} /></>
    case "sms": return <><PageHeader title={title} sub={`Text your ${(os.bp.terms?.customers ?? "customers").toLowerCase()}.`} /><SmsCampaignPage accent={a} /></>
    case "expenses": return <><PageHeader title={title} /><ExpensesPage businessType={os.bp.trade} accent={a} /></>
    case "staff": return <><PageHeader title={os.bp.terms?.staff ?? title} sub="Logins for your team. They see the same system without delete or setup rights." />
      <CrewPage role="os_staff" accent={a} accentBg={`${a}22`} accentBorder={`${a}55`} accentDark={a} title={os.bp.terms?.staff ?? "Team"} /></>
    case "marketing": return <Marketing />
    case "brain": return <BrainFeature />
    case "analytics": case "retention": case "loyalty": return <Insights feature={feature} />
    case "reviews": return <Reviews />
  }
  return <Empty title="Unknown feature" />
}

function Marketing() {
  const os = useOS()
  const [tab, setTab] = useState<"compose" | "calendar" | "ads" | "google" | "gads" | "meta" | "spend" | "referral">("compose")
  const [token, setToken] = useState<string | null>(null)
  useEffect(() => { supabase.auth.getSession().then(({ data }) => setToken(data.session?.access_token ?? null)) }, [])
  const tabs = [["compose", "Compose"], ["calendar", "Scheduler"], ["ads", "Ad Studio"], ["google", "Google Business"], ["gads", "Google Ads"],
    ["meta", "Meta Ads"], ["spend", "Ad Spend"], ["referral", "Referrals"]] as const
  return (
    <div>
      <PageHeader title="Marketing and ads" sub="Create posts, schedule them, write ads, run Google and Meta campaigns, and track what each dollar brings back." />
      <div style={{ display: "flex", gap: 4, flexWrap: "wrap", background: T.panel, border: `1px solid ${T.line}`, borderRadius: 12, padding: 4, marginBottom: 18 }}>
        {tabs.map(([k, l]) => <button key={k} onClick={() => setTab(k)} style={{ flex: 1, minWidth: 90, padding: "9px 6px", borderRadius: 9, border: "none", cursor: "pointer",
          fontWeight: 700, fontSize: 12.5, background: tab === k ? os.accent : "transparent", color: tab === k ? "#fff" : T.muted }}>{l}</button>)}
      </div>
      {tab === "compose" && <PostComposer accent={os.accent} businessType={os.bp.trade} />}
      {tab === "calendar" && <ContentCalendarPage accent={os.accent} composeHref="/dashboard/os/f/marketing" onNewPost={() => setTab("compose")} />}
      {tab === "google" && <GoogleBusinessPanel tenantId={os.tenant.id} />}
      {tab === "gads" && token && <GoogleAdsPanel tenantId={os.tenant.id} token={token} />}
      {tab === "meta" && token && <MetaAds tenantId={os.tenant.id} token={token} goals={GENERIC_GOALS} />}
      {tab === "ads" && token && <AdStudio tenantId={os.tenant.id} token={token} accent={os.accent} goals={SERVICE_AD_GOALS} />}
      {tab === "spend" && <SpendAnalyzer tenantId={os.tenant.id} accent={os.accent} goals={SERVICE_AD_GOALS} />}
      {tab === "referral" && <ReferralProgram tenantId={os.tenant.id} accent={os.accent} />}
    </div>
  )
}

function BrainFeature() {
  const os = useOS()
  const [q, setQ] = useState("")
  const [answer, setAnswer] = useState<string>()
  const [busy, setBusy] = useState(false)
  async function ask(question?: string) {
    setBusy(true); setAnswer(undefined)
    try { setAnswer((await osApi("/api/os/brain", { method: "POST", body: JSON.stringify({ question }) })).answer) }
    catch (e) { setAnswer(e instanceof Error ? e.message : "Could not answer") }
    setBusy(false)
  }
  const e = os.bp.entities.find((x) => x.role === "work")
  return (
    <div>
      <PageHeader title="Ask your business" sub="Answers come only from your own records and calls." right={<Button accent={os.accent} disabled={busy} onClick={() => ask()}>Morning briefing</Button>} />
      <Card>
        <form onSubmit={(ev) => { ev.preventDefault(); if (q.trim()) ask(q.trim()) }} style={{ display: "flex", gap: 10 }}>
          <input aria-label="Question" value={q} onChange={(ev) => setQ(ev.target.value)} style={inputStyle}
            placeholder={e ? `e.g. Which ${e.plural.toLowerCase()} are left this week?` : "Ask anything about your business"} />
          <Button type="submit" accent={os.accent} disabled={busy || !q.trim()}>{busy ? "Thinking..." : "Ask"}</Button>
        </form>
        {answer && <div style={{ marginTop: 16, whiteSpace: "pre-wrap", lineHeight: 1.55, fontSize: 14.5 }}>{answer}</div>}
      </Card>
    </div>
  )
}

type Insight = { weeks: string[]; entities: { id: string; label: string; total: number; perWeek: number[]; byStatus: Record<string, number>; money: { field: string; label: string; total: number; byStatus: Record<string, number> }[] }[];
  winBack: { id: string; name: string; phone: string | null; last: string | null }[]; calls30: number }

function Insights({ feature }: { feature: string }) {
  const os = useOS()
  const [d, setD] = useState<Insight | null>(null)
  useEffect(() => { osApi("/api/os/insights").then(setD).catch(() => {}) }, [])
  if (!d) return <div style={{ color: T.muted }}>Loading...</div>
  const customers = os.bp.terms?.customers ?? "Customers"
  if (feature === "retention" || feature === "loyalty") return (
    <div>
      <PageHeader title={feature === "retention" ? "Win-back" : "Loyalty"} sub={`${customers} with no finished work in the last 45 days. Text them from Text campaigns.`}
        right={os.bp.features.includes("sms") ? <Link href="/dashboard/os/f/sms" style={{ color: os.accent, fontWeight: 700 }}>Open text campaigns</Link> : undefined} />
      <Card pad={0}>
        {d.winBack.length ? d.winBack.map((c) => (
          <Link key={c.id} href={`/dashboard/os/r/${c.id}`} style={{ display: "flex", justifyContent: "space-between", padding: "12px 18px", borderTop: `1px solid ${T.line}`, color: T.text, textDecoration: "none" }}>
            <span style={{ fontWeight: 600 }}>{c.name || "Unnamed"}</span><span style={{ color: T.muted, fontSize: 13 }}>{c.last ? `Last: ${c.last}` : "No finished work yet"}</span>
          </Link>)) : <Empty title="Everyone is active" hint={`No ${customers.toLowerCase()} have gone quiet.`} />}
      </Card>
    </div>
  )
  const max = Math.max(1, ...d.entities.flatMap((e) => e.perWeek))
  return (
    <div>
      <PageHeader title="Reports" sub="Last 8 weeks, from your own records." />
      <ForecastCards />
      <Grid min={190}>
        {d.entities.map((e) => <Kpi key={e.id} accent={os.accent} value={e.total} label={e.label} />)}
        <Kpi accent={os.accent} value={d.calls30} label="AI calls, last 30 days" />
        {d.entities.flatMap((e) => e.money.map((m) => <Kpi key={e.id + m.field} accent={os.accent} value={money(m.total)} label={`${e.label}: ${m.label.toLowerCase()}`} />))}
      </Grid>
      <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit,minmax(min(100%,380px),1fr))", gap: 14, marginTop: 16 }}>
        {d.entities.filter((e) => e.total > 0).map((e) => {
          const ent = os.entity(e.id)
          return (
            <Card key={e.id} title={`${e.label} per week`}>
              <div style={{ display: "flex", alignItems: "flex-end", gap: 6, height: 110 }}>
                {e.perWeek.map((n, i) => <div key={i} title={`Week of ${d.weeks[i]}: ${n}`} style={{ flex: 1, background: os.accent, opacity: 0.85, borderRadius: 4, height: `${(n / max) * 100}%`, minHeight: n ? 4 : 1 }} />)}
              </div>
              {!!ent.statuses?.length && <div style={{ display: "flex", gap: 12, flexWrap: "wrap", marginTop: 12, fontSize: 12.5, color: T.muted }}>
                {ent.statuses.map((s) => <span key={s.id}>{s.label}: <b style={{ color: T.text }}>{e.byStatus[s.id] ?? 0}</b></span>)}</div>}
            </Card>)
        })}
      </div>
    </div>
  )
}

function Reviews() {
  const os = useOS()
  const work = os.bp.entities.find((e) => e.role === "work")
  const [rows, setRows] = useState<{ customer_name: string | null; customer_phone: string; sent_at: string }[] | null>(null)
  useEffect(() => {
    supabase.from("review_requests").select("customer_name, customer_phone, sent_at").eq("tenant_id", os.tenant.id).order("sent_at", { ascending: false }).limit(100)
      .then(({ data }) => setRows(data ?? []))
  }, [os.tenant.id])
  return (
    <div>
      <PageHeader title="Reviews" sub={`A review request is texted automatically when a ${work?.label.toLowerCase() ?? "job"} is marked finished (needs your Google review link and texting set up).`} />
      <Card pad={0}>
        {rows === null ? <div style={{ padding: 18, color: T.muted }}>Loading...</div> : rows.length ? rows.map((r, i) => (
          <div key={i} style={{ display: "flex", justifyContent: "space-between", padding: "12px 18px", borderTop: `1px solid ${T.line}` }}>
            <span>{r.customer_name || r.customer_phone}</span><span style={{ color: T.muted, fontSize: 13 }}>{new Date(r.sent_at).toLocaleDateString()}</span>
          </div>)) : <Empty title="No review requests yet" hint="They appear here after finished work." />}
      </Card>
    </div>
  )
}

function ForecastCards() {
  const os = useOS()
  const [f, setF] = useState<Forecast[] | null>(null)
  useEffect(() => { osApi("/api/os/forecast").then((d) => setF(d.forecasts)).catch(() => setF([])) }, [])
  if (!f?.length) return null
  return (
    <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit,minmax(min(100%,380px),1fr))", gap: 14, marginBottom: 16 }}>
      {f.map((x) => (
        <Card key={x.entity} title={`${x.label}: this week`} right={<Pill tone={x.band === "HIGH" ? "success" : x.band === "MEDIUM" ? "info" : "neutral"}>{x.display}</Pill>}>
          <div style={{ fontSize: 30, fontWeight: 800 }}>{x.prediction}</div>
          <div style={{ color: T.muted, fontSize: 13 }}>predicted · why: {x.why}</div>
          {x.last_week && <div style={{ marginTop: 10, fontSize: 13.5 }}>Last week: predicted <b>{x.last_week.predicted}</b>, actual <b>{x.last_week.actual}</b>,
            error <b style={{ color: Math.abs(x.last_week.error) > 2 ? T.amber : T.green }}>{x.last_week.error > 0 ? "+" : ""}{x.last_week.error}</b></div>}
          {x.state?.n ? <div style={{ color: T.faint, fontSize: 12.5, marginTop: 4 }}>Learned from {x.state.n} week(s) of your data; typical miss {x.state.mae}</div> : null}
          <div style={{ marginTop: 10, fontSize: 13.5, color: os.accent }}>{x.recommended}</div>
        </Card>
      ))}
    </div>
  )
}
