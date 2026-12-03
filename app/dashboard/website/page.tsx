"use client"

import { useEffect, useRef, useState } from "react"
import { supabase } from "@/lib/supabase"

interface Message {
  role: "agent" | "user"
  text: string
}

interface SiteData {
  businessName: string
  slug: string
  tagline: string
  heroHeadline: string
  heroSubheadline: string
  about: string
  cta: string
  items: { name: string; price: string; desc: string }[]
  hours: string
  phone: string
  address: string
  color: string
  businessType: string
}

const PLACEHOLDER: Record<string, string> = {
  ask_desc: "Describe what your business sells or offers...",
  ask_hours: "e.g. Mon–Fri 9am–6pm, Sat 10am–4pm",
  ask_web: "Paste your website link, or type 'no'",
  check_web: "Paste your website link, or type 'no'",
  ask_menu: "List your items/services with prices...",
  ask_contact: "Phone number and address",
  done: "Your website is live!",
}

function AgentBubble({ text }: { text: string }) {
  const parts = text.split(/(\*\*[^*]+\*\*|\*[^*]+\*)/g)
  return (
    <div style={{ display: "flex", gap: 12, alignItems: "flex-start", maxWidth: "80%" }}>
      <div style={{ width: 34, height: 34, borderRadius: "50%", background: "#1a0000", border: "1px solid #cc202044", display: "flex", alignItems: "center", justifyContent: "center", flexShrink: 0, marginTop: 2 }}>
        <span style={{ fontSize: 14 }}></span>
      </div>
      <div style={{ background: "#0d0d0d", border: "1px solid #1a1a1a", borderRadius: "4px 18px 18px 18px", padding: "14px 18px", fontSize: 14, color: "#ccc", lineHeight: 1.75, whiteSpace: "pre-wrap" }}>
        {parts.map((p, i) => {
          if (p.startsWith("**") && p.endsWith("**")) return <strong key={i} style={{ color: "#e8e8e8" }}>{p.slice(2, -2)}</strong>
          if (p.startsWith("*") && p.endsWith("*")) return <em key={i} style={{ color: "#aaa" }}>{p.slice(1, -1)}</em>
          return <span key={i}>{p}</span>
        })}
      </div>
    </div>
  )
}

function UserBubble({ text }: { text: string }) {
  return (
    <div style={{ display: "flex", justifyContent: "flex-end" }}>
      <div style={{ background: "#800000", borderRadius: "18px 4px 18px 18px", padding: "12px 18px", fontSize: 14, color: "#fff", maxWidth: "75%", lineHeight: 1.65 }}>
        {text}
      </div>
    </div>
  )
}

function WebsitePreview({ site }: { site: SiteData }) {
  const c = site.color || "#e05555"
  return (
    <div style={{ border: `1px solid ${c}33`, borderRadius: 20, overflow: "hidden", background: "#050505" }}>
      {/* Mini nav */}
      <div style={{ background: "#080808", borderBottom: "1px solid #111", padding: "12px 20px", display: "flex", justifyContent: "space-between", alignItems: "center" }}>
        <span style={{ fontWeight: 800, fontSize: 15, color: "#e8e8e8" }}>{site.businessName}</span>
        <span style={{ background: c, color: "#fff", padding: "6px 16px", borderRadius: 8, fontSize: 12, fontWeight: 700 }}>{site.cta}</span>
      </div>
      {/* Hero */}
      <div style={{ padding: "36px 24px", textAlign: "center", background: `radial-gradient(ellipse at 50% 0%, ${c}18 0%, transparent 65%)` }}>
        <div style={{ fontSize: 10, color: c, fontWeight: 700, letterSpacing: 2, textTransform: "uppercase", marginBottom: 10 }}>
          {site.businessType}
        </div>
        <h2 style={{ fontSize: "clamp(20px,3vw,28px)", fontWeight: 900, margin: "0 0 10px", lineHeight: 1.2 }}>{site.heroHeadline}</h2>
        <p style={{ color: "#666", fontSize: 13, margin: "0 0 20px" }}>{site.heroSubheadline}</p>
        <span style={{ background: c, color: "#fff", padding: "10px 24px", borderRadius: 10, fontSize: 13, fontWeight: 700 }}>{site.cta}</span>
      </div>
      {/* About */}
      <div style={{ padding: "20px 24px", borderTop: "1px solid #111", background: "#080808" }}>
        <div style={{ fontSize: 10, color: "#444", letterSpacing: 2, textTransform: "uppercase", marginBottom: 8 }}>About</div>
        <p style={{ color: "#666", fontSize: 12, lineHeight: 1.7, margin: 0 }}>{site.about}</p>
      </div>
      {/* Items preview */}
      {site.items?.length > 0 && (
        <div style={{ padding: "20px 24px", borderTop: "1px solid #111" }}>
          <div style={{ fontSize: 10, color: "#444", letterSpacing: 2, textTransform: "uppercase", marginBottom: 12 }}>
            {site.businessType === "restaurant" ? "Menu" : "Services"}
          </div>
          <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 8 }}>
            {site.items.slice(0, 4).map((item, i) => (
              <div key={i} style={{ background: "#0d0d0d", border: "1px solid #151515", borderRadius: 10, padding: "10px 12px" }}>
                <div style={{ display: "flex", justifyContent: "space-between", gap: 8 }}>
                  <span style={{ fontSize: 12, fontWeight: 700, color: "#ccc" }}>{item.name}</span>
                  {item.price && <span style={{ fontSize: 12, color: c, fontWeight: 800, whiteSpace: "nowrap" }}>{item.price}</span>}
                </div>
                {item.desc && <p style={{ color: "#444", fontSize: 11, margin: "4px 0 0", lineHeight: 1.5 }}>{item.desc}</p>}
              </div>
            ))}
          </div>
        </div>
      )}
      {/* Contact */}
      {(site.hours || site.phone) && (
        <div style={{ padding: "16px 24px", borderTop: "1px solid #111", background: "#080808", display: "flex", gap: 20, flexWrap: "wrap" }}>
          {site.hours && <span style={{ fontSize: 12, color: "#555" }}> {site.hours}</span>}
          {site.phone && <span style={{ fontSize: 12, color: "#555" }}> {site.phone}</span>}
        </div>
      )}
    </div>
  )
}

export default function WebsiteBuilderPage() {
  const [token, setToken] = useState<string | null>(null)
  const [messages, setMessages] = useState<Message[]>([])
  const [input, setInput] = useState("")
  const [step, setStep] = useState("init")
  const [accData, setAccData] = useState<Record<string, any>>({})
  const [loading, setLoading] = useState(false)
  const [website, setWebsite] = useState<SiteData | null>(null)
  const [publishing, setPublishing] = useState(false)
  const [publishedUrl, setPublishedUrl] = useState<string | null>(null)
  const [existingWebsite, setExistingWebsite] = useState<{ slug: string; published: boolean } | null>(null)
  const [copied, setCopied] = useState(false)
  const bottomRef = useRef<HTMLDivElement>(null)

  useEffect(() => {
    supabase.auth.getSession().then(({ data: { session } }) => {
      if (!session) { window.location.href = "/login"; return }
      setToken(session.access_token)
      // Check for existing website
      fetch("/api/website/publish", { headers: { Authorization: `Bearer ${session.access_token}` } })
        .then(r => r.json())
        .then(d => {
          if (d.website) {
            setExistingWebsite({ slug: d.website.slug, published: d.website.published })
            setWebsite(d.website.site_data)
            setPublishedUrl(`/sites/${d.website.slug}`)
          }
        })
        .catch(() => {})
    })
  }, [])

  // Kick off the conversation once token is ready
  useEffect(() => {
    if (!token || messages.length > 0) return
    callAgent(undefined, [], "")
  }, [token])

  useEffect(() => {
    bottomRef.current?.scrollIntoView({ behavior: "smooth" })
  }, [messages, loading])

  // agentMessages: the full Anthropic-format conversation history sent to Claude each turn
  const [agentMessages, setAgentMessages] = useState<any[]>([])
  const [pendingToolId, setPendingToolId] = useState<string>("")

  async function callAgent(userMsg?: string, currentMessages?: any[], toolId?: string) {
    setLoading(true)
    try {
      const res = await fetch("/api/website/agent-v2", {
        method: "POST",
        headers: { "Content-Type": "application/json", Authorization: `Bearer ${token}` },
        body: JSON.stringify({
          messages: currentMessages ?? agentMessages,
          userMessage: userMsg,
          pendingToolId: toolId ?? pendingToolId,
        }),
      })
      const json = await res.json()
      if (json.error) throw new Error(json.error)

      // Update the full conversation history for next turn
      setAgentMessages(json.messages ?? [])

      if (json.type === "question") {
        // Claude is asking the user something
        setMessages(prev => [...prev, { role: "agent", text: json.message }])
        setPendingToolId(json.pendingToolId ?? "")
        setStep("waiting")
      } else if (json.type === "done") {
        // Agent finished — website is live
        setMessages(prev => [...prev, { role: "agent", text: `Your website is live! Hit **Open Live Site** to see it.` }])
        setWebsite(json.website)
        setPublishedUrl(json.url)
        setStep("done")
      }
    } catch (e: any) {
      setMessages(prev => [...prev, { role: "agent", text: `Something went wrong: ${e.message}. Try again.` }])
    } finally {
      setLoading(false)
    }
  }

  function handleSend() {
    const msg = input.trim()
    if (!msg || loading || step === "done") return
    setMessages(prev => [...prev, { role: "user", text: msg }])
    setInput("")
    callAgent(msg, agentMessages, pendingToolId)
  }

  async function handlePublish() {
    if (!website || !token) return
    setPublishing(true)
    try {
      const res = await fetch("/api/website/publish", {
        method: "POST",
        headers: { "Content-Type": "application/json", Authorization: `Bearer ${token}` },
        body: JSON.stringify({ siteData: website }),
      })
      const json = await res.json()
      if (json.error) throw new Error(json.error)
      setPublishedUrl(json.url)
    } catch (e: any) {
      alert("Publish failed: " + e.message)
    } finally {
      setPublishing(false)
    }
  }

  function handleRestart() {
    setMessages([])
    setStep("waiting")
    setAccData({})
    setAgentMessages([])
    setPendingToolId("")
    setWebsite(null)
    setPublishedUrl(null)
    if (token) callAgent(undefined, [], "")
  }

  function copyUrl() {
    const full = `${window.location.origin}${publishedUrl}`
    navigator.clipboard.writeText(full)
    setCopied(true)
    setTimeout(() => setCopied(false), 2000)
  }

  const placeholder = PLACEHOLDER[step] || "Type your answer..."
  const c = website?.color || "#cc2020"

  return (
    <div style={{ background: "#030303", minHeight: "100vh", display: "flex", flexDirection: "column", fontFamily: "system-ui,-apple-system,sans-serif", color: "#fff" }}>

      {/* HEADER */}
      <div style={{ borderBottom: "1px solid #111", padding: "16px 24px", display: "flex", alignItems: "center", justifyContent: "space-between" }}>
        <div>
          <h1 style={{ fontSize: 18, fontWeight: 800, margin: 0 }}>Website Builder</h1>
          <p style={{ fontSize: 12, color: "#444", margin: "3px 0 0" }}>AI builds your business website in minutes</p>
        </div>
        <div style={{ display: "flex", gap: 10, alignItems: "center" }}>
          {existingWebsite && (
            <a href={`/sites/${existingWebsite.slug}`} target="_blank" rel="noreferrer"
              style={{ fontSize: 12, color: "#555", textDecoration: "none", border: "1px solid #1a1a1a", borderRadius: 8, padding: "6px 14px" }}>
              View Live Site ↗
            </a>
          )}
          {messages.length > 1 && (
            <button onClick={handleRestart}
              style={{ fontSize: 12, color: "#555", background: "none", border: "1px solid #1a1a1a", borderRadius: 8, padding: "6px 14px", cursor: "pointer" }}>
              Start Over
            </button>
          )}
        </div>
      </div>

      <div style={{ flex: 1, display: "grid", gridTemplateColumns: website ? "1fr 1fr" : "1fr", gap: 0, minHeight: 0 }}>

        {/* CHAT COLUMN */}
        <div style={{ display: "flex", flexDirection: "column", borderRight: website ? "1px solid #111" : "none" }}>
          {/* Messages */}
          <div style={{ flex: 1, overflowY: "auto", padding: "24px 20px", display: "flex", flexDirection: "column", gap: 16 }}>
            {messages.map((m, i) =>
              m.role === "agent"
                ? <AgentBubble key={i} text={m.text} />
                : <UserBubble key={i} text={m.text} />
            )}
            {loading && (
              <div style={{ display: "flex", gap: 12, alignItems: "flex-start" }}>
                <div style={{ width: 34, height: 34, borderRadius: "50%", background: "#1a0000", border: "1px solid #cc202044", display: "flex", alignItems: "center", justifyContent: "center", flexShrink: 0 }}>
                  <span style={{ fontSize: 14 }}></span>
                </div>
                <div style={{ background: "#0d0d0d", border: "1px solid #1a1a1a", borderRadius: "4px 18px 18px 18px", padding: "14px 20px", display: "flex", gap: 6, alignItems: "center" }}>
                  {[0, 1, 2].map(i => (
                    <div key={i} style={{ width: 7, height: 7, borderRadius: "50%", background: "#333",
                      animation: `pulse 1.2s ease-in-out ${i * 0.2}s infinite` }} />
                  ))}
                </div>
              </div>
            )}
            <div ref={bottomRef} />
          </div>

          {/* Input */}
          {step !== "done" && (
            <div style={{ borderTop: "1px solid #111", padding: "16px 20px", display: "flex", gap: 10 }}>
              <textarea
                value={input}
                onChange={e => setInput(e.target.value)}
                onKeyDown={e => { if (e.key === "Enter" && !e.shiftKey) { e.preventDefault(); handleSend() } }}
                disabled={loading}
                placeholder={placeholder}
                rows={2}
                style={{ flex: 1, background: "#0d0d0d", border: "1px solid #1a1a1a", borderRadius: 12, padding: "12px 16px", color: "#ddd", fontSize: 14, resize: "none", outline: "none", lineHeight: 1.6 }}
              />
              <button
                onClick={handleSend}
                disabled={loading || !input.trim()}
                style={{ background: loading || !input.trim() ? "#111" : "#800000", color: loading || !input.trim() ? "#333" : "#fff", border: "none", borderRadius: 12, padding: "12px 20px", fontWeight: 700, fontSize: 14, cursor: loading || !input.trim() ? "default" : "pointer", transition: "background 0.2s", alignSelf: "flex-end" }}>
                Send
              </button>
            </div>
          )}
        </div>

        {/* PREVIEW COLUMN */}
        {website && (
          <div style={{ overflowY: "auto", padding: "24px 20px", display: "flex", flexDirection: "column", gap: 16 }}>
            <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", marginBottom: 4 }}>
              <span style={{ fontSize: 13, fontWeight: 700, color: "#555", textTransform: "uppercase", letterSpacing: 1 }}>
                Preview
              </span>
              {publishedUrl ? (
                <div style={{ display: "flex", gap: 8 }}>
                  <a href={publishedUrl} target="_blank" rel="noreferrer"
                    style={{ fontSize: 12, color: c, textDecoration: "none", border: `1px solid ${c}44`, borderRadius: 8, padding: "6px 14px", fontWeight: 600 }}>
                    Open Live ↗
                  </a>
                  <button onClick={copyUrl}
                    style={{ fontSize: 12, color: copied ? "#50c8a0" : "#555", background: "none", border: "1px solid #1a1a1a", borderRadius: 8, padding: "6px 14px", cursor: "pointer" }}>
                    {copied ? "Copied!" : "Copy Link"}
                  </button>
                </div>
              ) : (
                <button
                  onClick={handlePublish}
                  disabled={publishing}
                  style={{ background: publishing ? "#333" : c, color: "#fff", border: "none", borderRadius: 10, padding: "8px 20px", fontWeight: 700, fontSize: 13, cursor: publishing ? "default" : "pointer" }}>
                  {publishing ? "Publishing..." : "Publish Website"}
                </button>
              )}
            </div>

            {publishedUrl && (
              <div style={{ background: "#0a1a0a", border: "1px solid #50c8a033", borderRadius: 12, padding: "14px 18px", fontSize: 13, color: "#50c8a0", fontWeight: 600 }}>
                 Live at{" "}
                <a href={publishedUrl} target="_blank" rel="noreferrer" style={{ color: "#50c8a0" }}>
                  {typeof window !== "undefined" ? window.location.origin : ""}
                  {publishedUrl}
                </a>
              </div>
            )}

            <WebsitePreview site={website} />

            <p style={{ fontSize: 11, color: "#2a2a2a", textAlign: "center" }}>
              This is a preview. Hit "Publish Website" to make it live.
            </p>
          </div>
        )}
      </div>

      <style>{`
        @keyframes pulse {
          0%, 100% { opacity: 0.3; transform: scale(0.8); }
          50% { opacity: 1; transform: scale(1); }
        }
        textarea::placeholder { color: #333; }
        textarea:focus { border-color: #2a2a2a; }
        * { box-sizing: border-box; }
        ::-webkit-scrollbar { width: 4px; }
        ::-webkit-scrollbar-track { background: transparent; }
        ::-webkit-scrollbar-thumb { background: #1a1a1a; border-radius: 2px; }
      `}</style>
    </div>
  )
}
