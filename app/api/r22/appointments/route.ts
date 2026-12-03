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

// GET /api/r22/appointments?status=scheduled&date=2024-01-15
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
      .from("r22_appointments")
      .select("*")
      .eq("tenant_id", tenantId)
      .is("deleted_at", null)
      .order("scheduled_date", { ascending: true })
      .order("scheduled_time", { ascending: true });

    if (status) query = query.eq("status", status);
    if (date) query = query.eq("scheduled_date", date);

    const { data, error } = await query;
    if (error) throw error;

    return NextResponse.json({ data }, { status: 200 });
  } catch (err) {
    console.error("GET /api/r22/appointments error:", err);
    return NextResponse.json({ error: "Internal server error" }, { status: 500 });
  }
}

// POST /api/r22/appointments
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

    // Insert appointment
    const { data: appointment, error: appointmentError } = await supabase
      .from("r22_appointments")
      .insert({
        user_id: user.id,
        tenant_id: tenantId,
        customer_name,
        customer_phone,
        customer_email,
        service_type,
        status,
        scheduled_date,
        scheduled_time,
        duration_minutes,
        price,
        address,
        notes,
      })
      .select()
      .single();

    if (appointmentError) throw appointmentError;

    // Upsert customer by phone
    if (customer_phone) {
      const { data: existingCustomer } = await supabase
        .from("r22_customers")
        .select("id, visit_count, total_spent")
        .eq("tenant_id", tenantId)
        .eq("phone", customer_phone)
        .single();

      if (existingCustomer) {
        await supabase
          .from("r22_customers")
          .update({
            visit_count: (existingCustomer.visit_count || 0) + 1,
            last_visit: scheduled_date || new Date().toISOString().split("T")[0],
            name: customer_name,
            email: customer_email || undefined,
          })
          .eq("id", existingCustomer.id);
      } else {
        await supabase
          .from("r22_customers")
          .insert({
            tenant_id: tenantId,
            name: customer_name,
            phone: customer_phone,
            email: customer_email,
            visit_count: 1,
            last_visit: scheduled_date || new Date().toISOString().split("T")[0],
          });
      }
    }

    return NextResponse.json({ data: appointment }, { status: 201 });
  } catch (err) {
    console.error("POST /api/r22/appointments error:", err);
    return NextResponse.json({ error: "Internal server error" }, { status: 500 });
  }
}

// PATCH /api/r22/appointments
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
    const { data: existing, error: fetchError } = await supabase
      .from("r22_appointments")
      .select("id, tenant_id, status, client_name, client_phone, client_email, price, appointment_id, invoice_created")
      .eq("id", id)
      .eq("tenant_id", tenantId)
      .is("deleted_at", null)
      .single();

    if (fetchError || !existing) {
      return NextResponse.json({ error: "Appointment not found or access denied" }, { status: 404 });
    }

    const { data: updated, error: updateError } = await supabase
      .from("r22_appointments")
      .update(updates)
      .eq("id", id)
      .eq("tenant_id", tenantId)
      .select()
      .single();

    if (updateError) throw updateError;

    // Auto-create draft invoice on completion
    if (updates.status === "completed" && !existing.invoice_created) {
      const appointmentData = updated as any;
      const lineItems = appointmentData.service_type
        ? [{ description: appointmentData.service_type, quantity: 1, unit_price: appointmentData.price || 0, total: appointmentData.price || 0 }]
        : [];

      const subtotal = lineItems.reduce((sum: number, item: any) => sum + (item.total || 0), 0);

      const { error: invoiceError } = await supabase
        .from("r22_invoices")
        .insert({
          tenant_id: tenantId,
          user_id: user.id,
          appointment_id: id,
          client_name: appointmentData.customer_name,
          client_phone: appointmentData.customer_phone,
          client_email: appointmentData.customer_email,
          line_items: lineItems,
          subtotal,
          total: subtotal,
          status: "draft",
        });

      if (!invoiceError) {
        await supabase
          .from("r22_appointments")
          .update({ invoice_created: true })
          .eq("id", id);
      }
    }

    return NextResponse.json({ data: updated }, { status: 200 });
  } catch (err) {
    console.error("PATCH /api/r22/appointments error:", err);
    return NextResponse.json({ error: "Internal server error" }, { status: 500 });
  }
}

// DELETE /api/r22/appointments — soft delete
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
    const { data: existing, error: fetchError } = await supabase
      .from("r22_appointments")
      .select("id")
      .eq("id", id)
      .eq("tenant_id", tenantId)
      .is("deleted_at", null)
      .single();

    if (fetchError || !existing) {
      return NextResponse.json({ error: "Appointment not found or access denied" }, { status: 404 });
    }

    const { error } = await supabase
      .from("r22_appointments")
      .update({ deleted_at: new Date().toISOString() })
      .eq("id", id)
      .eq("tenant_id", tenantId);

    if (error) throw error;

    return NextResponse.json({ message: "Appointment deleted successfully" }, { status: 200 });
  } catch (err) {
    console.error("DELETE /api/r22/appointments error:", err);
    return NextResponse.json({ error: "Internal server error" }, { status: 500 });
  }
}