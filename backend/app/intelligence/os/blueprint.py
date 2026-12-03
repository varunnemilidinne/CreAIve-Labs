"""OS blueprint DSL (schema_version os.1). Mirrored in lib/os/types.ts."""
from __future__ import annotations

from typing import Literal

from pydantic import BaseModel, ConfigDict, Field

from ..validation.dsl import UnknownItem

OS_SCHEMA_VERSION = "os.1"
KEY = r"^[a-z][a-z0-9_]{1,40}$"

FieldType = Literal["text", "long_text", "number", "decimal", "money", "boolean", "date", "time", "datetime", "choice",
                    "multi_choice", "phone", "email", "address", "url", "reference", "photo"]
EntityRole = Literal["customer", "work", "asset", "log", "estimate", "invoice", "catalog", "other"]
ViewType = Literal["table", "board", "calendar", "log"]
Tone = Literal["neutral", "info", "success", "warning", "danger"]

# Platform features every OS can switch on; each is an existing, tested page.
FEATURES = {
    "calls": "AI phone calls: every call answered, summarized and logged",
    "brain": "Ask your business: questions answered from your own records",
    "sms": "Text campaigns to customer lists",
    "marketing": "Marketing and ads: post composer, scheduler, AI ad studio, Google Business, Google and Meta ads, ad spend, referrals",
    "reviews": "Review requests after completed work",
    "loyalty": "Points and rewards for repeat customers",
    "retention": "Win-back list of customers who stopped coming",
    "staff": "Team members, roles and logins",
    "expenses": "Receipts and expense categories",
    "analytics": "Volume, revenue and trends from your records",
}
MANDATORY_FEATURES = ("calls", "marketing")   # every business gets its phone agent and its growth tools
ICONS = ("briefcase", "calendar", "clipboard", "droplet", "wrench", "home", "user", "users", "truck", "map", "dollar", "file",
         "receipt", "beaker", "thermometer", "paw", "sparkles", "leaf", "hammer", "camera", "package", "star", "clock", "tag",
         "heart", "zap", "shield", "gauge", "list", "route")
ACCENTS = ("#3b82f6", "#06b6d4", "#10b981", "#22c55e", "#f59e0b", "#f97316", "#ef4444", "#ec4899", "#8b5cf6", "#6366f1", "#14b8a6", "#eab308")


class Strict(BaseModel):
    model_config = ConfigDict(extra="forbid")


class OSField(Strict):
    key: str = Field(pattern=KEY)
    label: str = Field(min_length=1, max_length=50)
    type: FieldType
    required: bool = False
    choices: list[str] | None = None
    ref_entity: str | None = None            # for type=reference
    unit: str | None = Field(default=None, max_length=16)
    safe_min: float | None = None            # number/decimal: out-of-range values are flagged
    safe_max: float | None = None
    help: str | None = Field(default=None, max_length=140)
    in_list: bool = True                     # shown as a column in tables
    sensitive: bool = False                  # owner-only (door codes, medical notes); hidden from staff logins


class OSStatus(Strict):
    id: str = Field(pattern=KEY)
    label: str = Field(min_length=1, max_length=30)
    tone: Tone = "neutral"
    done: bool = False                       # counts as finished (recurrence, reviews)


class OSEntity(Strict):
    id: str = Field(pattern=KEY)
    label: str = Field(min_length=1, max_length=40)       # singular, owner's word: "Visit"
    plural: str = Field(min_length=1, max_length=40)      # "Visits"
    role: EntityRole
    icon: str = "list"
    title_field: str
    date_field: str | None = None             # work/log: when it happens
    customer_field: str | None = None         # reference field pointing at the customer entity
    fields: list[OSField]
    statuses: list[OSStatus] = Field(default_factory=list)
    recurring: bool = False                   # records can repeat weekly / every 2 weeks / monthly
    description: str = Field(default="", max_length=200)


class OSPage(Strict):
    id: str = Field(pattern=KEY)
    label: str = Field(min_length=1, max_length=40)
    entity: str
    view: ViewType
    columns: list[str] = Field(default_factory=list)      # field keys; empty = fields with in_list
    description: str = Field(default="", max_length=200)


class OSWidget(Strict):
    type: Literal["count", "sum", "today", "alerts", "recent"]
    label: str = Field(min_length=1, max_length=40)
    entity: str
    field: str | None = None                  # sum: money/number field
    statuses: list[str] = Field(default_factory=list)     # count: filter
    period: Literal["today", "week", "month", "all"] = "all"
    why: str = Field(default="", max_length=80)           # shown to the owner


class OSAutomation(Strict):
    id: str = Field(pattern=KEY)
    label: str = Field(min_length=1, max_length=60)
    entity: str
    trigger: Literal["created", "status_changed", "out_of_range"]
    to_status: str | None = None              # status_changed
    action: Literal["sms_customer", "notify_owner", "create_record"]
    template: str | None = Field(default=None, max_length=320)   # sms/notify text, {{field}} placeholders
    target_entity: str | None = None          # create_record
    mapping: dict[str, str] = Field(default_factory=dict)        # target field -> source field
    defaults: dict[str, str | float | bool] = Field(default_factory=dict)  # target field -> fixed value ("today" for dates)
    requires_approval: bool = True            # customer-facing actions start off until the owner turns them on


class OSNavGroup(Strict):
    label: str = Field(min_length=1, max_length=24)
    items: list[str]                          # page ids or "feature:<id>"


class OSPhoneAgent(Strict):
    intake_entity: str                        # where a caller's request is recorded
    collects: list[str]                       # field keys of the intake entity or "customer.<key>"
    greeting: str | None = Field(default=None, max_length=240)
    never: list[str] = Field(default_factory=lambda: ["quote exact prices"])


class OSBrand(Strict):
    name: str = Field(min_length=1, max_length=60)
    accent: str = "#3b82f6"
    icon: str = "briefcase"
    tagline: str = Field(default="", max_length=120)


class OSBlueprint(Strict):
    """The model's output and the published document."""
    schema_version: Literal["os.1"] = "os.1"
    trade: str = Field(min_length=2, max_length=60)
    trade_label: str = Field(min_length=2, max_length=60)
    brand: OSBrand
    terms: dict[str, str] = Field(default_factory=dict)  # customer, customers, staff_member, staff
    entities: list[OSEntity]
    pages: list[OSPage]
    nav: list[OSNavGroup]
    home: list[OSWidget]
    automations: list[OSAutomation] = Field(default_factory=list)
    features: list[str]
    phone_agent: OSPhoneAgent
    services: list[str] = Field(default_factory=list)    # service names; prices only from the owner
    prices: dict[str, float] = Field(default_factory=dict)
    hours: str | None = None
    timezone: str = "America/New_York"
    unknowns: list[UnknownItem] = Field(default_factory=list)
    explanations: dict[str, str] = Field(default_factory=dict)   # entity/page/feature id -> reason for the owner
    evidence_ids: list[str] = Field(default_factory=list)
