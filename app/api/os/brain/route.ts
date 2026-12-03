import { NextRequest } from "next/server"
import { admin, errorResponse, OSError, osAuth, publishedBlueprint } from "@/lib/os/server"
import { referenceTitles, todayIn } from "@/lib/os/query"
import { intelligence } from "@/lib/intelligence"
import type { OSRecord } from "@/lib/os/types"

export const dynamic = "force-dynamic"
export const maxDuration = 60
const brain = intelligence("os.brain")

// POST /api/os/brain {question?} - answers from this business's own records (or a morning briefing).
export async function POST(req: NextRequest) {
  try {
    const ctx = await osAuth(req)
    const { blueprint: bp } = await publishedBlueprint(ctx.tenantId, ctx.preview)
    const { question } = await req.json().catch(() => ({}))
    if (question && (typeof question !== "string" || question.length > 500)) throw new OSError("Ask a shorter question")
    const { data } = await admin().from("os_records").select("*").eq("tenant_id", ctx.tenantId).is("deleted_at", null)
      .order("updated_at", { ascending: false }).limit(300)
    const rows = (data ?? []) as OSRecord[]
    const refs = await referenceTitles(ctx.tenantId, bp, rows)
    const lines = rows.map((r) => {
      const e = bp.entities.find((x) => x.id === r.entity)
      if (!e) return ""
      const fields = e.fields.filter((f) => f.type !== "photo" && r.data[f.key] != null)
        .map((f) => `${f.label}=${f.type === "reference" ? refs[String(r.data[f.key])]?.title ?? "?" : String(r.data[f.key]).slice(0, 120)}`)
      const st = e.statuses?.find((s) => s.id === r.status)?.label
      return `[${e.label}] ${fields.join("; ")}${st ? `; status=${st}` : ""}${r.flags?.length ? "; OUT OF RANGE: " + r.flags.map((f) => f.label).join(",") : ""}`
    }).filter(Boolean)
    const { data: calls } = await admin().from("calls").select("created_at, summary").eq("tenant_id", ctx.tenantId).order("created_at", { ascending: false }).limit(15)
    const context = `Business: ${bp.brand.name} (${bp.trade_label}). Today is ${todayIn(bp.timezone)} (${bp.timezone}).
Record types: ${bp.entities.map((e) => `${e.plural} (${e.role})`).join(", ")}.
RECORDS (most recently updated first, up to 300):
${lines.join("\n") || "none yet"}
RECENT CALLS:
${(calls ?? []).map((c) => `${String(c.created_at).slice(0, 10)}: ${String(c.summary ?? "").slice(0, 200)}`).join("\n") || "none"}`
    const res = await brain.messages.create({
      model: "claude-haiku-4-5-20251001", max_tokens: 700,
      system: `You are the business assistant for ${bp.brand.name}. Answer only from the records given; if they do not contain the answer, say so plainly. Use the owner's words (${bp.entities.map((e) => e.plural).join(", ")}). Be brief and specific: names, dates, counts. No emojis. No markdown headers.`,
      messages: [{ role: "user", content: `${context}\n\n${question ? `QUESTION: ${question}` : "Give me a short morning briefing: what is on today, what is overdue or out of range, and the one thing I should do first."}` }],
    }, { tenantId: ctx.tenantId, userId: ctx.userId })
    const text = res.content.filter((c) => c.type === "text").map((c) => (c as { text: string }).text).join("\n").trim()
    return Response.json({ answer: text, records_considered: rows.length })
  } catch (e) { return errorResponse(e) }
}
