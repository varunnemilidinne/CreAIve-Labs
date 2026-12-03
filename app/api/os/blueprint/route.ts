import { NextRequest } from "next/server"
import { admin, blueprintFor, errorResponse, osAuth, publishedBlueprint } from "@/lib/os/server"

export const dynamic = "force-dynamic"

// GET /api/os/blueprint - the signed-in business's published operating system.
export async function GET(req: NextRequest) {
  try {
    const ctx = await osAuth(req)
    const pub = await publishedBlueprint(ctx.tenantId, ctx.preview)
    const { data: tenant } = await admin().from("tenants").select("name").eq("id", ctx.tenantId).single()
    const { count: pending } = await admin().from("os_events").select("id", { count: "exact", head: true })
      .eq("tenant_id", ctx.tenantId).eq("status", "needs_approval")
    return Response.json({ blueprint: blueprintFor(ctx, pub.blueprint), preview: Boolean(ctx.preview), version: pub.version, approved: pub.approved, tenant: { id: ctx.tenantId, name: tenant?.name },
      me: { role: ctx.role, isOwner: ctx.isOwner }, pendingApprovals: pending ?? 0 })
  } catch (e) { return errorResponse(e) }
}
