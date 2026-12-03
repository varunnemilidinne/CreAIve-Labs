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

// GET /api/indiabazar/customers
export async function GET(req: NextRequest) {
  try {
    const user = await getAuthUser(req);
    if (!user) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

    const tenantId = user.user_metadata?.tenant_id || user.id;
    const { searchParams } = new URL(req.url);
    const search = searchParams.get("search");

    let query = supabase
      .from("indiabazar_customers")
      .select("*")
      .eq("tenant_id", tenantId)
      .order("created_at", { ascending: false });

    if (search) {
      query = query.or(`name.ilike.%${search}%,phone.ilike.%${search}%`);
    }

    const { data, error } = await query;
    if (error) return NextResponse.json({ error: error.message }, { status: 400 });

    return NextResponse.json({ data }, { status: 200 });
  } catch (err) {
    console.error("GET /customers error:", err);
    return NextResponse.json({ error: "Internal server error" }, { status: 500 });
  }
}

// POST /api/indiabazar/customers — upsert by phone
export async function POST(req: NextRequest) {
  try {
    const user = await getAuthUser(req);
    if (!user) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

    const tenantId = user.user_metadata?.tenant_id || user.id;
    const body = await req.json();

    const { name, phone, email, notes, tags } = body;

    if (!name) {
      return NextResponse.json({ error: "name is required" }, { status: 400 });
    }

    // If phone provided, try upsert by phone
    if (phone) {
      const { data: existing } = await supabase
        .from("indiabazar_customers")
        .select("id, visit_count")
        .eq("tenant_id", tenantId)
        .eq("phone", phone)
        .single();

      if (existing) {
        const { data, error } = await supabase
          .from("indiabazar_customers")
          .update({
            name,
            email: email || undefined,
            notes: notes || undefined,
            tags: tags || undefined,
            visit_count: (existing.visit_count || 0) + 1,
            last_visit: new Date().toISOString().split("T")[0],
          })
          .eq("id", existing.id)
          .select()
          .single();

        if (error) return NextResponse.json({ error: error.message }, { status: 400 });
        return NextResponse.json({ data, upserted: true }, { status: 200 });
      }
    }

    // Insert new customer
    const { data, error } = await supabase
      .from("indiabazar_customers")
      .insert({
        tenant_id: tenantId,
        name,
        phone: phone || null,
        email: email || null,
        notes: notes || null,
        tags: tags || null,
        visit_count: 1,
        last_visit: new Date().toISOString().split("T")[0],
      })
      .select()
      .single();

    if (error) return NextResponse.json({ error: error.message }, { status: 400 });

    return NextResponse.json({ data }, { status: 201 });
  } catch (err) {
    console.error("POST /customers error:", err);
    return NextResponse.json({ error: "Internal server error" }, { status: 500 });
  }
}

// PATCH /api/indiabazar/customers
export async function PATCH(req: NextRequest) {
  try {
    const user = await getAuthUser(req);
    if (!user) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

    const tenantId = user.user_metadata?.tenant_id || user.id;
    const body = await req.json();
    const { id, tags, notes, email, ...rest } = body;

    if (!id) return NextResponse.json({ error: "id is required" }, { status: 400 });

    // Verify ownership
    const { data: existing, error: fetchError } = await supabase
      .from("indiabazar_customers")
      .select("id, tenant_id")
      .eq("id", id)
      .single();

    if (fetchError || !existing) {
      return NextResponse.json({ error: "Customer not found" }, { status: 404 });
    }
    if (existing.tenant_id !== tenantId) {
      return NextResponse.json({ error: "Forbidden" }, { status: 403 });
    }

    const updatePayload: Record<string, unknown> = {};
    if (tags !== undefined) updatePayload.tags = tags;
    if (notes !== undefined) updatePayload.notes = notes;
    if (email !== undefined) updatePayload.email = email;
    // Allow other safe fields from rest
    const allowedFields = ["name", "phone", "review_status", "total_spent", "visit_count", "last_visit"];
    for (const field of allowedFields) {
      if (rest[field] !== undefined) updatePayload[field] = rest[field];
    }

    const { data, error } = await supabase
      .from("indiabazar_customers")
      .update(updatePayload)
      .eq("id", id)
      .select()
      .single();

    if (error) return NextResponse.json({ error: error.message }, { status: 400 });

    return NextResponse.json({ data }, { status: 200 });
  } catch (err) {
    console.error("PATCH /customers error:", err);
    return NextResponse.json({ error: "Internal server error" }, { status: 500 });
  }
}

// DELETE /api/indiabazar/customers — hard delete with tenant check
export async function DELETE(req: NextRequest) {
  try {
    const user = await getAuthUser(req);
    if (!user) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

    const tenantId = user.user_metadata?.tenant_id || user.id;
    const { searchParams } = new URL(req.url);
    const id = searchParams.get("id");

    if (!id) return NextResponse.json({ error: "id is required" }, { status: 400 });

    // Verify ownership
    const { data: existing, error: fetchError } = await supabase
      .from("indiabazar_customers")
      .select("id, tenant_id")
      .eq("id", id)
      .single();

    if (fetchError || !existing) {
      return NextResponse.json({ error: "Customer not found" }, { status: 404 });
    }
    if (existing.tenant_id !== tenantId) {
      return NextResponse.json({ error: "Forbidden" }, { status: 403 });
    }

    const { error } = await supabase
      .from("indiabazar_customers")
      .delete()
      .eq("id", id);

    if (error) return NextResponse.json({ error: error.message }, { status: 400 });

    return NextResponse.json({ success: true }, { status: 200 });
  } catch (err) {
    console.error("DELETE /customers error:", err);
    return NextResponse.json({ error: "Internal server error" }, { status: 500 });
  }
}