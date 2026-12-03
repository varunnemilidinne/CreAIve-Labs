import { createClient } from "@supabase/supabase-js";
import { NextRequest, NextResponse } from "next/server";

const supabase = createClient(
  process.env.NEXT_PUBLIC_SUPABASE_URL!,
  process.env.SUPABASE_SERVICE_ROLE_KEY!
);

async function getAuthUser(req: NextRequest) {
  const authHeader = req.headers.get("Authorization");
  if (authHeader?.startsWith("Bearer ")) {
    const token = authHeader.replace("Bearer ", "");
    const { data, error } = await supabase.auth.getUser(token);
    if (!error && data.user) return data.user;
  }
  const cookieHeader = req.headers.get("cookie") || "";
  const match = cookieHeader.match(/sb-access-token=([^;]+)/);
  if (match) {
    const { data, error } = await supabase.auth.getUser(match[1]);
    if (!error && data.user) return data.user;
  }
  return null;
}

// GET /api/indiabazar/special-orders
export async function GET(req: NextRequest) {
  try {
    const user = await getAuthUser(req);
    if (!user) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

    const tenantId = user.user_metadata?.tenant_id || user.id;
    const { searchParams } = new URL(req.url);
    const search = searchParams.get("search");
    const status = searchParams.get("status");

    let query = supabase
      .from("special_orders")
      .select("*")
      .eq("tenant_id", tenantId)
      .order("created_at", { ascending: false });

    if (search) {
      query = query.or(
        `customer_name.ilike.%${search}%,product_name.ilike.%${search}%,customer_phone.ilike.%${search}%`
      );
    }
    if (status) query = query.eq("status", status);

    const { data, error } = await query;
    if (error) return NextResponse.json({ error: error.message }, { status: 400 });

    return NextResponse.json({ data }, { status: 200 });
  } catch (err) {
    console.error("GET /special-orders error:", err);
    return NextResponse.json({ error: "Internal server error" }, { status: 500 });
  }
}

// POST /api/indiabazar/special-orders
export async function POST(req: NextRequest) {
  try {
    const user = await getAuthUser(req);
    if (!user) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

    const tenantId = user.user_metadata?.tenant_id || user.id;
    const body = await req.json();

    const {
      request_id,
      customer_id,
      customer_name,
      customer_phone,
      product_name,
      brand_preference,
      quantity_requested,
      unit,
      regional_origin,
      request_date,
      supplier_contacted,
      supplier_id,
      expected_arrival_date,
      arrival_confirmed,
      customer_notified,
      status,
      deposit_collected,
      notes,
    } = body;

    // Validate required fields
    if (!customer_name) {
      return NextResponse.json({ error: "customer_name is required" }, { status: 400 });
    }
    if (!product_name) {
      return NextResponse.json({ error: "product_name is required" }, { status: 400 });
    }

    const { data, error } = await supabase
      .from("special_orders")
      .insert({
        tenant_id: tenantId,
        user_id: user.id,
        request_id: request_id || null,
        customer_id: customer_id || null,
        customer_name,
        customer_phone: customer_phone || null,
        product_name,
        brand_preference: brand_preference || null,
        quantity_requested: quantity_requested ?? null,
        unit: unit || null,
        regional_origin: regional_origin || null,
        request_date: request_date || null,
        supplier_contacted: supplier_contacted ?? false,
        supplier_id: supplier_id || null,
        expected_arrival_date: expected_arrival_date || null,
        arrival_confirmed: arrival_confirmed ?? false,
        customer_notified: customer_notified ?? false,
        status: status || null,
        deposit_collected: deposit_collected ?? null,
        notes: notes || null,
      })
      .select()
      .single();

    if (error) return NextResponse.json({ error: error.message }, { status: 400 });

    return NextResponse.json({ data }, { status: 201 });
  } catch (err) {
    console.error("POST /special-orders error:", err);
    return NextResponse.json({ error: "Internal server error" }, { status: 500 });
  }
}

// PATCH /api/indiabazar/special-orders
export async function PATCH(req: NextRequest) {
  try {
    const user = await getAuthUser(req);
    if (!user) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

    const tenantId = user.user_metadata?.tenant_id || user.id;
    const body = await req.json();
    const { id, ...updates } = body;

    if (!id) return NextResponse.json({ error: "id is required" }, { status: 400 });

    // Verify tenant ownership
    const { data: existing, error: fetchError } = await supabase
      .from("special_orders")
      .select("id, tenant_id")
      .eq("id", id)
      .single();

    if (fetchError || !existing) {
      return NextResponse.json({ error: "Record not found" }, { status: 404 });
    }
    if (existing.tenant_id !== tenantId) {
      return NextResponse.json({ error: "Forbidden" }, { status: 403 });
    }

    const { data, error } = await supabase
      .from("special_orders")
      .update(updates)
      .eq("id", id)
      .select()
      .single();

    if (error) return NextResponse.json({ error: error.message }, { status: 400 });

    return NextResponse.json({ data }, { status: 200 });
  } catch (err) {
    console.error("PATCH /special-orders error:", err);
    return NextResponse.json({ error: "Internal server error" }, { status: 500 });
  }
}

// DELETE /api/indiabazar/special-orders
export async function DELETE(req: NextRequest) {
  try {
    const user = await getAuthUser(req);
    if (!user) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

    const tenantId = user.user_metadata?.tenant_id || user.id;
    const { searchParams } = new URL(req.url);
    const id = searchParams.get("id");

    if (!id) return NextResponse.json({ error: "id is required" }, { status: 400 });

    // Verify tenant ownership
    const { data: existing, error: fetchError } = await supabase
      .from("special_orders")
      .select("id, tenant_id")
      .eq("id", id)
      .single();

    if (fetchError || !existing) {
      return NextResponse.json({ error: "Record not found" }, { status: 404 });
    }
    if (existing.tenant_id !== tenantId) {
      return NextResponse.json({ error: "Forbidden" }, { status: 403 });
    }

    const { error } = await supabase
      .from("special_orders")
      .delete()
      .eq("id", id);

    if (error) return NextResponse.json({ error: error.message }, { status: 400 });

    return NextResponse.json({ success: true }, { status: 200 });
  } catch (err) {
    console.error("DELETE /special-orders error:", err);
    return NextResponse.json({ error: "Internal server error" }, { status: 500 });
  }
}