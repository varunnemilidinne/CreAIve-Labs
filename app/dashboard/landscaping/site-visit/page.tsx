"use client"

import { useRef, useState, useEffect } from "react"
import { supabase } from "@/lib/supabase"

const ACCENT = "#50c8a0"

interface ServiceLine {
  name: string
  description: string
  qty: number
  unit_price: number
  notes: string
}

interface Analysis {
  yard_size: string
  condition: string
  condition_note: string
  has_thermal: boolean
  thermal_findings: string
  thermal_severity: "none" | "minor" | "moderate" | "severe"
  services: ServiceLine[]
  total_estimate: number
  ai_summary: string
  followup_needed: string
}

export default function SiteVisitPage() {
  const [tenantId, setTenantId] = useState("")
  const [tenantName, setTenantName] = useState("")
  const [images, setImages] = useState<string[]>([])
  const [note, setNote] = useState("")
  const [showNote, setShowNote] = useState(false)
  const [analysis, setAnalysis] = useState<Analysis | null>(null)
  const [lines, setLines] = useState<ServiceLine[]>([])
  const [phone, setPhone] = useState("")
  const [analyzing, setAnalyzing] = useState(false)
  const [sending, setSending] = useState(false)
  const [step, setStep] = useState<"snap" | "result" | "done">("snap")
  const [showBreakdown, setShowBreakdown] = useState(false)
  const [editIdx, setEditIdx] = useState<number | null>(null)
  const [err, setErr] = useState("")
  const fileRef = useRef<HTMLInputElement>(null)

  useEffect(() => {
    supabase.auth.getUser().then(async ({ data: { user } }) => {
      if (!user) return
      const { data: p } = await supabase.from("profiles").select("tenant_id,name").eq("id", user.id).single()
      if (p?.tenant_id) setTenantId(p.tenant_id)
      if (p?.name) setTenantName(p.name)
    })
  }, [])

  function addPhotos(files: FileList | null) {
    if (!files) return
    Array.from(files).slice(0, 8 - images.length).forEach(file => {
      const reader = new FileReader()
      reader.onload = e => setImages(prev => [...prev, e.target?.result as string])
      reader.readAsDataURL(file)
    })
  }

  async function analyze() {
    setAnalyzing(true)
    setErr("")
    try {
      const res = await fetch("/api/landscaping/analyze-property", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ images, notes: note, tenant_id: tenantId }),
      })
      const data = await res.json()
      if (!data.analysis) throw new Error(data.error || "Analysis failed")
      setAnalysis(data.analysis)
      setLines(data.analysis.services.map((s: ServiceLine) => ({ ...s })))
      setStep("result")
    } catch (e: any) {
      setErr(e.message)
    }
    setAnalyzing(false)
  }

  const total = lines.reduce((s, l) => s + (l.qty || 1) * (l.unit_price || 0), 0)

  async function send() {
    if (!phone) { setErr("Enter customer phone"); return }
    setSending(true)
    setErr("")
    const summary = lines.filter(l => l.unit_price > 0).map(l => `• ${l.name}: $${((l.qty || 1) * l.unit_price).toFixed(0)}`).join("\n")
    const thermalNote = analysis?.has_thermal && analysis?.thermal_findings
      ? `\n Thermal Inspection Results:\n${analysis.thermal_findings}\n`
      : ""
    const body = `Here's your estimate from ${tenantName} \n\n${summary}${thermalNote}\nTotal: $${total.toFixed(0)}\n\nQuestions? Call us back!\n– ${tenantName}`
    try {
      const r = await fetch("/api/sms/send", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ to: phone, body }),
      })
      const d = await r.json()
      if (!d.ok && !d.sid) throw new Error(d.error || "Send failed")
      // save quietly in background
      supabase.auth.getUser().then(async ({ data: { user } }) => {
        if (!user) return
        await supabase.from("landscaping_estimates").insert({
          user_id: user.id,
          client_name: "Walk & Quote",
          client_phone: phone,
          client_email: "",
          property_address: "",
          property_notes: analysis?.condition_note || "",
          service_type: lines[0]?.name || "Landscaping",
          line_items: lines.map(l => ({ description: l.name + (l.description ? ` — ${l.description}` : ""), qty: l.qty || 1, unit_price: l.unit_price })),
          tax_rate: 0,
          status: "sent",
          notes: analysis?.ai_summary || "",
        })
      })
      setStep("done")
    } catch (e: any) {
      setErr(e.message)
    }
    setSending(false)
  }

  //  DONE 
  if (step === "done") return (
    <div style={{ minHeight: "100vh", background: "#030303", display: "flex", flexDirection: "column", alignItems: "center", justifyContent: "center", padding: 24, textAlign: "center" }}>
      <div style={{ fontSize: 72, marginBottom: 16 }}></div>
      <div style={{ fontSize: 26, fontWeight: 900, marginBottom: 6 }}>Sent!</div>
      <div style={{ color: "#555", fontSize: 14, marginBottom: 6 }}>{phone} received the estimate</div>
      <div style={{ fontSize: 40, fontWeight: 900, color: ACCENT, margin: "20px 0" }}>${total.toFixed(0)}</div>
      <div style={{ color: "#333", fontSize: 12, marginBottom: 32 }}>Saved to your Estimates dashboard</div>
      <button onClick={() => { setStep("snap"); setImages([]); setAnalysis(null); setLines([]); setPhone(""); setNote(""); setShowNote(false) }}
        style={{ background: "#0a1a0a", border: `1px solid ${ACCENT}`, borderRadius: 12, padding: "14px 32px", color: ACCENT, fontSize: 15, fontWeight: 700, cursor: "pointer" }}>
        New Quote
      </button>
    </div>
  )

  //  RESULT 
  if (step === "result" && analysis) return (
    <div style={{ minHeight: "100vh", background: "#030303", color: "#fff" }}>
      {/* Top bar */}
      <div style={{ padding: "16px 20px 0", display: "flex", alignItems: "center", gap: 12 }}>
        <button onClick={() => setStep("snap")} style={{ background: "none", border: "none", color: "#555", fontSize: 22, cursor: "pointer", lineHeight: 1, padding: 0 }}>‹</button>
        <span style={{ fontWeight: 700, fontSize: 16 }}>Review Estimate</span>
      </div>

      <div style={{ padding: "20px 20px 120px" }}>

        {/* Photo strip */}
        <div style={{ display: "flex", gap: 6, marginBottom: 20, overflowX: "auto", paddingBottom: 4 }}>
          {images.map((img, i) => (
            <img key={i} src={img} alt="" style={{ width: 64, height: 64, objectFit: "cover", borderRadius: 8, flexShrink: 0, border: "1px solid #1a1a1a" }} />
          ))}
        </div>

        {/* Thermal alert — shown prominently if thermal images detected */}
        {analysis.has_thermal && analysis.thermal_findings && (
          <div style={{
            background: analysis.thermal_severity === "severe" ? "#1a0500" : analysis.thermal_severity === "moderate" ? "#1a0a00" : "#0a0f1a",
            border: `1px solid ${analysis.thermal_severity === "severe" ? "#e05555" : analysis.thermal_severity === "moderate" ? "#e07030" : "#4a9edd"}`,
            borderRadius: 14, padding: "14px 16px", marginBottom: 16
          }}>
            <div style={{ display: "flex", alignItems: "center", gap: 8, marginBottom: 8 }}>
              <span style={{ fontSize: 18 }}></span>
              <span style={{ fontSize: 12, fontWeight: 800, textTransform: "uppercase", letterSpacing: 0.5,
                color: analysis.thermal_severity === "severe" ? "#e05555" : analysis.thermal_severity === "moderate" ? "#e07030" : "#4a9edd" }}>
                Thermal Analysis — {analysis.thermal_severity} issue detected
              </span>
            </div>
            <p style={{ color: "#888", fontSize: 13, margin: 0, lineHeight: 1.7 }}>{analysis.thermal_findings}</p>
          </div>
        )}

        {/* AI condition badge + summary */}
        <div style={{ background: "#0a0a0a", border: "1px solid #1a1a1a", borderRadius: 14, padding: "14px 16px", marginBottom: 16 }}>
          <div style={{ display: "flex", gap: 8, marginBottom: 8, flexWrap: "wrap" as const }}>
            <span style={{ background: "#1a1a1a", borderRadius: 20, padding: "4px 12px", fontSize: 12, fontWeight: 700, color: "#888", textTransform: "capitalize" as const }}>{analysis.yard_size} yard</span>
            <span style={{ background: analysis.condition === "good" ? "#0a1a0a" : analysis.condition === "fair" ? "#1a1000" : "#1a0a0a",
              border: `1px solid ${analysis.condition === "good" ? "#50c8a044" : analysis.condition === "fair" ? "#e0703044" : "#e0555544"}`,
              borderRadius: 20, padding: "4px 12px", fontSize: 12, fontWeight: 700,
              color: analysis.condition === "good" ? "#50c8a0" : analysis.condition === "fair" ? "#e07030" : "#e05555",
              textTransform: "capitalize" as const }}>{analysis.condition} condition</span>
            {analysis.has_thermal && (
              <span style={{ background: "#0a0f1a", border: "1px solid #4a9edd44", borderRadius: 20, padding: "4px 12px", fontSize: 12, fontWeight: 700, color: "#4a9edd" }}>
                 Thermal verified
              </span>
            )}
          </div>
          <p style={{ color: "#666", fontSize: 13, margin: 0, lineHeight: 1.6 }}>{analysis.ai_summary}</p>
        </div>

        {/* Total — the hero number */}
        <div style={{ textAlign: "center", margin: "24px 0" }}>
          <div style={{ fontSize: 14, color: "#444", fontWeight: 600, marginBottom: 4, textTransform: "uppercase", letterSpacing: 1 }}>Total Estimate</div>
          <div style={{ fontSize: 60, fontWeight: 900, color: ACCENT, lineHeight: 1 }}>${total.toFixed(0)}</div>
          <div style={{ color: "#333", fontSize: 13, marginTop: 6 }}>{lines.length} service{lines.length !== 1 ? "s" : ""} detected</div>
        </div>

        {/* Breakdown toggle */}
        <button onClick={() => setShowBreakdown(v => !v)}
          style={{ width: "100%", background: "#0a0a0a", border: "1px solid #1a1a1a", borderRadius: 12, padding: "12px 16px", color: "#666", fontSize: 13, cursor: "pointer", display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: 8 }}>
          <span>View breakdown</span>
          <span style={{ transform: showBreakdown ? "rotate(180deg)" : "none", transition: "transform 0.2s", fontSize: 16 }}>⌄</span>
        </button>

        {showBreakdown && (
          <div style={{ background: "#0a0a0a", border: "1px solid #1a1a1a", borderRadius: 12, padding: 16, marginBottom: 8 }}>
            {lines.map((line, i) => (
              <div key={i}>
                {editIdx === i ? (
                  <div style={{ padding: "10px 0", borderBottom: "1px solid #111" }}>
                    <input value={line.name} onChange={e => setLines(prev => prev.map((l, idx) => idx === i ? { ...l, name: e.target.value } : l))}
                      style={{ background: "#111", border: "1px solid #222", borderRadius: 6, padding: "7px 10px", color: "#fff", fontSize: 13, width: "100%", outline: "none", marginBottom: 8, boxSizing: "border-box" as const }} />
                    <div style={{ display: "flex", gap: 8 }}>
                      <input type="number" value={line.unit_price} onChange={e => setLines(prev => prev.map((l, idx) => idx === i ? { ...l, unit_price: Number(e.target.value) } : l))}
                        placeholder="Price $"
                        style={{ background: "#111", border: "1px solid #222", borderRadius: 6, padding: "7px 10px", color: "#fff", fontSize: 13, flex: 1, outline: "none" }} />
                      <button onClick={() => setLines(prev => prev.filter((_, idx) => idx !== i))}
                        style={{ background: "#1a0a0a", border: "1px solid #e05555", borderRadius: 6, padding: "7px 12px", color: "#e05555", fontSize: 12, cursor: "pointer" }}>Remove</button>
                      <button onClick={() => setEditIdx(null)}
                        style={{ background: "#0a1a0a", border: `1px solid ${ACCENT}`, borderRadius: 6, padding: "7px 12px", color: ACCENT, fontSize: 12, cursor: "pointer" }}>Done</button>
                    </div>
                  </div>
                ) : (
                  <div onClick={() => setEditIdx(i)}
                    style={{ padding: "12px 0", borderBottom: i < lines.length - 1 ? "1px solid #111" : "none", display: "flex", justifyContent: "space-between", alignItems: "center", cursor: "pointer" }}>
                    <div>
                      <div style={{ fontSize: 14, color: "#ccc", fontWeight: 600, textTransform: "capitalize" }}>{line.name}</div>
                      {line.description && <div style={{ fontSize: 11, color: "#444", marginTop: 2 }}>{line.description}</div>}
                    </div>
                    <div style={{ display: "flex", alignItems: "center", gap: 10 }}>
                      <span style={{ fontSize: 16, fontWeight: 700, color: "#fff" }}>${((line.qty || 1) * line.unit_price).toFixed(0)}</span>
                      <span style={{ fontSize: 11, color: "#333" }}>edit</span>
                    </div>
                  </div>
                )}
              </div>
            ))}
            <button onClick={() => setLines(prev => [...prev, { name: "", description: "", qty: 1, unit_price: 0, notes: "" }])}
              style={{ width: "100%", marginTop: 10, background: "transparent", border: "1px dashed #222", borderRadius: 8, padding: "9px", color: "#444", fontSize: 12, cursor: "pointer" }}>
              + Add service
            </button>
          </div>
        )}

        {analysis.followup_needed && (
          <div style={{ background: "#1a1200", border: "1px solid #e07030", borderRadius: 10, padding: "10px 14px", marginBottom: 8, fontSize: 12, color: "#e07030" }}>
            {analysis.followup_needed}
          </div>
        )}

        {err && <div style={{ color: "#e05555", fontSize: 13, marginBottom: 12, textAlign: "center" }}>{err}</div>}
      </div>

      {/* Sticky send bar */}
      <div style={{ position: "fixed", bottom: 0, left: 0, right: 0, background: "#080808", borderTop: "1px solid #111", padding: "12px 20px", paddingBottom: "calc(env(safe-area-inset-bottom) + 12px)", display: "flex", gap: 10, zIndex: 50 }}>
        <input
          value={phone}
          onChange={e => setPhone(e.target.value)}
          placeholder="Customer phone"
          type="tel"
          style={{ flex: 1, background: "#111", border: "1px solid #1a1a1a", borderRadius: 10, padding: "13px 14px", color: "#fff", fontSize: 15, outline: "none" }}
        />
        <button onClick={send} disabled={sending}
          style={{ background: "#0a1a0a", border: `2px solid ${ACCENT}`, borderRadius: 10, padding: "13px 20px", color: ACCENT, fontSize: 15, fontWeight: 800, cursor: "pointer", whiteSpace: "nowrap", opacity: sending ? 0.7 : 1 }}>
          {sending ? "Sending..." : `Send $${total.toFixed(0)}`}
        </button>
      </div>
    </div>
  )

  //  SNAP 
  return (
    <div style={{ minHeight: "100vh", background: "#030303", color: "#fff", display: "flex", flexDirection: "column" }}>
      {/* Header */}
      <div style={{ padding: "20px 20px 0" }}>
        <h1 style={{ fontSize: 20, fontWeight: 800, margin: "0 0 4px" }}>Walk & Quote</h1>
        <p style={{ color: "#444", fontSize: 13, margin: 0 }}>Snap photos → AI generates estimate → SMS to customer</p>
      </div>

      <div style={{ flex: 1, padding: "20px 20px 140px", display: "flex", flexDirection: "column", gap: 16 }}>

        {/* Photo grid / camera button */}
        {images.length > 0 ? (
          <div style={{ display: "grid", gridTemplateColumns: "repeat(3, 1fr)", gap: 8 }}>
            {images.map((img, i) => (
              <div key={i} style={{ position: "relative", aspectRatio: "1", borderRadius: 12, overflow: "hidden" }}>
                <img src={img} alt="" style={{ width: "100%", height: "100%", objectFit: "cover" }} />
                <button onClick={() => setImages(prev => prev.filter((_, idx) => idx !== i))}
                  style={{ position: "absolute", top: 6, right: 6, background: "rgba(0,0,0,0.75)", border: "none", borderRadius: "50%", width: 24, height: 24, color: "#fff", fontSize: 15, cursor: "pointer", display: "flex", alignItems: "center", justifyContent: "center" }}>
                  ×
                </button>
              </div>
            ))}
            {images.length < 8 && (
              <button onClick={() => fileRef.current?.click()}
                style={{ aspectRatio: "1", background: "#0a0a0a", border: "2px dashed #1a1a1a", borderRadius: 12, cursor: "pointer", display: "flex", flexDirection: "column", alignItems: "center", justifyContent: "center", gap: 4, color: "#333" }}>
                <span style={{ fontSize: 24 }}>+</span>
                <span style={{ fontSize: 11 }}>Add</span>
              </button>
            )}
          </div>
        ) : (
          <button onClick={() => fileRef.current?.click()}
            style={{ background: "#0a0a0a", border: "2px dashed #1a1a1a", borderRadius: 20, padding: "64px 24px", cursor: "pointer", display: "flex", flexDirection: "column", alignItems: "center", gap: 12, width: "100%" }}>
            <div style={{ fontSize: 56 }}></div>
            <div style={{ fontSize: 18, fontWeight: 700, color: "#ccc" }}>Tap to take photos</div>
            <div style={{ fontSize: 13, color: "#444" }}>Front yard · Back yard · Problem areas</div>
          </button>
        )}

        {/* Note — hidden until tapped */}
        {!showNote ? (
          <button onClick={() => setShowNote(true)}
            style={{ background: "none", border: "none", color: "#444", fontSize: 13, cursor: "pointer", textAlign: "left", padding: 0 }}>
            + Add a note for the AI
          </button>
        ) : (
          <textarea
            autoFocus
            value={note}
            onChange={e => setNote(e.target.value)}
            placeholder="e.g. back corner very overgrown, wants weekly service, large oak trees..."
            rows={3}
            style={{ background: "#0a0a0a", border: "1px solid #1a1a1a", borderRadius: 12, padding: "12px 14px", color: "#fff", fontSize: 13, outline: "none", resize: "none", width: "100%", boxSizing: "border-box" as const }}
          />
        )}

        {err && <div style={{ color: "#e05555", fontSize: 13, textAlign: "center" }}>{err}</div>}

        {analyzing && (
          <div style={{ textAlign: "center", padding: "12px 0" }}>
            <div style={{ fontSize: 13, color: "#555" }}>Analyzing photos...</div>
            <div style={{ fontSize: 11, color: "#333", marginTop: 4 }}>Detecting yard size · Services needed · Pricing</div>
          </div>
        )}
      </div>

      {/* Hidden file input */}
      <input ref={fileRef} type="file" accept="image/*" multiple capture="environment"
        style={{ display: "none" }} onChange={e => addPhotos(e.target.files)} />

      {/* Sticky analyze button — only visible once photos added */}
      <div style={{ position: "fixed", bottom: 0, left: 0, right: 0, padding: "16px 20px", paddingBottom: "calc(env(safe-area-inset-bottom) + 16px)", background: "linear-gradient(transparent, #030303 30%)", zIndex: 50 }}>
        <button
          onClick={analyze}
          disabled={images.length === 0 || analyzing}
          style={{
            width: "100%", borderRadius: 16, padding: "18px 0", fontSize: 17, fontWeight: 800, cursor: images.length > 0 ? "pointer" : "not-allowed",
            background: images.length > 0 ? "#0a1a0a" : "#080808",
            border: `2px solid ${images.length > 0 ? ACCENT : "#111"}`,
            color: images.length > 0 ? ACCENT : "#222",
            opacity: analyzing ? 0.7 : 1, transition: "all 0.2s",
          }}
        >
          {analyzing ? "Analyzing..." : images.length === 0 ? "Add photos to start" : `Generate Quote →`}
        </button>
      </div>
    </div>
  )
}
