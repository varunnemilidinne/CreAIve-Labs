// Read helpers for OS records: lists with reference titles, related records, home widgets.
import { admin } from "./server"
import type { OSBlueprint, OSEntity, OSRecord, OSWidget } from "./types"

export function todayIn(tz: string | undefined, offsetDays = 0): string {
  const d = new Date(Date.now() + offsetDays * 86_400_000)
  return new Intl.DateTimeFormat("en-CA", { timeZone: tz || "America/New_York", year: "numeric", month: "2-digit", day: "2-digit" }).format(d)
}

export function titleOf(bp: OSBlueprint, r: { entity: string; data: Record<string, unknown> }): string {
  const e = bp.entities.find((x) => x.id === r.entity)
  const v = e ? r.data[e.title_field] : null
  return v === null || v === undefined || v === "" ? "Untitled" : String(v)
}

// id -> title for every record referenced by these records (one query).
export async function referenceTitles(tenantId: string, bp: OSBlueprint, rows: OSRecord[]): Promise<Record<string, { entity: string; title: string }>> {
  const ids = new Set<string>()
  for (const r of rows) {
    const e = bp.entities.find((x) => x.id === r.entity)
    for (const f of e?.fields ?? []) if (f.type === "reference" && typeof r.data[f.key] === "string") ids.add(r.data[f.key] as string)
  }
  if (!ids.size) return {}
  const { data } = await admin().from("os_records").select("id, entity, data").eq("tenant_id", tenantId).in("id", [...ids])
  const out: Record<string, { entity: string; title: string }> = {}
  for (const r of data ?? []) {
    const e = bp.entities.find((x) => x.id === r.entity)
    const t = e ? r.data?.[e.title_field] : null
    // A reference title can itself be a reference (a visit titled by its customer); show the entity label then.
    out[r.id] = { entity: r.entity, title: t && !/^[0-9a-f-]{36}$/.test(String(t)) ? String(t) : e?.label ?? "Record" }
  }
  return out
}

export type ListQuery = { entity: OSEntity; status?: string[]; customer?: string; from?: string; to?: string; q?: string; flagged?: boolean; limit?: number }

export async function listRecords(tenantId: string, lq: ListQuery): Promise<OSRecord[]> {
  const e = lq.entity
  let q = admin().from("os_records").select("*").eq("tenant_id", tenantId).eq("entity", e.id).is("deleted_at", null)
  if (lq.status?.length) q = q.in("status", lq.status)
  if (lq.customer) q = q.eq("customer_id", lq.customer)
  if (e.date_field && lq.from) q = q.gte(`data->>${e.date_field}`, lq.from)
  if (e.date_field && lq.to) q = q.lte(`data->>${e.date_field}`, lq.to + "~")
  if (lq.q) q = q.ilike(`data->>${e.title_field}`, `%${lq.q.replace(/[%_]/g, "")}%`)
  if (lq.flagged) q = q.neq("flags", "[]")
  q = e.date_field ? q.order(`data->>${e.date_field}`, { ascending: !!(lq.from || lq.to), nullsFirst: false }) : q.order("created_at", { ascending: false })
  const { data, error } = await q.limit(Math.min(lq.limit ?? 200, 500))
  if (error) throw error
  return (data ?? []) as OSRecord[]
}

export async function relatedRecords(tenantId: string, bp: OSBlueprint, rec: OSRecord): Promise<{ entity: string; records: OSRecord[] }[]> {
  const out: { entity: string; records: OSRecord[] }[] = []
  for (const e of bp.entities) {
    const refs = e.fields.filter((f) => f.type === "reference" && f.ref_entity === rec.entity)
    if (!refs.length) continue
    const ors = refs.map((f) => `data->>${f.key}.eq.${rec.id}`).join(",")
    const { data } = await admin().from("os_records").select("*").eq("tenant_id", tenantId).eq("entity", e.id).is("deleted_at", null)
      .or(ors).order("created_at", { ascending: false }).limit(50)
    if (data?.length) out.push({ entity: e.id, records: data as OSRecord[] })
  }
  return out
}

function periodStart(tz: string | undefined, period: OSWidget["period"]): string | null {
  if (period === "today") return todayIn(tz)
  if (period === "week") return todayIn(tz, -6)
  if (period === "month") return todayIn(tz, -29)
  return null
}

export type WidgetData = { widget: OSWidget; value: number; records?: OSRecord[] }

export async function widgetData(tenantId: string, bp: OSBlueprint): Promise<WidgetData[]> {
  const tz = bp.timezone
  return Promise.all(bp.home.map(async (w): Promise<WidgetData> => {
    const e = bp.entities.find((x) => x.id === w.entity)!
    const base = () => {
      let q = admin().from("os_records").select("*", { count: "exact" }).eq("tenant_id", tenantId).eq("entity", e.id).is("deleted_at", null)
      if (w.statuses?.length) q = q.in("status", w.statuses)
      const start = periodStart(tz, w.period ?? "all")
      if (start && e.date_field) q = q.gte(`data->>${e.date_field}`, start).lte(`data->>${e.date_field}`, todayIn(tz) + "~")
      return q
    }
    if (w.type === "today") {
      const t = todayIn(tz)
      const { data, count } = await base().gte(`data->>${e.date_field}`, t).lte(`data->>${e.date_field}`, t + "~").order(`data->>${e.date_field}`).limit(8)
      return { widget: w, value: count ?? 0, records: (data ?? []) as OSRecord[] }
    }
    if (w.type === "alerts") {
      const { data, count } = await base().neq("flags", "[]").order("updated_at", { ascending: false }).limit(5)
      return { widget: w, value: count ?? 0, records: (data ?? []) as OSRecord[] }
    }
    if (w.type === "recent") {
      const { data, count } = await base().order("created_at", { ascending: false }).limit(5)
      return { widget: w, value: count ?? 0, records: (data ?? []) as OSRecord[] }
    }
    if (w.type === "sum") {
      const { data } = await base().limit(5000)
      const value = (data ?? []).reduce((s, r) => s + (Number(r.data?.[w.field!]) || 0), 0)
      return { widget: w, value: Math.round(value * 100) / 100 }
    }
    const { count } = await base().limit(1)
    return { widget: w, value: count ?? 0 }
  }))
}
