"use client"
// AI Control Center: admin + two-factor. Every KPI drills down to traces.
import { AdminMfaGate } from "@/lib/admin-mfa-gate"
import Link from "next/link"
import { usePathname } from "next/navigation"
import type { ReactNode } from "react"
import { C } from "@/components/ai/ui"

const NAV: [string, string][] = [
  ["/ai/overview", "Overview"], ["/ai/traces", "Traces"], ["/ai/models", "Models"], ["/ai/agents", "Agents"],
  ["/ai/rag", "RAG health"], ["/ai/tools", "Tools"], ["/ai/cost", "Cost"], ["/ai/evals", "Evals"],
  ["/ai/research", "Research"], ["/ai/knowledge", "Knowledge"], ["/ai/claims", "Claims"], ["/ai/sources", "Sources"],
  ["/ai/workflows", "Workflows"], ["/ai/reliability", "Reliability"], ["/ai/incidents", "Incidents"],
]

export default function AiLayout({ children }: { children: ReactNode }) {
  const path = usePathname()
  return (
    <AdminMfaGate>
      <div style={{ minHeight: "100vh", background: C.bg, color: C.text, fontFamily: "var(--font-geist-sans), system-ui, -apple-system, sans-serif" }}>
        <style>{`.ai-shell{display:grid;grid-template-columns:200px minmax(0,1fr)}@media(max-width:860px){.ai-shell{grid-template-columns:1fr}.ai-nav{position:static!important;display:flex!important;overflow-x:auto;gap:4px}}`}</style>
        <header style={{ borderBottom: `1px solid ${C.line}`, background: C.card, padding: "12px 20px", display: "flex", justifyContent: "space-between", alignItems: "center", gap: 12, flexWrap: "wrap" }}>
          <div style={{ fontWeight: 900, letterSpacing: -0.4 }}>AI Control Center</div>
          <div style={{ display: "flex", gap: 14, fontSize: 13 }}>
            <Link href="/dashboard" style={{ color: C.muted, textDecoration: "none" }}>Admin dashboard</Link>
            <Link href="/dashboard/ops" style={{ color: C.muted, textDecoration: "none" }}>Production health</Link>
            <Link href="/dashboard/notifications" style={{ color: C.muted, textDecoration: "none" }}>Notifications</Link>
          </div>
        </header>
        <div className="ai-shell">
          <nav className="ai-nav" style={{ position: "sticky", top: 0, alignSelf: "start", padding: "16px 10px", display: "grid", gap: 2 }}>
            {NAV.map(([href, label]) => {
              const on = path === href || (href !== "/ai/overview" && path.startsWith(href))
              return <Link key={href} href={href} style={{ padding: "7px 10px", borderRadius: 6, fontSize: 13, textDecoration: "none", whiteSpace: "nowrap",
                color: on ? C.text : C.muted, background: on ? C.soft : "transparent", fontWeight: on ? 700 : 500 }}>{label}</Link>
            })}
          </nav>
          <main style={{ padding: "20px 22px 60px", minWidth: 0 }}>{children}</main>
        </div>
      </div>
    </AdminMfaGate>
  )
}
