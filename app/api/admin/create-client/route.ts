import { requireAdmin, requireAdminToken } from "@/lib/admin-auth"
import { NextRequest, NextResponse } from "next/server"
import { createClient } from "@supabase/supabase-js"

const supabaseAdmin = createClient(
  process.env.NEXT_PUBLIC_SUPABASE_URL || "https://placeholder.supabase.co",
  process.env.SUPABASE_SERVICE_ROLE_KEY || "placeholder-key",
  { auth: { autoRefreshToken: false, persistSession: false } }
)

async function verifyAdmin(req: NextRequest) {
  return (await requireAdmin(req)).ok
}

export async function POST(req: NextRequest) {
  try {
    if (!await verifyAdmin(req)) {
      return NextResponse.json({ error: "Admin access required" }, { status: 401 })
    }

    const { email, password, businessName, businessType, phone, googleReviewLink } = await req.json()

    if (!email || !password || !businessName || !businessType) {
      return NextResponse.json({ error: "email, password, businessName and businessType are required" }, { status: 400 })
    }
    if (password.length < 8) {
      return NextResponse.json({ error: "Password must be at least 8 characters" }, { status: 400 })
    }

    // 1. Create tenant record
    const { data: tenant, error: tenantError } = await supabaseAdmin
      .from("tenants")
      .insert([{ name: businessName, business_type: businessType, phone: phone || null, google_review_link: googleReviewLink || null }])
      .select()
      .single()

    if (tenantError) return NextResponse.json({ error: tenantError.message }, { status: 400 })

    // 2. Create auth user
    const { data: authData, error: authError } = await supabaseAdmin.auth.admin.createUser({
      email,
      password,
      email_confirm: true,
    })

    if (authError) {
      await supabaseAdmin.from("tenants").delete().eq("id", tenant.id)
      return NextResponse.json({ error: authError.message }, { status: 400 })
    }

    // 3. Create profile linked to tenant
    const { error: profileError } = await supabaseAdmin.from("profiles").insert([{
      id: authData.user.id,
      role: businessType,
      name: businessName,
      tenant_id: tenant.id,
    }])

    if (profileError) {
      await supabaseAdmin.auth.admin.deleteUser(authData.user.id)
      await supabaseAdmin.from("tenants").delete().eq("id", tenant.id)
      return NextResponse.json({ error: profileError.message }, { status: 400 })
    }

    // Auto-provision storage bucket named after the business
    const bucketName = businessName.toLowerCase().replace(/[^a-z0-9-]/g, "-").replace(/-+/g, "-").replace(/^-|-$/g, "").slice(0, 50)
    const { data: buckets } = await supabaseAdmin.storage.listBuckets()
    if (!buckets?.some(b => b.name === bucketName)) {
      await supabaseAdmin.storage.createBucket(bucketName, { public: true })
    }

    // Create empty tenant_settings row so setup page loads correctly
    await supabaseAdmin.from("tenant_settings").upsert(
      { tenant_id: tenant.id, updated_at: new Date().toISOString() },
      { onConflict: "tenant_id" }
    )

    return NextResponse.json({
      success: true,
      tenant: { id: tenant.id, name: businessName, businessType },
      credentials: { email, password },
      userId: authData.user.id,
      bucket: bucketName,
    })
  } catch (err: any) {
    return NextResponse.json({ error: err.message }, { status: 500 })
  }
}

// PATCH — reset a client's password
export async function PATCH(req: NextRequest) {
  try {
    if (!await verifyAdmin(req)) {
      return NextResponse.json({ error: "Admin access required" }, { status: 401 })
    }

    const { tenantId, newPassword } = await req.json()
    if (!tenantId || !newPassword) return NextResponse.json({ error: "tenantId and newPassword required" }, { status: 400 })
    if (newPassword.length < 8) return NextResponse.json({ error: "Password must be at least 8 characters" }, { status: 400 })

    // Try profiles table first
    let userId: string | null = null
    const { data: profile } = await supabaseAdmin.from("profiles").select("id").eq("tenant_id", tenantId).single()
    userId = profile?.id ?? null

    // Fallback: check business_build_queue (pipeline-created accounts)
    if (!userId) {
      const { data: queueEntry } = await supabaseAdmin
        .from("business_build_queue").select("user_id").eq("tenant_id", tenantId).single()
      userId = queueEntry?.user_id ?? null
    }

    if (!userId) return NextResponse.json({ error: "No user account linked to this tenant. It may be an orphaned record from a failed signup." }, { status: 404 })

    const { error } = await supabaseAdmin.auth.admin.updateUserById(userId, { password: newPassword })
    if (error) return NextResponse.json({ error: error.message }, { status: 400 })

    return NextResponse.json({ success: true })
  } catch (err: any) {
    return NextResponse.json({ error: err.message }, { status: 500 })
  }
}

// DELETE — remove a client account and all related auth/tenant data
export async function DELETE(req: NextRequest) {
  try {
    if (!await verifyAdmin(req)) {
      return NextResponse.json({ error: "Admin access required" }, { status: 401 })
    }

    const body = await req.json().catch(() => ({}))
    const tenantId = body.tenantId ?? req.nextUrl.searchParams.get("tenantId")
    if (!tenantId) return NextResponse.json({ error: "tenantId required" }, { status: 400 })

    const { data: profile } = await supabaseAdmin.from("profiles").select("id").eq("tenant_id", tenantId).single()
    if (profile?.id) await supabaseAdmin.auth.admin.deleteUser(profile.id)
    await supabaseAdmin.from("profiles").delete().eq("tenant_id", tenantId)
    await supabaseAdmin.from("tenants").delete().eq("id", tenantId)

    return NextResponse.json({ success: true })
  } catch (err: any) {
    return NextResponse.json({ error: err.message }, { status: 500 })
  }
}
