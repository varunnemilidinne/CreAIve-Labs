import { requireAdmin, requireAdminToken } from "@/lib/admin-auth"
import { NextRequest, NextResponse } from "next/server"
import { createClient } from "@supabase/supabase-js"

const supabase = createClient(
  process.env.NEXT_PUBLIC_SUPABASE_URL || "https://placeholder.supabase.co",
  process.env.SUPABASE_SERVICE_ROLE_KEY || "placeholder-key"
)

async function verifyAdmin(token: string): Promise<boolean> {
  return (await requireAdminToken(token)).ok
}

export async function GET(req: NextRequest) {
  const token = req.headers.get("authorization")?.replace("Bearer ", "")
  if (!token || !await verifyAdmin(token)) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 })
  }

  const [
    tenantsRes,
    settingsRes,
    menuRes,
    profilesRes,
    tablesRes,
    inventoryRes,
  ] = await Promise.all([
    supabase.from("tenants").select("id, name, business_type, phone, store_address, google_review_link, meta_access_token, facebook_access_token, instagram_access_token, instagram_user_id, tiktok_access_token, created_at").order("created_at", { ascending: false }),
    supabase.from("tenant_settings").select("tenant_id, tiktok_access_token, instagram_access_token, facebook_access_token, google_profile_id, twilio_account_sid"),
    supabase.from("menu_items").select("tenant_id"),
    supabase.from("profiles").select("tenant_id, role"),
    supabase.from("restaurant_tables").select("tenant_id"),
    supabase.from("inventory").select("tenant_id"),
  ])

  // Build lookup maps
  const settingsMap: Record<string, any> = {}
  for (const s of settingsRes.data ?? []) settingsMap[s.tenant_id] = s

  const menuCount: Record<string, number> = {}
  for (const r of menuRes.data ?? []) menuCount[r.tenant_id] = (menuCount[r.tenant_id] ?? 0) + 1

  const staffCount: Record<string, number> = {}
  for (const r of profilesRes.data ?? []) {
    if (r.role !== "admin") staffCount[r.tenant_id] = (staffCount[r.tenant_id] ?? 0) + 1
  }

  const tableCount: Record<string, number> = {}
  for (const r of tablesRes.data ?? []) tableCount[r.tenant_id] = (tableCount[r.tenant_id] ?? 0) + 1

  const invCount: Record<string, number> = {}
  for (const r of inventoryRes.data ?? []) invCount[r.tenant_id] = (invCount[r.tenant_id] ?? 0) + 1

  const result = (tenantsRes.data ?? []).map(t => {
    const s = settingsMap[t.id] ?? {}
    const checks = [
      !!t.store_address,
      !!t.phone,
      !!t.google_review_link,
      (menuCount[t.id] ?? 0) > 0,
      (staffCount[t.id] ?? 0) > 1, // >1 because owner counts as 1
      (tableCount[t.id] ?? 0) > 0,
      (invCount[t.id] ?? 0) > 0,
      !!(t.tiktok_access_token || s.tiktok_access_token),
      !!(t.instagram_access_token || t.instagram_user_id || s.instagram_access_token),
      !!(t.facebook_access_token || t.meta_access_token || s.facebook_access_token),
      !!s.google_profile_id,
      !!s.twilio_account_sid,
    ]
    const done = checks.filter(Boolean).length
    return {
      id: t.id,
      name: t.name,
      businessType: t.business_type,
      createdAt: t.created_at,
      completedSteps: done,
      totalSteps: checks.length,
      pct: Math.round((done / checks.length) * 100),
      missing: [
        !t.store_address && "Store address",
        !t.phone && "Retell phone",
        !t.google_review_link && "Google review link",
        (menuCount[t.id] ?? 0) === 0 && "Menu items",
        (staffCount[t.id] ?? 0) <= 1 && "Staff",
        (tableCount[t.id] ?? 0) === 0 && "Floor tables",
        (invCount[t.id] ?? 0) === 0 && "Inventory",
        !(t.tiktok_access_token || s.tiktok_access_token) && "TikTok",
        !(t.instagram_access_token || t.instagram_user_id || s.instagram_access_token) && "Instagram",
        !(t.facebook_access_token || t.meta_access_token || s.facebook_access_token) && "Facebook",
        !s.google_profile_id && "Google Business",
        !s.twilio_account_sid && "SMS/Twilio",
      ].filter(Boolean) as string[],
    }
  })

  return NextResponse.json(result)
}
