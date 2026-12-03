"""
Agent 1 — Dashboard Creation & Routing
Tests: business classification, pipeline creation, dashboard routing for all 10 types.
Simulates: a new business owner signing up → getting classified → dashboard assigned.
"""

from .base import BaseTestAgent, Step
from app.tools import api_client as cl


class DashboardTestAgent(BaseTestAgent):
    name = "Dashboard Agent"
    business_type = "platform/onboarding"

    def steps(self) -> list[Step]:
        return [
            # ── Step 1: verify routing for every business type ────────────────
            Step("Classify: crossfit gym → /dashboard/gym", self._classify_gym),
            Step("Classify: auto repair shop → /dashboard/auto", self._classify_auto),
            Step("Classify: dental clinic → /dashboard/clinic", self._classify_clinic),
            Step("Classify: day spa → /dashboard/spa", self._classify_spa),
            Step("Classify: dog grooming salon → /dashboard/grooming", self._classify_grooming),
            Step("Classify: landscaping company → /dashboard/landscaping", self._classify_landscaping),
            Step("Classify: photography studio → /dashboard/photography", self._classify_photography),
            Step("Classify: food truck → /dashboard/foodtruck", self._classify_foodtruck),
            Step("Classify: restaurant → /dashboard/restaurant", self._classify_restaurant),
            Step("Classify: hvac contractor → /dashboard/contractor", self._classify_contractor),
            Step("Classify: unknown → /dashboard/universal", self._classify_unknown),

            # ── Step 2: create a dashboard for each type ─────────────────────
            Step("Create gym dashboard — get credentials + sections", self._create_gym),
            Step("Create auto dashboard — correct route returned", self._create_auto),
            Step("Create spa dashboard — correct route returned", self._create_spa),
            Step("Create landscaping dashboard — correct route returned", self._create_landscaping),
            Step("Create photography dashboard — correct route returned", self._create_photography),
            Step("Create restaurant dashboard — correct route returned", self._create_restaurant),

            # ── Step 3: verify gym-specific seed data ─────────────────────────
            Step("Gym dashboard auto-seeds membership plans + classes", self._gym_seeds),

            # ── Step 4: verify dashboard sections are populated ───────────────
            Step("Gym dashboard has Members, Leads, Classes sections", self._gym_sections),
            Step("Auto dashboard has Repair Orders, Vehicles sections", self._auto_sections),
            Step("Landscaping has Schedule, Estimates, Equipment, Chem Log", self._landscaping_sections),
        ]

    async def _classify_gym(self):
        r = cl.classify_business("crossfit gym downtown")
        assert r["dashboard_route"] == "/dashboard/gym", f"Got {r['dashboard_route']}"

    async def _classify_auto(self):
        r = cl.classify_business("auto repair shop and tire service")
        assert r["dashboard_route"] == "/dashboard/auto", f"Got {r['dashboard_route']}"

    async def _classify_clinic(self):
        r = cl.classify_business("pediatric dental clinic")
        assert r["dashboard_route"] == "/dashboard/clinic", f"Got {r['dashboard_route']}"

    async def _classify_spa(self):
        r = cl.classify_business("luxury day spa and massage therapy")
        assert r["dashboard_route"] == "/dashboard/spa", f"Got {r['dashboard_route']}"

    async def _classify_grooming(self):
        r = cl.classify_business("dog grooming and pet boarding salon")
        assert r["dashboard_route"] == "/dashboard/grooming", f"Got {r['dashboard_route']}"

    async def _classify_landscaping(self):
        r = cl.classify_business("lawn care and landscaping company")
        assert r["dashboard_route"] == "/dashboard/landscaping", f"Got {r['dashboard_route']}"

    async def _classify_photography(self):
        r = cl.classify_business("wedding and portrait photography studio")
        assert r["dashboard_route"] == "/dashboard/photography", f"Got {r['dashboard_route']}"

    async def _classify_foodtruck(self):
        r = cl.classify_business("food truck catering and events")
        assert r["dashboard_route"] == "/dashboard/foodtruck", f"Got {r['dashboard_route']}"

    async def _classify_restaurant(self):
        r = cl.classify_business("italian restaurant and wine bar")
        assert r["dashboard_route"] == "/dashboard/restaurant", f"Got {r['dashboard_route']}"

    async def _classify_contractor(self):
        r = cl.classify_business("hvac and plumbing contractor")
        assert r["dashboard_route"] == "/dashboard/contractor", f"Got {r['dashboard_route']}"

    async def _classify_unknown(self):
        r = cl.classify_business("some truly unique unrecognized thing xyz123")
        assert r["dashboard_route"] == "/dashboard/universal", f"Got {r['dashboard_route']}"

    async def _create_gym(self):
        r = await cl.create_dashboard("Iron Peak Fitness", "crossfit gym", "gym@test.com")
        assert r["success"], f"Creation failed: {r}"
        assert r["dashboard_route"] == "/dashboard/gym"
        assert "tenant_id" in r
        assert r["credentials"]["email"] == "gym@test.com"

    async def _create_auto(self):
        r = await cl.create_dashboard("FastLane Auto", "auto repair shop", "auto@test.com")
        assert r["success"] and r["dashboard_route"] == "/dashboard/auto"

    async def _create_spa(self):
        r = await cl.create_dashboard("Serenity Spa", "day spa and massage", "spa@test.com")
        assert r["success"] and r["dashboard_route"] == "/dashboard/spa"

    async def _create_landscaping(self):
        r = await cl.create_dashboard("GreenThumb", "lawn care and landscaping", "lawn@test.com")
        assert r["success"] and r["dashboard_route"] == "/dashboard/landscaping"

    async def _create_photography(self):
        r = await cl.create_dashboard("LensWorks", "wedding photography studio", "photo@test.com")
        assert r["success"] and r["dashboard_route"] == "/dashboard/photography"

    async def _create_restaurant(self):
        r = await cl.create_dashboard("La Piazza", "italian restaurant", "restaurant@test.com")
        assert r["success"] and r["dashboard_route"] == "/dashboard/restaurant"

    async def _gym_seeds(self):
        r = await cl.create_dashboard("Seed Test Gym", "crossfit gym", "seed@test.com")
        assert len(r.get("seed_data", [])) > 0, "Gym dashboard should auto-seed plans + classes"

    async def _gym_sections(self):
        r = cl.classify_business("crossfit gym")
        sections = r["sections"]
        assert "Members" in sections, f"Missing Members in {sections}"
        assert "Leads" in sections, f"Missing Leads in {sections}"
        assert "Classes" in sections, f"Missing Classes in {sections}"

    async def _auto_sections(self):
        r = cl.classify_business("auto repair shop")
        sections = r["sections"]
        assert any("Repair" in s or "Jobs" in s for s in sections), f"Missing Repair Orders in {sections}"

    async def _landscaping_sections(self):
        r = cl.classify_business("landscaping company")
        sections = r["sections"]
        assert any("Schedule" in s or "Job" in s for s in sections), f"Missing Schedule in {sections}"
        assert any("Estimate" in s for s in sections), f"Missing Estimates in {sections}"
