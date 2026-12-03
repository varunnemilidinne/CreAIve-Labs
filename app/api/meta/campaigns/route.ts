import { NextRequest, NextResponse } from "next/server"
import { createClient } from "@supabase/supabase-js"
import { requireAuth } from "@/lib/api-auth"

export const maxDuration = 30

const supabase = createClient(
  process.env.NEXT_PUBLIC_SUPABASE_URL || "https://placeholder.supabase.co",
  process.env.SUPABASE_SERVICE_ROLE_KEY || "placeholder-key"
)

async function getMetaConnection(tenantId: string) {
  const { data } = await supabase.from("tenants")
    .select("meta_access_token,meta_ad_account_id,business_lat,business_lng")
    .eq("id", tenantId).single()
  return data
}

// GET — list campaigns
export async function GET(req: NextRequest) {
  const auth = await requireAuth(req)
  if (!auth?.tenantId) return NextResponse.json({ error: "Unauthorized" }, { status: 401 })

  const conn = await getMetaConnection(auth.tenantId)
  if (!conn?.meta_access_token) return NextResponse.json({ error: "Meta not connected" }, { status: 400 })

  const res = await fetch(
    `https://graph.facebook.com/v19.0/${conn.meta_ad_account_id}/campaigns?fields=id,name,status,objective,daily_budget,lifetime_budget,start_time,stop_time,insights{impressions,clicks,spend,reach}&access_token=${conn.meta_access_token}`
  )
  const data = await res.json()
  if (data.error) return NextResponse.json({ error: data.error.message }, { status: 400 })
  return NextResponse.json({ campaigns: data.data ?? [] })
}

// POST — create campaign
export async function POST(req: NextRequest) {
  const auth = await requireAuth(req)
  if (!auth?.tenantId) return NextResponse.json({ error: "Unauthorized" }, { status: 401 })

  const conn = await getMetaConnection(auth.tenantId)
  if (!conn?.meta_access_token) return NextResponse.json({ error: "Meta not connected" }, { status: 400 })

  const { name, objective, dailyBudget, startTime, stopTime, targeting, adCreative, status: reqStatus, radius, platform } = await req.json()
  const launchStatus = reqStatus ?? "PAUSED"

  const placementTargeting =
    platform === "instagram" ? { publisher_platforms: ["instagram"], instagram_positions: ["stream", "story", "reels", "explore"] } :
    platform === "facebook"  ? { publisher_platforms: ["facebook"],  facebook_positions:  ["feed", "story", "reels"] } :
    {}

  const locationTargeting = conn.business_lat && conn.business_lng
    ? {
        age_min: 18, age_max: 65,
        geo_locations: {
          custom_locations: [{
            latitude: conn.business_lat,
            longitude: conn.business_lng,
            radius: radius ?? 10,
            distance_unit: "mile",
          }],
        },
      }
    : { age_min: 18, age_max: 65, geo_locations: { countries: ["US"] } }

  // 1. Create campaign
  const campRes = await fetch(`https://graph.facebook.com/v19.0/${conn.meta_ad_account_id}/campaigns`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      name,
      objective: objective ?? "OUTCOME_AWARENESS",
      status: launchStatus,
      special_ad_categories: [],
      access_token: conn.meta_access_token,
    }),
  })
  const campData = await campRes.json()
  if (campData.error) return NextResponse.json({ error: campData.error.message }, { status: 400 })

  // 2. Create ad set
  const adSetRes = await fetch(`https://graph.facebook.com/v19.0/${conn.meta_ad_account_id}/adsets`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      name: `${name} - Ad Set`,
      campaign_id: campData.id,
      daily_budget: Math.round((dailyBudget ?? 10) * 100), // cents
      billing_event: "IMPRESSIONS",
      optimization_goal: "REACH",
      targeting: targeting ?? { ...locationTargeting, ...placementTargeting },
      start_time: startTime ?? new Date().toISOString(),
      end_time: stopTime ?? undefined,
      status: launchStatus,
      access_token: conn.meta_access_token,
    }),
  })
  const adSetData = await adSetRes.json()
  if (adSetData.error) return NextResponse.json({ error: adSetData.error.message }, { status: 400 })

  // 3. Create ad creative if page provided
  let adId = null
  const hashes: string[] = adCreative?.imageHashes ?? (adCreative?.imageHash ? [adCreative.imageHash] : [])
  const link = adCreative?.link ?? "https://app.creaivelabs.com"

  if (adCreative?.pageId && (adCreative?.message || hashes.length > 0)) {
    let linkData: any
    if (hashes.length >= 2) {
      // carousel
      linkData = {
        message: adCreative.message ?? "",
        child_attachments: hashes.map((h: string) => ({
          link,
          image_hash: h,
          call_to_action: { type: "LEARN_MORE" },
        })),
        call_to_action: { type: "LEARN_MORE" },
      }
    } else {
      // single image
      linkData = {
        message: adCreative.message ?? "",
        link,
        call_to_action: { type: "LEARN_MORE" },
        ...(hashes[0] ? { image_hash: hashes[0] } : adCreative.imageUrl ? { image_url: adCreative.imageUrl } : {}),
      }
    }

    const creativeRes = await fetch(`https://graph.facebook.com/v19.0/${conn.meta_ad_account_id}/adcreatives`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        name: `${name} - Creative`,
        object_story_spec: { page_id: adCreative.pageId, link_data: linkData },
        access_token: conn.meta_access_token,
      }),
    })
    const creativeData = await creativeRes.json()

    if (!creativeData.error) {
      const adRes = await fetch(`https://graph.facebook.com/v19.0/${conn.meta_ad_account_id}/ads`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          name: `${name} - Ad`,
          adset_id: adSetData.id,
          creative: { creative_id: creativeData.id },
          status: launchStatus,
          access_token: conn.meta_access_token,
        }),
      })
      const adData = await adRes.json()
      adId = adData.id
    }
  }

  return NextResponse.json({ campaign_id: campData.id, adset_id: adSetData.id, ad_id: adId, has_creative: adId !== null })
}

// DELETE — delete campaign
export async function DELETE(req: NextRequest) {
  const auth = await requireAuth(req)
  if (!auth?.tenantId) return NextResponse.json({ error: "Unauthorized" }, { status: 401 })

  const conn = await getMetaConnection(auth.tenantId)
  if (!conn?.meta_access_token) return NextResponse.json({ error: "Meta not connected" }, { status: 400 })

  const { campaignId } = await req.json()
  const res = await fetch(`https://graph.facebook.com/v19.0/${campaignId}`, {
    method: "DELETE",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ access_token: conn.meta_access_token }),
  })
  const data = await res.json()
  if (data.error) return NextResponse.json({ error: data.error.message }, { status: 400 })
  return NextResponse.json({ deleted: true })
}
