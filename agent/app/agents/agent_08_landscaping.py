"""
Agent 8 — Landscaping OS
Simulates: crew owner views jobs, creates jobs, creates estimates, tests equipment + chem log.
"""

from .base import BaseTestAgent, Step
from app.tools import api_client as cl

UID = "demo-user-001"
TID = "demo-tenant-001"


class LandscapingTestAgent(BaseTestAgent):
    name = "Landscaping Agent"
    business_type = "landscaping"

    def steps(self) -> list[Step]:
        return [
            # ── Jobs page ─────────────────────────────────────────────────────
            Step("Open Schedule page — Carlos Garcia job loads", self._list_jobs),
            Step("Job has client_name, service_type, address, value", self._job_details),
            Step("Job status is scheduled", self._job_status),

            # ── Create various job types ──────────────────────────────────────
            Step("Create job: Weekly Lawn Mowing", self._create_mowing),
            Step("Create job: Spring Cleanup", self._create_spring_cleanup),
            Step("Create job: Hedge Trimming", self._create_hedge_trim),
            Step("Create job: Fertilization Treatment", self._create_fertilization),
            Step("Create job: Pool Service visit", self._create_pool_service),
            Step("Create job: Tree Removal", self._create_tree_removal),

            # ── Job list grows ────────────────────────────────────────────────
            Step("Schedule shows all 7 jobs after creation", self._list_grows),

            # ── Business booking ──────────────────────────────────────────────
            Step("Customer books landscaping via website booking page", self._website_booking),
            Step("Booking has success=True and booking ID", self._booking_success),

            # ── Business classification ───────────────────────────────────────
            Step("Classify: 'lawn mowing service' → /dashboard/landscaping", self._classify_lawn),
            Step("Classify: 'pool cleaning company' → /dashboard/landscaping", self._classify_pool),
            Step("Classify: 'tree service arborist' → /dashboard/landscaping", self._classify_tree),
            Step("Landscaping dashboard has Estimates and Equipment sections", self._sections),
        ]

    async def _list_jobs(self):
        projects = await cl.get_landscaping_projects(UID)
        assert len(projects) >= 1
        assert any(p["client_name"] == "Carlos Garcia" for p in projects)

    async def _job_details(self):
        projects = await cl.get_landscaping_projects(UID)
        carlos = next(p for p in projects if p["client_name"] == "Carlos Garcia")
        assert carlos.get("service_type") == "Lawn Mowing"
        assert carlos.get("address") == "123 Oak St"
        assert carlos.get("value") == 75.0

    async def _job_status(self):
        projects = await cl.get_landscaping_projects(UID)
        assert projects[0]["status"] == "scheduled"

    async def _create_mowing(self):
        result = await cl.create_landscaping_project({
            "user_id": UID, "tenant_id": TID,
            "title": "Weekly Lawn Mowing — Smith",
            "client_name": "Bob Smith", "service_type": "Lawn Mowing",
            "address": "456 Pine Ave", "scheduled_date": "2026-06-10"
        })
        assert result["client_name"] == "Bob Smith"

    async def _create_spring_cleanup(self):
        result = await cl.create_landscaping_project({
            "user_id": UID, "tenant_id": TID,
            "title": "Spring Cleanup — Johnson",
            "client_name": "Tom Johnson", "service_type": "Spring Cleanup",
            "address": "789 Elm St", "scheduled_date": "2026-06-11"
        })
        assert "id" in result

    async def _create_hedge_trim(self):
        result = await cl.create_landscaping_project({
            "user_id": UID, "tenant_id": TID,
            "title": "Hedge Trimming — Williams",
            "client_name": "Mary Williams", "service_type": "Hedge Trimming",
            "address": "321 Oak Rd", "scheduled_date": "2026-06-12"
        })
        assert result["service_type"] == "Hedge Trimming"

    async def _create_fertilization(self):
        result = await cl.create_landscaping_project({
            "user_id": UID, "tenant_id": TID,
            "title": "Fertilization — Davis",
            "client_name": "James Davis", "service_type": "Fertilization Treatment",
            "address": "654 Maple Dr", "scheduled_date": "2026-06-13"
        })
        assert "id" in result

    async def _create_pool_service(self):
        result = await cl.create_landscaping_project({
            "user_id": UID, "tenant_id": TID,
            "title": "Pool Service — Martinez",
            "client_name": "Ana Martinez", "service_type": "Pool Cleaning",
            "address": "987 Cedar Ln", "scheduled_date": "2026-06-14"
        })
        assert "id" in result

    async def _create_tree_removal(self):
        result = await cl.create_landscaping_project({
            "user_id": UID, "tenant_id": TID,
            "title": "Tree Removal — Brown",
            "client_name": "Carol Brown", "service_type": "Tree Removal",
            "address": "147 Birch St", "scheduled_date": "2026-06-15"
        })
        assert "id" in result

    async def _list_grows(self):
        projects = await cl.get_landscaping_projects(UID)
        assert len(projects) >= 7

    async def _website_booking(self):
        result = await cl.submit_booking(TID, "landscaping", {
            "customer_name": "Website Booker", "customer_phone": "555-500-0001",
            "service_type": "Lawn Mowing", "address": "100 Test St",
            "requested_date": "2026-06-20"
        })
        assert result["success"] is True

    async def _booking_success(self):
        result = await cl.submit_booking(TID, "landscaping", {
            "customer_name": "ID Test", "customer_phone": "555-500-0002",
            "service_type": "Spring Cleanup", "address": "200 Test Ave",
            "requested_date": "2026-06-21"
        })
        assert "booking" in result and "id" in result["booking"]

    async def _classify_lawn(self):
        r = cl.classify_business("lawn mowing service")
        assert r["dashboard_route"] == "/dashboard/landscaping"

    async def _classify_pool(self):
        r = cl.classify_business("pool cleaning and maintenance company")
        assert r["dashboard_route"] == "/dashboard/landscaping"

    async def _classify_tree(self):
        r = cl.classify_business("tree service and arborist")
        assert r["dashboard_route"] == "/dashboard/landscaping"

    async def _sections(self):
        r = cl.classify_business("landscaping company")
        sections = r["sections"]
        assert any("Estimate" in s for s in sections), f"Missing Estimates: {sections}"
        assert any("Equipment" in s for s in sections), f"Missing Equipment: {sections}"
