import { createClient } from "@supabase/supabase-js";
import { NextRequest, NextResponse } from "next/server";

const supabase = createClient(
  process.env.NEXT_PUBLIC_SUPABASE_URL!,
  process.env.SUPABASE_SERVICE_ROLE_KEY!
);

async function getAuthenticatedUser(request: NextRequest) {
  const authHeader = request.headers.get("Authorization");
  const token = authHeader?.replace("Bearer ", "");

  if (token) {
    const { data: { user }, error } = await supabase.auth.getUser(token);
    if (!error && user) return user;
  }

  const cookieHeader = request.headers.get("cookie") || "";
  const match = cookieHeader.match(/sb-access-token=([^;]+)/);
  if (match) {
    const { data: { user }, error } = await supabase.auth.getUser(match[1]);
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

// GET /api/other/design-gallery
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
      .from("designs")
      .select("*")
      .eq("tenant_id", tenantId)
      .order("created_at", { ascending: false });

    if (search) {
      query = query.or(
        `style_category.ilike.%${search}%,design_id.ilike.%${search}%,artist_id.ilike.%${search}%`
      );
    }
    if (status) query = query.eq("client_approval_status", status);

    const { data, error } = await query;
    if (error) throw error;

    return NextResponse.json({ data }, { status: 200 });
  } catch (err) {
    console.error("[GET /api/other/design-gallery]", err);
    return NextResponse.json({ error: "Internal server error" }, { status: 500 });
  }
}

// POST /api/other/design-gallery
export async function POST(request: NextRequest) {
  try {
    const user = await getAuthenticatedUser(request);
    if (!user) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

    const tenantId = await getTenantId(user.id);
    if (!tenantId) return NextResponse.json({ error: "Tenant not found" }, { status: 403 });

    const body = await request.json();
    const {
      design_id,
      artist_id,
      style_category,
      stencil_template,
      reference_images,
      completion_date,
      client_approval_status,
    } = body;

    if (!style_category) {
      return NextResponse.json({ error: "style_category is required" }, { status: 400 });
    }

    const { data, error } = await supabase
      .from("designs")
      .insert({
        tenant_id: tenantId,
        user_id: user.id,
        design_id: design_id || null,
        artist_id: artist_id || null,
        style_category,
        stencil_template: stencil_template || null,
        reference_images: reference_images || null,
        completion_date: completion_date || null,
        client_approval_status: client_approval_status || null,
      })
      .select()
      .single();

    if (error) throw error;

    return NextResponse.json({ data }, { status: 201 });
  } catch (err) {
    console.error("[POST /api/other/design-gallery]", err);
    return NextResponse.json({ error: "Internal server error" }, { status: 500 });
  }
}

// PATCH /api/other/design-gallery
export async function PATCH(request: NextRequest) {
  try {
    const user = await getAuthenticatedUser(request);
    if (!user) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

    const tenantId = await getTenantId(user.id);
    if (!tenantId) return NextResponse.json({ error: "Tenant not found" }, { status: 403 });

    const body = await request.json();
    const { id, ...fields } = body;

    if (!id) return NextResponse.json({ error: "id is required" }, { status: 400 });

    const { data: existing, error: fetchError } = await supabase
      .from("designs")
      .select("id")
      .eq("id", id)
      .eq("tenant_id", tenantId)
      .single();

    if (fetchError || !existing) {
      return NextResponse.json({ error: "Record not found or access denied" }, { status: 404 });
    }

    const { data, error } = await supabase
      .from("designs")
      .update(fields)
      .eq("id", id)
      .eq("tenant_id", tenantId)
      .select()
      .single();

    if (error) throw error;

    return NextResponse.json({ data }, { status: 200 });
  } catch (err) {
    console.error("[PATCH /api/other/design-gallery]", err);
    return NextResponse.json({ error: "Internal server error" }, { status: 500 });
  }
}

// DELETE /api/other/design-gallery
export async function DELETE(request: NextRequest) {
  try {
    const user = await getAuthenticatedUser(request);
    if (!user) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

    const tenantId = await getTenantId(user.id);
    if (!tenantId) return NextResponse.json({ error: "Tenant not found" }, { status: 403 });

    const { searchParams } = new URL(request.url);
    const id = searchParams.get("id");

    if (!id) return NextResponse.json({ error: "id is required" }, { status: 400 });

    const { data: existing, error: fetchError } = await supabase
      .from("designs")
      .select("id")
      .eq("id", id)
      .eq("tenant_id", tenantId)
      .single();

    if (fetchError || !existing) {
      return NextResponse.json({ error: "Record not found or access denied" }, { status: 404 });
    }

    const { error } = await supabase
      .from("designs")
      .delete()
      .eq("id", id)
      .eq("tenant_id", tenantId);

    if (error) throw error;

    return NextResponse.json({ message: "Design deleted successfully" }, { status: 200 });
  } catch (err) {
    console.error("[DELETE /api/other/design-gallery]", err);
    return NextResponse.json({ error: "Internal server error" }, { status: 500 });
  }
}