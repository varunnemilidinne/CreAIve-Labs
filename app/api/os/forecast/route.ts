import { NextRequest } from "next/server"
import { errorResponse, osAuth } from "@/lib/os/server"
import { intelligenceGet } from "@/lib/intelligence"

export const dynamic = "force-dynamic"
export const maxDuration = 60

// GET /api/os/forecast - prediction vs actual per work type (tenant learning loop).
export async function GET(req: NextRequest) {
  try {
    const ctx = await osAuth(req)
    const q = ctx.preview ? `?blueprint_id=${encodeURIComponent(ctx.preview)}` : ""
    return Response.json(await intelligenceGet(`/v1/os/forecast${q}`, { tenantId: ctx.tenantId, userId: ctx.userId }))
  } catch (e) { return errorResponse(e) }
}
