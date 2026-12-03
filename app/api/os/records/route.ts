import { NextRequest } from "next/server"
import { entityOf, errorResponse, osAuth, publishedBlueprint, redact, writeRecord } from "@/lib/os/server"
import { listRecords, referenceTitles } from "@/lib/os/query"

export const dynamic = "force-dynamic"

// GET /api/os/records?entity=visit&status=a,b&customer=<id>&from=YYYY-MM-DD&to=YYYY-MM-DD&q=text&flagged=1
export async function GET(req: NextRequest) {
  try {
    const ctx = await osAuth(req)
    const pub = await publishedBlueprint(ctx.tenantId, ctx.preview)
    const p = req.nextUrl.searchParams
    const entity = entityOf(pub.blueprint, p.get("entity") ?? "")
    const records = await listRecords(ctx.tenantId, {
      entity, status: p.get("status")?.split(",").filter(Boolean), customer: p.get("customer") ?? undefined,
      from: p.get("from") ?? undefined, to: p.get("to") ?? undefined, q: p.get("q") ?? undefined, flagged: p.get("flagged") === "1",
      limit: Number(p.get("limit") ?? 200),
    })
    return Response.json({ records: redact(pub.blueprint, ctx, records), refs: await referenceTitles(ctx.tenantId, pub.blueprint, records) })
  } catch (e) { return errorResponse(e) }
}

// POST /api/os/records {entity, data, status?, repeat?}
export async function POST(req: NextRequest) {
  try {
    const ctx = await osAuth(req)
    const pub = await publishedBlueprint(ctx.tenantId, ctx.preview)
    const body = await req.json()
    const entity = entityOf(pub.blueprint, String(body.entity ?? ""))
    const data = { ...(body.data ?? {}) }
    if (!ctx.isOwner) for (const f of entity.fields) if (f.sensitive) delete data[f.key]
    const rec = await writeRecord(ctx, pub, { entity: entity.id, data, status: body.status, repeat: body.repeat, source: ctx.preview ? "verify" : undefined })
    return Response.json({ record: redact(pub.blueprint, ctx, [rec])[0] }, { status: 201 })
  } catch (e) { return errorResponse(e) }
}
