"use client"
import { useAdmin } from "@/components/ai/hooks"
import { A, C, Card, Loading, Pill, Table, statusTone } from "@/components/ai/ui"
import { fmt } from "@/lib/ai-admin"

export default function Evals() {
  const { data, error } = useAdmin<any>("/evals?limit=100")
  return (
    <div style={{ display: "grid", gap: 14 }}>
      <div><h1 style={{ margin: 0, fontSize: 24, fontWeight: 900 }}>Evals</h1>
        <p style={{ margin: "4px 0 0", color: C.muted, fontSize: 13 }}>Every change to prompts, models, retrieval, tools or the configuration schema is gated. Deterministic suites run on every change; the planner suite runs nightly and on prompt changes.</p></div>
      {!data ? <Loading error={error} /> : <>
        <Card title="Runs">
          <Table rows={data.runs} empty="No stored eval runs yet." cols={[
            { key: "created_at", label: "When", render: (r) => <A href={`/ai/evals/${r.id}`}>{fmt.time(r.created_at)}</A> },
            { key: "suite", label: "Suite", render: (r) => r.candidate?.suite }, { key: "dataset", label: "Dataset", render: (r) => `${r.dataset_id} v${r.dataset_version}` },
            { key: "status", label: "Gate", render: (r) => <Pill tone={statusTone(r.status)}>{r.status}</Pill> },
            { key: "metrics", label: "Metrics", render: (r) => <span style={{ fontSize: 11.5 }}>{Object.entries(r.metrics || {}).filter(([k]) => k !== "duration_ms").map(([k, v]) => `${k} ${typeof v === "number" ? Math.round(v * 1000) / 1000 : v}`).join(" · ")}</span> },
            { key: "trigger", label: "Trigger" }, { key: "git_sha", label: "Build" }]} />
        </Card>
        <Card title="Golden datasets (labeled synthetic until production ground truth exists)">
          <Table rows={data.datasets} cols={[{ key: "dataset_id", label: "Dataset" }, { key: "version", label: "Version", align: "right" }, { key: "eval_class", label: "Class" },
            { key: "synthetic", label: "Synthetic", render: (r) => r.synthetic ? <Pill tone="warn">synthetic</Pill> : <Pill tone="good">real</Pill> }, { key: "description", label: "Description" }]} />
        </Card>
      </>}
    </div>
  )
}
