import { pinIdentity, tenantFor, userFor } from "@/lib/api-session"
import { NextRequest, NextResponse } from "next/server"

interface JobStop {
  id: string
  title: string
  client_name: string
  address: string
  lat: number | null
  lng: number | null
  scheduled_time: string | null
  job_value: number | null
}

// Haversine distance in miles
function distanceMiles(lat1: number, lng1: number, lat2: number, lng2: number): number {
  const R = 3958.8
  const dLat = ((lat2 - lat1) * Math.PI) / 180
  const dLng = ((lng2 - lng1) * Math.PI) / 180
  const a = Math.sin(dLat / 2) ** 2 + Math.cos((lat1 * Math.PI) / 180) * Math.cos((lat2 * Math.PI) / 180) * Math.sin(dLng / 2) ** 2
  return R * 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a))
}

// Geocode an address using Google Maps API
async function geocode(address: string): Promise<{ lat: number; lng: number } | null> {
  const key = process.env.GOOGLE_MAPS_API_KEY
  if (!key) return null
  try {
    const res = await fetch(`https://maps.googleapis.com/maps/api/geocode/json?address=${encodeURIComponent(address)}&key=${key}`)
    const json = await res.json()
    if (json.status === "OK" && json.results[0]) {
      const loc = json.results[0].geometry.location
      return { lat: loc.lat, lng: loc.lng }
    }
  } catch {}
  return null
}

// Nearest-neighbor route optimization
function nearestNeighbor(origin: { lat: number; lng: number }, stops: (JobStop & { lat: number; lng: number })[]): (JobStop & { lat: number; lng: number })[] {
  const remaining = [...stops]
  const ordered: (JobStop & { lat: number; lng: number })[] = []
  let cur = origin

  while (remaining.length > 0) {
    let nearestIdx = 0
    let nearestDist = Infinity
    for (let i = 0; i < remaining.length; i++) {
      const d = distanceMiles(cur.lat, cur.lng, remaining[i].lat, remaining[i].lng)
      if (d < nearestDist) { nearestDist = d; nearestIdx = i }
    }
    const next = remaining.splice(nearestIdx, 1)[0]
    ordered.push(next)
    cur = { lat: next.lat, lng: next.lng }
  }

  return ordered
}

// POST /api/landscaping/optimize-route
export async function POST(req: NextRequest) {
  try {
    const { jobs, origin_address } = pinIdentity(req, await req.json()) as { jobs: JobStop[]; origin_address: string }

    if (!jobs || jobs.length === 0) return NextResponse.json({ ordered_jobs: [], total_distance_miles: 0 })

    // Geocode origin
    let origin = { lat: 38.9, lng: -77.0 } // DC default fallback
    if (origin_address) {
      const geo = await geocode(origin_address)
      if (geo) origin = geo
    }

    // Geocode any jobs missing coordinates
    const geocoded = await Promise.all(jobs.map(async j => {
      if (j.lat && j.lng) return { ...j, lat: j.lat, lng: j.lng }
      if (j.address) {
        const geo = await geocode(j.address)
        if (geo) return { ...j, ...geo }
      }
      return null
    }))

    const valid = geocoded.filter(Boolean) as (JobStop & { lat: number; lng: number })[]
    const skipped = jobs.filter(j => !valid.find(v => v.id === j.id))

    if (valid.length === 0) return NextResponse.json({ ordered_jobs: jobs, total_distance_miles: 0, note: "No coordinates available" })

    const ordered = nearestNeighbor(origin, valid)

    // Calculate total distance
    let totalMiles = distanceMiles(origin.lat, origin.lng, ordered[0].lat, ordered[0].lng)
    for (let i = 1; i < ordered.length; i++) {
      totalMiles += distanceMiles(ordered[i - 1].lat, ordered[i - 1].lng, ordered[i].lat, ordered[i].lng)
    }

    return NextResponse.json({
      ordered_jobs: [...ordered, ...skipped],
      total_distance_miles: Math.round(totalMiles * 10) / 10,
    })
  } catch (err: any) {
    return NextResponse.json({ error: err.message }, { status: 500 })
  }
}
