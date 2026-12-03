"use client"

import { useEffect, useState } from "react"

export type MetaGoal = {
  value: string
  label: string
  sub: string
  objective: string
}

export const RESTAURANT_GOALS: MetaGoal[] = [
  { value: "reach",      label: "Reach more people",    sub: "Brand awareness",          objective: "OUTCOME_AWARENESS"  },
  { value: "traffic",    label: "Get website visits",   sub: "Send people to your site", objective: "OUTCOME_TRAFFIC"    },
  { value: "engagement", label: "More likes & messages",sub: "Grow your following",      objective: "OUTCOME_ENGAGEMENT" },
  { value: "leads",      label: "Collect leads",        sub: "Customer sign-ups",        objective: "OUTCOME_LEADS"      },
  { value: "sales",      label: "Drive sales & orders", sub: "Boost purchases",          objective: "OUTCOME_SALES"      },
]

export const CONTRACTOR_GOALS: MetaGoal[] = [
  { value: "leads",      label: "Get more leads",          sub: "Quote requests & inquiries", objective: "OUTCOME_LEADS"      },
  { value: "reach",      label: "Reach homeowners nearby", sub: "Brand awareness",            objective: "OUTCOME_AWARENESS"  },
  { value: "traffic",    label: "Get website visits",      sub: "Drive people to your site",  objective: "OUTCOME_TRAFFIC"    },
  { value: "engagement", label: "More calls & messages",   sub: "Direct contact",             objective: "OUTCOME_ENGAGEMENT" },
  { value: "sales",      label: "Promote a service",       sub: "Specific job types",         objective: "OUTCOME_SALES"      },
]

export const GROOMING_GOALS: MetaGoal[] = [
  { value: "reach",      label: "Book more appointments", sub: "Reach pet owners nearby", objective: "OUTCOME_AWARENESS"  },
  { value: "traffic",    label: "Get website visits",     sub: "Online booking page",     objective: "OUTCOME_TRAFFIC"    },
  { value: "leads",      label: "Promote a package",      sub: "Collect sign-ups",        objective: "OUTCOME_LEADS"      },
  { value: "engagement", label: "More messages & calls",  sub: "Direct contact",          objective: "OUTCOME_ENGAGEMENT" },
  { value: "sales",      label: "Seasonal promotion",     sub: "Holiday special offers",  objective: "OUTCOME_SALES"      },
]

export const SPA_GOALS: MetaGoal[] = [
  { value: "reach",      label: "Book more sessions",    sub: "Reach locals seeking wellness", objective: "OUTCOME_AWARENESS"  },
  { value: "traffic",    label: "Get website visits",    sub: "Online booking page",           objective: "OUTCOME_TRAFFIC"    },
  { value: "leads",      label: "Promote a package",     sub: "Collect sign-ups",              objective: "OUTCOME_LEADS"      },
  { value: "engagement", label: "More messages & calls", sub: "Direct contact",                objective: "OUTCOME_ENGAGEMENT" },
  { value: "sales",      label: "Seasonal promotion",    sub: "Gift cards & special offers",   objective: "OUTCOME_SALES"      },
]

export const CLINIC_GOALS: MetaGoal[] = [
  { value: "reach",      label: "Attract new patients",  sub: "Reach locals seeking care",     objective: "OUTCOME_AWARENESS"  },
  { value: "traffic",    label: "Get website visits",    sub: "Online booking page",           objective: "OUTCOME_TRAFFIC"    },
  { value: "leads",      label: "Promote a health plan", sub: "Collect sign-ups",              objective: "OUTCOME_LEADS"      },
  { value: "engagement", label: "More messages & calls", sub: "Direct contact",                objective: "OUTCOME_ENGAGEMENT" },
  { value: "sales",      label: "Seasonal health drive", sub: "Flu shots, health packages",    objective: "OUTCOME_SALES"      },
]

export const LANDSCAPING_GOALS: MetaGoal[] = [
  { value: "reach",      label: "Get more local jobs",    sub: "Reach homeowners nearby",        objective: "OUTCOME_AWARENESS"  },
  { value: "traffic",    label: "Drive website visits",   sub: "Quote request page",             objective: "OUTCOME_TRAFFIC"    },
  { value: "leads",      label: "Collect job leads",      sub: "Lawn care, irrigation, cleanup", objective: "OUTCOME_LEADS"      },
  { value: "engagement", label: "Grow your following",    sub: "Show before/after work",         objective: "OUTCOME_ENGAGEMENT" },
  { value: "sales",      label: "Seasonal promotion",     sub: "Spring cleanup, fall prep",      objective: "OUTCOME_SALES"      },
]

export const GENERIC_GOALS: MetaGoal[] = [
  { value: "reach",      label: "Reach more people",       sub: "Brand awareness in your area",  objective: "OUTCOME_AWARENESS"  },
  { value: "leads",      label: "Get more leads",          sub: "Collect inquiries & sign-ups",  objective: "OUTCOME_LEADS"      },
  { value: "traffic",    label: "Drive website visits",    sub: "Send people to your site",      objective: "OUTCOME_TRAFFIC"    },
  { value: "engagement", label: "More calls & messages",   sub: "Grow your following",           objective: "OUTCOME_ENGAGEMENT" },
  { value: "sales",      label: "Promote a service",       sub: "Boost bookings & purchases",    objective: "OUTCOME_SALES"      },
]

type Props = {
  tenantId: string
  token: string
  goals?: MetaGoal[]
}

export default function MetaAds({ tenantId, token, goals = RESTAURANT_GOALS }: Props) {
  const [status, setStatus] = useState<{ connected: boolean; adAccountId?: string; adAccountName?: string; connectedAt?: string; userName?: string } | null>(null)
  const [campaigns, setCampaigns] = useState<any[]>([])
  const [pages, setPages] = useState<{ id: string; name: string }[]>([])
  const [location, setLocation] = useState<{ zip: string; city: string; lat: number; lng: number } | null>(null)
  const [locZipInput, setLocZipInput] = useState("")
  const [savingLocation, setSavingLocation] = useState(false)
  const [targetRadius, setTargetRadius] = useState(10)
  const [loadingStatus, setLoadingStatus] = useState(true)
  const [loadingCampaigns, setLoadingCampaigns] = useState(false)
  const [activeSubTab, setActiveSubTab] = useState<"campaigns" | "create">("campaigns")
  const [createForm, setCreateForm] = useState({
    goal: goals[0]?.value ?? "reach",
    totalBudget: "50",
    schedule: "7days",
    startDate: "",
    endDate: "",
    message: "",
    pageId: "",
    platform: "instagram",
  })
  const [imageFiles, setImageFiles] = useState<(File | null)[]>([null, null, null, null])
  const [imagePreviews, setImagePreviews] = useState<(string | null)[]>([null, null, null, null])
  const [uploading, setUploading] = useState(false)
  const [creating, setCreating] = useState(false)
  const [deleting, setDeleting] = useState<string | null>(null)
  const [result, setResult] = useState<{ msg: string; ok: boolean } | null>(null)

  const inp: React.CSSProperties = { width: "100%", background: "var(--c-surface)", border: "1px solid var(--c-border)", borderRadius: 10, padding: "10px 14px", color: "var(--c-text)", fontSize: 13, outline: "none", boxSizing: "border-box" }
  const lbl: React.CSSProperties = { fontSize: 11, fontWeight: 700, color: "var(--c-dim)", textTransform: "uppercase", letterSpacing: 0.5, marginBottom: 6, display: "block" }

  function calcDates(schedule: string, startDate: string, endDate: string) {
    const now = new Date()
    if (schedule === "custom") {
      const s = startDate ? new Date(startDate) : now
      const e = endDate ? new Date(endDate) : new Date(now.getTime() + 7 * 86400000)
      return { start: s.toISOString(), end: e.toISOString(), days: Math.max(1, Math.round((e.getTime() - s.getTime()) / 86400000)) }
    }
    const daysMap: Record<string, number> = { "7days": 7, "14days": 14, "month": 30 }
    const days = daysMap[schedule] ?? 7
    return { start: now.toISOString(), end: new Date(now.getTime() + days * 86400000).toISOString(), days }
  }

  function handleImageSelect(index: number, e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0]
    if (!file) return
    setImageFiles(prev => { const n = [...prev]; n[index] = file; return n })
    const reader = new FileReader()
    reader.onload = ev => setImagePreviews(prev => { const n = [...prev]; n[index] = ev.target?.result as string; return n })
    reader.readAsDataURL(file)
  }

  function removeImage(index: number) {
    setImageFiles(prev => { const n = [...prev]; n[index] = null; return n })
    setImagePreviews(prev => { const n = [...prev]; n[index] = null; return n })
  }

  useEffect(() => {
    checkStatus()
    const params = new URLSearchParams(window.location.search)
    if (params.get("connected") === "1") {
      showResult("Meta Ads connected successfully!", true)
      window.history.replaceState({}, "", window.location.pathname)
    }
    if (params.get("error")) {
      showResult(`Connection failed: ${params.get("error")}`, false)
      window.history.replaceState({}, "", window.location.pathname)
    }
  }, [token])

  async function checkStatus() {
    setLoadingStatus(true)
    try {
      const res = await fetch("/api/meta/adaccounts", { headers: { Authorization: `Bearer ${token}` } })
      const data = await res.json()
      setStatus(data)
      if (data.connected) { loadCampaigns(); fetchPages(); fetchLocation() }
    } catch { setStatus({ connected: false }) }
    setLoadingStatus(false)
  }

  async function fetchPages() {
    try {
      const res = await fetch("/api/meta/pages", { headers: { Authorization: `Bearer ${token}` } })
      const data = await res.json()
      const p = data.pages ?? []
      setPages(p)
      if (p.length > 0) setCreateForm(f => ({ ...f, pageId: p[0].id }))
    } catch {}
  }

  async function fetchLocation() {
    try {
      const res = await fetch("/api/tenant/location", { headers: { Authorization: `Bearer ${token}` } })
      const data = await res.json()
      if (data.lat && data.lng) { setLocation(data); setLocZipInput(data.zip ?? "") }
    } catch {}
  }

  async function saveLocation() {
    if (!locZipInput.trim()) return
    setSavingLocation(true)
    try {
      const res = await fetch("/api/tenant/location", {
        method: "POST",
        headers: { "Content-Type": "application/json", Authorization: `Bearer ${token}` },
        body: JSON.stringify({ zip: locZipInput.trim() }),
      })
      const data = await res.json()
      if (data.error) showResult(`Location error: ${data.error}`, false)
      else { setLocation(data); showResult(`Location set to ${data.city}`, true) }
    } catch (e: any) { showResult(e.message, false) }
    setSavingLocation(false)
  }

  async function loadCampaigns() {
    setLoadingCampaigns(true)
    try {
      const res = await fetch("/api/meta/campaigns", { headers: { Authorization: `Bearer ${token}` } })
      const data = await res.json()
      setCampaigns(data.campaigns ?? [])
    } catch {}
    setLoadingCampaigns(false)
  }

  async function createCampaign() {
    setCreating(true)
    try {
      const goal = goals.find(g => g.value === createForm.goal) ?? goals[0]
      const { start, end, days } = calcDates(createForm.schedule, createForm.startDate, createForm.endDate)
      const totalBudget = parseFloat(createForm.totalBudget) || 50
      const fmtDate = (iso: string) => new Date(iso).toLocaleDateString("en-US", { month: "short", day: "numeric" })
      const autoName = `${goal.label} — ${fmtDate(start)} to ${fmtDate(end)}`

      const filesToUpload = imageFiles.filter(Boolean) as File[]
      const imageHashes: string[] = []
      if (filesToUpload.length > 0 && createForm.pageId) {
        setUploading(true)
        for (const file of filesToUpload) {
          const fd = new FormData()
          fd.append("image", file)
          const uploadRes = await fetch("/api/meta/upload-image", {
            method: "POST",
            headers: { Authorization: `Bearer ${token}` },
            body: fd,
          })
          const uploadData = await uploadRes.json()
          if (uploadData.error) { showResult(`Image upload failed: ${uploadData.error}`, false); setCreating(false); setUploading(false); return }
          imageHashes.push(uploadData.hash)
        }
        setUploading(false)
      }

      const body: any = {
        name: autoName,
        objective: goal.objective,
        dailyBudget: totalBudget / days,
        startTime: start,
        stopTime: end,
        status: "ACTIVE",
        radius: targetRadius,
        platform: createForm.platform,
      }
      if (createForm.pageId && (createForm.message.trim() || imageHashes.length > 0)) {
        body.adCreative = { pageId: createForm.pageId, message: createForm.message, imageHashes }
      }

      const res = await fetch("/api/meta/campaigns", {
        method: "POST",
        headers: { "Content-Type": "application/json", Authorization: `Bearer ${token}` },
        body: JSON.stringify(body),
      })
      const data = await res.json()
      if (data.error) showResult(`Error: ${data.error}`, false)
      else {
        showResult(data.has_creative ? "Campaign launched with ad!" : "Campaign launched — add an image to serve ads", true)
        setCreateForm(f => ({ ...f, message: "", totalBudget: "50", schedule: "7days" }))
        setImageFiles([null, null, null, null]); setImagePreviews([null, null, null, null])
        setActiveSubTab("campaigns")
        loadCampaigns()
      }
    } catch (e: any) { showResult(e.message, false) }
    setCreating(false)
  }

  async function deleteCampaign(campaignId: string) {
    setDeleting(campaignId)
    try {
      const res = await fetch("/api/meta/campaigns", {
        method: "DELETE",
        headers: { "Content-Type": "application/json", Authorization: `Bearer ${token}` },
        body: JSON.stringify({ campaignId }),
      })
      const data = await res.json()
      if (data.error) showResult(`Error: ${data.error}`, false)
      else { setCampaigns(p => p.filter(c => c.id !== campaignId)); showResult("Campaign deleted", true) }
    } catch (e: any) { showResult(e.message, false) }
    setDeleting(null)
  }

  function showResult(msg: string, ok: boolean) {
    setResult({ msg, ok })
    setTimeout(() => setResult(null), 4000)
  }

  async function connectMeta() {
    try {
      const res = await fetch("/api/meta/connect", {
        method: "POST",
        headers: { "Content-Type": "application/json", Authorization: `Bearer ${token}` },
      })
      const data = await res.json()
      if (data.url) window.location.href = data.url
      else showResult("Failed to start Meta connection", false)
    } catch {
      showResult("Failed to start Meta connection", false)
    }
  }

  const connected = status?.connected ?? false

  if (loadingStatus) return (
    <div style={{ padding: "60px 0", textAlign: "center", color: "var(--c-dim)", fontSize: 13 }}>Checking Meta connection...</div>
  )

  return (
    <div>
      {result && (
        <div style={{ position: "fixed", top: 24, left: "50%", transform: "translateX(-50%)", background: result.ok ? "#0d1f0d" : "#1f0d0d", border: `1px solid ${result.ok ? "#1a4a1a" : "#4a1a1a"}`, borderRadius: 12, padding: "12px 22px", color: result.ok ? "#4ade80" : "#f87171", fontSize: 13, fontWeight: 700, zIndex: 999, whiteSpace: "nowrap" }}>
          {result.msg}
        </div>
      )}

      <div style={{ display: "flex", justifyContent: "space-between", alignItems: "flex-start", marginBottom: 20 }}>
        <div>
          <div style={{ fontSize: 15, fontWeight: 800, color: "var(--c-text)", marginBottom: 4 }}>Meta Ads Manager</div>
          <div style={{ fontSize: 12, color: "var(--c-dim)" }}>Grow your business with Facebook & Instagram ads</div>
        </div>
        {connected ? (
          <div style={{ display: "flex", alignItems: "center", gap: 8, background: "#1a3a1a", border: "1px solid #2d6a2d", borderRadius: 10, padding: "8px 14px" }}>
            <div style={{ width: 8, height: 8, borderRadius: "50%", background: "#4ade80" }} />
            <span style={{ fontSize: 12, fontWeight: 700, color: "#4ade80" }}>Connected</span>
          </div>
        ) : (
          <button onClick={connectMeta} style={{ background: "#1877f2", border: "none", borderRadius: 10, padding: "10px 18px", color: "#fff", fontSize: 13, fontWeight: 700, cursor: "pointer", display: "flex", alignItems: "center", gap: 8 }}>
            <span style={{ fontSize: 16 }}>f</span> Connect with Facebook
          </button>
        )}
      </div>

      {!connected && (
        <div style={{ background: "var(--c-surface)", border: "1px solid var(--c-border)", borderRadius: 20, padding: 32, textAlign: "center" }}>
          <div style={{ width: 64, height: 64, background: "#1877f218", border: "1px solid #1877f244", borderRadius: 20, display: "flex", alignItems: "center", justifyContent: "center", margin: "0 auto 16px", fontSize: 28, fontWeight: 900, color: "#1877f2" }}>f</div>
          <div style={{ fontSize: 16, fontWeight: 800, color: "var(--c-text)", marginBottom: 8 }}>Connect Your Facebook Account</div>
          <div style={{ fontSize: 13, color: "var(--c-dim)", lineHeight: 1.7, maxWidth: 360, margin: "0 auto 24px" }}>
            Log in with your existing Facebook account. Set a budget and schedule — we handle launching the ads automatically.
          </div>
          <div style={{ display: "grid", gridTemplateColumns: "repeat(3, 1fr)", gap: 12, maxWidth: 420, margin: "0 auto 28px" }}>
            {[["Set Your Budget", "Pick $25, $50, $100 — we calculate daily spend"], ["Choose a Schedule", "This week, next 2 weeks, or custom dates"], ["We Launch It", "Campaign goes live on Facebook & Instagram"]].map(([title, desc]) => (
              <div key={title} style={{ background: "var(--c-raised)", borderRadius: 14, padding: "14px 12px", textAlign: "center" }}>
                <div style={{ fontSize: 12, fontWeight: 700, color: "var(--c-text)", marginBottom: 4 }}>{title}</div>
                <div style={{ fontSize: 10, color: "var(--c-faint)", lineHeight: 1.5 }}>{desc}</div>
              </div>
            ))}
          </div>
          <button onClick={connectMeta} style={{ display: "inline-flex", alignItems: "center", gap: 10, background: "#1877f2", border: "none", borderRadius: 12, padding: "14px 28px", color: "#fff", fontSize: 14, fontWeight: 800, cursor: "pointer" }}>
            <span style={{ fontSize: 18, fontWeight: 900 }}>f</span> Connect with Facebook
          </button>
        </div>
      )}

      {connected && (
        <>
          {/* Account info */}
          <div style={{ background: "var(--c-surface)", border: "1px solid #1877f244", borderRadius: 16, padding: "14px 18px", marginBottom: 12, display: "flex", alignItems: "center", gap: 14 }}>
            <div style={{ width: 40, height: 40, background: "#1877f218", borderRadius: 10, display: "flex", alignItems: "center", justifyContent: "center", fontSize: 18, fontWeight: 900, color: "#1877f2", flexShrink: 0 }}>f</div>
            <div style={{ flex: 1 }}>
              <div style={{ fontSize: 13, fontWeight: 700, color: "var(--c-text)" }}>{status?.userName ?? "Facebook User"}</div>
              <div style={{ fontSize: 11, color: "var(--c-dim)" }}>{status?.adAccountName ?? status?.adAccountId ?? "No ad account found"}</div>
            </div>
            <button onClick={connectMeta} style={{ background: "var(--c-raised)", border: "1px solid var(--c-border)", borderRadius: 8, padding: "7px 14px", color: "var(--c-dim)", fontSize: 12, fontWeight: 600, cursor: "pointer" }}>Reconnect</button>
          </div>

          {/* No ad account warning */}
          {!status?.adAccountId && (
            <div style={{ background: "#1a1200", border: "1px solid #f59e0b44", borderRadius: 12, padding: "14px 16px", marginBottom: 16, display: "flex", alignItems: "flex-start", gap: 12 }}>
              <div style={{ fontSize: 18, flexShrink: 0 }}></div>
              <div style={{ flex: 1 }}>
                <div style={{ fontSize: 13, fontWeight: 700, color: "#f59e0b", marginBottom: 4 }}>No Facebook Ad Account found</div>
                <div style={{ fontSize: 12, color: "#888", lineHeight: 1.6, marginBottom: 10 }}>You need a Facebook Ad Account to run ads. It's free to create — just add a payment method.</div>
                <div style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
                  <a href="https://www.facebook.com/adsmanager/manage" target="_blank" rel="noreferrer"
                    style={{ padding: "7px 14px", borderRadius: 8, background: "#1877f2", color: "#fff", fontSize: 12, fontWeight: 700, textDecoration: "none" }}>
                    Set up Facebook Ads Manager →
                  </a>
                  <button onClick={connectMeta}
                    style={{ padding: "7px 14px", borderRadius: 8, background: "var(--c-raised)", border: "1px solid var(--c-border)", color: "var(--c-dim)", fontSize: 12, fontWeight: 600, cursor: "pointer" }}>
                    Reconnect after setup
                  </button>
                </div>
              </div>
            </div>
          )}

          {/* Business location */}
          <div style={{ background: "var(--c-surface)", border: `1px solid ${location ? "#50c8a044" : "var(--c-border)"}`, borderRadius: 14, padding: "14px 18px", marginBottom: 16 }}>
            <div style={{ display: "flex", alignItems: "center", gap: 10 }}>
              <div style={{ width: 8, height: 8, borderRadius: "50%", background: location ? "#50c8a0" : "#f59e0b", flexShrink: 0 }} />
              <div style={{ flex: 1 }}>
                {location ? (
                  <div>
                    <div style={{ fontSize: 12, fontWeight: 700, color: "#50c8a0", marginBottom: 2 }}>Business location set</div>
                    <div style={{ fontSize: 11, color: "var(--c-dim)" }}>{location.city} · all campaigns target this area</div>
                  </div>
                ) : (
                  <div style={{ fontSize: 12, fontWeight: 700, color: "#f59e0b" }}>Set your business location to enable local targeting</div>
                )}
              </div>
              {location ? (
                <button onClick={() => setLocation(null)} style={{ background: "transparent", border: "1px solid var(--c-border)", borderRadius: 7, padding: "5px 12px", color: "var(--c-faint)", fontSize: 11, cursor: "pointer" }}>Change</button>
              ) : (
                <div style={{ display: "flex", gap: 8, alignItems: "center" }}>
                  <input value={locZipInput} onChange={e => setLocZipInput(e.target.value)}
                    onKeyDown={e => e.key === "Enter" && saveLocation()}
                    placeholder="ZIP code" maxLength={5}
                    style={{ ...inp, width: 100, padding: "7px 10px" }} />
                  <button onClick={saveLocation} disabled={savingLocation || !locZipInput.trim()}
                    style={{ background: "#50c8a0", border: "none", borderRadius: 8, padding: "7px 14px", color: "#000", fontSize: 12, fontWeight: 800, cursor: "pointer", opacity: savingLocation ? 0.6 : 1, whiteSpace: "nowrap" }}>
                    {savingLocation ? "Saving..." : "Save"}
                  </button>
                </div>
              )}
            </div>
          </div>

          {/* Sub-tabs */}
          <div style={{ display: "flex", gap: 4, background: "var(--c-bg)", border: "1px solid var(--c-subtle)", borderRadius: 10, padding: 4, marginBottom: 20 }}>
            {([["campaigns", "My Campaigns"], ["create", "Launch New Campaign"]] as const).map(([key, label]) => (
              <button key={key} onClick={() => setActiveSubTab(key)} style={{ flex: 1, padding: "9px 6px", borderRadius: 7, border: "none", cursor: "pointer", fontSize: 12, fontWeight: 700, background: activeSubTab === key ? "#1877f2" : "transparent", color: activeSubTab === key ? "#fff" : "var(--c-faint)" }}>
                {label}
              </button>
            ))}
          </div>

          {/* Campaigns list */}
          {activeSubTab === "campaigns" && (
            <div>
              <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: 14 }}>
                <div style={{ fontSize: 13, fontWeight: 700, color: "var(--c-text)" }}>{campaigns.length} campaign{campaigns.length !== 1 ? "s" : ""}</div>
                <button onClick={loadCampaigns} disabled={loadingCampaigns} style={{ background: "transparent", border: "1px solid var(--c-border)", borderRadius: 8, padding: "6px 14px", color: "var(--c-dim)", fontSize: 12, cursor: "pointer" }}>
                  {loadingCampaigns ? "Refreshing..." : "Refresh"}
                </button>
              </div>
              {loadingCampaigns ? (
                <div style={{ padding: "40px 0", textAlign: "center", color: "var(--c-dim)", fontSize: 13 }}>Loading campaigns...</div>
              ) : campaigns.length === 0 ? (
                <div style={{ background: "var(--c-surface)", border: "1px solid var(--c-subtle)", borderRadius: 16, padding: 40, textAlign: "center" }}>
                  <div style={{ fontSize: 14, fontWeight: 700, color: "var(--c-text)", marginBottom: 8 }}>No campaigns yet</div>
                  <div style={{ fontSize: 12, color: "var(--c-faint)", marginBottom: 20 }}>Launch your first campaign to start reaching customers on Facebook & Instagram</div>
                  <button onClick={() => setActiveSubTab("create")} style={{ background: "#1877f2", border: "none", borderRadius: 10, padding: "11px 24px", color: "#fff", fontSize: 13, fontWeight: 700, cursor: "pointer" }}>Launch Campaign</button>
                </div>
              ) : (
                <div style={{ display: "flex", flexDirection: "column", gap: 12 }}>
                  {campaigns.map(c => {
                    const ins = c.insights?.data?.[0]
                    const spend = ins ? `$${parseFloat(ins.spend || "0").toFixed(2)}` : "—"
                    const impressions = ins ? (ins.impressions > 999 ? `${(ins.impressions / 1000).toFixed(1)}k` : ins.impressions) : "—"
                    const clicks = ins?.clicks ?? "—"
                    const reach = ins ? (ins.reach > 999 ? `${(ins.reach / 1000).toFixed(1)}k` : ins.reach) : "—"
                    const budget = c.daily_budget ? `$${(c.daily_budget / 100).toFixed(0)}/day` : c.lifetime_budget ? `$${(c.lifetime_budget / 100).toFixed(0)} total` : "—"
                    const statusColor = c.status === "ACTIVE" ? "#4ade80" : c.status === "PAUSED" ? "#f59e0b" : "var(--c-faint)"
                    return (
                      <div key={c.id} style={{ background: "var(--c-surface)", border: "1px solid var(--c-subtle)", borderRadius: 16, padding: 16 }}>
                        <div style={{ display: "flex", justifyContent: "space-between", alignItems: "flex-start", marginBottom: 12 }}>
                          <div style={{ flex: 1, minWidth: 0 }}>
                            <div style={{ fontSize: 14, fontWeight: 800, color: "var(--c-text)", marginBottom: 6, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>{c.name}</div>
                            <div style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
                              <span style={{ fontSize: 10, fontWeight: 700, color: statusColor, background: statusColor + "18", borderRadius: 5, padding: "2px 8px" }}>{c.status}</span>
                              <span style={{ fontSize: 10, color: "var(--c-faint)" }}>{c.objective?.replace("OUTCOME_", "")}</span>
                              <span style={{ fontSize: 10, color: "var(--c-faint)" }}>{budget}</span>
                            </div>
                          </div>
                          <button onClick={() => deleteCampaign(c.id)} disabled={deleting === c.id} style={{ background: "transparent", border: "none", color: "var(--c-faint)", fontSize: 18, cursor: "pointer", flexShrink: 0, lineHeight: 1, padding: "0 4px" }}>
                            {deleting === c.id ? "..." : "×"}
                          </button>
                        </div>
                        <div style={{ display: "grid", gridTemplateColumns: "repeat(4, 1fr)", gap: 8 }}>
                          {[["Spend", spend], ["Impressions", impressions], ["Clicks", String(clicks)], ["Reach", reach]].map(([label, value]) => (
                            <div key={label} style={{ background: "var(--c-raised)", borderRadius: 8, padding: "8px 6px", textAlign: "center" }}>
                              <div style={{ fontSize: 14, fontWeight: 800, color: "var(--c-text)" }}>{value}</div>
                              <div style={{ fontSize: 9, color: "var(--c-faint)", textTransform: "uppercase", fontWeight: 600 }}>{label}</div>
                            </div>
                          ))}
                        </div>
                      </div>
                    )
                  })}
                </div>
              )}
            </div>
          )}

          {/* Create form */}
          {activeSubTab === "create" && (
            <div style={{ display: "flex", flexDirection: "column", gap: 12 }}>

              {/* Step 1 — Goal */}
              <div style={{ background: "var(--c-surface)", border: "1px solid var(--c-subtle)", borderRadius: 16, padding: 20 }}>
                <div style={{ fontSize: 10, fontWeight: 800, color: "var(--c-faint)", textTransform: "uppercase", letterSpacing: 1, marginBottom: 12 }}>1. Goal</div>
                <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 8 }}>
                  {goals.map(g => (
                    <button key={g.value} onClick={() => setCreateForm(f => ({ ...f, goal: g.value }))}
                      style={{ background: createForm.goal === g.value ? "#1877f218" : "var(--c-raised)", border: `1.5px solid ${createForm.goal === g.value ? "#1877f2" : "var(--c-border)"}`, borderRadius: 10, padding: "10px 14px", textAlign: "left", cursor: "pointer" }}>
                      <div style={{ fontSize: 12, fontWeight: 700, color: createForm.goal === g.value ? "#5b9ef8" : "var(--c-text)", marginBottom: 2 }}>{g.label}</div>
                      <div style={{ fontSize: 10, color: "var(--c-faint)" }}>{g.sub}</div>
                    </button>
                  ))}
                </div>
              </div>

              {/* Step 2 — Platform */}
              <div style={{ background: "var(--c-surface)", border: "1px solid var(--c-subtle)", borderRadius: 16, padding: 20 }}>
                <div style={{ fontSize: 10, fontWeight: 800, color: "var(--c-faint)", textTransform: "uppercase", letterSpacing: 1, marginBottom: 12 }}>2. Platform</div>
                <div style={{ display: "grid", gridTemplateColumns: "repeat(3, 1fr)", gap: 8 }}>
                  {([["instagram", "Instagram"], ["facebook", "Facebook"], ["both", "Both"]] as [string, string][]).map(([v, l]) => (
                    <button key={v} onClick={() => setCreateForm(f => ({ ...f, platform: v }))}
                      style={{ background: createForm.platform === v ? (v === "instagram" ? "#e1306c18" : v === "facebook" ? "#1877f218" : "#50c8a018") : "var(--c-raised)", border: `1.5px solid ${createForm.platform === v ? (v === "instagram" ? "#e1306c" : v === "facebook" ? "#1877f2" : "#50c8a0") : "var(--c-border)"}`, borderRadius: 10, padding: "12px 8px", cursor: "pointer", textAlign: "center" }}>
                      <div style={{ fontSize: 12, fontWeight: 700, color: createForm.platform === v ? (v === "instagram" ? "#e1306c" : v === "facebook" ? "#5b9ef8" : "#50c8a0") : "var(--c-dim)" }}>{l}</div>
                    </button>
                  ))}
                </div>
              </div>

              {/* Step 3 — Budget & Schedule */}
              <div style={{ background: "var(--c-surface)", border: "1px solid var(--c-subtle)", borderRadius: 16, padding: 20 }}>
                <div style={{ fontSize: 10, fontWeight: 800, color: "var(--c-faint)", textTransform: "uppercase", letterSpacing: 1, marginBottom: 12 }}>3. Budget & Schedule</div>
                <div style={{ marginBottom: 18 }}>
                  <label style={lbl}>Total Budget</label>
                  <div style={{ display: "flex", alignItems: "center", gap: 10 }}>
                    <div style={{ position: "relative", flex: 1 }}>
                      <span style={{ position: "absolute", left: 14, top: "50%", transform: "translateY(-50%)", color: "var(--c-dim)", fontSize: 14, fontWeight: 700 }}>$</span>
                      <input type="number" min="5" value={createForm.totalBudget} onChange={e => setCreateForm(f => ({ ...f, totalBudget: e.target.value }))} style={{ ...inp, paddingLeft: 28 }} />
                    </div>
                    <div style={{ display: "flex", gap: 6 }}>
                      {["25", "50", "100", "200"].map(v => (
                        <button key={v} onClick={() => setCreateForm(f => ({ ...f, totalBudget: v }))}
                          style={{ background: createForm.totalBudget === v ? "#1877f2" : "var(--c-raised)", border: `1px solid ${createForm.totalBudget === v ? "#1877f2" : "var(--c-border)"}`, borderRadius: 8, padding: "8px 10px", color: createForm.totalBudget === v ? "#fff" : "var(--c-dim)", fontSize: 12, fontWeight: 700, cursor: "pointer" }}>
                          ${v}
                        </button>
                      ))}
                    </div>
                  </div>
                </div>
                <div style={{ marginBottom: createForm.schedule === "custom" ? 12 : 0 }}>
                  <label style={lbl}>Run for how long?</label>
                  <div style={{ display: "grid", gridTemplateColumns: "repeat(4, 1fr)", gap: 8 }}>
                    {([["7days", "1 week"], ["14days", "2 weeks"], ["month", "1 month"], ["custom", "Custom"]] as [string, string][]).map(([v, l]) => (
                      <button key={v} onClick={() => setCreateForm(f => ({ ...f, schedule: v }))}
                        style={{ background: createForm.schedule === v ? "#1877f218" : "var(--c-raised)", border: `1.5px solid ${createForm.schedule === v ? "#1877f2" : "var(--c-border)"}`, borderRadius: 9, padding: "10px 0", color: createForm.schedule === v ? "#5b9ef8" : "var(--c-dim)", fontSize: 12, fontWeight: 700, cursor: "pointer" }}>
                        {l}
                      </button>
                    ))}
                  </div>
                </div>
                {createForm.schedule === "custom" && (
                  <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 10, marginTop: 12 }}>
                    <div>
                      <label style={lbl}>Start date</label>
                      <input type="date" value={createForm.startDate} onChange={e => setCreateForm(f => ({ ...f, startDate: e.target.value }))} style={inp} />
                    </div>
                    <div>
                      <label style={lbl}>End date</label>
                      <input type="date" value={createForm.endDate} onChange={e => setCreateForm(f => ({ ...f, endDate: e.target.value }))} style={inp} />
                    </div>
                  </div>
                )}
                {createForm.totalBudget && (
                  <div style={{ background: "#1877f210", border: "1px solid #1877f230", borderRadius: 10, padding: "10px 14px", marginTop: 14, fontSize: 12, color: "#5b9ef8" }}>
                    {(() => {
                      const { days } = calcDates(createForm.schedule, createForm.startDate, createForm.endDate)
                      const daily = (parseFloat(createForm.totalBudget) / days).toFixed(2)
                      return `$${daily}/day × ${days} days = $${parseFloat(createForm.totalBudget).toFixed(0)} total budget`
                    })()}
                  </div>
                )}
              </div>

              {/* Step 4 — Post (up to 4 images) */}
              <div style={{ background: "var(--c-surface)", border: "1px solid var(--c-subtle)", borderRadius: 16, padding: 20 }}>
                <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: 4 }}>
                  <div style={{ fontSize: 10, fontWeight: 800, color: "var(--c-faint)", textTransform: "uppercase", letterSpacing: 1 }}>4. Post</div>
                  <div style={{ fontSize: 10, color: "var(--c-faint)" }}>
                    {(() => { const n = imageFiles.filter(Boolean).length; return n >= 2 ? `${n} images — carousel ad` : n === 1 ? "1 image — single ad" : "add up to 4 images" })()}
                  </div>
                </div>
                <div style={{ fontSize: 11, color: "var(--c-faint)", marginBottom: 16 }}>Upload up to 4 images. 2 or more become a carousel ad your audience can swipe through.</div>

                {/* 2×2 image grid */}
                <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 10, marginBottom: 18 }}>
                  {[0, 1, 2, 3].map(i => (
                    <div key={i} style={{ position: "relative", aspectRatio: "1", borderRadius: 10, overflow: "hidden", border: imagePreviews[i] ? "1px solid var(--c-border)" : "2px dashed var(--c-border)" }}>
                      {imagePreviews[i] ? (
                        <>
                          <img src={imagePreviews[i]!} alt={`Ad image ${i + 1}`} style={{ width: "100%", height: "100%", objectFit: "cover", display: "block" }} />
                          <button onClick={() => removeImage(i)}
                            style={{ position: "absolute", top: 6, right: 6, background: "rgba(0,0,0,0.75)", border: "none", borderRadius: 5, padding: "3px 8px", color: "#fff", fontSize: 10, fontWeight: 700, cursor: "pointer" }}>
                            Remove
                          </button>
                          <div style={{ position: "absolute", bottom: 6, left: 6, background: "rgba(0,0,0,0.6)", borderRadius: 4, padding: "2px 7px", fontSize: 10, color: "#fff", fontWeight: 700 }}>Post {i + 1}</div>
                        </>
                      ) : (
                        <label style={{ display: "flex", flexDirection: "column", alignItems: "center", justifyContent: "center", height: "100%", cursor: "pointer", gap: 4 }}>
                          <input type="file" accept="image/jpeg,image/png,image/jpg" onChange={e => handleImageSelect(i, e)} style={{ display: "none" }} />
                          <div style={{ fontSize: 20, color: "var(--c-faint)", lineHeight: 1 }}>+</div>
                          <div style={{ fontSize: 10, color: "var(--c-faint)", fontWeight: 600 }}>Post {i + 1}</div>
                        </label>
                      )}
                    </div>
                  ))}
                </div>

                {/* Caption */}
                <div style={{ marginBottom: pages.length > 0 ? 16 : 0 }}>
                  <label style={lbl}>Caption <span style={{ color: "var(--c-faint)", fontWeight: 400, textTransform: "none" }}>(optional)</span></label>
                  <textarea value={createForm.message} onChange={e => setCreateForm(f => ({ ...f, message: e.target.value }))}
                    placeholder="e.g. Book this week and get 10% off!" rows={3}
                    style={{ ...inp, resize: "vertical" }} />
                </div>

                {/* Page selector */}
                {pages.length > 0 && (
                  <div>
                    <label style={lbl}>Facebook Page</label>
                    <select value={createForm.pageId} onChange={e => setCreateForm(f => ({ ...f, pageId: e.target.value }))} style={inp}>
                      {pages.map(p => <option key={p.id} value={p.id}>{p.name}</option>)}
                    </select>
                  </div>
                )}
              </div>

              {/* Step 5 — Target Radius */}
              <div style={{ background: "var(--c-surface)", border: "1px solid var(--c-subtle)", borderRadius: 16, padding: 20 }}>
                <div style={{ fontSize: 10, fontWeight: 800, color: "var(--c-faint)", textTransform: "uppercase", letterSpacing: 1, marginBottom: 12 }}>5. Target Radius</div>
                <div style={{ fontSize: 11, color: "var(--c-faint)", marginBottom: 12 }}>
                  {location ? `Reaching customers within ${targetRadius} miles of ${location.city}` : <span style={{ color: "#f59e0b" }}>Set your business location above to enable local targeting</span>}
                </div>
                <div style={{ display: "grid", gridTemplateColumns: "repeat(5, 1fr)", gap: 8 }}>
                  {[5, 10, 15, 20, 25].map(r => (
                    <button key={r} onClick={() => setTargetRadius(r)}
                      style={{ background: targetRadius === r ? "#50c8a018" : "var(--c-raised)", border: `1.5px solid ${targetRadius === r ? "#50c8a0" : "var(--c-border)"}`, borderRadius: 9, padding: "10px 0", color: targetRadius === r ? "#50c8a0" : "var(--c-dim)", fontSize: 13, fontWeight: 700, cursor: "pointer" }}>
                      {r} mi
                    </button>
                  ))}
                </div>
              </div>

              {/* Launch */}
              <div style={{ display: "flex", gap: 10 }}>
                <button onClick={createCampaign} disabled={creating || uploading || !location}
                  style={{ flex: 1, background: (creating || uploading || !location) ? "var(--c-raised)" : "#1877f2", border: "none", borderRadius: 10, padding: "14px 0", color: (creating || uploading || !location) ? "var(--c-faint)" : "#fff", fontSize: 14, fontWeight: 800, cursor: (creating || uploading || !location) ? "not-allowed" : "pointer" }}>
                  {uploading ? "Uploading images..." : creating ? "Launching..." : !location ? "Set location to launch" : "Launch Campaign"}
                </button>
                <button onClick={() => setActiveSubTab("campaigns")} style={{ background: "transparent", border: "1px solid var(--c-border)", borderRadius: 10, padding: "14px 20px", color: "var(--c-dim)", fontSize: 13, cursor: "pointer" }}>
                  Cancel
                </button>
              </div>
            </div>
          )}
        </>
      )}
    </div>
  )
}
