"use client"
// Any record: its fields, status, safe-range flags, related records and automation history.
import { use, useCallback, useEffect, useState } from "react"
import Link from "next/link"
import { useRouter } from "next/navigation"
import { ChevronLeft } from "lucide-react"
import { osApi, useOS } from "@/components/os/context"
import { FieldValue, type Refs } from "@/components/os/fields"
import { Button, Card, Empty, Pill, T, inputStyle } from "@/components/os/kit"
import { Drawer, RecordForm } from "@/components/os/record-form"
import { RecordTitle, StatusPill, Table, columnsFor } from "@/components/os/views"
import type { OSDecision, OSEvent, OSRecord } from "@/lib/os/types"

type Detail = { record: OSRecord; related: { entity: string; records: OSRecord[] }[]; refs: Refs; events: OSEvent[]; decisions: OSDecision[] }

export default function RecordPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = use(params)
  const os = useOS()
  const router = useRouter()
  const [d, setD] = useState<Detail | null>(null)
  const [missing, setMissing] = useState(false)
  const [form, setForm] = useState<{ open: boolean; entity?: string; preset?: Record<string, unknown>; edit?: boolean }>({ open: false })
  const load = useCallback(() => osApi(`/api/os/records/${id}`).then(setD).catch(() => setMissing(true)), [id])
  useEffect(() => { load() }, [load])
  if (missing) return <Empty title="Record not found" />
  if (!d) return <div style={{ color: T.muted }}>Loading...</div>
  const e = os.entity(d.record.entity)
  const page = os.pageFor(e.id)
  const r = d.record

  async function setStatus(status: string) {
    await osApi(`/api/os/records/${r.id}`, { method: "PATCH", body: JSON.stringify({ status }) })
    load()
  }
  async function remove() {
    if (!window.confirm(`Delete this ${e.label.toLowerCase()}?`)) return
    await osApi(`/api/os/records/${r.id}`, { method: "DELETE" })
    router.push(page ? `/dashboard/os/p/${page.id}` : "/dashboard/os")
  }
  // What can point at this record (for "Add" buttons), even when nothing does yet.
  const linkable = os.bp.entities.filter((x) => x.fields.some((f) => f.type === "reference" && f.ref_entity === e.id))

  return (
    <div>
      {page && <Link href={`/dashboard/os/p/${page.id}`} style={{ display: "inline-flex", alignItems: "center", gap: 4, color: T.muted, textDecoration: "none", fontSize: 13, marginBottom: 12 }}>
        <ChevronLeft size={15} /> {page.label}</Link>}
      <div style={{ display: "flex", justifyContent: "space-between", alignItems: "flex-start", gap: 12, flexWrap: "wrap", marginBottom: 18 }}>
        <div>
          <div style={{ color: T.faint, fontSize: 12.5, textTransform: "uppercase", letterSpacing: 0.8, fontWeight: 700 }}>{e.label}</div>
          <h1 style={{ fontSize: 26, fontWeight: 800, margin: "4px 0 8px" }}><RecordTitle entity={e} r={r} refs={d.refs} /></h1>
          <div style={{ display: "flex", gap: 8, alignItems: "center", flexWrap: "wrap" }}>
            <StatusPill entity={e} status={r.status} />
            {r.repeat && r.repeat !== "none" && <Pill tone="info">Repeats {r.repeat === "biweekly" ? "every 2 weeks" : r.repeat === "weekly" ? "every week" : "every month"}</Pill>}
            {r.source && r.source !== "dashboard" && <Pill>{r.source === "phone" ? "From a phone call" : r.source === "recurrence" ? "Scheduled automatically" : "Created automatically"}</Pill>}
          </div>
        </div>
        <div style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
          {!!e.statuses?.length && <select aria-label="Change status" value={r.status ?? ""} onChange={(ev) => setStatus(ev.target.value)} style={{ ...inputStyle, width: "auto" }}>
            {e.statuses.map((s) => <option key={s.id} value={s.id}>{s.label}</option>)}</select>}
          <Button accent={os.accent} onClick={() => setForm({ open: true, entity: e.id, edit: true })}>Edit</Button>
          {os.me.isOwner && <Button kind="danger" accent={os.accent} onClick={remove}>Delete</Button>}
        </div>
      </div>

      {r.flags?.length > 0 && (
        <div role="alert" style={{ border: "1px solid #7f1d1d", background: "rgba(239,68,68,0.08)", borderRadius: 12, padding: "12px 16px", marginBottom: 16, fontSize: 14 }}>
          <b style={{ color: "#fca5a5" }}>Out of the safe range:</b>{" "}
          {r.flags.map((f) => `${f.label} ${f.value} (safe ${f.min ?? ""}-${f.max ?? ""})`).join(", ")}
        </div>)}

      <Card>
        <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit,minmax(min(100%,220px),1fr))", gap: 16 }}>
          {e.fields.map((f) => (
            <div key={f.key} style={{ gridColumn: f.type === "long_text" ? "1 / -1" : undefined }}>
              <div style={{ fontSize: 12, color: T.faint, marginBottom: 4 }}>{f.label}</div>
              <div style={{ fontSize: 15, whiteSpace: f.type === "long_text" ? "pre-wrap" : undefined }}><FieldValue f={f} v={r.data[f.key]} refs={d.refs} /></div>
            </div>
          ))}
        </div>
      </Card>

      {linkable.map((le) => {
        const group = d.related.find((g) => g.entity === le.id)
        const refField = le.fields.find((f) => f.type === "reference" && f.ref_entity === e.id)!
        return (
          <div key={le.id} style={{ marginTop: 18 }}>
            <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: 10 }}>
              <div style={{ fontWeight: 800, fontSize: 16 }}>{le.plural}</div>
              <Button small kind="ghost" accent={os.accent} onClick={() => setForm({ open: true, entity: le.id, preset: { [refField.key]: r.id } })}>Add {le.label.toLowerCase()}</Button>
            </div>
            <Table entity={le} cols={columnsFor(le).filter((c) => c.key !== refField.key)} records={group?.records ?? []} refs={d.refs}
              onOpen={(x) => router.push(`/dashboard/os/r/${x.id}`)} />
          </div>
        )
      })}

      {d.decisions?.length > 0 && (
        <Card title="Why the AI did this" style={{ marginTop: 18 }}>
          {d.decisions.map((x, i) => (
            <div key={i} style={{ padding: "12px 0", borderTop: i ? `1px solid ${T.line}` : undefined, fontSize: 13.5 }}>
              <div style={{ display: "flex", justifyContent: "space-between", gap: 10, flexWrap: "wrap" }}>
                <b>{x.actor === "phone_intake" ? "AI receptionist" : x.actor.startsWith("automation:") ? "Automation" : x.actor}</b>
                <span style={{ display: "flex", gap: 6 }}>
                  {x.mode && <Pill tone={x.mode === "shadow" ? "warning" : "info"}>{x.mode === "shadow" ? "Learning mode" : x.mode}</Pill>}
                  {x.decision && <Pill tone={x.decision === "ANSWER" ? "success" : x.decision === "ESCALATE" ? "danger" : "neutral"}>{x.decision.toLowerCase()}</Pill>}
                </span>
              </div>
              <div style={{ marginTop: 6 }}><span style={{ color: T.faint }}>Signal: </span>{String(x.signal.summary ?? x.signal.trigger ?? x.signal.call_id ?? "")}</div>
              {x.evidence.some((e) => e.quote) && <div style={{ marginTop: 4 }}><span style={{ color: T.faint }}>Evidence: </span>
                {x.evidence.filter((e) => e.quote).map((e, j) => <span key={j} style={{ marginRight: 10 }}>{String(e.field ?? "").replace("customer.", "")}: &ldquo;{e.quote}&rdquo;</span>)}</div>}
              <div style={{ marginTop: 4 }}><span style={{ color: T.faint }}>Decision: </span>{x.summary}</div>
              {x.tool && <div style={{ marginTop: 4 }}><span style={{ color: T.faint }}>Action: </span>{x.tool}</div>}
              <div style={{ marginTop: 4 }}><span style={{ color: T.faint }}>Checks: </span>
                {x.validation.evidence_band ? `${String(x.validation.evidence_band).toLowerCase()} evidence` : ""}
                {Array.isArray(x.validation.rejected_values) && x.validation.rejected_values.length ? `; ${x.validation.rejected_values.length} unsupported detail(s) dropped` : ""}
                {x.validation.approved === false ? "waiting for your approval" : ""}</div>
              <div style={{ marginTop: 4, color: T.faint, fontSize: 12 }}>{new Date(x.created_at).toLocaleString()}</div>
            </div>
          ))}
        </Card>)}

      {d.events.length > 0 && (
        <Card title="Activity" style={{ marginTop: 18 }}>
          {d.events.map((ev, i) => {
            const a = os.bp.automations?.find((x) => x.id === ev.automation_id)
            const label = a?.label ?? (ev.kind === "recurrence" ? "Next visit scheduled" : ev.kind === "review_request" ? "Review request" : ev.kind)
            const tone = ev.status === "failed" ? "danger" : ev.status === "needs_approval" ? "warning" : ev.status === "skipped" ? "neutral" : "success"
            return (
              <div key={i} style={{ display: "flex", justifyContent: "space-between", gap: 12, padding: "10px 0", borderTop: i ? `1px solid ${T.line}` : undefined, fontSize: 13.5 }}>
                <div><div style={{ fontWeight: 600 }}>{label}</div>
                  {ev.detail?.text && <div style={{ color: T.muted, marginTop: 2 }}>{ev.detail.text}</div>}
                  {ev.detail?.reason && <div style={{ color: T.faint, marginTop: 2 }}>{ev.detail.reason}</div>}</div>
                <div style={{ textAlign: "right" }}><Pill tone={tone}>{ev.status === "needs_approval" ? "Waiting for your OK" : ev.status}</Pill>
                  <div style={{ color: T.faint, fontSize: 11.5, marginTop: 4 }}>{new Date(ev.created_at).toLocaleString()}</div></div>
              </div>
            )
          })}
        </Card>)}

      <Drawer open={form.open} onClose={() => setForm({ open: false })}>
        {form.open && form.entity && <RecordForm entity={os.entity(form.entity)} record={form.edit ? r : null} preset={form.preset}
          onCancel={() => setForm({ open: false })} onSaved={() => { setForm({ open: false }); load() }} />}
      </Drawer>
    </div>
  )
}
