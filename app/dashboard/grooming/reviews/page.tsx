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

interface CompletedAppt {
  id: string
  customer_name: string | null
  customer_phone: string
  dog_name: string | null
  service_type: string | null
  created_at: string
}

export default function GroomingReviews() {
  const [googleLink, setGoogleLink] = useState<string | null>(null)
  const [tenantId, setTenantId] = useState<string | null>(null)
  const [tenantName, setTenantName] = useState<string>("")
  const [reviews, setReviews] = useState<ReviewRequest[]>([])
  const [completed, setCompleted] = useState<CompletedAppt[]>([])
  const [loading, setLoading] = useState(true)
  const [sending, setSending] = useState<string | null>(null)
  const [copied, setCopied] = useState(false)
  const [editingLink, setEditingLink] = useState(false)
  const [newLink, setNewLink] = useState("")
  const [savingLink, setSavingLink] = useState(false)
  const [autoReview, setAutoReview] = useState(false)
  const [togglingAuto, setTogglingAuto] = useState(false)

  // Review reply drafter
  const [reviewText, setReviewText] = useState("")
  const [replyDraft, setReplyDraft] = useState("")
  const [generatingReply, setGeneratingReply] = useState(false)
  const [replyCopied, setReplyCopied] = useState(false)

  // Manual send form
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
        const { data: settings } = await supabase.from("tenant_settings").select("feature_reviews").eq("tenant_id", tid).maybeSingle()
        setAutoReview(settings?.feature_reviews ?? false)
      }

      const [reviewsRes, apptRes] = await Promise.all([
        supabase.from("review_requests").select("*").eq("tenant_id", profile?.tenant_id).order("sent_at", { ascending: false }).limit(50),
        supabase.from("grooming_appointments").select("id,customer_name,customer_phone,dog_name,service_type,created_at")
          .eq("tenant_id", profile?.tenant_id).eq("status", "completed").order("created_at", { ascending: false }).limit(30),
      ])
      setReviews(reviewsRes.data ?? [])
      setCompleted(apptRes.data ?? [])
      setLoading(false)
    })
  }, [])

  async function sendReview(customerName: string, customerPhone: string, appointmentId?: string) {
    if (!googleLink) { alert("Set your Google review link first."); return }
    const key = appointmentId ?? customerPhone
    setSending(key)
    try {
      const { data: { session } } = await supabase.auth.getSession()
      const res = await fetch("/api/grooming/send-review", {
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
          business_type: "grooming",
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
    await supabase.from("tenant_settings").upsert({ tenant_id: tenantId, feature_reviews: next, updated_at: new Date().toISOString() }, { onConflict: "tenant_id" })
    setAutoReview(next)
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
    setGeneratingReply(true)
    setReplyDraft("")
    try {
      const r = await fetch("/api/ai/review-reply", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ review: reviewText, businessName: tenantName, businessType: "grooming" }),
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
      <Loader2 className="h-6 w-6 animate-spin text-zinc-600" />
    </div>
  )

  return (
    <div className="p-6 max-w-4xl">
      {/* Header */}
      <div className="mb-6">
        <h1 className="text-2xl font-extrabold text-white">Google Reviews</h1>
        <p className="text-sm text-zinc-500 mt-1">Send review requests to happy customers after their appointment</p>
      </div>

      {/* Stats */}
      <div className="grid grid-cols-3 gap-3 mb-6">
        {[
          { label: "Reviews sent", value: reviews.length, color: "text-white" },
          { label: "This month", value: reviews.filter(r => new Date(r.sent_at) > new Date(Date.now() - 30 * 86400000)).length, color: "text-[#c47a2b]" },
          { label: "Completed appointments", value: completed.length, color: "text-emerald-400" },
        ].map(s => (
          <div key={s.label} className="rounded-xl border border-white/6 bg-[#0c0c0c] p-4">
            <div className={`text-2xl font-extrabold mb-1 ${s.color}`}>{s.value}</div>
            <div className="text-xs text-zinc-500">{s.label}</div>
          </div>
        ))}
      </div>

      {/* AI Review Reply Drafter */}
      <div className="rounded-2xl border border-[#c47a2b]/25 bg-[#c47a2b]/5 p-5 mb-4">
        <div className="flex items-center gap-2 mb-3">
          <Sparkles className="h-4 w-4 text-[#c47a2b]" />
          <span className="font-bold text-white text-sm">AI Reply Drafter</span>
          <span className="text-xs text-zinc-500 ml-1">— paste any Google review, get a perfect reply instantly</span>
        </div>
        <textarea
          value={reviewText}
          onChange={e => setReviewText(e.target.value)}
          placeholder="Paste a customer's Google review here..."
          rows={3}
          className="w-full rounded-xl bg-[#0a0a0a] border border-white/8 px-4 py-3 text-sm text-white placeholder-zinc-700 focus:outline-none focus:border-[#c47a2b]/50 resize-none mb-3"
        />
        <button onClick={generateReply} disabled={generatingReply || !reviewText.trim()}
          className="flex items-center gap-2 px-4 py-2.5 rounded-xl bg-[#c47a2b]/20 border border-[#c47a2b]/35 text-[#c47a2b] font-semibold text-sm hover:bg-[#c47a2b]/30 transition-colors disabled:opacity-50">
          {generatingReply ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Sparkles className="h-3.5 w-3.5" />}
          {generatingReply ? "Generating..." : "Generate Reply"}
        </button>
        {replyDraft && (
          <div className="mt-4 bg-[#0a0a0a] border border-white/8 rounded-xl p-4">
            <div className="flex items-center justify-between mb-2">
              <span className="text-xs text-zinc-500 font-semibold uppercase tracking-widest">Your reply</span>
              <button onClick={copyReply} className="flex items-center gap-1.5 text-xs text-zinc-400 hover:text-white transition-colors">
                {replyCopied ? <><Check className="h-3 w-3 text-emerald-400" /><span className="text-emerald-400">Copied!</span></> : <><Copy className="h-3 w-3" />Copy</>}
              </button>
            </div>
            <p className="text-zinc-200 text-sm leading-relaxed">{replyDraft}</p>
          </div>
        )}
      </div>

      {/* Auto-review toggle */}
      <div className={`rounded-2xl border p-5 mb-4 flex items-center gap-4 ${autoReview ? "border-emerald-500/30 bg-emerald-500/5" : "border-white/8 bg-[#0c0c0c]"}`}>
        <div className={`w-10 h-10 rounded-xl flex items-center justify-center flex-shrink-0 ${autoReview ? "bg-emerald-500/15" : "bg-white/5"}`}>
          <Zap className={`h-5 w-5 ${autoReview ? "text-emerald-400" : "text-zinc-600"}`} />
        </div>
        <div className="flex-1 min-w-0">
          <div className="font-bold text-white text-sm">Auto Review Requests</div>
          <div className="text-xs text-zinc-500 mt-0.5">
            {autoReview
              ? "ON — customers automatically get a review text when their appointment is marked done"
              : "OFF — review texts are sent manually only"}
          </div>
        </div>
        <button onClick={toggleAutoReview} disabled={togglingAuto}
          className={`relative w-12 h-6 rounded-full transition-colors flex-shrink-0 overflow-hidden ${autoReview ? "bg-emerald-500" : "bg-zinc-700"} disabled:opacity-50`}>
          <span className={`absolute top-0.5 w-5 h-5 rounded-full bg-white shadow transition-transform ${autoReview ? "translate-x-6" : "translate-x-0.5"}`} />
        </button>
      </div>

      {/* Google review link card */}
      <div className="rounded-2xl border border-white/8 bg-[#0c0c0c] p-5 mb-6">
        <div className="flex items-center gap-2 mb-3">
          <Star className="h-4 w-4 text-amber-400" />
          <span className="font-bold text-white text-sm">Your Google Review Link</span>
        </div>

        {editingLink ? (
          <div className="flex gap-2">
            <input
              value={newLink}
              onChange={e => setNewLink(e.target.value)}
              placeholder="https://g.page/r/..."
              className="flex-1 rounded-xl bg-[#161616] border border-white/8 px-4 py-2.5 text-sm text-white placeholder-zinc-700 focus:outline-none focus:border-[#c47a2b]"
            />
            <button onClick={() => setEditingLink(false)} className="px-4 py-2.5 rounded-xl border border-white/8 text-zinc-500 text-sm hover:text-white transition-colors">Cancel</button>
            <button onClick={saveGoogleLink} disabled={savingLink}
              className="px-4 py-2.5 rounded-xl bg-[#c47a2b] hover:bg-[#d48a3b] text-white font-semibold text-sm transition-colors disabled:opacity-50 flex items-center gap-2">
              {savingLink && <Loader2 className="h-3.5 w-3.5 animate-spin" />} Save
            </button>
          </div>
        ) : googleLink ? (
          <div className="flex items-center gap-2">
            <div className="flex-1 flex items-center gap-2 bg-[#161616] border border-white/6 rounded-xl px-4 py-2.5 min-w-0">
              <Link2 className="h-4 w-4 text-[#c47a2b] flex-shrink-0" />
              <span className="text-sm text-zinc-300 truncate">{googleLink}</span>
            </div>
            <a href={googleLink} target="_blank" rel="noopener noreferrer"
              className="p-2.5 rounded-xl border border-white/8 text-zinc-500 hover:text-white transition-colors">
              <ExternalLink className="h-4 w-4" />
            </a>
            <button onClick={() => copy(googleLink)} className="p-2.5 rounded-xl border border-white/8 text-zinc-500 hover:text-white transition-colors">
              {copied ? <Check className="h-4 w-4 text-emerald-400" /> : <Copy className="h-4 w-4" />}
            </button>
            <button onClick={() => setEditingLink(true)} className="px-3 py-2.5 rounded-xl border border-white/8 text-zinc-500 hover:text-white text-xs font-medium transition-colors">Edit</button>
          </div>
        ) : (
          <div className="flex items-center gap-3">
            <div className="flex-1 rounded-xl border border-dashed border-white/10 bg-white/[0.02] p-3 text-center">
              <p className="text-zinc-600 text-sm">No Google review link set</p>
              <p className="text-zinc-700 text-xs mt-0.5">Add one so customers know where to leave a review</p>
            </div>
            <button onClick={() => setEditingLink(true)}
              className="px-4 py-2.5 rounded-xl bg-[#c47a2b]/20 border border-[#c47a2b]/30 text-[#c47a2b] font-semibold text-sm hover:bg-[#c47a2b]/30 transition-colors whitespace-nowrap">
              Add Link
            </button>
          </div>
        )}
      </div>

      <div className="grid lg:grid-cols-2 gap-5 mb-6">
        {/* Send to completed appointments */}
        <div className="rounded-2xl border border-white/8 bg-[#0c0c0c] p-5">
          <div className="flex items-center gap-2 mb-4">
            <MessageSquare className="h-4 w-4 text-emerald-400" />
            <span className="font-bold text-white text-sm">Completed Appointments</span>
            <span className="ml-auto text-xs text-zinc-600">{completed.length} total</span>
          </div>

          {completed.length === 0 ? (
            <p className="text-zinc-700 text-sm text-center py-6">No completed appointments yet</p>
          ) : (
            <div className="space-y-2 max-h-80 overflow-y-auto pr-1">
              {completed.map(appt => {
                const alreadySent = sentPhones.has(appt.customer_phone)
                const isSending = sending === appt.id
                return (
                  <div key={appt.id} className="flex items-center gap-3 rounded-xl border border-white/5 bg-white/[0.02] p-3">
                    <div className="flex-1 min-w-0">
                      <div className="text-white text-sm font-semibold truncate">
                        {appt.customer_name || "Unknown"} · {appt.dog_name || "dog"}
                      </div>
                      <div className="text-zinc-600 text-xs">{appt.customer_phone} · {appt.service_type || "Grooming"}</div>
                    </div>
                    {alreadySent ? (
                      <span className="text-xs text-emerald-400 bg-emerald-400/8 border border-emerald-400/15 px-2.5 py-1 rounded-full font-semibold flex-shrink-0">
                        Sent 
                      </span>
                    ) : (
                      <button
                        onClick={() => sendReview(appt.customer_name ?? "", appt.customer_phone, appt.id)}
                        disabled={!!sending || !googleLink}
                        className="flex items-center gap-1.5 text-xs font-semibold px-3 py-1.5 rounded-lg bg-[#c47a2b] hover:bg-[#d48a3b] text-white transition-colors disabled:opacity-50 flex-shrink-0"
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
        <div className="rounded-2xl border border-white/8 bg-[#0c0c0c] p-5">
          <div className="flex items-center gap-2 mb-4">
            <Phone className="h-4 w-4 text-[#c47a2b]" />
            <span className="font-bold text-white text-sm">Send Manually</span>
          </div>

          {manualSent ? (
            <div className="flex flex-col items-center justify-center py-8 gap-3">
              <div className="w-12 h-12 rounded-full bg-emerald-400/10 border border-emerald-400/20 flex items-center justify-center">
                <Check className="h-6 w-6 text-emerald-400" />
              </div>
              <p className="text-emerald-400 font-semibold">Review request sent!</p>
              <p className="text-zinc-600 text-xs">The customer will receive an SMS with your Google link</p>
            </div>
          ) : (
            <form onSubmit={sendManual} className="space-y-4">
              <div>
                <label className="text-xs text-zinc-500 font-medium block mb-1.5">Customer Name</label>
                <input
                  value={manualForm.name}
                  onChange={e => setManualForm(p => ({ ...p, name: e.target.value }))}
                  placeholder="Sarah"
                  className="w-full rounded-xl bg-[#161616] border border-white/8 px-4 py-2.5 text-sm text-white placeholder-zinc-700 focus:outline-none focus:border-[#c47a2b]"
                />
              </div>
              <div>
                <label className="text-xs text-zinc-500 font-medium block mb-1.5">Phone Number *</label>
                <input
                  required
                  value={manualForm.phone}
                  onChange={e => setManualForm(p => ({ ...p, phone: e.target.value }))}
                  placeholder="+14105550000"
                  className="w-full rounded-xl bg-[#161616] border border-white/8 px-4 py-2.5 text-sm text-white placeholder-zinc-700 focus:outline-none focus:border-[#c47a2b]"
                />
              </div>
              <div className="bg-[#161616] border border-white/5 rounded-xl p-3">
                <div className="text-xs text-zinc-600 font-medium mb-1">Preview message:</div>
                <p className="text-xs text-zinc-400 leading-relaxed">
                  "Hi {manualForm.name || "[Name]"}! We hope {"{"}dog's name{"}"} had a wonderful grooming session at {tenantName || "our salon"}. We'd love to hear how it went — could you spare a minute to leave us a review? {googleLink || "[Google link]"}"
                </p>
              </div>
              <button type="submit" disabled={manualSending || !googleLink}
                className="w-full py-3 rounded-xl bg-[#c47a2b] hover:bg-[#d48a3b] text-white font-bold text-sm transition-colors disabled:opacity-50 flex items-center justify-center gap-2">
                {manualSending ? <Loader2 className="h-4 w-4 animate-spin" /> : <Send className="h-4 w-4" />}
                {manualSending ? "Sending..." : "Send Review Request"}
              </button>
              {!googleLink && <p className="text-xs text-amber-400 text-center">Set your Google review link above first</p>}
            </form>
          )}
        </div>
      </div>

      {/* History */}
      {reviews.length > 0 && (
        <div className="rounded-2xl border border-white/8 bg-[#0c0c0c] p-5">
          <div className="flex items-center gap-2 mb-4">
            <Star className="h-4 w-4 text-amber-400" />
            <span className="font-bold text-white text-sm">Sent History</span>
          </div>
          <div className="space-y-2">
            {reviews.map(r => (
              <div key={r.id} className="flex items-center justify-between gap-3 rounded-xl border border-white/5 bg-white/[0.02] p-3">
                <div className="min-w-0">
                  <div className="text-white text-sm font-medium truncate">{r.customer_name || "Unknown"}</div>
                  <div className="text-zinc-600 text-xs">{r.customer_phone}</div>
                </div>
                <div className="text-right flex-shrink-0">
                  <div className="text-xs text-zinc-500">{new Date(r.sent_at).toLocaleDateString()}</div>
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
