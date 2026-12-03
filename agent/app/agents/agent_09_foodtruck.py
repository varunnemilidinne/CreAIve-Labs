"""
Agent 9 — Food Truck OS
Simulates: owner views catering events, books new events, handles different event types.
"""

from .base import BaseTestAgent, Step
from app.tools import api_client as cl

TID = "demo-tenant-001"
UID = "demo-user-001"


class FoodTruckTestAgent(BaseTestAgent):
    name = "Food Truck Agent"
    business_type = "food truck"

    def steps(self) -> list[Step]:
        return [
            Step("Open Events page — EventCo Inc loads", self._list_events),
            Step("EventCo event is Corporate Lunch at Downtown Plaza", self._event_details),
            Step("Event has expected_guests=50", self._event_guests),
            Step("Book: Corporate office lunch (100 guests)", self._book_corporate),
            Step("Book: Wedding catering (200 guests)", self._book_wedding),
            Step("Book: Birthday party (30 guests)", self._book_birthday),
            Step("Book: Music festival vendor slot (500 guests)", self._book_festival),
            Step("Book: School event catering (150 guests)", self._book_school),
            Step("List grows after 5 new events", self._list_grows),
            Step("Universal booking works for foodtruck", self._universal_booking),
            Step("Classify: 'food truck catering' → /dashboard/foodtruck", self._classify),
            Step("Classify: 'mobile food cart' → /dashboard/foodtruck", self._classify_cart),
            Step("Food truck NOT misclassified as restaurant", self._not_restaurant),
            Step("Event location field is stored", self._location_stored),
            Step("Booking confirmation has event ID", self._booking_has_id),
        ]

    async def _list_events(self):
        events = await cl.get_foodtruck_events(TID)
        assert len(events) >= 1
        assert any(e["customer_name"] == "EventCo Inc" for e in events)

    async def _event_details(self):
        events = await cl.get_foodtruck_events(TID)
        event = next(e for e in events if e["customer_name"] == "EventCo Inc")
        assert event["service_type"] == "Corporate Lunch"
        assert event["location"] == "Downtown Plaza"

    async def _event_guests(self):
        events = await cl.get_foodtruck_events(TID)
        event = events[0]
        assert event["expected_guests"] == 50

    async def _book_corporate(self):
        result = await cl.create_foodtruck_event({
            "tenant_id": TID, "customer_name": "TechCorp", "phone": "555-600-0001",
            "service_type": "Office Lunch", "scheduled_date": "2026-07-01",
            "location": "100 Tech Plaza", "expected_guests": 100
        })
        assert result["expected_guests"] == 100

    async def _book_wedding(self):
        result = await cl.create_foodtruck_event({
            "tenant_id": TID, "customer_name": "Sarah & Mike Wedding",
            "phone": "555-600-0002", "service_type": "Wedding Catering",
            "scheduled_date": "2026-08-15", "location": "Sunset Gardens",
            "expected_guests": 200
        })
        assert result["service_type"] == "Wedding Catering"

    async def _book_birthday(self):
        result = await cl.create_foodtruck_event({
            "tenant_id": TID, "customer_name": "Johnson Family",
            "phone": "555-600-0003", "service_type": "Birthday Party",
            "scheduled_date": "2026-07-20", "location": "Backyard",
            "expected_guests": 30
        })
        assert "id" in result

    async def _book_festival(self):
        result = await cl.create_foodtruck_event({
            "tenant_id": TID, "customer_name": "Summer Fest Org",
            "phone": "555-600-0004", "service_type": "Festival Vendor",
            "scheduled_date": "2026-08-01", "location": "City Park",
            "expected_guests": 500
        })
        assert result["expected_guests"] == 500

    async def _book_school(self):
        result = await cl.create_foodtruck_event({
            "tenant_id": TID, "customer_name": "Lincoln Elementary",
            "phone": "555-600-0005", "service_type": "School Lunch Event",
            "scheduled_date": "2026-09-10", "location": "School Parking Lot",
            "expected_guests": 150
        })
        assert "id" in result

    async def _list_grows(self):
        events = await cl.get_foodtruck_events(TID)
        assert len(events) >= 6

    async def _universal_booking(self):
        result = await cl.submit_booking(TID, "foodtruck", {
            "customer_name": "Universal Test", "customer_phone": "555-600-0010",
            "event_type": "Corporate Lunch", "requested_date": "2026-09-15"
        })
        assert result["success"] is True

    async def _classify(self):
        r = cl.classify_business("food truck catering and events")
        assert r["dashboard_route"] == "/dashboard/foodtruck"

    async def _classify_cart(self):
        r = cl.classify_business("mobile food cart")
        assert r["dashboard_route"] == "/dashboard/foodtruck"

    async def _not_restaurant(self):
        r = cl.classify_business("food truck catering")
        assert r["dashboard_route"] != "/dashboard/restaurant", "Food truck should NOT map to restaurant"

    async def _location_stored(self):
        result = await cl.create_foodtruck_event({
            "tenant_id": TID, "customer_name": "Loc Test", "phone": "555-600-0020",
            "service_type": "Event", "scheduled_date": "2026-10-01",
            "location": "Test Location 123", "expected_guests": 10
        })
        assert result.get("location") == "Test Location 123"

    async def _booking_has_id(self):
        result = await cl.submit_booking(TID, "foodtruck", {
            "customer_name": "ID Test", "customer_phone": "555-600-0021",
            "event_type": "Party", "requested_date": "2026-10-05"
        })
        assert "booking" in result and "id" in result["booking"]
