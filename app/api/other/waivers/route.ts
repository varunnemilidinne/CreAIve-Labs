import { createClient } from "@supabase/supabase-js";
import { NextRequest, NextResponse } from "next/server";

const supabase = createClient(
  process.env.NEXT_PUBLIC_SUPABASE_URL!,
  process.env.SUPABASE_SERVICE_ROLE_KEY!
);

async function getAuthenticatedUser(request: NextRequest) {
  const authHeader = request.headers.get("Authorization");
  if (authHeader?.startsWith("Bearer ")) {
    const token = authHeader.substring(7);
    const { data: { user }, error } = await supabase.auth.getUser(token);
    if (!error && user) return user;
  }
  const cookieHeader = request.headers.get("cookie") || "";
  const tokenMatch = cookieHeader.match(/sb-access-token=([^;]+)/);
  if (tokenMatch) {
    const { data: { user }, error } = await supabase.auth.getUser(tokenMatch[1]);
    if (!error && user) return user;
  }
  return null;
}

async function getTenantId(userId: string): Promise<string | null> {
  const { data, error } = await supabase
    .from("profiles")
    .select("tenant_id")
    .eq("id", userId)
    .single();
  if (error || !data) return null;
  return data.tenant_id;
}

// GET /api/other/waivers
export async function GET(request: NextRequest) {
  try {
    const user = await getAuthenticatedUser(request);
    if (!user) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

    const tenantId = await getTenantId(user.id);
    if (!tenantId) return NextResponse.json({ error: "Tenant not found" }, { status: 403 });

    const { searchParams } = new URL(request.url);
    const search = searchParams.get("search");
    const status = searchParams.get("status");

    let query = supabase
      .from("consent_waivers")
      .select("*")
      .eq("tenant_id", tenantId)
      .order("created_at", { ascending: false });

    if (search) {
      query = query.or(
        `client_id.ilike.%${search}%,session_id.ilike.%${search}%,waiver_id.ilike.%${search}%`
      );
    }
    if (status) {
      // Filter on design_approved as a proxy for status if needed
      if (status === "approved") query = query.eq("design_approved", true);
      else if (status === "pending") query = query.eq("design_approved", false);
    }

    const { data, error } = await query;
    if (error) throw error;

    return NextResponse.json({ data }, { status: 200 });
  } catch (err) {
    console.error("[GET /api/other/waivers]", err);
    return NextResponse.json({ error: "Internal server error" }, { status: 500 });
  }
}

// POST /api/other/waivers
export async function POST(request: NextRequest) {
  try {
    const user = await getAuthenticatedUser(request);
    if (!user) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

    const tenantId = await getTenantId(user.id);
    if (!tenantId) return NextResponse.json({ error: "Tenant not found" }, { status: 403 });

    const body = await request.json();
    const {
      waiver_id,
      client_id,
      session_id,
      signed_at,
      ip_address,
      signature_data,
      age_verified,
      medical_conditions,
      allergies,
      blood_thinners,
      pregnant,
      placement_confirmed,
      design_approved,
      pdf_url,
    } = body;

    // Validate required fields
    if (!client_id) {
      return NextResponse.json({ error: "client_id is required" }, { status: 400 });
    }
    if (age_verified === undefined || age_verified === null) {
      return NextResponse.json({ error: "age_verified is required" }, { status: 400 });
    }
    if (!signature_data) {
      return NextResponse.json({ error: "signature_data is required" }, { status: 400 });
    }

    const { data, error } = await supabase
      .from("consent_waivers")
      .insert({
        tenant_id: tenantId,
        user_id: user.id,
        waiver_id: waiver_id || null,
        client_id,
        session_id: session_id || null,
        signed_at: signed_at || new Date().toISOString(),
        ip_address: ip_address || null,
        signature_data,
        age_verified: age_verified ?? false,
        medical_conditions: medical_conditions || null,
        allergies: allergies || null,
        blood_thinners: blood_thinners ?? false,
        pregnant: pregnant ?? false,
        placement_confirmed: placement_confirmed || null,
        design_approved: design_approved ?? false,
        pdf_url: pdf_url || null,
      })
      .select()
      .single();

    if (error) throw error;

    return NextResponse.json({ data }, { status: 201 });
  } catch (err) {
    console.error("[POST /api/other/waivers]", err);
    return NextResponse.json({ error: "Internal server error" }, { status: 500 });
  }
}

// PATCH /api/other/waivers
export async function PATCH(request: NextRequest) {
  try {
    const user = await getAuthenticatedUser(request);
    if (!user) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

    const tenantId = await getTenantId(user.id);
    if (!tenantId) return NextResponse.json({ error: "Tenant not found" }, { status: 403 });

    const body = await request.json();
    const { id, ...updates } = body;

    if (!id) return NextResponse.json({ error: "id is required" }, { status: 400 });

    // Verify tenant ownership
    const { data: existing, error: fetchError } = await supabase
      .from("consent_waivers")
      .select("id, tenant_id")
      .eq("id", id)
      .eq("tenant_id", tenantId)
      .single();

    if (fetchError || !existing) {
      return NextResponse.json({ error: "Waiver not found" }, { status: 404 });
    }

    const { data, error } = await supabase
      .from("consent_waivers")
      .update(updates)
      .eq("id", id)
      .eq("tenant_id", tenantId)
      .select()
      .single();

    if (error) throw error;

    return NextResponse.json({ data }, { status: 200 });
  } catch (err) {
    console.error("[PATCH /api/other/waivers]", err);
    return NextResponse.json({ error: "Internal server error" }, { status: 500 });
  }
}

// DELETE /api/other/waivers
export async function DELETE(request: NextRequest) {
  try {
    const user = await getAuthenticatedUser(request);
    if (!user) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

    const tenantId = await getTenantId(user.id);
    if (!tenantId) return NextResponse.json({ error: "Tenant not found" }, { status: 403 });

    const { searchParams } = new URL(request.url);
    const id = searchParams.get("id");

    if (!id) return NextResponse.json({ error: "id is required" }, { status: 400 });

    // Verify tenant ownership
    const { data: existing, error: fetchError } = await supabase
      .from("consent_waivers")
      .select("id, tenant_id")
      .eq("id", id)
      .eq("tenant_id", tenantId)
      .single();

    if (fetchError || !existing) {
      return NextResponse.json({ error: "Waiver not found" }, { status: 404 });
    }

    const { error } = await supabase
      .from("consent_waivers")
      .delete()
      .eq("id", id)
      .eq("tenant_id", tenantId);

    if (error) throw error;

    return NextResponse.json({ success: true }, { status: 200 });
  } catch (err) {
    console.error("[DELETE /api/other/waivers]", err);
    return NextResponse.json({ error: "Internal server error" }, { status: 500 });
  }
}