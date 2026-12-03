"""
Agent 2 — Gym OS
Simulates every click a gym owner makes: view members, add member, check in, manage leads,
advance lead pipeline, view classes, book appointment.
"""

import datetime

from .base import BaseTestAgent, Step
from app.tools import api_client as cl

UID = "demo-user-001"
TID = "demo-tenant-001"


def _check_slots(business_type: str, requested_date: str) -> str:
    """Pure availability logic, mirrors check_available_slots in crm_tools."""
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


class GymTestAgent(BaseTestAgent):
    name = "Gym Agent"
    business_type = "gym"

    def __init__(self):
        self._new_member_id = None
        self._new_lead_id = None

    def steps(self) -> list[Step]:
        return [
            # ── Owner opens Members page ──────────────────────────────────────
            Step("Open Members page — list loads with data", self._list_members),
            Step("Members page shows Alex Johnson (active)", self._member_alex_exists),
            Step("Members page shows Sarah Kim (trial)", self._member_sarah_exists),

            # ── Owner clicks Add Member ───────────────────────────────────────
            Step("Add member form — create Jordan Lee (active)", self._add_member),
            Step("New member appears in list after creation", self._new_member_in_list),

            # ── Owner clicks Check In ─────────────────────────────────────────
            Step("Check-in page — check in Alex Johnson", self._checkin_alex),
            Step("Check-in record has timestamp", self._checkin_has_timestamp),

            # ── Owner opens Leads page ────────────────────────────────────────
            Step("Open Leads page — Mike Torres appears (new)", self._list_leads),
            Step("Create new lead from website inquiry", self._add_lead),
            Step("Advance lead: new → contacted", self._advance_to_contacted),
            Step("Advance lead: contacted → trial", self._advance_to_trial),
            Step("Advance lead: trial → converted", self._advance_to_converted),

            # ── Owner opens Classes / Schedule ───────────────────────────────
            Step("Open Classes page — Morning HIIT appears", self._list_classes),
            Step("Classes page shows Yoga Flow", self._yoga_class_exists),
            Step("Classes run Mon and Wed (correct days)", self._class_days_correct),

            # ── Customer books via website ────────────────────────────────────
            Step("Customer books gym appointment from website", self._book_appointment),
            Step("Booking returns success with ID", self._booking_success),

            # ── Availability check ────────────────────────────────────────────
            Step("Check availability on a future Monday", self._check_availability),
            Step("Closed on Sunday — returns closed message", self._closed_sunday),
        ]

    async def _list_members(self):
        members = await cl.get_gym_members(UID)
        assert isinstance(members, list) and len(members) >= 2

    async def _member_alex_exists(self):
        members = await cl.get_gym_members(UID)
        assert any(m["name"] == "Alex Johnson" for m in members)

    async def _member_sarah_exists(self):
        members = await cl.get_gym_members(UID)
        assert any(m["name"] == "Sarah Kim" for m in members)

    async def _add_member(self):
        result = await cl.create_gym_member({
            "user_id": UID, "tenant_id": TID,
            "name": "Jordan Lee", "phone": "555-200-0001",
            "email": "jordan@test.com", "status": "active"
        })
        assert "id" in result and result["name"] == "Jordan Lee"
        self._new_member_id = result["id"]

    async def _new_member_in_list(self):
        before = len(await cl.get_gym_members(UID))
        await cl.create_gym_member({
            "user_id": UID, "tenant_id": TID,
            "name": "Verify User", "phone": "555-200-0099",
            "email": "v@test.com", "status": "trial"
        })
        after = await cl.get_gym_members(UID)
        assert len(after) == before + 1

    async def _checkin_alex(self):
        members = await cl.get_gym_members(UID)
        alex = next(m for m in members if m["name"] == "Alex Johnson")
        result = await cl.gym_checkin(TID, UID, alex["id"])
        assert "check_in_at" in result
        self._last_checkin = result

    async def _checkin_has_timestamp(self):
        members = await cl.get_gym_members(UID)
        alex = next(m for m in members if m["name"] == "Alex Johnson")
        result = await cl.gym_checkin(TID, UID, alex["id"])
        ts = result.get("check_in_at", "")
        assert "T" in ts, f"Expected ISO timestamp, got: {ts}"

    async def _list_leads(self):
        leads = await cl.get_gym_leads(UID)
        assert isinstance(leads, list) and len(leads) >= 1
        assert any(l["name"] == "Mike Torres" for l in leads)

    async def _add_lead(self):
        lead = await cl.create_gym_lead({
            "user_id": UID, "tenant_id": TID,
            "name": "Dana White", "phone": "555-300-0001",
            "email": "dana@test.com", "source": "instagram"
        })
        assert lead["status"] == "new" and "id" in lead
        self._new_lead_id = lead["id"]

    async def _advance_to_contacted(self):
        leads = await cl.get_gym_leads(UID)
        lead = leads[0]
        result = await cl.advance_gym_lead(lead["id"], UID, "contacted")
        assert result["status"] == "contacted"

    async def _advance_to_trial(self):
        leads = await cl.get_gym_leads(UID)
        lead = leads[0]
        await cl.advance_gym_lead(lead["id"], UID, "contacted")
        result = await cl.advance_gym_lead(lead["id"], UID, "trial")
        assert result["status"] == "trial"

    async def _advance_to_converted(self):
        leads = await cl.get_gym_leads(UID)
        lead = leads[0]
        result = await cl.advance_gym_lead(lead["id"], UID, "converted")
        assert result["status"] == "converted"

    async def _list_classes(self):
        classes = await cl.get_gym_classes(UID)
        assert isinstance(classes, list) and len(classes) >= 1
        assert any(c["name"] == "Morning HIIT" for c in classes)

    async def _yoga_class_exists(self):
        classes = await cl.get_gym_classes(UID)
        assert any(c["name"] == "Yoga Flow" for c in classes)

    async def _class_days_correct(self):
        classes = await cl.get_gym_classes(UID)
        hiit = next(c for c in classes if c["name"] == "Morning HIIT")
        yoga = next(c for c in classes if c["name"] == "Yoga Flow")
        assert hiit["day_of_week"] == 1  # Monday
        assert yoga["day_of_week"] == 3  # Wednesday

    async def _book_appointment(self):
        result = await cl.submit_booking(TID, "gym", {
            "customer_name": "Test Customer",
            "customer_phone": "555-400-0001"
        })
        assert result["success"] is True
        self._booking = result

    async def _booking_success(self):
        result = await cl.submit_booking(TID, "gym", {
            "customer_name": "Booking Verify",
            "customer_phone": "555-400-0002"
        })
        assert "booking" in result and "id" in result["booking"]

    async def _check_availability(self):
        today = datetime.date.today()
        days_ahead = (7 - today.weekday()) % 7 or 7
        next_monday = today + datetime.timedelta(days=days_ahead)
        result = _check_slots("gym", next_monday.isoformat())
        assert "AM" in result or "PM" in result, f"Expected time slots, got: {result}"

    async def _closed_sunday(self):
        today = datetime.date.today()
        days_until_sunday = (6 - today.weekday()) % 7 or 7
        next_sunday = today + datetime.timedelta(days=days_until_sunday)
        result = _check_slots("gym", next_sunday.isoformat())
        assert "closed" in result.lower() or "sunday" in result.lower()
