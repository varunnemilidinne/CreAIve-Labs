"""Business configuration DSL (versioned) and the planner's blueprint models.

The model proposes a BusinessBlueprint; deterministic code turns it into a
BusinessConfig and the compiler decides whether it is legal.
"""
from __future__ import annotations

from typing import Literal

from pydantic import BaseModel, ConfigDict, Field, field_validator

SCHEMA_VERSION = "1.0"
SUPPORTED_SCHEMA_VERSIONS = {"1.0"}
Status = Literal["PASS", "FAIL", "UNKNOWN", "REQUIRES_REVIEW"]


# -- Planner output (the contract given by the product owner) ----------------------
class ModuleDecision(BaseModel):
    module_id: str
    enabled: bool
    confidence: float
    evidence_ids: list[str]


class BusinessBlueprint(BaseModel):
    business_type: str
    modules: list[ModuleDecision]
    status: Literal["PASS", "FAIL", "UNKNOWN", "REQUIRES_REVIEW"]


class FieldProposal(BaseModel):
    module_id: str
    key: str
    label: str
    type: Literal["text", "number", "decimal", "boolean", "date", "choice"]
    unit: str | None = None
    choices: list[str] | None = None
    evidence_ids: list[str] = Field(default_factory=list)


class UnknownItem(BaseModel):
    field: str
    reason: str
    status: Literal["UNKNOWN", "CONFLICTED"] = "UNKNOWN"
    required_action: Literal["OWNER_CONFIRMATION", "FRESH_VERIFICATION", "NONE"] = "NONE"
    evidence_ids: list[str] = Field(default_factory=list)


class PlannerOutput(BaseModel):
    """Everything the planner returns in one structured call."""
    blueprint: BusinessBlueprint
    host: str
    vocabulary: dict[str, str] = Field(default_factory=dict)
    fields: list[FieldProposal] = Field(default_factory=list)
    statuses: dict[str, list[str]] = Field(default_factory=dict)       # module_id -> workflow statuses
    recurrence: list[str] = Field(default_factory=list)               # module ids with recurring work
    phone_agent_books_into: str | None = None
    phone_agent_collects: list[str] = Field(default_factory=list)
    phone_agent_never: list[str] = Field(default_factory=lambda: ["quote exact prices"])
    greeting: str | None = None
    catalog_items: list[str] = Field(default_factory=list)            # names only; prices come from the owner
    unknowns: list[UnknownItem] = Field(default_factory=list)
    explanations: dict[str, str] = Field(default_factory=dict)        # module_id -> one-sentence reason for the owner


# -- Published configuration ------------------------------------------------------
class FieldDef(BaseModel):
    model_config = ConfigDict(extra="forbid")
    key: str = Field(pattern=r"^[a-z][a-z0-9_]{1,40}$")
    label: str = Field(min_length=1, max_length=60)
    type: Literal["text", "number", "decimal", "boolean", "date", "choice"]
    unit: str | None = Field(default=None, max_length=20)
    choices: list[str] | None = None


class ModuleConfig(BaseModel):
    model_config = ConfigDict(extra="forbid")
    id: str
    enabled: bool = True
    label: str | None = Field(default=None, max_length=60)
    views: list[str] = Field(default_factory=list)
    statuses: list[str] = Field(default_factory=list)
    fields: list[FieldDef] = Field(default_factory=list)
    recurrence: bool = False
    confidence: float | None = None
    evidence_ids: list[str] = Field(default_factory=list)
    reason: str | None = Field(default=None, max_length=300)


class BusinessInfo(BaseModel):
    model_config = ConfigDict(extra="forbid")
    name: str = Field(min_length=1, max_length=120)
    trade: str = Field(min_length=1, max_length=60)
    tone: Literal["friendly", "professional", "luxury", "casual"] = "friendly"
    hours: str | None = Field(default=None, max_length=200)          # None = UNKNOWN
    timezone: str = "America/New_York"


class CatalogItem(BaseModel):
    model_config = ConfigDict(extra="forbid")
    name: str = Field(min_length=1, max_length=120)
    price: float | None = None                                        # None unless the owner provided it


class PhoneAgent(BaseModel):
    model_config = ConfigDict(extra="forbid")
    books_into: str | None = None
    collects: list[str] = Field(default_factory=list)
    never: list[str] = Field(default_factory=list)
    greeting: str | None = Field(default=None, max_length=200)


class BusinessConfig(BaseModel):
    model_config = ConfigDict(extra="forbid")
    schema_version: str = SCHEMA_VERSION
    version: int = 1
    host: str
    business: BusinessInfo
    vocabulary: dict[str, str] = Field(default_factory=dict)
    modules: list[ModuleConfig]
    catalog: list[CatalogItem] = Field(default_factory=list)
    phone_agent: PhoneAgent = Field(default_factory=PhoneAgent)
    home: list[str] = Field(default_factory=list)
    unknowns: list[UnknownItem] = Field(default_factory=list)

    @field_validator("modules")
    @classmethod
    def unique_modules(cls, v: list[ModuleConfig]) -> list[ModuleConfig]:
        ids = [m.id for m in v]
        if len(ids) != len(set(ids)):
            raise ValueError("duplicate module ids")
        return v

    def enabled_ids(self) -> list[str]:
        return [m.id for m in self.modules if m.enabled]


class Check(BaseModel):
    name: str
    status: Status
    message: str
    path: str | None = None


class ValidationReport(BaseModel):
    status: Status
    checks: list[Check]

    @property
    def failures(self) -> list[Check]:
        return [c for c in self.checks if c.status != "PASS"]

    def errors_for_model(self) -> str:
        return "; ".join(f"{c.path or c.name}: {c.message}" for c in self.checks if c.status == "FAIL")
