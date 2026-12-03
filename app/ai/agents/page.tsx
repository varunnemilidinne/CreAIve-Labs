"use client"
import { Suspense } from "react"
import { BarList } from "@/components/ai/charts"
import { useAdmin, useQueryState, qs } from "@/components/ai/hooks"
import { A, C, Card, Grid, Loading, Table, WindowPicker } from "@/components/ai/ui"
import { fmt } from "@/lib/ai-admin"

function Agents() {
  const [w, setW] = useQueryState("w", "7d")
  const { data: agents, error } = useAdmin<any[]>(`/spans${qs({ kind: "agent", w })}`)
  const { data: validators } = useAdmin<any[]>(`/spans${qs({ kind: "validator", w })}`)
  const { data: tasks } = useAdmin<any[]>(`/breakdown${qs({ dim: "task_type", w })}`)
  return (
    <div style={{ display: "grid", gap: 14 }}>
      <div style={{ display: "flex", justifyContent: "space-between", flexWrap: "wrap", gap: 10 }}>
        <div><h1 style={{ margin: 0, fontSize: 24, fontWeight: 900 }}>Agents</h1>
          <p style={{ margin: "4px 0 0", color: C.muted, fontSize: 13 }}>Reasoning agents only: planner, research orchestrator and workers, verifier, gap, assistant. Everything else is a tool.</p></div>
        <WindowPicker value={w} onChange={setW} />
      </div>
      {!agents ? <Loading error={error} /> : <>
        <Card title="Agent steps">
          <Table rows={agents} cols={[{ key: "name", label: "Agent / step" }, { key: "calls", label: "Runs", align: "right" },
            { key: "errors", label: "Failures", align: "right", render: (r) => <span style={{ color: r.errors ? C.red : undefined }}>{r.errors}</span> },
            { key: "p50_ms", label: "P50", align: "right", render: (r) => fmt.ms(r.p50_ms) }, { key: "p95_ms", label: "P95", align: "right", render: (r) => fmt.ms(r.p95_ms) }]} />
        </Card>
        <Grid min={320}>
          <Card title="Runs by task type (click for traces)">
            <BarList rows={(tasks ?? []).map((r: any) => ({ label: r.key, value: r.requests, sub: `${r.retries} retries · ${r.escalations} esc · ${fmt.usd(r.cost_usd)}` }))}
              hrefFor={(t) => `/ai/traces${qs({ w, task_type: t })}`} />
          </Card>
          <Card title="Structured output validation">
            <Table rows={validators ?? []} cols={[{ key: "name", label: "Validator" }, { key: "calls", label: "Checks", align: "right" },
              { key: "errors", label: "Errors", align: "right" }, { key: "p95_ms", label: "P95", align: "right", render: (r) => fmt.ms(r.p95_ms) }]} />
            <p style={{ fontSize: 12, color: C.faint }}>Failed validations trigger a bounded repair, then escalation. See <A href={`/ai/traces${qs({ w, status: "rejected" })}`}>rejected traces</A>.</p>
          </Card>
        </Grid>
      </>}
    </div>
  )
}

export default function Page() { return <Suspense><Agents /></Suspense> }
