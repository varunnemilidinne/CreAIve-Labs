import { NextRequest } from "next/server"
import { admin, errorResponse, OSError, osAuth, publishedBlueprint } from "@/lib/os/server"

export const dynamic = "force-dynamic"

// GET /api/os/automations - automations, whether each is on, and recent runs.
export async function GET(req: NextRequest) {
  try {
    const ctx = await osAuth(req)
    const pub = await publishedBlueprint(ctx.tenantId, ctx.preview)
    const { data: events } = await admin().from("os_events").select("created_at, record_id, entity, kind, status, automation_id, detail")
      .eq("tenant_id", ctx.tenantId).order("created_at", { ascending: false }).limit(50)
    const automations = (pub.blueprint.automations ?? []).map((a) => ({ ...a, enabled: a.requires_approval === false || pub.approved.includes(a.id) }))
    return Response.json({ automations, events: events ?? [] })
  } catch (e) { return errorResponse(e) }
}

// PATCH /api/os/automations {id, enabled} - the owner turns a customer-facing automation on or off.
export async function PATCH(req: NextRequest) {
  try {
    const ctx = await osAuth(req)
    if (!ctx.isOwner) throw new OSError("Only the owner can change automations", 403)
    const pub = await publishedBlueprint(ctx.tenantId, ctx.preview)
    const { id, enabled } = await req.json()
    const a = (pub.blueprint.automations ?? []).find((x) => x.id === id)
    if (!a) throw new OSError("Unknown automation", 404)
    const approved = new Set(pub.approved)
    if (enabled) approved.add(id)
    else approved.delete(id)
    await admin().from("os_blueprints").update({ approved_automations: [...approved] }).eq("id", pub.id)
    return Response.json({ ok: true, approved: [...approved] })
  } catch (e) { return errorResponse(e) }
}
