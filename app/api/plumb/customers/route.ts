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

// GET /api/plumb/customers
export async function GET(request: NextRequest) {
  try {
    const user = await getAuthenticatedUser(request);
    if (!user) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

    const tenantId = await getTenantId(user.id);
    if (!tenantId) return NextResponse.json({ error: "Tenant not found" }, { status: 403 });

    const { searchParams } = new URL(request.url);
    const search = searchParams.get("search");

    let query = supabase
      .from("plumb_customers")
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
    console.error("[GET /api/plumb/customers]", err);
    return NextResponse.json({ error: "Internal server error" }, { status: 500 });
  }
}

// POST /api/plumb/customers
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

    // Upsert by phone
    if (phone) {
      const { data: existing } = await supabase
        .from("plumb_customers")
        .select("id, visit_count")
        .eq("tenant_id", tenantId)
        .eq("phone", phone)
        .single();

      if (existing) {
        const { data, error } = await supabase
          .from("plumb_customers")
          .update({
            name,
            email: email ?? null,
            notes: notes ?? null,
            tags: tags ?? null,
            visit_count: (existing.visit_count ?? 0) + 1,
            last_visit: new Date().toISOString().split("T")[0],
          })
          .eq("id", existing.id)
          .select()
          .single();

        if (error) throw error;
        return NextResponse.json({ data, upserted: true }, { status: 200 });
      }
    }

    const { data, error } = await supabase
      .from("plumb_customers")
      .insert({
        tenant_id: tenantId,
        name,
        phone: phone ?? null,
        email: email ?? null,
        notes: notes ?? null,
        tags: tags ?? null,
        visit_count: 1,
        last_visit: new Date().toISOString().split("T")[0],
      })
      .select()
      .single();

    if (error) throw error;

    return NextResponse.json({ data }, { status: 201 });
  } catch (err) {
    console.error("[POST /api/plumb/customers]", err);
    return NextResponse.json({ error: "Internal server error" }, { status: 500 });
  }
}

// PATCH /api/plumb/customers
export async function PATCH(request: NextRequest) {
  try {
    const user = await getAuthenticatedUser(request);
    if (!user) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

    const tenantId = await getTenantId(user.id);
    if (!tenantId) return NextResponse.json({ error: "Tenant not found" }, { status: 403 });

    const body = await request.json();
    const { id, tags, notes, email } = body;

    if (!id) return NextResponse.json({ error: "id is required" }, { status: 400 });

    // Verify ownership
    const { data: existing } = await supabase
      .from("plumb_customers")
      .select("id")
      .eq("id", id)
      .eq("tenant_id", tenantId)
      .single();

    if (!existing) {
      return NextResponse.json({ error: "Customer not found or access denied" }, { status: 404 });
    }

    const updates: Record<string, unknown> = {};
    if (tags !== undefined) updates.tags = tags;
    if (notes !== undefined) updates.notes = notes;
    if (email !== undefined) updates.email = email;

    const { data, error } = await supabase
      .from("plumb_customers")
      .update(updates)
      .eq("id", id)
      .eq("tenant_id", tenantId)
      .select()
      .single();

    if (error) throw error;

    return NextResponse.json({ data }, { status: 200 });
  } catch (err) {
    console.error("[PATCH /api/plumb/customers]", err);
    return NextResponse.json({ error: "Internal server error" }, { status: 500 });
  }
}

// DELETE /api/plumb/customers
export async function DELETE(request: NextRequest) {
  try {
    const user = await getAuthenticatedUser(request);
    if (!user) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

    const tenantId = await getTenantId(user.id);
    if (!tenantId) return NextResponse.json({ error: "Tenant not found" }, { status: 403 });

    const { searchParams } = new URL(request.url);
    const id = searchParams.get("id");

    if (!id) return NextResponse.json({ error: "id is required" }, { status: 400 });

    // Verify ownership (hard delete requires tenant check)
    const { data: existing } = await supabase
      .from("plumb_customers")
      .select("id")
      .eq("id", id)
      .eq("tenant_id", tenantId)
      .single();

    if (!existing) {
      return NextResponse.json({ error: "Customer not found or access denied" }, { status: 404 });
    }

    const { error } = await supabase
      .from("plumb_customers")
      .delete()
      .eq("id", id)
      .eq("tenant_id", tenantId);

    if (error) throw error;

    return NextResponse.json({ success: true }, { status: 200 });
  } catch (err) {
    console.error("[DELETE /api/plumb/customers]", err);
    return NextResponse.json({ error: "Internal server error" }, { status: 500 });
  }
}