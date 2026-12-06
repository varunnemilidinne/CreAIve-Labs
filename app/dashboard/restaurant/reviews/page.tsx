"use client"

import { useEffect, useState } from "react"
import { supabase } from "@/lib/supabase"
import { Star, Send, Copy, Check, Link2, ExternalLink, Phone, Loader2, MessageSquare, Zap, Sparkles } from "lucide-react"

interface ReviewRequest {
  id: string
  tenant_id: string
  customer_phone: string
  customer_name: string | null
  business_name: string | null
  business_type: string | null
  google_link: string | null
  sent_at: string
}

interface CompletedOrder {
  id: string
  customer_phone: string
  items: any
  created_at: string
}

export default function RestaurantReviews() {
  const [googleLink, setGoogleLink] = useState<string | null>(null)
  const [tenantId, setTenantId] = useState<string | null>(null)
  const [tenantName, setTenantName] = useState<string>("")
  const [reviews, setReviews] = useState<ReviewRequest[]>([])
  const [completed, setCompleted] = useState<CompletedOrder[]>([])
  const [loading, setLoading] = useState(true)
  const [sending, setSending] = useState<string | null>(null)
  const [copied, setCopied] = useState(false)
  const [editingLink, setEditingLink] = useState(false)
  const [newLink, setNewLink] = useState("")
  const [savingLink, setSavingLink] = useState(false)

  const [autoReview, setAutoReview] = useState(false)
  const [togglingAuto, setTogglingAuto] = useState(false)
  const [reviewText, setReviewText] = useState("")
  const [replyDraft, setReplyDraft] = useState("")
  const [generatingReply, setGeneratingReply] = useState(false)
  const [replyCopied, setReplyCopied] = useState(false)
  const [manualForm, setManualForm] = useState({ name: "", phone: "" })
  const [manualSending, setManualSending] = useState(false)
  const [manualSent, setManualSent] = useState(false)

  useEffect(() => {
    supabase.auth.getUser().then(async ({ data }) => {
      if (!data.user) return
      const { data: profile } = await supabase.from("profiles").select("tenant_id").eq("id", data.user.id).single()
      const tid = profile?.tenant_id
      setTenantId(tid ?? null)

      if (tid) {
        const { data: tenant } = await supabase.from("tenants").select("name, google_review_link").eq("id", tid).maybeSingle()
        setGoogleLink(tenant?.google_review_link ?? null)
        setTenantName(tenant?.name ?? "")
        setNewLink(tenant?.google_review_link ?? "")
        const { data: { session } } = await supabase.auth.getSession()
        if (session?.access_token) {
          const sfRes = await fetch("/api/restaurant/feature-settings", { headers: { Authorization: `Bearer ${session.access_token}` } })
          if (sfRes.ok) { const sf = await sfRes.json(); setAutoReview(sf.feature_reviews ?? false) }
        }
      }

      if (!tid) { setLoading(false); return }
      const [reviewsRes, ordersRes] = await Promise.all([
        supabase.from("review_requests").select("*").eq("tenant_id", tid).order("sent_at", { ascending: false }).limit(50),
        supabase.from("orders").select("id,customer_phone,items,created_at").eq("status", "completed").eq("tenant_id", tid).order("created_at", { ascending: false }).limit(30),
      ])
      setReviews(reviewsRes.data ?? [])
      setCompleted(ordersRes.data ?? [])
      setLoading(false)
    })
  }, [])

  async function sendReview(customerName: string, customerPhone: string, orderId?: string) {
    if (!googleLink) { alert("Set your Google review link first."); return }
    const key = orderId ?? customerPhone
    setSending(key)
    try {
      const { data: { session } } = await supabase.auth.getSession()
      const res = await fetch("/api/restaurant/send-review", {
        method: "POST",
        headers: { "Content-Type": "application/json", "Authorization": `Bearer ${session?.access_token}` },
        body: JSON.stringify({ customerName, customerPhone, googleLink, businessName: tenantName, tenantId }),
      })
      if (res.ok) {
        await supabase.from("review_requests").insert([{
          tenant_id: tenantId,
          customer_phone: customerPhone,
          customer_name: customerName || null,
          business_name: tenantName,
          business_type: "restaurant",
          google_link: googleLink,
          sent_at: new Date().toISOString(),
        }])
        const { data } = await supabase.from("review_requests").select("*").order("sent_at", { ascending: false }).limit(50)
        setReviews(data ?? [])
      } else {
        alert("Failed to send. Check your Twilio settings.")
      }
    } finally { setSending(null) }
  }

  async function sendManual(e: React.FormEvent) {
    e.preventDefault()
    setManualSending(true)
    await sendReview(manualForm.name, manualForm.phone)
    setManualForm({ name: "", phone: "" })
    setManualSending(false)
    setManualSent(true)
    setTimeout(() => setManualSent(false), 3000)
  }

  async function toggleAutoReview() {
    if (!tenantId) return
    setTogglingAuto(true)
    const next = !autoReview
    setAutoReview(next)
    try {
      const { data: { session } } = await supabase.auth.getSession()
      const res = await fetch("/api/restaurant/feature-settings", {
        method: "POST",
        headers: { "Content-Type": "application/json", Authorization: `Bearer ${session?.access_token}` },
        body: JSON.stringify({ feature_reviews: next }),
      })
      if (!res.ok) { setAutoReview(!next) }
    } catch { setAutoReview(!next) }
    setTogglingAuto(false)
  }

  async function saveGoogleLink() {
    if (!tenantId) return
    setSavingLink(true)
    await supabase.from("tenants").update({ google_review_link: newLink || null }).eq("id", tenantId)
    setGoogleLink(newLink || null)
    setEditingLink(false)
    setSavingLink(false)
  }

  function copy(text: string) {
    navigator.clipboard.writeText(text)
    setCopied(true)
    setTimeout(() => setCopied(false), 2000)
  }

  async function generateReply() {
    if (!reviewText.trim()) return
    setGeneratingReply(true); setReplyDraft("")
    try {
      const r = await fetch("/api/ai/review-reply", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ review: reviewText, businessName: tenantName, businessType: "restaurant" }),
      })
      const d = await r.json()
      setReplyDraft(d.reply ?? "")
    } catch {}
    setGeneratingReply(false)
  }

  function copyReply() {
    navigator.clipboard.writeText(replyDraft)
    setReplyCopied(true)
    setTimeout(() => setReplyCopied(false), 2000)
  }

  const sentPhones = new Set(reviews.map(r => r.customer_phone))

  if (loading) return (
    <div className="flex items-center justify-center h-64">
      <Loader2 className="h-6 w-6 animate-spin text-[var(--c-dim)]" />
    </div>
  )

  return (
    <div className="p-4 sm:p-6 max-w-4xl mx-auto w-full">
      <div className="mb-6">
        <h1 className="text-2xl font-extrabold text-[var(--c-text)]">Google Reviews</h1>
        <p className="text-sm text-[var(--c-dim)] mt-1">Send review requests to happy customers after their order</p>
      </div>

      <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 mb-6">
        {[
          { label: "Reviews sent", value: reviews.length, color: "text-white" },
          { label: "This month", value: reviews.filter(r => new Date(r.sent_at) > new Date(Date.now() - 30 * 86400000)).length, color: "text-[#e05555]" },
          { label: "Completed orders", value: completed.length, color: "text-emerald-400" },
        ].map(s => (
          <div key={s.label} className="rounded-xl border border-[var(--c-subtle)] bg-[var(--c-surface)] p-4">
            <div className={`text-2xl font-extrabold mb-1 ${s.color}`}>{s.value}</div>
            <div className="text-xs text-[var(--c-dim)]">{s.label}</div>
          </div>
        ))}
      </div>

      {/* AI Review Reply Drafter */}
      <div className="rounded-2xl border border-[#e05555]/25 bg-[#e05555]/5 p-5 mb-4">
        <div className="flex flex-wrap items-center gap-2 mb-3">
          <Sparkles className="h-4 w-4 text-[#e05555]" />
          <span className="font-bold text-[var(--c-text)] text-sm">AI Reply Drafter</span>
          <span className="text-xs text-[var(--c-dim)]">— paste any Google review, get a perfect reply instantly</span>
        </div>
        <textarea
          value={reviewText}
          onChange={e => setReviewText(e.target.value)}
          placeholder="Paste a customer's Google review here..."
          rows={3}
          className="w-full rounded-xl bg-[var(--c-bg)] border border-[var(--c-border)] px-4 py-3 text-sm text-[var(--c-text)] placeholder-zinc-700 focus:outline-none focus:border-[#e05555]/50 resize-none mb-3"
        />
        <button onClick={generateReply} disabled={generatingReply || !reviewText.trim()}
          className="flex items-center gap-2 px-4 py-2.5 rounded-xl bg-[#e05555]/15 border border-[#e05555]/30 text-[#e05555] font-semibold text-sm hover:bg-[#e05555]/25 transition-colors disabled:opacity-50">
          {generatingReply ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Sparkles className="h-3.5 w-3.5" />}
          {generatingReply ? "Generating..." : "Generate Reply"}
        </button>
        {replyDraft && (
          <div className="mt-4 bg-[var(--c-bg)] border border-[var(--c-border)] rounded-xl p-4">
            <div className="flex items-center justify-between mb-2">
              <span className="text-xs text-[var(--c-dim)] font-semibold uppercase tracking-widest">Your reply</span>
              <button onClick={copyReply} className="flex items-center gap-1.5 text-xs text-[var(--c-muted)] hover:text-[var(--c-text)] transition-colors">
                {replyCopied ? <><Check className="h-3 w-3 text-emerald-400" /><span className="text-emerald-400">Copied!</span></> : <><Copy className="h-3 w-3" />Copy</>}
              </button>
            </div>
            <p className="text-[var(--c-text)] text-sm leading-relaxed">{replyDraft}</p>
          </div>
        )}
      </div>

      {/* Auto-review toggle */}
      <div className={`rounded-2xl border p-5 mb-4 ${autoReview ? "border-emerald-500/30 bg-emerald-500/5" : "border-[var(--c-border)] bg-[var(--c-surface)]"}`}>
        <div className="flex items-center gap-4">
          <div className={`w-10 h-10 rounded-xl flex items-center justify-center flex-shrink-0 ${autoReview ? "bg-emerald-500/15" : "bg-[var(--c-raised)]"}`}>
            <Zap className={`h-5 w-5 ${autoReview ? "text-emerald-400" : "text-[var(--c-dim)]"}`} />
          </div>
          <div className="flex-1 min-w-0">
            <div className="font-bold text-[var(--c-text)] text-sm">Auto Review Requests</div>
            <div className="text-xs text-[var(--c-dim)] mt-0.5">
              {autoReview
                ? "ON — customers automatically get a review text when their order is marked done"
                : "OFF — review texts are sent manually only"}
            </div>
          </div>
          <button onClick={toggleAutoReview} disabled={togglingAuto}
            className={`relative w-12 h-6 rounded-full transition-colors flex-shrink-0 overflow-hidden ${autoReview ? "bg-emerald-500" : "bg-[var(--c-subtle)]"} disabled:opacity-50`}>
            <span className={`absolute top-0.5 w-5 h-5 rounded-full bg-white shadow transition-transform ${autoReview ? "translate-x-6" : "translate-x-0.5"}`} />
          </button>
        </div>
        {autoReview && !googleLink && (
          <div className="mt-3 flex items-center gap-2 rounded-xl bg-amber-500/10 border border-amber-500/20 px-4 py-2.5">
            <span className="text-amber-400 text-lg leading-none"></span>
            <span className="text-amber-300 text-xs font-medium">
              Toggle is ON but <strong>no Google review link is set</strong> — add your link below so reviews can actually be sent.
            </span>
          </div>
        )}
        {autoReview && googleLink && (
          <div className="mt-3 flex items-center gap-2 rounded-xl bg-emerald-500/10 border border-emerald-500/20 px-4 py-2.5">
            <span className="text-emerald-400 text-xs font-medium"> Ready — reviews will auto-send when orders are marked complete</span>
          </div>
        )}
      </div>

      {/* Google review link */}
      <div className="rounded-2xl border border-[var(--c-border)] bg-[var(--c-surface)] p-5 mb-6">
        <div className="flex items-center gap-2 mb-3">
          <Star className="h-4 w-4 text-amber-400" />
          <span className="font-bold text-[var(--c-text)] text-sm">Your Google Review Link</span>
        </div>

        {editingLink ? (
          <div className="flex flex-col sm:flex-row gap-2">
            <input value={newLink} onChange={e => setNewLink(e.target.value)}
              placeholder="https://g.page/r/..."
              className="flex-1 rounded-xl bg-[var(--c-raised)] border border-[var(--c-border)] px-4 py-2.5 text-sm text-[var(--c-text)] placeholder-zinc-700 focus:outline-none focus:border-[#e05555]"
            />
            <div className="flex gap-2">
              <button onClick={() => setEditingLink(false)} className="flex-1 sm:flex-none px-4 py-2.5 rounded-xl border border-[var(--c-border)] text-[var(--c-dim)] text-sm hover:text-[var(--c-text)] transition-colors">Cancel</button>
              <button onClick={saveGoogleLink} disabled={savingLink}
                className="flex-1 sm:flex-none px-4 py-2.5 rounded-xl bg-[#e05555] hover:bg-[#f06565] text-white font-semibold text-sm transition-colors disabled:opacity-50 flex items-center justify-center gap-2">
                {savingLink && <Loader2 className="h-3.5 w-3.5 animate-spin" />} Save
              </button>
            </div>
          </div>
        ) : googleLink ? (
          <div className="flex flex-wrap items-center gap-2">
            <div className="flex-1 min-w-0 flex items-center gap-2 bg-[var(--c-raised)] border border-[var(--c-subtle)] rounded-xl px-4 py-2.5" style={{ minWidth: 0 }}>
              <Link2 className="h-4 w-4 text-[#e05555] flex-shrink-0" />
              <span className="text-sm text-[var(--c-text)] truncate">{googleLink}</span>
            </div>
            <div className="flex items-center gap-2 flex-shrink-0">
              <a href={googleLink} target="_blank" rel="noopener noreferrer"
                className="p-2.5 rounded-xl border border-[var(--c-border)] text-[var(--c-dim)] hover:text-[var(--c-text)] transition-colors">
                <ExternalLink className="h-4 w-4" />
              </a>
              <button onClick={() => copy(googleLink)} className="p-2.5 rounded-xl border border-[var(--c-border)] text-[var(--c-dim)] hover:text-[var(--c-text)] transition-colors">
                {copied ? <Check className="h-4 w-4 text-emerald-400" /> : <Copy className="h-4 w-4" />}
              </button>
              <button onClick={() => setEditingLink(true)} className="px-3 py-2.5 rounded-xl border border-[var(--c-border)] text-[var(--c-dim)] hover:text-[var(--c-text)] text-xs font-medium transition-colors">Edit</button>
            </div>
          </div>
        ) : (
          <div className="rounded-xl border border-dashed border-[var(--c-border)] bg-[var(--c-raised)] p-6 flex flex-col items-center gap-3 text-center">
            <p className="text-[var(--c-dim)] text-sm font-medium">No Google review link set</p>
            <p className="text-[var(--c-faint)] text-xs">Add one so customers know where to leave a review</p>
            <button onClick={() => setEditingLink(true)}
              className="mt-1 px-5 py-2.5 rounded-xl bg-[#e05555] text-white font-bold text-sm hover:bg-[#f06565] transition-colors">
              Add Link
            </button>
          </div>
        )}
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-5 mb-6">
        {/* Completed orders */}
        <div className="rounded-2xl border border-[var(--c-border)] bg-[var(--c-surface)] p-5">
          <div className="flex items-center gap-2 mb-4">
            <MessageSquare className="h-4 w-4 text-emerald-400" />
            <span className="font-bold text-[var(--c-text)] text-sm">Completed Orders</span>
            <span className="ml-auto text-xs text-[var(--c-dim)]">{completed.length} total</span>
          </div>

          {completed.length === 0 ? (
            <p className="text-[var(--c-faint)] text-sm text-center py-6">No completed orders yet</p>
          ) : (
            <div className="space-y-2 max-h-80 overflow-y-auto pr-1">
              {completed.map(order => {
                const alreadySent = sentPhones.has(order.customer_phone)
                const isSending = sending === order.id
                return (
                  <div key={order.id} className="flex items-center gap-3 rounded-xl border border-[var(--c-subtle)] bg-[var(--c-raised)] p-3">
                    <div className="flex-1 min-w-0">
                      <div className="text-[var(--c-text)] text-sm font-semibold truncate">
                        {order.customer_phone}
                      </div>
                      <div className="text-[var(--c-dim)] text-xs truncate">
                        {Array.isArray(order.items) ? order.items.map((i: any) => i.raw || i).join(", ") : (order.items || "Order")} · {new Date(order.created_at).toLocaleDateString()}
                      </div>
                    </div>
                    {alreadySent ? (
                      <span className="text-xs text-emerald-400 bg-emerald-400/8 border border-emerald-400/15 px-2.5 py-1 rounded-full font-semibold flex-shrink-0">
                        Sent 
                      </span>
                    ) : (
                      <button
                        onClick={() => sendReview("", order.customer_phone, order.id)}
                        disabled={!!sending || !googleLink}
                        className="flex items-center gap-1.5 text-xs font-semibold px-3 py-1.5 rounded-lg bg-[#e05555] hover:bg-[#f06565] text-white transition-colors disabled:opacity-50 flex-shrink-0"
                      >
                        {isSending ? <Loader2 className="h-3 w-3 animate-spin" /> : <Send className="h-3 w-3" />}
                        {isSending ? "Sending..." : "Request"}
                      </button>
                    )}
                  </div>
                )
              })}
            </div>
          )}
        </div>

        {/* Manual send */}
        <div className="rounded-2xl border border-[var(--c-border)] bg-[var(--c-surface)] p-5">
          <div className="flex items-center gap-2 mb-4">
            <Phone className="h-4 w-4 text-[#e05555]" />
            <span className="font-bold text-[var(--c-text)] text-sm">Send Manually</span>
          </div>

          {manualSent ? (
            <div className="flex flex-col items-center justify-center py-8 gap-3">
              <div className="w-12 h-12 rounded-full bg-emerald-400/10 border border-emerald-400/20 flex items-center justify-center">
                <Check className="h-6 w-6 text-emerald-400" />
              </div>
              <p className="text-emerald-400 font-semibold">Review request sent!</p>
              <p className="text-[var(--c-dim)] text-xs">The customer will receive an SMS with your Google link</p>
            </div>
          ) : (
            <form onSubmit={sendManual} className="space-y-4">
              <div>
                <label className="text-xs text-[var(--c-dim)] font-medium block mb-1.5">Customer Name</label>
                <input value={manualForm.name} onChange={e => setManualForm(p => ({ ...p, name: e.target.value }))}
                  placeholder="John"
                  className="w-full rounded-xl bg-[var(--c-raised)] border border-[var(--c-border)] px-4 py-2.5 text-sm text-[var(--c-text)] placeholder-zinc-700 focus:outline-none focus:border-[#e05555]"
                />
              </div>
              <div>
                <label className="text-xs text-[var(--c-dim)] font-medium block mb-1.5">Phone Number *</label>
                <input required value={manualForm.phone} onChange={e => setManualForm(p => ({ ...p, phone: e.target.value }))}
                  placeholder="+14105550000"
                  className="w-full rounded-xl bg-[var(--c-raised)] border border-[var(--c-border)] px-4 py-2.5 text-sm text-[var(--c-text)] placeholder-zinc-700 focus:outline-none focus:border-[#e05555]"
                />
              </div>
              <div className="bg-[var(--c-raised)] border border-[var(--c-subtle)] rounded-xl p-3">
                <div className="text-xs text-[var(--c-dim)] font-medium mb-1">Preview message:</div>
                <p className="text-xs text-[var(--c-muted)] leading-relaxed">
                  "Hi {manualForm.name || "[Name]"}! Thank you for dining at {tenantName || "our restaurant"}. We'd love to hear about your experience — could you leave us a quick review? {googleLink || "[Google link]"}"
                </p>
              </div>
              <button type="submit" disabled={manualSending || !googleLink}
                className="w-full py-3 rounded-xl bg-[#e05555] hover:bg-[#f06565] text-white font-bold text-sm transition-colors disabled:opacity-50 flex items-center justify-center gap-2">
                {manualSending ? <Loader2 className="h-4 w-4 animate-spin" /> : <Send className="h-4 w-4" />}
                {manualSending ? "Sending..." : "Send Review Request"}
              </button>
              {!googleLink && <p className="text-xs text-amber-400 text-center">Set your Google review link above first</p>}
            </form>
          )}
        </div>
      </div>

      {reviews.length > 0 && (
        <div className="rounded-2xl border border-[var(--c-border)] bg-[var(--c-surface)] p-5">
          <div className="flex items-center gap-2 mb-4">
            <Star className="h-4 w-4 text-amber-400" />
            <span className="font-bold text-[var(--c-text)] text-sm">Sent History</span>
          </div>
          <div className="space-y-2">
            {reviews.map(r => (
              <div key={r.id} className="flex items-center justify-between gap-3 rounded-xl border border-[var(--c-subtle)] bg-[var(--c-raised)] p-3">
                <div className="min-w-0">
                  <div className="text-[var(--c-text)] text-sm font-medium truncate">{r.customer_name || "Unknown"}</div>
                  <div className="text-[var(--c-dim)] text-xs">{r.customer_phone}</div>
                </div>
                <div className="text-right flex-shrink-0">
                  <div className="text-xs text-[var(--c-dim)]">{new Date(r.sent_at).toLocaleDateString()}</div>
                  <div className="text-xs text-emerald-400 font-semibold">Sent </div>
                </div>
              </div>
            ))}
          </div>
        </div>
      )}
    </div>
  )
}
