"""
Thin HTTP client that wraps the CreativeLabs Next.js API.
FAKE_MODE=true  → returns hardcoded test data (safe, no credentials needed)
FAKE_MODE=false → hits real CL_APP_URL endpoints
"""

from __future__ import annotations

import os
import httpx
from typing import Any, Optional

APP_URL = os.getenv("CL_APP_URL", "http://localhost:3000").rstrip("/")
FAKE_MODE = os.getenv("FAKE_MODE", "true").lower() == "true"

# ── Fake data store (in-memory, resets each run) ──────────────────────────────
_fake_bookings: list[dict] = []
_fake_members: list[dict] = [
    {"id": "mem-001", "name": "Alex Johnson", "phone": "555-111-2222", "email": "alex@test.com", "status": "active", "gym_membership_plans": {"name": "Monthly Unlimited", "price": 49}},
    {"id": "mem-002", "name": "Sarah Kim", "phone": "555-333-4444", "email": "sarah@test.com", "status": "trial", "gym_membership_plans": None},
]
_fake_leads: list[dict] = [
    {"id": "lead-001", "name": "Mike Torres", "phone": "555-555-6666", "status": "new", "source": "website"},
]
_fake_repair_orders: list[dict] = [
    {"id": "ro-001", "ro_number": "RO-0001", "description": "Oil change + filter", "status": "open", "total": 85.0,
     "auto_customers": {"name": "Tom Brady"}, "auto_vehicles": {"year": 2019, "make": "Toyota", "model": "Camry"}},
]
_fake_appointments: list[dict] = []
_fake_tenants: list[dict] = []

# Per-dashboard fake data
_fake_grooming_appointments: list[dict] = [
    {"id": "ga-001", "customer_name": "Emma Wilson", "dog_name": "Buddy", "breed": "Golden Retriever",
     "service_type": "Full Groom", "requested_date": "2026-06-10", "status": "scheduled", "phone": "555-100-2000"},
]
_fake_spa_appointments: list[dict] = [
    {"id": "sa-001", "customer_name": "Lisa Chen", "service_type": "Swedish Massage",
     "requested_date": "2026-06-10", "requested_time": "10:00", "status": "pending", "phone": "555-200-3000"},
]
_fake_clinic_appointments: list[dict] = [
    {"id": "ca-001", "patient_name": "David Park", "service_type": "Consultation",
     "requested_date": "2026-06-10", "status": "pending", "phone": "555-300-4000"},
]
_fake_photography_appointments: list[dict] = [
    {"id": "pa-001", "customer_name": "Jessica Lee", "service_type": "Portrait Session",
     "scheduled_date": "2026-06-15", "scheduled_time": "14:00", "status": "scheduled", "phone": "555-400-5000"},
]
_fake_landscaping_projects: list[dict] = [
    {"id": "lp-001", "title": "Lawn Mowing — Garcia Residence", "client_name": "Carlos Garcia",
     "service_type": "Lawn Mowing", "scheduled_date": "2026-06-09", "status": "scheduled",
     "address": "123 Oak St", "value": 75.0},
]
_fake_foodtruck_appointments: list[dict] = [
    {"id": "fa-001", "customer_name": "EventCo Inc", "service_type": "Corporate Lunch",
     "scheduled_date": "2026-06-20", "location": "Downtown Plaza", "expected_guests": 50,
     "status": "pending", "phone": "555-500-6000"},
]
_fake_reservations: list[dict] = [
    {"id": "res-001", "customer_name": "Robert Smith", "party_size": 4,
     "date": "2026-06-09", "time": "7:00 PM", "status": "confirmed"},
]

# Dashboard routing — mirrors getDashboardRoute() in pipeline/route.ts
_DASHBOARD_ROUTES: dict[str, str] = {
    "gym": "/dashboard/gym",
    "fitness": "/dashboard/gym",
    "crossfit": "/dashboard/gym",
    "yoga": "/dashboard/gym",
    "pilates": "/dashboard/gym",
    "martial arts": "/dashboard/gym",
    "boxing": "/dashboard/gym",
    "auto repair": "/dashboard/auto",
    "auto body": "/dashboard/auto",
    "mechanic": "/dashboard/auto",
    "car repair": "/dashboard/auto",
    "tire shop": "/dashboard/auto",
    "dental": "/dashboard/clinic",
    "dentist": "/dashboard/clinic",
    "chiro": "/dashboard/clinic",
    "physical therapy": "/dashboard/clinic",
    "veterinar": "/dashboard/clinic",
    "urgent care": "/dashboard/clinic",
    "medical clinic": "/dashboard/clinic",
    "spa": "/dashboard/spa",
    "massage": "/dashboard/spa",
    "nail salon": "/dashboard/spa",
    "medspa": "/dashboard/spa",
    "medical spa": "/dashboard/spa",
    "lash": "/dashboard/spa",
    "wax": "/dashboard/spa",
    "hair salon": "/dashboard/grooming",
    "barber": "/dashboard/grooming",
    "beauty salon": "/dashboard/grooming",
    "pet grooming": "/dashboard/grooming",
    "dog grooming": "/dashboard/grooming",
    "dog boarding": "/dashboard/grooming",
    "landscap": "/dashboard/landscaping",
    "lawn": "/dashboard/landscaping",
    "yard care": "/dashboard/landscaping",
    "mowing": "/dashboard/landscaping",
    "pool service": "/dashboard/landscaping",
    "pool cleaning": "/dashboard/landscaping",
    "tree service": "/dashboard/landscaping",
    "photograph": "/dashboard/photography",
    "portrait studio": "/dashboard/photography",
    "wedding photo": "/dashboard/photography",
    "videograph": "/dashboard/photography",
    "food truck": "/dashboard/foodtruck",
    "mobile food": "/dashboard/foodtruck",
    "food cart": "/dashboard/foodtruck",
    "restaurant": "/dashboard/restaurant",
    "cafe": "/dashboard/restaurant",
    "bistro": "/dashboard/restaurant",
    "bakery": "/dashboard/restaurant",
    "pizza": "/dashboard/restaurant",
    "coffee shop": "/dashboard/restaurant",
    "plumb": "/dashboard/contractor",
    "hvac": "/dashboard/contractor",
    "electrical": "/dashboard/contractor",
    "electrician": "/dashboard/contractor",
    "cleaning service": "/dashboard/contractor",
    "roofing": "/dashboard/contractor",
    "handyman": "/dashboard/contractor",
    "general contractor": "/dashboard/contractor",
    "construction": "/dashboard/contractor",
}

# What each dashboard provides
_DASHBOARD_FEATURES: dict[str, dict] = {
    "/dashboard/gym": {
        "sections": ["Members", "Leads", "Classes", "Attendance", "Membership Plans", "Billing", "Brain"],
        "terminology": {"customer": "Member", "job": "Session", "staff": "Trainers"},
        "seed": ["3 default membership plans", "4 default classes (HIIT, Yoga, Strength, Zumba)"],
    },
    "/dashboard/auto": {
        "sections": ["Jobs (Repair Orders)", "Customers", "Vehicles", "Invoices", "Parts & Inventory", "Brain"],
        "terminology": {"customer": "Customer", "job": "Repair Order", "staff": "Technicians"},
        "seed": [],
    },
    "/dashboard/clinic": {
        "sections": ["Appointments", "Patients", "Staff", "Inventory", "Reviews", "Brain"],
        "terminology": {"customer": "Patient", "job": "Treatment", "staff": "Providers"},
        "seed": [],
    },
    "/dashboard/spa": {
        "sections": ["Appointments", "Services", "Crew", "Inventory", "Loyalty", "Reviews", "Brain"],
        "terminology": {"customer": "Client", "job": "Service", "staff": "Therapists"},
        "seed": [],
    },
    "/dashboard/grooming": {
        "sections": ["Appointments", "Schedule", "Services", "Crew", "Loyalty", "Reviews", "Brain"],
        "terminology": {"customer": "Client", "job": "Appointment", "staff": "Groomers"},
        "seed": [],
    },
    "/dashboard/landscaping": {
        "sections": ["Schedule", "Projects", "Estimates", "Services", "Team", "Equipment", "Chem Log", "Invoices", "Brain"],
        "terminology": {"customer": "Client", "job": "Job", "staff": "Crew"},
        "seed": [],
    },
    "/dashboard/photography": {
        "sections": ["Appointments", "Clients", "Invoices", "Portfolio", "Brain"],
        "terminology": {"customer": "Client", "job": "Session", "staff": "Photographers"},
        "seed": [],
    },
    "/dashboard/foodtruck": {
        "sections": ["Catering Events", "Menu", "Inventory", "Reviews", "Brain"],
        "terminology": {"customer": "Client", "job": "Event", "staff": "Staff"},
        "seed": [],
    },
    "/dashboard/restaurant": {
        "sections": ["Reservations", "Orders", "Tables", "Menu", "Inventory", "Staff", "Reviews", "Brain"],
        "terminology": {"customer": "Guest", "job": "Order", "staff": "Staff"},
        "seed": [],
    },
    "/dashboard/contractor": {
        "sections": ["Jobs", "Clients", "Crew", "Timecards", "Estimates", "Reviews", "Brain"],
        "terminology": {"customer": "Client", "job": "Job", "staff": "Crew"},
        "seed": [],
    },
}

# ── HTTP helpers ──────────────────────────────────────────────────────────────

async def _get(path: str, params: Optional[dict] = None) -> Any:
    async with httpx.AsyncClient(timeout=15) as client:
        r = await client.get(f"{APP_URL}{path}", params=params)
        r.raise_for_status()
        return r.json()

async def _post(path: str, body: dict) -> Any:
    async with httpx.AsyncClient(timeout=15) as client:
        r = await client.post(f"{APP_URL}{path}", json=body)
        r.raise_for_status()
        return r.json()

async def _patch(path: str, body: dict) -> Any:
    async with httpx.AsyncClient(timeout=15) as client:
        r = await client.patch(f"{APP_URL}{path}", json=body)
        r.raise_for_status()
        return r.json()

async def _delete(path: str, params: Optional[dict] = None) -> Any:
    async with httpx.AsyncClient(timeout=15) as client:
        r = await client.delete(f"{APP_URL}{path}", params=params)
        r.raise_for_status()
        return r.json()

# ── Public API (fake or real based on FAKE_MODE) ──────────────────────────────

async def get_tenant_info(tenant_id: str) -> dict:
    if FAKE_MODE:
        existing = next((t for t in _fake_tenants if t["id"] == tenant_id), None)
        if existing:
            return existing
        return {"id": tenant_id, "name": "Demo Business", "business_type": "gym", "phone": "555-000-0001"}
    return await _get("/api/book", {"tenantId": tenant_id})

async def get_gym_members(user_id: str) -> list[dict]:
    if FAKE_MODE:
        return list(_fake_members)
    return await _get("/api/gym/members", {"user_id": user_id})

async def create_gym_member(payload: dict) -> dict:
    if FAKE_MODE:
        m = {"id": f"mem-{len(_fake_members)+1:03d}", **payload, "status": payload.get("status", "active")}
        _fake_members.append(m)
        return m
    return await _post("/api/gym/members", payload)

async def update_gym_member(id: str, user_id: str, updates: dict) -> dict:
    if FAKE_MODE:
        for m in _fake_members:
            if m["id"] == id:
                m.update(updates)
                return m
        return {"error": "not found"}
    return await _patch("/api/gym/members", {"id": id, "user_id": user_id, **updates})

async def get_gym_leads(user_id: str) -> list[dict]:
    if FAKE_MODE:
        return list(_fake_leads)
    return await _get("/api/gym/leads", {"user_id": user_id})

async def create_gym_lead(payload: dict) -> dict:
    if FAKE_MODE:
        lead = {"id": f"lead-{len(_fake_leads)+1:03d}", **payload, "status": "new"}
        _fake_leads.append(lead)
        return lead
    return await _post("/api/gym/leads", payload)

async def advance_gym_lead(lead_id: str, user_id: str, new_status: str) -> dict:
    if FAKE_MODE:
        for lead in _fake_leads:
            if lead["id"] == lead_id:
                lead["status"] = new_status
                return lead
        return {"error": "not found"}
    return await _patch("/api/gym/leads", {"id": lead_id, "user_id": user_id, "status": new_status})

async def gym_checkin(tenant_id: str, user_id: str, member_id: str) -> dict:
    if FAKE_MODE:
        from datetime import datetime, timezone
        record = {
            "id": f"att-{len(_fake_bookings)+1:03d}",
            "member_id": member_id,
            "check_in_at": datetime.now(timezone.utc).isoformat(),
            "gym_members": {"name": next((m["name"] for m in _fake_members if m["id"] == member_id), "Unknown")},
        }
        _fake_bookings.append(record)
        return record
    return await _post("/api/gym/attendance", {"tenant_id": tenant_id, "user_id": user_id, "member_id": member_id})

async def get_gym_classes(user_id: str) -> list[dict]:
    if FAKE_MODE:
        return [
            {"id": "cls-001", "name": "Morning HIIT", "instructor": "Coach Sam", "day_of_week": 1, "start_time": "06:00", "duration_min": 45, "active": True},
            {"id": "cls-002", "name": "Yoga Flow", "instructor": "Instructor Dana", "day_of_week": 3, "start_time": "09:00", "duration_min": 60, "active": True},
        ]
    return await _get("/api/gym/classes", {"user_id": user_id})

async def get_repair_orders(user_id: str, status: Optional[str] = None) -> list[dict]:
    if FAKE_MODE:
        if status:
            return [ro for ro in _fake_repair_orders if ro["status"] == status]
        return list(_fake_repair_orders)
    params = {"user_id": user_id}
    if status:
        params["status"] = status
    return await _get("/api/auto/jobs", params)

async def create_repair_order(payload: dict) -> dict:
    if FAKE_MODE:
        ro = {
            "id": f"ro-{len(_fake_repair_orders)+1:03d}",
            "ro_number": f"RO-{len(_fake_repair_orders)+1:04d}",
            **payload,
            "status": "open",
            "total": float(payload.get("labor_hours", 1)) * float(payload.get("labor_rate", 85)) + float(payload.get("parts_cost", 0)),
        }
        _fake_repair_orders.append(ro)
        return ro
    return await _post("/api/auto/jobs", payload)

async def submit_booking(tenant_id: str, business_type: str, form_data: dict) -> dict:
    if FAKE_MODE:
        booking = {"id": f"book-{len(_fake_appointments)+1:03d}", "tenant_id": tenant_id, "business_type": business_type, **form_data, "status": "pending"}
        _fake_appointments.append(booking)
        return {"success": True, "booking": booking}
    return await _post("/api/book", {"tenantId": tenant_id, "businessType": business_type, **form_data})

# ── Dashboard creation (pipeline simulation) ─────────────────────────────────

def classify_business(description: str) -> dict:
    """
    Mirrors getDashboardRoute() from pipeline/route.ts.
    Returns the dashboard route and feature set for a business description.
    """
    normalized = description.lower()
    route = "/dashboard/universal"
    matched_keyword = None
    for keyword, r in _DASHBOARD_ROUTES.items():
        if keyword in normalized:
            route = r
            matched_keyword = keyword
            break

    features = _DASHBOARD_FEATURES.get(route, {
        "sections": ["Overview", "Clients", "Jobs", "Brain"],
        "terminology": {"customer": "Customer", "job": "Job", "staff": "Staff"},
        "seed": [],
    })
    return {
        "description": description,
        "dashboard_route": route,
        "matched_keyword": matched_keyword,
        "sections": features["sections"],
        "terminology": features["terminology"],
        "seed_data": features["seed"],
    }

async def create_dashboard(business_name: str, business_type: str, email: str) -> dict:
    """
    Simulate dashboard creation (fake mode skips Supabase + AI).
    Real mode POSTs to /api/pipeline and collects SSE events.
    """
    if FAKE_MODE:
        classification = classify_business(business_type)
        tenant = {
            "id": f"tenant-{len(_fake_tenants)+1:03d}",
            "name": business_name,
            "business_type": business_type,
            "email": email,
            "dashboard_route": classification["dashboard_route"],
            "sections": classification["sections"],
            "status": "active",
        }
        _fake_tenants.append(tenant)
        return {
            "success": True,
            "tenant_id": tenant["id"],
            "business_name": business_name,
            "business_type": business_type,
            "dashboard_route": classification["dashboard_route"],
            "sections": classification["sections"],
            "seed_data": classification["seed_data"],
            "credentials": {"email": email, "password": "demo-password-123"},
        }
    # Real mode: collect SSE stream
    import json
    result = {}
    async with httpx.AsyncClient(timeout=120) as client:
        async with client.stream("POST", f"{APP_URL}/api/pipeline", json={"description": f"{business_name} — {business_type}", "email": email}) as r:
            async for line in r.aiter_lines():
                if line.startswith("data: "):
                    event = json.loads(line[6:])
                    if event.get("agentId") == "__done__":
                        result = event.get("payload", {})
                    elif event.get("agentId") == "__error__":
                        return {"success": False, "error": event.get("label")}
    return {"success": True, **result}

async def get_dashboard_features(business_type: str) -> dict:
    """Return features/sections for a given business type."""
    if FAKE_MODE:
        return classify_business(business_type)
    return await _get("/api/admin/dashboard-config", {"businessType": business_type})

# Per-dashboard data accessors

async def get_grooming_appointments(tenant_id: str) -> list[dict]:
    if FAKE_MODE:
        return list(_fake_grooming_appointments)
    return await _get("/api/grooming/appointments", {"tenant_id": tenant_id})

async def create_grooming_appointment(payload: dict) -> dict:
    if FAKE_MODE:
        appt = {"id": f"ga-{len(_fake_grooming_appointments)+1:03d}", **payload, "status": "scheduled"}
        _fake_grooming_appointments.append(appt)
        return appt
    return await _post("/api/grooming/appointments", payload)

async def get_spa_appointments(tenant_id: str) -> list[dict]:
    if FAKE_MODE:
        return list(_fake_spa_appointments)
    return await _get("/api/spa/appointments", {"tenant_id": tenant_id})

async def create_spa_appointment(payload: dict) -> dict:
    if FAKE_MODE:
        appt = {"id": f"sa-{len(_fake_spa_appointments)+1:03d}", **payload, "status": "pending"}
        _fake_spa_appointments.append(appt)
        return appt
    return await _post("/api/spa/appointments", payload)

async def get_clinic_appointments(tenant_id: str) -> list[dict]:
    if FAKE_MODE:
        return list(_fake_clinic_appointments)
    return await _get("/api/clinic/appointments", {"tenant_id": tenant_id})

async def create_clinic_appointment(payload: dict) -> dict:
    if FAKE_MODE:
        appt = {"id": f"ca-{len(_fake_clinic_appointments)+1:03d}", **payload, "status": "pending"}
        _fake_clinic_appointments.append(appt)
        return appt
    return await _post("/api/clinic/appointments", payload)

async def get_photography_appointments(tenant_id: str) -> list[dict]:
    if FAKE_MODE:
        return list(_fake_photography_appointments)
    return await _get("/api/photography/appointments", {"tenant_id": tenant_id})

async def create_photography_appointment(payload: dict) -> dict:
    if FAKE_MODE:
        appt = {"id": f"pa-{len(_fake_photography_appointments)+1:03d}", **payload, "status": "scheduled"}
        _fake_photography_appointments.append(appt)
        return appt
    return await _post("/api/photography/appointments", payload)

async def get_landscaping_projects(user_id: str) -> list[dict]:
    if FAKE_MODE:
        return list(_fake_landscaping_projects)
    return await _get("/api/landscaping/projects", {"user_id": user_id})

async def create_landscaping_project(payload: dict) -> dict:
    if FAKE_MODE:
        project = {"id": f"lp-{len(_fake_landscaping_projects)+1:03d}", **payload, "status": "scheduled"}
        _fake_landscaping_projects.append(project)
        return project
    return await _post("/api/landscaping/projects", payload)

async def get_foodtruck_events(tenant_id: str) -> list[dict]:
    if FAKE_MODE:
        return list(_fake_foodtruck_appointments)
    return await _get("/api/foodtruck/appointments", {"tenant_id": tenant_id})

async def create_foodtruck_event(payload: dict) -> dict:
    if FAKE_MODE:
        event = {"id": f"fa-{len(_fake_foodtruck_appointments)+1:03d}", **payload, "status": "pending"}
        _fake_foodtruck_appointments.append(event)
        return event
    return await _post("/api/foodtruck/appointments", payload)

async def get_restaurant_reservations(tenant_id: str) -> list[dict]:
    if FAKE_MODE:
        return list(_fake_reservations)
    return await _get("/api/restaurant/reservations", {"tenant_id": tenant_id})

async def create_restaurant_reservation(payload: dict) -> dict:
    if FAKE_MODE:
        res = {"id": f"res-{len(_fake_reservations)+1:03d}", **payload, "status": "confirmed"}
        _fake_reservations.append(res)
        return res
    return await _post("/api/restaurant/reservations", payload)

def get_all_fake_state() -> dict:
    return {
        "bookings": _fake_bookings,
        "appointments": _fake_appointments,
        "members": _fake_members,
        "leads": _fake_leads,
        "repair_orders": _fake_repair_orders,
        "tenants": _fake_tenants,
        "grooming_appointments": _fake_grooming_appointments,
        "spa_appointments": _fake_spa_appointments,
        "clinic_appointments": _fake_clinic_appointments,
        "photography_appointments": _fake_photography_appointments,
        "landscaping_projects": _fake_landscaping_projects,
        "foodtruck_events": _fake_foodtruck_appointments,
        "reservations": _fake_reservations,
    }
