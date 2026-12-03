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

// GET /api/r22/invoices?status=draft
export async function GET(request: NextRequest) {
  try {
    const user = await getAuthenticatedUser(request);
    if (!user) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

    const tenantId = await getTenantId(user.id);
    if (!tenantId) return NextResponse.json({ error: "Tenant not found" }, { status: 403 });

    const { searchParams } = new URL(request.url);
    const status = searchParams.get("status");

    let query = supabase
      .from("r22_invoices")
      .select("*")
      .eq("tenant_id", tenantId)
      .order("created_at", { ascending: false });

    if (status) query = query.eq("status", status);

    const { data, error } = await query;
    if (error) throw error;

    return NextResponse.json({ data }, { status: 200 });
  } catch (err) {
    console.error("GET /api/r22/invoices error:", err);
    return NextResponse.json({ error: "Internal server error" }, { status: 500 });
  }
}

// POST /api/r22/invoices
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

    let stripe_payment_link: string | null = null;
    let stripe_session_id: string | null = null;

    // Create Stripe Checkout session if STRIPE_SECRET_KEY is set
    if (process.env.STRIPE_SECRET_KEY && total > 0) {
      try {
        const Stripe = (await import("stripe")).default;
        const stripe = new Stripe(process.env.STRIPE_SECRET_KEY, {
          apiVersion: "2024-04-10" as any,
        });

        const stripeLineItems = line_items.length > 0
          ? line_items.map((item: { description: string; quantity: number; unit_price: number }) => ({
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
          success_url: `${process.env.NEXT_PUBLIC_APP_URL || "https://example.com"}/invoices/success?session_id={CHECKOUT_SESSION_ID}`,
          cancel_url: `${process.env.NEXT_PUBLIC_APP_URL || "https://example.com"}/invoices/cancelled`,
          metadata: {
            tenant_id: tenantId,
            client_name,
          },
        });

        stripe_payment_link = session.url;
        stripe_session_id = session.id;
      } catch (stripeErr) {
        console.error("Stripe session creation failed:", stripeErr);
        // Continue without Stripe — non-fatal
      }
    }

    // Insert invoice
    const { data: invoice, error: invoiceError } = await supabase
      .from("r22_invoices")
      .insert({
        tenant_id: tenantId,
        user_id: user.id,
        appointment_id: appointment_id || null,
        client_name,
        client_phone,
        client_email,
        line_items,
        subtotal,
        tax_rate,
        total,
        status,
        stripe_payment_link,
        stripe_session_id,
        due_date,
        notes,
      })
      .select()
      .single();

    if (invoiceError) throw invoiceError;

    // Send SMS via Twilio if configured
    if (
      process.env.TWILIO_ACCOUNT_SID &&
      process.env.TWILIO_AUTH_TOKEN &&
      process.env.TWILIO_PHONE_NUMBER &&
      client_phone &&
      stripe_payment_link
    ) {
      try {
        const twilio = (await import("twilio")).default;
        const twilioClient = twilio(
          process.env.TWILIO_ACCOUNT_SID,
          process.env.TWILIO_AUTH_TOKEN
        );

        await twilioClient.messages.create({
          body: `Hi ${client_name}, your invoice for $${total.toFixed(2)} is ready. Pay securely here: ${stripe_payment_link}`,
          from: process.env.TWILIO_PHONE_NUMBER,
          to: client_phone,
        });
      } catch (smsErr) {
        console.error("Twilio SMS failed:", smsErr);
        // Continue without SMS — non-fatal
      }
    }

    return NextResponse.json(
      {
        data: invoice,
        payment_url: stripe_payment_link,
      },
      { status: 201 }
    );
  } catch (err) {
    console.error("POST /api/r22/invoices error:", err);
    return NextResponse.json({ error: "Internal server error" }, { status: 500 });
  }
}

// PATCH /api/r22/invoices
export async function PATCH(request: NextRequest) {
  try {
    const user = await getAuthenticatedUser(request);
    if (!user) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

    const tenantId = await getTenantId(user.id);
    if (!tenantId) return NextResponse.json({ error: "Tenant not found" }, { status: 403 });

    const body = await request.json();
    const { id, status, ...otherUpdates } = body;

    if (!id) return NextResponse.json({ error: "id is required" }, { status: 400 });

    // Verify ownership
    const { data: existing, error: fetchError } = await supabase
      .from("r22_invoices")
      .select("id, status")
      .eq("id", id)
      .eq("tenant_id", tenantId)
      .single();

    if (fetchError || !existing) {
      return NextResponse.json({ error: "Invoice not found or access denied" }, { status: 404 });
    }

    const updatePayload: Record<string, unknown> = { ...otherUpdates };
    if (status) updatePayload.status = status;

    // Set paid_at when status transitions to paid
    if (status === "paid" && existing.status !== "paid") {
      updatePayload.paid_at = new Date().toISOString();
    }

    const { data: updated, error: updateError } = await supabase
      .from("r22_invoices")
      .update(updatePayload)
      .eq("id", id)
      .eq("tenant_id", tenantId)
      .select()
      .single();

    if (updateError) throw updateError;

    return NextResponse.json({ data: updated }, { status: 200 });
  } catch (err) {
    console.error("PATCH /api/r22/invoices error:", err);
    return NextResponse.json({ error: "Internal server error" }, { status: 500 });
  }
}

// DELETE /api/r22/invoices — draft invoices only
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
      .from("r22_invoices")
      .select("id, status")
      .eq("id", id)
      .eq("tenant_id", tenantId)
      .single();

    if (fetchError || !existing) {
      return NextResponse.json({ error: "Invoice not found or access denied" }, { status: 404 });
    }

    if (existing.status !== "draft") {
      return NextResponse.json(
        { error: "Only draft invoices can be deleted" },
        { status: 400 }
      );
    }

    const { error } = await supabase
      .from("r22_invoices")
      .delete()
      .eq("id", id)
      .eq("tenant_id", tenantId);

    if (error) throw error;

    return NextResponse.json({ message: "Invoice deleted successfully" }, { status: 200 });
  } catch (err) {
    console.error("DELETE /api/r22/invoices error:", err);
    return NextResponse.json({ error: "Internal server error" }, { status: 500 });
  }
}