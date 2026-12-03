"use client"
import Link from "next/link"
import type { ReactNode } from "react"

export const C = { bg: "#f6f8fa", card: "#ffffff", line: "#d0d7de", soft: "#eaeef2", text: "#1f2328", muted: "#57606a", faint: "#6e7781",
  blue: "#0969da", green: "#1a7f37", red: "#cf222e", amber: "#9a6700", purple: "#8250df" }

export function Card({ title, right, children, pad = 16 }: { title?: ReactNode; right?: ReactNode; children: ReactNode; pad?: number }) {
  return (
    <section style={{ background: C.card, border: `1px solid ${C.line}`, borderRadius: 10, padding: pad, minWidth: 0 }}>
      {(title || right) && <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: 10, gap: 8 }}>
        <div style={{ fontWeight: 800, fontSize: 14 }}>{title}</div>{right}</div>}
      {children}
    </section>
  )
}

export function Kpi({ label, value, sub, href, tone }: { label: string; value: ReactNode; sub?: ReactNode; href?: string; tone?: "good" | "bad" | "warn" }) {
  const color = tone === "bad" ? C.red : tone === "warn" ? C.amber : tone === "good" ? C.green : C.text
  const inner = (
    <div style={{ background: C.card, border: `1px solid ${C.line}`, borderRadius: 10, padding: "12px 14px", height: "100%", cursor: href ? "pointer" : "default" }}>
      <div style={{ fontSize: 22, fontWeight: 800, color, overflowWrap: "anywhere", lineHeight: 1.2 }}>{value}</div>
      <div style={{ fontSize: 12, color: C.muted, marginTop: 2 }}>{label}</div>
      {sub && <div style={{ fontSize: 11, color: C.faint, marginTop: 4 }}>{sub}</div>}
    </div>
  )
  return href ? <Link href={href} style={{ textDecoration: "none", color: "inherit" }} title="Click to drill down">{inner}</Link> : inner
}

export function Grid({ min = 160, children, gap = 12 }: { min?: number; children: ReactNode; gap?: number }) {
  return <div style={{ display: "grid", gridTemplateColumns: `repeat(auto-fit,minmax(min(100%,${min}px),1fr))`, gap }}>{children}</div>
}

export function Pill({ children, tone }: { children: ReactNode; tone?: "good" | "bad" | "warn" | "info" | "muted" }) {
  const map = { good: ["#dafbe1", C.green], bad: ["#ffebe9", C.red], warn: ["#fff8c5", C.amber], info: ["#ddf4ff", C.blue], muted: [C.soft, C.muted] }
  const [bg, fg] = map[tone ?? "muted"]
  return <span style={{ background: bg, color: fg, borderRadius: 20, padding: "2px 8px", fontSize: 11, fontWeight: 700, whiteSpace: "nowrap" }}>{children}</span>
}

export function statusTone(s?: string | null): "good" | "bad" | "warn" | "info" | "muted" {
  if (!s) return "muted"
  if (["success", "PASS", "succeeded", "passed", "ok", "VERIFIED", "OWNER_CONFIRMED", "verified", "published"].includes(s)) return "good"
  if (["error", "FAIL", "failed", "rejected", "CONFLICTED"].includes(s)) return "bad"
  if (["requires_review", "REQUIRES_REVIEW", "UNKNOWN", "unknown", "waiting", "INFERRED", "draft", "pending"].includes(s)) return "warn"
  return "info"
}

export function Table({ cols, rows, empty = "No data in this window." }: {
  cols: { key: string; label: string; render?: (r: any) => ReactNode; align?: "right" | "left"; width?: number; nowrap?: boolean }[]
  rows: any[]; empty?: string
}) {
  if (!rows?.length) return <p style={{ color: C.muted, fontSize: 13, margin: 0 }}>{empty}</p>
  return (
    <div style={{ overflowX: "auto" }}>
      <table style={{ width: "100%", borderCollapse: "collapse", fontSize: 13 }}>
        <thead><tr>{cols.map((c) => <th key={c.key} style={{ textAlign: c.align ?? "left", color: C.muted, fontWeight: 600, padding: "7px 8px", borderBottom: `1px solid ${C.line}`, whiteSpace: "nowrap", width: c.width }}>{c.label}</th>)}</tr></thead>
        <tbody>{rows.map((r, i) => <tr key={i}>{cols.map((c) => <td key={c.key} style={{ padding: "7px 8px", borderBottom: `1px solid ${C.soft}`, textAlign: c.align ?? "left", verticalAlign: "top",
          whiteSpace: c.nowrap || c.align === "right" ? "nowrap" : "normal" }}>{c.render ? c.render(r) : r[c.key] ?? "-"}</td>)}</tr>)}</tbody>
      </table>
    </div>
  )
}

export function WindowPicker({ value, onChange }: { value: string; onChange: (w: string) => void }) {
  return (
    <div style={{ display: "flex", gap: 4 }}>
      {["1h", "6h", "24h", "7d", "30d"].map((w) => (
        <button key={w} onClick={() => onChange(w)} style={{ border: `1px solid ${value === w ? C.text : C.line}`, background: value === w ? C.text : C.card,
          color: value === w ? "#fff" : C.text, borderRadius: 16, padding: "4px 10px", fontSize: 12, cursor: "pointer" }}>{w}</button>
      ))}
    </div>
  )
}

export function Loading({ error }: { error?: string }) {
  if (error) return <div style={{ background: "#ffebe9", border: "1px solid #ff818266", borderRadius: 10, padding: "12px 16px", color: C.red, fontSize: 13 }}>{error}</div>
  return <p style={{ color: C.muted, fontSize: 13 }}>Loading...</p>
}

export function A({ href, children }: { href: string; children: ReactNode }) {
  return <Link href={href} style={{ color: C.blue, textDecoration: "none" }}>{children}</Link>
}

export function Json({ value }: { value: unknown }) {
  return <pre style={{ background: C.bg, border: `1px solid ${C.soft}`, borderRadius: 8, padding: 10, fontSize: 11.5, overflow: "auto", maxHeight: 360, margin: 0, whiteSpace: "pre-wrap", wordBreak: "break-word" }}>{typeof value === "string" ? value : JSON.stringify(value, null, 2)}</pre>
}
