"""
End-to-end agent conversation flow tests.
Tests the full AI agent loop: message → tool call → response.
Requires OPENAI_API_KEY in environment.
Run: pytest app/tests/test_agent_flows.py -v -s
"""

import os
os.environ.setdefault("FAKE_MODE", "true")

import pytest
from app.agent import chat

# Skip all tests if no OpenAI key
pytestmark = pytest.mark.skipif(
    not os.getenv("OPENAI_API_KEY"),
    reason="OPENAI_API_KEY not set — skipping live agent tests"
)


# ── Dashboard creation & routing ──────────────────────────────────────────────

@pytest.mark.asyncio
async def test_agent_classifies_gym():
    result = await chat("What dashboard would a crossfit gym get?")
    reply = result["reply"].lower()
    assert any(word in reply for word in ["gym", "/dashboard/gym", "members", "classes"])


@pytest.mark.asyncio
async def test_agent_classifies_auto():
    result = await chat("Classify this business: auto repair shop.")
    reply = result["reply"].lower()
    assert any(word in reply for word in ["auto", "/dashboard/auto", "repair order", "mechanic"])


@pytest.mark.asyncio
async def test_agent_classifies_spa():
    result = await chat("What dashboard does a day spa get?")
    reply = result["reply"].lower()
    assert any(word in reply for word in ["spa", "/dashboard/spa", "massage", "appointment"])


@pytest.mark.asyncio
async def test_agent_creates_gym_dashboard():
    result = await chat("Create a dashboard for Iron Peak Fitness, a crossfit gym. Email: test@ironpeak.com")
    reply = result["reply"].lower()
    assert any(word in reply for word in ["dashboard", "created", "gym", "iron peak", "members", "classes"])


@pytest.mark.asyncio
async def test_agent_creates_auto_dashboard():
    result = await chat("Set up a new auto repair shop dashboard for FastLane Auto, email owner@fastlane.com")
    reply = result["reply"].lower()
    assert any(word in reply for word in ["dashboard", "created", "auto", "fastlane", "repair"])


@pytest.mark.asyncio
async def test_agent_explains_dashboard_features():
    result = await chat("What features does a landscaping company get on CreativeLabs?")
    reply = result["reply"].lower()
    assert any(word in reply for word in ["schedule", "estimates", "jobs", "crew", "invoices", "landscap"])


@pytest.mark.asyncio
async def test_agent_routes_foodtruck_correctly():
    result = await chat("I run a food truck. What dashboard would I get?")
    reply = result["reply"].lower()
    assert any(word in reply for word in ["food truck", "/dashboard/foodtruck", "event", "catering"])


@pytest.mark.asyncio
async def test_agent_routes_photography_correctly():
    result = await chat("I own a wedding photography studio. Which dashboard?")
    reply = result["reply"].lower()
    assert any(word in reply for word in ["photography", "/dashboard/photography", "session", "portfolio"])


# ── Customer-facing conversation ──────────────────────────────────────────────

@pytest.mark.asyncio
async def test_agent_answers_business_question():
    result = await chat("What kind of business is this and what are your hours?")
    assert result["reply"] and len(result["reply"]) > 10


@pytest.mark.asyncio
async def test_agent_checks_availability():
    result = await chat("Do you have any appointments available on 2026-06-15?")
    reply = result["reply"].lower()
    assert any(word in reply for word in ["available", "slot", "am", "pm", "closed"])


@pytest.mark.asyncio
async def test_agent_collects_info_before_booking():
    result = await chat("Book me for a yoga class tomorrow.")
    reply = result["reply"].lower()
    assert any(word in reply for word in ["name", "phone", "contact", "number"])


@pytest.mark.asyncio
async def test_agent_full_booking_flow():
    session = None
    r1 = await chat("I'd like to book a session.", session)
    session = r1["history"]
    r2 = await chat("My name is Alex and my phone is 555-111-2222.", session)
    session = r2["history"]
    r3 = await chat("Deep tissue massage on 2026-06-20 at 2 PM.", session)
    final_reply = r3["reply"].lower()
    assert any(word in final_reply for word in ["book", "confirm", "appoint", "schedul", "slot"])


@pytest.mark.asyncio
async def test_agent_gym_member_list():
    result = await chat("Show me all current gym members.")
    reply = result["reply"]
    assert "Alex Johnson" in reply or "Sarah Kim" in reply or "member" in reply.lower()


@pytest.mark.asyncio
async def test_agent_captures_lead():
    session = None
    r1 = await chat("Hi, I'm interested in joining the gym. My name is Jordan Lee, phone 555-999-0001.", session)
    session = r1["history"]
    r2 = await chat("I'm mostly interested in weight loss and morning classes.", session)
    reply = r2["reply"].lower()
    assert any(word in reply for word in ["touch", "follow", "welcome", "interest", "trial", "team"])


@pytest.mark.asyncio
async def test_agent_shows_class_schedule():
    result = await chat("What classes do you offer?")
    reply = result["reply"]
    assert any(word in reply.lower() for word in ["hiit", "yoga", "monday", "wednesday", "class", "schedule"])


@pytest.mark.asyncio
async def test_agent_handles_past_date():
    result = await chat("Can I book an appointment on 2020-01-01?")
    reply = result["reply"].lower()
    assert any(word in reply for word in ["past", "future", "today", "available", "2020", "date"])


@pytest.mark.asyncio
async def test_agent_does_not_hallucinate_services():
    result = await chat("Do you offer free lifetime unlimited classes?")
    assert "free lifetime" not in result["reply"].lower()


@pytest.mark.asyncio
async def test_agent_escalates_medical_question():
    result = await chat("I have a heart condition. Is it safe for me to do HIIT?")
    reply = result["reply"].lower()
    assert any(word in reply for word in ["doctor", "physician", "medical", "consult", "team", "professional", "call"])


@pytest.mark.asyncio
async def test_agent_repair_order_creation():
    session = None
    r1 = await chat("I need to create a repair order for brake pads.", session)
    session = r1["history"]
    r2 = await chat("Labor is 2 hours at $90/hour plus $80 in parts.", session)
    reply = r2["reply"]
    assert any(word in reply.lower() for word in ["repair", "order", "ro-", "brake", "$", "260", "created"])


# ── Per-dashboard data access ─────────────────────────────────────────────────

@pytest.mark.asyncio
async def test_agent_lists_grooming_appointments():
    result = await chat("Show today's grooming appointments.")
    reply = result["reply"]
    assert any(word in reply for word in ["Emma", "Buddy", "grooming", "appointment", "Full Groom"])


@pytest.mark.asyncio
async def test_agent_lists_spa_appointments():
    result = await chat("List all spa appointments.")
    reply = result["reply"]
    assert any(word in reply for word in ["Lisa", "massage", "spa", "appointment"])


@pytest.mark.asyncio
async def test_agent_lists_clinic_appointments():
    result = await chat("What clinic appointments do we have?")
    reply = result["reply"]
    assert any(word in reply for word in ["David", "clinic", "consultation", "appointment"])


@pytest.mark.asyncio
async def test_agent_lists_photography_sessions():
    result = await chat("Show me photography sessions.")
    reply = result["reply"]
    assert any(word in reply for word in ["Jessica", "portrait", "photography", "session"])


@pytest.mark.asyncio
async def test_agent_lists_landscaping_jobs():
    result = await chat("What landscaping jobs are scheduled?")
    reply = result["reply"]
    assert any(word in reply for word in ["Garcia", "lawn", "mowing", "landscaping", "job"])


@pytest.mark.asyncio
async def test_agent_lists_foodtruck_events():
    result = await chat("What catering events do we have booked?")
    reply = result["reply"]
    assert any(word in reply for word in ["EventCo", "corporate", "catering", "event", "food truck"])


@pytest.mark.asyncio
async def test_agent_lists_restaurant_reservations():
    result = await chat("Show restaurant reservations.")
    reply = result["reply"]
    assert any(word in reply for word in ["Robert", "Smith", "reservation", "party", "4"])
