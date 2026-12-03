"use client"
// Visual kit for generated business operating systems (dark, accent from the blueprint).
import Link from "next/link"
import type { CSSProperties, ReactNode } from "react"
import {
  Briefcase, Calendar, Clipboard, Droplet, Wrench, Home, User, Users, Truck, Map, DollarSign, FileText, Receipt, FlaskConical,
  Thermometer, PawPrint, Sparkles, Leaf, Hammer, Camera, Package, Star, Clock, Tag, Heart, Zap, Shield, Gauge, List, Route,
  Phone, Brain, MessageSquare, Megaphone, BarChart2, Gift, RotateCcw, LayoutDashboard, Settings2, type LucideIcon,
} from "lucide-react"
import type { Tone } from "@/lib/os/types"

export const T = { bg: "#09090b", panel: "#0f0f12", card: "#131317", line: "#232329", soft: "#1b1b20", text: "#f4f4f5", muted: "#a1a1aa",
  faint: "#71717a", green: "#22c55e", red: "#ef4444", amber: "#f59e0b", blue: "#3b82f6" }

const ICONS: Record<string, LucideIcon> = {
  briefcase: Briefcase, calendar: Calendar, clipboard: Clipboard, droplet: Droplet, wrench: Wrench, home: Home, user: User, users: Users,
  truck: Truck, map: Map, dollar: DollarSign, file: FileText, receipt: Receipt, beaker: FlaskConical, thermometer: Thermometer, paw: PawPrint,
  sparkles: Sparkles, leaf: Leaf, hammer: Hammer, camera: Camera, package: Package, star: Star, clock: Clock, tag: Tag, heart: Heart,
  zap: Zap, shield: Shield, gauge: Gauge, list: List, route: Route,
  "feature:calls": Phone, "feature:brain": Brain, "feature:sms": MessageSquare, "feature:marketing": Megaphone, "feature:reviews": Star,
  "feature:loyalty": Gift, "feature:retention": RotateCcw, "feature:staff": Users, "feature:expenses": Receipt, "feature:analytics": BarChart2,
  home_page: LayoutDashboard, automations: Settings2,
}
export function Icon({ name, size = 16, color }: { name?: string; size?: number; color?: string }) {
  const I = ICONS[name ?? "list"] ?? List
  return <I size={size} color={color} />
}

export const TONES: Record<Tone, [string, string]> = {
  neutral: ["#27272a", "#d4d4d8"], info: ["#172554", "#93c5fd"], success: ["#052e16", "#86efac"], warning: ["#422006", "#fcd34d"], danger: ["#450a0a", "#fca5a5"],
}
export function Pill({ tone = "neutral", children, title }: { tone?: Tone; children: ReactNode; title?: string }) {
  const [bg, fg] = TONES[tone]
  return <span title={title} style={{ background: bg, color: fg, borderRadius: 999, padding: "2px 9px", fontSize: 11.5, fontWeight: 700, whiteSpace: "nowrap" }}>{children}</span>
}

export function Card({ title, right, children, pad = 18, style }: { title?: ReactNode; right?: ReactNode; children: ReactNode; pad?: number; style?: CSSProperties }) {
  return (
    <section style={{ background: T.card, border: `1px solid ${T.line}`, borderRadius: 14, padding: pad, minWidth: 0, ...style }}>
      {(title || right) && <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: 12, gap: 8 }}>
        <div style={{ fontWeight: 700, fontSize: 15 }}>{title}</div>{right}</div>}
      {children}
    </section>
  )
}

export function Kpi({ value, label, why, href, accent }: { value: ReactNode; label: string; why?: string; href?: string; accent: string }) {
  const inner = (
    <div style={{ background: T.card, border: `1px solid ${T.line}`, borderRadius: 14, padding: "16px 18px", height: "100%" }}>
      <div style={{ fontSize: 28, fontWeight: 800, lineHeight: 1.1 }}>{value}</div>
      <div style={{ fontSize: 13.5, color: T.muted, marginTop: 4 }}>{label}</div>
      {why && <div style={{ fontSize: 12, color: accent, marginTop: 8 }}>Why: {why.replace(/^why:\s*/i, "")}</div>}
    </div>
  )
  return href ? <Link href={href} style={{ textDecoration: "none", color: "inherit" }}>{inner}</Link> : inner
}

export function Grid({ min = 200, gap = 14, children }: { min?: number; gap?: number; children: ReactNode }) {
  return <div style={{ display: "grid", gridTemplateColumns: `repeat(auto-fit,minmax(min(100%,${min}px),1fr))`, gap }}>{children}</div>
}

export function Button({ children, onClick, kind = "primary", accent, disabled, type = "button", small }: {
  children: ReactNode; onClick?: () => void; kind?: "primary" | "ghost" | "danger"; accent: string; disabled?: boolean; type?: "button" | "submit"; small?: boolean
}) {
  const s: CSSProperties = kind === "primary" ? { background: accent, color: "#fff", border: "none" }
    : kind === "danger" ? { background: "transparent", color: T.red, border: `1px solid #7f1d1d` }
    : { background: "transparent", color: T.text, border: `1px solid ${T.line}` }
  return <button type={type} onClick={onClick} disabled={disabled}
    style={{ ...s, borderRadius: 10, padding: small ? "6px 11px" : "9px 15px", fontSize: small ? 12.5 : 13.5, fontWeight: 700, cursor: disabled ? "default" : "pointer", opacity: disabled ? 0.55 : 1, whiteSpace: "nowrap" }}>
    {children}</button>
}

export const inputStyle: CSSProperties = { width: "100%", background: T.soft, border: `1px solid ${T.line}`, borderRadius: 10, color: T.text,
  padding: "10px 12px", fontSize: 14, outline: "none", boxSizing: "border-box" }

export function Empty({ title, hint, action }: { title: string; hint?: string; action?: ReactNode }) {
  return (
    <div style={{ textAlign: "center", padding: "36px 16px", color: T.muted }}>
      <div style={{ fontWeight: 700, color: T.text, marginBottom: 4 }}>{title}</div>
      {hint && <div style={{ fontSize: 13, marginBottom: action ? 14 : 0 }}>{hint}</div>}
      {action}
    </div>
  )
}

export function PageHeader({ title, sub, right }: { title: string; sub?: ReactNode; right?: ReactNode }) {
  return (
    <div style={{ display: "flex", justifyContent: "space-between", alignItems: "flex-end", gap: 12, flexWrap: "wrap", marginBottom: 18 }}>
      <div><h1 style={{ fontSize: 26, fontWeight: 800, margin: 0 }}>{title}</h1>{sub && <div style={{ color: T.muted, fontSize: 14, marginTop: 4 }}>{sub}</div>}</div>
      {right}
    </div>
  )
}

export const money = (v: unknown) => typeof v === "number" ? v.toLocaleString("en-US", { style: "currency", currency: "USD", maximumFractionDigits: v % 1 ? 2 : 0 }) : ""
export function fmtDate(v: unknown): string {
  if (typeof v !== "string" || !v) return ""
  const d = new Date(v.length === 10 ? v + "T12:00:00" : v)
  if (isNaN(d.getTime())) return v
  return v.length === 10 ? d.toLocaleDateString("en-US", { weekday: "short", month: "short", day: "numeric" })
    : d.toLocaleString("en-US", { weekday: "short", month: "short", day: "numeric", hour: "numeric", minute: "2-digit" })
}
export function fmtTime(v: unknown): string {
  if (typeof v !== "string" || !/^\d{2}:\d{2}/.test(v)) return ""
  const [h, m] = v.split(":").map(Number)
  return `${((h + 11) % 12) + 1}:${String(m).padStart(2, "0")} ${h < 12 ? "AM" : "PM"}`
}
