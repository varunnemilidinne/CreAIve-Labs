"use client"

import { useEffect, useState } from "react"
import { supabase } from "@/lib/supabase"
import { Sparkles, Phone } from "lucide-react"

interface Call {
  id: string
  call_id?: string
  from_number: string
  to_number?: string
  duration: number
  transcript: string
  summary: string
  status: string
  sentiment?: string
  created_at: string
  _sentiment?: "happy" | "neutral" | "frustrated"
  _insight?: string
  _analyzing?: boolean
}

interface Props {
  apiEndpoint?: string
  businessType?: string
  accent: string
}

const SC = {
  happy:      { dot: "#50c8a0", color: "#50c8a0", label: "Happy" },
  neutral:    { dot: "#888",    color: "#888",    label: "Neutral" },
  frustrated: { dot: "#e05555", color: "#e05555", label: "Frustrated" },
}

function deriveSentiment(summary: string, transcript: string): "happy" | "neutral" | "frustrated" {
  const t = ((summary ?? "") + " " + (transcript ?? "")).toLowerCase()
  const neg = ["cancel","frustrat","angry","upset","unhappy","problem","issue","bad","never","ridiculous","wrong","complain","horrible","terrible"]
  const pos = ["thank","great","love","amazing","perfect","wonderful","excellent","awesome","happy","pleased","good","appreciate","helpful","fantastic"]
  const n = neg.filter(w => t.includes(w)).length
  const p = pos.filter(w => t.includes(w)).length
  if (n > p) return "frustrated"
  if (p > 0) return "happy"
  return "neutral"
}

function mapRetell(s: string): "happy" | "neutral" | "frustrated" {
  if (s === "Positive") return "happy"
  if (s === "Negative") return "frustrated"
  return "neutral"
}

function enrich(raw: Call[]): Call[] {
  return raw.map(c => ({
    ...c,
    _sentiment: c.sentiment
      ? mapRetell(c.sentiment)
      : deriveSentiment(c.summary, c.transcript),
  }))
}

export default function AiCallsPage({ apiEndpoint, businessType, accent }: Props) {
  const [calls, setCalls] = useState<Call[]>([])
  const [loading, setLoading] = useState(true)
  const [expanded, setExpanded] = useState<string | null>(null)
  const [search, setSearch] = useState("")

  useEffect(() => { load() }, [])

  async function load() {
    try {
      if (apiEndpoint) {
        const { data: { session } } = await supabase.auth.getSession()
        const r = await fetch(apiEndpoint, { headers: { Authorization: `Bearer ${session?.access_token ?? ""}` } })
        const d = await r.json()
        setCalls(enrich(d.calls ?? []))
      } else if (businessType) {
        const { data } = await supabase.from("calls").select("*")
          .eq("business_type", businessType).order("created_at", { ascending: false }).limit(100)
        setCalls(enrich(data ?? []))
      }
    } catch {}
    setLoading(false)
  }

  async function analyze(callId: string, transcript: string, summary: string) {
    setCalls(p => p.map(c => c.id === callId ? { ...c, _analyzing: true } : c))
    try {
      const r = await fetch("/api/ai/call-insight", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ transcript, summary }),
      })
      const d = await r.json()
      setCalls(p => p.map(c => c.id === callId
        ? { ...c, _analyzing: false, _sentiment: d.sentiment ?? c._sentiment, _insight: d.insight }
        : c))
    } catch {
      setCalls(p => p.map(c => c.id === callId ? { ...c, _analyzing: false } : c))
    }
  }

  const filtered = calls.filter(c =>
    !search ||
    (c.from_number ?? "").includes(search) ||
    (c.summary ?? "").toLowerCase().includes(search.toLowerCase()) ||
    (c._insight ?? "").toLowerCase().includes(search.toLowerCase())
  )

  return (
    <div style={{ padding: "20px 16px", maxWidth: 820, margin: "0 auto" }}>
      <div style={{ marginBottom: 20 }}>
        <h1 style={{ fontSize: 20, fontWeight: 900, color: "#fff", margin: 0 }}>Call Logs</h1>
        <p style={{ color: "#555", fontSize: 13, marginTop: 4 }}>{calls.length} calls · AI sentiment on every call</p>
      </div>

      <input
        value={search} onChange={e => setSearch(e.target.value)}
        placeholder="Search by number or content..."
        style={{ width: "100%", background: "#0a0a0a", border: "1px solid #1a1a1a", borderRadius: 10, padding: "10px 14px", color: "#fff", fontSize: 13, outline: "none", marginBottom: 16, boxSizing: "border-box" }}
      />

      {loading && <div style={{ padding: 40, textAlign: "center", color: "#555" }}>Loading...</div>}
      {!loading && filtered.length === 0 && (
        <div style={{ padding: 40, textAlign: "center", color: "#333", fontSize: 14 }}>
          {search ? "No matching calls." : "No calls yet — they appear here after each AI call."}
        </div>
      )}

      <div style={{ display: "flex", flexDirection: "column", gap: 8 }}>
        {filtered.map(call => {
          const sc = call._sentiment ? SC[call._sentiment] : null
          const isOpen = expanded === call.id
          const date = new Date(call.created_at).toLocaleDateString("en-US", { month: "short", day: "numeric", hour: "2-digit", minute: "2-digit" })
          const dur = call.duration ? (call.duration >= 60 ? `${Math.floor(call.duration / 60)}m ${call.duration % 60}s` : `${call.duration}s`) : "—"

          return (
            <div key={call.id} style={{ background: "#0a0a0a", border: "1px solid #111", borderRadius: 12, overflow: "hidden" }}>
              <button onClick={() => setExpanded(isOpen ? null : call.id)}
                style={{ width: "100%", padding: "14px 16px", background: "none", border: "none", cursor: "pointer", display: "flex", justifyContent: "space-between", alignItems: "center", textAlign: "left" }}>
                <div style={{ display: "flex", alignItems: "center", gap: 12 }}>
                  <div style={{ width: 36, height: 36, borderRadius: "50%", background: accent + "18", display: "flex", alignItems: "center", justifyContent: "center", flexShrink: 0 }}><Phone size={15} color={accent} /></div>
                  <div>
                    <div style={{ fontSize: 14, fontWeight: 600, color: "#fff" }}>{call.from_number ?? "Unknown caller"}</div>
                    <div style={{ fontSize: 12, color: "#555", marginTop: 2 }}>{date} · {dur}</div>
                    {call._insight
                      ? <div style={{ fontSize: 12, color: "#777", marginTop: 3 }}>{call._insight}</div>
                      : call.summary && <div style={{ fontSize: 12, color: "#666", marginTop: 3, maxWidth: 380, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>{call.summary}</div>
                    }
                  </div>
                </div>
                <div style={{ display: "flex", alignItems: "center", gap: 8, flexShrink: 0 }}>
                  {sc && (
                    <span style={{ display: "flex", alignItems: "center", gap: 5, fontSize: 11, fontWeight: 700, color: sc.color, background: sc.color + "18", padding: "3px 10px", borderRadius: 6 }}>
                      <span style={{ width: 6, height: 6, borderRadius: "50%", background: sc.dot, flexShrink: 0, display: "inline-block" }} />
                      {sc.label}
                    </span>
                  )}
                  <span style={{ color: "#444", fontSize: 14 }}>{isOpen ? "" : ""}</span>
                </div>
              </button>

              {isOpen && (
                <div style={{ padding: "0 16px 16px", borderTop: "1px solid #111" }}>
                  {(call.transcript || call.summary) && (
                    <div style={{ marginTop: 12, marginBottom: 12 }}>
                      <button
                        onClick={() => analyze(call.id, call.transcript, call.summary)}
                        disabled={call._analyzing}
                        style={{ display: "flex", alignItems: "center", gap: 6, background: accent + "15", border: `1px solid ${accent}35`, borderRadius: 8, padding: "7px 14px", color: accent, fontSize: 12, fontWeight: 700, cursor: "pointer", opacity: call._analyzing ? 0.6 : 1 }}
                      >
                        <Sparkles size={13} />
                        {call._analyzing ? "Analyzing..." : "Deep Analyze with AI"}
                      </button>
                    </div>
                  )}

                  {call._insight && (
                    <div style={{ background: accent + "10", border: `1px solid ${accent}28`, borderRadius: 10, padding: "10px 14px", marginBottom: 12 }}>
                      <div style={{ fontSize: 11, fontWeight: 700, color: accent, textTransform: "uppercase", letterSpacing: 0.5, marginBottom: 5, display: "flex", alignItems: "center", gap: 5 }}><Sparkles size={11} />AI Insight</div>
                      <p style={{ color: "#ccc", fontSize: 13, lineHeight: 1.5, margin: 0 }}>{call._insight}</p>
                    </div>
                  )}

                  {call.summary && (
                    <div style={{ marginBottom: 12 }}>
                      <div style={{ fontSize: 11, fontWeight: 700, color: "#444", textTransform: "uppercase", letterSpacing: 0.5, marginBottom: 6 }}>Summary</div>
                      <div style={{ fontSize: 13, color: "#ccc", lineHeight: 1.6, background: "#0d0d0d", borderRadius: 8, padding: "10px 12px" }}>{call.summary}</div>
                    </div>
                  )}

                  {call.transcript && (
                    <div>
                      <div style={{ fontSize: 11, fontWeight: 700, color: "#444", textTransform: "uppercase", letterSpacing: 0.5, marginBottom: 6 }}>Transcript</div>
                      <div style={{ fontSize: 12, color: "#666", lineHeight: 1.7, background: "#0d0d0d", borderRadius: 8, padding: "10px 12px", maxHeight: 260, overflowY: "auto", whiteSpace: "pre-wrap" }}>
                        {call.transcript}
                      </div>
                    </div>
                  )}
                </div>
              )}
            </div>
          )
        })}
      </div>
    </div>
  )
}
