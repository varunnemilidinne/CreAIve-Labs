"use client"
import { Suspense } from "react"
import { useAdmin, useQueryState, qs } from "@/components/ai/hooks"
import { C, Card, Loading, Pill, Table, WindowPicker } from "@/components/ai/ui"
import { fmt } from "@/lib/ai-admin"

function Tools() {
  const [w, setW] = useQueryState("w", "7d")
  const { data, error } = useAdmin<any>(`/tools${qs({ w })}`)
  return (
    <div style={{ display: "grid", gap: 14 }}>
      <div style={{ display: "flex", justifyContent: "space-between", flexWrap: "wrap", gap: 10 }}>
        <div><h1 style={{ margin: 0, fontSize: 24, fontWeight: 900 }}>Tools</h1>
          <p style={{ margin: "4px 0 0", color: C.muted, fontSize: 13 }}>Domain capabilities in the registry. Permissions, approvals and idempotency are enforced in code, outside the model.</p></div>
        <WindowPicker value={w} onChange={setW} />
      </div>
      {!data ? <Loading error={error} /> : <Card title={`${data.tools.length} registered tools`}>
        <Table rows={data.tools} cols={[
          { key: "tool_id", label: "Tool" }, { key: "domain", label: "Domain" },
          { key: "risk", label: "Risk", render: (r) => <Pill tone={r.risk === "critical" ? "bad" : r.risk === "high" ? "warn" : r.risk === "medium" ? "info" : "muted"}>{r.risk}</Pill> },
          { key: "read_only", label: "Side effect", render: (r) => r.read_only ? "read-only" : r.requires_confirmation ? "write + approval" : "write (idempotent)" },
          { key: "roles", label: "Agent roles", render: (r) => <span style={{ fontSize: 11.5 }}>{r.roles.join(", ")}</span> },
          { key: "calls", label: "Calls", align: "right" },
          { key: "errors", label: "Failures", align: "right", render: (r) => <span style={{ color: r.errors ? C.red : undefined }}>{r.errors}</span> },
          { key: "permission_denied", label: "Denied", align: "right" },
          { key: "p50_ms", label: "P50", align: "right", render: (r) => fmt.ms(r.p50_ms) }, { key: "p95_ms", label: "P95", align: "right", render: (r) => fmt.ms(r.p95_ms) },
          { key: "timeout_ms", label: "Timeout", align: "right", render: (r) => fmt.ms(r.timeout_ms) },
        ]} />
      </Card>}
    </div>
  )
}

export default function Page() { return <Suspense><Tools /></Suspense> }
