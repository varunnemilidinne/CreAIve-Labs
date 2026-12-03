// Phone intake for generated systems. The runtime (Python) does verified extraction and
// the selective decision (ANSWER / ABSTAIN / ESCALATE) and returns the exact writes; this
// file applies them with the same validated write path as the dashboard, and audits it.
import { intelligencePost } from "@/lib/intelligence"
import { sendToTenantOwners } from "@/lib/push"
import { admin, OSError, writeRecord, type Published } from "./server"
import { logDecision } from "./audit"
import { todayIn } from "./query"

type Plan = { customer_entity: string; customer_data: Record<string, unknown>; phone_key: string | null; phone: string | null
  intake_entity: string | null; customer_field: string | null; request_data: Record<string, unknown> | null; to_confirm: string[] }
type IntakeResult = { decision: "ANSWER" | "ABSTAIN" | "ESCALATE" | "RESEARCH_MORE"; reason: string; evidence: { field: string; value: unknown; quote: string }[]
  rejected: { field: string; why: string }[]; band: string; prediction_id: string | null; plan: Plan | Record<string, never> }

export async function handleOSCall(pub: Published, tenantId: string, call: { call_id: string; from_number?: string; transcript?: string; summary?: string }) {
  const bp = pub.blueprint
  const { data: seen } = await admin().from("os_events").select("id").eq("tenant_id", tenantId).eq("kind", "intake").contains("detail", { call_id: call.call_id }).limit(1)
  if (seen?.length || !call.transcript) return
  const today = todayIn(bp.timezone)
  const { data: auto } = await admin().from("ai_autonomy").select("mode").eq("tenant_id", tenantId).eq("action", "phone_intake").maybeSingle()
  const mode = auto?.mode ?? "shadow"
  const detail: Record<string, unknown> = { call_id: call.call_id, mode }
  let res: IntakeResult | null = null
  try {
    res = await intelligencePost<IntakeResult>("/v1/os/intake", { blueprint: bp, transcript: call.transcript, today, subject: null,
      caller_phone: call.from_number ?? null, summary: call.summary ?? "" }, { tenantId, task: "EXTRACTION" }, 60_000)
    detail.decision = res.decision
    const plan = res.plan as Plan
    const ctx = { tenantId, userId: null }
    let customerId: string | null = null
    let recordId: string | null = null
    if (plan.customer_entity) {
      if (plan.phone && plan.phone_key) {
        const { data: existing } = await admin().from("os_records").select("id").eq("tenant_id", tenantId).eq("entity", plan.customer_entity)
          .is("deleted_at", null).eq(`data->>${plan.phone_key}`, plan.phone).limit(1)
        customerId = existing?.[0]?.id ?? null
      }
      if (!customerId) customerId = (await writeRecord(ctx, pub, { entity: plan.customer_entity, data: plan.customer_data, source: "phone" })).id
      detail.customer_id = customerId
    }
    if (res.decision === "ANSWER" && plan.intake_entity && plan.request_data) {
      const data = { ...plan.request_data, ...(plan.customer_field && customerId ? { [plan.customer_field]: customerId } : {}) }
      const rec = await writeRecord(ctx, pub, { entity: plan.intake_entity, data, source: "phone" })
      recordId = rec.id
      if (res.prediction_id) await admin().from("ai_predictions").update({ subject: rec.id }).eq("id", res.prediction_id)
      const label = bp.entities.find((e) => e.id === plan.intake_entity)?.label.toLowerCase() ?? "request"
      await sendToTenantOwners(tenantId, { title: `New ${label} from a call${mode === "shadow" ? " (please check it)" : ""}`,
        body: (call.summary ?? "").slice(0, 150), url: `/dashboard/os/r/${rec.id}` })
    } else if (res.decision === "ESCALATE") {
      await sendToTenantOwners(tenantId, { title: "A caller needs you", body: (res.reason || call.summary || "Open AI calls for the transcript.").slice(0, 150),
        url: customerId ? `/dashboard/os/r/${customerId}` : "/dashboard/os/f/calls" })
    }
    detail.record_id = recordId
    await admin().from("os_events").insert([{ tenant_id: tenantId, record_id: recordId ?? customerId, entity: plan.intake_entity ?? plan.customer_entity ?? null,
      kind: "intake", status: "done", detail }])
    await logDecision({ tenantId, actor: "phone_intake", action: res.decision === "ANSWER" ? "create_request" : res.decision.toLowerCase(), mode, decision: res.decision,
      signal: { call_id: call.call_id, from: call.from_number ?? null, summary: call.summary ?? "" },
      evidence: res.evidence.map((e) => ({ field: e.field, value: e.value, quote: e.quote })),
      summary: res.decision === "ANSWER" ? `Caller asked for service; ${res.evidence.length} details taken from their own words${plan.to_confirm?.length ? `; to confirm: ${plan.to_confirm.join(", ")}` : ""}.`
        : res.reason || res.decision,
      tool: recordId ? "records.create" : customerId ? "records.create (customer only)" : null,
      validation: { evidence_band: res.band, rejected_values: res.rejected }, outcome: { record_id: recordId, customer_id: customerId },
      recordId: recordId ?? customerId, predictionId: res.prediction_id })
  } catch (e) {
    detail.error = e instanceof OSError ? { message: e.message, fields: e.details } : String(e).slice(0, 300)
    await admin().from("os_events").insert([{ tenant_id: tenantId, record_id: null, entity: bp.phone_agent.intake_entity, kind: "intake", status: "failed", detail }])
    await logDecision({ tenantId, actor: "phone_intake", action: "failed", mode, decision: res?.decision ?? null, signal: { call_id: call.call_id },
      evidence: res?.evidence ?? [], summary: "Could not record this call automatically; the owner was asked to follow up.", tool: "records.create",
      validation: { error: detail.error }, outcome: {}, predictionId: res?.prediction_id ?? null })
    await sendToTenantOwners(tenantId, { title: "A caller needs a follow-up", body: (call.summary ?? "Open AI calls to see the transcript.").slice(0, 150), url: "/dashboard/os/f/calls" })
  }
}
