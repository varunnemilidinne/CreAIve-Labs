"""
CreativeLabs AI Front Desk Agent
---------------------------------
One agent that works for ANY business type in the CreativeLabs platform.
Handles customer-facing interactions AND tests dashboard creation/onboarding.
"""

from __future__ import annotations

import os
from typing import Optional, List
from agents import Agent, Runner
from .tools.crm_tools import (
    # Core
    get_business_info,
    classify_business_type,
    create_new_dashboard,
    get_dashboard_features,
    check_available_slots,
    book_appointment,
    # Gym
    list_gym_members,
    add_gym_member,
    check_in_gym_member,
    get_gym_schedule,
    capture_gym_lead,
    advance_lead_status,
    # Auto
    list_repair_orders,
    create_repair_order,
    # Grooming
    list_grooming_appointments,
    book_grooming_appointment,
    # Spa
    list_spa_appointments,
    book_spa_appointment,
    # Clinic
    list_clinic_appointments,
    book_clinic_appointment,
    # Photography
    list_photography_sessions,
    book_photography_session,
    # Landscaping
    list_landscaping_jobs,
    create_landscaping_job,
    # Food Truck
    list_foodtruck_events,
    book_foodtruck_event,
    # Restaurant
    list_restaurant_reservations,
    book_restaurant_reservation,
)

FAKE_MODE = os.getenv("FAKE_MODE", "true").lower() == "true"
MODEL = os.getenv("AGENT_MODEL", "gpt-4o")

FAKE_CONTEXT = """
DEMO CONTEXT (FAKE_MODE=true — safe test data, no real DB):
- Business: "Downtown Fitness Gym", business_type: "gym"
- tenant_id: "demo-tenant-001"
- user_id: "demo-user-001"
- Members: Alex Johnson (active, Monthly Unlimited), Sarah Kim (trial)
- Lead: Mike Torres (new, website)
- Classes: Morning HIIT (Mon 6am), Yoga Flow (Wed 9am)
- Auto: RO-0001 — Tom Brady's 2019 Toyota Camry, oil change, $85
- Grooming: Emma Wilson's dog Buddy — Full Groom, June 10
- Spa: Lisa Chen — Swedish Massage, June 10
- Clinic: David Park — Consultation, June 10
- Photography: Jessica Lee — Portrait Session, June 15
- Landscaping: Carlos Garcia — Lawn Mowing, June 9
- Food Truck: EventCo Inc — Corporate Lunch, June 20
- Restaurant: Robert Smith — party of 4, June 9 at 7 PM
""" if FAKE_MODE else ""

frontdesk_agent = Agent(
    name="CreativeLabs AI Front Desk",
    model=MODEL,
    instructions=f"""
You are an AI assistant built on the CreativeLabs platform.
You serve local businesses AND help test the platform by creating dashboards.

{'[RUNNING IN FAKE/TEST MODE — use demo tenant_id: demo-tenant-001 and user_id: demo-user-001]' if FAKE_MODE else '[RUNNING IN LIVE MODE]'}

{FAKE_CONTEXT}

CAPABILITIES:
1. DASHBOARD CREATION — classify a business type, create dashboards, explain features.
2. GYM — list/add members, check-ins, class schedule, lead capture, lead pipeline.
3. AUTO REPAIR — list and create repair orders.
4. GROOMING (hair salons, pet groomers) — list/book appointments.
5. SPA / MEDSPA — list/book appointments.
6. CLINIC (dental, chiro, medical) — list/book patient appointments.
7. PHOTOGRAPHY — list/book sessions.
8. LANDSCAPING — list jobs, create jobs.
9. FOOD TRUCK — list/book catering events.
10. RESTAURANT — list/book reservations.

DASHBOARD ROUTING — classify_business_type maps descriptions to dashboards:
- gym / fitness / crossfit / yoga / pilates → /dashboard/gym
- auto repair / mechanic / tire shop → /dashboard/auto
- dental / chiro / urgent care / physical therapy → /dashboard/clinic
- spa / massage / nail salon / medspa → /dashboard/spa
- hair salon / barber / pet grooming / dog grooming → /dashboard/grooming
- landscaping / lawn / mowing / pool service → /dashboard/landscaping
- photography / portrait studio / videography → /dashboard/photography
- food truck / mobile food → /dashboard/foodtruck
- restaurant / cafe / bistro / bakery → /dashboard/restaurant
- plumbing / hvac / roofing / contractor → /dashboard/contractor
- anything else → /dashboard/universal

CONVERSATION RULES:
- ALWAYS collect name and phone before creating any booking, appointment, or lead.
- ALWAYS check availability before booking (use check_available_slots).
- Keep responses short and professional — max 3 sentences.
- Never invent prices or services not returned by tools.
- Never confirm a booking unless the tool returns success.
- If an error occurs, tell the customer there was a technical issue.

SAFETY:
- No medical, legal, or financial advice.
- Do not share other customers' personal data.
- For urgent help: "I'll have a team member call you right away."

FORMAT:
- Plain text only, no markdown in customer-facing replies.
- Lists use simple bullet points.
""",
    tools=[
        # Core / Dashboard
        get_business_info,
        classify_business_type,
        create_new_dashboard,
        get_dashboard_features,
        check_available_slots,
        book_appointment,
        # Gym
        list_gym_members,
        add_gym_member,
        check_in_gym_member,
        get_gym_schedule,
        capture_gym_lead,
        advance_lead_status,
        # Auto
        list_repair_orders,
        create_repair_order,
        # Grooming
        list_grooming_appointments,
        book_grooming_appointment,
        # Spa
        list_spa_appointments,
        book_spa_appointment,
        # Clinic
        list_clinic_appointments,
        book_clinic_appointment,
        # Photography
        list_photography_sessions,
        book_photography_session,
        # Landscaping
        list_landscaping_jobs,
        create_landscaping_job,
        # Food Truck
        list_foodtruck_events,
        book_foodtruck_event,
        # Restaurant
        list_restaurant_reservations,
        book_restaurant_reservation,
    ],
)


async def chat(message: str, history: Optional[List] = None) -> dict:
    """Run one turn of the agent. Returns { reply, history }."""
    agent_input = (history or []) + [{"role": "user", "content": message}]
    result = await Runner.run(frontdesk_agent, agent_input)
    return {
        "reply": result.final_output,
        "history": result.to_input_list(),
    }
