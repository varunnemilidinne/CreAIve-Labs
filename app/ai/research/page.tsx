"use client"
import { useState } from "react"
import { useAdmin } from "@/components/ai/hooks"
import { A, C, Card, Json, Loading, Pill, Table, statusTone } from "@/components/ai/ui"
import { aiAdmin, fmt } from "@/lib/ai-admin"

export default function Research() {
  const { data, error, reload } = useAdmin<any>("/research?w=30d")
  const [trade, setTrade] = useState(""), [location, setLocation] = useState(""), [msg, setMsg] = useState("")
  async function start() {
    try { const r = await aiAdmin<any>("/research", { method: "POST", body: JSON.stringify({ trade, location: location || null }) })
      setMsg(`Started. Follow it on the workflow page.`); window.location.href = `/ai/workflows/${r.workflow_id}` } catch (e) { setMsg(e instanceof Error ? e.message : "Failed") }
  }
  return (
    <div style={{ display: "grid", gap: 14 }}>
      <div><h1 style={{ margin: 0, fontSize: 24, fontWeight: 900 }}>Research</h1>
        <p style={{ margin: "4px 0 0", color: C.muted, fontSize: 13 }}>Web research is an escalation path: it runs only when internal knowledge is missing, stale or conflicting, and only with read-and-record tools. Findings become claims with quoted evidence.</p></div>
      <Card title="Research a trade">
        <div style={{ display: "flex", gap: 8, flexWrap: "wrap", alignItems: "center" }}>
          <input placeholder="Trade, e.g. pool service" value={trade} onChange={(e) => setTrade(e.target.value)} style={{ border: `1px solid ${C.line}`, borderRadius: 6, padding: "7px 9px" }} />
          <input placeholder="Location (optional), e.g. Texas" value={location} onChange={(e) => setLocation(e.target.value)} style={{ border: `1px solid ${C.line}`, borderRadius: 6, padding: "7px 9px" }} />
          <button disabled={trade.trim().length < 3} onClick={start}>Start research</button><span style={{ fontSize: 12, color: C.muted }}>{msg}</span>
        </div>
        <p style={{ fontSize: 12, color: C.faint, marginBottom: 0 }}>Uses web search (billed per search) and the planner model. Requires the research.enabled flag.</p>
      </Card>
      {!data ? <Loading error={error} /> : <>
        <Card title="Research runs">
          <Table rows={data.runs} empty="No research runs yet." cols={[{ key: "started_at", label: "When", render: (r) => fmt.time(r.started_at) },
            { key: "status", label: "Status", render: (r) => <Pill tone={statusTone(r.status === "ok" ? "success" : "error")}>{r.status}</Pill> },
            { key: "duration_ms", label: "Duration", align: "right", render: (r) => fmt.ms(r.duration_ms) }, { key: "output", label: "Result", render: (r) => <Json value={r.output} /> }]} />
        </Card>
        <Card title="Module gap requests (reviewed code path)" right={<button onClick={reload}>Refresh</button>}>
          <Table rows={data.gap_requests} empty="No gaps requested." cols={[{ key: "created_at", label: "When", render: (r) => fmt.time(r.created_at) }, { key: "need", label: "Need" },
            { key: "module", label: "Proposed module", render: (r) => r.spec?.module_id }, { key: "status", label: "Status", render: (r) => <Pill tone={statusTone(r.status)}>{r.status}</Pill> },
            { key: "spec", label: "Spec", render: (r) => <Json value={r.spec} /> }, { key: "trace", label: "Trace", render: (r) => r.trace_id ? <A href={`/ai/traces/${r.trace_id}`}>open</A> : "-" }]} />
        </Card>
      </>}
    </div>
  )
}
