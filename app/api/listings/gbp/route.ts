import { NextRequest, NextResponse } from "next/server"
import { createClient } from "@supabase/supabase-js"
import { requireAuth } from "@/lib/api-auth"

const supabase = createClient(
  process.env.NEXT_PUBLIC_SUPABASE_URL || "https://placeholder.supabase.co",
  process.env.SUPABASE_SERVICE_ROLE_KEY || "placeholder-key"
)

async function refreshGBPToken(tenantId: string, refreshToken: string): Promise<string | null> {
  const res = await fetch("https://oauth2.googleapis.com/token", {
    method: "POST",
    headers: { "Content-Type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams({
      client_id: process.env.GOOGLE_ADS_CLIENT_ID!,
      client_secret: process.env.GOOGLE_ADS_CLIENT_SECRET!,
      refresh_token: refreshToken,
      grant_type: "refresh_token",
    }),
  })
  const data = await res.json()
  if (!data.access_token) return null
  await supabase.from("tenants").update({ gbp_access_token: data.access_token }).eq("id", tenantId)
  return data.access_token
}

export async function GET(req: NextRequest) {
  const auth = await requireAuth(req)
  if (!auth?.tenantId) return NextResponse.json({ error: "Unauthorized" }, { status: 401 })

  const { data: tenant } = await supabase
    .from("tenants")
    .select("gbp_access_token, gbp_refresh_token, gbp_account_id, gbp_location_id, name, phone, store_address, website")
    .eq("id", auth.tenantId)
    .single()

  if (!tenant?.gbp_access_token) {
    return NextResponse.json({ connected: false })
  }

  let token = tenant.gbp_access_token
  let location: any = null

  if (tenant.gbp_location_id) {
    const fetchLocation = async (t: string) =>
      fetch(
        `https://mybusinessbusinessinformation.googleapis.com/v1/${tenant.gbp_location_id}?readMask=name,title,phoneNumbers,websiteUri,regularHours,storefrontAddress,profile`,
        { headers: { Authorization: `Bearer ${t}` } }
      )

    let res = await fetchLocation(token)
    if (res.status === 401 && tenant.gbp_refresh_token) {
      const newToken = await refreshGBPToken(auth.tenantId, tenant.gbp_refresh_token)
      if (newToken) { token = newToken; res = await fetchLocation(token) }
    }
    if (res.ok) location = await res.json()
  }

  return NextResponse.json({ connected: true, location, accountId: tenant.gbp_account_id, locationId: tenant.gbp_location_id })
}

export async function PATCH(req: NextRequest) {
  const auth = await requireAuth(req)
  if (!auth?.tenantId) return NextResponse.json({ error: "Unauthorized" }, { status: 401 })

  const body = await req.json()
  const { title, phone, website, description, address } = body

  const { data: tenant } = await supabase
    .from("tenants")
    .select("gbp_access_token, gbp_refresh_token, gbp_location_id")
    .eq("id", auth.tenantId)
    .single()

  if (!tenant?.gbp_access_token || !tenant?.gbp_location_id) {
    return NextResponse.json({ error: "GBP not connected" }, { status: 400 })
  }

  const updateMask: string[] = []
  const patch: Record<string, any> = {}

  if (title) { patch.title = title; updateMask.push("title") }
  if (phone) { patch.phoneNumbers = { primaryPhone: phone }; updateMask.push("phoneNumbers") }
  if (website) { patch.websiteUri = website; updateMask.push("websiteUri") }
  if (description) { patch.profile = { description }; updateMask.push("profile") }
  if (address) {
    patch.storefrontAddress = {
      addressLines: [address.street],
      locality: address.city,
      administrativeArea: address.state,
      postalCode: address.zip,
      regionCode: "US",
    }
    updateMask.push("storefrontAddress")
  }

  const token = tenant.gbp_access_token
  const res = await fetch(
    `https://mybusinessbusinessinformation.googleapis.com/v1/${tenant.gbp_location_id}?updateMask=${updateMask.join(",")}`,
    {
      method: "PATCH",
      headers: { Authorization: `Bearer ${token}`, "Content-Type": "application/json" },
      body: JSON.stringify(patch),
    }
  )
  const data = await res.json()
  if (!res.ok) return NextResponse.json({ error: data.error?.message ?? "GBP update failed" }, { status: 500 })

  // Also update local tenant record
  const localPatch: Record<string, string> = {}
  if (title) localPatch.name = title
  if (phone) localPatch.phone = phone
  if (website) localPatch.website = website
  if (address) localPatch.store_address = [address.street, address.city, address.state, address.zip].filter(Boolean).join(", ")
  if (Object.keys(localPatch).length > 0) {
    await supabase.from("tenants").update(localPatch).eq("id", auth.tenantId)
  }

  return NextResponse.json({ updated: true, location: data })
}

export async function DELETE(req: NextRequest) {
  const auth = await requireAuth(req)
  if (!auth?.tenantId) return NextResponse.json({ error: "Unauthorized" }, { status: 401 })

  await supabase.from("tenants").update({
    gbp_access_token: null,
    gbp_refresh_token: null,
    gbp_account_id: null,
    gbp_location_id: null,
  }).eq("id", auth.tenantId)

  return NextResponse.json({ disconnected: true })
}
