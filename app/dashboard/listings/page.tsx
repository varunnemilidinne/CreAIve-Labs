"use client"

import { useEffect, useState } from "react"
import { supabase } from "@/lib/supabase"

type LayerStatus = {
  business: { name: string; phone: string; address: string; website: string }
  layers: {
    gbp: { connected: boolean; hasLocation: boolean }
    synup: { configured: boolean; synced: boolean; syncedAt: string | null }
    aggregators: { configured: boolean; submitted: boolean; submittedAt: string | null; status: string | null }
  }
}

type Directory = { name: string; status: string; url: string | null }

const LAYER_COLORS = { 1: "#e05555", 2: "#4a9edd", 3: "#50c8a0" }

function StatusBadge({ status }: { status: "live" | "synced" | "pending" | "not_configured" | "error" | string }) {
  const map: Record<string, { bg: string; color: string; label: string }> = {
    live:           { bg: "#50c8a015", color: "#50c8a0", label: "LIVE" },
    synced:         { bg: "#50c8a015", color: "#50c8a0", label: "SYNCED" },
    submitted:      { bg: "#4a9edd15", color: "#4a9edd", label: "SUBMITTED" },
    pending:        { bg: "#f59e0b15", color: "#f59e0b", label: "PENDING" },
    not_configured: { bg: "#33333320", color: "#444",    label: "NOT SET UP" },
    error:          { bg: "#e0555520", color: "#e05555", label: "ERROR" },
  }
  const s = map[status] ?? map.pending
  return (
    <span style={{ background: s.bg, color: s.color, border: `1px solid ${s.color}33`, borderRadius: 6, padding: "2px 8px", fontSize: 10, fontWeight: 800, letterSpacing: 0.5 }}>
      {s.label}
    </span>
  )
}

function Card({ children, style }: { children: React.ReactNode; style?: React.CSSProperties }) {
  return (
    <div style={{ background: "#080808", border: "1px solid #111", borderRadius: 14, padding: "20px 22px", ...style }}>
      {children}
    </div>
  )
}

export default function ListingsPage() {
  const [token, setToken] = useState<string | null>(null)
  const [status, setStatus] = useState<LayerStatus | null>(null)
  const [gbpData, setGbpData] = useState<any>(null)
  const [synupDirs, setSynupDirs] = useState<Directory[]>([])
  const [loading, setLoading] = useState(true)
  const [syncing, setSyncing] = useState(false)
  const [submitting, setSubmitting] = useState(false)
  const [generating, setGenerating] = useState(false)
  const [aiContent, setAiContent] = useState<any>(null)
  const [editForm, setEditForm] = useState({ name: "", phone: "", address: "", website: "" })
  const [saving, setSaving] = useState(false)
  const [notice, setNotice] = useState("")
  const [activeTab, setActiveTab] = useState<"overview" | "directories" | "content">("overview")

  useEffect(() => {
    supabase.auth.getSession().then(({ data: { session } }) => {
      if (session?.access_token) {
        setToken(session.access_token)
        loadAll(session.access_token)
      }
    })
    // Handle OAuth return params
    const params = new URLSearchParams(window.location.search)
    if (params.get("gbp") === "1") setNotice("Google Business Profile connected.")
    if (params.get("error")) setNotice("Connection failed. Please try again.")
  }, [])

  async function loadAll(t: string) {
    setLoading(true)
    const headers = { Authorization: `Bearer ${t}` }
    const [statusRes, gbpRes, synupRes] = await Promise.all([
      fetch("/api/listings/status", { headers }).then(r => r.json()),
      fetch("/api/listings/gbp", { headers }).then(r => r.json()),
      fetch("/api/listings/synup", { headers }).then(r => r.json()),
    ])
    setStatus(statusRes)
    setGbpData(gbpRes)
    setSynupDirs(synupRes.directories ?? [])
    setEditForm({
      name: statusRes.business?.name ?? "",
      phone: statusRes.business?.phone ?? "",
      address: statusRes.business?.address ?? "",
      website: statusRes.business?.website ?? "",
    })
    setLoading(false)
  }

  async function saveBusinessInfo() {
    if (!token) return
    setSaving(true)
    await fetch("/api/listings/gbp", {
      method: "PATCH",
      headers: { Authorization: `Bearer ${token}`, "Content-Type": "application/json" },
      body: JSON.stringify({ title: editForm.name, phone: editForm.phone, website: editForm.website }),
    })
    setNotice("Business info updated and pushed to Google Business Profile.")
    setSaving(false)
  }

  async function syncToDirectories() {
    if (!token) return
    setSyncing(true)
    const res = await fetch("/api/listings/synup", {
      method: "POST",
      headers: { Authorization: `Bearer ${token}`, "Content-Type": "application/json" },
    })
    const data = await res.json()
    if (data.error) { setNotice(data.error); setSyncing(false); return }
    setNotice(`Synced to ${data.directoriesTargeted ?? "50"}+ directories.`)
    await loadAll(token)
    setSyncing(false)
  }

  async function submitAggregators() {
    if (!token) return
    setSubmitting(true)
    const res = await fetch("/api/listings/aggregators", {
      method: "POST",
      headers: { Authorization: `Bearer ${token}`, "Content-Type": "application/json" },
    })
    const data = await res.json()
    if (data.error) { setNotice(data.error); setSubmitting(false); return }
    setNotice("Submitted to all 4 data aggregators. Will propagate to 300+ directories over 3–6 months.")
    await loadAll(token)
    setSubmitting(false)
  }

  async function generateContent() {
    if (!token || !status) return
    setGenerating(true)
    const res = await fetch("/api/listings/generate", {
      method: "POST",
      headers: { Authorization: `Bearer ${token}`, "Content-Type": "application/json" },
      body: JSON.stringify({
        tenantId: "",
        businessName: editForm.name,
        phone: editForm.phone,
        address: editForm.address,
        website: editForm.website,
        businessType: "restaurant",
      }),
    })
    const data = await res.json()
    setAiContent(data)
    setActiveTab("content")
    setGenerating(false)
  }

  if (loading) return (
    <div style={{ padding: 40, color: "#333", fontSize: 14, fontFamily: "system-ui, sans-serif" }}>Loading listings...</div>
  )

  const s = status?.layers
  const overallScore = (() => {
    let score = 0
    if (s?.gbp.connected) score += 40
    if (s?.synup.synced) score += 40
    if (s?.aggregators.submitted) score += 20
    return score
  })()

  return (
    <div style={{ minHeight: "100vh", background: "var(--c-bg, #030303)", color: "#fff", fontFamily: "system-ui, sans-serif", padding: "32px 24px" }}>
      <div style={{ maxWidth: 900, margin: "0 auto" }}>

        {/* Header */}
        <div style={{ marginBottom: 32 }}>
          <div style={{ display: "flex", justifyContent: "space-between", alignItems: "flex-start", gap: 16, flexWrap: "wrap" }}>
            <div>
              <h1 style={{ fontSize: 22, fontWeight: 900, marginBottom: 4 }}>Listings Manager</h1>
              <p style={{ color: "#444", fontSize: 14 }}>One place to manage your business info across Google, Apple Maps, Yelp, Bing, and 300+ directories.</p>
            </div>
            <div style={{ textAlign: "center", background: "#0a0a0a", border: "1px solid #111", borderRadius: 12, padding: "12px 20px", minWidth: 100 }}>
              <div style={{ fontSize: 28, fontWeight: 900, color: overallScore === 100 ? "#50c8a0" : overallScore >= 40 ? "#f59e0b" : "#e05555" }}>{overallScore}%</div>
              <div style={{ fontSize: 11, color: "#333", fontWeight: 700 }}>COVERAGE</div>
            </div>
          </div>

          {notice && (
            <div style={{ background: "#50c8a015", border: "1px solid #50c8a033", borderRadius: 10, padding: "10px 14px", fontSize: 13, color: "#50c8a0", marginTop: 16 }}>
              {notice}
              <button onClick={() => setNotice("")} style={{ float: "right", background: "none", border: "none", color: "#50c8a0", cursor: "pointer", fontSize: 16, lineHeight: 1 }}>×</button>
            </div>
          )}
        </div>

        {/* Tabs */}
        <div style={{ display: "flex", gap: 4, marginBottom: 24, borderBottom: "1px solid #111", paddingBottom: 0 }}>
          {(["overview", "directories", "content"] as const).map(tab => (
            <button key={tab} onClick={() => setActiveTab(tab)}
              style={{ padding: "8px 16px", background: "none", border: "none", borderBottom: `2px solid ${activeTab === tab ? "#e05555" : "transparent"}`, color: activeTab === tab ? "#fff" : "#444", fontWeight: 700, fontSize: 13, cursor: "pointer", textTransform: "capitalize", transition: "all 0.15s" }}>
              {tab}
            </button>
          ))}
        </div>

        {/*  OVERVIEW TAB  */}
        {activeTab === "overview" && (
          <div style={{ display: "flex", flexDirection: "column", gap: 16 }}>

            {/* Business Info */}
            <Card>
              <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: 16 }}>
                <h2 style={{ fontSize: 15, fontWeight: 800 }}>Business Information</h2>
                <span style={{ fontSize: 12, color: "#333" }}>Single edit → synced everywhere</span>
              </div>
              <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(200px, 1fr))", gap: 12 }}>
                {[
                  { label: "Business Name", key: "name", placeholder: "Your Business Name" },
                  { label: "Phone", key: "phone", placeholder: "+1 (555) 000-0000" },
                  { label: "Address", key: "address", placeholder: "123 Main St, City, ST 12345" },
                  { label: "Website", key: "website", placeholder: "https://yourbusiness.com" },
                ].map(field => (
                  <div key={field.key}>
                    <label style={{ display: "block", fontSize: 11, fontWeight: 700, color: "#444", marginBottom: 6 }}>{field.label}</label>
                    <input
                      value={(editForm as any)[field.key]}
                      onChange={e => setEditForm(f => ({ ...f, [field.key]: e.target.value }))}
                      placeholder={field.placeholder}
                      style={{ width: "100%", background: "#0d0d0d", border: "1px solid #1a1a1a", borderRadius: 8, padding: "9px 12px", color: "#ccc", fontSize: 13, outline: "none", boxSizing: "border-box" }}
                    />
                  </div>
                ))}
              </div>
              <div style={{ display: "flex", gap: 8, marginTop: 14, flexWrap: "wrap" }}>
                <button onClick={saveBusinessInfo} disabled={saving}
                  style={{ padding: "9px 20px", background: "#800000", border: "none", borderRadius: 8, color: "#fff", fontSize: 13, fontWeight: 700, cursor: "pointer", opacity: saving ? 0.6 : 1 }}>
                  {saving ? "Saving..." : "Save & Push to GBP"}
                </button>
                <button onClick={generateContent} disabled={generating}
                  style={{ padding: "9px 20px", background: "#0a0a1a", border: "1px solid #4a9edd33", borderRadius: 8, color: "#4a9edd", fontSize: 13, fontWeight: 700, cursor: "pointer", opacity: generating ? 0.6 : 1 }}>
                  {generating ? "Generating..." : "Generate AI Descriptions"}
                </button>
              </div>
            </Card>

            {/* Layer 1: Google Business Profile */}
            <Card>
              <div style={{ display: "flex", justifyContent: "space-between", alignItems: "flex-start", gap: 12, flexWrap: "wrap", marginBottom: 12 }}>
                <div style={{ display: "flex", gap: 12, alignItems: "center" }}>
                  <div style={{ width: 36, height: 36, borderRadius: 10, background: "#e0555515", border: "1px solid #e0555530", display: "flex", alignItems: "center", justifyContent: "center", fontSize: 13, fontWeight: 900, color: "#e05555" }}>L1</div>
                  <div>
                    <div style={{ fontWeight: 800, fontSize: 15 }}>Google Business Profile</div>
                    <div style={{ fontSize: 12, color: "#444" }}>Manage your listing directly — hours, photos, posts, reviews</div>
                  </div>
                </div>
                <StatusBadge status={s?.gbp.connected ? (s.gbp.hasLocation ? "live" : "synced") : "pending"} />
              </div>

              {gbpData?.connected && gbpData?.location && (
                <div style={{ background: "#0d0d0d", borderRadius: 10, padding: "12px 14px", marginBottom: 12, fontSize: 13, color: "#666" }}>
                  <div style={{ color: "#ccc", fontWeight: 700, marginBottom: 4 }}>{gbpData.location.title}</div>
                  {gbpData.location.storefrontAddress && (
                    <div>{[gbpData.location.storefrontAddress.addressLines?.[0], gbpData.location.storefrontAddress.locality, gbpData.location.storefrontAddress.administrativeArea].filter(Boolean).join(", ")}</div>
                  )}
                  {gbpData.location.phoneNumbers?.primaryPhone && (
                    <div>{gbpData.location.phoneNumbers.primaryPhone}</div>
                  )}
                </div>
              )}

              <div style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
                {!s?.gbp.connected ? (
                  <a href="/api/listings/gbp/connect"
                    style={{ padding: "9px 18px", background: "#e0555515", border: "1px solid #e0555530", borderRadius: 8, color: "#e05555", fontSize: 13, fontWeight: 700, cursor: "pointer", textDecoration: "none" }}>
                    Connect Google Business
                  </a>
                ) : (
                  <>
                    <a href="https://business.google.com" target="_blank" rel="noopener noreferrer"
                      style={{ padding: "9px 18px", background: "#50c8a015", border: "1px solid #50c8a030", borderRadius: 8, color: "#50c8a0", fontSize: 13, fontWeight: 700, textDecoration: "none" }}>
                      Open Google Business
                    </a>
                    <button onClick={async () => {
                      if (!token) return
                      await fetch("/api/listings/gbp", { method: "DELETE", headers: { Authorization: `Bearer ${token}` } })
                      setNotice("Google Business disconnected.")
                      loadAll(token)
                    }} style={{ padding: "9px 18px", background: "none", border: "1px solid #1a1a1a", borderRadius: 8, color: "#444", fontSize: 13, cursor: "pointer" }}>
                      Disconnect
                    </button>
                  </>
                )}
              </div>
            </Card>

            {/* Layer 2: Synup */}
            <Card>
              <div style={{ display: "flex", justifyContent: "space-between", alignItems: "flex-start", gap: 12, flexWrap: "wrap", marginBottom: 12 }}>
                <div style={{ display: "flex", gap: 12, alignItems: "center" }}>
                  <div style={{ width: 36, height: 36, borderRadius: 10, background: "#4a9edd15", border: "1px solid #4a9edd30", display: "flex", alignItems: "center", justifyContent: "center", fontSize: 13, fontWeight: 900, color: "#4a9edd" }}>L2</div>
                  <div>
                    <div style={{ fontWeight: 800, fontSize: 15 }}>50+ Directories (Synup)</div>
                    <div style={{ fontSize: 12, color: "#444" }}>Apple Maps, Yelp, Bing, TripAdvisor, Facebook, Foursquare and more</div>
                  </div>
                </div>
                <StatusBadge status={!s?.synup.configured ? "not_configured" : s.synup.synced ? "synced" : "pending"} />
              </div>

              {s?.synup.syncedAt && (
                <div style={{ fontSize: 12, color: "#333", marginBottom: 10 }}>
                  Last synced: {new Date(s.synup.syncedAt).toLocaleDateString()}
                </div>
              )}

              {!s?.synup.configured ? (
                <div style={{ background: "#111", borderRadius: 10, padding: "12px 14px", marginBottom: 12 }}>
                  <div style={{ fontSize: 13, fontWeight: 700, color: "#555", marginBottom: 6 }}>Setup Required</div>
                  <div style={{ fontSize: 12, color: "#333", lineHeight: 1.8 }}>
                    1. Sign up as a Synup reseller at synup.com<br />
                    2. Add <code style={{ background: "#0d0d0d", padding: "1px 5px", borderRadius: 4, color: "#4a9edd" }}>SYNUP_API_KEY</code> to your Vercel environment variables<br />
                    3. Come back and click Sync Now
                  </div>
                </div>
              ) : null}

              <div style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
                <button onClick={syncToDirectories} disabled={syncing || !s?.synup.configured}
                  style={{ padding: "9px 18px", background: s?.synup.configured ? "#4a9edd15" : "#0d0d0d", border: `1px solid ${s?.synup.configured ? "#4a9edd30" : "#111"}`, borderRadius: 8, color: s?.synup.configured ? "#4a9edd" : "#333", fontSize: 13, fontWeight: 700, cursor: s?.synup.configured ? "pointer" : "not-allowed", opacity: syncing ? 0.6 : 1 }}>
                  {syncing ? "Syncing..." : s?.synup.synced ? "Re-sync Directories" : "Sync to 50+ Directories"}
                </button>
                {synupDirs.length > 0 && (
                  <button onClick={() => setActiveTab("directories")}
                    style={{ padding: "9px 18px", background: "none", border: "1px solid #1a1a1a", borderRadius: 8, color: "#555", fontSize: 13, cursor: "pointer" }}>
                    View {synupDirs.length} directories →
                  </button>
                )}
              </div>
            </Card>

            {/* Layer 3: Aggregators */}
            <Card>
              <div style={{ display: "flex", justifyContent: "space-between", alignItems: "flex-start", gap: 12, flexWrap: "wrap", marginBottom: 12 }}>
                <div style={{ display: "flex", gap: 12, alignItems: "center" }}>
                  <div style={{ width: 36, height: 36, borderRadius: 10, background: "#50c8a015", border: "1px solid #50c8a030", display: "flex", alignItems: "center", justifyContent: "center", fontSize: 13, fontWeight: 900, color: "#50c8a0" }}>L3</div>
                  <div>
                    <div style={{ fontWeight: 800, fontSize: 15 }}>Data Aggregators — 300+ Directories</div>
                    <div style={{ fontSize: 12, color: "#444" }}>One-time submission to Neustar, Foursquare, Data Axle, Acxiom — feeds hundreds of directories automatically</div>
                  </div>
                </div>
                <StatusBadge status={!s?.aggregators.configured ? "not_configured" : s.aggregators.submitted ? (s.aggregators.status === "complete" ? "live" : "submitted") : "pending"} />
              </div>

              <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(180px, 1fr))", gap: 8, marginBottom: 14 }}>
                {[
                  { name: "Neustar / Localeze", detail: "Feeds 300+ local sites, Bing & Yelp" },
                  { name: "Foursquare", detail: "Apple Maps, Snapchat, Uber, navigation" },
                  { name: "Data Axle", detail: "AT&T, InfoUSA, WhitePages & thousands more" },
                  { name: "Acxiom", detail: "Alexa, Siri and major publisher networks" },
                ].map((agg, i) => (
                  <div key={i} style={{ background: "#0d0d0d", borderRadius: 8, padding: "10px 12px" }}>
                    <div style={{ fontSize: 12, fontWeight: 700, color: s?.aggregators.submitted ? "#50c8a0" : "#555", marginBottom: 3 }}>{agg.name}</div>
                    <div style={{ fontSize: 11, color: "#222" }}>{agg.detail}</div>
                  </div>
                ))}
              </div>

              {s?.aggregators.submittedAt && (
                <div style={{ fontSize: 12, color: "#333", marginBottom: 10 }}>
                  Submitted: {new Date(s.aggregators.submittedAt).toLocaleDateString()} · Status: {s.aggregators.status ?? "processing"}
                </div>
              )}

              {!s?.aggregators.configured ? (
                <div style={{ fontSize: 12, color: "#333", background: "#111", borderRadius: 8, padding: "10px 12px", marginBottom: 12 }}>
                  Add <code style={{ background: "#0d0d0d", padding: "1px 5px", borderRadius: 4, color: "#50c8a0" }}>BRIGHTLOCAL_API_KEY</code> to enable one-time aggregator submission (~$100/location).
                </div>
              ) : null}

              <button onClick={submitAggregators} disabled={submitting || s?.aggregators.submitted || !s?.aggregators.configured}
                style={{ padding: "9px 18px", background: s?.aggregators.configured && !s.aggregators.submitted ? "#50c8a015" : "#0d0d0d", border: `1px solid ${s?.aggregators.configured && !s.aggregators.submitted ? "#50c8a030" : "#111"}`, borderRadius: 8, color: s?.aggregators.configured && !s.aggregators.submitted ? "#50c8a0" : "#333", fontSize: 13, fontWeight: 700, cursor: s?.aggregators.submitted ? "default" : "pointer", opacity: submitting ? 0.6 : 1 }}>
                {submitting ? "Submitting..." : s?.aggregators.submitted ? "Already Submitted (one-time)" : "Submit to All Aggregators"}
              </button>
            </Card>
          </div>
        )}

        {/*  DIRECTORIES TAB  */}
        {activeTab === "directories" && (
          <Card>
            <div style={{ marginBottom: 16 }}>
              <h2 style={{ fontSize: 15, fontWeight: 800, marginBottom: 4 }}>Directory Sync Status</h2>
              <p style={{ fontSize: 13, color: "#444" }}>Your business listing status across each directory in the Synup network.</p>
            </div>
            {synupDirs.length === 0 ? (
              <div style={{ padding: "40px 0", textAlign: "center", color: "#333", fontSize: 14 }}>
                {s?.synup.synced ? "No directory data yet — check back shortly after syncing." : "Sync to directories first to see status here."}
              </div>
            ) : (
              <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fill, minmax(200px, 1fr))", gap: 8 }}>
                {synupDirs.map((dir, i) => (
                  <div key={i} style={{ background: "#0d0d0d", borderRadius: 8, padding: "10px 12px", display: "flex", justifyContent: "space-between", alignItems: "center", gap: 8 }}>
                    <span style={{ fontSize: 13, color: "#888", fontWeight: 600 }}>{dir.name}</span>
                    <StatusBadge status={dir.status} />
                  </div>
                ))}
              </div>
            )}
          </Card>
        )}

        {/*  CONTENT TAB  */}
        {activeTab === "content" && (
          <div style={{ display: "flex", flexDirection: "column", gap: 14 }}>
            {!aiContent ? (
              <Card style={{ textAlign: "center", padding: "40px 24px" }}>
                <div style={{ color: "#333", fontSize: 14, marginBottom: 16 }}>Generate AI-optimized descriptions for each platform.</div>
                <button onClick={generateContent} disabled={generating}
                  style={{ padding: "11px 24px", background: "#4a9edd", border: "none", borderRadius: 10, color: "#fff", fontSize: 14, fontWeight: 700, cursor: "pointer" }}>
                  {generating ? "Generating..." : "Generate Listing Content"}
                </button>
              </Card>
            ) : (
              <>
                <Card>
                  <h2 style={{ fontSize: 14, fontWeight: 800, marginBottom: 14 }}>Platform Descriptions</h2>
                  {[
                    { label: "Google Business", key: "googleDescription", color: "#e05555" },
                    { label: "Yelp", key: "yelpDescription", color: "#f59e0b" },
                    { label: "Facebook", key: "facebookDescription", color: "#4a9edd" },
                    { label: "Apple Maps", key: "appleDescription", color: "#888" },
                    { label: "Nextdoor", key: "nextdoorPitch", color: "#50c8a0" },
                    { label: "Angi / HomeAdvisor", key: "angiPitch", color: "#9b6edc" },
                  ].map(({ label, key, color }) => aiContent[key] ? (
                    <div key={key} style={{ marginBottom: 14, paddingBottom: 14, borderBottom: "1px solid #0e0e0e" }}>
                      <div style={{ fontSize: 11, fontWeight: 800, color, letterSpacing: 0.5, marginBottom: 6 }}>{label.toUpperCase()}</div>
                      <p style={{ fontSize: 13, color: "#666", lineHeight: 1.7, margin: 0 }}>{aiContent[key]}</p>
                    </div>
                  ) : null)}
                </Card>

                {aiContent.keywords?.length > 0 && (
                  <Card>
                    <h2 style={{ fontSize: 14, fontWeight: 800, marginBottom: 12 }}>Keywords to Target</h2>
                    <div style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
                      {aiContent.keywords.map((kw: string, i: number) => (
                        <span key={i} style={{ background: "#0d0d0d", border: "1px solid #1a1a1a", borderRadius: 8, padding: "5px 10px", fontSize: 12, color: "#555" }}>{kw}</span>
                      ))}
                    </div>
                  </Card>
                )}

                {aiContent.topCitationSites?.length > 0 && (
                  <Card>
                    <h2 style={{ fontSize: 14, fontWeight: 800, marginBottom: 12 }}>Top Citation Sites for Your Business</h2>
                    <div style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
                      {aiContent.topCitationSites.map((site: string, i: number) => (
                        <span key={i} style={{ background: "#50c8a015", border: "1px solid #50c8a030", borderRadius: 8, padding: "5px 10px", fontSize: 12, color: "#50c8a0", fontWeight: 700 }}>{site}</span>
                      ))}
                    </div>
                  </Card>
                )}

                <div style={{ textAlign: "center" }}>
                  <button onClick={generateContent} disabled={generating}
                    style={{ padding: "9px 20px", background: "none", border: "1px solid #1a1a1a", borderRadius: 8, color: "#444", fontSize: 13, cursor: "pointer" }}>
                    {generating ? "Regenerating..." : "Regenerate"}
                  </button>
                </div>
              </>
            )}
          </div>
        )}

      </div>
    </div>
  )
}
