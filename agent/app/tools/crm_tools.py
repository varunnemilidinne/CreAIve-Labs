"""
OpenAI Agents SDK tools — each @function_tool wraps a CreativeLabs API call.
Fake mode: safe, no credentials needed.
Real mode: set FAKE_MODE=false + CL_APP_URL in .env.
"""

from agents import function_tool
from . import api_client as cl


# ── Business Info ─────────────────────────────────────────────────────────────

@function_tool
async def get_business_info(tenant_id: str) -> str:
    """Get basic info about a business: name, type, phone."""
    info = await cl.get_tenant_info(tenant_id)
    return str(info)


# ── Dashboard Creation ────────────────────────────────────────────────────────

@function_tool
async def classify_business_type(description: str) -> str:
    """
    Classify a business description and return the dashboard route it would get.
    Examples: "crossfit gym" → /dashboard/gym, "auto repair shop" → /dashboard/auto.
    """
    result = cl.classify_business(description)
    return (
        f"Business: {result['description']}\n"
        f"Dashboard: {result['dashboard_route']}\n"
        f"Matched keyword: {result['matched_keyword']}\n"
        f"Sections: {', '.join(result['sections'])}\n"
        f"Terminology: customer={result['terminology']['customer']}, job={result['terminology']['job']}"
    )


@function_tool
async def create_new_dashboard(business_name: str, business_type: str, email: str) -> str:
    """
    Create a new business dashboard on the CreativeLabs platform.
    Runs the full pipeline: classify → design → provision → verify.
    Returns credentials and the dashboard URL.
    Use this when onboarding a new business.
    """
    result = await cl.create_dashboard(business_name, business_type, email)
    if not result.get("success"):
        return f"Dashboard creation failed: {result.get('error', 'unknown error')}"
    return (
        f"Dashboard created for '{business_name}'!\n"
        f"Type: {result['business_type']}\n"
        f"Dashboard: {result['dashboard_route']}\n"
        f"Sections: {', '.join(result.get('sections', []))}\n"
        f"Login: {result['credentials']['email']} / {result['credentials']['password']}\n"
        f"Tenant ID: {result['tenant_id']}"
    )


@function_tool
async def get_dashboard_features(business_type: str) -> str:
    """
    Get the features and sections available for a given business type dashboard.
    Use this to explain what a business will get when they sign up.
    """
    result = await cl.get_dashboard_features(business_type)
    return (
        f"Dashboard for '{business_type}': {result.get('dashboard_route', 'unknown')}\n"
        f"Sections: {', '.join(result.get('sections', []))}\n"
        f"Terminology: {result.get('terminology', {})}\n"
        f"Auto-seeded: {', '.join(result.get('seed_data', [])) or 'none'}"
    )


# ── Gym Tools ─────────────────────────────────────────────────────────────────

@function_tool
async def list_gym_members(user_id: str) -> str:
    """List all gym members for an owner's account."""
    members = await cl.get_gym_members(user_id)
    if not members:
        return "No members found."
    lines = []
    for m in members:
        plan = m.get("gym_membership_plans") or {}
        lines.append(f"• {m['name']} | {m.get('status','?')} | {plan.get('name','No plan')} — {m.get('phone','')}")
    return "\n".join(lines)


@function_tool
async def add_gym_member(user_id: str, tenant_id: str, name: str, phone: str, email: str, status: str = "active") -> str:
    """Add a new gym member. status: active | trial | inactive"""
    result = await cl.create_gym_member({"user_id": user_id, "tenant_id": tenant_id, "name": name, "phone": phone, "email": email, "status": status})
    if "error" in result:
        return f"Error: {result['error']}"
    return f"Member '{name}' added with status '{status}'. ID: {result.get('id')}"


@function_tool
async def check_in_gym_member(tenant_id: str, user_id: str, member_id: str) -> str:
    """Check in a gym member by their ID."""
    result = await cl.gym_checkin(tenant_id, user_id, member_id)
    if "error" in result:
        return f"Check-in failed: {result['error']}"
    name = (result.get("gym_members") or {}).get("name", "Member")
    return f"{name} checked in at {result.get('check_in_at', 'now')}."


@function_tool
async def get_gym_schedule(user_id: str) -> str:
    """Get the gym's class schedule."""
    days = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"]
    classes = await cl.get_gym_classes(user_id)
    if not classes:
        return "No classes scheduled."
    lines = [f"• {c['name']} — {days[c['day_of_week']]} {c['start_time']} ({c['duration_min']} min) with {c['instructor']}" for c in classes if c.get("active")]
    return "\n".join(lines) if lines else "No active classes."


@function_tool
async def capture_gym_lead(user_id: str, tenant_id: str, name: str, phone: str, email: str = "", source: str = "website", notes: str = "") -> str:
    """Capture a new prospect interested in joining the gym."""
    result = await cl.create_gym_lead({"user_id": user_id, "tenant_id": tenant_id, "name": name, "phone": phone, "email": email, "source": source, "notes": notes})
    if "error" in result:
        return f"Error saving lead: {result['error']}"
    return f"Lead captured: {name} ({phone}). Status: new."


@function_tool
async def advance_lead_status(lead_id: str, user_id: str, new_status: str) -> str:
    """Move a lead through the pipeline: new → contacted → trial → converted → lost"""
    valid = {"new", "contacted", "trial", "converted", "lost"}
    if new_status not in valid:
        return f"Invalid status. Must be one of: {', '.join(valid)}"
    result = await cl.advance_gym_lead(lead_id, user_id, new_status)
    if "error" in result:
        return f"Error: {result['error']}"
    return f"Lead {result.get('name', lead_id)} moved to '{new_status}'."


# ── Auto Repair Tools ─────────────────────────────────────────────────────────

@function_tool
async def list_repair_orders(user_id: str, status: str = "") -> str:
    """List repair orders. Filter by status: open | in_progress | complete | invoiced"""
    ros = await cl.get_repair_orders(user_id, status or None)
    if not ros:
        return "No repair orders found."
    lines = []
    for ro in ros:
        cust = (ro.get("auto_customers") or {}).get("name", "Unknown")
        veh = ro.get("auto_vehicles") or {}
        car = f"{veh.get('year','')} {veh.get('make','')} {veh.get('model','')}".strip()
        lines.append(f"• {ro['ro_number']} | {cust} | {car} | {ro.get('description','')} | ${ro.get('total',0):.2f} | {ro.get('status')}")
    return "\n".join(lines)


@function_tool
async def create_repair_order(user_id: str, tenant_id: str, description: str, labor_hours: float = 1.0, labor_rate: float = 85.0, parts_cost: float = 0.0) -> str:
    """Create a new repair order. Total = (labor_hours × labor_rate) + parts_cost"""
    result = await cl.create_repair_order({"user_id": user_id, "tenant_id": tenant_id, "description": description, "labor_hours": labor_hours, "labor_rate": labor_rate, "parts_cost": parts_cost})
    if "error" in result:
        return f"Error: {result['error']}"
    return f"Repair order {result['ro_number']} created. Total: ${result.get('total', 0):.2f}"


# ── Grooming Tools ────────────────────────────────────────────────────────────

@function_tool
async def list_grooming_appointments(tenant_id: str) -> str:
    """List grooming appointments for a salon or pet groomer."""
    appts = await cl.get_grooming_appointments(tenant_id)
    if not appts:
        return "No appointments found."
    lines = []
    for a in appts:
        dog = f"({a.get('dog_name','')}, {a.get('breed','')})" if a.get("dog_name") else ""
        lines.append(f"• {a['customer_name']} {dog} — {a['service_type']} on {a['requested_date']} | {a['status']}")
    return "\n".join(lines)


@function_tool
async def book_grooming_appointment(tenant_id: str, customer_name: str, phone: str, service_type: str, requested_date: str, dog_name: str = "", breed: str = "") -> str:
    """Book a grooming appointment. Collect name, phone, service, and date first."""
    result = await cl.create_grooming_appointment({"tenant_id": tenant_id, "customer_name": customer_name, "phone": phone, "service_type": service_type, "requested_date": requested_date, "dog_name": dog_name, "breed": breed})
    if "error" in result:
        return f"Error: {result['error']}"
    return f"Grooming appointment booked for {customer_name} ({dog_name or 'N/A'}) on {requested_date}. ID: {result.get('id')}"


# ── Spa / Medspa Tools ────────────────────────────────────────────────────────

@function_tool
async def list_spa_appointments(tenant_id: str) -> str:
    """List spa or medspa appointments."""
    appts = await cl.get_spa_appointments(tenant_id)
    if not appts:
        return "No spa appointments found."
    lines = [f"• {a['customer_name']} — {a['service_type']} on {a['requested_date']} at {a.get('requested_time','TBD')} | {a['status']}" for a in appts]
    return "\n".join(lines)


@function_tool
async def book_spa_appointment(tenant_id: str, customer_name: str, phone: str, service_type: str, requested_date: str, requested_time: str = "10:00") -> str:
    """Book a spa appointment. Collect name, phone, service, and date first."""
    result = await cl.create_spa_appointment({"tenant_id": tenant_id, "customer_name": customer_name, "phone": phone, "service_type": service_type, "requested_date": requested_date, "requested_time": requested_time})
    if "error" in result:
        return f"Error: {result['error']}"
    return f"Spa appointment booked for {customer_name} — {service_type} on {requested_date} at {requested_time}."


# ── Clinic Tools ──────────────────────────────────────────────────────────────

@function_tool
async def list_clinic_appointments(tenant_id: str) -> str:
    """List clinic or medical practice appointments."""
    appts = await cl.get_clinic_appointments(tenant_id)
    if not appts:
        return "No appointments found."
    lines = [f"• {a['patient_name']} — {a['service_type']} on {a['requested_date']} | {a['status']}" for a in appts]
    return "\n".join(lines)


@function_tool
async def book_clinic_appointment(tenant_id: str, patient_name: str, phone: str, service_type: str, requested_date: str) -> str:
    """Book a clinic appointment. Collect patient name, phone, service, and date first."""
    result = await cl.create_clinic_appointment({"tenant_id": tenant_id, "patient_name": patient_name, "phone": phone, "service_type": service_type, "requested_date": requested_date})
    if "error" in result:
        return f"Error: {result['error']}"
    return f"Appointment booked for {patient_name} — {service_type} on {requested_date}."


# ── Photography Tools ─────────────────────────────────────────────────────────

@function_tool
async def list_photography_sessions(tenant_id: str) -> str:
    """List photography sessions/bookings."""
    appts = await cl.get_photography_appointments(tenant_id)
    if not appts:
        return "No sessions found."
    lines = [f"• {a['customer_name']} — {a['service_type']} on {a['scheduled_date']} at {a.get('scheduled_time','TBD')} | {a['status']}" for a in appts]
    return "\n".join(lines)


@function_tool
async def book_photography_session(tenant_id: str, customer_name: str, phone: str, service_type: str, scheduled_date: str, scheduled_time: str = "10:00") -> str:
    """Book a photography session. Collect name, phone, session type, and date first."""
    result = await cl.create_photography_appointment({"tenant_id": tenant_id, "customer_name": customer_name, "phone": phone, "service_type": service_type, "scheduled_date": scheduled_date, "scheduled_time": scheduled_time})
    if "error" in result:
        return f"Error: {result['error']}"
    return f"Photography session booked for {customer_name} — {service_type} on {scheduled_date} at {scheduled_time}."


# ── Landscaping Tools ─────────────────────────────────────────────────────────

@function_tool
async def list_landscaping_jobs(user_id: str) -> str:
    """List landscaping jobs/projects."""
    projects = await cl.get_landscaping_projects(user_id)
    if not projects:
        return "No jobs found."
    lines = [f"• {p['title']} | {p['client_name']} | {p['scheduled_date']} | {p['status']} | ${p.get('value', 0)}" for p in projects]
    return "\n".join(lines)


@function_tool
async def create_landscaping_job(user_id: str, tenant_id: str, client_name: str, service_type: str, address: str, scheduled_date: str, notes: str = "") -> str:
    """Create a new landscaping job. Collect client name, service, address, and date first."""
    title = f"{service_type} — {client_name}"
    result = await cl.create_landscaping_project({"user_id": user_id, "tenant_id": tenant_id, "title": title, "client_name": client_name, "service_type": service_type, "address": address, "scheduled_date": scheduled_date, "notes": notes})
    if "error" in result:
        return f"Error: {result['error']}"
    return f"Job created: {title} on {scheduled_date} at {address}."


# ── Food Truck Tools ──────────────────────────────────────────────────────────

@function_tool
async def list_foodtruck_events(tenant_id: str) -> str:
    """List food truck catering events."""
    events = await cl.get_foodtruck_events(tenant_id)
    if not events:
        return "No events found."
    lines = [f"• {e['customer_name']} — {e['service_type']} on {e['scheduled_date']} at {e.get('location','TBD')} | {e['expected_guests']} guests | {e['status']}" for e in events]
    return "\n".join(lines)


@function_tool
async def book_foodtruck_event(tenant_id: str, customer_name: str, phone: str, event_type: str, scheduled_date: str, location: str, expected_guests: int = 0) -> str:
    """Book a food truck catering event. Collect name, event type, date, location, and guest count first."""
    result = await cl.create_foodtruck_event({"tenant_id": tenant_id, "customer_name": customer_name, "phone": phone, "service_type": event_type, "scheduled_date": scheduled_date, "location": location, "expected_guests": expected_guests})
    if "error" in result:
        return f"Error: {result['error']}"
    return f"Catering event booked for {customer_name} — {event_type} on {scheduled_date} at {location} ({expected_guests} guests)."


# ── Restaurant Tools ──────────────────────────────────────────────────────────

@function_tool
async def list_restaurant_reservations(tenant_id: str) -> str:
    """List restaurant reservations."""
    reservations = await cl.get_restaurant_reservations(tenant_id)
    if not reservations:
        return "No reservations found."
    lines = [f"• {r['customer_name']} — party of {r['party_size']} on {r['date']} at {r['time']} | {r['status']}" for r in reservations]
    return "\n".join(lines)


@function_tool
async def book_restaurant_reservation(tenant_id: str, customer_name: str, phone: str, party_size: int, date: str, time: str, special_requests: str = "") -> str:
    """Book a restaurant reservation. Collect name, party size, date, and time first."""
    result = await cl.create_restaurant_reservation({"tenant_id": tenant_id, "customer_name": customer_name, "phone": phone, "party_size": party_size, "date": date, "time": time, "special_requests": special_requests})
    if "error" in result:
        return f"Error: {result['error']}"
    return f"Reservation confirmed for {customer_name} — party of {party_size} on {date} at {time}."


# ── Universal Booking (multi-business-type) ───────────────────────────────────

@function_tool
async def book_appointment(tenant_id: str, business_type: str, customer_name: str, customer_phone: str, service_type: str, requested_date: str, notes: str = "") -> str:
    """
    Book an appointment for any business type.
    business_type: gym | photography | spa | clinic | foodtruck | grooming | landscaping | restaurant
    Use ONLY after collecting name, phone, service, and date.
    """
    form = {"customer_name": customer_name, "customer_phone": customer_phone, "service_type": service_type, "requested_date": requested_date, "notes": notes}
    result = await cl.submit_booking(tenant_id, business_type, form)
    if not result.get("success"):
        return f"Booking failed: {result.get('error', 'unknown error')}"
    booking = result.get("booking", {})
    return f"Booked! {customer_name} for {service_type} on {requested_date}. ID: {booking.get('id')}. SMS confirmation will be sent to {customer_phone}."


# ── Availability ──────────────────────────────────────────────────────────────

@function_tool
async def check_available_slots(business_type: str, requested_date: str) -> str:
    """Check available appointment slots for a given date. requested_date: YYYY-MM-DD"""
    import datetime
    try:
        d = datetime.date.fromisoformat(requested_date)
    except ValueError:
        return "Invalid date format. Use YYYY-MM-DD."
    if d < datetime.date.today():
        return f"{requested_date} is in the past. Please choose a future date."
    if d.weekday() == 6:
        return f"Closed on Sundays. Try {(d + datetime.timedelta(days=1)).isoformat()}."
    base_slots = ["9:00 AM", "10:00 AM", "11:00 AM", "1:00 PM", "2:00 PM", "3:00 PM", "4:00 PM"]
    available = [s for i, s in enumerate(base_slots) if i != (d.day % 3)]
    return f"Available on {requested_date}: {', '.join(available)}"
