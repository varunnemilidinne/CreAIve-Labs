"""
Agent 5 — Spa / Medspa OS
Simulates: owner views appointments, books various services, time slot management.
"""

from .base import BaseTestAgent, Step
from app.tools import api_client as cl

TID = "demo-tenant-001"


class SpaTestAgent(BaseTestAgent):
    name = "Spa Agent"
    business_type = "spa/medspa"

    def steps(self) -> list[Step]:
        return [
            Step("Open Appointments page — Lisa Chen loads", self._list_appointments),
            Step("Lisa's appointment is Swedish Massage", self._service_details),
            Step("Appointment has requested_time field", self._has_time),
            Step("Book: Hot Stone Massage at 2pm", self._book_hot_stone),
            Step("Book: Deep Tissue Massage at 10am", self._book_deep_tissue),
            Step("Book: Facial Treatment at 11am", self._book_facial),
            Step("Book: Couples Massage — two people, one slot", self._book_couples),
            Step("Book: Botox consultation (medspa service)", self._book_medspa),
            Step("List grows after 5 new bookings", self._list_grows),
            Step("Universal booking works for spa", self._universal_booking),
            Step("Universal booking works for medspa", self._universal_booking_medspa),
        ]

    async def _list_appointments(self):
        appts = await cl.get_spa_appointments(TID)
        assert len(appts) >= 1
        assert any(a["customer_name"] == "Lisa Chen" for a in appts)

    async def _service_details(self):
        appts = await cl.get_spa_appointments(TID)
        lisa = next(a for a in appts if a["customer_name"] == "Lisa Chen")
        assert lisa["service_type"] == "Swedish Massage"

    async def _has_time(self):
        appts = await cl.get_spa_appointments(TID)
        assert "requested_time" in appts[0]

    async def _book_hot_stone(self):
        result = await cl.create_spa_appointment({
            "tenant_id": TID, "customer_name": "Amy Patel",
            "phone": "555-200-0001", "service_type": "Hot Stone Massage",
            "requested_date": "2026-07-05", "requested_time": "14:00"
        })
        assert result["service_type"] == "Hot Stone Massage"

    async def _book_deep_tissue(self):
        result = await cl.create_spa_appointment({
            "tenant_id": TID, "customer_name": "Brian Wong",
            "phone": "555-200-0002", "service_type": "Deep Tissue Massage",
            "requested_date": "2026-07-06", "requested_time": "10:00"
        })
        assert "id" in result

    async def _book_facial(self):
        result = await cl.create_spa_appointment({
            "tenant_id": TID, "customer_name": "Chloe Davis",
            "phone": "555-200-0003", "service_type": "Hydrating Facial",
            "requested_date": "2026-07-07", "requested_time": "11:00"
        })
        assert result["service_type"] == "Hydrating Facial"

    async def _book_couples(self):
        result = await cl.create_spa_appointment({
            "tenant_id": TID, "customer_name": "Mark & Sarah Johnson",
            "phone": "555-200-0004", "service_type": "Couples Massage",
            "requested_date": "2026-07-08", "requested_time": "13:00"
        })
        assert "id" in result

    async def _book_medspa(self):
        result = await cl.create_spa_appointment({
            "tenant_id": TID, "customer_name": "Diana Ross",
            "phone": "555-200-0005", "service_type": "Botox Consultation",
            "requested_date": "2026-07-10", "requested_time": "09:00"
        })
        assert "id" in result

    async def _list_grows(self):
        before = len(await cl.get_spa_appointments(TID))
        await cl.create_spa_appointment({
            "tenant_id": TID, "customer_name": "Verify", "phone": "555-200-0099",
            "service_type": "Test", "requested_date": "2026-07-15", "requested_time": "10:00"
        })
        after = await cl.get_spa_appointments(TID)
        assert len(after) == before + 1

    async def _universal_booking(self):
        result = await cl.submit_booking(TID, "spa", {
            "customer_name": "Spa Test", "customer_phone": "555-200-0010",
            "service_type": "Swedish Massage", "requested_date": "2026-07-20"
        })
        assert result["success"] is True

    async def _universal_booking_medspa(self):
        result = await cl.submit_booking(TID, "medspa", {
            "customer_name": "Medspa Test", "customer_phone": "555-200-0011",
            "service_type": "Laser Treatment", "requested_date": "2026-07-22"
        })
        assert result["success"] is True
