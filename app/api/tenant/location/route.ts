import { NextRequest, NextResponse } from "next/server"
import { createClient } from "@supabase/supabase-js"
import { requireAuth } from "@/lib/api-auth"

const supabase = createClient(
  process.env.NEXT_PUBLIC_SUPABASE_URL || "https://placeholder.supabase.co",
  process.env.SUPABASE_SERVICE_ROLE_KEY || "placeholder-key"
)

export async function GET(req: NextRequest) {
  const auth = await requireAuth(req)
  if (!auth?.tenantId) return NextResponse.json({ error: "Unauthorized" }, { status: 401 })

  const { data } = await supabase.from("tenants")
    .select("business_zip, business_city, business_lat, business_lng")
    .eq("id", auth.tenantId).single()

  return NextResponse.json({
    zip: data?.business_zip ?? null,
    city: data?.business_city ?? null,
    lat: data?.business_lat ?? null,
    lng: data?.business_lng ?? null,
  })
}

export async function POST(req: NextRequest) {
  const auth = await requireAuth(req)
  if (!auth?.tenantId) return NextResponse.json({ error: "Unauthorized" }, { status: 401 })

  const { zip } = await req.json()
  if (!zip) return NextResponse.json({ error: "ZIP code required" }, { status: 400 })

  const geoRes = await fetch(
    `https://nominatim.openstreetmap.org/search?postalcode=${encodeURIComponent(zip)}&countrycodes=US&format=json&limit=1`,
    { headers: { "User-Agent": "creaivelabs-app/1.0" } }
  )
  const geoData = await geoRes.json()
  if (!geoData?.length) return NextResponse.json({ error: "ZIP code not found" }, { status: 400 })

  const { lat, lon, display_name } = geoData[0]
  // display_name: "78701, Austin, Travis County, Texas, United States"
  const parts = (display_name as string).split(", ")
  const city = parts.length >= 4 ? `${parts[1]}, ${parts[3]}` : zip

  await supabase.from("tenants").update({
    business_zip: zip,
    business_city: city,
    business_lat: parseFloat(lat),
    business_lng: parseFloat(lon),
  }).eq("id", auth.tenantId)

  return NextResponse.json({ zip, city, lat: parseFloat(lat), lng: parseFloat(lon) })
}
