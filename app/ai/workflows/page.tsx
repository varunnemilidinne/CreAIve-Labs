"use client"
import { Suspense } from "react"
import { Funnel } from "@/components/ai/charts"
import { useAdmin, useQueryState, qs } from "@/components/ai/hooks"
import { A, C, Card, Loading, Pill, Table, statusTone } from "@/components/ai/ui"
import { aiAdmin, fmt } from "@/lib/ai-admin"

function Workflows() {
  const [status, setStatus] = useQueryState("status", "")
  const { data, error, reload } = useAdmin<any>(`/workflows${qs({ status, limit: 100 })}`, 20_000)
  return (
    <div style={{ display: "grid", gap: 14 }}>
      <div style={{ display: "flex", justifyContent: "space-between", flexWrap: "wrap", gap: 10 }}>
        <div><h1 style={{ margin: 0, fontSize: 24, fontWeight: 900 }}>Workflows</h1>
          <p style={{ margin: "4px 0 0", color: C.muted, fontSize: 13 }}>Durable onboarding, research and reconfiguration runs. Every step is checkpointed and resumable.</p></div>
        <button onClick={async () => { await aiAdmin("/workflows/dispatch", { method: "POST" }); reload() }}>Run due workflows now</button>
      </div>
      {!data ? <Loading error={error} /> : <>
        <Card title="Status">
          <Funnel stages={Object.entries(data.counts).map(([k, v]: any) => ({ label: k, value: v, href: `/ai/workflows?status=${k}` }))} />
        </Card>
        <Card title="Runs" right={status ? <A href="/ai/workflows">clear filter</A> : undefined}>
          <Table rows={data.runs} empty="No workflow runs." cols={[{ key: "created_at", label: "Started", render: (r) => <A href={`/ai/workflows/${r.id}`}>{fmt.time(r.created_at)}</A> },
            { key: "workflow_type", label: "Type" }, { key: "status", label: "Status", render: (r) => <Pill tone={statusTone(r.status)}>{r.status}</Pill> },
            { key: "current_step", label: "Step" }, { key: "tenant_id", label: "Tenant", render: (r) => r.tenant_id?.slice(0, 8) ?? "-" },
            { key: "error", label: "Reason", render: (r) => <span style={{ fontSize: 12, color: r.error ? C.red : undefined }}>{r.error?.slice(0, 120)}</span> }]} />
        </Card>
      </>}
    </div>
  )
}

export default function Page() { return <Suspense><Workflows /></Suspense> }
