// Client for the creAIve Intelligence Runtime (Python, /api/intelligence).
//
// Every AI call in the product goes through the runtime, which routes models,
// enforces budgets, retries and falls back across providers, and traces
// tokens, cost and latency. This client keeps the Anthropic SDK call shape so
// existing code only changes how the client is created:
//
//   const anthropic = intelligence("retell-webhook")
//   const msg = await anthropic.messages.create({ model, max_tokens, messages }, { tenantId })
//
// Server-only: it sends INTELLIGENCE_SERVICE_TOKEN.

import type Anthropic from "@anthropic-ai/sdk"

export type IntelligenceMeta = {
  tenantId?: string | null
  userId?: string | null
  task?: "PASSTHROUGH" | "SIMPLE_ACTION" | "GENERATION" | "EXTRACTION" | "TENANT_QA" | "RAG_QA" | "ANALYSIS" | "PLANNING" | "VISION"
  sessionId?: string
  workflowId?: string
}

export type IntelligenceMessage = Anthropic.Message & {
  _intelligence?: { trace_id: string; model: string; cost_usd: number; fallbacks: number; retries: number }
}

export class IntelligenceError extends Error {
  constructor(message: string, readonly status: number, readonly code?: string) {
    super(message)
    this.name = "IntelligenceError"
  }
}

function baseUrl(): string {
  const explicit = process.env.INTELLIGENCE_URL?.replace(/\\n/g, "").trim()
  if (explicit) return explicit.replace(/\/$/, "")
  const app = (process.env.NEXT_PUBLIC_APP_URL ?? "https://app.creaivelabs.com").replace(/\\n/g, "").trim()
  return `${app.replace(/\/$/, "")}/api/intelligence`
}

async function post<T>(path: string, body: unknown, meta: IntelligenceMeta, timeoutMs: number): Promise<T> {
  const token = process.env.INTELLIGENCE_SERVICE_TOKEN?.replace(/\\n/g, "").trim()
  if (!token) throw new IntelligenceError("INTELLIGENCE_SERVICE_TOKEN is not set", 500, "not_configured")
  const headers: Record<string, string> = { "Content-Type": "application/json", "x-intelligence-token": token }
  if (meta.tenantId) headers["x-tenant-id"] = meta.tenantId
  if (meta.userId) headers["x-user-id"] = meta.userId
  if (meta.sessionId) headers["x-session-id"] = meta.sessionId
  if (meta.workflowId) headers["x-workflow-id"] = meta.workflowId
  const res = await fetch(`${baseUrl()}${path}`, {
    method: "POST", headers, body: JSON.stringify(body), cache: "no-store", signal: AbortSignal.timeout(timeoutMs),
  })
  const text = await res.text()
  let data: Record<string, unknown> = {}
  try { data = text ? JSON.parse(text) : {} } catch { data = { error: text.slice(0, 300) } }
  if (!res.ok) throw new IntelligenceError(String(data.error ?? data.detail ?? `Intelligence runtime error ${res.status}`), res.status, data.code as string | undefined)
  return data as T
}

export function intelligence(feature: string, defaults: IntelligenceMeta = {}) {
  return {
    messages: {
      create(params: Anthropic.MessageCreateParamsNonStreaming, meta: IntelligenceMeta = {}): Promise<IntelligenceMessage> {
        const m = { ...defaults, ...meta }
        return post<IntelligenceMessage>("/v1/messages", { ...params, feature, ...(m.task ? { task: m.task } : {}) }, m, 290_000)
      },
    },
  }
}

// Structured intelligence endpoints (router, retrieval, tools, agents).
export async function executeIntelligence<T = unknown>(feature: string, body: Record<string, unknown>, meta: IntelligenceMeta = {}): Promise<T> {
  return post<T>("/v1/execute", { ...body, feature }, meta, 290_000)
}

// Any runtime route (workflows, owner answers).
export async function intelligencePost<T = unknown>(path: string, body: unknown, meta: IntelligenceMeta = {}, timeoutMs = 290_000): Promise<T> {
  return post<T>(path, body, meta, timeoutMs)
}

export async function intelligenceGet<T = unknown>(path: string, meta: IntelligenceMeta = {}, timeoutMs = 55_000): Promise<T> {
  const token = process.env.INTELLIGENCE_SERVICE_TOKEN?.replace(/\\n/g, "").trim()
  if (!token) throw new IntelligenceError("INTELLIGENCE_SERVICE_TOKEN is not set", 500, "not_configured")
  const headers: Record<string, string> = { "x-intelligence-token": token }
  if (meta.tenantId) headers["x-tenant-id"] = meta.tenantId
  if (meta.userId) headers["x-user-id"] = meta.userId
  const res = await fetch(`${baseUrl()}${path}`, { headers, cache: "no-store", signal: AbortSignal.timeout(timeoutMs) })
  const data = await res.json().catch(() => ({}))
  if (!res.ok) throw new IntelligenceError(String(data.error ?? data.detail ?? `Intelligence runtime error ${res.status}`), res.status, data.code)
  return data as T
}
