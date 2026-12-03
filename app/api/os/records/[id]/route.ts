import { NextRequest } from "next/server"
import { admin, deleteRecord, entityOf, errorResponse, getRecord, OSError, osAuth, publishedBlueprint, redact, writeRecord } from "@/lib/os/server"
import { referenceTitles, relatedRecords } from "@/lib/os/query"

export const dynamic = "force-dynamic"
type Ctx = { params: Promise<{ id: string }> }

// GET /api/os/records/:id - the record, its references, related records and automation history.
export async function GET(req: NextRequest, { params }: Ctx) {
  try {
    const { id } = await params
    const ctx = await osAuth(req)
    const pub = await publishedBlueprint(ctx.tenantId, ctx.preview)
    const rec = await getRecord(ctx.tenantId, id)
    if (!rec) throw new OSError("Record not found", 404)
    const related = await relatedRecords(ctx.tenantId, pub.blueprint, rec)
    const all = [rec, ...related.flatMap((r) => r.records)]
    const { data: events } = await admin().from("os_events").select("created_at, kind, status, automation_id, detail")
      .eq("tenant_id", ctx.tenantId).eq("record_id", id).order("created_at", { ascending: false }).limit(20)
    const { data: decisions } = ctx.isOwner ? await admin().from("ai_decisions").select("created_at, actor, action, mode, decision, signal, evidence, summary, tool, validation, outcome")
      .eq("tenant_id", ctx.tenantId).eq("record_id", id).order("created_at", { ascending: false }).limit(10) : { data: [] }
    return Response.json({ record: redact(pub.blueprint, ctx, [rec])[0], related: related.map((g) => ({ ...g, records: redact(pub.blueprint, ctx, g.records) })),
      refs: await referenceTitles(ctx.tenantId, pub.blueprint, all), events: events ?? [], decisions: decisions ?? [] })
  } catch (e) { return errorResponse(e) }
}

// PATCH /api/os/records/:id {data?, status?, repeat?}
export async function PATCH(req: NextRequest, { params }: Ctx) {
  try {
    const { id } = await params
    const ctx = await osAuth(req)
    const pub = await publishedBlueprint(ctx.tenantId, ctx.preview)
    const rec = await getRecord(ctx.tenantId, id)
    if (!rec) throw new OSError("Record not found", 404)
    const body = await req.json()
    const data = { ...(body.data ?? {}) }
    if (!ctx.isOwner) for (const f of entityOf(pub.blueprint, rec.entity).fields) if (f.sensitive) delete data[f.key]
    const saved = await writeRecord(ctx, pub, { entity: rec.entity, data, status: body.status, repeat: body.repeat }, id)
    return Response.json({ record: redact(pub.blueprint, ctx, [saved])[0] })
  } catch (e) { return errorResponse(e) }
}

export async function DELETE(req: NextRequest, { params }: Ctx) {
  try {
    const { id } = await params
    const ctx = await osAuth(req)
    if (!ctx.isOwner) throw new OSError("Only the owner can delete records", 403)
    await deleteRecord(ctx.tenantId, id)
    return Response.json({ ok: true })
  } catch (e) { return errorResponse(e) }
}
