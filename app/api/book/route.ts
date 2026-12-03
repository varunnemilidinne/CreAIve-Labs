import { NextRequest, NextResponse } from "next/server"
import { createClient } from "@supabase/supabase-js"
import { upsertCustomerProfile } from "@/lib/customer-memory"
import twilio from "twilio"

const admin = createClient(
  process.env.NEXT_PUBLIC_SUPABASE_URL || "https://placeholder.supabase.co",
  process.env.SUPABASE_SERVICE_ROLE_KEY || "placeholder-key",
  { auth: { autoRefreshToken: false, persistSession: false } }
)

// GET /api/book?tenantId=xxx — fetch tenant info for public booking page
export async function GET(req: NextRequest) {
  const tenantId = req.nextUrl.searchParams.get("tenantId")
  if (!tenantId) return NextResponse.json({ error: "Missing tenantId" }, { status: 400 })

  const { data, error } = await admin
    .from("tenants")
    .select("id, name, business_type, phone")
    .eq("id", tenantId)
    .single()

  if (error || !data) return NextResponse.json({ error: "Business not found" }, { status: 404 })
  return NextResponse.json(data)
}

// POST /api/book — submit a booking
export async function POST(req: NextRequest) {
  try {
    const body = await req.json()
    const { tenantId, businessType } = body

    if (!tenantId || !businessType) return NextResponse.json({ error: "Missing fields" }, { status: 400 })

    if (businessType === "restaurant") {
      const { customer_name, customer_phone, party_size, date, time, special_requests } = body
      if (!customer_name || !date || !time) return NextResponse.json({ error: "Name, date and time are required" }, { status: 400 })

      const { data, error } = await admin.from("reservations").insert({
        tenant_id: tenantId,
        customer_name,
        customer_phone: customer_phone || null,
        party_size: parseInt(party_size) || 2,
        date,
        time,
        special_requests: special_requests || null,
        status: "pending",
        table_section: "Main Floor",
      }).select().single()

      if (error) throw new Error(error.message)

      if (customer_phone) {
        upsertCustomerProfile(customer_phone, tenantId, "restaurant", {
          name: customer_name,
          pets: [],
          preferences: special_requests || "",
          last_service: `Reservation for ${party_size || 2} — ${date} at ${time}`,
          notes: "",
        }).catch(() => {})
      }

      return NextResponse.json({ success: true, booking: data })
    }

    if (businessType === "grooming") {
      const { customer_name, customer_phone, dog_name, breed, service_type, requested_date, notes } = body
      if (!customer_name || !requested_date || !service_type) return NextResponse.json({ error: "Name, service and date are required" }, { status: 400 })

      const { data, error } = await admin.from("grooming_appointments").insert({
        tenant_id: tenantId,
        customer_name,
        customer_phone: customer_phone || null,
        dog_name: dog_name || null,
        breed: breed || null,
        service_type,
        requested_date,
        notes: notes || null,
        status: "pending",
      }).select().single()

      if (error) throw new Error(error.message)

      if (customer_phone) {
        upsertCustomerProfile(customer_phone, tenantId, "grooming", {
          name: customer_name,
          pets: dog_name ? [{ name: dog_name, breed: breed || "", notes: notes || "" }] : [],
          preferences: "",
          last_service: service_type,
          notes: notes || "",
        }).catch(() => {})
      }

      return NextResponse.json({ success: true, booking: data })
    }

    if (businessType === "landscaping") {
      const { customer_name, customer_phone, service_type, address, requested_date, notes, user_id } = body
      if (!customer_name || !requested_date || !service_type) return NextResponse.json({ error: "Name, service and date are required" }, { status: 400 })

      // Find owner user_id from tenant if not provided
      let ownerId = user_id
      if (!ownerId && tenantId) {
        const { data: prof } = await admin.from("profiles").select("id").eq("tenant_id", tenantId).eq("role", "landscaping").single()
        ownerId = prof?.id ?? null
      }

      const { data, error } = await admin.from("landscaping_projects").insert({
        user_id: ownerId,
        title: `${service_type} — ${customer_name}`,
        client_name: customer_name,
        client_phone: customer_phone || null,
        service_type,
        address: address || null,
        notes: notes || null,
        scheduled_date: requested_date,
        status: "scheduled",
        created_at: new Date().toISOString(),
      }).select().single()

      if (error) throw new Error(error.message)

      // Notify customer
      if (customer_phone && process.env.TWILIO_ACCOUNT_SID) {
        const tw = twilio(process.env.TWILIO_ACCOUNT_SID, process.env.TWILIO_AUTH_TOKEN)
        await tw.messages.create({
          body: `Hi ${customer_name}, your ${service_type} booking for ${requested_date} has been received. We'll confirm shortly!`,
          from: process.env.TWILIO_PHONE_NUMBER!,
          to: customer_phone,
        }).catch(() => {})
      }

      if (customer_phone) {
        upsertCustomerProfile(customer_phone, tenantId, "landscaping", {
          name: customer_name, pets: [], preferences: "", last_service: service_type, notes: notes || "",
        }).catch(() => {})
      }

      return NextResponse.json({ success: true, booking: data })
    }

    if (businessType === "gym") {
      const { customer_name, customer_phone, customer_email, notes } = body
      if (!customer_name) return NextResponse.json({ error: "Name is required" }, { status: 400 })

      const { data: prof } = await admin.from("profiles").select("id").eq("tenant_id", tenantId).single()
      const ownerId = prof?.id ?? null

      const { data, error } = await admin.from("gym_leads").insert({
        tenant_id: tenantId,
        user_id: ownerId,
        name: customer_name,
        phone: customer_phone || "",
        email: customer_email || "",
        source: "website",
        status: "new",
        notes: notes || "",
      }).select().single()

      if (error) throw new Error(error.message)

      if (customer_phone && process.env.TWILIO_ACCOUNT_SID) {
        const tw = twilio(process.env.TWILIO_ACCOUNT_SID, process.env.TWILIO_AUTH_TOKEN)
        await tw.messages.create({
          body: `Hi ${customer_name}, thanks for your interest! We'll be in touch soon to get you started.`,
          from: process.env.TWILIO_PHONE_NUMBER!,
          to: customer_phone,
        }).catch(() => {})
      }

      return NextResponse.json({ success: true, booking: data })
    }

    if (businessType === "photography") {
      const { customer_name, customer_phone, service_type, requested_date, notes } = body
      if (!customer_name || !requested_date) return NextResponse.json({ error: "Name and date are required" }, { status: 400 })

      const { data: prof } = await admin.from("profiles").select("id").eq("tenant_id", tenantId).single()
      const ownerId = prof?.id ?? null

      const { data, error } = await admin.from("photography_appointments").insert({
        tenant_id: tenantId,
        user_id: ownerId,
        customer_name,
        customer_phone: customer_phone || null,
        service_type: service_type || "Portrait Session",
        scheduled_date: requested_date,
        scheduled_time: "10:00",
        notes: notes || null,
        status: "scheduled",
      }).select().single()

      if (error) throw new Error(error.message)

      if (customer_phone && process.env.TWILIO_ACCOUNT_SID) {
        const tw = twilio(process.env.TWILIO_ACCOUNT_SID, process.env.TWILIO_AUTH_TOKEN)
        await tw.messages.create({
          body: `Hi ${customer_name}, your ${service_type || "photography"} booking for ${requested_date} has been received. We'll confirm the details shortly!`,
          from: process.env.TWILIO_PHONE_NUMBER!,
          to: customer_phone,
        }).catch(() => {})
      }

      return NextResponse.json({ success: true, booking: data })
    }

    if (businessType === "spa" || businessType === "medspa") {
      const { customer_name, customer_phone, service_type, requested_date, requested_time, notes } = body
      if (!customer_name || !requested_date) return NextResponse.json({ error: "Name and date are required" }, { status: 400 })

      const { data, error } = await admin.from("spa_appointments").insert({
        tenant_id: tenantId,
        customer_name,
        customer_phone: customer_phone || null,
        service_type: service_type || "Massage",
        requested_date,
        requested_time: requested_time || "10:00",
        notes: notes || "",
        status: "pending",
      }).select().single()

      if (error) throw new Error(error.message)

      if (customer_phone && process.env.TWILIO_ACCOUNT_SID) {
        const tw = twilio(process.env.TWILIO_ACCOUNT_SID, process.env.TWILIO_AUTH_TOKEN)
        await tw.messages.create({
          body: `Hi ${customer_name}, your ${service_type || "appointment"} request for ${requested_date} has been received. We'll confirm shortly!`,
          from: process.env.TWILIO_PHONE_NUMBER!,
          to: customer_phone,
        }).catch(() => {})
      }

      return NextResponse.json({ success: true, booking: data })
    }

    if (businessType === "clinic") {
      const { patient_name, customer_phone, service_type, requested_date, notes } = body
      if (!patient_name || !requested_date) return NextResponse.json({ error: "Name and date are required" }, { status: 400 })

      const { data, error } = await admin.from("clinic_appointments").insert({
        tenant_id: tenantId,
        patient_name,
        patient_phone: customer_phone || null,
        service_type: service_type || "Consultation",
        requested_date,
        notes: notes || "",
        status: "pending",
      }).select().single()

      if (error) throw new Error(error.message)

      if (customer_phone && process.env.TWILIO_ACCOUNT_SID) {
        const tw = twilio(process.env.TWILIO_ACCOUNT_SID, process.env.TWILIO_AUTH_TOKEN)
        await tw.messages.create({
          body: `Hi ${patient_name}, your appointment request for ${requested_date} has been received. We'll confirm the time shortly!`,
          from: process.env.TWILIO_PHONE_NUMBER!,
          to: customer_phone,
        }).catch(() => {})
      }

      return NextResponse.json({ success: true, booking: data })
    }

    if (businessType === "foodtruck") {
      const { customer_name, customer_phone, event_type, requested_date, location, expected_guests, notes } = body
      if (!customer_name || !requested_date) return NextResponse.json({ error: "Name and date are required" }, { status: 400 })

      const { data: prof } = await admin.from("profiles").select("id").eq("tenant_id", tenantId).single()
      const ownerId = prof?.id ?? null

      const { data, error } = await admin.from("foodtruck_appointments").insert({
        tenant_id: tenantId,
        user_id: ownerId,
        customer_name,
        customer_phone: customer_phone || null,
        service_type: event_type || "Catering Event",
        location: location || null,
        scheduled_date: requested_date,
        start_time: "11:00",
        end_time: "14:00",
        expected_guests: parseInt(expected_guests) || 0,
        notes: notes || null,
        status: "pending",
      }).select().single()

      if (error) throw new Error(error.message)

      if (customer_phone && process.env.TWILIO_ACCOUNT_SID) {
        const tw = twilio(process.env.TWILIO_ACCOUNT_SID, process.env.TWILIO_AUTH_TOKEN)
        await tw.messages.create({
          body: `Hi ${customer_name}, your catering inquiry for ${requested_date} has been received. We'll reach out to discuss details!`,
          from: process.env.TWILIO_PHONE_NUMBER!,
          to: customer_phone,
        }).catch(() => {})
      }

      return NextResponse.json({ success: true, booking: data })
    }

    if (businessType === "contractor") {
      const { customer_name, customer_phone, service_type, address, requested_date, notes } = body
      if (!customer_name || !address) return NextResponse.json({ error: "Name and address are required" }, { status: 400 })

      const { data: prof } = await admin.from("profiles").select("id").eq("tenant_id", tenantId).single()
      const ownerId = prof?.id ?? null

      const { data, error } = await admin.from("contractor_jobs").insert({
        user_id: ownerId,
        tenant_id: tenantId,
        title: service_type || "Service Request",
        client_name: customer_name,
        client_phone: customer_phone || null,
        address: address,
        scheduled_date: requested_date || null,
        notes: notes || "",
        status: "estimate",
        value: 0,
      }).select().single()

      if (error) throw new Error(error.message)

      if (customer_phone && process.env.TWILIO_ACCOUNT_SID) {
        const tw = twilio(process.env.TWILIO_ACCOUNT_SID, process.env.TWILIO_AUTH_TOKEN)
        await tw.messages.create({
          body: `Hi ${customer_name}, your service request for "${service_type || "your project"}" has been received. We'll reach out shortly to schedule an estimate!`,
          from: process.env.TWILIO_PHONE_NUMBER!,
          to: customer_phone,
        }).catch(() => {})
      }

      return NextResponse.json({ success: true, booking: data })
    }

    if (businessType === "auto") {
      const { customer_name, customer_phone, vehicle, service_type, requested_date, notes } = body
      if (!customer_name) return NextResponse.json({ error: "Name is required" }, { status: 400 })

      const { data: prof } = await admin.from("profiles").select("id").eq("tenant_id", tenantId).single()
      const ownerId = prof?.id ?? null

      const { data, error } = await admin.from("auto_appointments").insert({
        user_id: ownerId,
        tenant_id: tenantId,
        customer_name,
        customer_phone: customer_phone || null,
        vehicle_info: vehicle || null,
        service_type: service_type || "General Service",
        scheduled_date: requested_date || null,
        notes: notes || "",
        status: "scheduled",
      }).select().single()

      if (error) throw new Error(error.message)

      if (customer_phone && process.env.TWILIO_ACCOUNT_SID) {
        const tw = twilio(process.env.TWILIO_ACCOUNT_SID, process.env.TWILIO_AUTH_TOKEN)
        await tw.messages.create({
          body: `Hi ${customer_name}, your service request for ${requested_date ? requested_date : "your vehicle"} has been received. We'll confirm your appointment shortly!`,
          from: process.env.TWILIO_PHONE_NUMBER!,
          to: customer_phone,
        }).catch(() => {})
      }

      return NextResponse.json({ success: true, booking: data })
    }

    return NextResponse.json({ error: "Unsupported business type" }, { status: 400 })
  } catch (err: any) {
    return NextResponse.json({ error: err.message }, { status: 500 })
  }
}
