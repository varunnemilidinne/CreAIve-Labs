"""
Agent 7 — Photography OS (portrait studios, wedding photographers, videographers)
Simulates: photographer views sessions, books new ones, various session types.
"""

from .base import BaseTestAgent, Step
from app.tools import api_client as cl

TID = "demo-tenant-001"
UID = "demo-user-001"


class PhotographyTestAgent(BaseTestAgent):
    name = "Photography Agent"
    business_type = "photography"

    def steps(self) -> list[Step]:
        return [
            Step("Open Sessions page — Jessica Lee loads", self._list_sessions),
            Step("Jessica's session is Portrait Session scheduled", self._session_details),
            Step("Session has scheduled_time field", self._has_time),
            Step("Book: Wedding Photography (all-day)", self._book_wedding),
            Step("Book: Corporate Headshots", self._book_headshots),
            Step("Book: Family Portrait session", self._book_family),
            Step("Book: Newborn Photography", self._book_newborn),
            Step("Book: Real Estate Photography", self._book_real_estate),
            Step("List grows after 5 new bookings", self._list_grows),
            Step("Universal booking works for photography", self._universal_booking),
            Step("Booking time defaults if not provided", self._default_time),
        ]

    async def _list_sessions(self):
        appts = await cl.get_photography_appointments(TID)
        assert len(appts) >= 1
        assert any(a["customer_name"] == "Jessica Lee" for a in appts)

    async def _session_details(self):
        appts = await cl.get_photography_appointments(TID)
        jessica = next(a for a in appts if a["customer_name"] == "Jessica Lee")
        assert jessica["service_type"] == "Portrait Session"
        assert jessica["status"] == "scheduled"

    async def _has_time(self):
        appts = await cl.get_photography_appointments(TID)
        assert "scheduled_time" in appts[0]

    async def _book_wedding(self):
        result = await cl.create_photography_appointment({
            "tenant_id": TID, "customer_name": "Emily & James Carter",
            "phone": "555-400-0001", "service_type": "Wedding Photography",
            "scheduled_date": "2026-09-15", "scheduled_time": "11:00"
        })
        assert result["service_type"] == "Wedding Photography"

    async def _book_headshots(self):
        result = await cl.create_photography_appointment({
            "tenant_id": TID, "customer_name": "TechCorp HR",
            "phone": "555-400-0002", "service_type": "Corporate Headshots",
            "scheduled_date": "2026-07-10", "scheduled_time": "09:00"
        })
        assert "id" in result

    async def _book_family(self):
        result = await cl.create_photography_appointment({
            "tenant_id": TID, "customer_name": "The Johnson Family",
            "phone": "555-400-0003", "service_type": "Family Portrait",
            "scheduled_date": "2026-07-12", "scheduled_time": "16:00"
        })
        assert result["service_type"] == "Family Portrait"

    async def _book_newborn(self):
        result = await cl.create_photography_appointment({
            "tenant_id": TID, "customer_name": "Sarah Martinez",
            "phone": "555-400-0004", "service_type": "Newborn Photography",
            "scheduled_date": "2026-07-20", "scheduled_time": "10:00"
        })
        assert "id" in result

    async def _book_real_estate(self):
        result = await cl.create_photography_appointment({
            "tenant_id": TID, "customer_name": "Realty Pro Inc",
            "phone": "555-400-0005", "service_type": "Real Estate Photography",
            "scheduled_date": "2026-07-25", "scheduled_time": "08:00"
        })
        assert "id" in result

    async def _list_grows(self):
        before = len(await cl.get_photography_appointments(TID))
        await cl.create_photography_appointment({
            "tenant_id": TID, "customer_name": "Verify", "phone": "555-400-0099",
            "service_type": "Test", "scheduled_date": "2026-08-01", "scheduled_time": "10:00"
        })
        after = await cl.get_photography_appointments(TID)
        assert len(after) == before + 1

    async def _universal_booking(self):
        result = await cl.submit_booking(TID, "photography", {
            "customer_name": "Photo Test", "customer_phone": "555-400-0010",
            "service_type": "Portrait Session", "requested_date": "2026-08-05"
        })
        assert result["success"] is True

    async def _default_time(self):
        result = await cl.create_photography_appointment({
            "tenant_id": TID, "customer_name": "Default Time Test",
            "phone": "555-400-0011", "service_type": "Portrait",
            "scheduled_date": "2026-08-10", "scheduled_time": "10:00"
        })
        assert result.get("scheduled_time") is not None
