"use client"
// The owner decides which automations run; customer texts start off.
import { useEffect, useState } from "react"
import { osApi, useOS } from "@/components/os/context"
import { Button, Card, Empty, PageHeader, Pill, T } from "@/components/os/kit"
import type { AutonomyEval, OSAutomation, OSEvent } from "@/lib/os/types"

export default function Automations() {
  const os = useOS()
  const [d, setD] = useState<{ automations: (OSAutomation & { enabled: boolean })[]; events: OSEvent[] } | null>(null)
  const load = () => osApi("/api/os/automations").then(setD)
  useEffect(() => { load() }, [])
  async function toggle(id: string, enabled: boolean) {
    await osApi("/api/os/automations", { method: "PATCH", body: JSON.stringify({ id, enabled }) })
    await load(); os.refresh()
  }
  const trig = (a: OSAutomation) => a.trigger === "created" ? `When a ${os.entity(a.entity).label.toLowerCase()} is added`
    : a.trigger === "out_of_range" ? `When a ${os.entity(a.entity).label.toLowerCase()} reading is out of the safe range`
    : `When a ${os.entity(a.entity).label.toLowerCase()} becomes ${os.entity(a.entity).statuses?.find((s) => s.id === a.to_status)?.label ?? a.to_status}`
  if (!d) return <div style={{ color: T.muted }}>Loading...</div>
  return (
    <div>
      <PageHeader title="Automations" sub="Work your system does for you. Anything that texts a customer stays off until you turn it on." />
      {!d.automations.length ? <Card><Empty title="No automations in your system" /></Card> : d.automations.map((a) => (
        <Card key={a.id} style={{ marginBottom: 12 }}>
          <div style={{ display: "flex", justifyContent: "space-between", gap: 14, alignItems: "flex-start" }}>
            <div>
              <div style={{ fontWeight: 700, fontSize: 15 }}>{a.label}</div>
              <div style={{ color: T.muted, fontSize: 13, marginTop: 4 }}>{trig(a)}</div>
              {a.template && <div style={{ color: T.faint, fontSize: 13, marginTop: 6, fontStyle: "italic" }}>&ldquo;{a.template}&rdquo;</div>}
            </div>
            {a.requires_approval === false ? <Pill tone="success">Always on</Pill> : (
              <label style={{ display: "flex", alignItems: "center", gap: 8, cursor: os.me.isOwner ? "pointer" : "default" }}>
                <input type="checkbox" aria-label={`Turn on ${a.label}`} checked={a.enabled} disabled={!os.me.isOwner} onChange={(e) => toggle(a.id, e.target.checked)} />
                <span style={{ fontSize: 13, color: a.enabled ? T.green : T.muted }}>{a.enabled ? "On" : "Off"}</span>
              </label>)}
          </div>
        </Card>
      ))}
      <AutonomyCard />
      <Card title="Recent activity" style={{ marginTop: 18 }}>
        {d.events.length ? d.events.slice(0, 20).map((e, i) => (
          <div key={i} style={{ display: "flex", justifyContent: "space-between", gap: 10, padding: "9px 0", borderTop: i ? `1px solid ${T.line}` : undefined, fontSize: 13 }}>
            <span>{d.automations.find((a) => a.id === e.automation_id)?.label ?? e.kind}{e.detail?.text ? `: ${e.detail.text}` : ""}</span>
            <span style={{ color: T.faint, whiteSpace: "nowrap" }}>{e.status === "needs_approval" ? "waiting for your OK" : e.status} · {new Date(e.created_at).toLocaleDateString()}</span>
          </div>)) : <div style={{ color: T.muted, fontSize: 13 }}>Nothing yet.</div>}
      </Card>
    </div>
  )
}

function AutonomyCard() {
  const os = useOS()
  const [items, setItems] = useState<AutonomyEval[] | null>(null)
  const [msg, setMsg] = useState("")
  const load = () => osApi("/api/os/autonomy").then((d) => setItems(d.actions)).catch(() => setItems([]))
  useEffect(() => { load() }, [])
  const intake = items?.find((a) => a.action === "phone_intake")
  if (!intake) return null
  const pct = (v: number | null) => (v == null ? "-" : `${Math.round(v * 100)}%`)
  async function grant(mode: string) {
    setMsg("")
    try { await osApi("/api/os/autonomy", { method: "POST", body: JSON.stringify({ action: "phone_intake", mode }) }); await load() }
    catch (e) { setMsg(e instanceof Error ? e.message : "Could not change") }
  }
  const label = { shadow: "Learning mode: you check every call it records", assisted: "Assisted: records calls, you review the unusual ones", autonomous: "Autonomous" }
  return (
    <Card title="AI receptionist autonomy" style={{ marginTop: 18 }}>
      <div style={{ fontSize: 14 }}>{label[intake.current]}</div>
      <div style={{ color: T.muted, fontSize: 13, marginTop: 6 }}>
        Measured on your calls: {intake.metrics.n} checked, {pct(intake.metrics.selective_accuracy)} recorded correctly when it acted,
        {" "}{pct(intake.metrics.coverage)} of calls handled. It earns more autonomy after {intake.thresholds.min_resolved} checked calls at
        {" "}{pct(intake.thresholds.selective_accuracy)} or better.</div>
      {os.me.isOwner && intake.earned !== intake.current && (
        <div style={{ marginTop: 12 }}><Button accent={os.accent} onClick={() => grant(intake.earned)}>Move to {intake.earned}</Button></div>)}
      {os.me.isOwner && intake.current !== "shadow" && (
        <div style={{ marginTop: 8 }}><Button kind="ghost" accent={os.accent} onClick={() => grant("shadow")}>Back to learning mode</Button></div>)}
      {msg && <div style={{ color: T.red, fontSize: 13, marginTop: 8 }}>{msg}</div>}
    </Card>
  )
}
