"use client"
import { Suspense } from "react"
import { BarList, Funnel, Histogram } from "@/components/ai/charts"
import { useAdmin, useQueryState, qs } from "@/components/ai/hooks"
import { A, C, Card, Grid, Kpi, Loading, Pill, Table, WindowPicker, statusTone } from "@/components/ai/ui"
import { fmt } from "@/lib/ai-admin"

const LEVELS = ["L1_tenant_claims", "L2_customer_memory", "L3_trade_profile", "L4_playbooks", "L5_approved_configs", "L6_expanded", "L7_web_research", "insufficient"]

function Rag() {
  const [w, setW] = useQueryState("w", "7d")
  const { data: d, error } = useAdmin<any>(`/rag${qs({ w })}`)
  return (
    <div style={{ display: "grid", gap: 14 }}>
      <div style={{ display: "flex", justifyContent: "space-between", flexWrap: "wrap", gap: 10 }}>
        <div><h1 style={{ margin: 0, fontSize: 24, fontWeight: 900 }}>RAG health</h1>
          <p style={{ margin: "4px 0 0", color: C.muted, fontSize: 13 }}>Hierarchical hybrid retrieval: full-text + pgvector with rank fusion, reranked, stopping at the first sufficient level.</p></div>
        <WindowPicker value={w} onChange={setW} />
      </div>
      {!d ? <Loading error={error} /> : <>
        <Grid min={150}>
          <Kpi label="Retrievals" value={fmt.n(d.retrievals)} href={`/ai/traces${qs({ w, task_type: "RAG_QA" })}`} />
          <Kpi label="Evidence sufficient" value={fmt.pct(d.sufficient_rate)} tone={d.sufficient_rate != null && d.sufficient_rate < 0.6 ? "warn" : undefined} />
          <Kpi label="Answered UNKNOWN" value={fmt.pct(d.unknown_rate)} sub="honest gaps, not hallucinations" />
          <Kpi label="Conflicts surfaced" value={fmt.pct(d.conflict_rate)} href="/ai/claims?status=CONFLICTED" />
          <Kpi label="Escalated to web" value={fmt.pct(d.web_research_rate)} href="/ai/research" />
          <Kpi label="Avg evidence units" value={fmt.n(d.avg_evidence, 1)} />
          <Kpi label="Retrieval cache hits" value={fmt.pct(d.cache_hit_rate)} />
          <Kpi label="Latency P50 / P95" value={fmt.ms(d.latency_p50_ms)} sub={fmt.ms(d.latency_p95_ms)} />
        </Grid>
        <Grid min={320}>
          <Card title="Where retrieval stopped (lower levels are cheaper and more specific)">
            <Funnel stages={LEVELS.filter((l) => d.stopped_at[l]).map((l) => ({ label: l.replace(/_/g, " "), value: d.stopped_at[l] }))} />
          </Card>
          <Card title="Retrieval latency"><Histogram buckets={d.latency_hist} /></Card>
        </Grid>
        <Grid min={320}>
          <Card title="Claims by status (click to inspect)">
            <BarList rows={Object.entries(d.claims_by_status).map(([k, v]: any) => ({ label: k, value: v }))} hrefFor={(s) => `/ai/claims?status=${s}`} />
          </Card>
          <Card title="Sources by type (authority depends on the question)">
            <BarList color={C.green} rows={Object.entries(d.source_types).map(([k, v]: any) => ({ label: k, value: v }))} hrefFor={(s) => `/ai/sources?type=${s}`} />
          </Card>
        </Grid>
        <Card title={`Trade coverage (${d.trade_coverage.length} profile versions, ${fmt.n(d.documents)} document chunks)`}>
          <Table rows={d.trade_coverage} empty="No trade profiles yet. Start trade research from the Research page." cols={[
            { key: "trade", label: "Trade", render: (r) => <A href={`/ai/claims?trade=${r.trade}`}>{r.trade}</A> }, { key: "version", label: "Version", align: "right" },
            { key: "status", label: "Status", render: (r) => <Pill tone={statusTone(r.status)}>{r.status}</Pill> },
            { key: "confidence", label: "Verified share", align: "right", render: (r) => fmt.pct(r.confidence) }, { key: "created_at", label: "Created", render: (r) => fmt.time(r.created_at) }]} />
        </Card>
      </>}
    </div>
  )
}

export default function Page() { return <Suspense><Rag /></Suspense> }
