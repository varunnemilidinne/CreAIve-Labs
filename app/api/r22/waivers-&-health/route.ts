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

// GET /api/r22/waivers-&-health?search=john&status=active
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
      .from("health_waivers")
      .select("*")
      .eq("tenant_id", tenantId)
      .order("created_at", { ascending: false });

    if (search) {
      query = query.or(
        `client_id.ilike.%${search}%,emergency_contact_name.ilike.%${search}%`
      );
    }

    if (status) query = query.eq("waiver_version", status);

    const { data, error } = await query;
    if (error) throw error;

    return NextResponse.json({ data }, { status: 200 });
  } catch (err) {
    console.error("GET /api/r22/waivers-&-health error:", err);
    return NextResponse.json({ error: "Internal server error" }, { status: 500 });
  }
}

// POST /api/r22/waivers-&-health
export async function POST(request: NextRequest) {
  try {
    const user = await getAuthenticatedUser(request);
    if (!user) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

    const tenantId = await getTenantId(user.id);
    if (!tenantId) return NextResponse.json({ error: "Tenant not found" }, { status: 403 });

    const body = await request.json();
    const {
      client_id,
      submission_date,
      signature_url,
      has_heart_condition,
      has_recent_surgery,
      is_pregnant,
      has_diabetes,
      current_medications,
      injury_history,
      physician_clearance_required,
      physician_clearance_received,
      emergency_contact_name,
      emergency_contact_phone,
      waiver_version,
      ip_address,
    } = body;

    // Validate required fields
    if (!client_id) {
      return NextResponse.json({ error: "client_id is required" }, { status: 400 });
    }
    if (!emergency_contact_name) {
      return NextResponse.json({ error: "emergency_contact_name is required" }, { status: 400 });
    }
    if (!emergency_contact_phone) {
      return NextResponse.json({ error: "emergency_contact_phone is required" }, { status: 400 });
    }

    const { data, error } = await supabase
      .from("health_waivers")
      .insert({
        tenant_id: tenantId,
        user_id: user.id,
        client_id,
        submission_date: submission_date || new Date().toISOString().split("T")[0],
        signature_url,
        has_heart_condition: has_heart_condition ?? false,
        has_recent_surgery: has_recent_surgery ?? false,
        is_pregnant: is_pregnant ?? false,
        has_diabetes: has_diabetes ?? false,
        current_medications,
        injury_history,
        physician_clearance_required: physician_clearance_required ?? false,
        physician_clearance_received: physician_clearance_received ?? false,
        emergency_contact_name,
        emergency_contact_phone,
        waiver_version,
        ip_address,
      })
      .select()
      .single();

    if (error) throw error;

    return NextResponse.json({ data }, { status: 201 });
  } catch (err) {
    console.error("POST /api/r22/waivers-&-health error:", err);
    return NextResponse.json({ error: "Internal server error" }, { status: 500 });
  }
}

// PATCH /api/r22/waivers-&-health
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
      .from("health_waivers")
      .select("id")
      .eq("id", id)
      .eq("tenant_id", tenantId)
      .single();

    if (fetchError || !existing) {
      return NextResponse.json({ error: "Record not found or access denied" }, { status: 404 });
    }

    const { data, error } = await supabase
      .from("health_waivers")
      .update(updates)
      .eq("id", id)
      .eq("tenant_id", tenantId)
      .select()
      .single();

    if (error) throw error;

    return NextResponse.json({ data }, { status: 200 });
  } catch (err) {
    console.error("PATCH /api/r22/waivers-&-health error:", err);
    return NextResponse.json({ error: "Internal server error" }, { status: 500 });
  }
}

// DELETE /api/r22/waivers-&-health?id=uuid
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
      .from("health_waivers")
      .select("id")
      .eq("id", id)
      .eq("tenant_id", tenantId)
      .single();

    if (fetchError || !existing) {
      return NextResponse.json({ error: "Record not found or access denied" }, { status: 404 });
    }

    const { error } = await supabase
      .from("health_waivers")
      .delete()
      .eq("id", id)
      .eq("tenant_id", tenantId);

    if (error) throw error;

    return NextResponse.json({ message: "Record deleted successfully" }, { status: 200 });
  } catch (err) {
    console.error("DELETE /api/r22/waivers-&-health error:", err);
    return NextResponse.json({ error: "Internal server error" }, { status: 500 });
  }
}