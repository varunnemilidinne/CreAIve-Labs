"use client"

import { useEffect, useState } from "react"
import { supabase } from "@/lib/supabase"
import { Star, Send, Copy, Check, Link2, ExternalLink, Loader2 } from "lucide-react"

interface ReviewRequest {
  id: string
  customer_name: string | null
  customer_phone: string
  sent_at: string
}

const ACCENT = "#6366f1"

export default function UniversalReviews() {
  const [tenantId, setTenantId] = useState<string | null>(null)
  const [googleLink, setGoogleLink] = useState<string | null>(null)
  const [autoReview, setAutoReview] = useState(false)
  const [togglingAuto, setTogglingAuto] = useState(false)
  const [history, setHistory] = useState<ReviewRequest[]>([])
  const [loading, setLoading] = useState(true)
  const [copied, setCopied] = useState(false)
  const [editingLink, setEditingLink] = useState(false)
  const [newLink, setNewLink] = useState("")
  const [savingLink, setSavingLink] = useState(false)
  const [manualForm, setManualForm] = useState({ name: "", phone: "" })
  const [manualSending, setManualSending] = useState(false)
  const [manualSent, setManualSent] = useState(false)
  const [reviewText, setReviewText] = useState("")
  const [replyDraft, setReplyDraft] = useState("")
  const [generatingReply, setGeneratingReply] = useState(false)
  const [replyCopied, setReplyCopied] = useState(false)

  useEffect(() => {
    supabase.auth.getUser().then(async ({ data }) => {
      if (!data.user) { window.location.href = "/login"; return }
      const { data: profile } = await supabase.from("profiles").select("tenant_id").eq("id", data.user.id).single()
      const tid = profile?.tenant_id
      if (!tid) { setLoading(false); return }
      setTenantId(tid)

      const [tenantRes, settingsRes, historyRes] = await Promise.all([
        supabase.from("tenants").select("google_review_link").eq("id", tid).maybeSingle(),
        supabase.from("tenant_settings").select("feature_reviews").eq("tenant_id", tid).maybeSingle(),
        supabase.from("review_requests").select("id,customer_name,customer_phone,sent_at").eq("tenant_id", tid).order("sent_at", { ascending: false }).limit(50),
      ])

      setGoogleLink(tenantRes.data?.google_review_link ?? null)
      setNewLink(tenantRes.data?.google_review_link ?? "")
      setAutoReview(settingsRes.data?.feature_reviews ?? false)
      setHistory(historyRes.data ?? [])
      setLoading(false)
    })
  }, [])

  async function saveLink() {
    if (!tenantId) return
    setSavingLink(true)
    await supabase.from("tenants").update({ google_review_link: newLink.trim() }).eq("id", tenantId)
    setGoogleLink(newLink.trim())
    setEditingLink(false)
    setSavingLink(false)
  }

  async function toggleAuto() {
    if (!tenantId) return
    setTogglingAuto(true)
    const next = !autoReview
    await supabase.from("tenant_settings").upsert(
      { tenant_id: tenantId, feature_reviews: next, updated_at: new Date().toISOString() },
      { onConflict: "tenant_id" }
    )
    setAutoReview(next)
    setTogglingAuto(false)
  }

  async function sendManual() {
    if (!tenantId || !manualForm.phone.trim()) return
    setManualSending(true)
    await fetch("/api/reviews/send", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ tenantId, customerName: manualForm.name, customerPhone: manualForm.phone }),
    })
    setManualSent(true)
    setManualForm({ name: "", phone: "" })
    setManualSending(false)
    setTimeout(() => setManualSent(false), 3000)
    const { data } = await supabase.from("review_requests").select("id,customer_name,customer_phone,sent_at").eq("tenant_id", tenantId).order("sent_at", { ascending: false }).limit(50)
    setHistory(data ?? [])
  }

  async function generateReply() {
    if (!reviewText.trim()) return
    setGeneratingReply(true)
    setReplyDraft("")
    const res = await fetch("/api/ai/review-reply", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ review: reviewText, businessName: "your business" }),
    })
    const data = await res.json()
    setReplyDraft(data.reply ?? "")
    setGeneratingReply(false)
  }

  async function copyReply() {
    await navigator.clipboard.writeText(replyDraft)
    setReplyCopied(true)
    setTimeout(() => setReplyCopied(false), 2000)
  }

  if (loading) return (
    <div style={{ display: "flex", alignItems: "center", justifyContent: "center", minHeight: "60vh", gap: 10 }}>
      <Loader2 size={22} color={ACCENT} style={{ animation: "spin 1s linear infinite" }} />
      <style>{`@keyframes spin{from{transform:rotate(0deg)}to{transform:rotate(360deg)}}`}</style>
    </div>
  )

  return (
    <div style={{ padding: "24px 20px", maxWidth: 740, margin: "0 auto" }}>
      <div style={{ marginBottom: 24 }}>
        <h1 style={{ fontSize: 22, fontWeight: 900, marginBottom: 4 }}>Reviews</h1>
        <p style={{ color: "#444", fontSize: 13, margin: 0 }}>Collect Google reviews automatically after appointments.</p>
      </div>

      {/* Google review link */}
      <div style={{ background: "#0a0a0a", border: "1px solid #111", borderRadius: 14, padding: 20, marginBottom: 16 }}>
        <div style={{ fontSize: 11, color: "#444", fontWeight: 700, textTransform: "uppercase", letterSpacing: 0.5, marginBottom: 12 }}>
          Google Review Link
        </div>

        {editingLink ? (
          <div style={{ display: "flex", gap: 10 }}>
            <input
              autoFocus
              value={newLink}
              onChange={e => setNewLink(e.target.value)}
              placeholder="https://g.page/r/your-business/review"
              style={{ flex: 1, background: "#111", border: `1px solid ${ACCENT}55`, borderRadius: 8, padding: "10px 14px", color: "#fff", fontSize: 13, outline: "none" }}
            />
            <button onClick={saveLink} disabled={savingLink}
              style={{ background: ACCENT + "22", border: `1px solid ${ACCENT}55`, borderRadius: 8, padding: "10px 16px", color: ACCENT, fontSize: 13, fontWeight: 700, cursor: "pointer" }}>
              {savingLink ? "..." : "Save"}
            </button>
            <button onClick={() => setEditingLink(false)}
              style={{ background: "#111", border: "1px solid #222", borderRadius: 8, padding: "10px 14px", color: "#555", fontSize: 13, cursor: "pointer" }}>
              Cancel
            </button>
          </div>
        ) : googleLink ? (
          <div style={{ display: "flex", alignItems: "center", gap: 10 }}>
            <Link2 size={16} color="#50c8a0" />
            <span style={{ fontSize: 13, color: "#888", flex: 1, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>{googleLink}</span>
            <button onClick={() => { navigator.clipboard.writeText(googleLink); setCopied(true); setTimeout(() => setCopied(false), 2000) }}
              style={{ background: "none", border: "none", color: "#555", cursor: "pointer", padding: 4 }}>
              {copied ? <Check size={14} color="#50c8a0" /> : <Copy size={14} />}
            </button>
            <a href={googleLink} target="_blank" rel="noreferrer" style={{ color: "#555" }}>
              <ExternalLink size={14} />
            </a>
            <button onClick={() => setEditingLink(true)}
              style={{ background: "#111", border: "1px solid #1a1a1a", borderRadius: 8, padding: "6px 12px", color: "#666", fontSize: 11, cursor: "pointer" }}>
              Edit
            </button>
          </div>
        ) : (
          <div style={{ display: "flex", alignItems: "center", gap: 10 }}>
            <span style={{ fontSize: 13, color: "#444", flex: 1 }}>No review link set yet.</span>
            <button onClick={() => setEditingLink(true)}
              style={{ background: ACCENT + "22", border: `1px solid ${ACCENT}55`, borderRadius: 8, padding: "8px 16px", color: ACCENT, fontSize: 12, fontWeight: 700, cursor: "pointer" }}>
              + Add Link
            </button>
          </div>
        )}
      </div>

      {/* Auto-review toggle */}
      <div style={{ background: "#0a0a0a", border: `1px solid ${autoReview ? "#50c8a044" : "#111"}`, borderRadius: 14, padding: 20, marginBottom: 16 }}>
        <div style={{ display: "flex", alignItems: "center", gap: 14 }}>
          <div style={{ flex: 1 }}>
            <div style={{ fontSize: 14, fontWeight: 700, color: "#fff", marginBottom: 3 }}>Auto-send after appointment</div>
            <div style={{ fontSize: 12, color: "#555" }}>
              {autoReview
                ? googleLink ? "ON — customers get a review SMS when their appointment is marked done" : "ON but no Google link set above"
                : "OFF — no review SMS will be sent automatically"}
            </div>
          </div>
          <button onClick={toggleAuto} disabled={togglingAuto}
            style={{ flexShrink: 0, width: 48, height: 26, borderRadius: 13, background: autoReview ? "#50c8a0" : "#333", border: "none", cursor: "pointer", position: "relative", opacity: togglingAuto ? 0.6 : 1 }}>
            <span style={{ position: "absolute", top: 3, left: autoReview ? 25 : 3, width: 20, height: 20, borderRadius: "50%", background: "#fff", transition: "left 0.2s" }} />
          </button>
        </div>
      </div>

      {/* Manual send */}
      <div style={{ background: "#0a0a0a", border: "1px solid #111", borderRadius: 14, padding: 20, marginBottom: 16 }}>
        <div style={{ fontSize: 11, color: "#444", fontWeight: 700, textTransform: "uppercase", letterSpacing: 0.5, marginBottom: 14 }}>
          Send Review Request Manually
        </div>
        <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 10, marginBottom: 12 }}>
          <input
            value={manualForm.name}
            onChange={e => setManualForm(f => ({ ...f, name: e.target.value }))}
            placeholder="Customer name"
            style={{ background: "#111", border: "1px solid #1a1a1a", borderRadius: 8, padding: "10px 14px", color: "#fff", fontSize: 13, outline: "none" }}
          />
          <input
            value={manualForm.phone}
            onChange={e => setManualForm(f => ({ ...f, phone: e.target.value }))}
            placeholder="+1 555 0000"
            style={{ background: "#111", border: "1px solid #1a1a1a", borderRadius: 8, padding: "10px 14px", color: "#fff", fontSize: 13, outline: "none" }}
          />
        </div>
        <button onClick={sendManual} disabled={manualSending || !manualForm.phone.trim()}
          style={{
            background: manualForm.phone.trim() ? ACCENT + "22" : "#0a0a0a",
            border: `1px solid ${manualForm.phone.trim() ? ACCENT + "55" : "#111"}`,
            borderRadius: 8, padding: "10px 20px", color: manualForm.phone.trim() ? ACCENT : "#333",
            fontSize: 13, fontWeight: 700, cursor: manualForm.phone.trim() ? "pointer" : "not-allowed",
            display: "flex", alignItems: "center", gap: 8,
          }}>
          {manualSending ? <Loader2 size={14} style={{ animation: "spin 1s linear infinite" }} /> : <Send size={14} />}
          {manualSent ? "Sent!" : manualSending ? "Sending..." : "Send Review SMS"}
        </button>
      </div>

      {/* AI reply drafter */}
      <div style={{ background: "#0a0a0a", border: "1px solid #111", borderRadius: 14, padding: 20, marginBottom: 16 }}>
        <div style={{ fontSize: 11, color: "#444", fontWeight: 700, textTransform: "uppercase", letterSpacing: 0.5, marginBottom: 14 }}>
          AI Reply Drafter
        </div>
        <div style={{ fontSize: 12, color: "#555", marginBottom: 10 }}>Paste a customer review — get a professional reply in seconds.</div>
        <textarea
          value={reviewText}
          onChange={e => setReviewText(e.target.value)}
          placeholder="Paste the review text here..."
          rows={3}
          style={{ width: "100%", background: "#111", border: "1px solid #1a1a1a", borderRadius: 8, padding: "12px 14px", color: "#fff", fontSize: 13, outline: "none", resize: "vertical", fontFamily: "inherit", boxSizing: "border-box" }}
        />
        <button onClick={generateReply} disabled={generatingReply || !reviewText.trim()}
          style={{ marginTop: 10, background: reviewText.trim() ? ACCENT + "22" : "#0a0a0a", border: `1px solid ${reviewText.trim() ? ACCENT + "55" : "#111"}`, borderRadius: 8, padding: "10px 20px", color: reviewText.trim() ? ACCENT : "#333", fontSize: 13, fontWeight: 700, cursor: reviewText.trim() ? "pointer" : "not-allowed", display: "flex", alignItems: "center", gap: 8 }}>
          {generatingReply ? <Loader2 size={14} style={{ animation: "spin 1s linear infinite" }} /> : <Star size={14} />}
          {generatingReply ? "Generating..." : "Draft Reply"}
        </button>
        {replyDraft && (
          <div style={{ marginTop: 14, background: "#111", border: "1px solid #1a1a1a", borderRadius: 10, padding: "14px 16px" }}>
            <p style={{ fontSize: 13, color: "#ccc", lineHeight: 1.6, margin: "0 0 12px" }}>{replyDraft}</p>
            <button onClick={copyReply}
              style={{ background: "none", border: "1px solid #222", borderRadius: 6, padding: "5px 12px", color: "#555", fontSize: 11, cursor: "pointer", display: "flex", alignItems: "center", gap: 5 }}>
              {replyCopied ? <Check size={12} color="#50c8a0" /> : <Copy size={12} />}
              {replyCopied ? "Copied!" : "Copy"}
            </button>
          </div>
        )}
      </div>

      {/* History */}
      {history.length > 0 && (
        <div style={{ background: "#0a0a0a", border: "1px solid #111", borderRadius: 14, overflow: "hidden" }}>
          <div style={{ padding: "12px 20px", borderBottom: "1px solid #111" }}>
            <span style={{ fontSize: 12, fontWeight: 700, color: "#444", textTransform: "uppercase", letterSpacing: 0.5 }}>
              Sent — {history.length} requests
            </span>
          </div>
          {history.map((r, i) => (
            <div key={r.id} style={{ padding: "14px 20px", borderBottom: i < history.length - 1 ? "1px solid #0d0d0d" : "none", display: "flex", justifyContent: "space-between", alignItems: "center" }}>
              <div>
                <div style={{ fontSize: 13, fontWeight: 600, color: "#ccc", marginBottom: 2 }}>{r.customer_name || "Unknown"}</div>
                <div style={{ fontSize: 12, color: "#444" }}>{r.customer_phone}</div>
              </div>
              <div style={{ fontSize: 11, color: "#333" }}>{new Date(r.sent_at).toLocaleDateString()}</div>
            </div>
          ))}
        </div>
      )}
    </div>
  )
}
