"use client"
// Reliability and calibration: release gate runs (replay + outcomes), selective answering and
// calibration per task, earned autonomy, voice latency SLOs, audited decisions.
import { Suspense } from "react"
import { useAdmin, useQueryState, qs } from "@/components/ai/hooks"
import { C, Card, Grid, Kpi, Loading, Pill, Table } from "@/components/ai/ui"
import { fmt } from "@/lib/ai-admin"

/* eslint-disable @typescript-eslint/no-explicit-any -- admin JSON shapes */
const pct = (v: number | null | undefined) => (v == null ? "-" : `${(v * 100).toFixed(1)}%`)

function Reliability() {
  const [days, setDays] = useQueryState("days", "30")
  const { data, error } = useAdmin<any>(`/reliability${qs({ days })}`, 60_000)
  if (!data) return <Loading error={error} />
  const last = data.runs[0]
  return (
    <div style={{ display: "grid", gap: 14 }}>
      <div style={{ display: "flex", justifyContent: "space-between", flexWrap: "wrap", gap: 10 }}>
        <h1 style={{ margin: 0, fontSize: 24, fontWeight: 900 }}>Reliability</h1>
        <select value={days} onChange={(e) => setDays(e.target.value)}>{["7", "30", "90"].map((d) => <option key={d} value={d}>Last {d} days</option>)}</select>
      </div>
      <Grid min={180}>
        <Kpi label="Last release gate" value={last ? (last.passed ? "Passed" : "Failed") : "None yet"} tone={last ? (last.passed ? "good" : "bad") : undefined}
          sub={last ? `${fmt.time(last.created_at)} · ${String(last.git_sha ?? "").slice(0, 7)}` : "Runs on every push to main"} />
        <Kpi label="Voice first-response target" value={`${data.thresholds.voice_first_response_ms} ms`} sub="p50 end-to-end per agent" />
        <Kpi label="Numbers shown after" value={`${data.thresholds.min_calibration_n} outcomes`} sub={`and ECE at or below ${data.thresholds.max_ece}; bands until then`} />
      </Grid>

      <Card title="Release gate runs (replay eval, outcome eval, calibration, security, latency, cost, regression)">
        <Table rows={data.runs} empty="No gate runs yet." cols={[
          { key: "created_at", label: "When", render: (r) => fmt.time(r.created_at), nowrap: true },
          { key: "git_sha", label: "Commit", render: (r) => <code>{String(r.git_sha ?? "").slice(0, 7)}</code> },
          { key: "change_kind", label: "Change" },
          { key: "passed", label: "Result", render: (r) => <Pill tone={r.passed ? "good" : "bad"}>{r.passed ? "passed" : "failed"}</Pill> },
          { key: "metrics", label: "Outcome accuracy by dataset", render: (r) => Object.entries(r.metrics ?? {}).map(([k, m]: any) => `${k}: ${pct(m.outcome_accuracy)}`).join(" · ") },
          { key: "gates", label: "Failed checks", render: (r) => (r.gates?.checks ?? []).filter((c: any) => !c.ok).map((c: any) => c.check).join("; ") || "none" },
        ]} />
      </Card>

      <Card title="Selective answering and calibration by task">
        <Table rows={data.tasks} cols={[
          { key: "task_type", label: "Task" },
          { key: "predictions", label: "Predictions", align: "right" },
          { key: "coverage", label: "Coverage", align: "right", render: (r) => pct(r.selective.coverage) },
          { key: "selective_accuracy", label: "Selective accuracy", align: "right", render: (r) => pct(r.selective.selective_accuracy) },
          { key: "abstain", label: "Abstain / escalate", align: "right", render: (r) => `${pct(r.selective.abstention_rate)} / ${pct(r.selective.escalation_rate)}` },
          { key: "false_confidence", label: "False confidence", align: "right", render: (r) => pct(r.selective.false_confidence_rate) },
          { key: "brier", label: "Brier / ECE", align: "right", render: (r) => r.calibration.n ? `${r.calibration.brier} / ${r.calibration.ece}` : "no resolved data" },
          { key: "display", label: "Shown to people as", render: (r) => r.calibration.displayable ? <Pill tone="good">calibrated %</Pill> : <Pill>evidence bands</Pill> },
          { key: "gate", label: "Thresholds", render: (r) => r.gate.map((g: any) => <span key={g.metric} style={{ marginRight: 6 }}><Pill tone={g.value == null ? "muted" : g.ok ? "good" : "bad"}>{g.metric.replace(/_/g, " ")} {g.bound}</Pill></span>) },
        ]} />
        {data.tasks.filter((t: any) => t.calibration.curve?.length).map((t: any) => (
          <div key={t.task_type} style={{ marginTop: 12 }}>
            <div style={{ fontWeight: 700, fontSize: 13 }}>Reliability curve: {t.task_type}</div>
            <div style={{ display: "flex", gap: 8, alignItems: "flex-end", height: 90, marginTop: 6 }}>
              {t.calibration.curve.map((b: any) => (
                <div key={b.bucket} title={`${b.bucket}: predicted ${b.mean_predicted}, actual ${b.accuracy}, n=${b.n}`} style={{ flex: 1, textAlign: "center", fontSize: 10, color: C.muted }}>
                  <div style={{ display: "flex", gap: 2, alignItems: "flex-end", height: 70 }}>
                    <div style={{ flex: 1, background: C.soft, height: `${b.mean_predicted * 100}%` }} />
                    <div style={{ flex: 1, background: Math.abs(b.gap) > 0.1 ? C.red : C.green, height: `${b.accuracy * 100}%` }} />
                  </div>{b.bucket}
                </div>))}
            </div>
          </div>))}
      </Card>

      <Card title="Voice latency (end to end, ms)">
        {(["agent", "tenant", "model", "region"] as const).map((g) => (
          <div key={g} style={{ marginBottom: 10 }}>
            <div style={{ fontWeight: 700, fontSize: 13, marginBottom: 4 }}>By {g}</div>
            <Table rows={data.voice[g] ?? []} empty="No calls with latency data yet." cols={[
              { key: "grp", label: g, render: (r) => <code style={{ fontSize: 11 }}>{r.grp ?? "-"}</code> }, { key: "calls", label: "Calls", align: "right" },
              { key: "p50", label: "P50", align: "right", render: (r) => <span style={{ color: r.p50 > 800 ? C.red : undefined }}>{Math.round(r.p50)}</span> },
              { key: "p95", label: "P95", align: "right", render: (r) => Math.round(r.p95) }, { key: "p99", label: "P99", align: "right", render: (r) => Math.round(r.p99) },
              { key: "llm_p95", label: "LLM P95", align: "right", render: (r) => Math.round(r.llm_p95 ?? 0) }, { key: "tts_p95", label: "TTS P95", align: "right", render: (r) => Math.round(r.tts_p95 ?? 0) },
              { key: "over_budget", label: "Calls over 800 ms p50", align: "right" },
            ]} />
          </div>))}
      </Card>

      <Card title="Earned autonomy">
        <Table rows={data.autonomy} empty="Every tenant is in shadow mode (the default)." cols={[
          { key: "tenant_id", label: "Tenant", render: (r) => <code style={{ fontSize: 11 }}>{r.tenant_id.slice(0, 8)}</code> }, { key: "action", label: "Action" },
          { key: "mode", label: "Mode", render: (r) => <Pill tone={r.mode === "autonomous" ? "good" : r.mode === "assisted" ? "info" : "warn"}>{r.mode}</Pill> },
          { key: "evidence", label: "Evidence", render: (r) => `n=${r.evidence?.n ?? 0}, selective ${pct(r.evidence?.selective_accuracy)}` },
          { key: "updated_by", label: "Granted by" }, { key: "updated_at", label: "When", render: (r) => fmt.time(r.updated_at) },
        ]} />
      </Card>

      <Card title="Audited decisions (signal, evidence, decision, action, validation, outcome)">
        <Table rows={data.decisions} empty="No autonomous decisions yet." cols={[
          { key: "created_at", label: "When", render: (r) => fmt.time(r.created_at), nowrap: true }, { key: "actor", label: "Actor" },
          { key: "decision", label: "Decision", render: (r) => r.decision && <Pill tone={r.decision === "ANSWER" ? "good" : r.decision === "ESCALATE" ? "bad" : "muted"}>{r.decision}</Pill> },
          { key: "mode", label: "Mode" }, { key: "summary", label: "Summary" },
          { key: "evidence", label: "Evidence", render: (r) => (r.evidence ?? []).filter((e: any) => e.quote).map((e: any) => `"${e.quote}"`).join(" · ").slice(0, 200) },
          { key: "tool", label: "Action" }, { key: "outcome", label: "Outcome", render: (r) => <code style={{ fontSize: 11 }}>{JSON.stringify(r.outcome).slice(0, 120)}</code> },
        ]} />
      </Card>
    </div>
  )
}

export default function Page() {
  return <Suspense fallback={<Loading />}><Reliability /></Suspense>
}
