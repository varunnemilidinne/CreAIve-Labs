"""Module catalog: the single source of truth for what a configuration may
enable. Built from the pages that exist in the six production dashboards.
A module is publishable on a host dashboard only if that host implements it.
"""
from __future__ import annotations

from dataclasses import dataclass, field

HOSTS = ("restaurant", "grooming", "landscaping", "contractor", "spa", "clinic")


@dataclass(frozen=True)
class Module:
    id: str
    label: str
    description: str
    pages: dict[str, str]                      # host -> page path under /dashboard/<host>/
    depends_on: tuple[str, ...] = ()
    field_capable: bool = False                # may carry custom fields
    views: tuple[str, ...] = ()
    recurrence_capable: bool = False
    phone_bookable: bool = False
    home_widgets: tuple[str, ...] = ()
    mandatory: bool = False
    beta_flag: str | None = None


def _all(path: str) -> dict[str, str]:
    return {h: path for h in HOSTS}


MODULES: dict[str, Module] = {m.id: m for m in [
    Module("calls", "AI phone calls", "Call log, summaries and transcripts from the AI phone agent", _all("calls"),
           mandatory=True, home_widgets=("new_calls",)),
    Module("customers", "Customers", "Customer records, history and notes",
           {**{h: "customers" for h in ("restaurant", "grooming", "landscaping", "contractor", "spa")}, "clinic": "patients"},
           mandatory=True, field_capable=True),
    Module("bookings", "Bookings", "Appointments or reservations on a calendar",
           {"restaurant": "reservations", "grooming": "appointments", "spa": "appointments", "clinic": "appointments"},
           depends_on=("customers",), field_capable=True, views=("calendar", "list"), recurrence_capable=True, phone_bookable=True,
           home_widgets=("today_bookings",)),
    Module("jobs", "Jobs and scheduling", "Jobs, crew assignment and schedule",
           {"landscaping": "projects", "contractor": "jobs"}, depends_on=("customers",), field_capable=True,
           views=("calendar", "list", "map"), recurrence_capable=True, phone_bookable=True, home_widgets=("today_jobs",)),
    Module("estimates", "Estimates", "Quotes that convert to jobs", {"landscaping": "estimates", "contractor": "estimates"},
           depends_on=("customers",), field_capable=True, home_widgets=("open_estimates",)),
    Module("invoices", "Invoices", "Invoices and payments due", {"landscaping": "invoices", "contractor": "invoices", "clinic": "billing"},
           depends_on=("customers",)),
    Module("orders", "Orders", "Incoming orders and status board", {"restaurant": "orders"}, phone_bookable=True,
           home_widgets=("open_orders",)),
    Module("menu", "Menu", "Items, prices and availability", {"restaurant": "menu"}),
    Module("services", "Services", "Service list and prices", {"grooming": "services", "landscaping": "services", "spa": "services"}),
    Module("tables", "Tables and QR ordering", "Table map and order-from-table", {"restaurant": "tables"}, depends_on=("orders",)),
    Module("staff", "Staff and crew", "Team, roles and schedules",
           {"restaurant": "crew", "grooming": "crew", "landscaping": "team", "contractor": "crew", "spa": "crew", "clinic": "staff"}),
    Module("timecards", "Timecards", "Clock in and out, hours and pay", _all("timecards"), depends_on=("staff",)),
    Module("inventory", "Inventory", "Stock levels and reorders", {h: "inventory" for h in ("restaurant", "grooming", "spa", "clinic")}),
    Module("expenses", "Expenses", "Receipts and categories", _all("expenses")),
    Module("photos", "Photos", "Before and after or job photos", {"restaurant": "photos", "grooming": "photos", "landscaping": "job-photos", "spa": "photos"}),
    Module("reviews", "Reviews", "Review requests and replies", {h: "reviews" for h in ("restaurant", "grooming", "spa", "clinic")}),
    Module("loyalty", "Loyalty", "Points and rewards", {h: "loyalty" for h in ("restaurant", "grooming", "landscaping", "contractor", "spa")},
           depends_on=("customers",)),
    Module("retention", "Retention", "Win-back and churn prediction", {h: "retention" for h in HOSTS}, depends_on=("customers",)),
    Module("sms", "SMS campaigns", "Texts to customer lists", _all("sms"), depends_on=("customers",)),
    Module("marketing", "Marketing", "Posts, ads and content calendar", _all("marketing")),
    Module("analytics", "Analytics", "Revenue, volume and trends", _all("analytics"), home_widgets=("revenue_week",)),
    Module("brain", "Business brain", "Ask questions about the business", _all("brain")),
    Module("prep", "Prep and waste", "Prep sheets and waste log", {h: "prep" for h in ("restaurant", "grooming", "landscaping", "contractor", "spa")}),
    Module("clinical_records", "Clinical records", "Medications and vaccinations", {"clinic": "medications"}, depends_on=("customers",),
           field_capable=True),
    Module("field_tools", "Field tools", "Site visits, measurements, chemical log, equipment",
           {"landscaping": "site-visit"}, depends_on=("jobs",), field_capable=True),
]}

STANDARD_CAPTURE = {"name", "phone", "email", "address", "preferred_date", "preferred_time", "service", "party_size", "notes"}
VOCABULARY_KEYS = {"job", "jobs", "customer", "customers", "staff", "booking", "bookings", "order", "orders", "estimate", "invoice", "service"}

# Which feature_* flags in tenant_settings follow which modules on publish.
FEATURE_FLAGS = {"reviews": "feature_reviews", "sms": "feature_sms", "calls": "feature_ai_calls", "brain": "feature_brain",
                 "marketing": "feature_social", "retention": "feature_rebook"}


def hosts_supporting(module_ids: list[str]) -> list[str]:
    return [h for h in HOSTS if all(h in MODULES[m].pages for m in module_ids if m in MODULES)]


def catalog_text() -> str:
    """Semi-stable context block for the planner (cached by the provider)."""
    lines = ["MODULE CATALOG (id: description | hosts | depends on | custom fields)"]
    for m in MODULES.values():
        lines.append(f"- {m.id}: {m.description} | hosts={','.join(sorted(m.pages))} | deps={','.join(m.depends_on) or '-'}"
                     f" | fields={'yes' if m.field_capable else 'no'}{' | mandatory' if m.mandatory else ''}")
    lines.append("HOSTS: " + ", ".join(HOSTS) + ". A configuration is published onto one host dashboard; every enabled module must exist on it.")
    lines.append("FIELD TYPES: text, number, decimal, boolean, date, choice. At most 12 custom fields per module; keys are snake_case.")
    lines.append("PHONE AGENT collects: use these standard keys: " + ", ".join(sorted(STANDARD_CAPTURE))
                 + ", or the key of a custom field you defined (just the key, no module prefix).")
    lines.append("VOCABULARY: only these generic words can be renamed: " + ", ".join(sorted(VOCABULARY_KEYS))
                 + ". Map each to the owner's word, e.g. {\"job\": \"visit\"}.")
    return "\n".join(lines)
