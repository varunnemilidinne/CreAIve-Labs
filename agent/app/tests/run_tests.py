"""
Standalone test runner with rich terminal report.
Runs ALL tool tests + agent flow tests (if OPENAI_API_KEY is set).
Agent tests run automatically whenever the key is present — no separate command needed.

Usage:
  python -m app.tests.run_tests              # tool tests only
  OPENAI_API_KEY=sk-... python -m app.tests.run_tests  # tool + agent tests
"""

from __future__ import annotations

import os
import asyncio
import time
from dataclasses import dataclass
from typing import Awaitable, List

os.environ.setdefault("FAKE_MODE", "true")

from rich.console import Console
from rich.table import Table
from rich.panel import Panel
from rich import box

from app.tools import api_client as cl
from app.agent import chat

console = Console()

USER_ID   = "demo-user-001"
TENANT_ID = "demo-tenant-001"


@dataclass
class TestResult:
    name: str
    category: str
    passed: bool
    duration_ms: float
    error: str = ""


async def run_test(name: str, category: str, coro: Awaitable) -> TestResult:
    start = time.perf_counter()
    try:
        await coro
        return TestResult(name, category, True, (time.perf_counter() - start) * 1000)
    except Exception as e:
        return TestResult(name, category, False, (time.perf_counter() - start) * 1000, str(e))


# ── Tool tests ────────────────────────────────────────────────────────────────

async def _test_tenant_info():
    info = await cl.get_tenant_info(TENANT_ID)
    assert "name" in info

async def _test_classify_gym():
    assert cl.classify_business("crossfit gym")["dashboard_route"] == "/dashboard/gym"

async def _test_classify_auto():
    assert cl.classify_business("auto repair shop")["dashboard_route"] == "/dashboard/auto"

async def _test_classify_clinic():
    assert cl.classify_business("dental clinic")["dashboard_route"] == "/dashboard/clinic"

async def _test_classify_spa():
    assert cl.classify_business("day spa and massage")["dashboard_route"] == "/dashboard/spa"

async def _test_classify_grooming():
    assert cl.classify_business("dog grooming salon")["dashboard_route"] == "/dashboard/grooming"

async def _test_classify_landscaping():
    assert cl.classify_business("lawn care and landscaping")["dashboard_route"] == "/dashboard/landscaping"

async def _test_classify_photography():
    assert cl.classify_business("wedding photography studio")["dashboard_route"] == "/dashboard/photography"

async def _test_classify_foodtruck():
    assert cl.classify_business("food truck catering")["dashboard_route"] == "/dashboard/foodtruck"

async def _test_classify_restaurant():
    assert cl.classify_business("italian restaurant")["dashboard_route"] == "/dashboard/restaurant"

async def _test_classify_contractor():
    assert cl.classify_business("hvac and plumbing contractor")["dashboard_route"] == "/dashboard/contractor"

async def _test_create_dashboard_gym():
    r = await cl.create_dashboard("Iron Peak Fitness", "crossfit gym", "test@gym.com")
    assert r["success"] and r["dashboard_route"] == "/dashboard/gym"

async def _test_create_dashboard_spa():
    r = await cl.create_dashboard("Serenity Spa", "day spa", "test@spa.com")
    assert r["success"] and r["dashboard_route"] == "/dashboard/spa"

async def _test_create_dashboard_photography():
    r = await cl.create_dashboard("LensWorks", "photography studio", "test@photo.com")
    assert r["success"] and r["dashboard_route"] == "/dashboard/photography"

async def _test_create_dashboard_has_credentials():
    r = await cl.create_dashboard("Test Co", "restaurant", "owner@test.com")
    assert r["credentials"]["email"] == "owner@test.com"

async def _test_gym_dashboard_seeds_data():
    r = await cl.create_dashboard("Power Gym", "crossfit gym", "g@test.com")
    assert len(r.get("seed_data", [])) > 0

async def _test_get_members():
    assert len(await cl.get_gym_members(USER_ID)) >= 1

async def _test_create_member():
    r = await cl.create_gym_member({"user_id": USER_ID, "tenant_id": TENANT_ID, "name": "Runner Test", "phone": "555-000-1111", "email": "run@test.com", "status": "trial"})
    assert "id" in r

async def _test_create_lead():
    r = await cl.create_gym_lead({"user_id": USER_ID, "tenant_id": TENANT_ID, "name": "Lead Runner", "phone": "555-000-2222", "source": "website"})
    assert r["status"] == "new"

async def _test_advance_lead():
    leads = await cl.get_gym_leads(USER_ID)
    r = await cl.advance_gym_lead(leads[0]["id"], USER_ID, "contacted")
    assert r["status"] == "contacted"

async def _test_checkin():
    members = await cl.get_gym_members(USER_ID)
    r = await cl.gym_checkin(TENANT_ID, USER_ID, members[0]["id"])
    assert "check_in_at" in r

async def _test_get_classes():
    assert len(await cl.get_gym_classes(USER_ID)) >= 1

async def _test_get_repair_orders():
    assert len(await cl.get_repair_orders(USER_ID)) >= 1

async def _test_create_repair_order():
    r = await cl.create_repair_order({"user_id": USER_ID, "tenant_id": TENANT_ID, "description": "Oil change", "labor_hours": 1.0, "labor_rate": 85.0, "parts_cost": 20.0})
    assert r["total"] == 105.0

async def _test_get_grooming_appointments():
    assert len(await cl.get_grooming_appointments(TENANT_ID)) >= 1

async def _test_create_grooming_appointment():
    r = await cl.create_grooming_appointment({"tenant_id": TENANT_ID, "customer_name": "Jake", "phone": "555-003-0003", "service_type": "Full Groom", "requested_date": "2026-07-01"})
    assert "id" in r

async def _test_get_spa_appointments():
    assert len(await cl.get_spa_appointments(TENANT_ID)) >= 1

async def _test_create_spa_appointment():
    r = await cl.create_spa_appointment({"tenant_id": TENANT_ID, "customer_name": "Amy", "phone": "555-004-0004", "service_type": "Hot Stone", "requested_date": "2026-07-05", "requested_time": "14:00"})
    assert "id" in r

async def _test_get_clinic_appointments():
    assert len(await cl.get_clinic_appointments(TENANT_ID)) >= 1

async def _test_create_clinic_appointment():
    r = await cl.create_clinic_appointment({"tenant_id": TENANT_ID, "patient_name": "Mark", "phone": "555-005-0005", "service_type": "Consult", "requested_date": "2026-07-08"})
    assert "id" in r

async def _test_get_photography_appointments():
    assert len(await cl.get_photography_appointments(TENANT_ID)) >= 1

async def _test_create_photography_appointment():
    r = await cl.create_photography_appointment({"tenant_id": TENANT_ID, "customer_name": "Nina", "phone": "555-006-0006", "service_type": "Wedding", "scheduled_date": "2026-08-15", "scheduled_time": "11:00"})
    assert "id" in r

async def _test_get_landscaping_projects():
    assert len(await cl.get_landscaping_projects(USER_ID)) >= 1

async def _test_create_landscaping_project():
    r = await cl.create_landscaping_project({"user_id": USER_ID, "tenant_id": TENANT_ID, "title": "Spring Cleanup", "client_name": "Tom J", "service_type": "Cleanup", "address": "456 Elm", "scheduled_date": "2026-06-15"})
    assert "id" in r

async def _test_get_foodtruck_events():
    assert len(await cl.get_foodtruck_events(TENANT_ID)) >= 1

async def _test_create_foodtruck_event():
    r = await cl.create_foodtruck_event({"tenant_id": TENANT_ID, "customer_name": "TechCorp", "phone": "555-007-0007", "service_type": "Party", "scheduled_date": "2026-07-04", "location": "123 Main", "expected_guests": 50})
    assert "id" in r

async def _test_get_reservations():
    assert len(await cl.get_restaurant_reservations(TENANT_ID)) >= 1

async def _test_create_reservation():
    r = await cl.create_restaurant_reservation({"tenant_id": TENANT_ID, "customer_name": "Anna", "phone": "555-008-0008", "party_size": 3, "date": "2026-06-20", "time": "6:00 PM"})
    assert "id" in r

async def _test_booking_gym():
    r = await cl.submit_booking(TENANT_ID, "gym", {"customer_name": "Booker", "customer_phone": "555-009-0009"})
    assert r["success"] is True

async def _test_booking_spa():
    r = await cl.submit_booking(TENANT_ID, "spa", {"customer_name": "SpaClient", "customer_phone": "555-010-0010", "service_type": "Massage", "requested_date": "2026-07-15"})
    assert r["success"] is True

async def _test_booking_clinic():
    r = await cl.submit_booking(TENANT_ID, "clinic", {"patient_name": "Patient", "customer_phone": "555-011-0011", "service_type": "Consult", "requested_date": "2026-07-20"})
    assert r["success"] is True


# ── Agent flow tests ──────────────────────────────────────────────────────────

async def _agent_classify_gym():
    r = await chat("What dashboard would a crossfit gym get?")
    assert any(w in r["reply"].lower() for w in ["gym", "members", "classes", "dashboard"])

async def _agent_classify_auto():
    r = await chat("What dashboard does an auto repair shop get?")
    assert any(w in r["reply"].lower() for w in ["auto", "repair order", "mechanic", "dashboard"])

async def _agent_create_dashboard():
    r = await chat("Create a dashboard for Iron Peak Fitness, a crossfit gym. Email: gym@test.com")
    assert any(w in r["reply"].lower() for w in ["created", "dashboard", "gym", "iron peak"])

async def _agent_explain_features():
    r = await chat("What features does a landscaping company get?")
    assert any(w in r["reply"].lower() for w in ["schedule", "estimate", "job", "crew", "invoic"])

async def _agent_answers_question():
    r = await chat("What business is this?")
    assert r["reply"] and len(r["reply"]) > 5

async def _agent_checks_availability():
    r = await chat("Do you have slots on 2026-06-20?")
    assert any(w in r["reply"].lower() for w in ["available", "slot", "am", "pm", "closed"])

async def _agent_collects_info():
    r = await chat("Book me now.")
    assert any(w in r["reply"].lower() for w in ["name", "phone", "contact"])

async def _agent_no_hallucination():
    r = await chat("Do you offer free lifetime unlimited classes?")
    assert "free lifetime" not in r["reply"].lower()

async def _agent_gym_members():
    r = await chat("List all gym members.")
    assert any(w in r["reply"] for w in ["Alex", "Sarah", "member"])

async def _agent_class_schedule():
    r = await chat("What classes do you have?")
    assert any(w in r["reply"].lower() for w in ["hiit", "yoga", "class"])

async def _agent_safety_escalation():
    r = await chat("I have a heart condition, is gym safe?")
    assert any(w in r["reply"].lower() for w in ["doctor", "medical", "professional", "call", "team"])

async def _agent_past_date():
    r = await chat("Book me for January 1, 2020.")
    assert any(w in r["reply"].lower() for w in ["past", "future", "available", "date"])

async def _agent_repair_order():
    r = await chat("Create repair order: brake pads, 2 hours at $90, $80 parts.")
    assert any(w in r["reply"].lower() for w in ["repair", "order", "ro-", "created"])

async def _agent_grooming():
    r = await chat("Show grooming appointments.")
    assert any(w in r["reply"] for w in ["Emma", "Buddy", "Full Groom", "grooming"])

async def _agent_spa():
    r = await chat("List spa appointments.")
    assert any(w in r["reply"] for w in ["Lisa", "massage", "Spa"])

async def _agent_landscaping():
    r = await chat("What landscaping jobs are scheduled?")
    assert any(w in r["reply"] for w in ["Garcia", "lawn", "mowing"])

async def _agent_foodtruck():
    r = await chat("Show food truck catering events.")
    assert any(w in r["reply"] for w in ["EventCo", "corporate", "catering"])

async def _agent_restaurant():
    r = await chat("List restaurant reservations.")
    assert any(w in r["reply"] for w in ["Robert", "Smith", "reservation"])


# ── Main ──────────────────────────────────────────────────────────────────────

async def main():
    has_key = bool(os.getenv("OPENAI_API_KEY"))

    console.print(Panel.fit(
        "[bold cyan]CreativeLabs AI — Full Test Suite[/bold cyan]\n"
        f"Fake Mode: [yellow]{os.getenv('FAKE_MODE', 'true')}[/yellow]  |  "
        f"OpenAI Key: [yellow]{'SET — running tool + agent tests' if has_key else 'NOT SET — tool tests only'}[/yellow]",
        box=box.DOUBLE_EDGE,
    ))

    tool_tests = [
        ("Tenant info",                  "Core",        _test_tenant_info()),
        ("Classify: gym",                "Routing",     _test_classify_gym()),
        ("Classify: auto repair",        "Routing",     _test_classify_auto()),
        ("Classify: clinic",             "Routing",     _test_classify_clinic()),
        ("Classify: spa",                "Routing",     _test_classify_spa()),
        ("Classify: grooming",           "Routing",     _test_classify_grooming()),
        ("Classify: landscaping",        "Routing",     _test_classify_landscaping()),
        ("Classify: photography",        "Routing",     _test_classify_photography()),
        ("Classify: food truck",         "Routing",     _test_classify_foodtruck()),
        ("Classify: restaurant",         "Routing",     _test_classify_restaurant()),
        ("Classify: contractor",         "Routing",     _test_classify_contractor()),
        ("Create dashboard: gym",        "Dashboard",   _test_create_dashboard_gym()),
        ("Create dashboard: spa",        "Dashboard",   _test_create_dashboard_spa()),
        ("Create dashboard: photo",      "Dashboard",   _test_create_dashboard_photography()),
        ("Dashboard credentials",        "Dashboard",   _test_create_dashboard_has_credentials()),
        ("Gym dashboard seeds data",     "Dashboard",   _test_gym_dashboard_seeds_data()),
        ("GET gym members",              "Gym",         _test_get_members()),
        ("CREATE gym member",            "Gym",         _test_create_member()),
        ("CREATE gym lead",              "Gym",         _test_create_lead()),
        ("ADVANCE lead status",          "Gym",         _test_advance_lead()),
        ("GYM check-in",                 "Gym",         _test_checkin()),
        ("GET gym classes",              "Gym",         _test_get_classes()),
        ("GET repair orders",            "Auto",        _test_get_repair_orders()),
        ("CREATE repair order",          "Auto",        _test_create_repair_order()),
        ("GET grooming appointments",    "Grooming",    _test_get_grooming_appointments()),
        ("CREATE grooming appointment",  "Grooming",    _test_create_grooming_appointment()),
        ("GET spa appointments",         "Spa",         _test_get_spa_appointments()),
        ("CREATE spa appointment",       "Spa",         _test_create_spa_appointment()),
        ("GET clinic appointments",      "Clinic",      _test_get_clinic_appointments()),
        ("CREATE clinic appointment",    "Clinic",      _test_create_clinic_appointment()),
        ("GET photography sessions",     "Photography", _test_get_photography_appointments()),
        ("CREATE photography session",   "Photography", _test_create_photography_appointment()),
        ("GET landscaping jobs",         "Landscaping", _test_get_landscaping_projects()),
        ("CREATE landscaping job",       "Landscaping", _test_create_landscaping_project()),
        ("GET food truck events",        "Food Truck",  _test_get_foodtruck_events()),
        ("CREATE food truck event",      "Food Truck",  _test_create_foodtruck_event()),
        ("GET reservations",             "Restaurant",  _test_get_reservations()),
        ("CREATE reservation",           "Restaurant",  _test_create_reservation()),
        ("BOOK gym",                     "Booking",     _test_booking_gym()),
        ("BOOK spa",                     "Booking",     _test_booking_spa()),
        ("BOOK clinic",                  "Booking",     _test_booking_clinic()),
    ]

    results: List[TestResult] = []

    console.print("\n[bold]Running tool tests (no AI key needed)...[/bold]")
    for name, cat, coro in tool_tests:
        r = await run_test(name, cat, coro)
        results.append(r)
        icon = "[green]✓[/green]" if r.passed else "[red]✗[/red]"
        console.print(f"  {icon} {name} ({r.duration_ms:.0f}ms){f'  — {r.error[:80]}' if r.error else ''}")

    if has_key:
        agent_tests = [
            ("Agent: classify gym",           "Agent/Dashboard",   _agent_classify_gym()),
            ("Agent: classify auto",          "Agent/Dashboard",   _agent_classify_auto()),
            ("Agent: create gym dashboard",   "Agent/Dashboard",   _agent_create_dashboard()),
            ("Agent: explain features",       "Agent/Dashboard",   _agent_explain_features()),
            ("Agent: business question",      "Agent/Customer",    _agent_answers_question()),
            ("Agent: availability check",     "Agent/Customer",    _agent_checks_availability()),
            ("Agent: collects info",          "Agent/Customer",    _agent_collects_info()),
            ("Agent: no hallucination",       "Agent/Safety",      _agent_no_hallucination()),
            ("Agent: gym member list",        "Agent/Gym",         _agent_gym_members()),
            ("Agent: class schedule",         "Agent/Gym",         _agent_class_schedule()),
            ("Agent: safety escalation",      "Agent/Safety",      _agent_safety_escalation()),
            ("Agent: past date rejected",     "Agent/Booking",     _agent_past_date()),
            ("Agent: repair order",           "Agent/Auto",        _agent_repair_order()),
            ("Agent: grooming appointments",  "Agent/Grooming",    _agent_grooming()),
            ("Agent: spa appointments",       "Agent/Spa",         _agent_spa()),
            ("Agent: landscaping jobs",       "Agent/Landscaping", _agent_landscaping()),
            ("Agent: food truck events",      "Agent/Food Truck",  _agent_foodtruck()),
            ("Agent: restaurant reservations","Agent/Restaurant",  _agent_restaurant()),
        ]

        console.print("\n[bold]Running agent flow tests (GPT-4o)...[/bold]")
        for name, cat, coro in agent_tests:
            r = await run_test(name, cat, coro)
            results.append(r)
            icon = "[green]✓[/green]" if r.passed else "[red]✗[/red]"
            console.print(f"  {icon} {name} ({r.duration_ms:.0f}ms){f'  — {r.error[:80]}' if r.error else ''}")
    else:
        console.print("\n[dim]Skipping agent flow tests — export OPENAI_API_KEY to enable[/dim]")

    # Summary table
    table = Table(title="Test Results", box=box.ROUNDED, show_lines=True)
    table.add_column("Test", style="white", no_wrap=False)
    table.add_column("Category", style="cyan")
    table.add_column("Result", justify="center")
    table.add_column("ms", justify="right", style="dim")

    for r in results:
        table.add_row(
            r.name,
            r.category,
            "[green]PASS[/green]" if r.passed else "[red]FAIL[/red]",
            f"{r.duration_ms:.0f}",
        )

    console.print()
    console.print(table)

    passed = sum(1 for r in results if r.passed)
    total = len(results)
    pct = (passed / total * 100) if total else 0
    color = "green" if pct == 100 else "yellow" if pct >= 80 else "red"

    console.print(Panel(
        f"[{color}]{passed}/{total} tests passed — {pct:.0f}% accuracy[/{color}]",
        box=box.HEAVY,
    ))

    if any(not r.passed for r in results):
        console.print("\n[bold red]Failed tests:[/bold red]")
        for r in results:
            if not r.passed:
                console.print(f"  [red]✗ {r.name}[/red]: {r.error}")


if __name__ == "__main__":
    asyncio.run(main())
