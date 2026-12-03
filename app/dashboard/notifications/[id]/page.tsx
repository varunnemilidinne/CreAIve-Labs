"use client"
/* eslint-disable @typescript-eslint/no-explicit-any -- analytics payloads are dynamic JSON from our own API */

// One campaign end to end: pipeline (every stage drillable to segment, person, device and provider trace),
// outcomes, cost, time series, segment comparison and the audit of what happened before it went out.

import { AdminMfaGate } from "@/lib/admin-mfa-gate"
import { useCallback, useEffect, useMemo, useRef, useState } from "react"
import { useParams } from "next/navigation"
import Link from "next/link"
import { supabase } from "@/lib/supabase"
import { ArrowLeft, Loader2, RotateCcw, Ban, X } from "lucide-react"

const C = { bg: "#f6f8fa", card: "#ffffff", line: "#d0d7de", soft: "#eaeef2", text: "#1f2328", muted: "#57606a", faint: "#6e7781",
  red: "#b42318", green: "#1a7f37", amber: "#9a6700", blue: "#0969da" }
// Validated categorical slots 1-5 (dataviz reference palette, light mode): fixed order, one per series.
const SERIES = [
  { key: "sent", label: "Sent", color: "#2a78d6" },
  { key: "delivered", label: "Delivered", color: "#eb6834" },
  { key: "opened", label: "Opened", color: "#1baf7a" },
  { key: "clicked", label: "Clicked", color: "#eda100" },
  { key: "converted", label: "Converted", color: "#e87ba4" },
] as const
const DIMS = [
  { key: "trade", label: "Trade" }, { key: "platform", label: "Device" }, { key: "geo", label: "Geography" }, { key: "role", label: "Audience role" },
] as const
type DimKey = typeof DIMS[number]["key"]

async function authed(path: string, init?: RequestInit) {
  const { data: { session } } = await supabase.auth.getSession()
  if (!session) { window.location.href = "/login"; throw new Error("Not signed in") }
  const res = await fetch(path, { ...init, headers: { "Content-Type": "application/json", Authorization: `Bearer ${session.access_token}`, ...(init?.headers ?? {}) }, cache: "no-store" })
  const data = await res.json().catch(() => ({ error: `Unexpected response (${res.status})` }))
  return { ok: res.ok, status: res.status, data }
}

const card: React.CSSProperties = { background: C.card, border: `1px solid ${C.line}`, borderRadius: 12, padding: 18 }
const h2: React.CSSProperties = { margin: 0, fontSize: 15, fontWeight: 700 }
const pct = (v: number | null | undefined) => (v === null || v === undefined ? "-" : `${v}%`)
const usd = (v: number | null | undefined) => (v === null || v === undefined ? "-" : `$${v < 0.01 && v > 0 ? v.toFixed(4) : v.toFixed(2)}`)
const when = (iso: string) => new Date(iso).toLocaleString(undefined, { month: "short", day: "numeric", hour: "numeric", minute: "2-digit" })
function smallBtn(disabled = false): React.CSSProperties {
  return { display: "inline-flex", alignItems: "center", gap: 6, padding: "6px 12px", borderRadius: 8, border: `1px solid ${C.line}`, background: C.card,
    fontSize: 12, fontWeight: 600, cursor: disabled ? "default" : "pointer", opacity: disabled ? 0.5 : 1, color: C.text }
}

type Stage = { key: string; name: string; unit: string; count: number; dropped: number }
type Overview = any

function PipelineRow({ n, name, count, note, tone, active, onClick }: { n: number; name: string; count: string; note: string; tone: "ok" | "drop" | "hold"; active?: boolean; onClick?: () => void }) {
  const dot = tone === "drop" ? C.red : tone === "hold" ? C.amber : C.green
  const inner = (
    <>
      <span style={{ width: 22, height: 22, borderRadius: "50%", background: dot, color: "#fff", fontSize: 11, fontWeight: 700, display: "flex", alignItems: "center", justifyContent: "center" }}>{n}</span>
      <span style={{ fontSize: 14, fontWeight: 600, textAlign: "left" }}>{name}</span>
      <span style={{ fontSize: 14, fontWeight: 700, textAlign: "right" }}>{count}</span>
      <span style={{ fontSize: 12, color: tone === "drop" ? C.red : tone === "hold" ? C.amber : C.muted, textAlign: "left" }}>{note}</span>
    </>
  )
  const style: React.CSSProperties = { display: "grid", gridTemplateColumns: "26px 170px 56px minmax(0,1fr)", alignItems: "center", gap: 10, padding: "8px 8px",
    borderTop: `1px solid ${C.soft}`, width: "100%", background: active ? "#f0f6ff" : "transparent", border: "none", borderRadius: 6, fontFamily: "inherit", color: C.text }
  return onClick
    ? <button type="button" onClick={onClick} aria-pressed={active} style={{ ...style, cursor: "pointer" }}>{inner}</button>
    : <div style={style}>{inner}</div>
}

function TimeSeries({ points, bucket }: { points: any[]; bucket: number }) {
  const [hover, setHover] = useState<number | null>(null)
  const [asTable, setAsTable] = useState(false)
  const ref = useRef<SVGSVGElement>(null)
  const W = 720, H = 220, L = 36, R = 12, T = 12, B = 26
  const max = Math.max(1, ...points.flatMap((p) => SERIES.map((s) => p[s.key] ?? 0)))
  const x = (i: number) => L + (points.length <= 1 ? (W - L - R) / 2 : (i / (points.length - 1)) * (W - L - R))
  const y = (v: number) => T + (1 - v / max) * (H - T - B)
  const ticks = [0, Math.ceil(max / 2), max]
  const move = (e: React.MouseEvent<SVGRectElement>) => {
    const box = ref.current?.getBoundingClientRect()
    if (!box || !points.length) return
    const px = ((e.clientX - box.left) / box.width) * W
    let best = 0
    points.forEach((_, i) => { if (Math.abs(x(i) - px) < Math.abs(x(best) - px)) best = i })
    setHover(best)
  }
  if (!points.length) return <p style={{ color: C.muted, fontSize: 13 }}>No sends yet.</p>
  return (
    <div>
      <div style={{ display: "flex", gap: 14, flexWrap: "wrap", alignItems: "center", marginBottom: 8 }}>
        {SERIES.map((s) => (
          <span key={s.key} style={{ display: "inline-flex", alignItems: "center", gap: 6, fontSize: 12, color: C.muted }}>
            <span style={{ width: 14, height: 3, borderRadius: 2, background: s.color }} />{s.label}
          </span>
        ))}
        <span style={{ fontSize: 12, color: C.faint }}>per {bucket >= 60 ? `${bucket / 60} h` : `${bucket} min`}</span>
        <button type="button" onClick={() => setAsTable((v) => !v)} style={{ ...smallBtn(), marginLeft: "auto" }}>{asTable ? "Show chart" : "Show as table"}</button>
      </div>
      {asTable ? (
        <div style={{ overflowX: "auto" }}>
          <table style={{ width: "100%", borderCollapse: "collapse", fontSize: 13 }}>
            <thead><tr><th style={{ textAlign: "left", padding: 6, color: C.muted }}>Time</th>{SERIES.map((s) => <th key={s.key} style={{ textAlign: "right", padding: 6, color: C.muted }}>{s.label}</th>)}</tr></thead>
            <tbody>{points.map((p) => <tr key={p.t}><td style={{ padding: 6, borderTop: `1px solid ${C.soft}` }}>{when(p.t)}</td>{SERIES.map((s) => <td key={s.key} style={{ padding: 6, textAlign: "right", borderTop: `1px solid ${C.soft}` }}>{p[s.key] ?? 0}</td>)}</tr>)}</tbody>
          </table>
        </div>
      ) : (
        <div style={{ position: "relative" }}>
          <svg ref={ref} viewBox={`0 0 ${W} ${H}`} style={{ width: "100%", height: "auto", display: "block" }} role="img" aria-label="Sent, delivered, opened, clicked and converted over time">
            {ticks.map((t) => (
              <g key={t}>
                <line x1={L} x2={W - R} y1={y(t)} y2={y(t)} stroke={C.soft} strokeWidth={1} />
                <text x={L - 6} y={y(t) + 4} textAnchor="end" fontSize={10} fill={C.faint}>{t}</text>
              </g>
            ))}
            {[0, points.length - 1].filter((v, i, a) => a.indexOf(v) === i).map((i) => (
              <text key={i} x={x(i)} y={H - 8} textAnchor={i === 0 ? "start" : "end"} fontSize={10} fill={C.faint}>{when(points[i].t)}</text>
            ))}
            {SERIES.map((s) => (
              <polyline key={s.key} fill="none" stroke={s.color} strokeWidth={2} strokeLinejoin="round" strokeLinecap="round"
                points={points.map((p, i) => `${x(i)},${y(p[s.key] ?? 0)}`).join(" ")} />
            ))}
            {hover !== null && <line x1={x(hover)} x2={x(hover)} y1={T} y2={H - B} stroke={C.faint} strokeWidth={1} strokeDasharray="3 3" />}
            {hover !== null && SERIES.map((s) => <circle key={s.key} cx={x(hover)} cy={y(points[hover][s.key] ?? 0)} r={4} fill={s.color} stroke={C.card} strokeWidth={2} />)}
            <rect x={L} y={T} width={W - L - R} height={H - T - B} fill="transparent" onMouseMove={move} onMouseLeave={() => setHover(null)} />
          </svg>
          {hover !== null && (
            <div style={{ position: "absolute", top: 8, left: `${Math.min(70, (x(hover) / W) * 100)}%`, background: C.card, border: `1px solid ${C.line}`, borderRadius: 8, padding: "8px 10px", fontSize: 12, pointerEvents: "none", boxShadow: "0 6px 18px rgba(0,0,0,.08)" }}>
              <div style={{ fontWeight: 700, marginBottom: 4 }}>{when(points[hover].t)}</div>
              {SERIES.map((s) => <div key={s.key} style={{ display: "flex", gap: 8, alignItems: "center" }}><span style={{ width: 8, height: 8, borderRadius: 2, background: s.color }} /><span style={{ color: C.muted }}>{s.label}</span><span style={{ marginLeft: "auto", fontWeight: 600 }}>{points[hover][s.key] ?? 0}</span></div>)}
            </div>
          )}
        </div>
      )}
    </div>
  )
}

function Trace({ id, delivery, onClose, onChanged }: { id: string; delivery: string; onClose: () => void; onChanged: () => void }) {
  const [t, setT] = useState<any>(null)
  const [busy, setBusy] = useState("")
  const [msg, setMsg] = useState("")
  const load = useCallback(async () => {
    const r = await authed(`/api/admin/notifications/${id}?delivery=${delivery}`)
    if (r.ok) setT(r.data); else setMsg(r.data.error)
  }, [id, delivery])
  useEffect(() => { load() }, [load])
  async function act(action: "retry" | "suppress") {
    setBusy(action); setMsg("")
    const r = await authed(`/api/admin/notifications/${id}`, { method: "POST", body: JSON.stringify({ action, delivery_id: delivery }) })
    setBusy("")
    setMsg(r.ok ? (action === "retry" ? "Queued for another attempt on the next dispatch." : "Suppressed. It will not be sent.") : r.data.error)
    load(); onChanged()
  }
  const d = t?.delivery
  return (
    <div style={{ ...card, borderColor: "#9ec5f4" }}>
      <div style={{ display: "flex", alignItems: "center", gap: 10, marginBottom: 10 }}>
        <h2 style={h2}>Delivery trace</h2>
        {t && <span style={{ fontSize: 13, color: C.muted }}>{t.person.name || t.person.email || d.user_id.slice(0, 8)} · {d.device_label ?? d.channel ?? "no device"}</span>}
        <button type="button" onClick={onClose} aria-label="Close trace" style={{ ...smallBtn(), marginLeft: "auto", padding: 6 }}><X size={14} /></button>
      </div>
      {!t ? <Loader2 size={16} style={{ animation: "spin 1s linear infinite" }} /> : (
        <>
          <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit,minmax(150px,1fr))", gap: 10, fontSize: 13, marginBottom: 12 }}>
            <div><div style={{ color: C.muted, fontSize: 12 }}>Status</div><b>{d.status}</b></div>
            <div><div style={{ color: C.muted, fontSize: 12 }}>Provider</div><b>{d.provider ?? "-"}</b>{d.provider_status !== null && d.provider_status !== undefined ? ` · HTTP ${d.provider_status}` : ""}</div>
            <div><div style={{ color: C.muted, fontSize: 12 }}>Reason</div><b>{d.provider_reason ?? "-"}</b></div>
            <div><div style={{ color: C.muted, fontSize: 12 }}>Decision</div><b>{d.decision ?? "-"}</b> · {d.attempts} attempt{d.attempts === 1 ? "" : "s"}</div>
            {d.provider_ref && <div><div style={{ color: C.muted, fontSize: 12 }}>Provider id</div><code style={{ fontSize: 12 }}>{d.provider_ref}</code></div>}
          </div>
          <ol style={{ listStyle: "none", margin: 0, padding: 0 }}>
            {t.events.map((e: any) => (
              <li key={e.id} style={{ display: "grid", gridTemplateColumns: "140px 170px minmax(0,1fr)", gap: 10, fontSize: 13, padding: "6px 0", borderTop: `1px solid ${C.soft}` }}>
                <span style={{ color: C.muted }}>{new Date(e.at).toLocaleString(undefined, { month: "short", day: "numeric", hour: "numeric", minute: "2-digit", second: "2-digit" })}</span>
                <span style={{ fontWeight: 600 }}>{e.type.replaceAll("_", " ")}</span>
                <span style={{ color: C.muted }}>{[e.provider, e.http_status !== null && e.http_status !== undefined ? `HTTP ${e.http_status}` : null, e.reason, e.latency_ms !== null && e.latency_ms !== undefined ? `${e.latency_ms} ms` : null, e.decision && e.decision !== "none" ? `decision: ${e.decision}` : null, e.actor && e.actor !== "system" ? `by ${e.actor}` : null].filter(Boolean).join(" · ")}</span>
              </li>
            ))}
            {!t.events.length && <li style={{ fontSize: 13, color: C.muted }}>No provider calls: this person stopped before sending.</li>}
          </ol>
          <div style={{ display: "flex", gap: 8, marginTop: 12, alignItems: "center", flexWrap: "wrap" }}>
            <button type="button" disabled={!t.actions.retry || busy !== ""} onClick={() => act("retry")} style={smallBtn(!t.actions.retry || busy !== "")}><RotateCcw size={13} /> Retry</button>
            <button type="button" disabled={!t.actions.suppress || busy !== ""} onClick={() => act("suppress")} style={smallBtn(!t.actions.suppress || busy !== "")}><Ban size={13} /> Suppress</button>
            {msg && <span style={{ fontSize: 12, color: C.muted }}>{msg}</span>}
          </div>
        </>
      )}
    </div>
  )
}

function StagePanel({ id, stage, onPick }: { id: string; stage: Stage; onPick: (delivery: string) => void }) {
  const [by, setBy] = useState<DimKey>("trade")
  const [seg, setSeg] = useState<string | null>(null)
  const [mode, setMode] = useState<"dropped" | "reached">(stage.dropped ? "dropped" : "reached")
  // Results are tagged with the request they answer; a mismatch means the next one is loading.
  const [breakdown, setBreakdown] = useState<{ key: string; rows: any[] } | null>(null)
  const [people, setPeople] = useState<{ key: string; data: any } | null>(null)
  const bKey = `${stage.key}:${by}`
  const q = new URLSearchParams({ list: stage.key, mode })
  if (seg !== null) { q.set("dim", by); q.set("value", seg) }
  const pKey = q.toString()
  useEffect(() => {
    let live = true
    authed(`/api/admin/notifications/${id}?stage=${stage.key}&by=${by}`).then((r) => { if (live) setBreakdown({ key: `${stage.key}:${by}`, rows: r.ok ? r.data.rows : [] }) })
    return () => { live = false }
  }, [id, stage.key, by])
  useEffect(() => {
    let live = true
    authed(`/api/admin/notifications/${id}?${pKey}`).then((r) => { if (live) setPeople({ key: pKey, data: r.ok ? r.data : { rows: [], total: 0 } }) })
    return () => { live = false }
  }, [id, pKey])
  const rows = breakdown?.key === bKey ? breakdown.rows : null
  const list = people?.key === pKey ? people.data : null
  return (
    <div style={card}>
      <div style={{ display: "flex", alignItems: "center", gap: 10, flexWrap: "wrap", marginBottom: 10 }}>
        <h2 style={h2}>{stage.name}</h2>
        <span style={{ fontSize: 13, color: C.muted }}>{stage.count} {stage.unit} passed{stage.dropped ? `, ${stage.dropped} stopped here` : ""}</span>
        <div role="tablist" aria-label="Break down by" style={{ display: "flex", gap: 4, marginLeft: "auto" }}>
          {DIMS.map((d) => (
            <button key={d.key} role="tab" aria-selected={by === d.key} type="button" onClick={() => { setBy(d.key); setSeg(null) }}
              style={{ ...smallBtn(), background: by === d.key ? C.text : C.card, color: by === d.key ? "#fff" : C.text }}>{d.label}</button>
          ))}
        </div>
      </div>
      {!rows ? <Loader2 size={16} style={{ animation: "spin 1s linear infinite" }} /> : (
        <table style={{ width: "100%", borderCollapse: "collapse", fontSize: 13 }}>
          <thead><tr>{["Segment", "Passed", "Stopped here", ""].map((h) => <th key={h} style={{ textAlign: h === "Segment" || h === "" ? "left" : "right", padding: 6, color: C.muted, fontWeight: 600 }}>{h}</th>)}</tr></thead>
          <tbody>
            {rows.map((r) => (
              <tr key={r.value} style={{ background: seg === r.value ? "#f0f6ff" : "transparent" }}>
                <td style={{ padding: 6, borderTop: `1px solid ${C.soft}` }}>{r.value}</td>
                <td style={{ padding: 6, borderTop: `1px solid ${C.soft}`, textAlign: "right" }}>{r.reached}</td>
                <td style={{ padding: 6, borderTop: `1px solid ${C.soft}`, textAlign: "right", color: r.dropped ? C.red : C.muted }}>{r.dropped}</td>
                <td style={{ padding: 6, borderTop: `1px solid ${C.soft}` }}><button type="button" onClick={() => setSeg(seg === r.value ? null : r.value)} style={smallBtn()}>{seg === r.value ? "All segments" : "People"}</button></td>
              </tr>
            ))}
          </tbody>
        </table>
      )}
      <div style={{ display: "flex", gap: 6, alignItems: "center", margin: "14px 0 8px" }}>
        <span style={{ fontSize: 13, fontWeight: 700 }}>{seg ? `${seg}: ` : ""}{list ? `${list.total} ${mode === "dropped" ? "stopped here" : "passed"}` : "Loading"}</span>
        {stage.dropped > 0 && (
          <div style={{ display: "flex", gap: 4, marginLeft: "auto" }}>
            {(["dropped", "reached"] as const).map((m) => <button key={m} type="button" onClick={() => setMode(m)} aria-pressed={mode === m} style={{ ...smallBtn(), background: mode === m ? C.text : C.card, color: mode === m ? "#fff" : C.text }}>{m === "dropped" ? "Stopped" : "Passed"}</button>)}
          </div>
        )}
      </div>
      {list && (
        <div style={{ overflowX: "auto" }}>
          <table style={{ width: "100%", borderCollapse: "collapse", fontSize: 13, minWidth: 720 }}>
            <thead><tr>{["Person", "Business", "Device", mode === "dropped" ? "Reason" : "Status", "Decision", ""].map((h) => <th key={h} style={{ textAlign: "left", padding: 6, color: C.muted, fontWeight: 600 }}>{h}</th>)}</tr></thead>
            <tbody>
              {list.rows.map((r: any) => (
                <tr key={r.delivery_id}>
                  <td style={{ padding: 6, borderTop: `1px solid ${C.soft}`, fontWeight: 600 }}>{r.person}</td>
                  <td style={{ padding: 6, borderTop: `1px solid ${C.soft}` }}>{r.business ?? "-"}</td>
                  <td style={{ padding: 6, borderTop: `1px solid ${C.soft}` }}>{r.device ?? "no device"}</td>
                  <td style={{ padding: 6, borderTop: `1px solid ${C.soft}`, color: mode === "dropped" ? C.red : C.text }}>{mode === "dropped" ? r.reason : r.status}</td>
                  <td style={{ padding: 6, borderTop: `1px solid ${C.soft}`, color: C.muted }}>{r.decision && r.decision !== "none" ? r.decision.replaceAll("_", " ") : "-"}</td>
                  <td style={{ padding: 6, borderTop: `1px solid ${C.soft}` }}><button type="button" onClick={() => onPick(r.delivery_id)} style={smallBtn()}>Trace</button></td>
                </tr>
              ))}
              {!list.rows.length && <tr><td colSpan={6} style={{ padding: 8, color: C.muted }}>Nobody here.</td></tr>}
            </tbody>
          </table>
          {list.total > 50 && <div style={{ fontSize: 12, color: C.faint, marginTop: 6 }}>Showing the first 50 of {list.total}.</div>}
        </div>
      )}
    </div>
  )
}

function CampaignPage() {
  const { id } = useParams<{ id: string }>()
  const [o, setO] = useState<Overview | null>(null)
  const [err, setErr] = useState("")
  const [stageKey, setStageKey] = useState<string | null>(null)
  const [trace, setTrace] = useState<string | null>(null)
  const [dim, setDim] = useState<DimKey | "kind">("trade")
  const load = useCallback(async () => {
    const r = await authed(`/api/admin/notifications/${id}`)
    if (r.ok) { setO(r.data); setErr("") } else setErr(r.data.error)
  }, [id])
  useEffect(() => { load() }, [load])
  useEffect(() => {   // live while sending
    if (o?.campaign?.status !== "sending" && o?.campaign?.status !== "scheduled") return
    const t = setInterval(load, 15000)
    return () => clearInterval(t)
  }, [o?.campaign?.status, load])

  const byKey = useMemo(() => new Map(((o?.pipeline ?? []) as Stage[]).map((s) => [s.key, s])), [o?.pipeline])
  const audit = (type: string) => (o?.audit ?? []).find((a: any) => a.type === type)

  if (err) return <div style={{ padding: 24, color: C.red }}>{err}</div>
  if (!o) return <div style={{ padding: 24 }}><Loader2 size={18} style={{ animation: "spin 1s linear infinite" }} /></div>
  const c = o.campaign, k = o.kpis, cost = o.cost, sc = c.stage_counts ?? {}
  const test = audit("test_sent"), approved = audit("approved")
  const g = (key: string) => byKey.get(key)
  const b = o.benchmark
  const kpis = [
    { label: "Sent", value: k.sent, note: `devices, ${k.people_sent} people` },
    { label: "Delivered", value: k.delivered, note: `${pct(k.delivery_rate)} of sent` },
    { label: "Opened", value: k.opened, note: `${pct(k.open_rate)} of delivered` },
    { label: "Clicked", value: k.clicked, note: `${pct(k.click_rate)} of opened` },
    { label: "Converted", value: k.converted, note: `${pct(k.conversion_rate)} of opened` },
    { label: "Unsubscribed", value: k.unsubscribed, note: "turned off offers" },
    { label: "Complaints", value: k.complaints, note: "chose Stop offers" },
  ]
  const segRows = dim === "kind" ? [] : (o.segments?.[dim] ?? [])

  return (
    <div style={{ minHeight: "100vh", background: C.bg, color: C.text, fontFamily: "var(--font-geist-sans), system-ui, -apple-system, sans-serif" }}>
      <style>{`@keyframes spin{to{transform:rotate(360deg)}} .nc-kpis{display:grid;grid-template-columns:repeat(7,minmax(0,1fr));gap:10px}
        .nc-main{display:grid;grid-template-columns:minmax(0,1fr) 340px;gap:16px} .nc-cost{display:grid;grid-template-columns:repeat(4,minmax(0,1fr));gap:10px}
        @media (max-width:1100px){.nc-kpis{grid-template-columns:repeat(4,minmax(0,1fr))}.nc-main{grid-template-columns:1fr}}
        @media (max-width:640px){.nc-kpis{grid-template-columns:repeat(2,minmax(0,1fr))}.nc-cost{grid-template-columns:repeat(2,minmax(0,1fr))}}`}</style>
      <header style={{ borderBottom: `1px solid ${C.line}`, background: C.card, padding: "14px 24px", display: "flex", alignItems: "center", gap: 12, flexWrap: "wrap" }}>
        <Link href="/dashboard/notifications" style={{ display: "flex", alignItems: "center", gap: 6, color: C.muted, fontSize: 13, textDecoration: "none" }}><ArrowLeft size={14} /> Notifications</Link>
        <h1 style={{ margin: 0, fontSize: 22, fontWeight: 800, letterSpacing: -0.4 }}>{c.title}</h1>
        <span style={{ fontSize: 12, fontWeight: 700, padding: "3px 10px", borderRadius: 999, background: c.status === "sent" ? "#dafbe1" : C.soft, color: c.status === "sent" ? C.green : C.muted }}>{c.status}</span>
        <span style={{ marginLeft: "auto", fontSize: 13, color: C.muted }}>{c.kind === "promotion" ? "Promotion" : "Service update"} · {c.audience?.label ?? c.audience?.type} · {(c.channels ?? []).join(" + ")} · {when(c.send_at)}</span>
      </header>

      <main style={{ maxWidth: 1320, margin: "0 auto", padding: 20, display: "flex", flexDirection: "column", gap: 16 }}>
        <div className="nc-kpis">
          {kpis.map((x) => (
            <div key={x.label} style={{ ...card, padding: 14 }}>
              <div style={{ fontSize: 12, color: C.muted, fontWeight: 600 }}>{x.label}</div>
              <div style={{ fontSize: 26, fontWeight: 800, letterSpacing: -0.5 }}>{x.value}</div>
              <div style={{ fontSize: 12, color: C.muted }}>{x.note}</div>
            </div>
          ))}
        </div>
        {b && <div style={{ fontSize: 12, color: C.muted, marginTop: -6 }}>Other {c.kind === "promotion" ? "promotions" : "service updates"} in the last 30 days ({b.campaigns}): delivered {pct(b.delivery_rate)}, opened {pct(b.open_rate)}, clicked {pct(b.click_rate)}, converted {pct(b.conversion_rate)}.</div>}

        <div className="nc-cost">
          {[
            { label: "Total cost", value: usd(cost.total_usd), note: `${cost.send_attempts} provider calls at ${usd(cost.cost_per_send_usd)} each${cost.offer_usd ? ` + ${usd(cost.offer_usd)} offers` : ""}` },
            { label: "Per delivered", value: usd(cost.per_delivered), note: `${k.delivered} delivered` },
            { label: "Per opened", value: usd(cost.per_opened), note: `${k.opened} opened` },
            { label: "Per converted", value: usd(cost.per_converted), note: `${k.converted} converted` },
          ].map((x) => (
            <div key={x.label} style={{ ...card, padding: 14 }}>
              <div style={{ fontSize: 12, color: C.muted, fontWeight: 600 }}>{x.label}</div>
              <div style={{ fontSize: 20, fontWeight: 800 }}>{x.value}</div>
              <div style={{ fontSize: 12, color: C.muted }}>{x.note}</div>
            </div>
          ))}
        </div>

        <div className="nc-main">
          <div style={{ display: "flex", flexDirection: "column", gap: 16, minWidth: 0 }}>
            <div style={card}>
              <div style={{ display: "flex", alignItems: "baseline", gap: 10, marginBottom: 6 }}>
                <h2 style={h2}>Pipeline</h2><span style={{ fontSize: 12, color: C.muted }}>Select a stage to break it down by segment, person and device</span>
              </div>
              <PipelineRow n={1} name="Notification" count="1" note={`Created by ${c.created_by_email ?? "admin"}`} tone="ok" />
              {[
                { key: "audience", n: 2, note: `${sc.audience_resolved ?? g("audience")?.count ?? 0} people matched`, tone: "ok" as const },
                { key: "opt_in", n: 3, note: g("opt_in")?.dropped ? `${g("opt_in")!.dropped} have not turned on offers` : c.kind === "promotion" ? "Everyone opted in" : "Service updates skip opt-in", tone: g("opt_in")?.dropped ? "drop" as const : "ok" as const },
                { key: "device", n: 4, note: g("device")?.dropped ? `${g("device")!.dropped} have no iPhone app or browser` : "Everyone has a device", tone: g("device")?.dropped ? "drop" as const : "ok" as const },
                { key: "quiet", n: 5, note: g("quiet")?.dropped ? `${g("quiet")!.dropped} held until 8 AM local` : "Nobody in quiet hours", tone: g("quiet")?.dropped ? "hold" as const : "ok" as const },
              ].map((r) => { const st = g(r.key); return st && <PipelineRow key={r.key} n={r.n} name={st.name} count={String(st.count)} note={r.note} tone={r.tone} active={stageKey === r.key} onClick={() => { setStageKey(r.key); setTrace(null) }} /> })}
              <PipelineRow n={6} name="Preview / test" count={test ? String(test.detail?.accepted ?? 0) : "-"} note={test ? `Test ${when(test.at)}: ${test.detail?.accepted ?? 0} of ${test.detail?.devices ?? 0} devices accepted` : "No test sent"} tone={test ? "ok" : "hold"} />
              <PipelineRow n={7} name="Approval" count={approved ? "1" : "-"} note={approved ? `Approved by ${approved.actor} ${when(approved.at)}${approved.detail?.skipped_test ? ` (no test: ${approved.detail.skipped_test})` : ""}` : "Not approved"} tone={approved ? "ok" : "hold"} />
              {[
                { key: "send", n: 8, note: `${g("send")?.count ?? 0} devices, ${k.people_sent} people${k.pending ? `, ${k.pending} still queued` : ""}` },
                { key: "delivered", n: 9, note: g("delivered")?.dropped ? `${g("delivered")!.dropped} not delivered` : "All delivered" },
                { key: "opened", n: 10, note: "Tapped the notification" },
                { key: "clicked", n: 11, note: "Went on to the link" },
                { key: "destination", n: 12, note: g("destination")?.dropped ? `${g("destination")!.dropped} page loads missing` : "The linked page loaded" },
                { key: "converted", n: 13, note: c.goal?.type === "tenant_activity" ? "New order, booking or job within 72 h" : "Reached the page within 72 h" },
              ].map((r) => { const st = g(r.key); return st && <PipelineRow key={r.key} n={r.n} name={st.name} count={String(st.count)} note={r.note}
                tone={r.key === "delivered" && st.dropped ? "drop" : r.key === "destination" && st.dropped ? "drop" : "ok"} active={stageKey === r.key} onClick={() => { setStageKey(r.key); setTrace(null) }} /> })}
            </div>

            {stageKey && g(stageKey) && <StagePanel key={stageKey} id={id} stage={g(stageKey)!} onPick={setTrace} />}
            {trace && <Trace id={id} delivery={trace} onClose={() => setTrace(null)} onChanged={load} />}

            <div style={card}>
              <h2 style={{ ...h2, marginBottom: 10 }}>Over time</h2>
              <TimeSeries points={o.series.points} bucket={o.series.bucket_minutes} />
            </div>

            <div style={card}>
              <div style={{ display: "flex", alignItems: "center", gap: 10, flexWrap: "wrap", marginBottom: 10 }}>
                <h2 style={h2}>Segment comparison</h2>
                <div role="tablist" aria-label="Compare by" style={{ display: "flex", gap: 4, marginLeft: "auto", flexWrap: "wrap" }}>
                  {[...DIMS, { key: "kind" as const, label: "Campaign type" }].map((d) => (
                    <button key={d.key} role="tab" aria-selected={dim === d.key} type="button" onClick={() => setDim(d.key)} style={{ ...smallBtn(), background: dim === d.key ? C.text : C.card, color: dim === d.key ? "#fff" : C.text }}>{d.label}</button>
                  ))}
                </div>
              </div>
              <div style={{ overflowX: "auto" }}>
                <table style={{ width: "100%", borderCollapse: "collapse", fontSize: 13, minWidth: 640 }}>
                  <thead><tr>{["Segment", "Sent", "Delivered", "Opened", "Clicked", "Converted"].map((h) => <th key={h} style={{ textAlign: h === "Segment" ? "left" : "right", padding: 6, color: C.muted, fontWeight: 600 }}>{h}</th>)}</tr></thead>
                  <tbody>
                    {dim === "kind" ? (
                      <>
                        <tr><td style={{ padding: 6, fontWeight: 600 }}>This campaign</td><td style={{ padding: 6, textAlign: "right" }}>{k.sent}</td><td style={{ padding: 6, textAlign: "right" }}>{pct(k.delivery_rate)}</td><td style={{ padding: 6, textAlign: "right" }}>{pct(k.open_rate)}</td><td style={{ padding: 6, textAlign: "right" }}>{pct(k.click_rate)}</td><td style={{ padding: 6, textAlign: "right" }}>{pct(k.conversion_rate)}</td></tr>
                        {b ? <tr><td style={{ padding: 6, borderTop: `1px solid ${C.soft}` }}>Other {c.kind === "promotion" ? "promotions" : "service updates"} (30 days, {b.campaigns})</td><td style={{ padding: 6, textAlign: "right", borderTop: `1px solid ${C.soft}` }}>{b.sent}</td><td style={{ padding: 6, textAlign: "right", borderTop: `1px solid ${C.soft}` }}>{pct(b.delivery_rate)}</td><td style={{ padding: 6, textAlign: "right", borderTop: `1px solid ${C.soft}` }}>{pct(b.open_rate)}</td><td style={{ padding: 6, textAlign: "right", borderTop: `1px solid ${C.soft}` }}>{pct(b.click_rate)}</td><td style={{ padding: 6, textAlign: "right", borderTop: `1px solid ${C.soft}` }}>{pct(b.conversion_rate)}</td></tr>
                           : <tr><td colSpan={6} style={{ padding: 6, color: C.muted, borderTop: `1px solid ${C.soft}` }}>No other campaigns of this type in the last 30 days.</td></tr>}
                      </>
                    ) : segRows.map((r: any) => (
                      <tr key={r.value}>
                        <td style={{ padding: 6, borderTop: `1px solid ${C.soft}` }}>{r.value}</td>
                        <td style={{ padding: 6, textAlign: "right", borderTop: `1px solid ${C.soft}` }}>{r.sent}</td>
                        <td style={{ padding: 6, textAlign: "right", borderTop: `1px solid ${C.soft}` }}>{r.delivered} <span style={{ color: C.faint }}>({pct(r.delivery_rate)})</span></td>
                        <td style={{ padding: 6, textAlign: "right", borderTop: `1px solid ${C.soft}` }}>{r.opened} <span style={{ color: C.faint }}>({pct(r.open_rate)})</span></td>
                        <td style={{ padding: 6, textAlign: "right", borderTop: `1px solid ${C.soft}` }}>{r.clicked} <span style={{ color: C.faint }}>({pct(r.click_rate)})</span></td>
                        <td style={{ padding: 6, textAlign: "right", borderTop: `1px solid ${C.soft}` }}>{r.converted} <span style={{ color: C.faint }}>({pct(r.conversion_rate)})</span></td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          </div>

          <aside style={{ display: "flex", flexDirection: "column", gap: 16 }}>
            <div style={card}>
              <h2 style={{ ...h2, marginBottom: 8 }}>Before it went out</h2>
              <ol style={{ listStyle: "none", margin: 0, padding: 0, fontSize: 13, lineHeight: 1.55 }}>
                {(o.audit ?? []).map((a: any, i: number) => (
                  <li key={i} style={{ padding: "5px 0", borderTop: i ? `1px solid ${C.soft}` : "none" }}>
                    <b>{a.type === "audience_resolved" ? "Audience resolved" : a.type.replaceAll("_", " ")}</b> <span style={{ color: C.muted }}>{when(a.at)}{a.actor && a.actor !== "system" ? ` · ${a.actor}` : ""}</span>
                    {a.type === "test_sent" && <div style={{ color: C.muted }}>{a.detail?.accepted ?? 0} of {a.detail?.devices ?? 0} test devices accepted</div>}
                    {a.type === "approved" && a.detail?.skipped_test && <div style={{ color: C.amber }}>Sent without a test: {a.detail.skipped_test}</div>}
                    {a.type === "audience_resolved" && <div style={{ color: C.muted }}>{a.detail?.audience_resolved} matched, {a.detail?.opted_in} opted in, {a.detail?.with_device} with a device, {a.detail?.held_quiet} held for quiet hours</div>}
                  </li>
                ))}
              </ol>
            </div>
            <div style={card}>
              <h2 style={{ ...h2, marginBottom: 8 }}>Business outcome</h2>
              <p style={{ fontSize: 13, lineHeight: 1.55, margin: 0 }}>
                Goal: {c.goal?.type === "tenant_activity" ? "a new order, booking or job in their business" : "reaching the page it opens"} within {c.goal?.window_hours ?? 72} hours of opening.
                {" "}{k.converted} of {k.opened} people who opened it converted.
              </p>
              <button type="button" onClick={() => { setStageKey("converted"); setTrace(null) }} style={{ ...smallBtn(), marginTop: 10 }}>See who converted</button>
            </div>
            <div style={{ ...card, fontSize: 12, color: C.muted, lineHeight: 1.55 }}>
              Delivered means the browser confirmed it was shown. For iPhone it means Apple accepted it; confirming arrival on the phone needs an app update.
            </div>
          </aside>
        </div>
      </main>
    </div>
  )
}

export default function Page() {
  return <AdminMfaGate><CampaignPage /></AdminMfaGate>
}
