"use client"
import { Suspense } from "react"
import { useAdmin, useQueryState, qs } from "@/components/ai/hooks"
import { A, C, Card, Loading, Pill, Table, WindowPicker, statusTone } from "@/components/ai/ui"
import { fmt } from "@/lib/ai-admin"

function Traces() {
  const [w, setW] = useQueryState("w", "24h")
  const [status, setStatus] = useQueryState("status", "")
  const [feature] = useQueryState("feature", "")
  const [model] = useQueryState("model", "")
  const [tenant] = useQueryState("tenant", "")
  const [workflow] = useQueryState("workflow", "")
  const [minMs] = useQueryState("min_ms", "")
  const [page, setPage] = useQueryState("page", "0")
  const off = Number(page) * 50
  const { data, error } = useAdmin<any>(`/traces${qs({ w, status, feature, model, tenant, workflow, min_ms: minMs, offset: off, limit: 50 })}`)
  const filters = Object.entries({ feature, model, tenant, workflow, min_ms: minMs }).filter(([, v]) => v)
  return (
    <div style={{ display: "grid", gap: 14 }}>
      <div style={{ display: "flex", justifyContent: "space-between", flexWrap: "wrap", gap: 10, alignItems: "center" }}>
        <h1 style={{ margin: 0, fontSize: 24, fontWeight: 900 }}>Traces</h1>
        <div style={{ display: "flex", gap: 8, alignItems: "center", flexWrap: "wrap" }}>
          {["", "success", "error", "rejected", "unknown", "requires_review"].map((s) =>
            <button key={s} onClick={() => { setStatus(s); setPage("0") }} style={{ border: `1px solid ${status === s ? C.text : C.line}`, background: status === s ? C.text : C.card, color: status === s ? "#fff" : C.text, borderRadius: 16, padding: "4px 10px", fontSize: 12, cursor: "pointer" }}>{s || "all"}</button>)}
          <WindowPicker value={w} onChange={setW} />
        </div>
      </div>
      {filters.length > 0 && <div style={{ fontSize: 13, color: C.muted }}>Filtered by {filters.map(([k, v]) => <Pill key={k} tone="info">{k}: {v}</Pill>)} <A href={`/ai/traces${qs({ w })}`}>clear</A></div>}
      <Card title={data ? `${fmt.n(data.count)} traces` : "Traces"}>
        {!data ? <Loading error={error} /> : <>
          <Table rows={data.rows} cols={[
            { key: "created_at", label: "When", nowrap: true, render: (r) => <A href={`/ai/traces/${r.trace_id}`}>{fmt.time(r.created_at)}</A> },
            { key: "feature", label: "Feature", render: (r) => <A href={`/ai/traces${qs({ w, feature: r.feature })}`}>{r.feature}</A> },
            { key: "task_type", label: "Task", nowrap: true },
            { key: "status", label: "Status", render: (r) => <Pill tone={statusTone(r.status)}>{r.status}</Pill> },
            { key: "model", label: "Model", nowrap: true, render: (r) => r.model ?? <span style={{ color: C.faint }}>code</span> },
            { key: "latency_ms", label: "Latency", align: "right", render: (r) => fmt.ms(r.latency_ms) },
            { key: "tokens", label: "Tokens in/out", align: "right", render: (r) => `${fmt.n(r.input_tokens)} / ${fmt.n(r.output_tokens)}` },
            { key: "cost_usd", label: "Cost", align: "right", render: (r) => fmt.usd(r.cost_usd) },
            { key: "rfe", label: "Retry/fallback/esc", align: "right", render: (r) => `${r.retries}/${r.fallbacks}/${r.escalations}` },
            { key: "error", label: "Error", render: (r) => r.error ? <span style={{ color: C.red, fontSize: 12 }}>{r.error.slice(0, 90)}</span> : "" },
          ]} />
          <div style={{ display: "flex", gap: 8, marginTop: 10 }}>
            <button disabled={off === 0} onClick={() => setPage(String(Number(page) - 1))}>Previous</button>
            <button disabled={off + 50 >= data.count} onClick={() => setPage(String(Number(page) + 1))}>Next</button>
          </div>
        </>}
      </Card>
    </div>
  )
}

export default function Page() { return <Suspense><Traces /></Suspense> }
