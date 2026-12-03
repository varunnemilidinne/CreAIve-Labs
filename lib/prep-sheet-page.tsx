"use client"

import { useEffect, useState } from "react"
import { supabase } from "@/lib/supabase"
import { RefreshCw, MapPin, ChevronDown, ChevronUp } from "lucide-react"

interface PrepSheetProps {
  businessType: "grooming" | "restaurant" | "landscaping" | "contractor" | "spa" | "clinic"
  accent: string
}

type View = "day" | "week" | "month"

const DAY = ["Sun","Mon","Tue","Wed","Thu","Fri","Sat"]
const MONTH_NAMES = ["Jan","Feb","Mar","Apr","May","Jun","Jul","Aug","Sep","Oct","Nov","Dec"]

function fmtDate(d: string) {
  const [y,m,day] = d.split("-").map(Number)
  const dt = new Date(y,m-1,day)
  return dt.toLocaleDateString("en-US",{weekday:"short",month:"short",day:"numeric"})
}

function MarkdownText({ text, color }: { text: string; color: string }) {
  const lines = text.split("\n")
  return (
    <div style={{ display: "flex", flexDirection: "column", gap: 4 }}>
      {lines.map((line, i) => {
        if (!line.trim()) return <div key={i} style={{ height: 8 }} />
        if (line.startsWith("**") && line.endsWith("**")) {
          return <div key={i} style={{ fontSize: 13, fontWeight: 800, color, marginTop: 8 }}>{line.replace(/\*\*/g,"")}</div>
        }
        if (/^\*\*.*\*\*/.test(line)) {
          const cleaned = line.replace(/\*\*/g,"")
          return <div key={i} style={{ fontSize: 13, fontWeight: 700, color: "#ccc", marginTop: 6 }}>{cleaned}</div>
        }
        if (line.startsWith("- ") || line.startsWith("• ")) {
          return <div key={i} style={{ fontSize: 13, color: "#aaa", paddingLeft: 12, display: "flex", gap: 6 }}><span style={{ color: color, flexShrink: 0 }}>•</span><span>{line.slice(2)}</span></div>
        }
        if (/^\d+\./.test(line)) {
          return <div key={i} style={{ fontSize: 13, color: "#aaa", paddingLeft: 4 }}>{line}</div>
        }
        return <div key={i} style={{ fontSize: 13, color: "#888" }}>{line}</div>
      })}
    </div>
  )
}

export default function PrepSheet({ businessType, accent }: PrepSheetProps) {
  const [view, setView] = useState<View>("day")
  const [loading, setLoading] = useState(false)
  const [data, setData] = useState<any>(null)
  const [error, setError] = useState("")
  const [lat, setLat] = useState<number | null>(null)
  const [lng, setLng] = useState<number | null>(null)
  const [locationErr, setLocationErr] = useState(false)
  const [expandAI, setExpandAI] = useState(true)
  const [tenantId, setTenantId] = useState<string | null>(null)
  const [expandedDate, setExpandedDate] = useState<string | null>(null)

  useEffect(() => {
    navigator.geolocation?.getCurrentPosition(
      p => { setLat(p.coords.latitude); setLng(p.coords.longitude) },
      () => setLocationErr(true),
      { timeout: 8000 }
    )
    supabase.auth.getUser().then(async ({ data: { user } }) => {
      if (!user) return
      const { data: prof } = await supabase.from("profiles").select("tenant_id").eq("id", user.id).single()
      setTenantId(prof?.tenant_id ?? null)
    })
  }, [])

  useEffect(() => {
    if (tenantId) load()
  }, [view, tenantId, lat])

  async function load() {
    if (!tenantId) return
    setLoading(true); setError("")
    const { data: { session } } = await supabase.auth.getSession()
    const token = session?.access_token
    try {
      const res = await fetch("/api/prep/sheet", {
        method: "POST",
        headers: { "Content-Type": "application/json", Authorization: `Bearer ${token}` },
        body: JSON.stringify({
          tenantId,
          businessType,
          view,
          lat: lat ?? 40.7128,
          lng: lng ?? -74.0060,
        }),
      })
      const json = await res.json()
      if (!res.ok) throw new Error(json.error)
      setData(json)
      // Auto-expand first date on day view
      if (view === "day" && json.range?.start) setExpandedDate(json.range.start)
    } catch (e: any) {
      setError(e.message)
    }
    setLoading(false)
  }

  const accentBg = accent + "18"
  const accentBorder = accent + "44"

  const viewLabel = view === "day" ? "Tomorrow" : view === "week" ? "Next 7 Days" : "Next 30 Days"
  const tomorrow = (() => { const d = new Date(); d.setDate(d.getDate()+1); return `${d.getFullYear()}-${String(d.getMonth()+1).padStart(2,"0")}-${String(d.getDate()).padStart(2,"0")}` })()

  return (
    <div style={{ maxWidth: 900, margin: "0 auto", padding: "20px 16px 80px" }}>

      {/* Header */}
      <div style={{ display: "flex", alignItems: "flex-start", justifyContent: "space-between", marginBottom: 24, flexWrap: "wrap", gap: 12 }}>
        <div>
          <h1 style={{ fontSize: 22, fontWeight: 900, margin: 0 }}>Prep Sheet</h1>
          <div style={{ fontSize: 13, color: "#555", marginTop: 4, display: "flex", alignItems: "center", gap: 6 }}>
            <MapPin size={12} color={locationErr ? "#555" : accent} />
            {locationErr ? "Using default location — allow GPS for accurate weather" : lat ? "Using your live location" : "Detecting location..."}
          </div>
        </div>
        <button onClick={load} disabled={loading || !tenantId}
          style={{ display: "flex", alignItems: "center", gap: 6, background: accentBg, border: `1px solid ${accentBorder}`, borderRadius: 10, padding: "10px 16px", color: accent, fontSize: 13, fontWeight: 700, cursor: loading ? "not-allowed" : "pointer", opacity: loading ? 0.6 : 1 }}>
          <RefreshCw size={13} style={{ animation: loading ? "spin 1s linear infinite" : "none" }} />
          {loading ? "Analyzing..." : "Refresh Analysis"}
        </button>
      </div>

      {/* View toggle */}
      <div style={{ display: "flex", background: "#0a0a0a", border: "1px solid #111", borderRadius: 12, overflow: "hidden", marginBottom: 24 }}>
        {(["day","week","month"] as View[]).map(v => (
          <button key={v} onClick={() => setView(v)} style={{
            flex: 1, padding: "12px 0", background: view === v ? accentBg : "transparent",
            border: "none", color: view === v ? accent : "#555", fontSize: 13, fontWeight: 700,
            cursor: "pointer", borderRight: v !== "month" ? "1px solid #111" : "none",
          }}>
            {v === "day" ? "Tomorrow" : v === "week" ? "This Week" : "This Month"}
          </button>
        ))}
      </div>

      {error && <div style={{ background: "#e0555520", border: "1px solid #e05555", borderRadius: 10, padding: "12px 16px", color: "#e05555", fontSize: 13, marginBottom: 20 }}>{error}</div>}

      {loading && !data && (
        <div style={{ textAlign: "center", padding: 60, color: "#555" }}>
          <div style={{ fontSize: 14, marginBottom: 8 }}>Pulling weather, bookings & historical data...</div>
          <div style={{ fontSize: 12, color: "#333" }}>AI analysis may take 10–15 seconds</div>
        </div>
      )}

      {data && (
        <>
          {/* Summary stats */}
          <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(140px, 1fr))", gap: 10, marginBottom: 24 }}>
            {[
              { label: view === "day" ? "Tomorrow's Bookings" : view === "week" ? "Week Bookings" : "Month Bookings",
                value: String(data.totalBookings), color: accent },
              ...(businessType === "restaurant" ? [{ label: "Total Covers", value: String(data.totalCovers), color: "#50c8a0" }] : []),
              { label: "Days w/ Bookings", value: String(Object.keys(data.byDate ?? {}).length), color: "#4a9edd" },
              ...(data.weather?.length > 0 ? [{
                label: view === "day" ? "Tomorrow's Weather" : "Forecast Days",
                value: view === "day" && data.weather[0] ? `${data.weather[0].tempMax}°F` : `${data.weather.length} days`,
                color: "#e07030"
              }] : []),
            ].map(s => (
              <div key={s.label} style={{ background: "#0a0a0a", border: "1px solid #111", borderRadius: 12, padding: "14px 16px" }}>
                <div style={{ fontSize: 22, fontWeight: 900, color: s.color, marginBottom: 4 }}>{s.value}</div>
                <div style={{ fontSize: 10, color: "#555", fontWeight: 700, textTransform: "uppercase", letterSpacing: 0.4 }}>{s.label}</div>
              </div>
            ))}
          </div>

          {/* No menu warning */}
          {data.noMenu && (
            <div style={{ background: "#e0a83020", border: "1px solid #e0a830", borderRadius: 12, padding: "14px 18px", marginBottom: 20, display: "flex", gap: 10, alignItems: "flex-start" }}>
              <span style={{ fontSize: 18 }}></span>
              <div>
                <div style={{ fontSize: 13, fontWeight: 800, color: "#e0a830", marginBottom: 2 }}>No menu items added yet</div>
                <div style={{ fontSize: 12, color: "#a07820" }}>Go to <strong>Menu</strong> and add your items — the prep sheet needs them to calculate real quantities.</div>
              </div>
            </div>
          )}

          {/* Hourly weather (day view only) */}
          {view === "day" && data.weatherHourly?.length > 0 && (
            <div style={{ background: "#0a0a0a", border: "1px solid #111", borderRadius: 14, padding: "16px 20px", marginBottom: 20 }}>
              <div style={{ fontSize: 11, color: "#555", fontWeight: 700, textTransform: "uppercase", letterSpacing: 0.5, marginBottom: 14 }}>Tomorrow — Hour by Hour</div>
              <div style={{ display: "flex", gap: 6, overflowX: "auto", paddingBottom: 4 }}>
                {(data.weatherHourly as any[]).filter(h => h.hour >= 6 && h.hour <= 23).map((h: any) => (
                  <div key={h.hour} style={{ flexShrink: 0, background: "#111", border: "1px solid #1a1a1a", borderRadius: 10, padding: "10px 8px", textAlign: "center", minWidth: 62 }}>
                    <div style={{ fontSize: 9, color: "#555", fontWeight: 700, marginBottom: 4 }}>{h.timeLabel}</div>
                    <div style={{ fontSize: 14, marginBottom: 2 }}>{h.emoji}</div>
                    <div style={{ fontSize: 12, fontWeight: 800, color: "#fff" }}>{h.temp}°</div>
                    {h.precipProb > 20 && <div style={{ fontSize: 9, color: "#4a9edd", marginTop: 3, fontWeight: 700 }}>{h.precipProb}%</div>}
                  </div>
                ))}
              </div>
            </div>
          )}

          {/* Daily weather strip (week/month or fallback) */}
          {(view !== "day" || !data.weatherHourly?.length) && data.weather?.length > 0 && (
            <div style={{ background: "#0a0a0a", border: "1px solid #111", borderRadius: 14, padding: "16px 20px", marginBottom: 20 }}>
              <div style={{ fontSize: 11, color: "#555", fontWeight: 700, textTransform: "uppercase", letterSpacing: 0.5, marginBottom: 14 }}>Weather Forecast</div>
              <div style={{ display: "flex", gap: 8, overflowX: "auto", paddingBottom: 4 }}>
                {data.weather.map((w: any) => {
                  const hasBookings = !!(data.byDate ?? {})[w.date]
                  return (
                    <div key={w.date} style={{ flexShrink: 0, background: hasBookings ? accentBg : "#111", border: `1px solid ${hasBookings ? accentBorder : "#1a1a1a"}`, borderRadius: 10, padding: "12px 10px", textAlign: "center", minWidth: 76 }}>
                      <div style={{ fontSize: 10, color: hasBookings ? accent : "#555", fontWeight: 700, marginBottom: 4 }}>
                        {w.date === tomorrow ? "Tomorrow" : fmtDate(w.date).replace(/^\w+, /,"")}
                      </div>
                      <div style={{ fontSize: 11, color: "#888", marginBottom: 4, fontWeight: 600 }}>{w.label?.split(" ")[0]}</div>
                      <div style={{ fontSize: 12, fontWeight: 800, color: "#fff" }}>{w.tempMax}°</div>
                      <div style={{ fontSize: 10, color: "#555" }}>{w.tempMin}°</div>
                      {w.precipProb > 20 && <div style={{ fontSize: 9, color: "#4a9edd", marginTop: 3, fontWeight: 700 }}>{w.precipProb}%</div>}
                    </div>
                  )
                })}
              </div>
            </div>
          )}

          {/* Bookings by day */}
          {Object.keys(data.byDate ?? {}).length > 0 && (
            <div style={{ marginBottom: 20 }}>
              <div style={{ fontSize: 11, color: "#555", fontWeight: 700, textTransform: "uppercase", letterSpacing: 0.5, marginBottom: 12 }}>
                {view === "day" ? "Tomorrow's Bookings" : "Bookings Breakdown"}
              </div>
              <div style={{ display: "flex", flexDirection: "column", gap: 8 }}>
                {Object.entries(data.byDate).sort(([a],[b])=>a.localeCompare(b)).map(([date, items]: [string, any]) => {
                  const w = (data.weather ?? []).find((x: any) => x.date === date)
                  const dow = new Date(date+"T12:00:00").getDay()
                  const avg = data.avgDow?.[dow] ?? 0
                  const covers = businessType === "restaurant" ? items.reduce((s:number,r:any)=>s+(r.party_size??2),0) : items.length
                  const isExpanded = expandedDate === date

                  return (
                    <div key={date} style={{ background: "#0a0a0a", border: "1px solid #111", borderRadius: 12, overflow: "hidden" }}>
                      <div onClick={() => setExpandedDate(isExpanded ? null : date)}
                        style={{ padding: "14px 16px", display: "flex", alignItems: "center", gap: 12, cursor: "pointer" }}>
                        <div style={{ flex: 1 }}>
                          <div style={{ display: "flex", alignItems: "center", gap: 8, marginBottom: 4 }}>
                            <span style={{ fontSize: 14, fontWeight: 800, color: "#fff" }}>{fmtDate(date)}</span>
                            {date === tomorrow && <span style={{ background: accentBg, color: accent, fontSize: 10, fontWeight: 700, padding: "1px 8px", borderRadius: 20 }}>Tomorrow</span>}
                            {w && <span style={{ fontSize: 13 }}>{w.label} · {w.tempMax}°F</span>}
                          </div>
                          <div style={{ display: "flex", gap: 12, fontSize: 12, color: "#666" }}>
                            <span><span style={{ color: accent, fontWeight: 800 }}>{items.length}</span> {businessType === "restaurant" ? "reservations" : "bookings"}</span>
                            {businessType === "restaurant" && <span><span style={{ color: "#50c8a0", fontWeight: 800 }}>{covers}</span> covers</span>}
                            {avg > 0 && <span style={{ color: covers > avg ? "#50c8a0" : "#e07030" }}>
                              {covers > avg ? "" : ""} avg {avg} {businessType === "restaurant" ? "covers" : "bookings"}
                            </span>}
                          </div>
                        </div>
                        {isExpanded ? <ChevronUp size={14} color="#555" /> : <ChevronDown size={14} color="#555" />}
                      </div>

                      {isExpanded && (
                        <div style={{ borderTop: "1px solid #111", padding: "12px 16px" }}>
                          {businessType === "grooming" && (() => {
                            const svcMap: Record<string,number> = {}
                            items.forEach((a: any) => { svcMap[a.service_type||"Unknown"]=(svcMap[a.service_type||"Unknown"]||0)+1 })
                            return (
                              <div style={{ display: "flex", flexDirection: "column", gap: 8 }}>
                                <div style={{ display: "flex", gap: 6, flexWrap: "wrap", marginBottom: 8 }}>
                                  {Object.entries(svcMap).map(([svc, cnt]) => (
                                    <span key={svc} style={{ background: accentBg, border: `1px solid ${accentBorder}`, borderRadius: 6, padding: "3px 10px", fontSize: 11, color: accent, fontWeight: 700 }}>{cnt}x {svc}</span>
                                  ))}
                                </div>
                                {items.sort((a:any,b:any)=>(a.requested_time||"").localeCompare(b.requested_time||"")).map((a: any) => (
                                  <div key={a.id} style={{ background: "#111", borderRadius: 8, padding: "10px 12px", display: "flex", gap: 10, alignItems: "flex-start" }}>
                                    <div style={{ minWidth: 52, fontSize: 11, color: accent, fontWeight: 700 }}>{a.requested_time || "TBD"}</div>
                                    <div style={{ flex: 1 }}>
                                      <div style={{ fontSize: 13, fontWeight: 700, color: "#fff" }}>{a.dog_name || "Dog"} · {a.breed || "Mixed"}</div>
                                      <div style={{ fontSize: 11, color: "#666" }}>{a.service_type} · {a.customer_name}</div>
                                      {a.notes && <div style={{ fontSize: 11, color: "#555", marginTop: 2 }}> {a.notes}</div>}
                                    </div>
                                  </div>
                                ))}
                              </div>
                            )
                          })()}

                          {businessType === "restaurant" && (
                            <div style={{ display: "flex", flexDirection: "column", gap: 6 }}>
                              {items.sort((a:any,b:any)=>(a.time||"").localeCompare(b.time||"")).map((r: any) => (
                                <div key={r.id} style={{ background: "#111", borderRadius: 8, padding: "10px 12px", display: "flex", gap: 10, alignItems: "flex-start" }}>
                                  <div style={{ minWidth: 52, fontSize: 11, color: accent, fontWeight: 700 }}>{r.time ? r.time.slice(0,5) : "TBD"}</div>
                                  <div style={{ flex: 1 }}>
                                    <div style={{ fontSize: 13, fontWeight: 700, color: "#fff" }}>{r.customer_name} · <span style={{ color: "#50c8a0" }}>Party of {r.party_size}</span></div>
                                    {r.table_section && <div style={{ fontSize: 11, color: "#666" }}>Section: {r.table_section}</div>}
                                    {r.special_requests && <div style={{ fontSize: 11, color: "#e07030", marginTop: 2 }}> {r.special_requests}</div>}
                                  </div>
                                </div>
                              ))}
                            </div>
                          )}

                          {(businessType === "landscaping" || businessType === "contractor") && (
                            <div style={{ display: "flex", flexDirection: "column", gap: 6 }}>
                              {items.map((j: any) => (
                                <div key={j.id} style={{ background: "#111", borderRadius: 8, padding: "10px 12px" }}>
                                  <div style={{ fontSize: 13, fontWeight: 700, color: "#fff" }}>{j.title}</div>
                                  <div style={{ fontSize: 11, color: "#666" }}>{j.client_name} · {j.service_type}</div>
                                  {j.value > 0 && <div style={{ fontSize: 11, color: "#50c8a0", fontWeight: 700, marginTop: 2 }}>${Number(j.value).toLocaleString()}</div>}
                                </div>
                              ))}
                            </div>
                          )}
                        </div>
                      )}
                    </div>
                  )
                })}
              </div>
            </div>
          )}

          {Object.keys(data.byDate ?? {}).length === 0 && (
            <div style={{ background: "#0a0a0a", border: "1px solid #111", borderRadius: 12, padding: 32, textAlign: "center", marginBottom: 20 }}>
              <div style={{ fontSize: 24, marginBottom: 8 }}></div>
              <div style={{ fontSize: 14, color: "#555" }}>No bookings for this period yet</div>
              <div style={{ fontSize: 12, color: "#333", marginTop: 4 }}>AI analysis below is based on your historical patterns</div>
            </div>
          )}

          {/* AI Prep Sheet */}
          {data.aiPrep && (
            <div style={{ background: "#080808", border: `1px solid ${accentBorder}`, borderRadius: 14, overflow: "hidden" }}>
              <div onClick={() => setExpandAI(!expandAI)} style={{ padding: "16px 20px", display: "flex", alignItems: "center", justifyContent: "space-between", cursor: "pointer", borderBottom: expandAI ? "1px solid #111" : "none" }}>
                <div style={{ display: "flex", alignItems: "center", gap: 10 }}>
                  <div style={{ background: accentBg, border: `1px solid ${accentBorder}`, borderRadius: 8, width: 32, height: 32, display: "flex", alignItems: "center", justifyContent: "center", fontSize: 16 }}></div>
                  <div>
                    <div style={{ fontSize: 14, fontWeight: 800, color: "#fff" }}>AI Prep Analysis</div>
                    <div style={{ fontSize: 11, color: "#555" }}>Generated for {viewLabel} · based on live data</div>
                  </div>
                </div>
                {expandAI ? <ChevronUp size={16} color="#555" /> : <ChevronDown size={16} color="#555" />}
              </div>
              {expandAI && (
                <div style={{ padding: "20px 20px" }}>
                  <MarkdownText text={data.aiPrep} color={accent} />
                </div>
              )}
            </div>
          )}
        </>
      )}
    </div>
  )
}
