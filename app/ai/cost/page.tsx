"use client"
import { Suspense } from "react"
import { BarList, LineChart } from "@/components/ai/charts"
import { useAdmin, useQueryState, qs } from "@/components/ai/hooks"
import { C, Card, Grid, Kpi, Loading, Table, WindowPicker } from "@/components/ai/ui"
import { fmt } from "@/lib/ai-admin"

function Cost() {
  const [w, setW] = useQueryState("w", "7d")
  const [dim, setDim] = useQueryState("dim", "feature")
  const { data: d, error } = useAdmin<any>(`/cost${qs({ w, dim })}`)
  const filterKey = ({ model: "model", feature: "feature", tenant: "tenant", task_type: "task_type" } as Record<string, string>)[dim]
  return (
    <div style={{ display: "grid", gap: 14 }}>
      <div style={{ display: "flex", justifyContent: "space-between", flexWrap: "wrap", gap: 10 }}>
        <h1 style={{ margin: 0, fontSize: 24, fontWeight: 900 }}>Cost</h1>
        <div style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
          <select value={dim} onChange={(e) => setDim(e.target.value)}>{["feature", "model", "tenant", "task_type", "provider", "prompt"].map((x) => <option key={x}>{x}</option>)}</select>
          <WindowPicker value={w} onChange={setW} />
        </div>
      </div>
      {!d ? <Loading error={error} /> : <>
        <Grid min={170}>
          <Kpi label="Total AI cost" value={fmt.usd(d.total_cost_usd)} />
          {Object.entries(d.cost_per_successful_outcome).map(([k, v]: any) => <Kpi key={k} label={`Cost per ${k.replace(/_/g, " ")}`} value={fmt.usd(v)} sub={`${d.successful_outcomes[k]} successful`} />)}
        </Grid>
        <Card title="Cost over time"><LineChart format={(v) => fmt.usd(v)} xLabel={(x) => new Date(x).toLocaleDateString(undefined, { month: "short", day: "numeric", hour: w === "24h" || w === "6h" || w === "1h" ? "numeric" : undefined })}
          series={[{ name: "USD", color: C.amber, points: d.series.map((r: any) => ({ x: r.bucket, y: Number(r.cost_usd) })) }]} /></Card>
        <Card title={`Cost by ${dim} (click to see the requests)`}>
          <BarList color={C.amber} format={(v) => fmt.usd(v)} rows={d.breakdown.map((r: any) => ({ label: r.key, value: Number(r.cost_usd), sub: `${r.requests} req · ${fmt.n(r.input_tokens + r.output_tokens)} tok` }))}
            hrefFor={filterKey ? (k) => `/ai/traces${qs({ w, [filterKey]: k })}` : undefined} />
        </Card>
        <Card title="Daily usage by tenant (budgets enforce these before any model call)">
          <Table rows={[...d.usage_daily].reverse().slice(0, 60)} cols={[{ key: "day", label: "Day" }, { key: "tenant_id", label: "Tenant", render: (r) => r.tenant_id === "00000000-0000-0000-0000-000000000000" ? "platform" : r.tenant_id.slice(0, 8) },
            { key: "requests", label: "Requests", align: "right" }, { key: "input_tokens", label: "Input", align: "right", render: (r) => fmt.n(r.input_tokens) },
            { key: "cached_input_tokens", label: "Cached", align: "right", render: (r) => fmt.n(r.cached_input_tokens) }, { key: "output_tokens", label: "Output", align: "right", render: (r) => fmt.n(r.output_tokens) },
            { key: "cost_usd", label: "Cost", align: "right", render: (r) => fmt.usd(r.cost_usd) }]} />
        </Card>
      </>}
    </div>
  )
}

export default function Page() { return <Suspense><Cost /></Suspense> }
