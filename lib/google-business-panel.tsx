"use client"
import { useState } from "react"

export default function GoogleBusinessPanel({ tenantId }: { tenantId: string }) {
  const [postText, setPostText] = useState("")
  const [postType, setPostType] = useState("STANDARD")
  const [posting, setPosting] = useState(false)
  const [hours, setHours] = useState({ mon: "9:00-17:00", tue: "9:00-17:00", wed: "9:00-17:00", thu: "9:00-17:00", fri: "9:00-17:00", sat: "10:00-15:00", sun: "Closed" })
  const [savingHours, setSavingHours] = useState(false)
  const [result, setResult] = useState<string | null>(null)
  const connected = false

  const inp = { width: "100%", background: "var(--c-surface)", border: "1px solid var(--c-border)", borderRadius: 10, padding: "10px 14px", color: "var(--c-text)", fontSize: 13, outline: "none", boxSizing: "border-box" as const }
  const lbl = { fontSize: 11, fontWeight: 700, color: "var(--c-dim)", textTransform: "uppercase" as const, letterSpacing: 0.5, marginBottom: 6, display: "block" }

  async function postUpdate() {
    if (!postText.trim()) return
    setPosting(true); setResult(null)
    const res = await fetch("/api/google-business/post", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ tenantId, text: postText, topicType: postType }),
    })
    const json = await res.json()
    setResult(json.error ? `Error: ${json.error}` : "Posted to Google Business!")
    setPosting(false)
  }

  async function updateHours() {
    setSavingHours(true); setResult(null)
    const res = await fetch("/api/google-business/hours", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ tenantId, hours }),
    })
    const json = await res.json()
    setResult(json.error ? `Error: ${json.error}` : "Business hours updated!")
    setSavingHours(false)
  }

  return (
    <div>
      <div style={{ display: "flex", justifyContent: "space-between", alignItems: "flex-start", marginBottom: 20 }}>
        <div>
          <div style={{ fontSize: 15, fontWeight: 800, color: "var(--c-text)", marginBottom: 4 }}>Google Business</div>
          <div style={{ fontSize: 12, color: "var(--c-dim)" }}>Post updates, manage hours, and auto-respond to reviews</div>
        </div>
        <div style={{ display: "flex", alignItems: "center", gap: 8, background: connected ? "#1a3a1a" : "var(--c-subtle)", border: `1px solid ${connected ? "#2d6a2d" : "var(--c-faint)"}`, borderRadius: 10, padding: "8px 14px" }}>
          <div style={{ width: 8, height: 8, borderRadius: "50%", background: connected ? "#4ade80" : "var(--c-faint)" }} />
          <span style={{ fontSize: 12, fontWeight: 700, color: connected ? "#4ade80" : "var(--c-dim)" }}>{connected ? "Connected" : "Not Connected"}</span>
        </div>
      </div>

      {!connected && (
        <div style={{ background: "var(--c-surface)", border: "1px solid var(--c-border)", borderRadius: 16, padding: 20, marginBottom: 24, textAlign: "center" }}>
          <div style={{ fontSize: 32, marginBottom: 12 }}>G</div>
          <div style={{ fontSize: 14, fontWeight: 700, color: "var(--c-text)", marginBottom: 8 }}>Connect Google Business Profile</div>
          <div style={{ fontSize: 12, color: "var(--c-dim)", marginBottom: 16, lineHeight: 1.6 }}>Add your Google Business Profile API key in settings to enable auto-posting, hours management, and review responses.</div>
          <div style={{ background: "var(--c-raised)", border: "1px solid var(--c-border)", borderRadius: 10, padding: "12px 16px", fontSize: 12, color: "var(--c-muted)", textAlign: "left", fontFamily: "monospace" }}>
            GOOGLE_BUSINESS_API_KEY=your_key_here
          </div>
        </div>
      )}

      <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 14, marginBottom: 24 }}>
        {[
          { icon: "", title: "Post Updates", desc: "Share news, offers, and events directly to your Google listing" },
          { icon: "", title: "Business Hours", desc: "Update opening hours including holidays and special days" },
          { icon: "", title: "Review Responses", desc: "Auto-reply to Google reviews with AI-generated responses" },
          { icon: "", title: "Insights", desc: "Views, clicks, and calls from your Google Business listing" },
        ].map(f => (
          <div key={f.title} style={{ background: "var(--c-surface)", border: "1px solid var(--c-subtle)", borderRadius: 14, padding: 16, opacity: connected ? 1 : 0.5 }}>
            <div style={{ fontSize: 24, marginBottom: 8 }}>{f.icon}</div>
            <div style={{ fontSize: 13, fontWeight: 700, color: "var(--c-text)", marginBottom: 4 }}>{f.title}</div>
            <div style={{ fontSize: 11, color: "var(--c-dim)", lineHeight: 1.5 }}>{f.desc}</div>
          </div>
        ))}
      </div>

      <div style={{ background: "var(--c-surface)", border: "1px solid var(--c-subtle)", borderRadius: 16, padding: 20, marginBottom: 16, opacity: connected ? 1 : 0.4 }}>
        <div style={{ fontSize: 13, fontWeight: 700, color: "var(--c-text)", marginBottom: 14 }}>Post an Update</div>
        <div style={{ marginBottom: 12 }}>
          <label style={lbl}>Post Type</label>
          <select value={postType} onChange={e => setPostType(e.target.value)} disabled={!connected} style={inp}>
            <option value="STANDARD">Standard Update</option>
            <option value="OFFER">Special Offer</option>
            <option value="EVENT">Event</option>
          </select>
        </div>
        <div style={{ marginBottom: 16 }}>
          <label style={lbl}>Message</label>
          <textarea value={postText} onChange={e => setPostText(e.target.value)} disabled={!connected} placeholder="Share what's new with your customers..." rows={3} style={{ ...inp, resize: "vertical" as const }} />
        </div>
        <button onClick={postUpdate} disabled={!connected || posting} style={{ width: "100%", background: "#1a3a5a", border: "1px solid #1a5a8a", borderRadius: 10, padding: "12px 0", color: connected ? "#4a9edd" : "var(--c-faint)", fontSize: 13, fontWeight: 700, cursor: connected ? "pointer" : "not-allowed" }}>
          {posting ? "Posting..." : "Post to Google Business"}
        </button>
      </div>

      <div style={{ background: "var(--c-surface)", border: "1px solid var(--c-subtle)", borderRadius: 16, padding: 20, opacity: connected ? 1 : 0.4 }}>
        <div style={{ fontSize: 13, fontWeight: 700, color: "var(--c-text)", marginBottom: 14 }}>Business Hours</div>
        <div style={{ display: "grid", gridTemplateColumns: "80px 1fr", gap: "8px 12px", alignItems: "center", marginBottom: 16 }}>
          {(Object.entries(hours) as [string, string][]).map(([day, time]) => (
            <div key={day} style={{ display: "contents" }}>
              <div style={{ fontSize: 12, color: "var(--c-dim)", fontWeight: 700, textTransform: "capitalize" }}>{day}</div>
              <input value={time} onChange={e => setHours(h => ({ ...h, [day]: e.target.value }))} disabled={!connected} placeholder="9:00-17:00" style={{ ...inp, padding: "8px 12px" }} />
            </div>
          ))}
        </div>
        <button onClick={updateHours} disabled={!connected || savingHours} style={{ width: "100%", background: "#1a3a5a", border: "1px solid #1a5a8a", borderRadius: 10, padding: "12px 0", color: connected ? "#4a9edd" : "var(--c-faint)", fontSize: 13, fontWeight: 700, cursor: connected ? "pointer" : "not-allowed" }}>
          {savingHours ? "Saving..." : "Update Hours"}
        </button>
      </div>

      {result && <div style={{ marginTop: 14, padding: "12px 16px", background: result.startsWith("Error") ? "#1a0a0a" : "#0a1a0a", border: `1px solid ${result.startsWith("Error") ? "#4a1a1a" : "#1a4a1a"}`, borderRadius: 10, fontSize: 13, color: result.startsWith("Error") ? "#f87171" : "#4ade80" }}>{result}</div>}
    </div>
  )
}
