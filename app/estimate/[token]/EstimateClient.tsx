"use client"

import { useRef, useState, useEffect } from "react"

const ACCENT = "#50c8a0"

interface Service {
  service: string
  sqft: number
  ratePerSqft: number
  price?: number
  description?: string
}

interface Quote {
  token: string
  business_name: string
  customer_name: string | null
  customer_email: string | null
  address: string
  area_sqft: number | null
  services: Service[]
  total: number
  notes: string | null
  map_image_url: string | null
  status: string
  signed_at: string | null
}

// Service icons by name keyword
function serviceIcon(name: string): string {
  const n = name.toLowerCase()
  if (n.includes("mow")) return ""
  if (n.includes("tree") || n.includes("trim") || n.includes("hedge")) return ""
  if (n.includes("mulch")) return ""
  if (n.includes("debris") || n.includes("cleanup") || n.includes("leaf")) return ""
  if (n.includes("fert")) return ""
  if (n.includes("edg")) return ""
  return ""
}

export default function EstimateClient({ quote }: { quote: Quote }) {
  const canvasRef = useRef<HTMLCanvasElement>(null)
  const [drawing, setDrawing] = useState(false)
  const [hasSignature, setHasSignature] = useState(false)
  const [signing, setSigning] = useState(false)
  const [approved, setApproved] = useState(quote.status === "approved")
  const [err, setErr] = useState("")

  const lineTotal = (svc: Service) => svc.price ?? svc.sqft * svc.ratePerSqft
  const displayTotal = (quote.services || []).reduce((s, l) => s + lineTotal(l), 0) || quote.total || 0

  useEffect(() => {
    const canvas = canvasRef.current
    if (!canvas) return
    const ctx = canvas.getContext("2d")
    if (!ctx) return
    ctx.strokeStyle = "#111"
    ctx.lineWidth = 2.5
    ctx.lineCap = "round"
    ctx.lineJoin = "round"
  }, [])

  function getPos(e: React.MouseEvent | React.TouchEvent, canvas: HTMLCanvasElement) {
    const rect = canvas.getBoundingClientRect()
    const sx = canvas.width / rect.width
    const sy = canvas.height / rect.height
    if ("touches" in e) {
      const t = e.touches[0]
      return { x: (t.clientX - rect.left) * sx, y: (t.clientY - rect.top) * sy }
    }
    return { x: (e.clientX - rect.left) * sx, y: (e.clientY - rect.top) * sy }
  }

  function startDraw(e: React.MouseEvent | React.TouchEvent) {
    const canvas = canvasRef.current; if (!canvas) return
    const ctx = canvas.getContext("2d")!
    ctx.beginPath(); ctx.moveTo(getPos(e, canvas).x, getPos(e, canvas).y)
    setDrawing(true)
  }
  function draw(e: React.MouseEvent | React.TouchEvent) {
    if (!drawing) return; e.preventDefault()
    const canvas = canvasRef.current; if (!canvas) return
    const ctx = canvas.getContext("2d")!
    const p = getPos(e, canvas); ctx.lineTo(p.x, p.y); ctx.stroke()
    setHasSignature(true)
  }
  function endDraw() { setDrawing(false) }
  function clearSig() {
    const canvas = canvasRef.current; if (!canvas) return
    canvas.getContext("2d")!.clearRect(0, 0, canvas.width, canvas.height)
    setHasSignature(false)
  }

  async function approveEstimate() {
    if (!hasSignature) { setErr("Please sign above to approve"); return }
    setSigning(true); setErr("")
    const sigData = canvasRef.current!.toDataURL("image/png")
    const res = await fetch("/api/estimate/sign", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ token: quote.token, signature_data: sigData }),
    })
    const data = await res.json()
    if (data.ok) setApproved(true)
    else setErr(data.error || "Failed to save — try again")
    setSigning(false)
  }

  //  APPROVED 
  if (approved) return (
    <div style={{ minHeight: "100vh", background: "#f0f4f0", display: "flex", alignItems: "center", justifyContent: "center", padding: 24 }}>
      <div style={{ background: "#fff", borderRadius: 20, padding: "48px 32px", maxWidth: 440, width: "100%", textAlign: "center", boxShadow: "0 8px 40px rgba(0,0,0,0.1)" }}>
        <div style={{ fontSize: 72, marginBottom: 20 }}></div>
        <h2 style={{ fontSize: 26, fontWeight: 900, color: "#0a1a0a", marginBottom: 8, margin: "0 0 8px" }}>Estimate Approved!</h2>
        <p style={{ color: "#888", fontSize: 14, marginBottom: 24, lineHeight: 1.6 }}>
          {quote.customer_name ? `Thanks, ${quote.customer_name}! ` : ""}
          <strong>{quote.business_name}</strong> has been notified and will contact you to schedule.
        </p>
        <div style={{ background: "#0a1a0a", borderRadius: 14, padding: "20px 24px", display: "inline-block", width: "100%", boxSizing: "border-box" as const }}>
          <div style={{ fontSize: 36, fontWeight: 900, color: ACCENT }}>${displayTotal.toFixed(0)}</div>
          <div style={{ fontSize: 13, color: "#4a8a4a", marginTop: 4 }}>Approved total</div>
        </div>
        {quote.signed_at && (
          <p style={{ color: "#ccc", fontSize: 12, marginTop: 16 }}>Signed {new Date(quote.signed_at).toLocaleString()}</p>
        )}
      </div>
    </div>
  )

  //  ESTIMATE DOCUMENT 
  return (
    <div style={{ minHeight: "100vh", background: "#f0f4f0", fontFamily: "-apple-system, Arial, sans-serif" }}>

      {/* Hero header */}
      <div style={{ background: "#0a1a0a", padding: "0 0 0 0" }}>
        <div style={{ maxWidth: 680, margin: "0 auto", padding: "24px 24px 0" }}>
          <div style={{ display: "flex", justifyContent: "space-between", alignItems: "flex-start", marginBottom: 24 }}>
            <div>
              <div style={{ fontSize: 22, fontWeight: 900, color: ACCENT }}>{quote.business_name}</div>
              <div style={{ fontSize: 12, color: "#3a6a3a", marginTop: 3, letterSpacing: 0.5, textTransform: "uppercase" as const }}>Property Inspection Estimate</div>
            </div>
            <div style={{ textAlign: "right" as const }}>
              <button onClick={() => window.print()} style={{ background: "transparent", border: "1px solid #2a4a2a", borderRadius: 8, padding: "7px 14px", color: "#4a8a4a", fontSize: 12, cursor: "pointer" }}>
                Save PDF
              </button>
              <div style={{ fontSize: 11, color: "#3a5a3a", marginTop: 6 }}>{new Date().toLocaleDateString("en-US", { month: "long", day: "numeric", year: "numeric" })}</div>
            </div>
          </div>
        </div>

        {/* Satellite image — full width in dark header */}
        {quote.map_image_url && (
          <div style={{ position: "relative" as const, overflow: "hidden" }}>
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img src={quote.map_image_url} alt="Property satellite measurement" style={{ width: "100%", display: "block", maxHeight: 300, objectFit: "cover" as const }} />
            <div style={{ position: "absolute" as const, inset: 0, background: "linear-gradient(transparent 40%, rgba(0,0,0,0.85))" }} />
            <div style={{ position: "absolute" as const, bottom: 0, left: 0, right: 0, padding: "20px 24px" }}>
              <div style={{ maxWidth: 680, margin: "0 auto" }}>
                <div style={{ fontSize: 15, fontWeight: 700, color: "#fff", marginBottom: 4 }}> {quote.address}</div>
                {quote.area_sqft && (
                  <div style={{ display: "inline-flex", alignItems: "center", gap: 6, background: `${ACCENT}22`, border: `1px solid ${ACCENT}55`, borderRadius: 20, padding: "4px 12px" }}>
                    <div style={{ width: 8, height: 8, borderRadius: 2, background: ACCENT }} />
                    <span style={{ fontSize: 13, color: ACCENT, fontWeight: 700 }}>{Number(quote.area_sqft).toLocaleString()} sq ft lawn measured</span>
                  </div>
                )}
              </div>
            </div>
          </div>
        )}
      </div>

      {/* Content */}
      <div style={{ maxWidth: 680, margin: "0 auto", padding: "24px 20px" }}>

        {/* Greeting */}
        <div style={{ background: "#fff", borderRadius: 16, padding: "22px 26px", marginBottom: 16, boxShadow: "0 2px 12px rgba(0,0,0,0.05)" }}>
          {quote.customer_name && (
            <p style={{ fontSize: 16, color: "#111", margin: "0 0 6px", fontWeight: 600 }}>Hi {quote.customer_name},</p>
          )}
          <p style={{ color: "#666", fontSize: 14, margin: 0, lineHeight: 1.7 }}>
            Here is your landscaping estimate for <strong>{quote.address}</strong>.
            Review the services below, then sign to approve — we&apos;ll reach out to schedule.
          </p>
        </div>

        {/* Contractor notes — if AI inspection was run */}
        {quote.notes && (
          <div style={{ background: "#fff", borderRadius: 16, padding: "18px 22px", marginBottom: 16, boxShadow: "0 2px 12px rgba(0,0,0,0.05)", borderLeft: `4px solid ${ACCENT}` }}>
            <div style={{ fontSize: 11, fontWeight: 700, color: ACCENT, textTransform: "uppercase" as const, letterSpacing: 1, marginBottom: 8 }}>Contractor Inspection Notes</div>
            <p style={{ color: "#555", fontSize: 14, margin: 0, lineHeight: 1.65, fontStyle: "italic" }}>"{quote.notes}"</p>
          </div>
        )}

        {/* Services */}
        <div style={{ background: "#fff", borderRadius: 16, padding: "22px 26px", marginBottom: 16, boxShadow: "0 2px 12px rgba(0,0,0,0.05)" }}>
          <div style={{ fontSize: 11, fontWeight: 700, color: "#bbb", textTransform: "uppercase" as const, letterSpacing: 1, marginBottom: 18 }}>Services Included</div>

          {(quote.services || []).map((s: Service, i: number) => {
            const price = lineTotal(s)
            const desc = s.description ?? `${Number(s.sqft).toLocaleString()} sq ft`
            const icon = serviceIcon(s.service)
            const isLast = i === quote.services.length - 1
            return (
              <div key={i} style={{ display: "flex", alignItems: "center", gap: 14, padding: "14px 0", borderBottom: isLast ? "none" : "1px solid #f4f4f4" }}>
                <div style={{ width: 40, height: 40, borderRadius: 10, background: "#f0faf4", display: "flex", alignItems: "center", justifyContent: "center", fontSize: 20, flexShrink: 0 }}>
                  {icon}
                </div>
                <div style={{ flex: 1, minWidth: 0 }}>
                  <div style={{ fontSize: 15, fontWeight: 700, color: "#111" }}>{s.service}</div>
                  <div style={{ fontSize: 12, color: "#aaa", marginTop: 2 }}>{desc}</div>
                </div>
                <div style={{ fontSize: 20, fontWeight: 900, color: "#111", flexShrink: 0 }}>
                  ${price.toFixed(0)}
                </div>
              </div>
            )
          })}

          {/* Total */}
          <div style={{ background: "#0a1a0a", borderRadius: 12, padding: "18px 20px", marginTop: 20, display: "flex", justifyContent: "space-between", alignItems: "center" }}>
            <span style={{ fontSize: 15, color: "#4a8a4a", fontWeight: 700 }}>Total Estimate</span>
            <span style={{ fontSize: 34, fontWeight: 900, color: ACCENT }}>${displayTotal.toFixed(0)}</span>
          </div>
        </div>

        {/* Signature */}
        <div style={{ background: "#fff", borderRadius: 16, padding: "22px 26px", boxShadow: "0 2px 12px rgba(0,0,0,0.05)" }}>
          <div style={{ fontSize: 11, fontWeight: 700, color: "#bbb", textTransform: "uppercase" as const, letterSpacing: 1, marginBottom: 6 }}>Approve with Signature</div>
          <p style={{ color: "#888", fontSize: 13, margin: "0 0 16px", lineHeight: 1.6 }}>
            By signing below, you approve this estimate and authorize {quote.business_name} to perform the work.
          </p>

          <div style={{ border: "2px dashed #e0e0e0", borderRadius: 12, position: "relative" as const, background: "#fafafa", cursor: "crosshair", marginBottom: 10 }}>
            <canvas
              ref={canvasRef}
              width={640} height={160}
              style={{ display: "block", width: "100%", height: 120, touchAction: "none" }}
              onMouseDown={startDraw} onMouseMove={draw} onMouseUp={endDraw} onMouseLeave={endDraw}
              onTouchStart={startDraw} onTouchMove={draw} onTouchEnd={endDraw}
            />
            {!hasSignature && (
              <div style={{ position: "absolute" as const, top: "50%", left: "50%", transform: "translate(-50%,-50%)", color: "#ccc", fontSize: 13, pointerEvents: "none", whiteSpace: "nowrap" as const }}>
                 Sign here with your finger or mouse
              </div>
            )}
          </div>

          <div style={{ marginBottom: 14 }}>
            <button onClick={clearSig} style={{ background: "none", border: "1px solid #e0e0e0", borderRadius: 8, padding: "7px 14px", color: "#aaa", fontSize: 12, cursor: "pointer" }}>
              Clear
            </button>
          </div>

          {err && <div style={{ color: "#e05555", fontSize: 13, marginBottom: 12 }}>{err}</div>}

          <button
            onClick={approveEstimate}
            disabled={signing || !hasSignature}
            style={{
              width: "100%",
              background: hasSignature ? "#0a1a0a" : "#f5f5f5",
              border: `2px solid ${hasSignature ? ACCENT : "#e8e8e8"}`,
              borderRadius: 14, padding: "18px 0",
              fontSize: 16, fontWeight: 900,
              color: hasSignature ? ACCENT : "#ccc",
              cursor: hasSignature ? "pointer" : "not-allowed",
              opacity: signing ? 0.7 : 1, transition: "all 0.2s",
            }}>
            {signing ? "Saving signature..." : hasSignature ? ` I Approve — $${displayTotal.toFixed(0)}` : "Sign above to approve"}
          </button>
        </div>

        <p style={{ textAlign: "center" as const, color: "#ccc", fontSize: 11, marginTop: 20, marginBottom: 32 }}>
          Powered by {quote.business_name} · Estimate valid for 30 days
        </p>
      </div>

      <style>{`
        @media print {
          button { display: none !important; }
          canvas { border: 1px solid #ccc !important; }
          body { background: white !important; }
        }
      `}</style>
    </div>
  )
}
