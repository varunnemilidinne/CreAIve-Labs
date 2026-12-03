"use client"

import React, { useEffect, useState } from "react"
import { supabase } from "@/lib/supabase"
import PostComposer from "@/lib/post-composer"
import ContentCalendarPage from "@/lib/content-calendar-page"
import MetaAdsLib, { RESTAURANT_GOALS } from "@/lib/meta-ads"
import GoogleAdsPanel from "@/lib/google-ads-panel"
import GoogleBusinessPanel from "@/lib/google-business-panel"
import SpendAnalyzer from "@/lib/ad-spend"
import ReferralProgram from "@/lib/referral-program"
import { CheckCircle2, XCircle, Clock, ImageIcon } from "lucide-react"

const ACCENT = "#e05555"

type CrewPost = {
  id: string
  post_text: string
  image_url: string | null
  platform: string
  status: string
  created_at: string
  user_id?: string
}

type CrewPhoto = {
  id: string
  image_url: string
  enhanced_url?: string | null
  caption: string | null
  status: string
  created_at: string
  user_id?: string
}

function CrewSubmissions({ tenantId, token }: { tenantId: string; token: string }) {
  const [posts, setPosts] = useState<CrewPost[]>([])
  const [photos, setPhotos] = useState<CrewPhoto[]>([])
  const [loading, setLoading] = useState(true)
  const [acting, setActing] = useState<string | null>(null)
  const [enhancing, setEnhancing] = useState<string | null>(null)
  const [toast, setToast] = useState<{ msg: string; ok: boolean } | null>(null)

  useEffect(() => { load() }, [tenantId])

  async function load() {
    setLoading(true)
    const [{ data: postData }, { data: photoData }] = await Promise.all([
      supabase.from("crew_post_submissions").select("*").eq("tenant_id", tenantId)
        .in("status", ["pending", "approved"]).order("created_at", { ascending: false }).limit(30),
      supabase.from("crew_photo_submissions").select("*").eq("tenant_id", tenantId)
        .order("created_at", { ascending: false }).limit(30),
    ])
    setPosts(postData ?? [])
    setPhotos(photoData ?? [])
    setLoading(false)
  }

  async function approve(post: CrewPost) {
    setActing(post.id)
    try {
      const res = await fetch("/api/social/post", {
        method: "POST",
        headers: { "Content-Type": "application/json", Authorization: `Bearer ${token}` },
        body: JSON.stringify({ platform: post.platform, imageUrl: post.image_url, caption: post.post_text }),
      })
      const json = await res.json()
      if (json.error) {
        showToast(`Failed: ${json.error}`, false)
      } else {
        await supabase.from("crew_post_submissions").update({ status: "approved" }).eq("id", post.id)
        setPosts(p => p.map(x => x.id === post.id ? { ...x, status: "approved" } : x))
        showToast("Posted to " + post.platform, true)
      }
    } catch (e: any) { showToast(e.message, false) }
    setActing(null)
  }

  async function deletePost(id: string) {
    setActing(id)
    await supabase.from("crew_post_submissions").delete().eq("id", id)
    setPosts(p => p.filter(x => x.id !== id))
    setActing(null)
  }

  async function deletePhoto(id: string) {
    await supabase.from("crew_photo_submissions").delete().eq("id", id)
    setPhotos(p => p.filter(x => x.id !== id))
  }

  async function enhance(photo: CrewPhoto) {
    setEnhancing(photo.id)
    try {
      const res = await fetch("/api/restaurant/enhance-photo", {
        method: "POST",
        headers: { "Content-Type": "application/json", Authorization: `Bearer ${token}` },
        body: JSON.stringify({ photoId: photo.id, imageUrl: photo.image_url }),
      })
      const json = await res.json()
      if (json.error) {
        showToast(`Enhance failed: ${json.error}`, false)
      } else {
        setPhotos(p => p.map(x => x.id === photo.id ? { ...x, enhanced_url: json.enhanced_url } : x))
        showToast("Photo enhanced!", true)
      }
    } catch (e: any) { showToast(e.message, false) }
    setEnhancing(null)
  }

  function showToast(msg: string, ok: boolean) {
    setToast({ msg, ok })
    setTimeout(() => setToast(null), 3500)
  }

  const pending = posts.filter(p => p.status === "pending")
  const approved = posts.filter(p => p.status === "approved")

  if (loading) return <div style={{ padding: "48px 0", textAlign: "center", color: "var(--c-faint)", fontSize: 13 }}>Loading...</div>
  if (posts.length === 0 && photos.length === 0) return <div style={{ padding: "48px 0", textAlign: "center", color: "var(--c-faint)", fontSize: 13 }}>No crew submissions yet</div>

  return (
    <div>
      {toast && (
        <div style={{ position: "fixed", top: 24, left: "50%", transform: "translateX(-50%)", background: toast.ok ? "#0d1f0d" : "#1f0d0d", border: `1px solid ${toast.ok ? "#1a4a1a" : "#4a1a1a"}`, borderRadius: 12, padding: "12px 22px", color: toast.ok ? "#4ade80" : "#f87171", fontSize: 13, fontWeight: 700, zIndex: 999, whiteSpace: "nowrap" }}>
          {toast.msg}
        </div>
      )}

      {pending.length > 0 && (
        <div style={{ marginBottom: 32 }}>
          <div style={{ display: "flex", alignItems: "center", gap: 8, marginBottom: 14 }}>
            <div style={{ fontSize: 11, fontWeight: 700, color: "var(--c-faint)", letterSpacing: 1, textTransform: "uppercase" }}>Pending Approval</div>
            <div style={{ background: "#f59e0b22", border: "1px solid #f59e0b44", borderRadius: 20, padding: "2px 8px", fontSize: 11, fontWeight: 700, color: "#f59e0b" }}>{pending.length}</div>
          </div>
          <div style={{ display: "flex", flexDirection: "column", gap: 10 }}>
            {pending.map(post => (
              <PostCard key={post.id} post={post} acting={acting === post.id}
                onApprove={() => approve(post)} onDelete={() => deletePost(post.id)} />
            ))}
          </div>
        </div>
      )}

      {approved.length > 0 && (
        <div style={{ marginBottom: 32 }}>
          <div style={{ display: "flex", alignItems: "center", gap: 8, marginBottom: 14 }}>
            <div style={{ fontSize: 11, fontWeight: 700, color: "var(--c-faint)", letterSpacing: 1, textTransform: "uppercase" }}>Posted</div>
            <div style={{ background: "#4ade8022", border: "1px solid #4ade8044", borderRadius: 20, padding: "2px 8px", fontSize: 11, fontWeight: 700, color: "#4ade80" }}>{approved.length}</div>
          </div>
          <div style={{ display: "flex", flexDirection: "column", gap: 10 }}>
            {approved.map(post => (
              <PostCard key={post.id} post={post} acting={false} onDelete={() => deletePost(post.id)} />
            ))}
          </div>
        </div>
      )}

      {photos.length > 0 && (
        <div>
          <div style={{ display: "flex", alignItems: "center", gap: 8, marginBottom: 14 }}>
            <div style={{ fontSize: 11, fontWeight: 700, color: "var(--c-faint)", letterSpacing: 1, textTransform: "uppercase" }}>Photos</div>
            <div style={{ background: "#4a9edd22", border: "1px solid #4a9edd44", borderRadius: 20, padding: "2px 8px", fontSize: 11, fontWeight: 700, color: "#4a9edd" }}>{photos.length}</div>
          </div>
          <div style={{ display: "flex", flexDirection: "column", gap: 12 }}>
            {photos.map(photo => (
              <div key={photo.id} style={{ background: "var(--c-bg)", border: "1px solid var(--c-raised)", borderRadius: 18, overflow: "hidden" }}>
                {photo.enhanced_url ? (
                  <>
                    <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 2 }}>
                      <div style={{ position: "relative" }}>
                        <img src={photo.image_url} alt="Original" style={{ width: "100%", aspectRatio: "4/3", objectFit: "cover", display: "block" }} />
                        <div style={{ position: "absolute", bottom: 8, left: 8, background: "rgba(0,0,0,0.75)", backdropFilter: "blur(4px)", borderRadius: 6, padding: "3px 9px", fontSize: 10, fontWeight: 700, color: "var(--c-dim)", textTransform: "uppercase", letterSpacing: 0.8 }}>Original</div>
                      </div>
                      <div style={{ position: "relative" }}>
                        <img src={photo.enhanced_url} alt="Enhanced" style={{ width: "100%", aspectRatio: "4/3", objectFit: "cover", display: "block" }} />
                        <div style={{ position: "absolute", bottom: 8, left: 8, background: "rgba(80,200,160,0.9)", borderRadius: 6, padding: "3px 9px", fontSize: 10, fontWeight: 700, color: "#000", textTransform: "uppercase", letterSpacing: 0.8 }}>Enhanced</div>
                      </div>
                    </div>
                    <div style={{ padding: "14px 16px", display: "flex", alignItems: "center", justifyContent: "space-between" }}>
                      <div>
                        {photo.caption && <div style={{ fontSize: 13, color: "var(--c-muted)", marginBottom: 3 }}>{photo.caption}</div>}
                        <div style={{ fontSize: 11, color: "var(--c-faint)" }}>{new Date(photo.created_at).toLocaleDateString("en-US", { month: "short", day: "numeric" })}</div>
                      </div>
                      <div style={{ display: "flex", gap: 8 }}>
                        <a href={photo.enhanced_url} download target="_blank" rel="noreferrer" style={{ background: "#0d1f17", border: "1px solid #1a4a30", borderRadius: 9, padding: "8px 16px", color: "#50c8a0", fontSize: 12, fontWeight: 700, textDecoration: "none" }}>Download</a>
                        <button onClick={() => deletePhoto(photo.id)} style={{ background: "transparent", border: "1px solid #2a1a1a", borderRadius: 9, padding: "8px 12px", color: "var(--c-dim)", fontSize: 12, cursor: "pointer" }}>Delete</button>
                      </div>
                    </div>
                  </>
                ) : (
                  <>
                    <img src={photo.image_url} alt="" style={{ width: "100%", aspectRatio: "16/9", objectFit: "cover", display: "block" }} />
                    <div style={{ padding: "14px 16px", display: "flex", alignItems: "center", justifyContent: "space-between" }}>
                      <div>
                        {photo.caption && <div style={{ fontSize: 13, color: "var(--c-muted)", marginBottom: 3 }}>{photo.caption}</div>}
                        <div style={{ fontSize: 11, color: "var(--c-faint)" }}>{new Date(photo.created_at).toLocaleDateString("en-US", { month: "short", day: "numeric" })}</div>
                      </div>
                      <div style={{ display: "flex", gap: 8 }}>
                        <button onClick={() => enhance(photo)} disabled={enhancing === photo.id}
                          style={{ background: enhancing === photo.id ? "var(--c-raised)" : "#0a1828", border: `1px solid ${enhancing === photo.id ? "var(--c-border)" : "#1a4a6a"}`, borderRadius: 9, padding: "8px 16px", color: enhancing === photo.id ? "var(--c-faint)" : "#4a9edd", fontSize: 12, fontWeight: 700, cursor: enhancing === photo.id ? "not-allowed" : "pointer" }}>
                          {enhancing === photo.id ? "Enhancing..." : " Enhance"}
                        </button>
                        <button onClick={() => deletePhoto(photo.id)} style={{ background: "transparent", border: "1px solid #2a1a1a", borderRadius: 9, padding: "8px 12px", color: "var(--c-dim)", fontSize: 12, cursor: "pointer" }}>Delete</button>
                      </div>
                    </div>
                  </>
                )}
              </div>
            ))}
          </div>
        </div>
      )}
    </div>
  )
}

function PostCard({ post, acting, onApprove, onDelete }: {
  post: CrewPost
  acting: boolean
  onApprove?: () => void
  onDelete?: () => void
}) {
  const isPending = post.status === "pending"
  const platformColor = post.platform === "instagram" ? "#e1306c" : post.platform === "facebook" ? "#1877f2" : post.platform === "tiktok" ? "#69c9d0" : "#888"
  const platformBg = post.platform === "instagram" ? "#e1306c18" : post.platform === "facebook" ? "#1877f218" : "#88888818"

  return (
    <div style={{ background: "var(--c-bg)", border: `1px solid ${isPending ? "var(--c-subtle)" : "var(--c-raised)"}`, borderRadius: 16, overflow: "hidden", opacity: acting ? 0.5 : 1, transition: "opacity 0.2s" }}>
      <div style={{ display: "flex", gap: 14, padding: 16 }}>
        {post.image_url ? (
          <img src={post.image_url} alt="" style={{ width: 80, height: 80, borderRadius: 12, objectFit: "cover", flexShrink: 0 }} />
        ) : (
          <div style={{ width: 80, height: 80, borderRadius: 12, background: "var(--c-raised)", display: "flex", alignItems: "center", justifyContent: "center", flexShrink: 0 }}>
            <ImageIcon size={22} color="var(--c-border)" />
          </div>
        )}
        <div style={{ flex: 1, minWidth: 0 }}>
          <div style={{ display: "flex", alignItems: "center", gap: 8, marginBottom: 8 }}>
            <span style={{ background: platformBg, borderRadius: 6, padding: "3px 8px", fontSize: 11, fontWeight: 700, color: platformColor, textTransform: "capitalize" }}>{post.platform}</span>
            {isPending && <span style={{ background: "#f59e0b18", borderRadius: 6, padding: "3px 8px", fontSize: 11, fontWeight: 700, color: "#f59e0b" }}>Pending</span>}
            {post.status === "approved" && <span style={{ background: "#4ade8018", borderRadius: 6, padding: "3px 8px", fontSize: 11, fontWeight: 700, color: "#4ade80" }}>Posted</span>}
            <span style={{ marginLeft: "auto", fontSize: 11, color: "var(--c-faint)" }}>{new Date(post.created_at).toLocaleDateString("en-US", { month: "short", day: "numeric" })}</span>
          </div>
          <div style={{ fontSize: 13, color: "var(--c-muted)", lineHeight: 1.55, overflow: "hidden", display: "-webkit-box", WebkitLineClamp: 2, WebkitBoxOrient: "vertical" }}>
            {post.post_text}
          </div>
        </div>
      </div>

      {(isPending || onDelete) && (
        <div style={{ borderTop: "1px solid var(--c-raised)", padding: "12px 16px", display: "flex", justifyContent: "flex-end", gap: 8 }}>
          {onDelete && (
            <button onClick={onDelete} disabled={acting} style={{ background: "transparent", border: "1px solid #2a1a1a", borderRadius: 9, padding: "8px 14px", color: "var(--c-dim)", fontSize: 12, fontWeight: 600, cursor: "pointer" }}>
              Delete
            </button>
          )}
          {isPending && onApprove && (
            <button onClick={onApprove} disabled={acting} style={{ background: ACCENT, border: "none", borderRadius: 9, padding: "8px 20px", color: "#fff", fontSize: 12, fontWeight: 700, cursor: acting ? "not-allowed" : "pointer" }}>
              {acting ? "Posting..." : "Post Now"}
            </button>
          )}
        </div>
      )}
    </div>
  )
}

//  AD STUDIO 
function AdStudio({ tenantId, token }: { tenantId: string; token: string }) {
  const [goal, setGoal] = useState("more orders")
  const [platform, setPlatform] = useState("instagram")
  const [offer, setOffer] = useState("")
  const [audience, setAudience] = useState("")
  const [loading, setLoading] = useState(false)
  const [variations, setVariations] = useState<any[]>([])
  const [copied, setCopied] = useState<number | null>(null)
  const [error, setError] = useState<string | null>(null)

  async function generate() {
    setLoading(true); setError(null); setVariations([])
    try {
      const res = await fetch("/api/restaurant/ad-creative", {
        method: "POST",
        headers: { "Content-Type": "application/json", Authorization: `Bearer ${token}` },
        body: JSON.stringify({ tenantId, goal, platform, offer, audience }),
      })
      const json = await res.json()
      if (json.error) { setError(json.error); return }
      setVariations(json.variations ?? [])
    } catch (e: any) { setError(e.message) }
    setLoading(false)
  }

  function copyAll(v: any) {
    const text = `${v.hook}\n\n${v.body}\n\n${v.cta}\n\n${v.hashtags}`
    navigator.clipboard.writeText(text)
    setCopied(v.variation)
    setTimeout(() => setCopied(null), 2000)
  }

  const inputStyle = { width: "100%", background: "var(--c-surface)", border: "1px solid var(--c-border)", borderRadius: 10, padding: "10px 14px", color: "var(--c-text)", fontSize: 13, outline: "none", boxSizing: "border-box" as const }
  const labelStyle = { fontSize: 11, fontWeight: 700, color: "var(--c-dim)", textTransform: "uppercase" as const, letterSpacing: 0.5, marginBottom: 6, display: "block" }

  return (
    <div>
      <div style={{ fontSize: 15, fontWeight: 800, color: "var(--c-text)", marginBottom: 4 }}>AI Ad Studio</div>
      <div style={{ fontSize: 12, color: "var(--c-dim)", marginBottom: 20 }}>Generate 3 ready-to-use ad copy variations for your campaign</div>

      <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 14, marginBottom: 14 }}>
        <div>
          <label style={labelStyle}>Campaign Goal</label>
          <select value={goal} onChange={e => setGoal(e.target.value)} style={inputStyle}>
            <option value="more orders">More Orders</option>
            <option value="more reservations">More Reservations</option>
            <option value="brand awareness">Brand Awareness</option>
            <option value="promote a dish">Promote a Dish</option>
            <option value="special event">Special Event</option>
          </select>
        </div>
        <div>
          <label style={labelStyle}>Platform</label>
          <select value={platform} onChange={e => setPlatform(e.target.value)} style={inputStyle}>
            <option value="instagram">Instagram</option>
            <option value="facebook">Facebook</option>
            <option value="tiktok">TikTok</option>
            <option value="google">Google</option>
          </select>
        </div>
      </div>

      <div style={{ marginBottom: 14 }}>
        <label style={labelStyle}>Special Offer (optional)</label>
        <input value={offer} onChange={e => setOffer(e.target.value)} placeholder="e.g. 20% off this weekend, Free Mango Lassi with any biryani" style={inputStyle} />
      </div>
      <div style={{ marginBottom: 20 }}>
        <label style={labelStyle}>Target Audience (optional)</label>
        <input value={audience} onChange={e => setAudience(e.target.value)} placeholder="e.g. families, young professionals, Indian food lovers" style={inputStyle} />
      </div>

      <button onClick={generate} disabled={loading} style={{ width: "100%", background: ACCENT, border: "none", borderRadius: 12, padding: "14px 0", color: "#fff", fontSize: 14, fontWeight: 800, cursor: loading ? "not-allowed" : "pointer", opacity: loading ? 0.7 : 1, marginBottom: 24 }}>
        {loading ? "Generating 3 variations..." : "Generate Ad Copy"}
      </button>

      {error && <div style={{ color: "#f87171", fontSize: 13, marginBottom: 16 }}>{error}</div>}

      {variations.map(v => (
        <div key={v.variation} style={{ background: "var(--c-surface)", border: "1px solid var(--c-subtle)", borderRadius: 16, padding: 20, marginBottom: 14 }}>
          <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: 14 }}>
            <div style={{ display: "flex", gap: 8, alignItems: "center" }}>
              <span style={{ background: ACCENT + "22", border: `1px solid ${ACCENT}44`, borderRadius: 6, padding: "3px 10px", fontSize: 11, fontWeight: 700, color: ACCENT }}>#{v.variation}</span>
              <span style={{ fontSize: 12, color: "var(--c-dim)", fontWeight: 600 }}>{v.angle}</span>
            </div>
            <button onClick={() => copyAll(v)} style={{ background: copied === v.variation ? "#1a3a1a" : "var(--c-raised)", border: `1px solid ${copied === v.variation ? "#2d6a2d" : "var(--c-border)"}`, borderRadius: 8, padding: "6px 14px", color: copied === v.variation ? "#4ade80" : "var(--c-muted)", fontSize: 12, fontWeight: 700, cursor: "pointer" }}>
              {copied === v.variation ? "Copied!" : "Copy All"}
            </button>
          </div>
          <div style={{ marginBottom: 10 }}>
            <div style={{ fontSize: 10, color: "var(--c-dim)", fontWeight: 700, textTransform: "uppercase", marginBottom: 4 }}>Hook</div>
            <div style={{ fontSize: 15, fontWeight: 800, color: "var(--c-text)" }}>{v.hook}</div>
          </div>
          <div style={{ marginBottom: 10 }}>
            <div style={{ fontSize: 10, color: "var(--c-dim)", fontWeight: 700, textTransform: "uppercase", marginBottom: 4 }}>Body</div>
            <div style={{ fontSize: 13, color: "var(--c-muted)", lineHeight: 1.6 }}>{v.body}</div>
          </div>
          <div style={{ marginBottom: 10 }}>
            <div style={{ fontSize: 10, color: "var(--c-dim)", fontWeight: 700, textTransform: "uppercase", marginBottom: 4 }}>Call to Action</div>
            <div style={{ fontSize: 13, fontWeight: 700, color: "var(--c-text)" }}>{v.cta}</div>
          </div>
          <div style={{ fontSize: 12, color: "#4a9edd" }}>{v.hashtags}</div>
        </div>
      ))}
    </div>
  )
}

//  SPEND ANALYZER 
function MetaAds({ tenantId, token }: { tenantId: string; token: string }) {
  const [status, setStatus] = useState<{ connected: boolean; adAccountId?: string; adAccountName?: string; connectedAt?: string; userName?: string; facebookPageId?: string; instagramConnected?: boolean; tiktokConnected?: boolean; tokenExpiresAt?: string } | null>(null)
  const [campaigns, setCampaigns] = useState<any[]>([])
  const [pages, setPages] = useState<{ id: string; name: string }[]>([])
  const [loadingStatus, setLoadingStatus] = useState(true)
  const [loadingCampaigns, setLoadingCampaigns] = useState(false)
  const [activeSubTab, setActiveSubTab] = useState<"campaigns" | "create">("campaigns")
  const [createForm, setCreateForm] = useState({
    goal: "reach",
    totalBudget: "50",
    schedule: "7days",
    startDate: "",
    endDate: "",
    message: "",
    pageId: "",
  })
  const [location, setLocation] = useState<{ zip: string; city: string; lat: number; lng: number } | null>(null)
  const [locZipInput, setLocZipInput] = useState("")
  const [savingLocation, setSavingLocation] = useState(false)
  const [targetRadius, setTargetRadius] = useState(10)
  const [imageFile, setImageFile] = useState<File | null>(null)
  const [imagePreview, setImagePreview] = useState<string | null>(null)
  const [uploading, setUploading] = useState(false)
  const [creating, setCreating] = useState(false)
  const [deleting, setDeleting] = useState<string | null>(null)
  const [result, setResult] = useState<{ msg: string; ok: boolean } | null>(null)

  const GOALS = [
    { value: "reach", label: "Reach more people", sub: "Brand awareness", objective: "OUTCOME_AWARENESS" },
    { value: "traffic", label: "Get website visits", sub: "Send people to your site", objective: "OUTCOME_TRAFFIC" },
    { value: "engagement", label: "More likes & messages", sub: "Grow your following", objective: "OUTCOME_ENGAGEMENT" },
    { value: "leads", label: "Collect leads", sub: "Customer sign-ups", objective: "OUTCOME_LEADS" },
    { value: "sales", label: "Drive sales & orders", sub: "Boost purchases", objective: "OUTCOME_SALES" },
  ]

  const inputStyle = { width: "100%", background: "var(--c-surface)", border: "1px solid var(--c-border)", borderRadius: 10, padding: "10px 14px", color: "var(--c-text)", fontSize: 13, outline: "none", boxSizing: "border-box" as const }
  const labelStyle = { fontSize: 11, fontWeight: 700, color: "var(--c-dim)", textTransform: "uppercase" as const, letterSpacing: 0.5, marginBottom: 6, display: "block" }

  function calcDates(schedule: string, startDate: string, endDate: string) {
    const now = new Date()
    if (schedule === "custom") {
      const s = startDate ? new Date(startDate) : now
      const e = endDate ? new Date(endDate) : new Date(now.getTime() + 7 * 86400000)
      const days = Math.max(1, Math.round((e.getTime() - s.getTime()) / 86400000))
      return { start: s.toISOString(), end: e.toISOString(), days }
    }
    const daysMap: Record<string, number> = { "7days": 7, "14days": 14, "month": 30 }
    const days = daysMap[schedule] ?? 7
    const end = new Date(now.getTime() + days * 86400000)
    return { start: now.toISOString(), end: end.toISOString(), days }
  }

  function handleImageSelect(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0]
    if (!file) return
    setImageFile(file)
    const reader = new FileReader()
    reader.onload = ev => setImagePreview(ev.target?.result as string)
    reader.readAsDataURL(file)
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
      if (data.lat && data.lng) {
        setLocation(data)
        setLocZipInput(data.zip ?? "")
      }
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
      if (data.error) { showResult(`Location error: ${data.error}`, false) }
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
      const goal = GOALS.find(g => g.value === createForm.goal)!
      const { start, end, days } = calcDates(createForm.schedule, createForm.startDate, createForm.endDate)
      const totalBudget = parseFloat(createForm.totalBudget) || 50
      const dailyBudget = totalBudget / days
      const fmtDate = (iso: string) => new Date(iso).toLocaleDateString("en-US", { month: "short", day: "numeric" })
      const autoName = `${goal.label} — ${fmtDate(start)} to ${fmtDate(end)}`

      // Upload image to Meta first if provided
      let imageHash: string | undefined
      if (imageFile && createForm.pageId) {
        setUploading(true)
        const fd = new FormData()
        fd.append("image", imageFile)
        const uploadRes = await fetch("/api/meta/upload-image", {
          method: "POST",
          headers: { Authorization: `Bearer ${token}` },
          body: fd,
        })
        const uploadData = await uploadRes.json()
        setUploading(false)
        if (uploadData.error) { showResult(`Image upload failed: ${uploadData.error}`, false); setCreating(false); return }
        imageHash = uploadData.hash
      }

      const body: any = {
        name: autoName,
        objective: goal.objective,
        dailyBudget,
        startTime: start,
        stopTime: end,
        status: "ACTIVE",
        radius: targetRadius,
      }

      if (createForm.pageId && (createForm.message.trim() || imageHash)) {
        body.adCreative = {
          pageId: createForm.pageId,
          message: createForm.message,
          ...(imageHash ? { imageHash } : {}),
        }
      }

      const res = await fetch("/api/meta/campaigns", {
        method: "POST",
        headers: { "Content-Type": "application/json", Authorization: `Bearer ${token}` },
        body: JSON.stringify(body),
      })
      const data = await res.json()
      if (data.error) { showResult(`Error: ${data.error}`, false) }
      else {
        const msg = data.has_creative ? "Campaign launched with ad!" : "Campaign launched — add an image to serve ads"
        showResult(msg, true)
        setCreateForm(f => ({ ...f, message: "", totalBudget: "50", schedule: "7days" }))
        setImageFile(null)
        setImagePreview(null)
        setActiveSubTab("campaigns")
        loadCampaigns()
      }
    } catch (e: any) { showResult(e.message, false) }
    setUploading(false)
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
      if (data.error) { showResult(`Error: ${data.error}`, false) }
      else { setCampaigns(p => p.filter(c => c.id !== campaignId)); showResult("Campaign deleted", true) }
    } catch (e: any) { showResult(e.message, false) }
    setDeleting(null)
  }

  function showResult(msg: string, ok: boolean) {
    setResult({ msg, ok })
    setTimeout(() => setResult(null), 4000)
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
          <a href={`/api/meta/connect?tenantId=${tenantId}`} style={{ background: "linear-gradient(135deg,#1877f2,#e1306c)", border: "none", borderRadius: 10, padding: "10px 18px", color: "#fff", fontSize: 13, fontWeight: 700, cursor: "pointer", textDecoration: "none", display: "flex", alignItems: "center", gap: 8 }}>
            <span style={{ fontSize: 14, fontWeight: 900 }}>f</span> + <span style={{ fontSize: 13 }}></span> Connect Facebook & Instagram
          </a>
        )}
      </div>

      {!connected && (
        <div style={{ background: "var(--c-surface)", border: "1px solid var(--c-border)", borderRadius: 20, padding: 32, textAlign: "center", marginBottom: 24 }}>
          {/* Dual platform icons */}
          <div style={{ display: "flex", alignItems: "center", justifyContent: "center", gap: 12, marginBottom: 16 }}>
            <div style={{ width: 56, height: 56, background: "#1877f218", border: "1px solid #1877f244", borderRadius: 16, display: "flex", alignItems: "center", justifyContent: "center", fontSize: 26, fontWeight: 900, color: "#1877f2" }}>f</div>
            <div style={{ fontSize: 18, color: "var(--c-faint)", fontWeight: 300 }}>+</div>
            <div style={{ width: 56, height: 56, background: "#e1306c18", border: "1px solid #e1306c44", borderRadius: 16, display: "flex", alignItems: "center", justifyContent: "center", fontSize: 26 }}></div>
          </div>
          <div style={{ fontSize: 16, fontWeight: 800, color: "var(--c-text)", marginBottom: 8 }}>Connect Facebook & Instagram</div>
          <div style={{ fontSize: 13, color: "var(--c-dim)", lineHeight: 1.7, maxWidth: 360, margin: "0 auto 8px" }}>
            Log in once with Facebook — your Instagram is connected automatically through Meta. Set a budget and schedule, we launch on both platforms.
          </div>
          <div style={{ fontSize: 11, color: "var(--c-faint)", marginBottom: 24 }}>Instagram Business must be linked to your Facebook Page</div>
          <div style={{ display: "grid", gridTemplateColumns: "repeat(3, 1fr)", gap: 12, marginBottom: 28, maxWidth: 420, margin: "0 auto 28px" }}>
            {[["", "Set Your Budget", "Pick $25, $50, $100 — we calculate the daily spend"], ["", "Choose a Schedule", "This week, next 2 weeks, or custom dates"], ["", "We Launch It", "Your campaign goes live on both Facebook & Instagram"]].map(([icon, title, desc]) => (
              <div key={title} style={{ background: "var(--c-raised)", borderRadius: 14, padding: "14px 12px", textAlign: "center" }}>
                <div style={{ fontSize: 22, marginBottom: 8 }}>{icon}</div>
                <div style={{ fontSize: 12, fontWeight: 700, color: "var(--c-text)", marginBottom: 4 }}>{title}</div>
                <div style={{ fontSize: 10, color: "var(--c-faint)", lineHeight: 1.5 }}>{desc}</div>
              </div>
            ))}
          </div>
          <a href={`/api/meta/connect?tenantId=${tenantId}`} style={{ display: "inline-flex", alignItems: "center", gap: 10, background: "linear-gradient(135deg,#1877f2,#e1306c)", borderRadius: 12, padding: "14px 28px", color: "#fff", fontSize: 14, fontWeight: 800, textDecoration: "none" }}>
            <span style={{ fontSize: 18, fontWeight: 900 }}>f</span> +  Connect Facebook & Instagram
          </a>
        </div>
      )}

      {connected && (
        <>
          {/* Connection status checklist */}
          <div style={{ background: "var(--c-surface)", border: "1px solid #1877f244", borderRadius: 16, padding: "16px 18px", marginBottom: 20 }}>
            <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", marginBottom: 14 }}>
              <div style={{ fontSize: 13, fontWeight: 800, color: "var(--c-text)" }}>Connection Status</div>
              <a href={`/api/meta/connect?tenantId=${tenantId}`} style={{ background: "var(--c-raised)", border: "1px solid var(--c-border)", borderRadius: 8, padding: "6px 12px", color: "var(--c-dim)", fontSize: 11, fontWeight: 600, textDecoration: "none" }}>Reconnect</a>
            </div>
            <div style={{ display: "flex", flexDirection: "column", gap: 10 }}>
              {/* Facebook */}
              <div style={{ display: "flex", alignItems: "center", gap: 10 }}>
                <div style={{ width: 32, height: 32, background: "#1877f218", borderRadius: 8, display: "flex", alignItems: "center", justifyContent: "center", fontSize: 14, fontWeight: 900, color: "#1877f2", flexShrink: 0 }}>f</div>
                <div style={{ flex: 1 }}>
                  <div style={{ fontSize: 12, fontWeight: 700, color: "var(--c-text)" }}>Facebook</div>
                  <div style={{ fontSize: 11, color: "var(--c-dim)" }}>{status?.userName ?? "Connected"} · {status?.adAccountName ?? "Ad Account"}</div>
                </div>
                <div style={{ fontSize: 11, fontWeight: 700, color: "#50c8a0", background: "#50c8a015", border: "1px solid #50c8a030", borderRadius: 6, padding: "3px 8px" }}> Connected</div>
              </div>
              {/* Instagram */}
              <div style={{ display: "flex", alignItems: "center", gap: 10 }}>
                <div style={{ width: 32, height: 32, background: "#e1306c18", borderRadius: 8, display: "flex", alignItems: "center", justifyContent: "center", fontSize: 14, flexShrink: 0 }}></div>
                <div style={{ flex: 1 }}>
                  <div style={{ fontSize: 12, fontWeight: 700, color: "var(--c-text)" }}>Instagram</div>
                  <div style={{ fontSize: 11, color: "var(--c-dim)" }}>
                    {status?.instagramConnected ? "Linked via Facebook Page" : "Not linked — go to your Facebook Page Settings → Instagram to link it"}
                  </div>
                </div>
                {status?.instagramConnected
                  ? <div style={{ fontSize: 11, fontWeight: 700, color: "#50c8a0", background: "#50c8a015", border: "1px solid #50c8a030", borderRadius: 6, padding: "3px 8px", flexShrink: 0 }}> Connected</div>
                  : <div style={{ fontSize: 11, fontWeight: 700, color: "#f59e0b", background: "#f59e0b15", border: "1px solid #f59e0b30", borderRadius: 6, padding: "3px 8px", flexShrink: 0 }}> Not linked</div>
                }
              </div>
              {/* TikTok */}
              <div style={{ display: "flex", alignItems: "center", gap: 10 }}>
                <div style={{ width: 32, height: 32, background: "#69c9d018", borderRadius: 8, display: "flex", alignItems: "center", justifyContent: "center", fontSize: 14, flexShrink: 0 }}></div>
                <div style={{ flex: 1 }}>
                  <div style={{ fontSize: 12, fontWeight: 700, color: "var(--c-text)" }}>TikTok</div>
                  <div style={{ fontSize: 11, color: "var(--c-dim)" }}>{status?.tiktokConnected ? "Connected" : "Not connected — use the Compose tab to connect TikTok"}</div>
                </div>
                {status?.tiktokConnected
                  ? <div style={{ fontSize: 11, fontWeight: 700, color: "#50c8a0", background: "#50c8a015", border: "1px solid #50c8a030", borderRadius: 6, padding: "3px 8px", flexShrink: 0 }}> Connected</div>
                  : <div style={{ fontSize: 11, fontWeight: 700, color: "#555", background: "#55555515", border: "1px solid #55555530", borderRadius: 6, padding: "3px 8px", flexShrink: 0 }}>Not connected</div>
                }
              </div>
              {/* Token expiry */}
              {status?.tokenExpiresAt && (
                <div style={{ marginTop: 4, paddingTop: 10, borderTop: "1px solid var(--c-border)", fontSize: 11, color: "var(--c-faint)" }}>
                   Token auto-renews · expires {new Date(status.tokenExpiresAt).toLocaleDateString("en-US", { month: "short", day: "numeric", year: "numeric" })}
                </div>
              )}
            </div>
          </div>

          {/* Business location */}
          <div style={{ background: "var(--c-surface)", border: `1px solid ${location ? "#50c8a044" : "var(--c-border)"}`, borderRadius: 14, padding: "14px 18px", marginBottom: 16 }}>
            <div style={{ display: "flex", alignItems: "center", gap: 10 }}>
              <span style={{ fontSize: 18 }}></span>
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
                    style={{ ...inputStyle, width: 100, padding: "7px 10px", fontSize: 13 }} />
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
                  <div style={{ fontSize: 32, marginBottom: 12 }}></div>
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

          {activeSubTab === "create" && (
            <div style={{ background: "var(--c-surface)", border: "1px solid var(--c-subtle)", borderRadius: 16, padding: 24 }}>
              <div style={{ fontSize: 15, fontWeight: 800, color: "var(--c-text)", marginBottom: 4 }}>Launch a Campaign</div>
              <div style={{ fontSize: 12, color: "var(--c-dim)", marginBottom: 28 }}>Set a budget and schedule — we handle the rest</div>

              {/* Goal */}
              <div style={{ marginBottom: 24 }}>
                <label style={labelStyle}>What's your goal?</label>
                <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 8 }}>
                  {GOALS.map(g => (
                    <button key={g.value} onClick={() => setCreateForm(f => ({ ...f, goal: g.value }))}
                      style={{ background: createForm.goal === g.value ? "#1877f218" : "var(--c-raised)", border: `1.5px solid ${createForm.goal === g.value ? "#1877f2" : "var(--c-border)"}`, borderRadius: 10, padding: "10px 14px", textAlign: "left", cursor: "pointer" }}>
                      <div style={{ fontSize: 12, fontWeight: 700, color: createForm.goal === g.value ? "#5b9ef8" : "var(--c-text)", marginBottom: 2 }}>{g.label}</div>
                      <div style={{ fontSize: 10, color: "var(--c-faint)" }}>{g.sub}</div>
                    </button>
                  ))}
                </div>
              </div>

              {/* Budget */}
              <div style={{ marginBottom: 24 }}>
                <label style={labelStyle}>Total Budget</label>
                <div style={{ display: "flex", alignItems: "center", gap: 10 }}>
                  <div style={{ position: "relative", flex: 1 }}>
                    <span style={{ position: "absolute", left: 14, top: "50%", transform: "translateY(-50%)", color: "var(--c-dim)", fontSize: 14, fontWeight: 700 }}>$</span>
                    <input type="number" min="5" value={createForm.totalBudget}
                      onChange={e => setCreateForm(f => ({ ...f, totalBudget: e.target.value }))}
                      style={{ ...inputStyle, paddingLeft: 28 }} />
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

              {/* Schedule */}
              <div style={{ marginBottom: createForm.schedule === "custom" ? 12 : 24 }}>
                <label style={labelStyle}>Run for how long?</label>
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
                <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 10, marginBottom: 24 }}>
                  <div>
                    <label style={{ ...labelStyle, marginTop: 4 }}>Start date</label>
                    <input type="date" value={createForm.startDate} onChange={e => setCreateForm(f => ({ ...f, startDate: e.target.value }))} style={inputStyle} />
                  </div>
                  <div>
                    <label style={{ ...labelStyle, marginTop: 4 }}>End date</label>
                    <input type="date" value={createForm.endDate} onChange={e => setCreateForm(f => ({ ...f, endDate: e.target.value }))} style={inputStyle} />
                  </div>
                </div>
              )}

              {/* Budget summary pill */}
              {createForm.totalBudget && (
                <div style={{ background: "#1877f210", border: "1px solid #1877f230", borderRadius: 10, padding: "10px 14px", marginBottom: 24, fontSize: 12, color: "#5b9ef8" }}>
                  {(() => {
                    const { days } = calcDates(createForm.schedule, createForm.startDate, createForm.endDate)
                    const daily = (parseFloat(createForm.totalBudget) / days).toFixed(2)
                    return `$${daily}/day × ${days} days = $${parseFloat(createForm.totalBudget).toFixed(0)} total budget`
                  })()}
                </div>
              )}

              {/* Image upload */}
              <div style={{ marginBottom: 20 }}>
                <label style={labelStyle}>Ad image <span style={{ color: "var(--c-faint)", fontWeight: 400, textTransform: "none" }}>(required to serve ads)</span></label>
                {imagePreview ? (
                  <div style={{ position: "relative" }}>
                    <img src={imagePreview} alt="Ad preview" style={{ width: "100%", maxHeight: 220, objectFit: "cover", borderRadius: 10, border: "1px solid var(--c-border)", display: "block" }} />
                    <button onClick={() => { setImageFile(null); setImagePreview(null) }}
                      style={{ position: "absolute", top: 8, right: 8, background: "rgba(0,0,0,0.75)", border: "none", borderRadius: 6, padding: "5px 10px", color: "#fff", fontSize: 11, fontWeight: 700, cursor: "pointer" }}>
                      Remove
                    </button>
                  </div>
                ) : (
                  <label style={{ display: "block", border: "2px dashed var(--c-border)", borderRadius: 12, padding: "28px 20px", textAlign: "center", cursor: "pointer", transition: "border-color 0.15s" }}>
                    <input type="file" accept="image/jpeg,image/png,image/jpg" onChange={handleImageSelect} style={{ display: "none" }} />
                    <div style={{ fontSize: 28, marginBottom: 10 }}></div>
                    <div style={{ fontSize: 13, fontWeight: 700, color: "var(--c-text)", marginBottom: 4 }}>Click to upload your ad image</div>
                    <div style={{ fontSize: 11, color: "var(--c-faint)" }}>JPG or PNG · Recommended size: 1200 × 628 px</div>
                  </label>
                )}
              </div>

              {/* Ad message */}
              <div style={{ marginBottom: 20 }}>
                <label style={labelStyle}>Ad caption <span style={{ color: "var(--c-faint)", fontWeight: 400, textTransform: "none" }}>(optional)</span></label>
                <textarea value={createForm.message} onChange={e => setCreateForm(f => ({ ...f, message: e.target.value }))}
                  placeholder="e.g. 20% off all orders this week! Come visit us or order online." rows={3}
                  style={{ ...inputStyle, resize: "vertical" as const }} />
              </div>

              {/* Page selector */}
              {pages.length > 0 && (
                <div style={{ marginBottom: 24 }}>
                  <label style={labelStyle}>Facebook Page</label>
                  <select value={createForm.pageId} onChange={e => setCreateForm(f => ({ ...f, pageId: e.target.value }))} style={inputStyle}>
                    {pages.map(p => <option key={p.id} value={p.id}>{p.name}</option>)}
                  </select>
                </div>
              )}

              {/* Targeting radius */}
              <div style={{ marginBottom: 24 }}>
                <label style={labelStyle}>
                  Target radius
                  {location
                    ? <span style={{ color: "var(--c-faint)", fontWeight: 400, textTransform: "none" }}> — reaching customers within {targetRadius} miles of {location.city}</span>
                    : <span style={{ color: "#f59e0b", fontWeight: 400, textTransform: "none" }}> — set your location above first</span>}
                </label>
                <div style={{ display: "grid", gridTemplateColumns: "repeat(5, 1fr)", gap: 8 }}>
                  {[5, 10, 15, 20, 25].map(r => (
                    <button key={r} onClick={() => setTargetRadius(r)}
                      style={{ background: targetRadius === r ? "#50c8a018" : "var(--c-raised)", border: `1.5px solid ${targetRadius === r ? "#50c8a0" : "var(--c-border)"}`, borderRadius: 9, padding: "10px 0", color: targetRadius === r ? "#50c8a0" : "var(--c-dim)", fontSize: 13, fontWeight: 700, cursor: "pointer" }}>
                      {r} mi
                    </button>
                  ))}
                </div>
              </div>

              <div style={{ display: "flex", gap: 10 }}>
                <button onClick={createCampaign} disabled={creating || uploading || !location}
                  style={{ flex: 1, background: (creating || uploading || !location) ? "var(--c-raised)" : "#1877f2", border: "none", borderRadius: 10, padding: "14px 0", color: (creating || uploading || !location) ? "var(--c-faint)" : "#fff", fontSize: 14, fontWeight: 800, cursor: (creating || uploading || !location) ? "not-allowed" : "pointer" }}>
                  {uploading ? "Uploading image..." : creating ? "Launching..." : !location ? "Set location to launch" : "Launch Campaign"}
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

export default function RestoMarketing() {
  const [tenantId, setTenantId] = useState<string | null>(null)
  const [token, setToken] = useState<string | null>(null)
  const [loading, setLoading] = useState(true)
  const [tab, setTab] = useState<"compose" | "calendar" | "crew" | "ads" | "spend" | "referral" | "google" | "gads" | "meta">("compose")

  useEffect(() => {
    if (typeof window !== "undefined") {
      const params = new URLSearchParams(window.location.search)
      if (params.get("gads") === "1") setTab("gads")
    }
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
    { key: "compose", label: "Compose" },
    { key: "calendar", label: "Scheduler" },
    { key: "crew", label: "Crew" },
    { key: "ads", label: "Ad Studio" },
    { key: "google", label: "Google Biz" },
    { key: "gads", label: "Google Ads" },
    { key: "meta", label: "Meta Ads" },
    { key: "spend", label: "Spend" },
    { key: "referral", label: "Referrals" },
  ] as { key: typeof tab; label: string }[]

  return (
    <div style={{ maxWidth: 860, margin: "0 auto", padding: "16px 12px 80px" }}>
      <div style={{ display: "flex", gap: 3, background: "var(--c-surface)", border: "1px solid var(--c-subtle)", borderRadius: 12, padding: 4, marginBottom: 24, flexWrap: "wrap" }}>
        {tabs.map(t => (
          <button key={t.key} onClick={() => setTab(t.key)} style={{ flex: 1, minWidth: 70, padding: "10px 4px", borderRadius: 9, border: "none", cursor: "pointer", fontSize: 11, fontWeight: 700, background: tab === t.key ? ACCENT : "transparent", color: tab === t.key ? "#fff" : "var(--c-dim)" }}>
            {t.label}
          </button>
        ))}
      </div>

      {tab === "compose" && <PostComposer accent={ACCENT} businessType="restaurant" />}
      {tab === "calendar" && <ContentCalendarPage accent={ACCENT} composeHref="/dashboard/restaurant/marketing" onNewPost={() => setTab("compose")} />}
      {tab === "crew" && (loading ? <div style={{ padding: "48px 0", textAlign: "center", color: "var(--c-dim)", fontSize: 13 }}>Loading...</div> : tenantId && token ? <CrewSubmissions tenantId={tenantId} token={token} /> : null)}
      {tab === "ads" && (loading ? <div style={{ padding: "48px 0", textAlign: "center", color: "var(--c-dim)", fontSize: 13 }}>Loading...</div> : tenantId && token ? <AdStudio tenantId={tenantId} token={token} /> : null)}
      {tab === "google" && (loading ? <div style={{ padding: "48px 0", textAlign: "center", color: "var(--c-dim)", fontSize: 13 }}>Loading...</div> : tenantId ? <GoogleBusinessPanel tenantId={tenantId} /> : null)}
      {tab === "gads" && (loading ? <div style={{ padding: "48px 0", textAlign: "center", color: "var(--c-dim)", fontSize: 13 }}>Loading...</div> : tenantId && token ? <GoogleAdsPanel tenantId={tenantId} token={token} /> : null)}
      {tab === "meta" && (loading ? <div style={{ padding: "48px 0", textAlign: "center", color: "var(--c-dim)", fontSize: 13 }}>Loading...</div> : tenantId && token ? <MetaAdsLib tenantId={tenantId} token={token} goals={RESTAURANT_GOALS} /> : null)}
      {tab === "spend" && (loading ? <div style={{ padding: "48px 0", textAlign: "center", color: "var(--c-dim)", fontSize: 13 }}>Loading...</div> : tenantId ? <SpendAnalyzer tenantId={tenantId} accent={ACCENT} /> : null)}
      {tab === "referral" && (loading ? <div style={{ padding: "48px 0", textAlign: "center", color: "var(--c-dim)", fontSize: 13 }}>Loading...</div> : tenantId ? <ReferralProgram tenantId={tenantId} accent={ACCENT} /> : null)}
    </div>
  )
}
