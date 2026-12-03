"""
Agent 6 — Clinic OS (dental, chiro, medical, physical therapy, urgent care)
Simulates: receptionist opens appointments, books patients, handles multiple service types.
"""

from .base import BaseTestAgent, Step
from app.tools import api_client as cl

TID = "demo-tenant-001"


class ClinicTestAgent(BaseTestAgent):
    name = "Clinic Agent"
    business_type = "clinic"

    def steps(self) -> list[Step]:
        return [
            Step("Open Appointments page — David Park loads", self._list_appointments),
            Step("David Park is Consultation status=pending", self._patient_details),
            Step("Book: Teeth Cleaning for new patient", self._book_teeth_cleaning),
            Step("Book: X-Ray appointment", self._book_xray),
            Step("Book: Follow-up appointment", self._book_followup),
            Step("Book: Emergency consultation", self._book_emergency),
            Step("Book: Physical therapy session", self._book_pt),
            Step("List grows correctly after bookings", self._list_grows),
            Step("Patient name field (not customer_name) works", self._patient_name_field),
            Step("Universal booking endpoint works for clinic", self._universal_booking),
            Step("Booking confirmation has ID", self._booking_has_id),
        ]

    async def _list_appointments(self):
        appts = await cl.get_clinic_appointments(TID)
        assert len(appts) >= 1
        assert any(a["patient_name"] == "David Park" for a in appts)

    async def _patient_details(self):
        appts = await cl.get_clinic_appointments(TID)
        david = next(a for a in appts if a["patient_name"] == "David Park")
        assert david["service_type"] == "Consultation"
        assert david["status"] == "pending"

    async def _book_teeth_cleaning(self):
        result = await cl.create_clinic_appointment({
            "tenant_id": TID, "patient_name": "Maria Lopez",
            "phone": "555-300-0001", "service_type": "Teeth Cleaning",
            "requested_date": "2026-07-05"
        })
        assert result["patient_name"] == "Maria Lopez"

    async def _book_xray(self):
        result = await cl.create_clinic_appointment({
            "tenant_id": TID, "patient_name": "James Wilson",
            "phone": "555-300-0002", "service_type": "Dental X-Ray",
            "requested_date": "2026-07-06"
        })
        assert "id" in result

    async def _book_followup(self):
        result = await cl.create_clinic_appointment({
            "tenant_id": TID, "patient_name": "Sandra Kim",
            "phone": "555-300-0003", "service_type": "Follow-Up",
            "requested_date": "2026-07-07"
        })
        assert result["service_type"] == "Follow-Up"

    async def _book_emergency(self):
        result = await cl.create_clinic_appointment({
            "tenant_id": TID, "patient_name": "Robert Chen",
            "phone": "555-300-0004", "service_type": "Emergency Consultation",
            "requested_date": "2026-07-08"
        })
        assert "id" in result

    async def _book_pt(self):
        result = await cl.create_clinic_appointment({
            "tenant_id": TID, "patient_name": "Ashley Turner",
            "phone": "555-300-0005", "service_type": "Physical Therapy Session",
            "requested_date": "2026-07-09"
        })
        assert "id" in result

    async def _list_grows(self):
        before = len(await cl.get_clinic_appointments(TID))
        await cl.create_clinic_appointment({
            "tenant_id": TID, "patient_name": "Verify Patient", "phone": "555-300-0099",
            "service_type": "Test", "requested_date": "2026-07-15"
        })
        after = await cl.get_clinic_appointments(TID)
        assert len(after) == before + 1

    async def _patient_name_field(self):
        result = await cl.create_clinic_appointment({
            "tenant_id": TID, "patient_name": "Field Test Patient",
            "phone": "555-300-0010", "service_type": "Consultation",
            "requested_date": "2026-07-20"
        })
        assert "patient_name" in result

    async def _universal_booking(self):
        result = await cl.submit_booking(TID, "clinic", {
            "patient_name": "Clinic Test", "customer_phone": "555-300-0011",
            "service_type": "Consultation", "requested_date": "2026-07-25"
        })
        assert result["success"] is True

    async def _booking_has_id(self):
        result = await cl.submit_booking(TID, "clinic", {
            "patient_name": "ID Test", "customer_phone": "555-300-0012",
            "service_type": "Follow-Up", "requested_date": "2026-07-26"
        })
        assert "booking" in result and "id" in result["booking"]
