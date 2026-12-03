// Record rules for OS records. Must behave exactly like
// backend/app/intelligence/os/records.py; both run the vectors in
// backend/tests/fixtures/os_record_vectors.json (tests/os/records-vectors.mjs).
// No runtime imports: this file also runs directly under Node's type stripping.
import type { OSAutomation, OSBlueprint, OSEntity, OSField, RangeFlag } from "./types"

const EMAIL = /^[^@\s]+@[^@\s]+\.[^@\s]+$/
const TIME = /^([01]\d|2[0-3]):[0-5]\d$/
const DATE = /^\d{4}-\d{2}-\d{2}$/
const DATETIME = /^(\d{4}-\d{2}-\d{2})[T ]\d{2}:\d{2}(:\d{2}(\.\d+)?)?(Z|[+-]\d{2}:\d{2})?$/
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/
const PHOTO = /^[a-z0-9-]+\/[\w./-]+$/
const MAX_TEXT: Record<string, number> = { text: 300, long_text: 5000, address: 300, url: 500, photo: 500 }
export const REPEATS = ["none", "weekly", "biweekly", "monthly"] as const

export function normalizePhone(v: string): string | null {
  const digits = v.replace(/\D/g, "")
  if (digits.length === 10) return "+1" + digits
  if (digits.length === 11 && digits.startsWith("1")) return "+" + digits
  if (digits.length >= 11 && digits.length <= 15 && v.trim().startsWith("+")) return "+" + digits
  return null
}

function num(v: unknown): number | null {
  if (typeof v === "boolean") return null
  if (typeof v === "number" && Number.isFinite(v)) return v
  if (typeof v === "string" && /^-?\d+(\.\d+)?$/.test(v.trim())) return Number(v.trim())
  return null
}

function validDate(s: string): boolean {
  const [y, m, d] = s.split("-").map(Number)
  const dt = new Date(Date.UTC(y, m - 1, d))
  return dt.getUTCFullYear() === y && dt.getUTCMonth() === m - 1 && dt.getUTCDate() === d
}

// Python's repr of a list of strings, so error messages match exactly.
const pyList = (xs: string[] | null | undefined) => "[" + (xs ?? []).map((x) => `'${x}'`).join(", ") + "]"

export function coerce(type: OSField["type"], v: unknown, choices?: string[] | null): [unknown, string | null] {
  switch (type) {
    case "text": case "long_text": case "address": {
      if (typeof v !== "string") return [null, "must be text"]
      const s = v.trim()
      return s.length <= MAX_TEXT[type] ? [s, null] : [null, `longer than ${MAX_TEXT[type]} characters`]
    }
    case "number": {
      const n = num(v)
      return n !== null && Number.isInteger(n) ? [n, null] : [null, "must be a whole number"]
    }
    case "decimal": case "money": {
      const n = num(v)
      if (n === null) return [null, "must be a number"]
      return [type === "money" ? Math.round(n * 100) / 100 : n, null]
    }
    case "boolean": return typeof v === "boolean" ? [v, null] : [null, "must be true or false"]
    case "date": return typeof v === "string" && DATE.test(v) && validDate(v) ? [v, null] : [null, "must be a date (YYYY-MM-DD)"]
    case "time": return typeof v === "string" && TIME.test(v) ? [v, null] : [null, "must be a time (HH:MM)"]
    case "datetime": {
      const m = typeof v === "string" ? DATETIME.exec(v) : null
      return m && validDate(m[1]) ? [v, null] : [null, "must be a date and time"]
    }
    case "choice": return typeof v === "string" && (choices ?? []).includes(v) ? [v, null] : [null, `must be one of ${pyList(choices)}`]
    case "multi_choice":
      return Array.isArray(v) && v.every((x) => (choices ?? []).includes(x)) ? [[...new Set(v)], null] : [null, `must be a list of ${pyList(choices)}`]
    case "phone": {
      const p = typeof v === "string" ? normalizePhone(v) : null
      return p ? [p, null] : [null, "must be a phone number"]
    }
    case "email": return typeof v === "string" && EMAIL.test(v.trim()) ? [v.trim().toLowerCase(), null] : [null, "must be an email address"]
    case "url": return typeof v === "string" && /^https?:\/\//.test(v.trim()) && v.length <= 500 ? [v.trim(), null] : [null, "must be a web address"]
    case "reference": return typeof v === "string" && UUID.test(v) ? [v, null] : [null, "must be a record id"]
    case "photo": return typeof v === "string" && PHOTO.test(v) && v.length <= 500 ? [v, null] : [null, "must be an uploaded file"]
  }
  return [null, `unknown type ${type}`]
}

export function validateRecord(entity: OSEntity, data: Record<string, unknown>, partial = false):
  { clean: Record<string, unknown>; errors: Record<string, string> } {
  const fields = new Map(entity.fields.map((f) => [f.key, f]))
  const clean: Record<string, unknown> = {}
  const errors: Record<string, string> = {}
  for (const [k, v] of Object.entries(data)) {
    const f = fields.get(k)
    if (!f) { errors[k] = "unknown field"; continue }
    if (v === null || v === undefined || v === "" || (Array.isArray(v) && v.length === 0)) {
      if (f.required) errors[k] = "is required"
      else clean[k] = null
      continue
    }
    const [val, err] = coerce(f.type, v, f.choices)
    if (err) errors[k] = err
    else clean[k] = val
  }
  if (!partial) {
    for (const f of entity.fields) {
      const c = clean[f.key]
      if (f.required && (c === undefined || c === null || c === "" || (Array.isArray(c) && c.length === 0)) && !(f.key in errors)) errors[f.key] = "is required"
    }
  }
  return { clean, errors }
}

export function validateStatus(entity: OSEntity, status: string | null | undefined): [string | null, string | null] {
  const statuses = entity.statuses ?? []
  if (!statuses.length) return [null, status ? "this record type has no statuses" : null]
  if (!status) return [statuses[0].id, null]
  return statuses.some((s) => s.id === status) ? [status, null] : [null, "unknown status"]
}

export function outOfRange(entity: OSEntity, data: Record<string, unknown>): RangeFlag[] {
  const flags: RangeFlag[] = []
  for (const f of entity.fields) {
    const v = data[f.key]
    if (typeof v !== "number") continue
    const low = f.safe_min != null && v < f.safe_min
    const high = f.safe_max != null && v > f.safe_max
    if (low || high) flags.push({ field: f.key, label: f.label, value: v, min: f.safe_min ?? null, max: f.safe_max ?? null, direction: low ? "low" : "high" })
  }
  return flags
}

export function renderTemplate(template: string, data: Record<string, unknown>, extras: Record<string, string>): string {
  return template.replace(/\{\{\s*([a-z0-9_.]+)\s*\}\}/g, (_, k: string) => {
    const v = k in extras ? extras[k] : data[k]
    if (v === null || v === undefined) return ""
    if (Array.isArray(v)) return v.join(", ")
    return String(v)
  }).trim()
}

export function triggered(bp: OSBlueprint, entityId: string, before: Record<string, unknown> | null, beforeStatus: string | null,
  afterStatus: string | null, beforeFlags: RangeFlag[], afterFlags: RangeFlag[]): OSAutomation[] {
  const had = new Set(beforeFlags.map((f) => f.field))
  const newFlags = afterFlags.some((f) => !had.has(f.field))
  return (bp.automations ?? []).filter((a) => {
    if (a.entity !== entityId) return false
    if (a.trigger === "created") return before === null
    if (a.trigger === "status_changed") return afterStatus === a.to_status && (before === null || beforeStatus !== a.to_status)
    return newFlags
  })
}

export function mapRecord(a: OSAutomation, data: Record<string, unknown>, today: string, recordId: string | null = null, customerId: string | null = null): Record<string, unknown> {
  const out: Record<string, unknown> = {}
  for (const [t, v] of Object.entries(a.defaults ?? {})) out[t] = v === "today" ? today : v
  const special: Record<string, string | null> = { $id: recordId, $customer: customerId }
  for (const [t, s] of Object.entries(a.mapping ?? {})) {
    const v = s in special ? special[s] : data[s]
    if (v !== null && v !== undefined) out[t] = v
  }
  return out
}

// Fit copied values to the target field types (mirrors records.py convert_for).
export function convertFor(target: OSEntity, data: Record<string, unknown>): Record<string, unknown> {
  const types = new Map(target.fields.map((f) => [f.key, f.type]))
  const out: Record<string, unknown> = {}
  for (const [k, v0] of Object.entries(data)) {
    let v = v0
    const t = types.get(k)
    if (t === "date" && typeof v === "string" && v.length > 10) v = v.slice(0, 10)
    else if ((t === "text" || t === "long_text" || t === "address") && typeof v !== "string") v = String(v)
    out[k] = v
  }
  return out
}

export function nextOccurrence(day: string, repeat: string): string | null {
  if (!["weekly", "biweekly", "monthly"].includes(repeat)) return null
  const [y, m, d] = day.slice(0, 10).split("-").map(Number)
  const rest = day.slice(10)
  const iso = (dt: Date) => dt.toISOString().slice(0, 10) + rest
  if (repeat === "weekly") return iso(new Date(Date.UTC(y, m - 1, d + 7)))
  if (repeat === "biweekly") return iso(new Date(Date.UTC(y, m - 1, d + 14)))
  const [ny, nm] = m === 12 ? [y + 1, 1] : [y, m + 1]
  const last = new Date(Date.UTC(ny, nm, 0)).getUTCDate()
  return iso(new Date(Date.UTC(ny, nm - 1, Math.min(d, last))))
}
