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

// GET /api/indiabazar/appointments
export async function GET(req: NextRequest) {
  try {
    const user = await getAuthUser(req);
    if (!user) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

    const { searchParams } = new URL(req.url);
    const status = searchParams.get("status");
    const date = searchParams.get("date");
    const tenantId = user.user_metadata?.tenant_id || user.id;

    let query = supabase
      .from("indiabazar_appointments")
      .select("*")
      .eq("tenant_id", tenantId)
      .is("deleted_at", null)
      .order("scheduled_date", { ascending: true });

    if (status) query = query.eq("status", status);
    if (date) query = query.eq("scheduled_date", date);

    const { data, error } = await query;
    if (error) return NextResponse.json({ error: error.message }, { status: 400 });

    return NextResponse.json({ data }, { status: 200 });
  } catch (err) {
    console.error("GET /appointments error:", err);
    return NextResponse.json({ error: "Internal server error" }, { status: 500 });
  }
}

// POST /api/indiabazar/appointments
export async function POST(req: NextRequest) {
  try {
    const user = await getAuthUser(req);
    if (!user) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

    const tenantId = user.user_metadata?.tenant_id || user.id;
    const body = await req.json();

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

    // Upsert customer record by phone
    if (customer_phone) {
      const { data: existingCustomer } = await supabase
        .from("indiabazar_customers")
        .select("id, visit_count")
        .eq("tenant_id", tenantId)
        .eq("phone", customer_phone)
        .single();

      if (existingCustomer) {
        await supabase
          .from("indiabazar_customers")
          .update({
            visit_count: (existingCustomer.visit_count || 0) + 1,
            last_visit: scheduled_date || new Date().toISOString().split("T")[0],
            name: customer_name,
            email: customer_email || undefined,
          })
          .eq("id", existingCustomer.id);
      } else {
        await supabase.from("indiabazar_customers").insert({
          tenant_id: tenantId,
          name: customer_name,
          phone: customer_phone,
          email: customer_email || null,
          visit_count: 1,
          last_visit: scheduled_date || new Date().toISOString().split("T")[0],
        });
      }
    }

    const { data, error } = await supabase
      .from("indiabazar_appointments")
      .insert({
        tenant_id: tenantId,
        user_id: user.id,
        customer_name,
        customer_phone: customer_phone || null,
        customer_email: customer_email || null,
        service_type: service_type || null,
        status,
        scheduled_date: scheduled_date || null,
        scheduled_time: scheduled_time || null,
        duration_minutes: duration_minutes || null,
        price: price || null,
        address: address || null,
        notes: notes || null,
      })
      .select()
      .single();

    if (error) return NextResponse.json({ error: error.message }, { status: 400 });

    return NextResponse.json({ data }, { status: 201 });
  } catch (err) {
    console.error("POST /appointments error:", err);
    return NextResponse.json({ error: "Internal server error" }, { status: 500 });
  }
}

// PATCH /api/indiabazar/appointments
export async function PATCH(req: NextRequest) {
  try {
    const user = await getAuthUser(req);
    if (!user) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

    const tenantId = user.user_metadata?.tenant_id || user.id;
    const body = await req.json();
    const { id, ...updates } = body;

    if (!id) return NextResponse.json({ error: "id is required" }, { status: 400 });

    // Verify ownership
    const { data: existing, error: fetchError } = await supabase
      .from("indiabazar_appointments")
      .select("id, tenant_id, status, invoice_created, client_name, client_phone, client_email, price, service_type")
      .eq("id", id)
      .single();

    if (fetchError || !existing) {
      return NextResponse.json({ error: "Appointment not found" }, { status: 404 });
    }
    if (existing.tenant_id !== tenantId) {
      return NextResponse.json({ error: "Forbidden" }, { status: 403 });
    }

    const { data, error } = await supabase
      .from("indiabazar_appointments")
      .update(updates)
      .eq("id", id)
      .select()
      .single();

    if (error) return NextResponse.json({ error: error.message }, { status: 400 });

    // Auto-create draft invoice when status changes to completed
    if (updates.status === "completed" && !existing.invoice_created) {
      const appointmentData = data as any;
      const lineItems = [
        {
          description: appointmentData.service_type || "Service",
          quantity: 1,
          unit_price: appointmentData.price || 0,
          total: appointmentData.price || 0,
        },
      ];
      const subtotal = appointmentData.price || 0;

      const { data: invoice, error: invoiceError } = await supabase
        .from("indiabazar_invoices")
        .insert({
          tenant_id: tenantId,
          user_id: user.id,
          appointment_id: id,
          client_name: appointmentData.customer_name,
          client_phone: appointmentData.customer_phone || null,
          client_email: appointmentData.customer_email || null,
          line_items: lineItems,
          subtotal,
          total: subtotal,
          status: "draft",
        })
        .select()
        .single();

      if (!invoiceError) {
        await supabase
          .from("indiabazar_appointments")
          .update({ invoice_created: true })
          .eq("id", id);

        return NextResponse.json({ data, invoice }, { status: 200 });
      }
    }

    return NextResponse.json({ data }, { status: 200 });
  } catch (err) {
    console.error("PATCH /appointments error:", err);
    return NextResponse.json({ error: "Internal server error" }, { status: 500 });
  }
}

// DELETE /api/indiabazar/appointments (soft delete)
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
      .from("indiabazar_appointments")
      .select("id, tenant_id")
      .eq("id", id)
      .single();

    if (fetchError || !existing) {
      return NextResponse.json({ error: "Appointment not found" }, { status: 404 });
    }
    if (existing.tenant_id !== tenantId) {
      return NextResponse.json({ error: "Forbidden" }, { status: 403 });
    }

    const { error } = await supabase
      .from("indiabazar_appointments")
      .update({ deleted_at: new Date().toISOString() })
      .eq("id", id);

    if (error) return NextResponse.json({ error: error.message }, { status: 400 });

    return NextResponse.json({ success: true }, { status: 200 });
  } catch (err) {
    console.error("DELETE /appointments error:", err);
    return NextResponse.json({ error: "Internal server error" }, { status: 500 });
  }
}