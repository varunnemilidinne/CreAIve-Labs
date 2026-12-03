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

  const cookieHeader = request.headers.get("cookie") ?? "";
  const match = cookieHeader.match(/sb-access-token=([^;]+)/);
  if (match) {
    const { data: { user }, error } = await supabase.auth.getUser(match[1]);
    if (!error && user) return user;
  }

  return null;
}

async function getTenantId(userId: string): Promise<string | null> {
  const { data } = await supabase
    .from("profiles")
    .select("tenant_id")
    .eq("id", userId)
    .single();
  return data?.tenant_id ?? null;
}

// GET /api/plumb/materials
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
      .from("job_materials")
      .select("*")
      .eq("tenant_id", tenantId)
      .order("created_at", { ascending: false });

    if (search) {
      query = query.or(
        `item_name.ilike.%${search}%,part_number.ilike.%${search}%,supplier.ilike.%${search}%,job_id.ilike.%${search}%`
      );
    }

    if (status === "ordered") {
      query = query.eq("ordered", true);
    } else if (status === "pending") {
      query = query.eq("ordered", false);
    } else if (status === "received") {
      query = query.eq("received", true);
    }

    const { data, error } = await query;
    if (error) throw error;

    return NextResponse.json({ data }, { status: 200 });
  } catch (err) {
    console.error("[GET /api/plumb/materials]", err);
    return NextResponse.json({ error: "Internal server error" }, { status: 500 });
  }
}

// POST /api/plumb/materials
export async function POST(request: NextRequest) {
  try {
    const user = await getAuthenticatedUser(request);
    if (!user) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

    const tenantId = await getTenantId(user.id);
    if (!tenantId) return NextResponse.json({ error: "Tenant not found" }, { status: 403 });

    const body = await request.json();

    const {
      material_id,
      job_id,
      item_name,
      part_number,
      supplier,
      quantity_required,
      unit_cost,
      total_cost,
      ordered,
      order_date,
      expected_delivery,
      received,
      charged_to_client,
    } = body;

    if (!job_id) {
      return NextResponse.json({ error: "job_id is required" }, { status: 400 });
    }
    if (!item_name) {
      return NextResponse.json({ error: "item_name is required" }, { status: 400 });
    }

    const { data, error } = await supabase
      .from("job_materials")
      .insert({
        tenant_id: tenantId,
        user_id: user.id,
        material_id: material_id ?? null,
        job_id,
        item_name,
        part_number: part_number ?? null,
        supplier: supplier ?? null,
        quantity_required: quantity_required ?? null,
        unit_cost: unit_cost ?? null,
        total_cost: total_cost ?? null,
        ordered: ordered ?? null,
        order_date: order_date ?? null,
        expected_delivery: expected_delivery ?? null,
        received: received ?? null,
        charged_to_client: charged_to_client ?? null,
      })
      .select()
      .single();

    if (error) throw error;

    return NextResponse.json({ data }, { status: 201 });
  } catch (err) {
    console.error("[POST /api/plumb/materials]", err);
    return NextResponse.json({ error: "Internal server error" }, { status: 500 });
  }
}

// PATCH /api/plumb/materials
export async function PATCH(request: NextRequest) {
  try {
    const user = await getAuthenticatedUser(request);
    if (!user) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

    const tenantId = await getTenantId(user.id);
    if (!tenantId) return NextResponse.json({ error: "Tenant not found" }, { status: 403 });

    const body = await request.json();
    const { id, ...updates } = body;

    if (!id) return NextResponse.json({ error: "id is required" }, { status: 400 });

    // Verify ownership
    const { data: existing } = await supabase
      .from("job_materials")
      .select("id")
      .eq("id", id)
      .eq("tenant_id", tenantId)
      .single();

    if (!existing) {
      return NextResponse.json({ error: "Record not found or access denied" }, { status: 404 });
    }

    const { data, error } = await supabase
      .from("job_materials")
      .update(updates)
      .eq("id", id)
      .eq("tenant_id", tenantId)
      .select()
      .single();

    if (error) throw error;

    return NextResponse.json({ data }, { status: 200 });
  } catch (err) {
    console.error("[PATCH /api/plumb/materials]", err);
    return NextResponse.json({ error: "Internal server error" }, { status: 500 });
  }
}

// DELETE /api/plumb/materials
export async function DELETE(request: NextRequest) {
  try {
    const user = await getAuthenticatedUser(request);
    if (!user) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

    const tenantId = await getTenantId(user.id);
    if (!tenantId) return NextResponse.json({ error: "Tenant not found" }, { status: 403 });

    const { searchParams } = new URL(request.url);
    const id = searchParams.get("id");

    if (!id) return NextResponse.json({ error: "id is required" }, { status: 400 });

    // Verify ownership
    const { data: existing } = await supabase
      .from("job_materials")
      .select("id")
      .eq("id", id)
      .eq("tenant_id", tenantId)
      .single();

    if (!existing) {
      return NextResponse.json({ error: "Record not found or access denied" }, { status: 404 });
    }

    const { error } = await supabase
      .from("job_materials")
      .delete()
      .eq("id", id)
      .eq("tenant_id", tenantId);

    if (error) throw error;

    return NextResponse.json({ success: true }, { status: 200 });
  } catch (err) {
    console.error("[DELETE /api/plumb/materials]", err);
    return NextResponse.json({ error: "Internal server error" }, { status: 500 });
  }
}