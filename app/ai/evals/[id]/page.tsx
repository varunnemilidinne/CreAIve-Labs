"use client"
import { use } from "react"
import { useAdmin } from "@/components/ai/hooks"
import { A, Card, Json, Loading, Pill, Table, statusTone } from "@/components/ai/ui"

export default function EvalRun({ params }: { params: Promise<{ id: string }> }) {
  const { id } = use(params)
  const { data, error } = useAdmin<any>(`/evals/${id}`)
  if (!data) return <Loading error={error} />
  return (
    <div style={{ display: "grid", gap: 14 }}>
      <A href="/ai/evals">All eval runs</A>
      <h1 style={{ margin: 0, fontSize: 22, fontWeight: 900 }}>{data.run.candidate?.suite} <Pill tone={statusTone(data.run.status)}>{data.run.status}</Pill></h1>
      <Card title="Gate"><Json value={data.run.gate} /></Card>
      <Card title="Cases">
        <Table rows={data.results} cols={[{ key: "case", label: "Case", render: (r) => r.case?.case_key }, { key: "passed", label: "Result", render: (r) => <Pill tone={r.passed ? "good" : "bad"}>{r.passed ? "pass" : "fail"}</Pill> },
          { key: "metrics", label: "Metrics", render: (r) => <Json value={r.metrics} /> }, { key: "expected", label: "Expected", render: (r) => <Json value={r.case?.expected} /> },
          { key: "output", label: "Output", render: (r) => <Json value={r.output ?? r.error} /> },
          { key: "trace", label: "Trace", render: (r) => r.trace_id ? <A href={`/ai/traces/${r.trace_id}`}>open</A> : "-" }]} />
      </Card>
    </div>
  )
}
