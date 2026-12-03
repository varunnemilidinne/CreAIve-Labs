"use client"

import { useEffect, useState, useRef } from "react"
import { supabase } from "@/lib/supabase"
import { Sparkles, Phone, CalendarCheck, CheckCircle2, Clock, AlertTriangle } from "lucide-react"

const ACCENT = "#e05555"
const AVG_TABLE_MINS = 40

interface Call {
  id: string
  from_number: string
  duration: number
  transcript: string
  summary: string
  status: string
  sentiment?: string
  created_at: string
  _sentiment?: "happy" | "neutral" | "frustrated"
  _insight?: string
  _analyzing?: boolean
  // auto-reservation state
  _resRequest?: { partySize: number; time: string | null }  // detected from transcript
  _assigned?: { tableId: string; tableNumber: string; seats: number; section: string } // best available table
  _waitInfo?: { tableNumber: string; remainingMins: number; tableId: string }          // if all occupied
  _confirmed?: { tableNumber: string; time: string }                                    // after user confirms
  _processed?: boolean
}

interface Table {
  id: string
  table_number: string
  seats: number
  section: string
  status: string
  occupied_since: string | null
  party_size: number | null
  customer_name: string | null
  notes: string | null
}

const WORD_TO_NUM: Record<string, number> = {
  one:1,two:2,three:3,four:4,five:5,six:6,seven:7,eight:8,nine:9,ten:10
}

function detectReservation(transcript: string, summary: string): { partySize: number; time: string | null } | null {
  const t = ((transcript ?? "") + " " + (summary ?? "")).toLowerCase()
  if (!/\b(reserv|book\s+a\s+table|table\s+for|seat\s+for|need\s+a\s+table)\b/.test(t)) return null

  // Party size — specific anchors only, no broad "for\s+" that can match "for the reservation"
  let partySize = 2
  const mNumAnchored = t.match(/\b(?:table\s+for|party\s+of|seats?\s+for|for\s+a\s+party\s+of)\s*(\d+)\b/)
  const mNumPeople   = t.match(/\b(\d+)\s*(?:people|guests?|persons?|pax)\b/)
  const mWord        = t.match(/\b(?:table\s+for|party\s+of|seats?\s+for)\s+(one|two|three|four|five|six|seven|eight|nine|ten)\b/)
  if (mNumAnchored) partySize = parseInt(mNumAnchored[1]) || 2
  else if (mNumPeople) partySize = parseInt(mNumPeople[1]) || 2
  else if (mWord) partySize = WORD_TO_NUM[mWord[1]] || 2

  // Time
  let time: string | null = null
  const tm = t.match(/\b(\d{1,2})(?::(\d{2}))?\s*(am|pm)\b/)
  if (tm) {
    let h = parseInt(tm[1]), m = parseInt(tm[2] ?? "0")
    if (tm[3] === "pm" && h < 12) h += 12
    if (tm[3] === "am" && h === 12) h = 0
    time = `${String(h).padStart(2,"0")}:${String(m).padStart(2,"0")}`
  }

  return { partySize, time }
}

function fmtTime(hhmm: string) {
  const [h, m] = hhmm.split(":").map(Number)
  return `${h % 12 || 12}:${String(m).padStart(2,"0")} ${h >= 12 ? "PM" : "AM"}`
}

function elapsedMins(since: string) {
  return (Date.now() - new Date(since).getTime()) / 60000
}

function getWaitInfo(tables: Table[], partySize: number): { tableId: string; tableNumber: string; remainingMins: number } | null {
  const candidates = tables
    .filter(t => t.status === "occupied" && t.seats >= partySize && t.occupied_since)
    .map(t => ({
      tableId: t.id,
      tableNumber: t.table_number,
      remainingMins: Math.max(0, Math.round(AVG_TABLE_MINS - elapsedMins(t.occupied_since!)))
    }))
    .sort((a, b) => a.remainingMins - b.remainingMins)
  return candidates[0] ?? null
}

function deriveSentiment(summary: string, transcript: string): "happy" | "neutral" | "frustrated" {
  const t = ((summary ?? "") + " " + (transcript ?? "")).toLowerCase()
  const neg = ["cancel","frustrat","angry","upset","unhappy","problem","issue","bad","never","wrong","complain","horrible","terrible"]
  const pos = ["thank","great","love","amazing","perfect","wonderful","excellent","awesome","happy","pleased","good","appreciate","helpful"]
  const n = neg.filter(w => t.includes(w)).length
  const p = pos.filter(w => t.includes(w)).length
  if (n > p) return "frustrated"
  if (p > 0) return "happy"
  return "neutral"
}

const SC = {
  happy:      { dot: "#50c8a0", color: "#50c8a0", label: "Happy" },
  neutral:    { dot: "#888",    color: "#888",    label: "Neutral" },
  frustrated: { dot: "#e05555", color: "#e05555", label: "Frustrated" },
}

export default function RestaurantCalls() {
  const [calls, setCalls] = useState<Call[]>([])
  const [tables, setTables] = useState<Table[]>([])
  const [tenantId, setTenantId] = useState("")
  const [loading, setLoading] = useState(true)
  const [expanded, setExpanded] = useState<string | null>(null)
  const [search, setSearch] = useState("")
  const [waitlisted, setWaitlisted] = useState<Set<string>>(new Set())
  const [waitlistSaving, setWaitlistSaving] = useState<string | null>(null)
  const [confirming, setConfirming] = useState<string | null>(null)
  const [now, setNow] = useState(Date.now())
  const tablesRef = useRef<Table[]>([])
  tablesRef.current = tables

  // Tick every minute to update wait time countdowns
  useEffect(() => {
    const t = setInterval(() => setNow(Date.now()), 60000)
    return () => clearInterval(t)
  }, [])

  useEffect(() => { init() }, [])

  async function init() {
    const { data: { session } } = await supabase.auth.getSession()
    if (!session) return

    const { data: prof } = await supabase.from("profiles").select("tenant_id").eq("id", session.user.id).single()
    const tid = prof?.tenant_id
    if (tid) {
      setTenantId(tid)
      const { data: tData } = await supabase.from("restaurant_tables")
        .select("id,table_number,seats,section,status,occupied_since,party_size,customer_name,notes")
        .eq("tenant_id", tid).order("seats")
      setTables(tData ?? [])
    }

    try {
      const r = await fetch("/api/restaurant/calls", { headers: { Authorization: `Bearer ${session.access_token}` } })
      const d = await r.json()
      const raw: Call[] = d.calls ?? []
      setCalls(raw.map(c => ({
        ...c,
        _sentiment: c.sentiment === "Positive" ? "happy" : c.sentiment === "Negative" ? "frustrated"
          : deriveSentiment(c.summary, c.transcript),
        _resRequest: detectReservation(c.transcript, c.summary) ?? undefined,
      })))
    } catch {}
    setLoading(false)
  }

  // Auto-process reservation requests whenever calls or tables change
  useEffect(() => {
    if (!tables.length || !tenantId) return
    calls.forEach(call => {
      if (!call._resRequest || call._processed) return
      const { partySize, time } = call._resRequest
      const best = tables
        .filter(t => t.status === "available" && t.seats >= partySize)
        .sort((a, b) => a.seats - b.seats)[0]

      if (best) {
        setCalls(prev => prev.map(c => c.id === call.id
          ? { ...c, _processed: true, _assigned: { tableId: best.id, tableNumber: best.table_number, seats: best.seats, section: best.section } }
          : c))
      } else {
        // No table available — auto-add to waitlist immediately, no click needed
        const waitInfo = getWaitInfo(tables, partySize)
        setCalls(prev => prev.map(c => c.id === call.id
          ? { ...c, _processed: true, _waitInfo: waitInfo ?? undefined }
          : c))
        if (call.from_number && !waitlisted.has(call.id)) {
          supabase.from("restaurant_waitlist").upsert({
            tenant_id: tenantId,
            customer_phone: call.from_number,
            party_size: partySize,
            preferred_time: time ?? "",
            status: "waiting",
            added_at: new Date().toISOString(),
          }, { onConflict: "tenant_id,customer_phone,status" }).then(() => {
            setWaitlisted(prev => new Set([...prev, call.id]))
          })
        }
      }
    })
  }, [tables, calls.length, tenantId])

  async function confirmReservation(call: Call) {
    if (!call._assigned || confirming) return
    setConfirming(call.id)
    const { partySize, time } = call._resRequest!
    const timeLabel = time ? fmtTime(time) : ""
    const update = {
      status: "reserved",
      customer_name: call.from_number ?? null,
      party_size: partySize,
      notes: timeLabel || null,
    }
    await supabase.from("restaurant_tables").update(update).eq("id", call._assigned.tableId)
    setTables(prev => prev.map(t => t.id === call._assigned!.tableId ? { ...t, status: "reserved" } : t))
    setCalls(prev => prev.map(c => c.id === call.id
      ? { ...c, _confirmed: { tableNumber: call._assigned!.tableNumber, time: timeLabel }, _processed: false }
      : c
    ))
    setConfirming(null)
  }

  async function analyze(callId: string, transcript: string, summary: string) {
    setCalls(p => p.map(c => c.id === callId ? { ...c, _analyzing: true } : c))
    try {
      const r = await fetch("/api/ai/call-insight", {
        method: "POST", headers: { "Content-Type": "application/json" },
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
    (c.summary ?? "").toLowerCase().includes(search.toLowerCase())
  )

  const inp: React.CSSProperties = {
    background: "var(--c-raised)", border: "1px solid var(--c-border)", borderRadius: 8,
    padding: "8px 10px", color: "var(--c-text)", fontSize: 13, outline: "none", width: "100%", boxSizing: "border-box",
  }

  return (
    <div style={{ padding: "20px 16px", maxWidth: 820, margin: "0 auto" }}>
      <div style={{ marginBottom: 20 }}>
        <h1 style={{ fontSize: 20, fontWeight: 900, color: "var(--c-text)", margin: 0 }}>Call Logs</h1>
        <p style={{ color: "var(--c-dim)", fontSize: 13, marginTop: 4 }}>
          {calls.length} calls · Reservation requests auto-detected and assigned
        </p>
      </div>

      <input value={search} onChange={e => setSearch(e.target.value)}
        placeholder="Search by number or content..."
        style={{ width: "100%", background: "var(--c-bg)", border: "1px solid var(--c-subtle)", borderRadius: 10, padding: "10px 14px", color: "var(--c-text)", fontSize: 13, outline: "none", marginBottom: 16, boxSizing: "border-box" }}
      />

      {loading && <div style={{ padding: 40, textAlign: "center", color: "var(--c-dim)" }}>Loading...</div>}
      {!loading && filtered.length === 0 && (
        <div style={{ padding: 40, textAlign: "center", color: "var(--c-faint)", fontSize: 14 }}>
          {search ? "No matching calls." : "No calls yet."}
        </div>
      )}

      <div style={{ display: "flex", flexDirection: "column", gap: 8 }}>
        {filtered.map(call => {
          const sc = call._sentiment ? SC[call._sentiment] : null
          const isOpen = expanded === call.id
          const date = new Date(call.created_at).toLocaleDateString("en-US", { month: "short", day: "numeric", hour: "2-digit", minute: "2-digit" })
          const dur = call.duration ? (call.duration >= 60 ? `${Math.floor(call.duration/60)}m ${call.duration%60}s` : `${call.duration}s`) : "—"
          const hasRes = !!call._resRequest

          // Live wait time (updates every minute via `now`)
          const liveWait = call._waitInfo ? (() => {
            const t = tables.find(t => t.id === call._waitInfo!.tableId)
            if (!t || !t.occupied_since) return call._waitInfo.remainingMins
            return Math.max(0, Math.round(AVG_TABLE_MINS - elapsedMins(t.occupied_since)))
          })() : null

          return (
            <div key={call.id} style={{ background: "var(--c-bg)", border: `1px solid ${hasRes ? "#4a9edd30" : "var(--c-raised)"}`, borderRadius: 12, overflow: "hidden" }}>
              {/* Header row */}
              <button onClick={() => setExpanded(isOpen ? null : call.id)}
                style={{ width: "100%", padding: "14px 16px", background: "none", border: "none", cursor: "pointer", display: "flex", justifyContent: "space-between", alignItems: "center", textAlign: "left" }}>
                <div style={{ display: "flex", alignItems: "center", gap: 12 }}>
                  <div style={{ width: 36, height: 36, borderRadius: "50%", background: ACCENT + "18", display: "flex", alignItems: "center", justifyContent: "center", flexShrink: 0 }}>
                    <Phone size={15} color={ACCENT} />
                  </div>
                  <div>
                    <div style={{ fontSize: 14, fontWeight: 600, color: "var(--c-text)" }}>{call.from_number ?? "Unknown caller"}</div>
                    <div style={{ fontSize: 12, color: "var(--c-dim)", marginTop: 2 }}>{date} · {dur}</div>
                    {call._confirmed ? (
                      <div style={{ fontSize: 12, color: "#50c8a0", marginTop: 3, display: "flex", alignItems: "center", gap: 4 }}>
                        <CheckCircle2 size={12} /> Reserved Table {call._confirmed.tableNumber}{call._confirmed.time ? ` · ${call._confirmed.time}` : ""}
                      </div>
                    ) : call._waitInfo ? (
                      <div style={{ fontSize: 12, color: "#e07030", marginTop: 3, display: "flex", alignItems: "center", gap: 4 }}>
                        <Clock size={12} /> Wait ~{liveWait ?? call._waitInfo.remainingMins} min · Table {call._waitInfo.tableNumber} freeing soon
                      </div>
                    ) : call._assigned ? (
                      <div style={{ fontSize: 12, color: "#4a9edd", marginTop: 3, display: "flex", alignItems: "center", gap: 4 }}>
                        <CalendarCheck size={12} /> Table {call._assigned.tableNumber} available · tap to confirm
                      </div>
                    ) : call._insight ? (
                      <div style={{ fontSize: 12, color: "#777", marginTop: 3 }}>{call._insight}</div>
                    ) : call.summary ? (
                      <div style={{ fontSize: 12, color: "var(--c-dim)", marginTop: 3, maxWidth: 380, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>{call.summary}</div>
                    ) : null}
                  </div>
                </div>
                <div style={{ display: "flex", alignItems: "center", gap: 8, flexShrink: 0 }}>
                  {call._assigned && !call._confirmed && (
                    <span style={{ fontSize: 11, fontWeight: 700, color: "#4a9edd", background: "#4a9edd18", padding: "3px 10px", borderRadius: 6, display: "flex", alignItems: "center", gap: 5 }}>
                      <CalendarCheck size={11} /> Ready
                    </span>
                  )}
                  {call._waitInfo && !call._confirmed && (
                    <span style={{ fontSize: 11, fontWeight: 700, color: "#e07030", background: "#e0703018", padding: "3px 10px", borderRadius: 6, display: "flex", alignItems: "center", gap: 5 }}>
                      <Clock size={11} /> ~{liveWait ?? call._waitInfo.remainingMins}m wait
                    </span>
                  )}
                  {sc && (
                    <span style={{ display: "flex", alignItems: "center", gap: 5, fontSize: 11, fontWeight: 700, color: sc.color, background: sc.color + "18", padding: "3px 10px", borderRadius: 6 }}>
                      <span style={{ width: 6, height: 6, borderRadius: "50%", background: sc.dot, display: "inline-block" }} />
                      {sc.label}
                    </span>
                  )}
                  <span style={{ color: "var(--c-faint)", fontSize: 14 }}>{isOpen ? "" : ""}</span>
                </div>
              </button>

              {isOpen && (
                <div style={{ padding: "0 16px 16px", borderTop: "1px solid var(--c-raised)" }}>

                  {/*  CONFIRMED  */}
                  {call._confirmed && (
                    <div style={{ background: "#50c8a010", border: "1px solid #50c8a030", borderRadius: 10, padding: "12px 16px", margin: "14px 0", display: "flex", alignItems: "center", gap: 10 }}>
                      <CheckCircle2 size={18} color="#50c8a0" />
                      <div>
                        <div style={{ fontSize: 14, fontWeight: 700, color: "#50c8a0" }}>Table {call._confirmed.tableNumber} Reserved</div>
                        {call._confirmed.time && <div style={{ fontSize: 12, color: "#888", marginTop: 2 }}>For {call._resRequest?.partySize} guests · {call._confirmed.time}</div>}
                      </div>
                    </div>
                  )}

                  {/*  TABLE AVAILABLE — confirm panel  */}
                  {call._assigned && !call._confirmed && (
                    <div style={{ background: "#4a9edd10", border: "1px solid #4a9edd35", borderRadius: 12, padding: 16, margin: "14px 0" }}>
                      <div style={{ fontSize: 11, fontWeight: 700, color: "#4a9edd", textTransform: "uppercase", letterSpacing: 0.5, marginBottom: 12, display: "flex", alignItems: "center", gap: 6 }}>
                        <CalendarCheck size={13} /> Table Found Automatically
                      </div>
                      <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr 1fr", gap: 10, marginBottom: 14 }}>
                        <div style={{ background: "var(--c-surface)", borderRadius: 8, padding: "10px 12px" }}>
                          <div style={{ fontSize: 10, color: "var(--c-dim)", marginBottom: 4 }}>TABLE</div>
                          <div style={{ fontSize: 18, fontWeight: 900, color: "var(--c-text)" }}>T{call._assigned.tableNumber}</div>
                          <div style={{ fontSize: 11, color: "var(--c-dim)" }}>{call._assigned.section}</div>
                        </div>
                        <div style={{ background: "var(--c-surface)", borderRadius: 8, padding: "10px 12px" }}>
                          <div style={{ fontSize: 10, color: "var(--c-dim)", marginBottom: 4 }}>SEATS</div>
                          <div style={{ fontSize: 18, fontWeight: 900, color: "var(--c-text)" }}>{call._assigned.seats}</div>
                          <div style={{ fontSize: 11, color: "var(--c-dim)" }}>for {call._resRequest?.partySize} guests</div>
                        </div>
                        <div style={{ background: "var(--c-surface)", borderRadius: 8, padding: "10px 12px" }}>
                          <div style={{ fontSize: 10, color: "var(--c-dim)", marginBottom: 4 }}>TIME</div>
                          <div style={{ fontSize: 15, fontWeight: 700, color: "var(--c-text)" }}>
                            {call._resRequest?.time ? fmtTime(call._resRequest.time) : "—"}
                          </div>
                        </div>
                      </div>
                      <button onClick={() => confirmReservation(call)} disabled={confirming === call.id}
                        style={{ width: "100%", background: "#4a9edd", border: "none", borderRadius: 10, padding: "12px 0", color: "#fff", fontSize: 14, fontWeight: 700, cursor: "pointer", opacity: confirming === call.id ? 0.6 : 1 }}>
                        {confirming === call.id ? "Reserving..." : `Confirm — Reserve Table T${call._assigned.tableNumber}`}
                      </button>
                    </div>
                  )}

                  {/*  NO TABLE — wait time panel  */}
                  {call._waitInfo && !call._confirmed && (
                    <div style={{ background: "#e0703010", border: "1px solid #e0703035", borderRadius: 12, padding: 16, margin: "14px 0" }}>
                      <div style={{ fontSize: 11, fontWeight: 700, color: "#e07030", textTransform: "uppercase", letterSpacing: 0.5, marginBottom: 12, display: "flex", alignItems: "center", gap: 6 }}>
                        <AlertTriangle size={13} /> No Tables Available for {call._resRequest?.partySize} — Estimated Wait
                      </div>
                      <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 10, marginBottom: 12 }}>
                        <div style={{ background: "var(--c-surface)", borderRadius: 8, padding: "10px 12px" }}>
                          <div style={{ fontSize: 10, color: "var(--c-dim)", marginBottom: 4 }}>WAIT TIME</div>
                          <div style={{ fontSize: 22, fontWeight: 900, color: "#e07030" }}>~{liveWait ?? call._waitInfo.remainingMins} min</div>
                          <div style={{ fontSize: 11, color: "var(--c-dim)" }}>based on {AVG_TABLE_MINS}min avg</div>
                        </div>
                        <div style={{ background: "var(--c-surface)", borderRadius: 8, padding: "10px 12px" }}>
                          <div style={{ fontSize: 10, color: "var(--c-dim)", marginBottom: 4 }}>NEXT FREE TABLE</div>
                          <div style={{ fontSize: 18, fontWeight: 900, color: "var(--c-text)" }}>T{call._waitInfo.tableNumber}</div>
                          <div style={{ fontSize: 11, color: "var(--c-dim)" }}>
                            {(() => {
                              const t = tables.find(t => t.id === call._waitInfo!.tableId)
                              if (!t?.occupied_since) return ""
                              const freeAt = new Date(new Date(t.occupied_since).getTime() + AVG_TABLE_MINS * 60000)
                              return `~${freeAt.toLocaleTimeString("en-US", { hour: "numeric", minute: "2-digit" })}`
                            })()}
                          </div>
                        </div>
                      </div>
                      <div style={{ background: "var(--c-surface)", borderRadius: 8, padding: "10px 12px", fontSize: 13, color: "#e07030", fontWeight: 600 }}>
                        Tell customer: "There's approximately a {liveWait ?? call._waitInfo.remainingMins}-minute wait. Table {call._waitInfo.tableNumber} should be ready around{" "}
                        {(() => {
                          const t = tables.find(t => t.id === call._waitInfo!.tableId)
                          if (!t?.occupied_since) return "shortly"
                          const freeAt = new Date(new Date(t.occupied_since).getTime() + AVG_TABLE_MINS * 60000)
                          return freeAt.toLocaleTimeString("en-US", { hour: "numeric", minute: "2-digit" })
                        })()}."
                      </div>

                      {/* Auto-queued status */}
                      <div style={{ display: "flex", alignItems: "center", gap: 8, background: "#50c8a010", border: "1px solid #50c8a030", borderRadius: 8, padding: "10px 14px", fontSize: 13, color: "#50c8a0", fontWeight: 600 }}>
                        <CheckCircle2 size={14} />
                        {waitlisted.has(call.id)
                          ? `${call.from_number} added to queue — will receive a voice call when Table ${call._waitInfo?.tableNumber} is free`
                          : "Adding to queue..."}
                      </div>
                    </div>
                  )}

                  {/*  No reservation request but has transcript  */}
                  {!call._resRequest && (call.transcript || call.summary) && (
                    <div style={{ marginTop: 12, marginBottom: 12 }}>
                      <button onClick={() => analyze(call.id, call.transcript, call.summary)} disabled={call._analyzing}
                        style={{ display: "flex", alignItems: "center", gap: 6, background: ACCENT + "15", border: `1px solid ${ACCENT}35`, borderRadius: 8, padding: "7px 14px", color: ACCENT, fontSize: 12, fontWeight: 700, cursor: "pointer", opacity: call._analyzing ? 0.6 : 1 }}>
                        <Sparkles size={13} />
                        {call._analyzing ? "Analyzing..." : "Deep Analyze with AI"}
                      </button>
                    </div>
                  )}

                  {call._insight && (
                    <div style={{ background: ACCENT + "10", border: `1px solid ${ACCENT}28`, borderRadius: 10, padding: "10px 14px", marginBottom: 12 }}>
                      <div style={{ fontSize: 11, fontWeight: 700, color: ACCENT, textTransform: "uppercase", letterSpacing: 0.5, marginBottom: 5, display: "flex", alignItems: "center", gap: 5 }}><Sparkles size={11} />AI Insight</div>
                      <p style={{ color: "#ccc", fontSize: 13, lineHeight: 1.5, margin: 0 }}>{call._insight}</p>
                    </div>
                  )}

                  {call.summary && (
                    <div style={{ marginBottom: 12 }}>
                      <div style={{ fontSize: 11, fontWeight: 700, color: "var(--c-faint)", textTransform: "uppercase", letterSpacing: 0.5, marginBottom: 6 }}>Summary</div>
                      <div style={{ fontSize: 13, color: "#ccc", lineHeight: 1.6, background: "var(--c-surface)", borderRadius: 8, padding: "10px 12px" }}>{call.summary}</div>
                    </div>
                  )}

                  {call.transcript && (
                    <div>
                      <div style={{ fontSize: 11, fontWeight: 700, color: "var(--c-faint)", textTransform: "uppercase", letterSpacing: 0.5, marginBottom: 6 }}>Transcript</div>
                      <div style={{ fontSize: 12, color: "var(--c-dim)", lineHeight: 1.7, background: "var(--c-surface)", borderRadius: 8, padding: "10px 12px", maxHeight: 260, overflowY: "auto", whiteSpace: "pre-wrap" }}>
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
