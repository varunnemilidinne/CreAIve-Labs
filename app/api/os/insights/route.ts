import { NextRequest } from "next/server"
import { admin, errorResponse, osAuth, publishedBlueprint } from "@/lib/os/server"
import { todayIn } from "@/lib/os/query"

export const dynamic = "force-dynamic"

// GET /api/os/insights - reports and win-back list computed from this business's own records.
export async function GET(req: NextRequest) {
  try {
    const ctx = await osAuth(req)
    const { blueprint: bp } = await publishedBlueprint(ctx.tenantId, ctx.preview)
    const { data } = await admin().from("os_records").select("id, entity, data, status, customer_id, created_at")
      .eq("tenant_id", ctx.tenantId).is("deleted_at", null).order("created_at", { ascending: false }).limit(5000)
    const rows = data ?? []
    const weeks = Array.from({ length: 8 }, (_, i) => todayIn(bp.timezone, -7 * (7 - i)))
    const weekOf = (d: string) => { let w = -1; for (let i = 0; i < weeks.length; i++) if (d >= weeks[i]) w = i; return w }
    const entities = bp.entities.map((e) => {
      const rs = rows.filter((r) => r.entity === e.id)
      const perWeek = weeks.map(() => 0)
      for (const r of rs) { const d = String((e.date_field && r.data?.[e.date_field]) || r.created_at).slice(0, 10); const w = weekOf(d); if (w >= 0 && d <= todayIn(bp.timezone)) perWeek[w]++ }
      const byStatus = Object.fromEntries((e.statuses ?? []).map((s) => [s.id, rs.filter((r) => r.status === s.id).length]))
      const money = e.fields.filter((f) => f.type === "money").map((f) => ({
        field: f.key, label: f.label, total: rs.reduce((s, r) => s + (Number(r.data?.[f.key]) || 0), 0),
        byStatus: Object.fromEntries((e.statuses ?? []).map((s) => [s.id, rs.filter((r) => r.status === s.id).reduce((t, r) => t + (Number(r.data?.[f.key]) || 0), 0)])),
      }))
      return { id: e.id, label: e.plural, total: rs.length, perWeek, byStatus, money }
    })
    // Win-back: customers whose last finished work is older than 45 days (or who never had any).
    const cust = bp.entities.find((e) => e.role === "customer")!
    const work = bp.entities.filter((e) => e.role === "work")
    const done = new Set(work.flatMap((e) => (e.statuses ?? []).filter((s) => s.done && !/skip|cancel|declin/i.test(s.id)).map((s) => `${e.id}:${s.id}`)))
    const last = new Map<string, string>()
    for (const r of rows) {
      const e = work.find((x) => x.id === r.entity)
      if (!e || !r.customer_id || !done.has(`${e.id}:${r.status}`)) continue
      const d = String(r.data?.[e.date_field!] ?? r.created_at).slice(0, 10)
      if (!last.has(r.customer_id) || last.get(r.customer_id)! < d) last.set(r.customer_id, d)
    }
    const cutoff = todayIn(bp.timezone, -45)
    const phone = cust.fields.find((f) => f.type === "phone")?.key
    const winBack = rows.filter((r) => r.entity === cust.id).map((r) => ({ id: r.id, name: String(r.data?.[cust.title_field] ?? ""), phone: phone ? r.data?.[phone] ?? null : null,
      last: last.get(r.id) ?? null })).filter((c) => !c.last || c.last < cutoff).slice(0, 100)
    const { count: calls } = await admin().from("calls").select("id", { count: "exact", head: true }).eq("tenant_id", ctx.tenantId)
      .gte("created_at", new Date(Date.now() - 30 * 86_400_000).toISOString())
    return Response.json({ weeks, entities, winBack, calls30: calls ?? 0 })
  } catch (e) { return errorResponse(e) }
}
