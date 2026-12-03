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

// GET /api/indiabazar/invoices
export async function GET(req: NextRequest) {
  try {
    const user = await getAuthUser(req);
    if (!user) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

    const tenantId = user.user_metadata?.tenant_id || user.id;
    const { searchParams } = new URL(req.url);
    const status = searchParams.get("status");

    let query = supabase
      .from("indiabazar_invoices")
      .select("*")
      .eq("tenant_id", tenantId)
      .order("created_at", { ascending: false });

    if (status) query = query.eq("status", status);

    const { data, error } = await query;
    if (error) return NextResponse.json({ error: error.message }, { status: 400 });

    return NextResponse.json({ data }, { status: 200 });
  } catch (err) {
    console.error("GET /invoices error:", err);
    return NextResponse.json({ error: "Internal server error" }, { status: 500 });
  }
}

// POST /api/indiabazar/invoices
export async function POST(req: NextRequest) {
  try {
    const user = await getAuthUser(req);
    if (!user) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

    const tenantId = user.user_metadata?.tenant_id || user.id;
    const body = await req.json();

    const {
      client_name,
      client_phone,
      client_email,
      appointment_id,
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

    // Insert invoice record first
    const { data: invoice, error: insertError } = await supabase
      .from("indiabazar_invoices")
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
        due_date: due_date || null,
        notes: notes || null,
      })
      .select()
      .single();

    if (insertError) {
      return NextResponse.json({ error: insertError.message }, { status: 400 });
    }

    let payment_url: string | null = null;
    let stripe_session_id: string | null = null;

    // Stripe Checkout session (optional)
    if (process.env.STRIPE_SECRET_KEY && total > 0) {
      try {
        const Stripe = (await import("stripe")).default;
        const stripe = new Stripe(process.env.STRIPE_SECRET_KEY, {
          apiVersion: "2024-04-10" as any,
        });

        const stripeLineItems =
          line_items.length > 0
            ? line_items.map((item: any) => ({
                price_data: {
                  currency: "inr",
                  product_data: {
                    name: item.description || "Service",
                  },
                  unit_amount: Math.round((item.unit_price || item.total / (item.quantity || 1)) * 100),
                },
                quantity: item.quantity || 1,
              }))
            : [
                {
                  price_data: {
                    currency: "inr",
                    product_data: { name: "Invoice Total" },
                    unit_amount: Math.round(total * 100),
                  },
                  quantity: 1,
                },
              ];

        const session = await stripe.checkout.sessions.create({
          mode: "payment",
          line_items: stripeLineItems,
          customer_email: client_email || undefined,
          metadata: {
            invoice_id: invoice.id,
            tenant_id: tenantId,
          },
          success_url: `${process.env.NEXT_PUBLIC_APP_URL || "https://app.example.com"}/invoices/${invoice.id}?paid=true`,
          cancel_url: `${process.env.NEXT_PUBLIC_APP_URL || "https://app.example.com"}/invoices/${invoice.id}?cancelled=true`,
        });

        payment_url = session.url;
        stripe_session_id = session.id;

        // Update invoice with Stripe info
        await supabase
          .from("indiabazar_invoices")
          .update({
            stripe_payment_link: payment_url,
            stripe_session_id,
          })
          .eq("id", invoice.id);
      } catch (stripeErr) {
        console.error("Stripe error:", stripeErr);
        // Non-fatal — continue without payment link
      }
    }

    // Twilio SMS (optional)
    if (process.env.TWILIO_ACCOUNT_SID && client_phone) {
      try {
        const twilio = (await import("twilio")).default;
        const client = twilio(
          process.env.TWILIO_ACCOUNT_SID,
          process.env.TWILIO_AUTH_TOKEN
        );

        const smsBody = payment_url
          ? `Hi ${client_name}, your invoice of ₹${total} is ready. Pay here: ${payment_url}`
          : `Hi ${client_name}, your invoice of ₹${total} has been created. Thank you for !`;

        await client.messages.create({
          body: smsBody,
          from: process.env.TWILIO_PHONE_NUMBER!,
          to: client_phone,
        });
      } catch (twilioErr) {
        console.error("Twilio SMS error:", twilioErr);
        // Non-fatal — continue without SMS
      }
    }

    return NextResponse.json(
      { data: { ...invoice, stripe_payment_link: payment_url, stripe_session_id }, payment_url },
      { status: 201 }
    );
  } catch (err) {
    console.error("POST /invoices error:", err);
    return NextResponse.json({ error: "Internal server error" }, { status: 500 });
  }
}

// PATCH /api/indiabazar/invoices
export async function PATCH(req: NextRequest) {
  try {
    const user = await getAuthUser(req);
    if (!user) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

    const tenantId = user.user_metadata?.tenant_id || user.id;
    const body = await req.json();
    const { id, status, ...rest } = body;

    if (!id) return NextResponse.json({ error: "id is required" }, { status: 400 });

    // Verify ownership
    const { data: existing, error: fetchError } = await supabase
      .from("indiabazar_invoices")
      .select("id, tenant_id, status")
      .eq("id", id)
      .single();

    if (fetchError || !existing) {
      return NextResponse.json({ error: "Invoice not found" }, { status: 404 });
    }
    if (existing.tenant_id !== tenantId) {
      return NextResponse.json({ error: "Forbidden" }, { status: 403 });
    }

    const updates: Record<string, unknown> = { ...rest };
    if (status) updates.status = status;

    // Set paid_at when marking as paid
    if (status === "paid" && existing.status !== "paid") {
      updates.paid_at = new Date().toISOString();
    }

    const { data, error } = await supabase
      .from("indiabazar_invoices")
      .update(updates)
      .eq("id", id)
      .select()
      .single();

    if (error) return NextResponse.json({ error: error.message }, { status: 400 });

    return NextResponse.json({ data }, { status: 200 });
  } catch (err) {
    console.error("PATCH /invoices error:", err);
    return NextResponse.json({ error: "Internal server error" }, { status: 500 });
  }
}

// DELETE /api/indiabazar/invoices — draft only
export async function DELETE(req: NextRequest) {
  try {
    const user = await getAuthUser(req);
    if (!user) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

    const tenantId = user.user_metadata?.tenant_id || user.id;
    const { searchParams } = new URL(req.url);
    const id = searchParams.get("id");

    if (!id) return NextResponse.json({ error: "id is required" }, { status: 400 });

    // Verify ownership and draft status
    const { data: existing, error: fetchError } = await supabase
      .from("indiabazar_invoices")
      .select("id, tenant_id, status")
      .eq("id", id)
      .single();

    if (fetchError || !existing) {
      return NextResponse.json({ error: "Invoice not found" }, { status: 404 });
    }
    if (existing.tenant_id !== tenantId) {
      return NextResponse.json({ error: "Forbidden" }, { status: 403 });
    }
    if (existing.status !== "draft") {
      return NextResponse.json(
        { error: "Only draft invoices can be deleted" },
        { status: 400 }
      );
    }

    const { error } = await supabase
      .from("indiabazar_invoices")
      .delete()
      .eq("id", id);

    if (error) return NextResponse.json({ error: error.message }, { status: 400 });

    return NextResponse.json({ success: true }, { status: 200 });
  } catch (err) {
    console.error("DELETE /invoices error:", err);
    return NextResponse.json({ error: "Internal server error" }, { status: 500 });
  }
}