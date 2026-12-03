"use client"
import { use, useState } from "react"
import { Legend, SPAN_LEGEND, Waterfall, type SpanRow } from "@/components/ai/charts"
import { useAdmin } from "@/components/ai/hooks"
import { A, C, Card, Grid, Json, Kpi, Loading, Pill, Table, statusTone } from "@/components/ai/ui"
import { fmt } from "@/lib/ai-admin"

export default function TraceDetail({ params }: { params: Promise<{ id: string }> }) {
  const { id } = use(params)
  const { data, error } = useAdmin<any>(`/traces/${id}`)
  const [sel, setSel] = useState<SpanRow | null>(null)
  if (!data) return <Loading error={error} />
  const t = data.trace
  const intent = t.router_result?.intent
  return (
    <div style={{ display: "grid", gap: 14 }}>
      <div>
        <A href="/ai/traces">All traces</A>
        <h1 style={{ margin: "6px 0 0", fontSize: 22, fontWeight: 900 }}>{t.feature} <Pill tone={statusTone(t.status)}>{t.status}</Pill></h1>
        <div style={{ color: C.muted, fontSize: 12, marginTop: 4 }}>trace {t.trace_id} · {fmt.time(t.created_at)}{t.workflow_id ? <> · workflow <A href={`/ai/workflows/${t.workflow_id}`}>{t.workflow_id.slice(0, 8)}</A></> : null}
          {t.tenant_id ? <> · tenant <A href={`/ai/traces?tenant=${t.tenant_id}`}>{t.tenant_id.slice(0, 8)}</A></> : null}</div>
      </div>
      {data.root_cause && <div style={{ background: "#ffebe9", border: "1px solid #ff818266", borderRadius: 10, padding: "10px 14px", fontSize: 13 }}>
        <b>Root cause:</b> {data.root_cause.span ? `${data.root_cause.kind} span "${data.root_cause.span}": ${data.root_cause.error ?? "error"}` : <Json value={data.root_cause.validation} />}</div>}
      {t.error && !data.root_cause && <div style={{ color: C.red, fontSize: 13 }}>{t.error}</div>}
      <Grid min={140}>
        <Kpi label="Latency" value={fmt.ms(t.latency_ms)} />
        <Kpi label="Model" value={t.model ?? "code"} sub={t.provider} />
        <Kpi label="Tokens in / out" value={`${fmt.n(t.input_tokens)} / ${fmt.n(t.output_tokens)}`} sub={`${fmt.n(t.cached_input_tokens)} cached`} />
        <Kpi label="Cost" value={fmt.usd(t.cost_usd)} />
        <Kpi label="Retries / fallbacks / escalations" value={`${t.retries} / ${t.fallbacks} / ${t.escalations}`} />
        <Kpi label="Intent" value={intent?.intent ?? t.task_type ?? "-"} sub={intent ? `${intent.method} · confidence ${intent.confidence}` : undefined} />
      </Grid>
      <Card title="Execution" right={<Legend items={SPAN_LEGEND.slice(0, 8)} />}>
        <Waterfall spans={data.spans} onSelect={setSel} selected={sel?.span_id} />
      </Card>
      {sel && <Card title={`${sel.kind}: ${sel.name}`} right={<button onClick={() => setSel(null)}>Close</button>}>
        <Grid min={260}>
          <div><div style={{ fontSize: 12, color: C.muted, marginBottom: 4 }}>Input</div><Json value={sel.input ?? "-"} /></div>
          <div><div style={{ fontSize: 12, color: C.muted, marginBottom: 4 }}>Output</div><Json value={sel.output ?? "-"} /></div>
          <div><div style={{ fontSize: 12, color: C.muted, marginBottom: 4 }}>Attributes (model, tokens, cost, errors)</div><Json value={{ ...sel.attributes, duration_ms: sel.duration_ms, status: sel.status }} /></div>
        </Grid>
      </Card>}
      <Grid min={320}>
        <Card title="Routing and model plan"><Json value={t.router_result ?? "-"} /></Card>
        <Card title="Validation"><Json value={t.validation ?? "no structured validation on this request"} /></Card>
      </Grid>
      <Card title={`Evidence used (${data.claims.length} claims)`}>
        <Table rows={data.claims} empty="No claims were retrieved for this request." cols={[
          { key: "statement", label: "Claim", render: (c) => <A href={`/ai/claims?id=${c.id}`}>{c.statement}</A> },
          { key: "status", label: "Status", render: (c) => <Pill tone={statusTone(c.status)}>{c.status}</Pill> },
          { key: "confidence", label: "Confidence", align: "right" },
          { key: "evidence", label: "Sources", render: (c) => c.evidence.map((e: any) => <div key={e.source_id} style={{ fontSize: 12 }}>
            {e.source?.url ? <a href={e.source.url} target="_blank" rel="noreferrer">{e.source?.title || e.source.url}</a> : e.source?.source_type}: "{e.evidence_text.slice(0, 120)}"</div>) },
        ]} />
        {t.retrieval_scores && <div style={{ marginTop: 10 }}><div style={{ fontSize: 12, color: C.muted }}>Retrieval and reranker scores</div><Json value={{ retrieval: t.retrieval_scores, reranker: t.reranker_scores }} /></div>}
      </Card>
      <Grid min={320}>
        <Card title="Tools"><Json value={{ discovered: t.tools_discovered, exposed: t.tools_exposed, invoked: t.tools_invoked }} /></Card>
        <Card title="Result, feedback and outcome"><Json value={{ final_result: t.final_result, user_feedback: t.user_feedback, business_outcome: t.business_outcome,
          feedback: data.feedback, outcomes: data.outcomes, versions: t.versions, prompt: t.prompt_id ? `${t.prompt_id} v${t.prompt_version}` : null }} /></Card>
      </Grid>
    </div>
  )
}
