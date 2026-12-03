"use client"
import { Suspense, useEffect, useState } from "react"
import { supabase } from "@/lib/supabase"
import { useAdmin, useQueryState, qs } from "@/components/ai/hooks"
import { A, Card, Loading, Pill, Table, WindowPicker } from "@/components/ai/ui"
import { fmt } from "@/lib/ai-admin"

function Incidents() {
  const [w, setW] = useQueryState("w", "24h")
  const { data, error } = useAdmin<any>(`/incidents${qs({ w })}`, 30_000)
  const [approvals, setApprovals] = useState<any[]>([])
  const [note, setNote] = useState("")
  async function api(path: string, init?: RequestInit) {
    const { data: { session } } = await supabase.auth.getSession()
    const r = await fetch(`/api/intelligence/v1${path}`, { ...init, headers: { "Content-Type": "application/json", Authorization: `Bearer ${session?.access_token}` } })
    const d = await r.json(); if (!r.ok) throw new Error(d.error || d.detail || "Failed"); return d
  }
  const loadApprovals = () => api("/approvals").then(setApprovals).catch((e) => setNote(e.message))
  useEffect(() => { loadApprovals() }, []) // eslint-disable-line react-hooks/exhaustive-deps
  async function decide(id: string, decision: "approve" | "reject") {
    try { const r = await api(`/approvals/${id}`, { method: "POST", body: JSON.stringify({ decision }) }); setNote(`${decision}d: ${JSON.stringify(r.result ?? r.status).slice(0, 200)}`); loadApprovals() }
    catch (e) { setNote(e instanceof Error ? e.message : "Failed") }
  }
  return (
    <div style={{ display: "grid", gap: 14 }}>
      <div style={{ display: "flex", justifyContent: "space-between", flexWrap: "wrap", gap: 10 }}>
        <h1 style={{ margin: 0, fontSize: 24, fontWeight: 900 }}>Incidents</h1><WindowPicker value={w} onChange={setW} />
      </div>
      {!data ? <Loading error={error} /> : <>
        <Card title={`Approvals waiting (${approvals.length})`} right={<span style={{ fontSize: 12 }}>{note}</span>}>
          <Table rows={approvals} empty="Nothing waiting for approval." cols={[{ key: "created_at", label: "Requested", render: (r) => fmt.time(r.created_at) },
            { key: "tool_id", label: "Action" }, { key: "risk_level", label: "Risk", render: (r) => <Pill tone={r.risk_level === "critical" ? "bad" : "warn"}>{r.risk_level}</Pill> },
            { key: "arguments", label: "Exact arguments", render: (r) => <code style={{ fontSize: 11 }}>{JSON.stringify(Object.fromEntries(Object.entries(r.arguments).filter(([k]) => k !== "_hash"))).slice(0, 240)}</code> },
            { key: "reason", label: "Why" }, { key: "decide", label: "", render: (r) => <span style={{ display: "flex", gap: 6 }}>
              <button onClick={() => decide(r.id, "approve")}>Approve and run</button><button onClick={() => decide(r.id, "reject")}>Reject</button></span> }]} />
        </Card>
        <Card title="Providers"><div style={{ display: "flex", gap: 12 }}>{Object.entries(data.circuit).map(([p, s]: any) => <span key={p}>{p} <Pill tone={s.open ? "bad" : "good"}>{s.open ? "circuit open" : "healthy"}</Pill></span>)}</div></Card>
        <Card title="Errors grouped by cause">
          <Table rows={data.errors} empty="No errors in this window." cols={[{ key: "count", label: "Count", align: "right" }, { key: "error", label: "Error" },
            { key: "features", label: "Features", render: (r) => r.features.join(", ") }, { key: "latest", label: "Latest", render: (r) => fmt.time(r.latest) },
            { key: "example_trace", label: "Example", render: (r) => <A href={`/ai/traces/${r.example_trace}`}>trace</A> }]} />
        </Card>
        <Card title="Workflows that stopped">
          <Table rows={data.workflows} empty="None." cols={[{ key: "updated_at", label: "When", render: (r) => <A href={`/ai/workflows/${r.id}`}>{fmt.time(r.updated_at)}</A> },
            { key: "workflow_type", label: "Type" }, { key: "error", label: "Reason" }]} />
        </Card>
      </>}
    </div>
  )
}

export default function Page() { return <Suspense><Incidents /></Suspense> }
