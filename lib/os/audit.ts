// Auditable decisions (signal -> evidence -> decision summary -> tool -> validation -> outcome)
// and prediction outcomes for calibration. No private reasoning is stored; only facts used.
import { admin } from "./server"

export type DecisionLog = {
  tenantId: string; actor: string; action: string; mode?: string | null; decision?: string | null
  signal: Record<string, unknown>; evidence: unknown[]; summary: string; tool?: string | null
  validation: Record<string, unknown>; outcome: Record<string, unknown>; recordId?: string | null; predictionId?: string | null; traceId?: string | null
}

export async function logDecision(d: DecisionLog) {
  await admin().from("ai_decisions").insert([{ tenant_id: d.tenantId, actor: d.actor, action: d.action, mode: d.mode ?? null, decision: d.decision ?? null,
    signal: d.signal, evidence: d.evidence.slice(0, 30), summary: d.summary.slice(0, 1000), tool: d.tool ?? null, validation: d.validation,
    outcome: d.outcome, record_id: d.recordId ?? null, prediction_id: d.predictionId ?? null, trace_id: d.traceId ?? null }])
}

// An AI-created record is a prediction; what the owner does with it is the actual outcome.
// Changing a predicted field or deleting the record = wrong; moving it forward untouched = right.
export async function resolveRecordPrediction(tenantId: string, recordId: string, change: { deleted?: boolean; changed?: string[]; statusAdvanced?: boolean }) {
  const { data } = await admin().from("ai_predictions").select("id, prediction").eq("tenant_id", tenantId).eq("subject", recordId).is("resolved_at", null).limit(1)
  const p = data?.[0]
  if (!p) return
  const predicted = new Set(Object.keys((p.prediction?.request ?? {}) as Record<string, unknown>))
  const corrected = (change.changed ?? []).filter((k) => predicted.has(k))
  let correct: boolean | null = null
  if (change.deleted) correct = false
  else if (corrected.length) correct = false
  else if (change.statusAdvanced) correct = true
  if (correct === null) return
  await admin().from("ai_predictions").update({ correct, resolved_at: new Date().toISOString(),
    actual_outcome: { deleted: !!change.deleted, corrected_fields: corrected }, error: corrected.length || change.deleted ? { corrected_fields: corrected, deleted: !!change.deleted } : null }).eq("id", p.id)
}
