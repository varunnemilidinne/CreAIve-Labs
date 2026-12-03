import { NextRequest } from "next/server"
import { admin, errorResponse, osAuth } from "@/lib/os/server"

export const dynamic = "force-dynamic"

// GET /api/os/calls - this business's AI phone calls (tenant-scoped).
export async function GET(req: NextRequest) {
  try {
    const ctx = await osAuth(req)
    const { data } = await admin().from("calls").select("*").eq("tenant_id", ctx.tenantId).order("created_at", { ascending: false }).limit(100)
    return Response.json({ calls: data ?? [] })
  } catch (e) { return errorResponse(e) }
}
