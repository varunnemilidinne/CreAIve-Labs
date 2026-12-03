"""
Agent 10 — Restaurant OS
Simulates: host opens reservations, books tables, various party sizes and times.
"""

from .base import BaseTestAgent, Step
from app.tools import api_client as cl

TID = "demo-tenant-001"


class RestaurantTestAgent(BaseTestAgent):
    name = "Restaurant Agent"
    business_type = "restaurant"

    def steps(self) -> list[Step]:
        return [
            Step("Open Reservations page — Robert Smith loads", self._list_reservations),
            Step("Robert Smith is party of 4 at 7 PM, confirmed", self._reservation_details),
            Step("Book table: party of 2 for dinner", self._book_party_2),
            Step("Book table: party of 8 for family dinner", self._book_party_8),
            Step("Book table: party of 1 (solo diner)", self._book_solo),
            Step("Book table: party of 12 (large group)", self._book_large_group),
            Step("Book table: lunch reservation 12 PM", self._book_lunch),
            Step("Book table: brunch reservation 10 AM", self._book_brunch),
            Step("Special requests field works (birthday, allergy)", self._book_with_requests),
            Step("List grows after 7 new reservations", self._list_grows),
            Step("Universal booking endpoint works for restaurant", self._universal_booking),
            Step("Classify: 'italian restaurant' → /dashboard/restaurant", self._classify_restaurant),
            Step("Classify: 'coffee shop' → /dashboard/restaurant", self._classify_cafe),
            Step("Classify: 'pizza place' → /dashboard/restaurant", self._classify_pizza),
            Step("Restaurant NOT misclassified as food truck", self._not_foodtruck),
            Step("Booking returns confirmation ID", self._booking_has_id),
        ]

    async def _list_reservations(self):
        reservations = await cl.get_restaurant_reservations(TID)
        assert len(reservations) >= 1
        assert any(r["customer_name"] == "Robert Smith" for r in reservations)

    async def _reservation_details(self):
        reservations = await cl.get_restaurant_reservations(TID)
        robert = next(r for r in reservations if r["customer_name"] == "Robert Smith")
        assert robert["party_size"] == 4
        assert robert["time"] == "7:00 PM"
        assert robert["status"] == "confirmed"

    async def _book_party_2(self):
        result = await cl.create_restaurant_reservation({
            "tenant_id": TID, "customer_name": "Emily Davis",
            "phone": "555-700-0001", "party_size": 2,
            "date": "2026-06-20", "time": "7:00 PM"
        })
        assert result["party_size"] == 2

    async def _book_party_8(self):
        result = await cl.create_restaurant_reservation({
            "tenant_id": TID, "customer_name": "The Johnson Family",
            "phone": "555-700-0002", "party_size": 8,
            "date": "2026-06-21", "time": "6:30 PM"
        })
        assert result["party_size"] == 8

    async def _book_solo(self):
        result = await cl.create_restaurant_reservation({
            "tenant_id": TID, "customer_name": "John Doe",
            "phone": "555-700-0003", "party_size": 1,
            "date": "2026-06-22", "time": "12:00 PM"
        })
        assert result["party_size"] == 1

    async def _book_large_group(self):
        result = await cl.create_restaurant_reservation({
            "tenant_id": TID, "customer_name": "Company Team Dinner",
            "phone": "555-700-0004", "party_size": 12,
            "date": "2026-06-25", "time": "7:00 PM"
        })
        assert result["party_size"] == 12

    async def _book_lunch(self):
        result = await cl.create_restaurant_reservation({
            "tenant_id": TID, "customer_name": "Lunch Guest",
            "phone": "555-700-0005", "party_size": 3,
            "date": "2026-06-26", "time": "12:00 PM"
        })
        assert "id" in result

    async def _book_brunch(self):
        result = await cl.create_restaurant_reservation({
            "tenant_id": TID, "customer_name": "Brunch Group",
            "phone": "555-700-0006", "party_size": 5,
            "date": "2026-06-28", "time": "10:00 AM"
        })
        assert "id" in result

    async def _book_with_requests(self):
        result = await cl.create_restaurant_reservation({
            "tenant_id": TID, "customer_name": "Birthday Guest",
            "phone": "555-700-0007", "party_size": 6,
            "date": "2026-06-30", "time": "7:30 PM",
            "special_requests": "Birthday celebration, nut allergy"
        })
        assert "id" in result

    async def _list_grows(self):
        reservations = await cl.get_restaurant_reservations(TID)
        assert len(reservations) >= 8

    async def _universal_booking(self):
        result = await cl.submit_booking(TID, "restaurant", {
            "customer_name": "Universal Test", "customer_phone": "555-700-0010",
            "party_size": 4, "date": "2026-07-01", "time": "6:00 PM"
        })
        assert result["success"] is True

    async def _classify_restaurant(self):
        r = cl.classify_business("fine dining italian restaurant")
        assert r["dashboard_route"] == "/dashboard/restaurant"

    async def _classify_cafe(self):
        r = cl.classify_business("coffee shop and bakery")
        assert r["dashboard_route"] == "/dashboard/restaurant"

    async def _classify_pizza(self):
        r = cl.classify_business("pizza delivery and dine-in")
        assert r["dashboard_route"] == "/dashboard/restaurant"

    async def _not_foodtruck(self):
        r = cl.classify_business("italian restaurant")
        assert r["dashboard_route"] != "/dashboard/foodtruck", "Restaurant should NOT map to food truck"

    async def _booking_has_id(self):
        result = await cl.submit_booking(TID, "restaurant", {
            "customer_name": "ID Test", "customer_phone": "555-700-0020",
            "party_size": 2, "date": "2026-07-05", "time": "8:00 PM"
        })
        assert "booking" in result and "id" in result["booking"]
