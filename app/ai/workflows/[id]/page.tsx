"use client"
import { use } from "react"
import { StepGraph } from "@/components/ai/charts"
import { A, C, Card, Json, Loading, Pill, Table, statusTone } from "@/components/ai/ui"
import { fmt } from "@/lib/ai-admin"
import { useEffect, useState } from "react"
import { supabase } from "@/lib/supabase"

export default function WorkflowDetail({ params }: { params: Promise<{ id: string }> }) {
  const { id } = use(params)
  const [data, setData] = useState<any>(null), [error, setError] = useState("")
  async function load(advance = false) {
    const { data: { session } } = await supabase.auth.getSession()
    const r = await fetch(`/api/intelligence/v1/workflows/${id}${advance ? "/advance" : ""}`, { method: advance ? "POST" : "GET", headers: { Authorization: `Bearer ${session?.access_token}` } })
    const d = await r.json(); if (!r.ok) setError(d.error || d.detail || "Failed"); else setData(d)
  }
  useEffect(() => { load(); const t = setInterval(() => load(), 15000); return () => clearInterval(t) }, [id]) // eslint-disable-line react-hooks/exhaustive-deps
  if (!data) return <Loading error={error} />
  return (
    <div style={{ display: "grid", gap: 14 }}>
      <A href="/ai/workflows">All workflows</A>
      <h1 style={{ margin: 0, fontSize: 22, fontWeight: 900 }}>{data.type} <Pill tone={statusTone(data.status)}>{data.status}</Pill></h1>
      <div style={{ fontSize: 12, color: C.muted }}>run {data.workflow_id} · updated {fmt.time(data.updated_at)} · <A href={`/ai/traces?workflow=${data.workflow_id}&w=30d`}>all traces for this run</A>
        {data.status !== "succeeded" && <> · <button onClick={() => load(true)}>Advance now</button></>}</div>
      {data.error && <div style={{ background: "#fff8c5", border: "1px solid #d4a72c55", borderRadius: 10, padding: "10px 14px", fontSize: 13 }}>{data.error}</div>}
      <Card title="Steps"><StepGraph steps={data.steps.map((s: any) => ({ name: s.step, status: s.status, ms: s.duration_ms }))} active={data.current_step} /></Card>
      <Card title="Step results">
        <Table rows={data.steps} cols={[{ key: "step", label: "Step" }, { key: "status", label: "Status", render: (r) => <Pill tone={statusTone(r.status)}>{r.status}</Pill> },
          { key: "attempt", label: "Attempt", align: "right" }, { key: "duration_ms", label: "Duration", align: "right", render: (r) => fmt.ms(r.duration_ms) },
          { key: "output", label: "Output", render: (r) => <Json value={r.output ?? r.error} /> }]} />
      </Card>
      <Card title={`Verification (${data.verifications.length} checks: simulation and browser)`}>
        <Table rows={data.verifications} empty="No verification yet." cols={[{ key: "kind", label: "Kind" }, { key: "scenario", label: "Scenario" }, { key: "persona", label: "Persona" },
          { key: "status", label: "Result", render: (r) => <Pill tone={statusTone(r.status)}>{r.status}</Pill> }, { key: "mandatory", label: "Mandatory", render: (r) => r.mandatory ? "yes" : "no" },
          { key: "latency_ms", label: "Time", align: "right", render: (r) => fmt.ms(r.latency_ms) }, { key: "details", label: "Details", render: (r) => <Json value={r.details} /> }]} />
      </Card>
      {data.unknowns?.length > 0 && <Card title="Needs the owner"><Json value={data.unknowns} /></Card>}
    </div>
  )
}
