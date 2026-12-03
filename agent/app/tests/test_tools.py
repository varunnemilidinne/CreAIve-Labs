"""
Unit tests for individual CRM tools (fake mode — no credentials needed).
Tests every tool function directly without the AI agent layer.
Run: pytest app/tests/test_tools.py -v
"""

import os
os.environ["FAKE_MODE"] = "true"

import pytest
import pytest_asyncio
from app.tools import api_client as cl

USER_ID   = "demo-user-001"
TENANT_ID = "demo-tenant-001"


# ── Core ──────────────────────────────────────────────────────────────────────

@pytest.mark.asyncio
async def test_tenant_info():
    info = await cl.get_tenant_info(TENANT_ID)
    assert "name" in info and "business_type" in info


# ── Dashboard routing ─────────────────────────────────────────────────────────

@pytest.mark.asyncio
async def test_classify_gym():
    r = cl.classify_business("crossfit gym downtown")
    assert r["dashboard_route"] == "/dashboard/gym"

@pytest.mark.asyncio
async def test_classify_auto():
    r = cl.classify_business("auto repair shop")
    assert r["dashboard_route"] == "/dashboard/auto"

@pytest.mark.asyncio
async def test_classify_clinic():
    r = cl.classify_business("dental clinic and orthodontics")
    assert r["dashboard_route"] == "/dashboard/clinic"

@pytest.mark.asyncio
async def test_classify_spa():
    r = cl.classify_business("luxury day spa and massage")
    assert r["dashboard_route"] == "/dashboard/spa"

@pytest.mark.asyncio
async def test_classify_grooming():
    r = cl.classify_business("dog grooming salon")
    assert r["dashboard_route"] == "/dashboard/grooming"

@pytest.mark.asyncio
async def test_classify_landscaping():
    r = cl.classify_business("lawn care and landscaping company")
    assert r["dashboard_route"] == "/dashboard/landscaping"

@pytest.mark.asyncio
async def test_classify_photography():
    r = cl.classify_business("wedding photography studio")
    assert r["dashboard_route"] == "/dashboard/photography"

@pytest.mark.asyncio
async def test_classify_foodtruck():
    r = cl.classify_business("food truck catering")
    assert r["dashboard_route"] == "/dashboard/foodtruck"

@pytest.mark.asyncio
async def test_classify_restaurant():
    r = cl.classify_business("italian restaurant and cafe")
    assert r["dashboard_route"] == "/dashboard/restaurant"

@pytest.mark.asyncio
async def test_classify_contractor():
    r = cl.classify_business("hvac and plumbing contractor")
    assert r["dashboard_route"] == "/dashboard/contractor"

@pytest.mark.asyncio
async def test_classify_unknown_falls_back():
    r = cl.classify_business("some random unrecognized business xyz")
    assert r["dashboard_route"] == "/dashboard/universal"

@pytest.mark.asyncio
async def test_classify_sections_non_empty():
    r = cl.classify_business("yoga studio")
    assert len(r["sections"]) > 0

@pytest.mark.asyncio
async def test_classify_terminology():
    r = cl.classify_business("auto repair shop")
    assert r["terminology"]["customer"] == "Customer"


# ── Dashboard creation ────────────────────────────────────────────────────────

@pytest.mark.asyncio
async def test_create_dashboard_gym():
    result = await cl.create_dashboard("Iron Peak Fitness", "crossfit gym", "owner@ironpeak.com")
    assert result["success"] is True
    assert result["dashboard_route"] == "/dashboard/gym"
    assert "tenant_id" in result

@pytest.mark.asyncio
async def test_create_dashboard_auto():
    result = await cl.create_dashboard("FastLane Auto", "auto repair shop", "owner@fastlane.com")
    assert result["success"] is True
    assert result["dashboard_route"] == "/dashboard/auto"

@pytest.mark.asyncio
async def test_create_dashboard_spa():
    result = await cl.create_dashboard("Serenity Spa", "day spa and massage", "owner@serenity.com")
    assert result["success"] is True
    assert result["dashboard_route"] == "/dashboard/spa"

@pytest.mark.asyncio
async def test_create_dashboard_photography():
    result = await cl.create_dashboard("LensWorks Studio", "photography studio", "owner@lensworks.com")
    assert result["success"] is True
    assert result["dashboard_route"] == "/dashboard/photography"

@pytest.mark.asyncio
async def test_create_dashboard_has_credentials():
    result = await cl.create_dashboard("Test Biz", "restaurant", "test@biz.com")
    assert "credentials" in result
    assert result["credentials"]["email"] == "test@biz.com"

@pytest.mark.asyncio
async def test_create_dashboard_has_sections():
    result = await cl.create_dashboard("Green Lawn Co", "landscaping company", "owner@greenlawn.com")
    assert len(result.get("sections", [])) > 0

@pytest.mark.asyncio
async def test_gym_dashboard_seeds_data():
    result = await cl.create_dashboard("Power Gym", "crossfit gym", "gym@test.com")
    assert len(result.get("seed_data", [])) > 0


# ── Gym ───────────────────────────────────────────────────────────────────────

@pytest.mark.asyncio
async def test_get_members():
    members = await cl.get_gym_members(USER_ID)
    assert isinstance(members, list) and len(members) >= 2

@pytest.mark.asyncio
async def test_create_member():
    result = await cl.create_gym_member({"user_id": USER_ID, "tenant_id": TENANT_ID, "name": "New Member", "phone": "555-001-0001", "email": "new@test.com", "status": "trial"})
    assert "id" in result and result["name"] == "New Member"

@pytest.mark.asyncio
async def test_create_and_advance_lead():
    lead = await cl.create_gym_lead({"user_id": USER_ID, "tenant_id": TENANT_ID, "name": "Prospect A", "phone": "555-002-0002", "source": "website"})
    assert lead["status"] == "new"
    updated = await cl.advance_gym_lead(lead["id"], USER_ID, "contacted")
    assert updated["status"] == "contacted"

@pytest.mark.asyncio
async def test_gym_checkin():
    members = await cl.get_gym_members(USER_ID)
    result = await cl.gym_checkin(TENANT_ID, USER_ID, members[0]["id"])
    assert "check_in_at" in result

@pytest.mark.asyncio
async def test_get_classes():
    classes = await cl.get_gym_classes(USER_ID)
    assert isinstance(classes, list) and len(classes) >= 2


# ── Auto repair ───────────────────────────────────────────────────────────────

@pytest.mark.asyncio
async def test_get_repair_orders():
    ros = await cl.get_repair_orders(USER_ID)
    assert isinstance(ros, list) and len(ros) >= 1

@pytest.mark.asyncio
async def test_create_repair_order():
    result = await cl.create_repair_order({"user_id": USER_ID, "tenant_id": TENANT_ID, "description": "Brake pad replacement", "labor_hours": 2.0, "labor_rate": 90.0, "parts_cost": 60.0})
    assert result["total"] == 240.0
    assert result["ro_number"].startswith("RO-")


# ── Grooming ──────────────────────────────────────────────────────────────────

@pytest.mark.asyncio
async def test_get_grooming_appointments():
    appts = await cl.get_grooming_appointments(TENANT_ID)
    assert isinstance(appts, list) and len(appts) >= 1

@pytest.mark.asyncio
async def test_create_grooming_appointment():
    result = await cl.create_grooming_appointment({"tenant_id": TENANT_ID, "customer_name": "Jake Brown", "phone": "555-003-0003", "service_type": "Bath & Trim", "requested_date": "2026-07-01", "dog_name": "Max", "breed": "Labrador"})
    assert "id" in result and result["customer_name"] == "Jake Brown"


# ── Spa ───────────────────────────────────────────────────────────────────────

@pytest.mark.asyncio
async def test_get_spa_appointments():
    appts = await cl.get_spa_appointments(TENANT_ID)
    assert isinstance(appts, list) and len(appts) >= 1

@pytest.mark.asyncio
async def test_create_spa_appointment():
    result = await cl.create_spa_appointment({"tenant_id": TENANT_ID, "customer_name": "Amy Patel", "phone": "555-004-0004", "service_type": "Hot Stone Massage", "requested_date": "2026-07-05", "requested_time": "14:00"})
    assert "id" in result and result["service_type"] == "Hot Stone Massage"


# ── Clinic ────────────────────────────────────────────────────────────────────

@pytest.mark.asyncio
async def test_get_clinic_appointments():
    appts = await cl.get_clinic_appointments(TENANT_ID)
    assert isinstance(appts, list) and len(appts) >= 1

@pytest.mark.asyncio
async def test_create_clinic_appointment():
    result = await cl.create_clinic_appointment({"tenant_id": TENANT_ID, "patient_name": "Mark Davis", "phone": "555-005-0005", "service_type": "Teeth Cleaning", "requested_date": "2026-07-08"})
    assert "id" in result and result["patient_name"] == "Mark Davis"


# ── Photography ───────────────────────────────────────────────────────────────

@pytest.mark.asyncio
async def test_get_photography_appointments():
    appts = await cl.get_photography_appointments(TENANT_ID)
    assert isinstance(appts, list) and len(appts) >= 1

@pytest.mark.asyncio
async def test_create_photography_appointment():
    result = await cl.create_photography_appointment({"tenant_id": TENANT_ID, "customer_name": "Nina Garcia", "phone": "555-006-0006", "service_type": "Wedding Photography", "scheduled_date": "2026-08-15", "scheduled_time": "11:00"})
    assert "id" in result and result["service_type"] == "Wedding Photography"


# ── Landscaping ───────────────────────────────────────────────────────────────

@pytest.mark.asyncio
async def test_get_landscaping_projects():
    projects = await cl.get_landscaping_projects(USER_ID)
    assert isinstance(projects, list) and len(projects) >= 1

@pytest.mark.asyncio
async def test_create_landscaping_project():
    result = await cl.create_landscaping_project({"user_id": USER_ID, "tenant_id": TENANT_ID, "title": "Spring Cleanup — Johnson", "client_name": "Tom Johnson", "service_type": "Spring Cleanup", "address": "456 Elm St", "scheduled_date": "2026-06-15"})
    assert "id" in result and result["client_name"] == "Tom Johnson"


# ── Food Truck ────────────────────────────────────────────────────────────────

@pytest.mark.asyncio
async def test_get_foodtruck_events():
    events = await cl.get_foodtruck_events(TENANT_ID)
    assert isinstance(events, list) and len(events) >= 1

@pytest.mark.asyncio
async def test_create_foodtruck_event():
    result = await cl.create_foodtruck_event({"tenant_id": TENANT_ID, "customer_name": "TechCorp", "phone": "555-007-0007", "service_type": "Office Party", "scheduled_date": "2026-07-04", "location": "123 Main St", "expected_guests": 100})
    assert "id" in result and result["expected_guests"] == 100


# ── Restaurant ────────────────────────────────────────────────────────────────

@pytest.mark.asyncio
async def test_get_reservations():
    reservations = await cl.get_restaurant_reservations(TENANT_ID)
    assert isinstance(reservations, list) and len(reservations) >= 1

@pytest.mark.asyncio
async def test_create_reservation():
    result = await cl.create_restaurant_reservation({"tenant_id": TENANT_ID, "customer_name": "Anna White", "phone": "555-008-0008", "party_size": 3, "date": "2026-06-20", "time": "6:00 PM"})
    assert "id" in result and result["party_size"] == 3


# ── Universal booking ─────────────────────────────────────────────────────────

@pytest.mark.asyncio
async def test_booking_gym():
    result = await cl.submit_booking(TENANT_ID, "gym", {"customer_name": "Book Tester", "customer_phone": "555-009-0009"})
    assert result["success"] is True

@pytest.mark.asyncio
async def test_booking_photography():
    result = await cl.submit_booking(TENANT_ID, "photography", {"customer_name": "Photo Client", "customer_phone": "555-010-0010", "service_type": "Portrait Session", "requested_date": "2026-07-10"})
    assert result["success"] is True

@pytest.mark.asyncio
async def test_booking_spa():
    result = await cl.submit_booking(TENANT_ID, "spa", {"customer_name": "Spa Client", "customer_phone": "555-011-0011", "service_type": "Swedish Massage", "requested_date": "2026-07-15"})
    assert result["success"] is True

@pytest.mark.asyncio
async def test_booking_clinic():
    result = await cl.submit_booking(TENANT_ID, "clinic", {"patient_name": "Patient Zero", "customer_phone": "555-012-0012", "service_type": "Consultation", "requested_date": "2026-07-20"})
    assert result["success"] is True

@pytest.mark.asyncio
async def test_booking_foodtruck():
    result = await cl.submit_booking(TENANT_ID, "foodtruck", {"customer_name": "Event Host", "customer_phone": "555-013-0013", "event_type": "Corporate Lunch", "requested_date": "2026-08-01"})
    assert result["success"] is True
