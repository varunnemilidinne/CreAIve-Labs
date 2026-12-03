import { NextRequest } from "next/server"
import { errorResponse, osAuth, publishedBlueprint, redact } from "@/lib/os/server"
import { referenceTitles, widgetData } from "@/lib/os/query"

export const dynamic = "force-dynamic"

// GET /api/os/summary - data for every home widget in the blueprint.
export async function GET(req: NextRequest) {
  try {
    const ctx = await osAuth(req)
    const pub = await publishedBlueprint(ctx.tenantId, ctx.preview)
    const widgets = await widgetData(ctx.tenantId, pub.blueprint)
    const refs = await referenceTitles(ctx.tenantId, pub.blueprint, widgets.flatMap((w) => w.records ?? []))
    return Response.json({ widgets: widgets.map((w) => ({ ...w, records: w.records ? redact(pub.blueprint, ctx, w.records) : undefined })), refs })
  } catch (e) { return errorResponse(e) }
}
