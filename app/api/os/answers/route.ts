import { NextRequest } from "next/server"
import { admin, errorResponse, OSError, osAuth, publishedBlueprint } from "@/lib/os/server"
import { intelligencePost } from "@/lib/intelligence"
import type { OSUnknown } from "@/lib/os/types"

export const dynamic = "force-dynamic"
export const maxDuration = 300

// POST /api/os/answers {answers: {question: answer}} - the owner answers open
// questions; the onboarding workflow re-plans with them (owner-confirmed facts).
export async function POST(req: NextRequest) {
  try {
    const ctx = await osAuth(req)
    if (!ctx.isOwner) throw new OSError("Only the owner can answer setup questions", 403)
    const { answers } = await req.json()
    if (!answers || typeof answers !== "object" || !Object.keys(answers).length) throw new OSError("No answers")
    let runId: string | null = null
    try { runId = (await publishedBlueprint(ctx.tenantId, ctx.preview)).workflow_id } catch { /* not published yet */ }
    if (!runId) {
      const { data } = await admin().from("wf_runs").select("id").eq("tenant_id", ctx.tenantId).eq("workflow_type", "business_onboarding")
        .order("created_at", { ascending: false }).limit(1)
      runId = data?.[0]?.id ?? null
    }
    if (!runId) throw new OSError("No setup is in progress for this business", 404)
    const clean = Object.fromEntries(Object.entries(answers).filter(([, v]) => typeof v === "string" && v.trim()).map(([k, v]) => [k.slice(0, 80), String(v).slice(0, 1000)]))
    const status = await intelligencePost(`/v1/workflows/${runId}/answers`, { answers: clean }, { tenantId: ctx.tenantId, userId: ctx.userId }, 285_000)
    return Response.json({ ok: true, workflow: status })
  } catch (e) { return errorResponse(e) }
}

// GET /api/os/answers - setup progress and the questions still open.
export async function GET(req: NextRequest) {
  try {
    const ctx = await osAuth(req)
    const { data } = await admin().from("wf_runs").select("id, status, current_step, error, state, updated_at").eq("tenant_id", ctx.tenantId)
      .eq("workflow_type", "business_onboarding").order("created_at", { ascending: false }).limit(1)
    const run = data?.[0]
    if (!run) return Response.json({ run: null, questions: [] })
    const state = (run.state ?? {}) as { intake?: { answers?: Record<string, string> }; unknowns?: OSUnknown[]; os_blueprint?: { unknowns?: OSUnknown[] } }
    const answered = state.intake?.answers ?? {}
    const questions = (state.unknowns ?? state.os_blueprint?.unknowns ?? [])
      .filter((u) => u.required_action === "OWNER_CONFIRMATION" && !(u.field in answered))
    return Response.json({ run: { id: run.id, status: run.status, step: run.current_step, error: run.error, updated_at: run.updated_at }, questions, answered })
  } catch (e) { return errorResponse(e) }
}
