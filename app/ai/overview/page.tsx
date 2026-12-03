"use client"
import { Suspense } from "react"
import { BarList, LineChart, Sankey } from "@/components/ai/charts"
import { useAdmin, useQueryState, qs } from "@/components/ai/hooks"
import { A, C, Card, Grid, Kpi, Loading, Pill, WindowPicker } from "@/components/ai/ui"
import { fmt } from "@/lib/ai-admin"

function Overview() {
  const [w, setW] = useQueryState("w", "24h")
  const { data: d, error } = useAdmin<any>(`/overview${qs({ w })}`, 30_000)
  const { data: flows } = useAdmin<any[]>(`/flows${qs({ w })}`, 60_000)
  const t = d?.totals
  const x = (s: string) => new Date(s).toLocaleString(undefined, w === "7d" || w === "30d" ? { month: "short", day: "numeric" } : { hour: "numeric", minute: "2-digit" })
  return (
    <div style={{ display: "grid", gap: 16 }}>
      <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", flexWrap: "wrap", gap: 10 }}>
        <div><h1 style={{ margin: 0, fontSize: 24, fontWeight: 900 }}>Overview</h1>
          <p style={{ margin: "4px 0 0", color: C.muted, fontSize: 13 }}>Every AI request in the product, measured. Click any number to drill down. Refreshes every 30 seconds.</p></div>
        <WindowPicker value={w} onChange={setW} />
      </div>
      {!d ? <Loading error={error} /> : <>
        <Grid min={150}>
          <Kpi label="AI requests" value={fmt.n(t.requests)} sub={`${fmt.n(t.requests_per_min, 3)}/min · ${fmt.n(t.requests_per_sec, 4)}/s`} href={`/ai/traces${qs({ w })}`} />
          <Kpi label="Success rate" value={fmt.pct(t.success_rate)} tone={t.success_rate != null && t.success_rate < 0.95 ? "bad" : "good"}
            sub={`${t.errors} errors · ${t.rejected} rejected`} href={`/ai/traces${qs({ w, status: "error" })}`} />
          <Kpi label="Latency P50 / P95 / P99" value={fmt.ms(t.p50_ms)} sub={`${fmt.ms(t.p95_ms)} · ${fmt.ms(t.p99_ms)}`} href={`/ai/traces${qs({ w, min_ms: Math.round(t.p95_ms || 0) })}`} />
          <Kpi label="Cost" value={fmt.usd(t.cost_usd)} sub={`${fmt.usd(t.cost_per_hour)}/hour`} href={`/ai/cost${qs({ w })}`} />
          <Kpi label="Cost per successful outcome" value={fmt.usd(t.cost_per_successful_outcome)} sub={`${d.outcomes.successful} successful outcomes`} href={`/ai/cost${qs({ w })}`} />
          <Kpi label="Input / output tokens" value={fmt.n(t.input_tokens)} sub={`${fmt.n(t.output_tokens)} out · ${fmt.n(t.tokens_per_request)} per request`} href={`/ai/cost${qs({ w, dim: "model" })}`} />
          <Kpi label="Prompt cache hit (tokens)" value={fmt.pct(t.cache_hit_rate_tokens)} sub={`${fmt.n(t.cached_tokens)} cached`} href={`/ai/models${qs({ w })}`} />
          <Kpi label="Retries / fallbacks / escalations" value={`${t.retries} / ${t.fallbacks} / ${t.escalations}`} href={`/ai/models${qs({ w })}`} />
          <Kpi label="Perfect provision rate" value={fmt.pct(d.outcomes.perfect_provision_rate)} sub="7-day window after publish" href="/ai/workflows" />
          <Kpi label="Approvals waiting" value={d.approvals_pending} tone={d.approvals_pending ? "warn" : undefined} href="/ai/incidents" />
          <Kpi label="Open module gaps" value={d.gap_requests_open} href="/ai/research" />
        </Grid>
        <Grid min={320}>
          <Card title="Requests and errors"><LineChart xLabel={x} series={[{ name: "requests", points: d.series.map((r: any) => ({ x: r.bucket, y: r.requests })) },
            { name: "errors", color: C.red, points: d.series.map((r: any) => ({ x: r.bucket, y: r.errors + r.rejected })) }]} /></Card>
          <Card title="Latency (P95)"><LineChart xLabel={x} format={(v) => fmt.ms(v)} series={[{ name: "P95", color: C.purple, points: d.series.map((r: any) => ({ x: r.bucket, y: Number(r.p95_ms || 0) })) },
            { name: "P50", color: C.blue, points: d.series.map((r: any) => ({ x: r.bucket, y: Number(r.p50_ms || 0) })) }]} /></Card>
          <Card title="Tokens"><LineChart xLabel={x} format={(v) => fmt.n(v)} series={[{ name: "input", points: d.series.map((r: any) => ({ x: r.bucket, y: r.input_tokens })) },
            { name: "output", color: C.green, points: d.series.map((r: any) => ({ x: r.bucket, y: r.output_tokens })) },
            { name: "cached", color: C.amber, points: d.series.map((r: any) => ({ x: r.bucket, y: r.cached_tokens })) }]} /></Card>
          <Card title="Cost"><LineChart xLabel={x} format={(v) => fmt.usd(v)} series={[{ name: "USD", color: C.amber, points: d.series.map((r: any) => ({ x: r.bucket, y: Number(r.cost_usd) })) }]} /></Card>
        </Grid>
        <Grid min={320}>
          <Card title="Requests by model" right={<A href={`/ai/models${qs({ w })}`}>Models</A>}>
            <BarList rows={d.by_model.map((r: any) => ({ label: r.key === "(none)" ? "no model (code)" : r.key, value: r.requests, sub: `${fmt.usd(r.cost_usd)} · P95 ${fmt.ms(r.p95_ms)}` }))}
              hrefFor={(m) => `/ai/traces${qs({ w, model: m === "no model (code)" ? "" : m })}`} /></Card>
          <Card title="Requests by feature" right={<A href={`/ai/cost${qs({ w, dim: "feature" })}`}>Cost</A>}>
            <BarList rows={d.by_feature.map((r: any) => ({ label: r.key, value: r.requests, sub: fmt.usd(r.cost_usd) }))} hrefFor={(f) => `/ai/traces${qs({ w, feature: f })}`} /></Card>
        </Grid>
        <Card title="Request flow: task type to model (SQL-first answers use no model)"><Sankey links={flows ?? []} /></Card>
        <Grid min={320}>
          <Card title="Agents" right={<A href={`/ai/agents${qs({ w })}`}>Agents</A>}>
            <BarList color={C.purple} rows={d.agents.map((r: any) => ({ label: r.name, value: r.calls, sub: `${r.errors} errors · P95 ${fmt.ms(r.p95_ms)}` }))} /></Card>
          <Card title="Tools" right={<A href={`/ai/tools${qs({ w })}`}>Tools</A>}>
            <BarList color={C.green} rows={d.tools.map((r: any) => ({ label: r.name, value: r.calls, sub: `${r.errors} errors · P95 ${fmt.ms(r.p95_ms)}` }))} /></Card>
        </Grid>
        <Card title="Providers">
          <div style={{ display: "flex", gap: 10, flexWrap: "wrap" }}>{Object.entries(d.circuit).map(([p, s]: any) =>
            <span key={p} style={{ fontSize: 13 }}>{p} <Pill tone={s.open ? "bad" : "good"}>{s.open ? "circuit open" : "healthy"}</Pill></span>)}</div>
        </Card>
      </>}
    </div>
  )
}

export default function Page() { return <Suspense><Overview /></Suspense> }
