"""
Agent 3 — Auto Repair OS
Simulates: shop owner opens repair orders, creates a new RO, updates status, calculates totals.
"""

from .base import BaseTestAgent, Step
from app.tools import api_client as cl

UID = "demo-user-001"
TID = "demo-tenant-001"


class AutoTestAgent(BaseTestAgent):
    name = "Auto Repair Agent"
    business_type = "auto repair"

    def steps(self) -> list[Step]:
        return [
            # ── Open Repair Orders page ───────────────────────────────────────
            Step("Open Jobs page — RO-0001 loads (Tom Brady, Camry)", self._list_ros),
            Step("RO-0001 is status=open with total $85", self._ro_details),
            Step("Filter by status=open — returns only open ROs", self._filter_open),
            Step("Filter by status=complete — returns empty list", self._filter_complete),

            # ── Create new repair orders with different calculations ───────────
            Step("Create RO: oil change (1h × $85 + $20 parts = $105)", self._create_ro_oil),
            Step("Create RO: brake job (2h × $90 + $80 parts = $260)", self._create_ro_brakes),
            Step("Create RO: transmission (6h × $95 + $450 parts = $1,020)", self._create_ro_transmission),
            Step("RO numbers increment correctly (RO-0002, RO-0003...)", self._ro_numbers_increment),

            # ── Math accuracy ─────────────────────────────────────────────────
            Step("Labor-only RO: 3h × $100 = $300 (no parts)", self._labor_only),
            Step("Parts-only RO: 0h labor + $150 parts = $150", self._parts_only),
            Step("Zero-cost RO: $0 total possible", self._zero_cost),

            # ── List grows correctly ──────────────────────────────────────────
            Step("After creating 3 ROs, list has 4 total", self._list_grows),
        ]

    async def _list_ros(self):
        ros = await cl.get_repair_orders(UID)
        assert len(ros) >= 1
        tom_ro = next((ro for ro in ros if ro.get("auto_customers", {}).get("name") == "Tom Brady"), None)
        assert tom_ro is not None, "Tom Brady's RO not found"

    async def _ro_details(self):
        ros = await cl.get_repair_orders(UID)
        ro = ros[0]
        assert ro["status"] == "open"
        assert ro["total"] == 85.0
        assert ro["ro_number"] == "RO-0001"

    async def _filter_open(self):
        ros = await cl.get_repair_orders(UID, status="open")
        assert all(ro["status"] == "open" for ro in ros)

    async def _filter_complete(self):
        ros = await cl.get_repair_orders(UID, status="complete")
        assert ros == []

    async def _create_ro_oil(self):
        result = await cl.create_repair_order({
            "user_id": UID, "tenant_id": TID,
            "description": "Oil change + filter",
            "labor_hours": 1.0, "labor_rate": 85.0, "parts_cost": 20.0
        })
        assert result["total"] == 105.0, f"Expected 105.0, got {result['total']}"

    async def _create_ro_brakes(self):
        result = await cl.create_repair_order({
            "user_id": UID, "tenant_id": TID,
            "description": "Front brake pads + rotors",
            "labor_hours": 2.0, "labor_rate": 90.0, "parts_cost": 80.0
        })
        assert result["total"] == 260.0, f"Expected 260.0, got {result['total']}"

    async def _create_ro_transmission(self):
        result = await cl.create_repair_order({
            "user_id": UID, "tenant_id": TID,
            "description": "Transmission rebuild",
            "labor_hours": 6.0, "labor_rate": 95.0, "parts_cost": 450.0
        })
        assert result["total"] == 1020.0, f"Expected 1020.0, got {result['total']}"

    async def _ro_numbers_increment(self):
        before = await cl.get_repair_orders(UID)
        new = await cl.create_repair_order({
            "user_id": UID, "tenant_id": TID, "description": "Test",
            "labor_hours": 1.0, "labor_rate": 50.0, "parts_cost": 0.0
        })
        assert new["ro_number"].startswith("RO-"), f"Bad RO number: {new['ro_number']}"
        num = int(new["ro_number"].split("-")[1])
        assert num == len(before) + 1

    async def _labor_only(self):
        result = await cl.create_repair_order({
            "user_id": UID, "tenant_id": TID, "description": "Diagnosis only",
            "labor_hours": 3.0, "labor_rate": 100.0, "parts_cost": 0.0
        })
        assert result["total"] == 300.0

    async def _parts_only(self):
        result = await cl.create_repair_order({
            "user_id": UID, "tenant_id": TID, "description": "Parts only",
            "labor_hours": 0.0, "labor_rate": 85.0, "parts_cost": 150.0
        })
        assert result["total"] == 150.0

    async def _zero_cost(self):
        result = await cl.create_repair_order({
            "user_id": UID, "tenant_id": TID, "description": "Warranty repair",
            "labor_hours": 0.0, "labor_rate": 85.0, "parts_cost": 0.0
        })
        assert result["total"] == 0.0

    async def _list_grows(self):
        before = await cl.get_repair_orders(UID)
        n = len(before)
        for i in range(3):
            await cl.create_repair_order({
                "user_id": UID, "tenant_id": TID, "description": f"Test RO {i}",
                "labor_hours": 1.0, "labor_rate": 50.0, "parts_cost": 0.0
            })
        after = await cl.get_repair_orders(UID)
        assert len(after) == n + 3
