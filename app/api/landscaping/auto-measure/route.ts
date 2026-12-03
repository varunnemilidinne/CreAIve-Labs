import { pinIdentity, tenantFor, userFor } from "@/lib/api-session"
import { NextRequest, NextResponse } from "next/server"
import { intelligence } from "@/lib/intelligence"
import sharp from "sharp"
import { lookupParcel } from "@/lib/parcel"
import { createClient } from "@supabase/supabase-js"

export const maxDuration = 60

const anthropic = intelligence("landscaping.auto-measure")
const GOOGLE_KEY = process.env.NEXT_PUBLIC_GOOGLE_MAPS_API_KEY ?? ""
const SAT_ZOOM = 19

//  Training data collection 
// Every measured property automatically saves (satellite image, OpenCV mask) to
// Supabase Storage bucket "lawn-training". These accumulate as the labeled dataset
// for training the custom U-Net CNN. Fire-and-forget — never blocks the response.

async function saveTrainingData(args: {
  lat: number; lng: number; fips?: string
  imageB64: string; maskB64: string
  lotBoundary: [number, number][]
  source: string
}) {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL
  const key = process.env.SUPABASE_SERVICE_ROLE_KEY ?? process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY
  if (!url || !key) return

  const sb = createClient(url, key)
  const id = `${Date.now()}_${args.lat.toFixed(5)}_${args.lng.toFixed(5)}`

  const imgBuf  = Buffer.from(args.imageB64, "base64")
  const maskBuf = Buffer.from(args.maskB64,  "base64")

  const meta = JSON.stringify({
    lat: args.lat, lng: args.lng, fips: args.fips,
    lot_boundary: args.lotBoundary, source: args.source,
    collected_at: new Date().toISOString(),
  })

  await Promise.all([
    sb.storage.from("lawn-training").upload(`samples/${id}.jpg`,      imgBuf,  { contentType: "image/jpeg",       upsert: true }),
    sb.storage.from("lawn-training").upload(`samples/${id}_mask.png`, maskBuf, { contentType: "image/png",        upsert: true }),
    sb.storage.from("lawn-training").upload(`samples/${id}_meta.json`, Buffer.from(meta), { contentType: "application/json", upsert: true }),
  ])
  console.log(`[training] saved sample ${id}`)
}

//  Color helpers 

function rgbToHsv(r: number, g: number, b: number): [number, number, number] {
  const rn = r / 255, gn = g / 255, bn = b / 255
  const max = Math.max(rn, gn, bn), min = Math.min(rn, gn, bn), d = max - min
  let h = 0
  if (d > 0) {
    if (max === rn) h = 60 * (((gn - bn) / d) % 6)
    else if (max === gn) h = 60 * ((bn - rn) / d + 2)
    else h = 60 * ((rn - gn) / d + 4)
    if (h < 0) h += 360
  }
  const s = max === 0 ? 0 : (d / max) * 100
  const v = max * 100
  return [h, s, v]
}

// Road-barrier map: roads rendered bright RED (#FF0000)
function isRoadRed(r: number, g: number, b: number): boolean {
  return r > 160 && g < 90 && b < 90 && r > g * 2 && r > b * 2
}

// Mowable grass: tuned for Google satellite imagery across seasons.
// Winter/dry grass shifts toward yellow-brown (H 50-70) and lower brightness.
// V<=88 still excludes glare; S>=12 excludes near-grey pavement.
function isMowableGreen(r: number, g: number, b: number): boolean {
  const [h, s, v] = rgbToHsv(r, g, b)
  return h >= 50 && h <= 155 && s >= 12 && v >= 22 && v <= 88
}

//  Geometry helpers 

function polyAreaSqft(polygon: [number, number][], widthFt: number, heightFt: number): number {
  const n = polygon.length
  if (n < 3) return 0
  let area = 0
  for (let i = 0; i < n; i++) {
    const j = (i + 1) % n
    const xi = (polygon[i][0] / 100) * widthFt, yi = (polygon[i][1] / 100) * heightFt
    const xj = (polygon[j][0] / 100) * widthFt, yj = (polygon[j][1] / 100) * heightFt
    area += xi * yj - xj * yi
  }
  return Math.abs(area / 2)
}

// Elliptical-capped flood fill — used for lot boundary from road-barrier image
function floodFillCapped(
  mask: Uint8Array, w: number, h: number,
  sx: number, sy: number,
  maxRxPct = 0.30, maxRyPct = 0.30,
): Uint8Array {
  const out = new Uint8Array(w * h)
  const cx = w / 2, cy = h / 2
  const maxRx = w * maxRxPct, maxRy = h * maxRyPct
  const start = sy * w + sx
  if (!mask[start]) return out
  out[start] = 1
  const stack = [start]
  while (stack.length) {
    const idx = stack.pop()!
    const x = idx % w, y = (idx / w) | 0
    for (const [dx, dy] of [[-1, 0], [1, 0], [0, -1], [0, 1]] as [number, number][]) {
      const nx = x + dx, ny = y + dy
      if (nx < 0 || nx >= w || ny < 0 || ny >= h) continue
      const ex = (nx - cx) / maxRx, ey = (ny - cy) / maxRy
      if (ex * ex + ey * ey > 1) continue
      const ni = ny * w + nx
      if (!out[ni] && mask[ni]) { out[ni] = 1; stack.push(ni) }
    }
  }
  return out
}

function findSeed(mask: Uint8Array, w: number, h: number): [number, number] | null {
  const cx = w >> 1, cy = h >> 1
  for (let r = 0; r < Math.min(w, h) / 4; r++) {
    for (let dy = -r; dy <= r; dy++) {
      for (let dx = -r; dx <= r; dx++) {
        if (Math.abs(dx) !== r && Math.abs(dy) !== r) continue
        const x = cx + dx, y = cy + dy
        if (x >= 0 && x < w && y >= 0 && y < h && mask[y * w + x]) return [x, y]
      }
    }
  }
  return null
}

// Ray-cast from mask centroid → outermost mask pixel per angle → % polygon
function maskToPolygonPct(mask: Uint8Array, w: number, h: number, rays = 36): [number, number][] {
  let sx = 0, sy = 0, cnt = 0
  for (let i = 0; i < mask.length; i++) {
    if (mask[i]) { sx += i % w; sy += (i / w) | 0; cnt++ }
  }
  if (!cnt) return []
  const cx = sx / cnt, cy = sy / cnt
  const pts: [number, number][] = []
  for (let i = 0; i < rays; i++) {
    const angle = (i / rays) * Math.PI * 2
    const cos = Math.cos(angle), sin = Math.sin(angle)
    let lx = cx, ly = cy
    for (let d = 1; d < Math.max(w, h); d++) {
      const px = Math.round(cx + cos * d), py = Math.round(cy + sin * d)
      if (px < 0 || px >= w || py < 0 || py >= h) break
      if (mask[py * w + px]) { lx = px; ly = py }
    }
    pts.push([(lx / w) * 100, (ly / h) * 100])
  }
  return pts
}

// Scanline fill: pixel mask from polygon (% coords → pixel coords)
// Used to restrict green-zone detection to the CV-detected lot boundary
function buildLotMask(lot: [number, number][], W: number, H: number): Uint8Array {
  const mask = new Uint8Array(W * H)
  if (lot.length < 3) return mask
  const lotPx = lot.map(([px, py]): [number, number] => [
    Math.round((px / 100) * (W - 1)),
    Math.round((py / 100) * (H - 1)),
  ])
  for (let y = 0; y < H; y++) {
    const xs: number[] = []
    for (let i = 0, j = lotPx.length - 1; i < lotPx.length; j = i++) {
      const [x1, y1] = lotPx[j], [x2, y2] = lotPx[i]
      if ((y1 <= y && y < y2) || (y2 <= y && y < y1)) {
        xs.push(Math.round(x1 + (y - y1) * (x2 - x1) / (y2 - y1)))
      }
    }
    xs.sort((a, b) => a - b)
    for (let k = 0; k + 1 < xs.length; k += 2) {
      const xStart = Math.max(0, xs[k]), xEnd = Math.min(W - 1, xs[k + 1])
      for (let x = xStart; x <= xEnd; x++) mask[y * W + x] = 1
    }
  }
  return mask
}

//  CV green zone detection 

interface LawnZone { label: string; sqft: number; polygon: [number, number][] }

function autoLabelZone(cx: number, cy: number, lotCx: number, lotCy: number): string {
  const dy = cy - lotCy, dx = cx - lotCx
  if (Math.abs(dy) >= Math.abs(dx)) return dy < 0 ? "Front lawn" : "Back lawn"
  return dx < 0 ? "Left side yard" : "Right side yard"
}

// Connected-component green-pixel detection within lot mask.
// Each pixel is counted exactly once; area = pixel count × pixel-area in sqft.
// This is deterministic and does not rely on AI for polygon coordinates.
function findLawnZones(
  pixels: Buffer, W: number, H: number, CH: number,
  lotMask: Uint8Array,
  imgWidthFt: number, imgHeightFt: number,
  lotCxPct: number, lotCyPct: number,
): LawnZone[] {
  const pixelSqft = (imgWidthFt / W) * (imgHeightFt / H)
  const minPixels = Math.round(300 / pixelSqft)  // ~300 sqft minimum zone

  // Build green mask restricted to lot interior
  const greenMask = new Uint8Array(W * H)
  for (let y = 0; y < H; y++) {
    for (let x = 0; x < W; x++) {
      const idx = y * W + x
      if (!lotMask[idx]) continue
      const pi = idx * CH
      if (isMowableGreen(pixels[pi], pixels[pi + 1], pixels[pi + 2])) greenMask[idx] = 1
    }
  }

  // BFS connected components
  const visited = new Uint8Array(W * H)
  const zones: LawnZone[] = []

  for (let startIdx = 0; startIdx < W * H; startIdx++) {
    if (!greenMask[startIdx] || visited[startIdx]) continue

    const component: number[] = []
    const stack = [startIdx]
    visited[startIdx] = 1

    while (stack.length) {
      const idx = stack.pop()!
      component.push(idx)
      const x = idx % W, y = (idx / W) | 0
      for (const [dx, dy] of [[-1, 0], [1, 0], [0, -1], [0, 1]] as [number, number][]) {
        const nx = x + dx, ny = y + dy
        if (nx < 0 || nx >= W || ny < 0 || ny >= H) continue
        const ni = ny * W + nx
        if (!visited[ni] && greenMask[ni]) { visited[ni] = 1; stack.push(ni) }
      }
    }

    if (component.length < minPixels) continue

    // Centroid and pixel mask for polygon extraction
    let cx = 0, cy = 0
    const compMask = new Uint8Array(W * H)
    for (const idx of component) {
      compMask[idx] = 1
      cx += idx % W
      cy += (idx / W) | 0
    }
    cx = (cx / component.length / W) * 100
    cy = (cy / component.length / H) * 100

    const polygon = maskToPolygonPct(compMask, W, H, 36)
    if (polygon.length < 3) continue

    zones.push({
      label: autoLabelZone(cx, cy, lotCxPct, lotCyPct),
      sqft: Math.round(component.length * pixelSqft),
      polygon,
    })
  }

  zones.sort((a, b) => b.sqft - a.sqft)
  return zones.slice(0, 6)  // cap at 6 zones
}

//  Route handler 

export async function POST(req: NextRequest) {
  try {
    const { address } = pinIdentity(req, await req.json())
    if (!address?.trim()) return NextResponse.json({ error: "Address required" }, { status: 400 })
    if (!GOOGLE_KEY) return NextResponse.json({ error: "Google Maps API key not configured" }, { status: 500 })

    // Step 1: Geocode
    const geoRes = await fetch(
      `https://maps.googleapis.com/maps/api/geocode/json?address=${encodeURIComponent(address)}&key=${GOOGLE_KEY}`,
      { headers: { Referer: "https://app.creaivelabs.com/" } }
    )
    const geoData = await geoRes.json()
    if (!geoData.results?.[0]) return NextResponse.json({ error: "Address not found — add city and state" }, { status: 400 })

    const { lat, lng } = geoData.results[0].geometry.location
    const formattedAddress = geoData.results[0].formatted_address

    const metersPerPx = 156543.03392 * Math.cos(lat * Math.PI / 180) / Math.pow(2, SAT_ZOOM)
    const imgWidthFt  = Math.round(640 * metersPerPx * 3.28084)
    const imgHeightFt = Math.round(480 * metersPerPx * 3.28084)

    // Step 2: Fetch satellite images + parcel lookup in parallel
    //   a) Parcel lookup: county GIS → OSM → (CV fallback below)
    //   b) Pure satellite (no labels) → CV green zone detection
    //   c) Hybrid satellite → Sonnet inspection

    const [parcelResult, pureSatRes, hybridRes] = await Promise.all([
      lookupParcel(lat, lng, imgWidthFt, imgHeightFt),
      fetch(
        `https://maps.googleapis.com/maps/api/staticmap?center=${lat},${lng}&zoom=${SAT_ZOOM}&size=640x480&maptype=satellite&key=${GOOGLE_KEY}`,
        { headers: { Referer: "https://app.creaivelabs.com/" } }
      ),
      fetch(
        `https://maps.googleapis.com/maps/api/staticmap?center=${lat},${lng}&zoom=${SAT_ZOOM}&size=640x480&maptype=hybrid&markers=color:red%7Csize:small%7C${lat},${lng}&key=${GOOGLE_KEY}`,
        { headers: { Referer: "https://app.creaivelabs.com/" } }
      ),
    ])

    if (!pureSatRes.ok && !hybridRes.ok) {
      return NextResponse.json({ error: "Satellite image unavailable" }, { status: 500 })
    }

    const [pureSatBuf, hybridBuf] = await Promise.all([
      pureSatRes.ok ? pureSatRes.arrayBuffer().then(Buffer.from) : Promise.resolve(null as unknown as Buffer),
      hybridRes.ok  ? hybridRes.arrayBuffer().then(Buffer.from)  : Promise.resolve(null as unknown as Buffer),
    ])

    const inspectionBase64 = (hybridBuf ?? pureSatBuf)!.toString("base64")

    // Step 3: Resolve lot boundary — parcel API wins; CV road-barrier as last resort
    let lotBoundary: [number, number][] = parcelResult.boundary
    let lotSqft = parcelResult.sqft
    let cvMethod: string = parcelResult.source === "none" ? "ai" : parcelResult.source

    // CV road-barrier fallback when parcel APIs return nothing
    if (parcelResult.source === "none" && pureSatBuf) {
      try {
        const roadBarrierStyles = [
          `feature:road|element:geometry|color:0xFF0000|visibility:on`,
          `feature:road|element:geometry.fill|color:0xFF0000|visibility:on`,
          `feature:road.highway|element:geometry|color:0xFF0000|visibility:on`,
          `feature:road.arterial|element:geometry|color:0xFF0000|visibility:on`,
          `feature:road.local|element:geometry|color:0xFF0000|visibility:on`,
        ].map(s => `style=${encodeURIComponent(s)}`).join("&")

        const roadRes = await fetch(
          `https://maps.googleapis.com/maps/api/staticmap?center=${lat},${lng}&zoom=${SAT_ZOOM}&size=640x480&maptype=roadmap&${roadBarrierStyles}&key=${GOOGLE_KEY}`,
          { headers: { Referer: "https://app.creaivelabs.com/" } }
        )
        if (roadRes.ok) {
          const roadBuf = Buffer.from(await roadRes.arrayBuffer())
          const { data: pixels, info } = await sharp(roadBuf).raw().toBuffer({ resolveWithObject: true })
          const W = info.width, H = info.height, CH = info.channels
          const landMask = new Uint8Array(W * H)
          for (let y = 0; y < H; y++) {
            for (let x = 0; x < W; x++) {
              const i = (y * W + x) * CH
              landMask[y * W + x] = isRoadRed(pixels[i], pixels[i + 1], pixels[i + 2]) ? 0 : 1
            }
          }
          const seed = findSeed(landMask, W, H)
          if (seed) {
            const filled = floodFillCapped(landMask, W, H, seed[0], seed[1], 0.30, 0.30)
            const boundary = maskToPolygonPct(filled, W, H, 36)
            const sqft = boundary.length >= 3 ? Math.round(polyAreaSqft(boundary, imgWidthFt, imgHeightFt)) : 0
            if (sqft >= 1500 && sqft <= 200000) {
              lotBoundary = boundary
              lotSqft = sqft
              cvMethod = "road-barrier"
            }
          }
        }
      } catch (e) { console.error("Road-barrier CV error:", e) }
    }

    const lotBoundaryValid = lotSqft >= 1500 && lotSqft <= 500000

    // Step 4: Haiku — building footprint only
    let buildingFootprint: [number, number][] = []
    try {
      const pass1 = await anthropic.messages.create({
        model: "claude-haiku-4-5-20251001",
        max_tokens: 400,
        messages: [{
          role: "user",
          content: [
            { type: "image", source: { type: "base64", media_type: "image/png", data: inspectionBase64 } },
            {
              type: "text",
              text: `Satellite image of ${formattedAddress}. Image is ${imgWidthFt}ft wide × ${imgHeightFt}ft tall.
TASK: Outline ONLY the main house roof. The house is the largest solid building structure visible.
STRICT RULES — do NOT include:
- Garage (separate structure or attached)
- Driveway, walkways, or patio
- Lawn, yard, or vegetation
- Swimming pool or sheds
- Neighboring buildings

The roof appears as a solid-colored rectangle or L-shape (brown, grey, tan, or red).
Trace 4-8 points tightly around only the roof edge.
x = % of image width (0=left edge, 100=right edge)
y = % of image height (0=top edge, 100=bottom edge)
Reply ONLY valid JSON: {"building_footprint":[[x,y],...]}`,
            },
          ],
        }],
      })
      const p1 = JSON.parse(((pass1.content[0] as any).text?.trim() ?? "").match(/\{[\s\S]*\}/)?.[0] ?? "{}")
      if (Array.isArray(p1.building_footprint) && p1.building_footprint.length >= 3) {
        buildingFootprint = p1.building_footprint
      }
    } catch (e) { console.error("Haiku footprint error:", e) }

    const rawBuildingSqft = buildingFootprint.length >= 3
      ? Math.round(polyAreaSqft(buildingFootprint, imgWidthFt, imgHeightFt)) : 0

    // Sanity check 1: typical suburban house footprint is 200–6,000 sqft,
    // and must not exceed 40% of lot area.
    const sizeOk = rawBuildingSqft >= 200
      && rawBuildingSqft <= 6000
      && (!lotBoundaryValid || rawBuildingSqft < lotSqft * 0.40)

    // Sanity check 2: centroid of the building polygon must be within ±35% of
    // image center. If Haiku traces a neighbor's house the centroid drifts far
    // from center (where the target address sits).
    let centroidOk = true
    if (buildingFootprint.length >= 3) {
      const cx = buildingFootprint.reduce((s, [x]) => s + x, 0) / buildingFootprint.length
      const cy = buildingFootprint.reduce((s, [, y]) => s + y, 0) / buildingFootprint.length
      centroidOk = Math.abs(cx - 50) <= 38 && Math.abs(cy - 50) <= 38
    }

    const buildingFootprintValid = sizeOk && centroidOk

    const validBuildingFootprint = buildingFootprintValid ? buildingFootprint : []
    const buildingSqft = buildingFootprintValid ? rawBuildingSqft : 0

    if (!buildingFootprintValid && rawBuildingSqft > 0) {
      console.log(`[measure] building footprint rejected: ${rawBuildingSqft} sqft sizeOk=${sizeOk} centroidOk=${centroidOk}`)
    }

    // Step 5: Python OpenCV green zone detection
    // Uses multi-color-space analysis (HSV + CIE Lab + ExG) — works in all seasons
    let cvZones: LawnZone[] = []
    let cvPythonMethod = "cv-green"
    if (pureSatBuf) {
      try {
        // Use lot centroid if available, else validated building footprint center, else image center
        const anchorPoly = lotBoundary.length >= 3 ? lotBoundary
          : validBuildingFootprint.length >= 3 ? validBuildingFootprint : []
        const lotCxPct = anchorPoly.length
          ? anchorPoly.reduce((s, [x]) => s + x, 0) / anchorPoly.length : 50
        const lotCyPct = anchorPoly.length
          ? anchorPoly.reduce((s, [, y]) => s + y, 0) / anchorPoly.length : 50

        const appUrl = process.env.NEXT_PUBLIC_APP_URL ?? "https://app.creaivelabs.com"
        const cvRes = await fetch(`${appUrl}/api/cnn_measure`, {
          method: "POST",
          headers: { Authorization: `Bearer ${process.env.CRON_SECRET?.replace(/\\n/g, "").trim() ?? ""}`, "Content-Type": "application/json" },
          body: JSON.stringify({
            image_b64:    pureSatBuf.toString("base64"),
            lot_boundary: lotBoundaryValid ? lotBoundary : [],
            img_width_ft:  imgWidthFt,
            img_height_ft: imgHeightFt,
            lot_cx_pct:   lotCxPct,
            lot_cy_pct:   lotCyPct,
          }),
          signal: AbortSignal.timeout(25000),
        })

        if (cvRes.ok) {
          const cvData = await cvRes.json()
          if (Array.isArray(cvData.zones)) {
            cvZones = cvData.zones
            cvPythonMethod = cvData.method ?? "cv-green"
            console.log(`[CV-python] method=${cvPythonMethod} zones=${cvZones.length} total=${cvData.total_sqft}sqft green_px=${cvData.green_pixel_count}`)
          }
          // Async save training data — fire and forget, never blocks the response
          if (cvData.mask_b64 && pureSatBuf) {
            saveTrainingData({
              lat, lng, fips: parcelResult.fips,
              imageB64: pureSatBuf.toString("base64"),
              maskB64:  cvData.mask_b64,
              lotBoundary: lotBoundaryValid ? lotBoundary : [],
              source: parcelResult.source,
            }).catch(e => console.error("[training] save failed:", e))
          }
        } else {
          console.error("[CV-python] error:", cvRes.status, await cvRes.text())
        }
      } catch (e) { console.error("CV-python call error:", e) }
    }

    const cvZoneTotal = cvZones.reduce((s, z) => s + z.sqft, 0)
    const useCvZones = cvZones.length > 0 && cvZoneTotal >= 300

    // Step 6: Sonnet — inspection only (no polygon drawing; CV handles geometry)
    let ai: any = {}
    try {
      const inspectionCtx = [
        lotBoundaryValid ? `Lot: ~${lotSqft.toLocaleString()} sqft. Building: ~${buildingSqft.toLocaleString()} sqft.` : "",
        useCvZones ? `Pixel analysis: ${cvZoneTotal.toLocaleString()} sqft mowable grass detected.` : "",
      ].filter(Boolean).join(" ")

      const aiRes = await anthropic.messages.create({
        model: "claude-sonnet-4-6",
        max_tokens: 1200,
        messages: [{
          role: "user",
          content: [
            { type: "image", source: { type: "base64", media_type: "image/png", data: inspectionBase64 } },
            {
              type: "text",
              text: `Landscaping inspector. Property: ${formattedAddress} | ${imgWidthFt}ft × ${imgHeightFt}ft. ${inspectionCtx}

Inspect the satellite image and provide property details. Do NOT draw polygons.

REPLY JSON ONLY:
{
  "confidence": "high|medium|low",
  "contractor_notes": "...",
  "driveway_sqft": 0,
  "inspection": {
    "lawn_sqft": 0,
    "lawn_health": "healthy|sparse|patchy",
    "tree_count": 0,
    "trees_overhang_roof": false,
    "trees_need_trimming": false,
    "tree_notes": "",
    "has_hedge_rows": false,
    "hedge_linear_ft": 0,
    "hedge_overgrown": false,
    "mulch_bed_count": 0,
    "mulch_beds_bare": false,
    "debris_present": false,
    "edge_cleanup_needed": false,
    "has_pool": false
  },
  "recommended_services": []
}`,
            },
          ],
        }],
      })
      const raw = (aiRes.content[0] as any).text?.trim() ?? ""
      const match = raw.match(/\{[\s\S]*\}/)
      if (match) ai = JSON.parse(match[0])
    } catch (e) { console.error("Sonnet inspection error:", e) }

    const drivewaySqft = ai.driveway_sqft ?? 0

    // Primary measurement: CV zone total (directly measures visible mowable grass pixels).
    // Fallback: lot − house − driveway formula when CV analysis unavailable.
    // The parcel boundary restricts CV analysis to the lot; lot_sqft is shown in the
    // breakdown as total lot size reference, not as the basis for the mowable number.
    const sqftEstimate = useCvZones && cvZoneTotal >= 300
      ? cvZoneTotal
      : lotBoundaryValid
        ? Math.max(500, lotSqft - buildingSqft - drivewaySqft)
        : 0

    console.log(`[measure] lot=${lotSqft} house=${buildingSqft} driveway=${drivewaySqft} cv_total=${cvZoneTotal} => mowable=${sqftEstimate} cv_method=${cvMethod} lotValid=${lotBoundaryValid}`)

    const satUrl = `https://maps.googleapis.com/maps/api/staticmap?center=${lat},${lng}&zoom=${SAT_ZOOM}&size=640x480&maptype=satellite&scale=2&key=${GOOGLE_KEY}`

    // Trees, beds, and non-grass hardscape = lot − house − driveway − mowable
    const treesBedsSqft = lotBoundaryValid && useCvZones
      ? Math.max(0, lotSqft - buildingSqft - drivewaySqft - Math.round(sqftEstimate / 100) * 100)
      : 0

    return NextResponse.json({
      ok: true,
      lat, lng,
      address: formattedAddress,
      lot_sqft: lotBoundaryValid ? lotSqft : 0,
      building_sqft: buildingSqft,
      driveway_sqft: drivewaySqft,
      trees_beds_sqft: treesBedsSqft,
      sqft_estimate: Math.round(sqftEstimate / 100) * 100,
      confidence: cvMethod === "county-gis" || cvMethod === "regrid-parcel" ? "high" : (ai.confidence ?? "medium"),
      contractor_notes: ai.contractor_notes ?? "",
      inspection: ai.inspection ?? {},
      recommended_services: ai.recommended_services ?? [],
      has_pool: ai.inspection?.has_pool ?? false,
      has_trees: (ai.inspection?.tree_count ?? 0) > 0,
      notes: ai.contractor_notes ?? "",
      sat_url: satUrl,
      polygons: useCvZones ? cvZones : [],
      house_polygon: validBuildingFootprint.length >= 3 ? validBuildingFootprint : [],
      lot_boundary: lotBoundaryValid ? lotBoundary : [],
      polygon: useCvZones && cvZones.length > 0 ? cvZones[0].polygon : [],
      img_width_ft: imgWidthFt,
      img_height_ft: imgHeightFt,
      zoom: SAT_ZOOM,
      cv_method: useCvZones ? cvPythonMethod : cvMethod,
    })
  } catch (err: any) {
    console.error("auto-measure error:", err)
    return NextResponse.json({ error: err.message }, { status: 500 })
  }
}
