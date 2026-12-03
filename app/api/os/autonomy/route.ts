import { NextRequest } from "next/server"
import { errorResponse, OSError, osAuth } from "@/lib/os/server"
import { intelligenceGet, intelligencePost, IntelligenceError } from "@/lib/intelligence"

export const dynamic = "force-dynamic"

// GET: what each AI action has earned (shadow -> assisted -> autonomous) from measured results.
export async function GET(req: NextRequest) {
  try {
    const ctx = await osAuth(req)
    return Response.json(await intelligenceGet("/v1/os/autonomy", { tenantId: ctx.tenantId, userId: ctx.userId }))
  } catch (e) { return errorResponse(e) }
}

// POST {action, mode}: the owner grants or withdraws autonomy (never above what was earned).
export async function POST(req: NextRequest) {
  try {
    const ctx = await osAuth(req)
    if (!ctx.isOwner) throw new OSError("Only the owner can change this", 403)
    const body = await req.json()
    return Response.json(await intelligencePost("/v1/os/autonomy", { action: body.action, mode: body.mode }, { tenantId: ctx.tenantId, userId: ctx.userId }, 30_000))
  } catch (e) {
    if (e instanceof IntelligenceError) return Response.json({ error: e.message }, { status: e.status })
    return errorResponse(e)
  }
}
