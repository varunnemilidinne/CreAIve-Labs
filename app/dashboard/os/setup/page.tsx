"use client"
// How this system was built for the business, and the questions only the owner can answer.
import { useEffect, useState } from "react"
import { osApi, useOS } from "@/components/os/context"
import { AnswerForm } from "@/components/os/answers"
import { Card, PageHeader, Pill, T } from "@/components/os/kit"
import { FEATURE_LABELS, type SetupStatus } from "@/lib/os/types"

export default function Setup() {
  const os = useOS()
  const [s, setS] = useState<SetupStatus | null>(null)
  const load = () => osApi("/api/os/answers").then(setS).catch(() => setS({ run: null, questions: [] }))
  useEffect(() => { load() }, [])
  const open = (os.bp.unknowns ?? []).filter((u) => u.required_action === "OWNER_CONFIRMATION" && !(s?.answered && u.field in s.answered))
  return (
    <div>
      <PageHeader title="Your setup" sub={`Built for ${os.bp.brand.name} from your description and research on ${os.bp.trade_label.toLowerCase()} businesses. Version ${os.version}.`} />
      {os.me.isOwner && open.length > 0 && <div style={{ marginBottom: 16 }}><AnswerForm questions={open} accent={os.accent} onDone={load} /></div>}
      {s?.run && s.run.status !== "succeeded" && s.run.status !== "waiting" && <Card style={{ marginBottom: 16 }}>
        <div style={{ fontSize: 14 }}>Update in progress: <b>{s.run.step}</b> <Pill tone="info">{s.run.status}</Pill></div></Card>}
      <Card title="What your system keeps track of">
        {os.bp.entities.map((e) => (
          <div key={e.id} style={{ padding: "10px 0", borderTop: `1px solid ${T.line}` }}>
            <div style={{ fontWeight: 700 }}>{e.plural}</div>
            <div style={{ color: T.muted, fontSize: 13, marginTop: 2 }}>{os.bp.explanations?.[e.id] ?? e.description} {e.fields.map((f) => f.label).join(", ")}.</div>
          </div>))}
      </Card>
      <Card title="Switched on for you" style={{ marginTop: 16 }}>
        <div style={{ display: "flex", flexWrap: "wrap", gap: 8 }}>{os.bp.features.map((f) => <Pill key={f} tone="success">{FEATURE_LABELS[f] ?? f}</Pill>)}</div>
        {os.bp.phone_agent.greeting && <div style={{ color: T.muted, fontSize: 13, marginTop: 14 }}>Your AI receptionist answers: &ldquo;{os.bp.phone_agent.greeting}&rdquo;</div>}
      </Card>
    </div>
  )
}
