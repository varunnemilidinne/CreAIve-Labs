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

// GET /api/plumb/appointments
export async function GET(request: NextRequest) {
  try {
    const user = await getAuthenticatedUser(request);
    if (!user) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

    const tenantId = await getTenantId(user.id);
    if (!tenantId) return NextResponse.json({ error: "Tenant not found" }, { status: 403 });

    const { searchParams } = new URL(request.url);
    const status = searchParams.get("status");
    const date = searchParams.get("date");

    let query = supabase
      .from("plumb_appointments")
      .select("*")
      .eq("tenant_id", tenantId)
      .is("deleted_at", null)
      .order("scheduled_date", { ascending: true });

    if (status) query = query.eq("status", status);
    if (date) query = query.eq("scheduled_date", date);

    const { data, error } = await query;
    if (error) throw error;

    return NextResponse.json({ data }, { status: 200 });
  } catch (err) {
    console.error("[GET /api/plumb/appointments]", err);
    return NextResponse.json({ error: "Internal server error" }, { status: 500 });
  }
}

// POST /api/plumb/appointments
export async function POST(request: NextRequest) {
  try {
    const user = await getAuthenticatedUser(request);
    if (!user) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

    const tenantId = await getTenantId(user.id);
    if (!tenantId) return NextResponse.json({ error: "Tenant not found" }, { status: 403 });

    const body = await request.json();

    const {
      customer_name,
      customer_phone,
      customer_email,
      service_type,
      status = "scheduled",
      scheduled_date,
      scheduled_time,
      duration_minutes,
      price,
      address,
      notes,
    } = body;

    if (!customer_name) {
      return NextResponse.json({ error: "customer_name is required" }, { status: 400 });
    }

    // Upsert customer by phone
    if (customer_phone) {
      const { data: existingCustomer } = await supabase
        .from("plumb_customers")
        .select("id, visit_count")
        .eq("tenant_id", tenantId)
        .eq("phone", customer_phone)
        .single();

      if (existingCustomer) {
        await supabase
          .from("plumb_customers")
          .update({
            visit_count: (existingCustomer.visit_count ?? 0) + 1,
            last_visit: scheduled_date ?? new Date().toISOString().split("T")[0],
            name: customer_name,
            email: customer_email ?? undefined,
          })
          .eq("id", existingCustomer.id);
      } else {
        await supabase.from("plumb_customers").insert({
          tenant_id: tenantId,
          name: customer_name,
          phone: customer_phone,
          email: customer_email ?? null,
          visit_count: 1,
          last_visit: scheduled_date ?? new Date().toISOString().split("T")[0],
        });
      }
    }

    const { data, error } = await supabase
      .from("plumb_appointments")
      .insert({
        tenant_id: tenantId,
        user_id: user.id,
        customer_name,
        customer_phone: customer_phone ?? null,
        customer_email: customer_email ?? null,
        service_type: service_type ?? null,
        status,
        scheduled_date: scheduled_date ?? null,
        scheduled_time: scheduled_time ?? null,
        duration_minutes: duration_minutes ?? null,
        price: price ?? null,
        address: address ?? null,
        notes: notes ?? null,
      })
      .select()
      .single();

    if (error) throw error;

    return NextResponse.json({ data }, { status: 201 });
  } catch (err) {
    console.error("[POST /api/plumb/appointments]", err);
    return NextResponse.json({ error: "Internal server error" }, { status: 500 });
  }
}

// PATCH /api/plumb/appointments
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
      .from("plumb_appointments")
      .select("id, status, customer_name, customer_phone, customer_email, price, appointment_id")
      .eq("id", id)
      .eq("tenant_id", tenantId)
      .is("deleted_at", null)
      .single();

    if (!existing) {
      return NextResponse.json({ error: "Appointment not found or access denied" }, { status: 404 });
    }

    const { data, error } = await supabase
      .from("plumb_appointments")
      .update(updates)
      .eq("id", id)
      .eq("tenant_id", tenantId)
      .select()
      .single();

    if (error) throw error;

    // Auto-create draft invoice on status=completed
    if (updates.status === "completed" && existing.status !== "completed") {
      const { data: apptData } = await supabase
        .from("plumb_appointments")
        .select("*")
        .eq("id", id)
        .single();

      const appt = apptData ?? data;

      const lineItems = appt?.service_type
        ? [{ description: appt.service_type, quantity: 1, unit_price: appt.price ?? 0, total: appt.price ?? 0 }]
        : [];

      const subtotal = appt?.price ?? 0;

      await supabase.from("plumb_invoices").insert({
        tenant_id: tenantId,
        user_id: user.id,
        appointment_id: id,
        client_name: appt?.customer_name ?? "",
        client_phone: appt?.customer_phone ?? null,
        client_email: appt?.customer_email ?? null,
        line_items: lineItems,
        subtotal,
        tax_rate: 0,
        total: subtotal,
        status: "draft",
      });

      await supabase
        .from("plumb_appointments")
        .update({ invoice_created: true })
        .eq("id", id);
    }

    return NextResponse.json({ data }, { status: 200 });
  } catch (err) {
    console.error("[PATCH /api/plumb/appointments]", err);
    return NextResponse.json({ error: "Internal server error" }, { status: 500 });
  }
}

// DELETE /api/plumb/appointments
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
      .from("plumb_appointments")
      .select("id")
      .eq("id", id)
      .eq("tenant_id", tenantId)
      .is("deleted_at", null)
      .single();

    if (!existing) {
      return NextResponse.json({ error: "Appointment not found or access denied" }, { status: 404 });
    }

    const { error } = await supabase
      .from("plumb_appointments")
      .update({ deleted_at: new Date().toISOString() })
      .eq("id", id)
      .eq("tenant_id", tenantId);

    if (error) throw error;

    return NextResponse.json({ success: true }, { status: 200 });
  } catch (err) {
    console.error("[DELETE /api/plumb/appointments]", err);
    return NextResponse.json({ error: "Internal server error" }, { status: 500 });
  }
}