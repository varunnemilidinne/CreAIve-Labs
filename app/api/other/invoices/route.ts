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

interface LineItem {
  description: string;
  quantity: number;
  unit_price: number;
  total?: number;
}

// GET /api/other/invoices
export async function GET(request: NextRequest) {
  try {
    const user = await getAuthenticatedUser(request);
    if (!user) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

    const tenantId = await getTenantId(user.id);
    if (!tenantId) return NextResponse.json({ error: "Tenant not found" }, { status: 403 });

    const { searchParams } = new URL(request.url);
    const status = searchParams.get("status");

    let query = supabase
      .from("other_invoices")
      .select("*")
      .eq("tenant_id", tenantId)
      .order("created_at", { ascending: false });

    if (status) query = query.eq("status", status);

    const { data, error } = await query;
    if (error) throw error;

    return NextResponse.json({ data }, { status: 200 });
  } catch (err) {
    console.error("[GET /api/other/invoices]", err);
    return NextResponse.json({ error: "Internal server error" }, { status: 500 });
  }
}

// POST /api/other/invoices
export async function POST(request: NextRequest) {
  try {
    const user = await getAuthenticatedUser(request);
    if (!user) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

    const tenantId = await getTenantId(user.id);
    if (!tenantId) return NextResponse.json({ error: "Tenant not found" }, { status: 403 });

    const body = await request.json();
    const {
      appointment_id,
      client_name,
      client_phone,
      client_email,
      line_items = [],
      subtotal = 0,
      tax_rate = 0,
      total = 0,
      status = "draft",
      due_date,
      notes,
    } = body;

    if (!client_name) {
      return NextResponse.json({ error: "client_name is required" }, { status: 400 });
    }

    let stripePaymentLink: string | null = null;
    let stripeSessionId: string | null = null;

    // Create Stripe Checkout session if configured
    if (process.env.STRIPE_SECRET_KEY && total > 0) {
      try {
        const Stripe = (await import("stripe")).default;
        const stripe = new Stripe(process.env.STRIPE_SECRET_KEY, {
          apiVersion: "2024-06-20" as any,
        });

        const stripeLineItems = (line_items as LineItem[]).length > 0
          ? (line_items as LineItem[]).map((item) => ({
              price_data: {
                currency: "usd",
                product_data: { name: item.description || "Service" },
                unit_amount: Math.round((item.unit_price || 0) * 100),
              },
              quantity: item.quantity || 1,
            }))
          : [
              {
                price_data: {
                  currency: "usd",
                  product_data: { name: "Invoice Payment" },
                  unit_amount: Math.round(total * 100),
                },
                quantity: 1,
              },
            ];

        const session = await stripe.checkout.sessions.create({
          mode: "payment",
          line_items: stripeLineItems,
          customer_email: client_email || undefined,
          metadata: { tenant_id: tenantId, client_name },
          success_url: `${process.env.NEXT_PUBLIC_APP_URL || "https://localhost:3000"}/dashboard/invoices?payment=success`,
          cancel_url: `${process.env.NEXT_PUBLIC_APP_URL || "https://localhost:3000"}/dashboard/invoices?payment=cancelled`,
        });

        stripePaymentLink = session.url;
        stripeSessionId = session.id;
      } catch (stripeErr) {
        console.error("[Stripe] Failed to create session:", stripeErr);
        // Non-fatal: continue without Stripe
      }
    }

    // Insert invoice
    const { data, error } = await supabase
      .from("other_invoices")
      .insert({
        tenant_id: tenantId,
        user_id: user.id,
        appointment_id: appointment_id || null,
        client_name,
        client_phone: client_phone || null,
        client_email: client_email || null,
        line_items,
        subtotal,
        tax_rate,
        total,
        status,
        stripe_payment_link: stripePaymentLink,
        stripe_session_id: stripeSessionId,
        due_date: due_date || null,
        notes: notes || null,
      })
      .select()
      .single();

    if (error) throw error;

    // Send SMS via Twilio if configured
    if (
      process.env.TWILIO_ACCOUNT_SID &&
      process.env.TWILIO_AUTH_TOKEN &&
      process.env.TWILIO_PHONE_NUMBER &&
      client_phone
    ) {
      try {
        const twilio = (await import("twilio")).default;
        const twilioClient = twilio(
          process.env.TWILIO_ACCOUNT_SID,
          process.env.TWILIO_AUTH_TOKEN
        );

        const smsBody = stripePaymentLink
          ? `Hi ${client_name}, your invoice for $${total.toFixed(2)} is ready. Pay here: ${stripePaymentLink}`
          : `Hi ${client_name}, your invoice for $${total.toFixed(2)} has been created. Thank you!`;

        await twilioClient.messages.create({
          body: smsBody,
          from: process.env.TWILIO_PHONE_NUMBER,
          to: client_phone,
        });
      } catch (twilioErr) {
        console.error("[Twilio] Failed to send SMS:", twilioErr);
        // Non-fatal: continue without SMS
      }
    }

    return NextResponse.json(
      { data, payment_url: stripePaymentLink },
      { status: 201 }
    );
  } catch (err) {
    console.error("[POST /api/other/invoices]", err);
    return NextResponse.json({ error: "Internal server error" }, { status: 500 });
  }
}

// PATCH /api/other/invoices
export async function PATCH(request: NextRequest) {
  try {
    const user = await getAuthenticatedUser(request);
    if (!user) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

    const tenantId = await getTenantId(user.id);
    if (!tenantId) return NextResponse.json({ error: "Tenant not found" }, { status: 403 });

    const body = await request.json();
    const { id, status, ...rest } = body;

    if (!id) return NextResponse.json({ error: "id is required" }, { status: 400 });

    // Verify ownership
    const { data: existing, error: fetchError } = await supabase
      .from("other_invoices")
      .select("id, tenant_id, status")
      .eq("id", id)
      .eq("tenant_id", tenantId)
      .single();

    if (fetchError || !existing) {
      return NextResponse.json({ error: "Invoice not found" }, { status: 404 });
    }

    const updatePayload: Record<string, unknown> = { ...rest };
    if (status) updatePayload.status = status;

    // Set paid_at when marking as paid
    if (status === "paid" && existing.status !== "paid") {
      updatePayload.paid_at = new Date().toISOString();
    }

    const { data, error } = await supabase
      .from("other_invoices")
      .update(updatePayload)
      .eq("id", id)
      .eq("tenant_id", tenantId)
      .select()
      .single();

    if (error) throw error;

    return NextResponse.json({ data }, { status: 200 });
  } catch (err) {
    console.error("[PATCH /api/other/invoices]", err);
    return NextResponse.json({ error: "Internal server error" }, { status: 500 });
  }
}

// DELETE /api/other/invoices — only draft invoices
export async function DELETE(request: NextRequest) {
  try {
    const user = await getAuthenticatedUser(request);
    if (!user) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

    const tenantId = await getTenantId(user.id);
    if (!tenantId) return NextResponse.json({ error: "Tenant not found" }, { status: 403 });

    const { searchParams } = new URL(request.url);
    const id = searchParams.get("id");

    if (!id) return NextResponse.json({ error: "id is required" }, { status: 400 });

    // Verify ownership and draft status
    const { data: existing, error: fetchError } = await supabase
      .from("other_invoices")
      .select("id, tenant_id, status")
      .eq("id", id)
      .eq("tenant_id", tenantId)
      .single();

    if (fetchError || !existing) {
      return NextResponse.json({ error: "Invoice not found" }, { status: 404 });
    }

    if (existing.status !== "draft") {
      return NextResponse.json(
        { error: "Only draft invoices can be deleted" },
        { status: 400 }
      );
    }

    const { error } = await supabase
      .from("other_invoices")
      .delete()
      .eq("id", id)
      .eq("tenant_id", tenantId);

    if (error) throw error;

    return NextResponse.json({ success: true }, { status: 200 });
  } catch (err) {
    console.error("[DELETE /api/other/invoices]", err);
    return NextResponse.json({ error: "Internal server error" }, { status: 500 });
  }
}