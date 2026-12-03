"use client"
// Hand-rolled SVG charts for the AI Control Center (no charting dependency).
import Link from "next/link"
import { useEffect, useRef, useState, type ReactNode } from "react"

// Draw at the container's real pixel width so text is never scaled up or down.
function useWidth(fallback = 640): [React.RefObject<HTMLDivElement | null>, number] {
  const ref = useRef<HTMLDivElement | null>(null)
  const [w, setW] = useState(fallback)
  useEffect(() => {
    if (!ref.current) return
    const ro = new ResizeObserver((e) => setW(Math.max(240, Math.floor(e[0].contentRect.width))))
    ro.observe(ref.current)
    return () => ro.disconnect()
  }, [])
  return [ref, w]
}
import { C } from "./ui"

const PALETTE = ["#0969da", "#1a7f37", "#8250df", "#bf8700", "#cf222e", "#1b7c83", "#6e7781"]

export function LineChart({ series, height = 180, format = (v: number) => String(Math.round(v)), xLabel }: {
  series: { name: string; points: { x: string; y: number }[]; color?: string }[]
  height?: number; format?: (v: number) => string; xLabel?: (x: string) => string
}) {
  const [hover, setHover] = useState<number | null>(null)
  const [box, W] = useWidth()
  const xs = series[0]?.points.map((p) => p.x) ?? []
  const max = Math.max(1e-9, ...series.flatMap((s) => s.points.map((p) => p.y)))
  const H = height, P = { l: 52, r: 12, t: 10, b: 22 }
  const x = (i: number) => P.l + (xs.length <= 1 ? 0 : (i / (xs.length - 1)) * (W - P.l - P.r))
  const y = (v: number) => H - P.b - (v / max) * (H - P.t - P.b)
  if (!xs.length) return <p style={{ color: C.muted, fontSize: 13 }}>No data in this window.</p>
  return (
    <div ref={box} style={{ position: "relative" }}>
      <svg viewBox={`0 0 ${W} ${H}`} width={W} height={H} onMouseLeave={() => setHover(null)}
        onMouseMove={(e) => { const r = (e.currentTarget as SVGSVGElement).getBoundingClientRect(); const px = ((e.clientX - r.left) / r.width) * W
          setHover(Math.max(0, Math.min(xs.length - 1, Math.round(((px - P.l) / (W - P.l - P.r)) * (xs.length - 1))))) }}>
        {[0, 0.5, 1].map((f) => <g key={f}><line x1={P.l} x2={W - P.r} y1={y(max * f)} y2={y(max * f)} stroke={C.soft} />
          <text x={P.l - 6} y={y(max * f) + 4} fontSize="10" textAnchor="end" fill={C.faint}>{format(max * f)}</text></g>)}
        {series.map((s, si) => <polyline key={s.name} fill="none" strokeWidth={2} stroke={s.color ?? PALETTE[si % PALETTE.length]}
          points={s.points.map((p, i) => `${x(i)},${y(p.y)}`).join(" ")} />)}
        {[0, Math.floor((xs.length - 1) / 2), xs.length - 1].filter((v, i, a) => a.indexOf(v) === i).map((i) =>
          <text key={i} x={x(i)} y={H - 6} fontSize="10" textAnchor="middle" fill={C.faint}>{xLabel ? xLabel(xs[i]) : xs[i]}</text>)}
        {hover != null && <line x1={x(hover)} x2={x(hover)} y1={P.t} y2={H - P.b} stroke={C.line} />}
      </svg>
      <div style={{ display: "flex", gap: 12, flexWrap: "wrap", fontSize: 12, color: C.muted }}>
        {series.map((s, si) => <span key={s.name}><span style={{ display: "inline-block", width: 10, height: 3, background: s.color ?? PALETTE[si % PALETTE.length], marginRight: 5, verticalAlign: "middle" }} />
          {s.name}{hover != null ? `: ${format(s.points[hover]?.y ?? 0)}` : ""}</span>)}
        {hover != null && <span style={{ marginLeft: "auto" }}>{xLabel ? xLabel(xs[hover]) : xs[hover]}</span>}
      </div>
    </div>
  )
}

export function BarList({ rows, format = (v: number) => String(v), hrefFor, color = C.blue }: {
  rows: { label: string; value: number; sub?: string }[]; format?: (v: number) => string; hrefFor?: (label: string) => string; color?: string
}) {
  const max = Math.max(1e-9, ...rows.map((r) => r.value))
  if (!rows.length) return <p style={{ color: C.muted, fontSize: 13 }}>No data in this window.</p>
  return (
    <div style={{ display: "grid", gap: 6 }}>
      {rows.map((r) => {
        const bar = (
          <div style={{ display: "grid", gridTemplateColumns: "minmax(0,1.4fr) minmax(0,2fr) auto", gap: 8, alignItems: "center", fontSize: 12.5 }}>
            <span style={{ overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }} title={r.label}>{r.label}</span>
            <span style={{ background: C.soft, borderRadius: 4, height: 10, overflow: "hidden" }}><span style={{ display: "block", height: "100%", width: `${(r.value / max) * 100}%`, background: color }} /></span>
            <span style={{ color: C.muted, whiteSpace: "nowrap" }}>{format(r.value)}{r.sub ? ` · ${r.sub}` : ""}</span>
          </div>)
        return hrefFor ? <Link key={r.label} href={hrefFor(r.label)} style={{ color: "inherit", textDecoration: "none" }}>{bar}</Link> : <div key={r.label}>{bar}</div>
      })}
    </div>
  )
}

export function Histogram({ buckets, format = (le: number | null) => (le == null ? "more" : `≤${le}ms`) }: {
  buckets: { le: number | null; count: number }[]; format?: (le: number | null) => string
}) {
  const max = Math.max(1, ...buckets.map((b) => b.count))
  return (
    <div style={{ display: "flex", alignItems: "flex-end", gap: 4, height: 120 }}>
      {buckets.map((b, i) => (
        <div key={i} style={{ flex: 1, display: "flex", flexDirection: "column", alignItems: "center", gap: 4 }} title={`${b.count}`}>
          <span style={{ fontSize: 10, color: C.muted }}>{b.count || ""}</span>
          <div style={{ width: "100%", height: `${(b.count / max) * 80}px`, background: C.purple, borderRadius: 3, minHeight: b.count ? 2 : 0 }} />
          <span style={{ fontSize: 9.5, color: C.faint, whiteSpace: "nowrap" }}>{format(b.le)}</span>
        </div>
      ))}
    </div>
  )
}

export function Sparkline({ values, width = 90, height = 24, color = C.blue }: { values: number[]; width?: number; height?: number; color?: string }) {
  if (values.length < 2) return null
  const max = Math.max(1e-9, ...values)
  return <svg width={width} height={height}><polyline fill="none" stroke={color} strokeWidth={1.5}
    points={values.map((v, i) => `${(i / (values.length - 1)) * width},${height - 2 - (v / max) * (height - 4)}`).join(" ")} /></svg>
}

export function Funnel({ stages }: { stages: { label: string; value: number; href?: string }[] }) {
  const top = Math.max(1, stages[0]?.value ?? 1)
  return (
    <div style={{ display: "grid", gap: 6 }}>
      {stages.map((s, i) => {
        const prev = i ? stages[i - 1].value : null
        const row = (
          <div style={{ display: "flex", alignItems: "center", gap: 10, fontSize: 12.5 }}>
            <div style={{ width: `${Math.max(8, (s.value / top) * 100)}%`, background: PALETTE[i % PALETTE.length], color: "#fff", borderRadius: 4, padding: "5px 8px", whiteSpace: "nowrap", overflow: "hidden" }}>{s.label}: {s.value}</div>
            {prev != null && prev > 0 && <span style={{ color: C.faint, whiteSpace: "nowrap" }}>{((s.value / prev) * 100).toFixed(0)}% of previous</span>}
          </div>)
        return s.href ? <Link key={s.label} href={s.href} style={{ textDecoration: "none" }}>{row}</Link> : <div key={s.label}>{row}</div>
      })}
    </div>
  )
}

export type SpanRow = { span_id: string; parent_span_id: string | null; name: string; kind: string; started_at: string; duration_ms: number; status: string; attributes: any; input: any; output: any }
const KIND_COLOR: Record<string, string> = { request: "#6e7781", router: "#1b7c83", context: "#8250df", retrieval: "#0969da", model: "#bf8700",
  tool: "#1a7f37", validator: "#cf222e", agent: "#953800", workflow: "#57606a", browser: "#0550ae", db: "#6639ba", cache: "#1b7c83" }

export function Waterfall({ spans, onSelect, selected }: { spans: SpanRow[]; onSelect: (s: SpanRow) => void; selected?: string }) {
  if (!spans.length) return <p style={{ color: C.muted, fontSize: 13 }}>No spans recorded.</p>
  const t0 = Math.min(...spans.map((s) => Date.parse(s.started_at)))
  const t1 = Math.max(...spans.map((s) => Date.parse(s.started_at) + s.duration_ms))
  const total = Math.max(1, t1 - t0)
  const depth = (s: SpanRow): number => { let d = 0, p = s.parent_span_id; const byId = new Map(spans.map((x) => [x.span_id, x]))
    while (p && byId.has(p) && d < 12) { d++; p = byId.get(p)!.parent_span_id } return d }
  return (
    <div style={{ display: "grid", gap: 3 }}>
      {spans.map((s) => {
        const left = ((Date.parse(s.started_at) - t0) / total) * 100
        const width = Math.max(0.6, (s.duration_ms / total) * 100)
        return (
          <button key={s.span_id} onClick={() => onSelect(s)} style={{ all: "unset", cursor: "pointer", display: "grid", gridTemplateColumns: "minmax(0,1fr) minmax(0,2fr) 64px", gap: 8,
            alignItems: "center", fontSize: 12, padding: "3px 4px", borderRadius: 4, background: selected === s.span_id ? "#ddf4ff" : "transparent" }}>
            <span style={{ paddingLeft: depth(s) * 12, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap", color: s.status === "error" ? C.red : C.text }} title={s.name}>
              <span style={{ display: "inline-block", width: 8, height: 8, borderRadius: 2, background: KIND_COLOR[s.kind] ?? C.faint, marginRight: 6 }} />{s.name}</span>
            <span style={{ position: "relative", height: 12, background: C.soft, borderRadius: 3 }}>
              <span style={{ position: "absolute", left: `${left}%`, width: `${width}%`, top: 0, bottom: 0, borderRadius: 3, background: s.status === "error" ? C.red : KIND_COLOR[s.kind] ?? C.faint }} /></span>
            <span style={{ color: C.muted, textAlign: "right" }}>{s.duration_ms >= 1000 ? `${(s.duration_ms / 1000).toFixed(2)}s` : `${Math.round(s.duration_ms)}ms`}</span>
          </button>)
      })}
    </div>
  )
}

export function StepGraph({ steps, active }: { steps: { name: string; status: string; ms?: number | null }[]; active?: string | null }) {
  const color = (s: string) => s === "succeeded" || s === "skipped" ? C.green : s === "failed" ? C.red : s === "waiting" || s === "running" ? C.amber : C.faint
  return (
    <div style={{ display: "flex", flexWrap: "wrap", alignItems: "center", gap: 6 }}>
      {steps.map((s, i) => (
        <div key={s.name} style={{ display: "flex", alignItems: "center", gap: 6 }}>
          <div style={{ border: `2px solid ${color(s.status)}`, borderRadius: 8, padding: "6px 9px", fontSize: 12, background: s.name === active ? "#fff8c5" : C.card }}>
            <div style={{ fontWeight: 700 }}>{s.name.replace(/_/g, " ")}</div>
            <div style={{ color: C.muted, fontSize: 11 }}>{s.status}{s.ms != null ? ` · ${s.ms >= 1000 ? (s.ms / 1000).toFixed(1) + "s" : s.ms + "ms"}` : ""}</div>
          </div>
          {i < steps.length - 1 && <span style={{ color: C.faint }}>→</span>}
        </div>
      ))}
    </div>
  )
}

export function Sankey({ links }: { links: { from: string; to: string; value: number }[] }) {
  // Two-column flow (e.g. intent -> model): band thickness = request share.
  const [box, W] = useWidth()
  const left = [...new Set(links.map((l) => l.from))], right = [...new Set(links.map((l) => l.to))]
  const total = Math.max(1, links.reduce((a, l) => a + l.value, 0))
  const H = Math.max(120, Math.max(left.length, right.length) * 34), gap = 6
  const xl = Math.min(220, W * 0.3), xr = W - Math.min(240, W * 0.32)
  const pos = (names: string[], side: "from" | "to") => { let y = 4; const m = new Map<string, { y: number; h: number }>()
    for (const n of names) { const v = links.filter((l) => l[side] === n).reduce((a, l) => a + l.value, 0); const h = Math.max(4, (v / total) * (H - gap * names.length - 8)); m.set(n, { y, h }); y += h + gap } return m }
  const L = pos(left, "from"), R = pos(right, "to")
  const offL = new Map<string, number>(), offR = new Map<string, number>()
  const node = (x: number, n: string, p: { y: number; h: number }, anchor: "start" | "end") =>
    <g key={`${x}${n}`}><rect x={x} y={p.y} width={10} height={p.h} fill={C.text} rx={2} />
      <text x={anchor === "start" ? x + 14 : x - 4} y={p.y + p.h / 2 + 4} fontSize="11" textAnchor={anchor} fill={C.text}>{n}</text></g>
  if (!links.length) return <p style={{ color: C.muted, fontSize: 13 }}>No data in this window.</p>
  return (
    <div ref={box}>
    <svg viewBox={`0 0 ${W} ${H}`} width={W} height={H}>
      {links.map((l, i) => { const a = L.get(l.from)!, b = R.get(l.to)!; const h = Math.max(1.5, (l.value / total) * (H - gap * Math.max(left.length, right.length) - 8))
        const ya = a.y + (offL.get(l.from) ?? 0), yb = b.y + (offR.get(l.to) ?? 0); offL.set(l.from, (offL.get(l.from) ?? 0) + h); offR.set(l.to, (offR.get(l.to) ?? 0) + h)
        return <path key={i} d={`M${xl + 10},${ya + h / 2} C${(xl + xr) / 2},${ya + h / 2} ${(xl + xr) / 2},${yb + h / 2} ${xr},${yb + h / 2}`} stroke={PALETTE[i % PALETTE.length]} strokeOpacity={0.35} strokeWidth={h} fill="none"><title>{`${l.from} → ${l.to}: ${l.value}`}</title></path> })}
      {left.map((n) => node(xl, n, L.get(n)!, "end"))}{right.map((n) => node(xr, n, R.get(n)!, "start"))}
    </svg>
    </div>
  )
}

export function Legend({ items }: { items: [string, string][] }): ReactNode {
  return <div style={{ display: "flex", gap: 10, flexWrap: "wrap", fontSize: 11.5, color: C.muted }}>{items.map(([k, c]) =>
    <span key={k}><span style={{ display: "inline-block", width: 8, height: 8, borderRadius: 2, background: c, marginRight: 4 }} />{k}</span>)}</div>
}
export const SPAN_LEGEND: [string, string][] = Object.entries(KIND_COLOR)
