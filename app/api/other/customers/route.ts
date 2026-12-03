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

// GET /api/other/customers
export async function GET(request: NextRequest) {
  try {
    const user = await getAuthenticatedUser(request);
    if (!user) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

    const tenantId = await getTenantId(user.id);
    if (!tenantId) return NextResponse.json({ error: "Tenant not found" }, { status: 403 });

    const { searchParams } = new URL(request.url);
    const search = searchParams.get("search");

    let query = supabase
      .from("other_customers")
      .select("*")
      .eq("tenant_id", tenantId)
      .order("created_at", { ascending: false });

    if (search) {
      query = query.or(`name.ilike.%${search}%,phone.ilike.%${search}%`);
    }

    const { data, error } = await query;
    if (error) throw error;

    return NextResponse.json({ data }, { status: 200 });
  } catch (err) {
    console.error("[GET /api/other/customers]", err);
    return NextResponse.json({ error: "Internal server error" }, { status: 500 });
  }
}

// POST /api/other/customers — upsert by phone
export async function POST(request: NextRequest) {
  try {
    const user = await getAuthenticatedUser(request);
    if (!user) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

    const tenantId = await getTenantId(user.id);
    if (!tenantId) return NextResponse.json({ error: "Tenant not found" }, { status: 403 });

    const body = await request.json();
    const { name, phone, email, notes, tags } = body;

    if (!name) {
      return NextResponse.json({ error: "name is required" }, { status: 400 });
    }

    // Upsert by phone if provided
    if (phone) {
      const { data: existing } = await supabase
        .from("other_customers")
        .select("id, visit_count")
        .eq("tenant_id", tenantId)
        .eq("phone", phone)
        .maybeSingle();

      if (existing) {
        const { data, error } = await supabase
          .from("other_customers")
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

        if (error) throw error;
        return NextResponse.json({ data, upserted: true }, { status: 200 });
      }
    }

    // New customer
    const { data, error } = await supabase
      .from("other_customers")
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

    if (error) throw error;

    return NextResponse.json({ data, upserted: false }, { status: 201 });
  } catch (err) {
    console.error("[POST /api/other/customers]", err);
    return NextResponse.json({ error: "Internal server error" }, { status: 500 });
  }
}

// PATCH /api/other/customers
export async function PATCH(request: NextRequest) {
  try {
    const user = await getAuthenticatedUser(request);
    if (!user) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

    const tenantId = await getTenantId(user.id);
    if (!tenantId) return NextResponse.json({ error: "Tenant not found" }, { status: 403 });

    const body = await request.json();
    const { id, tags, notes, email, ...rest } = body;

    if (!id) return NextResponse.json({ error: "id is required" }, { status: 400 });

    // Verify ownership
    const { data: existing, error: fetchError } = await supabase
      .from("other_customers")
      .select("id, tenant_id")
      .eq("id", id)
      .eq("tenant_id", tenantId)
      .single();

    if (fetchError || !existing) {
      return NextResponse.json({ error: "Customer not found" }, { status: 404 });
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
      .from("other_customers")
      .update(updatePayload)
      .eq("id", id)
      .eq("tenant_id", tenantId)
      .select()
      .single();

    if (error) throw error;

    return NextResponse.json({ data }, { status: 200 });
  } catch (err) {
    console.error("[PATCH /api/other/customers]", err);
    return NextResponse.json({ error: "Internal server error" }, { status: 500 });
  }
}

// DELETE /api/other/customers — hard delete
export async function DELETE(request: NextRequest) {
  try {
    const user = await getAuthenticatedUser(request);
    if (!user) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

    const tenantId = await getTenantId(user.id);
    if (!tenantId) return NextResponse.json({ error: "Tenant not found" }, { status: 403 });

    const { searchParams } = new URL(request.url);
    const id = searchParams.get("id");

    if (!id) return NextResponse.json({ error: "id is required" }, { status: 400 });

    // Verify ownership before hard delete
    const { data: existing, error: fetchError } = await supabase
      .from("other_customers")
      .select("id, tenant_id")
      .eq("id", id)
      .eq("tenant_id", tenantId)
      .single();

    if (fetchError || !existing) {
      return NextResponse.json({ error: "Customer not found" }, { status: 404 });
    }

    const { error } = await supabase
      .from("other_customers")
      .delete()
      .eq("id", id)
      .eq("tenant_id", tenantId);

    if (error) throw error;

    return NextResponse.json({ success: true }, { status: 200 });
  } catch (err) {
    console.error("[DELETE /api/other/customers]", err);
    return NextResponse.json({ error: "Internal server error" }, { status: 500 });
  }
}