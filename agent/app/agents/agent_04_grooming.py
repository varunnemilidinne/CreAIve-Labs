"""
Agent 4 — Grooming OS (hair salons, pet groomers, dog boarding)
Simulates: owner views appointments, books new ones, various service types.
"""

from .base import BaseTestAgent, Step
from app.tools import api_client as cl

TID = "demo-tenant-001"


class GroomingTestAgent(BaseTestAgent):
    name = "Grooming Agent"
    business_type = "grooming"

    def steps(self) -> list[Step]:
        return [
            Step("Open Appointments page — Emma Wilson loads", self._list_appointments),
            Step("Emma's dog Buddy (Golden Retriever) is visible", self._dog_details),
            Step("Appointment is scheduled status", self._appointment_status),
            Step("Book: Full Groom for Jake and Max (Labrador)", self._book_full_groom),
            Step("Book: Bath & Trim for Lisa and Bella (Poodle)", self._book_bath_trim),
            Step("Book: Nail Clip only — no dog name required", self._book_nail_clip),
            Step("Book: Grooming without breed — breed field optional", self._book_no_breed),
            Step("List grows after bookings — 4 total", self._list_grows),
            Step("Universal booking endpoint works for grooming", self._universal_booking),
            Step("Booking confirmation ID is returned", self._booking_has_id),
        ]

    async def _list_appointments(self):
        appts = await cl.get_grooming_appointments(TID)
        assert len(appts) >= 1
        assert any(a["customer_name"] == "Emma Wilson" for a in appts)

    async def _dog_details(self):
        appts = await cl.get_grooming_appointments(TID)
        emma = next(a for a in appts if a["customer_name"] == "Emma Wilson")
        assert emma.get("dog_name") == "Buddy"
        assert emma.get("breed") == "Golden Retriever"

    async def _appointment_status(self):
        appts = await cl.get_grooming_appointments(TID)
        assert appts[0]["status"] == "scheduled"

    async def _book_full_groom(self):
        result = await cl.create_grooming_appointment({
            "tenant_id": TID, "customer_name": "Jake Brown",
            "phone": "555-100-0001", "service_type": "Full Groom",
            "requested_date": "2026-07-01", "dog_name": "Max", "breed": "Labrador"
        })
        assert "id" in result and result["customer_name"] == "Jake Brown"

    async def _book_bath_trim(self):
        result = await cl.create_grooming_appointment({
            "tenant_id": TID, "customer_name": "Lisa Park",
            "phone": "555-100-0002", "service_type": "Bath & Trim",
            "requested_date": "2026-07-02", "dog_name": "Bella", "breed": "Poodle"
        })
        assert result["service_type"] == "Bath & Trim"

    async def _book_nail_clip(self):
        result = await cl.create_grooming_appointment({
            "tenant_id": TID, "customer_name": "Tom Davis",
            "phone": "555-100-0003", "service_type": "Nail Clip",
            "requested_date": "2026-07-03"
        })
        assert "id" in result

    async def _book_no_breed(self):
        result = await cl.create_grooming_appointment({
            "tenant_id": TID, "customer_name": "Amy Chen",
            "phone": "555-100-0004", "service_type": "De-shedding Treatment",
            "requested_date": "2026-07-05", "dog_name": "Milo"
        })
        assert "id" in result

    async def _list_grows(self):
        before = len(await cl.get_grooming_appointments(TID))
        await cl.create_grooming_appointment({
            "tenant_id": TID, "customer_name": "Verify User",
            "phone": "555-100-0099", "service_type": "Full Groom",
            "requested_date": "2026-07-10"
        })
        after = await cl.get_grooming_appointments(TID)
        assert len(after) == before + 1

    async def _universal_booking(self):
        result = await cl.submit_booking(TID, "grooming", {
            "customer_name": "Universal Test", "customer_phone": "555-100-0010",
            "service_type": "Full Groom", "requested_date": "2026-07-20"
        })
        assert result["success"] is True

    async def _booking_has_id(self):
        result = await cl.submit_booking(TID, "grooming", {
            "customer_name": "ID Test", "customer_phone": "555-100-0011",
            "service_type": "Bath", "requested_date": "2026-07-21"
        })
        assert "booking" in result and "id" in result["booking"]
