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

// GET /api/other/flash-art-catalog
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
      .from("flash_designs")
      .select("*")
      .eq("tenant_id", tenantId)
      .order("created_at", { ascending: false });

    if (status) query = query.eq("availability_status", status);
    if (search) {
      query = query.or(
        `flash_id.ilike.%${search}%,design_category.ilike.%${search}%,style_filter_tags.ilike.%${search}%`
      );
    }

    const { data, error } = await query;
    if (error) throw error;

    return NextResponse.json({ data }, { status: 200 });
  } catch (err) {
    console.error("GET /api/other/flash-art-catalog error:", err);
    return NextResponse.json({ error: "Internal server error" }, { status: 500 });
  }
}

// POST /api/other/flash-art-catalog
export async function POST(request: NextRequest) {
  try {
    const user = await getAuthenticatedUser(request);
    if (!user) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

    const tenantId = await getTenantId(user.id);
    if (!tenantId) return NextResponse.json({ error: "Tenant not found" }, { status: 403 });

    const body = await request.json();
    const {
      flash_id,
      image_url,
      design_category,
      availability_status,
      price,
      rotation_start_date,
      rotation_end_date,
      artist_id,
    } = body;

    if (!flash_id) {
      return NextResponse.json({ error: "flash_id is required" }, { status: 400 });
    }

    const { data, error } = await supabase
      .from("flash_designs")
      .insert({
        tenant_id: tenantId,
        user_id: user.id,
        flash_id,
        image_url: image_url || null,
        design_category: design_category || null,
        availability_status: availability_status || "available",
        price: price || null,
        rotation_start_date: rotation_start_date || null,
        rotation_end_date: rotation_end_date || null,
        artist_id: artist_id || null,
      })
      .select()
      .single();

    if (error) throw error;

    return NextResponse.json({ data }, { status: 201 });
  } catch (err) {
    console.error("POST /api/other/flash-art-catalog error:", err);
    return NextResponse.json({ error: "Internal server error" }, { status: 500 });
  }
}

// PATCH /api/other/flash-art-catalog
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
      .from("flash_designs")
      .select("id, tenant_id")
      .eq("id", id)
      .eq("tenant_id", tenantId)
      .single();

    if (fetchError || !existing) {
      return NextResponse.json({ error: "Record not found or access denied" }, { status: 404 });
    }

    const { data, error } = await supabase
      .from("flash_designs")
      .update(updates)
      .eq("id", id)
      .eq("tenant_id", tenantId)
      .select()
      .single();

    if (error) throw error;

    return NextResponse.json({ data }, { status: 200 });
  } catch (err) {
    console.error("PATCH /api/other/flash-art-catalog error:", err);
    return NextResponse.json({ error: "Internal server error" }, { status: 500 });
  }
}

// DELETE /api/other/flash-art-catalog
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
      .from("flash_designs")
      .select("id, tenant_id")
      .eq("id", id)
      .eq("tenant_id", tenantId)
      .single();

    if (fetchError || !existing) {
      return NextResponse.json({ error: "Record not found or access denied" }, { status: 404 });
    }

    const { error } = await supabase
      .from("flash_designs")
      .delete()
      .eq("id", id)
      .eq("tenant_id", tenantId);

    if (error) throw error;

    return NextResponse.json({ message: "Flash design deleted successfully" }, { status: 200 });
  } catch (err) {
    console.error("DELETE /api/other/flash-art-catalog error:", err);
    return NextResponse.json({ error: "Internal server error" }, { status: 500 });
  }
}