// OS blueprint (schema os.1). Mirrors backend/app/intelligence/os/blueprint.py.

export type FieldType = "text" | "long_text" | "number" | "decimal" | "money" | "boolean" | "date" | "time" | "datetime" |
  "choice" | "multi_choice" | "phone" | "email" | "address" | "url" | "reference" | "photo"
export type EntityRole = "customer" | "work" | "asset" | "log" | "estimate" | "invoice" | "catalog" | "other"
export type Tone = "neutral" | "info" | "success" | "warning" | "danger"

export interface OSField {
  key: string; label: string; type: FieldType; required?: boolean; choices?: string[] | null; ref_entity?: string | null
  unit?: string | null; safe_min?: number | null; safe_max?: number | null; help?: string | null; in_list?: boolean; sensitive?: boolean
}
export interface OSStatus { id: string; label: string; tone?: Tone; done?: boolean }
export interface OSEntity {
  id: string; label: string; plural: string; role: EntityRole; icon?: string; title_field: string
  date_field?: string | null; customer_field?: string | null; fields: OSField[]; statuses?: OSStatus[]
  recurring?: boolean; description?: string
}
export interface OSPage { id: string; label: string; entity: string; view: "table" | "board" | "calendar" | "log"; columns?: string[]; description?: string }
export interface OSWidget {
  type: "count" | "sum" | "today" | "alerts" | "recent"; label: string; entity: string; field?: string | null
  statuses?: string[]; period?: "today" | "week" | "month" | "all"; why?: string
}
export interface OSAutomation {
  id: string; label: string; entity: string; trigger: "created" | "status_changed" | "out_of_range"; to_status?: string | null
  action: "sms_customer" | "notify_owner" | "create_record"; template?: string | null; target_entity?: string | null
  mapping?: Record<string, string>; defaults?: Record<string, string | number | boolean>; requires_approval?: boolean
}
export interface OSUnknown { field: string; reason: string; status?: string; required_action?: string }
export interface OSBlueprint {
  schema_version: "os.1"; trade: string; trade_label: string
  brand: { name: string; accent: string; icon: string; tagline?: string }
  terms?: Record<string, string>; entities: OSEntity[]; pages: OSPage[]
  nav: { label: string; items: string[] }[]; home: OSWidget[]; automations?: OSAutomation[]; features: string[]
  phone_agent: { intake_entity: string; collects: string[]; greeting?: string | null; never?: string[] }
  services?: string[]; prices?: Record<string, number>; hours?: string | null; timezone?: string
  unknowns?: OSUnknown[]; explanations?: Record<string, string>
}
export interface OSRecord {
  id: string; entity: string; data: Record<string, unknown>; status: string | null; repeat: string | null
  customer_id: string | null; flags: RangeFlag[]; created_at: string; updated_at: string; source?: string
}
export interface RangeFlag { field: string; label: string; value: number; min: number | null; max: number | null; direction: "low" | "high" }

/** Shared in every system: AI receptionist, Brain, marketing, customers, back office, team. */
export const CORE_FEATURES = ["calls", "brain", "marketing", "sms", "reviews", "retention", "expenses", "analytics", "staff"]

export const FEATURE_LABELS: Record<string, string> = {
  calls: "AI calls", brain: "Ask your business", sms: "Text campaigns", marketing: "Marketing and ads", reviews: "Reviews",
  loyalty: "Loyalty", retention: "Win-back", staff: "Team", expenses: "Expenses", analytics: "Reports",
}

export interface OSEvent {
  created_at: string; record_id?: string | null; entity?: string | null; kind: string; status: string; automation_id: string | null
  detail: { text?: string; reason?: string; error?: unknown; [k: string]: unknown }
}
export interface SetupStatus {
  run: { id: string; status: string; step: string | null; error: string | null; updated_at: string } | null
  questions: OSUnknown[]; answered?: Record<string, string>
}

export interface OSDecision {
  created_at: string; actor: string; action: string; mode: string | null; decision: string | null
  signal: Record<string, unknown>; evidence: { field?: string; value?: unknown; quote?: string; [k: string]: unknown }[]
  summary: string; tool: string | null; validation: Record<string, unknown>; outcome: Record<string, unknown>
}
export interface Forecast {
  entity: string; label: string; week: string; prediction: number; why: string; band: "HIGH" | "MEDIUM" | "LOW"; display: string
  last_week: { predicted: number; actual: number; error: number } | null; history: number[]; prior: number | null; recommended: string
  state: { bias?: number; n?: number; mae?: number } | null
}
export interface AutonomyEval {
  action: string; current: "shadow" | "assisted" | "autonomous"; earned: "shadow" | "assisted" | "autonomous"
  metrics: { n: number; coverage: number | null; selective_accuracy: number | null; false_confidence_rate: number | null }
  thresholds: { min_resolved: number; selective_accuracy: number; false_confidence: number }
}
