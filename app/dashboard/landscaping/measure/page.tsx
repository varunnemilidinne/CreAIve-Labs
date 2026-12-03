"use client"

import { useState, useEffect, useRef } from "react"
import { supabase } from "@/lib/supabase"

const ACCENT = "#50c8a0"
const ZONE_COLORS = ["#50c8a0", "#7ee87e", "#a0d870", "#c8c850"]
const GMAPS_KEY = process.env.NEXT_PUBLIC_GOOGLE_MAPS_API_KEY ?? ""

// Default service defs (overridden by saved settings)
const DEFAULT_SERVICE_DEFS = [
  { id: "mowing",   label: "Lawn Mowing",          icon: "", active: true, pricing_type: "per_sqft",       rate: 0.025, min_price: 65 },
  { id: "trimming", label: "Tree & Hedge Trimming", icon: "", active: true, pricing_type: "per_tree_hedge", tree_rate: 175, hedge_rate: 2.5 },
  { id: "mulching", label: "Mulching",              icon: "", active: true, pricing_type: "per_bed",        bed_rate: 85, rate: 0.015 },
  { id: "cleanup",  label: "Leaf & Debris Cleanup", icon: "", active: true, pricing_type: "per_sqft",       rate: 0.05, min_price: 75 },
  { id: "fert",     label: "Fertilization",         icon: "", active: true, pricing_type: "per_sqft",       rate: 0.03, min_price: 55 },
  { id: "edging",   label: "Driveway Edging",       icon: "", active: true, pricing_type: "flat",           flat_rate: 75 },
]

type ServiceDef = typeof DEFAULT_SERVICE_DEFS[0] & { [k: string]: any }

type Screen = "address" | "finding" | "confirm" | "scanning" | "results" | "quote" | "manual" | "sent"

interface LawnZone { label: string; sqft: number; polygon: [number, number][] }
interface Inspection {
  lawn_sqft?: number; lawn_health?: string
  tree_count?: number; trees_overhang_roof?: boolean; trees_need_trimming?: boolean; tree_notes?: string
  has_hedge_rows?: boolean; hedge_linear_ft?: number; hedge_overgrown?: boolean
  mulch_bed_count?: number; mulch_beds_bare?: boolean
  debris_present?: boolean; edge_cleanup_needed?: boolean; has_pool?: boolean
}
interface RecommendedService { id: string; priority: "needed" | "recommended" | "optional"; reason: string }
interface Analysis {
  lat: number; lng: number; address: string
  sqft_estimate: number; confidence: string
  lot_sqft?: number; building_sqft?: number; driveway_sqft?: number; trees_beds_sqft?: number
  contractor_notes: string
  inspection: Inspection
  recommended_services: RecommendedService[]
  sat_url: string; polygons: LawnZone[]; house_polygon: [number, number][]
  lot_boundary?: [number, number][]
  img_width_ft: number; img_height_ft: number; zoom: number
}

// Smart price calculator — uses saved service configs
function calcPriceFromDef(svc: ServiceDef, sqft: number, insp: Inspection): number {
  switch (svc.pricing_type) {
    case "per_sqft":
      return Math.max(svc.min_price ?? 0, sqft * (svc.rate ?? 0))
    case "per_tree_hedge": {
      const trees  = (insp.tree_count ?? 0) * (svc.tree_rate ?? 175)
      const hedges = (insp.hedge_linear_ft ?? 0) * (svc.hedge_rate ?? 2.5)
      return Math.max(sqft * 0.03, trees + hedges)
    }
    case "per_bed": {
      const beds = (insp.mulch_bed_count ?? 1) * (svc.bed_rate ?? 85)
      return Math.max(beds, sqft * (svc.rate ?? 0.015))
    }
    case "flat":
      return svc.flat_rate ?? 0
    case "per_unit":
      return (svc.unit_rate ?? 0) * 1 // count not available from inspection for custom services
    default:
      return sqft * (svc.rate ?? 0.025)
  }
}

function loadGMaps(): Promise<void> {
  return new Promise((resolve, reject) => {
    if (typeof window === "undefined") return reject("ssr")
    if ((window as any).google?.maps) { resolve(); return }
    if (document.getElementById("gm-sdk")) {
      document.getElementById("gm-sdk")!.addEventListener("load", () => resolve())
      return
    }
    const s = document.createElement("script")
    s.id = "gm-sdk"
    s.src = `https://maps.googleapis.com/maps/api/js?key=${GMAPS_KEY}&libraries=geometry`
    s.async = true; s.defer = true
    s.onload = () => resolve()
    s.onerror = () => reject(new Error("Google Maps failed to load"))
    document.head.appendChild(s)
  })
}

function pctToLatLng(xPct: number, yPct: number, lat: number, lng: number, zoom: number) {
  const mpp = 156543.03392 * Math.cos(lat * Math.PI / 180) / Math.pow(2, zoom)
  const ex = ((xPct / 100) * 640 - 320) * mpp
  const en = -((yPct / 100) * 480 - 240) * mpp
  return { lat: lat + en / 111320, lng: lng + ex / (111320 * Math.cos(lat * Math.PI / 180)) }
}

export default function MeasurePage() {
  const mapRef    = useRef<HTMLDivElement>(null)
  const svRef     = useRef<HTMLDivElement>(null)
  const mapInst   = useRef<any>(null)
  const overlays  = useRef<any[]>([])
  const zoomTmr   = useRef<any>(null)

  const [tenantId, setTenantId]     = useState("")
  const [tenantName, setTenantName] = useState("")
  const [svAvailable, setSvAvailable] = useState(false)
  const [serviceDefs, setServiceDefs] = useState<ServiceDef[]>(DEFAULT_SERVICE_DEFS as ServiceDef[])
  const [screen, setScreen]         = useState<Screen>("address")
  const [addrInput, setAddrInput]   = useState("")
  const [geocoded, setGeocoded]     = useState<{ lat: number; lng: number; address: string } | null>(null)
  const [analysis, setAnalysis]     = useState<Analysis | null>(null)
  const [sqft, setSqft]             = useState(0)
  const [selected, setSelected]     = useState(new Set<string>())
  const [customer, setCustomer]     = useState({ name: "", contact: "" })
  const [notes, setNotes]           = useState("")
  const [sending, setSending]       = useState(false)
  const [estimateUrl, setEstimateUrl] = useState("")
  const [err, setErr]               = useState("")
  const [loadMsg, setLoadMsg]       = useState("")

  useEffect(() => {
    supabase.auth.getUser().then(async ({ data: { user } }) => {
      if (!user) return
      const { data: p } = await supabase.from("profiles").select("tenant_id,name").eq("id", user.id).single()
      if (p?.tenant_id) setTenantId(p.tenant_id)
      if (p?.name) setTenantName(p.name)
      // Load custom service configs
      const res = await fetch(`/api/landscaping/services?user_id=${user.id}`)
      const data = await res.json()
      if (data.services?.length) setServiceDefs(data.services)
    })
  }, [])

  // Road map for Step 1 confirm screen
  useEffect(() => {
    if (screen !== "confirm" || !geocoded || !mapRef.current) return
    let cancelled = false
    loadGMaps().then(() => {
      if (cancelled || !mapRef.current || mapInst.current) return
      const G = (window as any).google.maps
      const map = new G.Map(mapRef.current, {
        center: { lat: geocoded.lat, lng: geocoded.lng },
        zoom: 15,
        mapTypeId: "roadmap",
        disableDefaultUI: true,
        gestureHandling: "greedy",
        clickableIcons: false,
        styles: [
          { featureType: "all",       elementType: "geometry",           stylers: [{ color: "#0e0e0e" }] },
          { featureType: "road",      elementType: "geometry",           stylers: [{ color: "#1c1c1c" }] },
          { featureType: "road",      elementType: "labels.text.fill",   stylers: [{ color: "#444" }] },
          { featureType: "road.arterial", elementType: "geometry",       stylers: [{ color: "#252525" }] },
          { featureType: "water",     elementType: "geometry",           stylers: [{ color: "#060606" }] },
          { featureType: "landscape", elementType: "geometry",           stylers: [{ color: "#111" }] },
          { featureType: "poi",       elementType: "geometry",           stylers: [{ color: "#0d0d0d" }] },
          { featureType: "building",  elementType: "geometry",           stylers: [{ color: "#1a1a1a" }] },
          { featureType: "building",  elementType: "geometry.stroke",    stylers: [{ color: "#2a2a2a" }] },
          { featureType: "administrative", elementType: "labels.text.fill", stylers: [{ color: "#555" }] },
        ],
      })
      mapInst.current = map
      new G.Marker({
        position: { lat: geocoded.lat, lng: geocoded.lng },
        map,
        icon: { path: G.SymbolPath.CIRCLE, scale: 11, fillColor: "#e05555", fillOpacity: 1, strokeColor: "#fff", strokeWeight: 2.5 },
      })
      let z = 15
      zoomTmr.current = setInterval(() => {
        z += 0.5; map.setZoom(Math.min(z, 19))
        if (z >= 19) { clearInterval(zoomTmr.current); zoomTmr.current = null }
      }, 130)

      // Street View alongside
      if (svRef.current) {
        const svc = new G.StreetViewService()
        svc.getPanorama({ location: { lat: geocoded.lat, lng: geocoded.lng }, radius: 150 }, (data: any, status: string) => {
          if (status === "OK" && svRef.current) {
            new G.StreetViewPanorama(svRef.current, {
              position: { lat: geocoded.lat, lng: geocoded.lng },
              pov: { heading: 0, pitch: 5 },
              addressControl: false, enableCloseButton: false, fullscreenControl: false,
              motionTracking: false, motionTrackingControl: false,
              panControl: true, linksControl: false, zoomControl: false,
            })
            setSvAvailable(true)
          }
        })
      }
    }).catch(() => {})
    return () => { cancelled = true }
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [screen])


  function resetMap() {
    clearInterval(zoomTmr.current); zoomTmr.current = null
    overlays.current.forEach(o => o.setMap(null)); overlays.current = []
    mapInst.current = null
  }

  async function findProperty() {
    if (!addrInput.trim()) return
    setErr(""); setScreen("finding"); setLoadMsg("Locating property on map...")
    try {
      await loadGMaps()
      const geocoder = new (window as any).google.maps.Geocoder()
      const result: any = await new Promise((res, rej) =>
        geocoder.geocode({ address: addrInput }, (results: any, status: string) => {
          if (status === "OK" && results?.[0]) res(results[0])
          else rej(status)
        })
      )
      setGeocoded({ lat: result.geometry.location.lat(), lng: result.geometry.location.lng(), address: result.formatted_address })
      setScreen("confirm")
    } catch {
      setErr("Address not found — add city and state")
      setScreen("address")
    }
  }

  async function scanProperty() {
    if (!geocoded) return
    resetMap()
    setScreen("scanning")
    setLoadMsg("Reading property lot lines...")
    setTimeout(() => setLoadMsg("Measuring lot boundary & building footprint..."), 3000)
    setTimeout(() => setLoadMsg("Switching to satellite view..."), 6000)
    setTimeout(() => setLoadMsg("Identifying lawn, trees, and beds..."), 10000)
    setTimeout(() => setLoadMsg("Calculating mowable area..."), 14000)
    setTimeout(() => setLoadMsg("Writing up your inspection report..."), 18000)

    const res = await fetch("/api/landscaping/auto-measure", {
      method: "POST", headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ address: geocoded.address }),
    })
    const data = await res.json()
    if (!data.ok) { setErr(data.error || "Failed to analyze — try again"); setScreen("confirm"); return }

    setAnalysis(data)
    setSqft(data.sqft_estimate)

    // Auto-select services the AI recommends — but only if the business owner has them active
    const autoSelected = new Set<string>()
    ;(data.recommended_services as RecommendedService[]).forEach(s => {
      if (s.priority === "needed" || s.priority === "recommended") {
        const def = serviceDefs.find(sd => sd.id === s.id && sd.active !== false)
        if (def) autoSelected.add(s.id)
      }
    })
    if (data.sqft_estimate > 0 && serviceDefs.find(sd => sd.id === "mowing" && sd.active !== false)) {
      autoSelected.add("mowing")
    }
    setSelected(autoSelected)
    setScreen("results")
  }

  function servicePricingDesc(id: string, sqft: number, insp: Inspection): string {
    switch (id) {
      case "mowing":   return `${sqft.toLocaleString()} sq ft lawn`
      case "cleanup":  return `${sqft.toLocaleString()} sq ft property`
      case "fert":     return `${sqft.toLocaleString()} sq ft treatment`
      case "edging":   return "Driveway & walkway edges"
      case "trimming": {
        const parts = []
        if (insp.tree_count) parts.push(`${insp.tree_count} tree${insp.tree_count > 1 ? "s" : ""}`)
        if (insp.hedge_linear_ft) parts.push(`${insp.hedge_linear_ft} ft hedge row`)
        return parts.length ? parts.join(" + ") : "Trees & hedges"
      }
      case "mulching": return insp.mulch_bed_count ? `${insp.mulch_bed_count} garden bed${insp.mulch_bed_count > 1 ? "s" : ""}` : "Garden beds"
      default: return ""
    }
  }

  async function sendEstimate() {
    if (!customer.contact.trim()) { setErr("Enter customer phone or email"); return }
    if (!analysis) return
    setSending(true); setErr("")
    const isEmail = customer.contact.includes("@")
    const insp = analysis.inspection
    const services = serviceDefs
      .filter(s => s.active && selected.has(s.id))
      .map(s => {
        const price = calcPriceFromDef(s, sqft, insp)
        return {
          service: s.label,
          sqft,
          ratePerSqft: price / (sqft || 1),
          price,
          description: servicePricingDesc(s.id, sqft, insp),
        }
      })
    const total = serviceDefs.filter(s => s.active && selected.has(s.id)).reduce((t, s) => t + calcPriceFromDef(s, sqft, insp), 0)
    const res = await fetch("/api/landscaping/send-estimate", {
      method: "POST", headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        tenant_id: tenantId, business_name: tenantName,
        address: analysis.address, lat: analysis.lat, lng: analysis.lng,
        area_sqft: sqft, services, total,
        customer: { name: customer.name, email: isEmail ? customer.contact : "", phone: isEmail ? "" : customer.contact },
        notes: notes || analysis.contractor_notes,
        map_image_url: analysis.sat_url,
        contractor_notes: analysis.contractor_notes,
        inspection: analysis.inspection,
      }),
    })
    const d = await res.json()
    if (d.token) { setEstimateUrl(d.url); setScreen("sent") }
    else setErr(d.error || "Failed to send")
    setSending(false)
  }

  const grandTotal = serviceDefs
    .filter(s => s.active && selected.has(s.id))
    .reduce((t, s) => t + calcPriceFromDef(s, sqft, analysis?.inspection ?? {}), 0)

  //  ADDRESS 
  if (screen === "address") return (
    <div style={{ minHeight: "100vh", background: "#030303", display: "flex", flexDirection: "column", alignItems: "center", justifyContent: "center", padding: "24px 20px" }}>
      <div style={{ width: "100%", maxWidth: 420 }}>
        <div style={{ textAlign: "center", marginBottom: 32 }}>
          <div style={{ fontSize: 48, marginBottom: 12 }}></div>
          <div style={{ fontSize: 22, fontWeight: 800, color: "#fff", marginBottom: 6 }}>Property Inspection</div>
          <div style={{ fontSize: 14, color: "#555" }}>AI inspects the property like a 20-year contractor — lawn, trees, hedges, beds</div>
        </div>
        <input
          value={addrInput} onChange={e => setAddrInput(e.target.value)}
          onKeyDown={e => e.key === "Enter" && findProperty()}
          placeholder="Customer address — e.g. 123 Oak St, Austin TX" autoFocus
          style={{ width: "100%", boxSizing: "border-box" as const, background: "#0e0e0e", border: "1.5px solid #222", borderRadius: 14, padding: "16px 18px", color: "#fff", fontSize: 16, outline: "none", marginBottom: 12 }}
        />
        {err && <div style={{ background: "#1a0800", border: "1px solid #e05555", borderRadius: 10, padding: "10px 14px", color: "#e05555", fontSize: 13, marginBottom: 12 }}>{err}</div>}
        <button onClick={findProperty} disabled={!addrInput.trim()}
          style={{ width: "100%", background: addrInput.trim() ? ACCENT : "#111", border: "none", borderRadius: 14, padding: "16px 0", color: addrInput.trim() ? "#000" : "#333", fontSize: 16, fontWeight: 800, cursor: "pointer", marginBottom: 12 }}>
          Inspect Property →
        </button>
        <button onClick={() => { setErr(""); setScreen("manual") }}
          style={{ width: "100%", background: "transparent", border: "1px solid #1a1a1a", borderRadius: 14, padding: "13px 0", color: "#555", fontSize: 14, cursor: "pointer" }}>
          Enter sq ft manually
        </button>
      </div>
    </div>
  )

  //  FINDING / SCANNING 
  if (screen === "finding" || screen === "scanning") return (
    <div style={{ minHeight: "100vh", background: "#030303", display: "flex", flexDirection: "column", alignItems: "center", justifyContent: "center", padding: 24 }}>
      <div style={{ textAlign: "center" }}>
        <div style={{ fontSize: 56, marginBottom: 20, animation: screen === "scanning" ? "pulse 1.5s ease-in-out infinite" : "spin 2s linear infinite" }}>
          {screen === "scanning" ? "" : ""}
        </div>
        <div style={{ fontSize: 16, fontWeight: 700, color: ACCENT, marginBottom: 8 }}>{loadMsg}</div>
        <div style={{ fontSize: 13, color: "#444", marginBottom: 20 }}>{geocoded?.address || addrInput}</div>
        {screen === "scanning" && (
          <div style={{ display: "flex", flexDirection: "column" as const, gap: 7, textAlign: "left" as const, background: "#0a0a0a", border: "1px solid #1a1a1a", borderRadius: 12, padding: "14px 20px", width: 280 }}>
            <div style={{ fontSize: 12, color: "#333" }}> Property confirmed on map</div>
            <div style={{ fontSize: 12, color: ACCENT }}>→ Running satellite inspection...</div>
            <div style={{ fontSize: 11, color: "#2a2a2a", marginTop: 4 }}>Checking lawn · trees · hedges · beds</div>
          </div>
        )}
        <div style={{ width: 200, height: 4, background: "#111", borderRadius: 4, overflow: "hidden", margin: "20px auto 0" }}>
          <div style={{ height: "100%", background: ACCENT, borderRadius: 4, animation: "progress 8s ease-in-out infinite" }} />
        </div>
      </div>
      <style>{`
        @keyframes spin    { from{transform:rotate(0deg)} to{transform:rotate(360deg)} }
        @keyframes pulse   { 0%,100%{transform:scale(1)} 50%{transform:scale(1.12)} }
        @keyframes progress{ 0%{width:5%} 40%{width:60%} 80%{width:85%} 100%{width:96%} }
      `}</style>
    </div>
  )

  //  CONFIRM (Step 1: road map + street view split) 
  if (screen === "confirm" && geocoded) return (
    <div style={{ height: "100vh", background: "#030303", display: "flex", flexDirection: "column" }}>
      {/* Header */}
      <div style={{ padding: "14px 16px", display: "flex", alignItems: "center", gap: 12, background: "#080808", borderBottom: "1px solid #111", flexShrink: 0, zIndex: 10 }}>
        <button onClick={() => { resetMap(); setSvAvailable(false); setScreen("address") }} style={{ background: "none", border: "none", color: "#555", fontSize: 24, cursor: "pointer" }}>‹</button>
        <div>
          <div style={{ fontSize: 13, fontWeight: 800, color: "#fff" }}>Step 1 — Confirm Property</div>
          <div style={{ fontSize: 11, color: "#444", marginTop: 1 }}>{geocoded.address}</div>
        </div>
      </div>

      {/* Split view: Road Map + Street View */}
      <div style={{ flex: 1, minHeight: 0, display: "flex", flexDirection: "column" as const }}>
        {/* Road map — top half */}
        <div style={{ position: "relative" as const, flex: svAvailable ? "0 0 50%" : 1 }}>
          <div ref={mapRef} style={{ position: "absolute" as const, inset: 0 }} />
          <div style={{ position: "absolute" as const, top: 10, left: 10, background: "rgba(0,0,0,0.75)", border: `1px solid ${ACCENT}44`, borderRadius: 20, padding: "5px 12px", backdropFilter: "blur(8px)", zIndex: 1 }}>
            <span style={{ fontSize: 11, color: ACCENT, fontWeight: 700 }}> Road Map</span>
          </div>
        </div>

        {/* Street View — bottom half, appears once loaded */}
        {svAvailable && (
          <div style={{ position: "relative" as const, flex: "0 0 50%", borderTop: "2px solid #111" }}>
            <div ref={svRef} style={{ position: "absolute" as const, inset: 0 }} />
            <div style={{ position: "absolute" as const, top: 10, left: 10, background: "rgba(0,0,0,0.75)", border: "1px solid #44444444", borderRadius: 20, padding: "5px 12px", backdropFilter: "blur(8px)", zIndex: 1 }}>
              <span style={{ fontSize: 11, color: "#aaa", fontWeight: 700 }}> Street View</span>
            </div>
          </div>
        )}
        {/* Street View loading placeholder */}
        {!svAvailable && (
          <div ref={svRef} style={{ display: "none" }} />
        )}
      </div>

      {/* Confirm panel */}
      <div style={{ background: "#080808", borderTop: "1px solid #111", padding: "14px 16px", paddingBottom: "calc(env(safe-area-inset-bottom) + 14px)", flexShrink: 0 }}>
        <div style={{ display: "flex", gap: 8, alignItems: "center", marginBottom: 12, padding: "9px 14px", background: "#0c0c0c", border: "1px solid #1a1a1a", borderRadius: 11 }}>
          <div style={{ width: 9, height: 9, borderRadius: "50%", background: "#e05555", flexShrink: 0 }} />
          <span style={{ fontSize: 12, color: "#777" }}>Red pin = geocoded location. Street view confirms the right house.</span>
        </div>
        {err && <div style={{ color: "#e05555", fontSize: 13, textAlign: "center" as const, marginBottom: 10 }}>{err}</div>}
        <button onClick={scanProperty}
          style={{ width: "100%", background: ACCENT, border: "none", borderRadius: 14, padding: "15px 0", color: "#000", fontSize: 16, fontWeight: 800, cursor: "pointer", marginBottom: 8 }}>
           Correct — Run Full Inspection
        </button>
        <button onClick={() => { resetMap(); setSvAvailable(false); setScreen("address") }}
          style={{ width: "100%", background: "transparent", border: "1px solid #222", borderRadius: 14, padding: "11px 0", color: "#555", fontSize: 14, cursor: "pointer" }}>
          ← Wrong address
        </button>
      </div>
    </div>
  )

  //  RESULTS (Step 2: satellite + contractor inspection report) 
  if (screen === "results" && analysis) {
    const insp = analysis.inspection
    const confColor = analysis.confidence === "high" ? ACCENT : analysis.confidence === "medium" ? "#f0b429" : "#e07030"

    const inspectionItems = [
      insp.lawn_sqft && {
        icon: "", label: "Lawn",
        value: `${insp.lawn_sqft.toLocaleString()} sqft`,
        detail: insp.lawn_health === "healthy" ? "Looks healthy" : insp.lawn_health === "sparse" ? "Sparse areas" : "Patchy",
        ok: insp.lawn_health === "healthy",
      },
      insp.tree_count && insp.tree_count > 0 && {
        icon: "", label: "Trees",
        value: `${insp.tree_count} tree${insp.tree_count > 1 ? "s" : ""}`,
        detail: insp.trees_need_trimming ? insp.tree_notes || "Need trimming" : "Looks maintained",
        ok: !insp.trees_need_trimming,
        warn: insp.trees_overhang_roof ? "Overhanging roof" : undefined,
      },
      insp.has_hedge_rows && {
        icon: "", label: "Hedges",
        value: insp.hedge_linear_ft ? `${insp.hedge_linear_ft} linear ft` : "Present",
        detail: insp.hedge_overgrown ? "Overgrown, needs shaping" : "Looks maintained",
        ok: !insp.hedge_overgrown,
      },
      insp.mulch_bed_count && insp.mulch_bed_count > 0 && {
        icon: "", label: "Mulch Beds",
        value: `${insp.mulch_bed_count} bed${insp.mulch_bed_count > 1 ? "s" : ""}`,
        detail: insp.mulch_beds_bare ? "Bare — needs fresh mulch" : "Looks maintained",
        ok: !insp.mulch_beds_bare,
      },
      {
        icon: "", label: "Debris",
        value: insp.debris_present ? "Found" : "Clean",
        detail: insp.debris_present ? "Leaf litter / debris present" : "No visible debris",
        ok: !insp.debris_present,
      },
      insp.edge_cleanup_needed !== undefined && {
        icon: "", label: "Edges",
        value: insp.edge_cleanup_needed ? "Needs edging" : "Clean",
        detail: insp.edge_cleanup_needed ? "Grass encroaching on driveway" : "Edges look clean",
        ok: !insp.edge_cleanup_needed,
      },
      insp.has_pool && { icon: "", label: "Pool", value: "Present", detail: "Pool area visible", ok: true },
    ].filter(Boolean) as any[]

    return (
      <div style={{ height: "100vh", background: "#030303", display: "flex", flexDirection: "column" }}>
        {/* Header */}
        <div style={{ padding: "14px 16px", display: "flex", alignItems: "center", gap: 12, background: "#080808", borderBottom: "1px solid #111", flexShrink: 0, zIndex: 10 }}>
          <button onClick={() => { resetMap(); setGeocoded(g => g); setScreen("confirm") }} style={{ background: "none", border: "none", color: "#555", fontSize: 24, cursor: "pointer" }}>‹</button>
          <div>
            <div style={{ fontSize: 13, fontWeight: 800, color: "#fff" }}>Inspection Report</div>
            <div style={{ fontSize: 11, color: "#444", marginTop: 1 }}>{analysis.address}</div>
          </div>
          <div style={{ marginLeft: "auto", background: "#0a1a12", border: `1px solid ${confColor}44`, borderRadius: 20, padding: "5px 12px" }}>
            <span style={{ fontSize: 11, color: confColor, fontWeight: 700 }}>
              {analysis.confidence === "high" ? " High" : analysis.confidence === "medium" ? "~ Medium" : " Low"} accuracy
            </span>
          </div>
        </div>

        {/* Static satellite + SVG polygon overlay — no zoom issues */}
        <div style={{ position: "relative", width: "100%", aspectRatio: "4/3", maxHeight: "42vh", overflow: "hidden", background: "#000", flexShrink: 0 }}>
          {analysis.sat_url && (
            <img src={analysis.sat_url} style={{ position: "absolute", inset: 0, width: "100%", height: "100%", objectFit: "fill" }} alt="satellite" />
          )}
          {/* SVG overlay — polygon % coords map directly to viewBox 0-100 */}
          <svg viewBox="0 0 100 100" preserveAspectRatio="none" style={{ position: "absolute", inset: 0, width: "100%", height: "100%" }}>
            <defs>
              {/* Clip all zone polygons to the exact lot boundary shape */}
              {analysis.lot_boundary && analysis.lot_boundary.length >= 4 && (
                <clipPath id="lot-clip">
                  <polygon points={analysis.lot_boundary.map(([x, y]) => `${x},${y}`).join(" ")} />
                </clipPath>
              )}
            </defs>
            {/* Lot boundary with house punched out */}
            {analysis.lot_boundary && analysis.lot_boundary.length >= 4 && (
              <path
                fillRule="evenodd"
                d={[
                  `M ${analysis.lot_boundary.map(([x, y]) => `${x} ${y}`).join(" L ")} Z`,
                  analysis.house_polygon?.length >= 3
                    ? `M ${analysis.house_polygon.map(([x, y]) => `${x} ${y}`).join(" L ")} Z`
                    : "",
                ].join(" ")}
                fill="#50c8a0" fillOpacity={0.22}
                stroke="rgba(255,255,255,0.7)" strokeWidth={0.4}
              />
            )}
            {/* House footprint — red */}
            {analysis.house_polygon?.length >= 3 && (
              <polygon
                points={analysis.house_polygon.map(([x, y]) => `${x},${y}`).join(" ")}
                fill="#e05555" fillOpacity={0.35}
                stroke="#ff6666" strokeWidth={0.35}
              />
            )}
            {/* Lawn zones — clipped to lot boundary */}
            <g clipPath={analysis.lot_boundary && analysis.lot_boundary.length >= 4 ? "url(#lot-clip)" : undefined}>
              {analysis.polygons.map((zone, zi) => (
                <polygon
                  key={zi}
                  points={zone.polygon.map(([x, y]) => `${x},${y}`).join(" ")}
                  fill={ZONE_COLORS[zi % ZONE_COLORS.length]} fillOpacity={0.18}
                  stroke={ZONE_COLORS[zi % ZONE_COLORS.length]} strokeWidth={0.5}
                  strokeDasharray="2,1"
                />
              ))}
            </g>
          </svg>
          {/* Zone labels */}
          {analysis.polygons.map((zone, zi) => {
            const cx = zone.polygon.reduce((s, [x]) => s + x, 0) / zone.polygon.length
            const cy = zone.polygon.reduce((s, [, y]) => s + y, 0) / zone.polygon.length
            return (
              <div key={zi} style={{
                position: "absolute", left: `${cx}%`, top: `${cy}%`,
                transform: "translate(-50%, -50%)",
                background: "rgba(0,0,0,0.78)", backdropFilter: "blur(4px)",
                color: ZONE_COLORS[zi % ZONE_COLORS.length],
                fontSize: 10, fontWeight: 800,
                padding: "2px 7px", borderRadius: 6,
                whiteSpace: "nowrap", pointerEvents: "none",
                border: `1px solid ${ZONE_COLORS[zi % ZONE_COLORS.length]}55`,
              }}>
                {zone.label} · {zone.sqft.toLocaleString()} sqft
              </div>
            )
          })}
        </div>

        {/* Scrollable report */}
        <div style={{ flex: 1, overflowY: "auto" as const, padding: "0 0 100px" }}>

          {/* Contractor notes */}
          {analysis.contractor_notes && (
            <div style={{ margin: "12px 16px 0", background: "#0a1200", border: `1px solid ${ACCENT}22`, borderRadius: 14, padding: "14px 16px" }}>
              <div style={{ fontSize: 11, color: ACCENT, fontWeight: 700, textTransform: "uppercase" as const, letterSpacing: 1, marginBottom: 6 }}>Contractor Notes</div>
              <div style={{ fontSize: 14, color: "#bbb", lineHeight: 1.55 }}>"{analysis.contractor_notes}"</div>
            </div>
          )}

          {/* Inspection findings */}
          <div style={{ margin: "12px 16px 0", background: "#0e0e0e", border: "1px solid #1a1a1a", borderRadius: 16, overflow: "hidden" }}>
            <div style={{ padding: "14px 18px 10px", fontSize: 11, color: "#444", fontWeight: 700, textTransform: "uppercase" as const, letterSpacing: 1 }}>What The AI Found</div>
            {inspectionItems.map((item, i) => (
              <div key={i} style={{ display: "flex", alignItems: "center", gap: 12, padding: "10px 18px", borderTop: "1px solid #111" }}>
                <span style={{ fontSize: 18, flexShrink: 0 }}>{item.icon}</span>
                <div style={{ flex: 1, minWidth: 0 }}>
                  <div style={{ fontSize: 13, color: "#bbb", fontWeight: 600 }}>{item.label}</div>
                  <div style={{ fontSize: 12, color: "#555", marginTop: 1 }}>{item.detail}</div>
                  {item.warn && <div style={{ fontSize: 11, color: "#e07030", marginTop: 2 }}> {item.warn}</div>}
                </div>
                <div style={{ textAlign: "right" as const, flexShrink: 0 }}>
                  <div style={{ fontSize: 13, fontWeight: 700, color: item.ok ? ACCENT : "#f0b429" }}>{item.value}</div>
                </div>
              </div>
            ))}
          </div>

          {/* Map zone legend chips */}
          {analysis.polygons.length > 0 && (
            <div style={{ margin: "10px 16px 0", display: "flex", gap: 7, flexWrap: "wrap" as const }}>
              {analysis.polygons.map((z, i) => (
                <div key={i} style={{ display: "flex", alignItems: "center", gap: 5, background: "#0e0e0e", border: `1px solid ${ZONE_COLORS[i % ZONE_COLORS.length]}44`, borderRadius: 20, padding: "4px 10px" }}>
                  <div style={{ width: 8, height: 8, borderRadius: 2, background: ZONE_COLORS[i % ZONE_COLORS.length] }} />
                  <span style={{ fontSize: 11, color: "#888" }}>{z.label}</span>
                  <span style={{ fontSize: 11, fontWeight: 700, color: ZONE_COLORS[i % ZONE_COLORS.length] }}>{z.sqft.toLocaleString()}</span>
                </div>
              ))}
              {analysis.house_polygon?.length >= 3 && (
                <div style={{ display: "flex", alignItems: "center", gap: 5, background: "#0e0e0e", border: "1px solid #e0555533", borderRadius: 20, padding: "4px 10px" }}>
                  <div style={{ width: 8, height: 8, borderRadius: 2, background: "#e05555" }} />
                  <span style={{ fontSize: 11, color: "#555" }}>House excluded</span>
                </div>
              )}
            </div>
          )}

          {/* Recommended services with smart pricing */}
          <div style={{ margin: "12px 16px 0", background: "#0e0e0e", border: "1px solid #1a1a1a", borderRadius: 16, padding: "16px 18px" }}>
            <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: 14 }}>
              <div style={{ fontSize: 11, color: "#444", fontWeight: 700, textTransform: "uppercase" as const, letterSpacing: 1 }}>Recommended Services</div>
              <div style={{ fontSize: 11, color: "#333" }}>tap to toggle</div>
            </div>
            <div style={{ display: "flex", flexDirection: "column" as const, gap: 8 }}>
              {serviceDefs.filter(s => s.active).map(svc => {
                const rec = analysis.recommended_services.find(r => r.id === svc.id)
                if (!rec && svc.id !== "mowing") return null // Only show services the AI identified
                const on = selected.has(svc.id)
                const price = calcPriceFromDef(svc, sqft, insp)
                const priority = rec?.priority ?? "optional"
                const priorityColor = priority === "needed" ? "#e07030" : priority === "recommended" ? "#f0b429" : "#444"
                const priorityLabel = priority === "needed" ? "Needed" : priority === "recommended" ? "Recommended" : "Optional"
                return (
                  <button key={svc.id} onClick={() => { const n = new Set(selected); on ? n.delete(svc.id) : n.add(svc.id); setSelected(n) }}
                    style={{ display: "flex", alignItems: "center", gap: 12, background: on ? "#0a2a1a" : "#111", border: `1.5px solid ${on ? ACCENT : "#1a1a1a"}`, borderRadius: 13, padding: "13px 16px", cursor: "pointer", textAlign: "left" as const }}>
                    <div style={{ width: 20, height: 20, borderRadius: 6, background: on ? ACCENT : "#222", border: `1.5px solid ${on ? ACCENT : "#333"}`, display: "flex", alignItems: "center", justifyContent: "center", flexShrink: 0 }}>
                      {on && <span style={{ color: "#000", fontSize: 12, fontWeight: 900 }}></span>}
                    </div>
                    <span style={{ fontSize: 18 }}>{svc.icon}</span>
                    <div style={{ flex: 1, minWidth: 0 }}>
                      <div style={{ fontSize: 14, color: on ? "#fff" : "#666", fontWeight: on ? 600 : 400 }}>{svc.label}</div>
                      {rec?.reason && <div style={{ fontSize: 11, color: "#444", marginTop: 1 }}>{rec.reason}</div>}
                    </div>
                    <div style={{ textAlign: "right" as const, flexShrink: 0 }}>
                      <div style={{ fontSize: 15, fontWeight: 800, color: on ? ACCENT : "#333" }}>${price.toFixed(0)}</div>
                      <div style={{ fontSize: 10, color: priorityColor, marginTop: 2, fontWeight: 700 }}>{priorityLabel}</div>
                    </div>
                  </button>
                )
              })}
            </div>
            {selected.size > 0 && (
              <div style={{ borderTop: "1px solid #1a1a1a", marginTop: 12, paddingTop: 12, display: "flex", justifyContent: "space-between", alignItems: "center" }}>
                <span style={{ fontSize: 13, color: "#555" }}>{selected.size} service{selected.size > 1 ? "s" : ""} selected</span>
                <span style={{ fontSize: 22, fontWeight: 900, color: ACCENT }}>${grandTotal.toFixed(0)}</span>
              </div>
            )}
          </div>

          {/* Area breakdown */}
          {analysis && (analysis.lot_sqft ?? 0) > 0 && (
            <div style={{ margin: "12px 16px 0", background: "#0e0e0e", border: "1px solid #1a1a1a", borderRadius: 16, padding: "14px 18px" }}>
              <div style={{ fontSize: 11, color: "#444", fontWeight: 700, textTransform: "uppercase" as const, letterSpacing: 1, marginBottom: 12 }}>Property Breakdown</div>
              <div style={{ display: "flex", flexDirection: "column" as const, gap: 8 }}>
                <div style={{ display: "flex", justifyContent: "space-between" }}>
                  <span style={{ fontSize: 13, color: "#555" }}> Total lot</span>
                  <span style={{ fontSize: 13, color: "#777", fontWeight: 700 }}>{(analysis.lot_sqft ?? 0).toLocaleString()} sqft</span>
                </div>
                <div style={{ display: "flex", justifyContent: "space-between" }}>
                  <span style={{ fontSize: 13, color: "#e05555" }}> House footprint</span>
                  <span style={{ fontSize: 13, color: "#e05555", fontWeight: 700 }}>− {(analysis.building_sqft ?? 0).toLocaleString()} sqft</span>
                </div>
                {(analysis.driveway_sqft ?? 0) > 0 && (
                  <div style={{ display: "flex", justifyContent: "space-between" }}>
                    <span style={{ fontSize: 13, color: "#666" }}> Driveway</span>
                    <span style={{ fontSize: 13, color: "#666", fontWeight: 700 }}>− {(analysis.driveway_sqft ?? 0).toLocaleString()} sqft</span>
                  </div>
                )}
                {(analysis.trees_beds_sqft ?? 0) > 0 && (
                  <div style={{ display: "flex", justifyContent: "space-between" }}>
                    <span style={{ fontSize: 13, color: "#666" }}> Trees, beds & hardscape</span>
                    <span style={{ fontSize: 13, color: "#666", fontWeight: 700 }}>− {(analysis.trees_beds_sqft ?? 0).toLocaleString()} sqft</span>
                  </div>
                )}
                <div style={{ borderTop: "1px solid #1a1a1a", paddingTop: 8, display: "flex", justifyContent: "space-between" }}>
                  <span style={{ fontSize: 13, color: ACCENT, fontWeight: 700 }}> Mowable lawn</span>
                  <span style={{ fontSize: 14, color: ACCENT, fontWeight: 900 }}>{sqft.toLocaleString()} sqft</span>
                </div>
              </div>
            </div>
          )}

          {/* Sq ft adjuster */}
          <div style={{ margin: "12px 16px 0", background: "#0e0e0e", border: "1px solid #1a1a1a", borderRadius: 16, padding: "14px 18px" }}>
            <div style={{ fontSize: 11, color: "#444", fontWeight: 700, textTransform: "uppercase" as const, letterSpacing: 1, marginBottom: 10 }}>Adjust Lawn Area</div>
            <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between" }}>
              <button onClick={() => setSqft(Math.max(100, sqft - 500))} style={{ width: 40, height: 40, background: "#1a1a1a", border: "none", borderRadius: 10, color: "#fff", fontSize: 22, cursor: "pointer" }}>−</button>
              <div style={{ textAlign: "center" as const }}>
                <div style={{ fontSize: 30, fontWeight: 900, color: ACCENT }}>{sqft.toLocaleString()}</div>
                <div style={{ fontSize: 11, color: "#555" }}>sq ft — mowable lawn</div>
              </div>
              <button onClick={() => setSqft(sqft + 500)} style={{ width: 40, height: 40, background: "#1a1a1a", border: "none", borderRadius: 10, color: "#fff", fontSize: 22, cursor: "pointer" }}>+</button>
            </div>
          </div>
        </div>

        {/* Sticky CTA */}
        <div style={{ position: "fixed" as const, bottom: 0, left: 0, right: 0, background: "#080808", borderTop: "1px solid #111", padding: "12px 16px", paddingBottom: "calc(env(safe-area-inset-bottom) + 12px)" }}>
          <button onClick={() => setScreen("quote")} disabled={selected.size === 0}
            style={{ width: "100%", background: selected.size > 0 ? ACCENT : "#111", border: "none", borderRadius: 14, padding: "16px 0", color: selected.size > 0 ? "#000" : "#333", fontSize: 16, fontWeight: 800, cursor: "pointer" }}>
            {selected.size === 0 ? "Select at least one service" : `Send Estimate — $${grandTotal.toFixed(0)} →`}
          </button>
        </div>
      </div>
    )
  }

  //  QUOTE 
  if (screen === "quote") return (
    <div style={{ minHeight: "100vh", background: "#030303", fontFamily: "-apple-system, sans-serif" }}>
      <div style={{ padding: "16px 16px 0", display: "flex", alignItems: "center", gap: 12 }}>
        <button onClick={() => setScreen(analysis ? "results" : "manual")} style={{ background: "none", border: "none", color: "#555", fontSize: 24, cursor: "pointer" }}>‹</button>
        <div style={{ fontSize: 16, fontWeight: 800, color: "#fff" }}>Send Estimate</div>
      </div>
      <div style={{ padding: "16px 16px 100px" }}>
        {analysis && (
          <div style={{ background: "#0e0e0e", border: `1px solid ${ACCENT}33`, borderRadius: 14, padding: "12px 16px", marginBottom: 14 }}>
            <div style={{ fontSize: 12, color: "#888", marginBottom: 6 }}>{analysis.address}</div>
            <div style={{ display: "flex", gap: 12 }}>
              {serviceDefs.filter(s => s.active && selected.has(s.id)).map(s => (
                <div key={s.id} style={{ fontSize: 12, color: "#555" }}>
                  {s.icon} <span style={{ color: ACCENT, fontWeight: 700 }}>${calcPriceFromDef(s, sqft, analysis.inspection).toFixed(0)}</span>
                </div>
              ))}
            </div>
            <div style={{ fontSize: 11, color: "#444", marginTop: 8, display: "flex", justifyContent: "space-between" }}>
              <span>{sqft.toLocaleString()} sqft lawn</span>
              <span style={{ color: ACCENT, fontWeight: 800, fontSize: 16 }}>Total: ${grandTotal.toFixed(0)}</span>
            </div>
          </div>
        )}
        <div style={{ background: "#0e0e0e", border: "1px solid #1a1a1a", borderRadius: 16, padding: "18px 20px" }}>
          <div style={{ fontSize: 11, color: "#444", fontWeight: 700, textTransform: "uppercase" as const, letterSpacing: 1, marginBottom: 14 }}>Send To</div>
          <div style={{ display: "flex", flexDirection: "column" as const, gap: 10 }}>
            <input value={customer.name} onChange={e => setCustomer(p => ({ ...p, name: e.target.value }))} placeholder="Customer name (optional)"
              style={{ background: "#111", border: "1px solid #1a1a1a", borderRadius: 10, padding: "13px 14px", color: "#fff", fontSize: 14, outline: "none" }} />
            <input value={customer.contact} onChange={e => setCustomer(p => ({ ...p, contact: e.target.value }))} placeholder="Phone or email — estimate sent here"
              style={{ background: "#111", border: "1px solid #1a1a1a", borderRadius: 10, padding: "13px 14px", color: "#fff", fontSize: 14, outline: "none" }} />
            <input value={notes} onChange={e => setNotes(e.target.value)} placeholder="Notes (optional)"
              style={{ background: "#111", border: "1px solid #1a1a1a", borderRadius: 10, padding: "13px 14px", color: "#fff", fontSize: 14, outline: "none" }} />
          </div>
        </div>
        {err && <div style={{ color: "#e05555", fontSize: 13, textAlign: "center" as const, marginTop: 12 }}>{err}</div>}
      </div>
      <div style={{ position: "fixed" as const, bottom: 0, left: 0, right: 0, background: "#080808", borderTop: "1px solid #111", padding: "12px 16px", paddingBottom: "calc(env(safe-area-inset-bottom) + 12px)" }}>
        <button onClick={sendEstimate} disabled={sending}
          style={{ width: "100%", background: ACCENT, border: "none", borderRadius: 14, padding: "16px 0", color: "#000", fontSize: 16, fontWeight: 800, cursor: "pointer", opacity: sending ? 0.7 : 1 }}>
          {sending ? "Sending..." : `Send Estimate — $${grandTotal.toFixed(0)}`}
        </button>
      </div>
    </div>
  )

  //  MANUAL ENTRY 
  if (screen === "manual") {
    const manualTotal = serviceDefs.filter(s => s.active && selected.has(s.id)).reduce((t, s) => t + calcPriceFromDef(s, sqft, {}), 0)
    return (
      <div style={{ minHeight: "100vh", background: "#030303", fontFamily: "-apple-system, sans-serif" }}>
        <div style={{ padding: "16px 16px 0", display: "flex", alignItems: "center", gap: 12 }}>
          <button onClick={() => setScreen("address")} style={{ background: "none", border: "none", color: "#555", fontSize: 24, cursor: "pointer" }}>‹</button>
          <div style={{ fontSize: 16, fontWeight: 800, color: "#fff" }}>Manual Quote</div>
        </div>
        <div style={{ padding: "16px 16px 100px" }}>
          <div style={{ background: "#0e0e0e", border: "1px solid #1a1a1a", borderRadius: 16, padding: "18px 20px", marginBottom: 14 }}>
            <div style={{ fontSize: 11, color: "#444", fontWeight: 700, textTransform: "uppercase" as const, letterSpacing: 1, marginBottom: 10 }}>Property Address</div>
            <input value={addrInput} onChange={e => setAddrInput(e.target.value)} placeholder="123 Oak St, Austin TX"
              style={{ background: "#111", border: "1px solid #1a1a1a", borderRadius: 10, padding: "13px 14px", color: "#fff", fontSize: 14, outline: "none", width: "100%", boxSizing: "border-box" as const }} />
          </div>
          <div style={{ background: "#0e0e0e", border: "1px solid #1a1a1a", borderRadius: 16, padding: "18px 20px", marginBottom: 14 }}>
            <div style={{ fontSize: 11, color: "#444", fontWeight: 700, textTransform: "uppercase" as const, letterSpacing: 1, marginBottom: 14 }}>Lawn Area</div>
            <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: 12 }}>
              <button onClick={() => setSqft(Math.max(100, sqft - 500))} style={{ width: 48, height: 48, background: "#1a1a1a", border: "none", borderRadius: 12, color: "#fff", fontSize: 24, cursor: "pointer" }}>−</button>
              <div style={{ textAlign: "center" as const }}>
                <input type="number" value={sqft || ""} onChange={e => setSqft(Math.max(0, Number(e.target.value) || 0))} placeholder="0"
                  style={{ background: "transparent", border: "none", outline: "none", fontSize: 36, fontWeight: 900, color: ACCENT, textAlign: "center" as const, width: 160 }} />
                <div style={{ fontSize: 12, color: "#555", marginTop: -4 }}>sq ft</div>
              </div>
              <button onClick={() => setSqft(sqft + 500)} style={{ width: 48, height: 48, background: "#1a1a1a", border: "none", borderRadius: 12, color: "#fff", fontSize: 24, cursor: "pointer" }}>+</button>
            </div>
          </div>
          <div style={{ background: "#0e0e0e", border: "1px solid #1a1a1a", borderRadius: 16, padding: "18px 20px", marginBottom: 14 }}>
            <div style={{ fontSize: 11, color: "#444", fontWeight: 700, textTransform: "uppercase" as const, letterSpacing: 1, marginBottom: 14 }}>Services</div>
            <div style={{ display: "flex", flexDirection: "column" as const, gap: 8 }}>
              {serviceDefs.filter(s => s.active).map(s => {
                const on = selected.has(s.id)
                const price = calcPriceFromDef(s, sqft, {})
                return (
                  <button key={s.id} onClick={() => { const n = new Set(selected); on ? n.delete(s.id) : n.add(s.id); setSelected(n) }}
                    style={{ display: "flex", justifyContent: "space-between", alignItems: "center", background: on ? "#0a2a1a" : "#111", border: `1.5px solid ${on ? ACCENT : "#1a1a1a"}`, borderRadius: 12, padding: "13px 16px", cursor: "pointer" }}>
                    <div style={{ display: "flex", alignItems: "center", gap: 10 }}>
                      <div style={{ width: 18, height: 18, borderRadius: 5, background: on ? ACCENT : "#222", border: `1.5px solid ${on ? ACCENT : "#333"}`, display: "flex", alignItems: "center", justifyContent: "center" }}>
                        {on && <span style={{ color: "#000", fontSize: 11, fontWeight: 900 }}></span>}
                      </div>
                      <span style={{ fontSize: 16 }}>{s.icon}</span>
                      <span style={{ fontSize: 14, color: on ? "#fff" : "#666", fontWeight: on ? 600 : 400 }}>{s.label}</span>
                    </div>
                    <span style={{ fontSize: 15, fontWeight: 800, color: on ? ACCENT : "#333" }}>{sqft > 0 ? `$${price.toFixed(0)}` : "—"}</span>
                  </button>
                )
              })}
            </div>
          </div>
          <div style={{ background: "#0e0e0e", border: "1px solid #1a1a1a", borderRadius: 16, padding: "18px 20px" }}>
            <div style={{ fontSize: 11, color: "#444", fontWeight: 700, textTransform: "uppercase" as const, letterSpacing: 1, marginBottom: 14 }}>Send To</div>
            <div style={{ display: "flex", flexDirection: "column" as const, gap: 10 }}>
              <input value={customer.name} onChange={e => setCustomer(p => ({ ...p, name: e.target.value }))} placeholder="Customer name (optional)"
                style={{ background: "#111", border: "1px solid #1a1a1a", borderRadius: 10, padding: "13px 14px", color: "#fff", fontSize: 14, outline: "none" }} />
              <input value={customer.contact} onChange={e => setCustomer(p => ({ ...p, contact: e.target.value }))} placeholder="Phone or email"
                style={{ background: "#111", border: "1px solid #1a1a1a", borderRadius: 10, padding: "13px 14px", color: "#fff", fontSize: 14, outline: "none" }} />
            </div>
          </div>
          {err && <div style={{ color: "#e05555", fontSize: 13, textAlign: "center" as const, marginTop: 12 }}>{err}</div>}
        </div>
        <div style={{ position: "fixed" as const, bottom: 0, left: 0, right: 0, background: "#080808", borderTop: "1px solid #111", padding: "12px 16px", paddingBottom: "calc(env(safe-area-inset-bottom) + 12px)" }}>
          <button
            onClick={async () => {
              if (!addrInput.trim()) { setErr("Enter an address"); return }
              if (!customer.contact.trim()) { setErr("Enter customer phone or email"); return }
              if (sqft <= 0) { setErr("Enter sq ft"); return }
              setSending(true); setErr("")
              const isEmail = customer.contact.includes("@")
              const services = serviceDefs.filter(s => s.active && selected.has(s.id)).map(s => {
                const price = calcPriceFromDef(s, sqft, {})
                return { service: s.label, sqft, ratePerSqft: price / (sqft || 1), price, description: `${sqft.toLocaleString()} sq ft` }
              })
              const t = services.reduce((a, s) => a + (s.price ?? 0), 0)
              const res = await fetch("/api/landscaping/send-estimate", {
                method: "POST", headers: { "Content-Type": "application/json" },
                body: JSON.stringify({ tenant_id: tenantId, business_name: tenantName, address: addrInput, area_sqft: sqft, services, total: t, customer: { name: customer.name, email: isEmail ? customer.contact : "", phone: isEmail ? "" : customer.contact }, notes }),
              })
              const d = await res.json()
              if (d.token) { setEstimateUrl(d.url); setScreen("sent") }
              else setErr(d.error || "Failed to send")
              setSending(false)
            }}
            disabled={sending || selected.size === 0 || sqft <= 0}
            style={{ width: "100%", background: selected.size > 0 && sqft > 0 ? ACCENT : "#111", border: "none", borderRadius: 14, padding: "16px 0", color: selected.size > 0 && sqft > 0 ? "#000" : "#333", fontSize: 16, fontWeight: 800, cursor: "pointer", opacity: sending ? 0.7 : 1 }}>
            {sending ? "Sending..." : selected.size === 0 || sqft <= 0 ? "Select service & enter sq ft" : `Send Estimate — $${manualTotal.toFixed(0)}`}
          </button>
        </div>
      </div>
    )
  }

  //  SENT 
  if (screen === "sent") return (
    <div style={{ minHeight: "100vh", background: "#030303", display: "flex", flexDirection: "column", alignItems: "center", justifyContent: "center", padding: "24px 20px" }}>
      <div style={{ width: "100%", maxWidth: 420, textAlign: "center" }}>
        <div style={{ fontSize: 56, marginBottom: 16 }}></div>
        <div style={{ fontSize: 22, fontWeight: 800, color: "#fff", marginBottom: 6 }}>Estimate Sent!</div>
        <div style={{ fontSize: 14, color: "#555", marginBottom: 24 }}>Customer can view and sign digitally</div>
        <div style={{ background: "#0a1a0a", border: `1px solid ${ACCENT}44`, borderRadius: 14, padding: 20, marginBottom: 20 }}>
          <div style={{ fontSize: 11, color: ACCENT, fontWeight: 700, textTransform: "uppercase" as const, letterSpacing: 1, marginBottom: 8 }}>Estimate Link</div>
          <div style={{ fontSize: 12, color: "#50c8a080", wordBreak: "break-all" as const, marginBottom: 12 }}>{estimateUrl}</div>
          <div style={{ display: "flex", gap: 8 }}>
            <button onClick={() => navigator.clipboard.writeText(estimateUrl)}
              style={{ flex: 1, background: "#1a3a1a", border: `1px solid ${ACCENT}44`, borderRadius: 10, padding: "11px 0", color: ACCENT, fontSize: 13, fontWeight: 700, cursor: "pointer" }}>
              Copy Link
            </button>
            <a href={estimateUrl} target="_blank" rel="noreferrer"
              style={{ flex: 1, background: "transparent", border: "1px solid #222", borderRadius: 10, padding: "11px 0", color: "#666", fontSize: 13, textDecoration: "none", display: "block", textAlign: "center" as const }}>
              Preview →
            </a>
          </div>
        </div>
        <button onClick={() => { resetMap(); setScreen("address"); setAddrInput(""); setAnalysis(null); setGeocoded(null); setCustomer({ name: "", contact: "" }); setNotes(""); setErr("") }}
          style={{ width: "100%", background: "transparent", border: `1.5px solid ${ACCENT}`, borderRadius: 14, padding: "14px 0", color: ACCENT, fontSize: 15, fontWeight: 700, cursor: "pointer" }}>
          New Quote
        </button>
      </div>
    </div>
  )

  return null
}
