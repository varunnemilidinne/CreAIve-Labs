"use client"
// Shell for generated business operating systems: navigation, brand and open questions all come from the blueprint.
import { useEffect, useState, type ReactNode } from "react"
import Link from "next/link"
import { usePathname, useRouter } from "next/navigation"
import { LogOut, Menu, X } from "lucide-react"
import DeleteAccountLink from "@/components/DeleteAccountLink"
import { supabase } from "@/lib/supabase"
import { FEATURE_LABELS } from "@/lib/os/types"
import { OSProvider, useOS } from "@/components/os/context"
import { Icon, T } from "@/components/os/kit"
import SetupPending from "@/components/os/setup-pending"

// Shared feature pages (marketing, texts, team) read these variables.
const SHARED_VARS = { "--c-bg": "#09090b", "--c-surface": "#0f0f12", "--c-raised": "#131317", "--c-subtle": "#1b1b20", "--c-border": "#232329",
  "--c-text": "#f4f4f5", "--c-muted": "#a1a1aa", "--c-dim": "#71717a", "--c-faint": "#3f3f46" } as React.CSSProperties

export default function OSLayout({ children }: { children: ReactNode }) {
  return (
    <div style={{ minHeight: "100vh", background: T.bg, color: T.text, fontFamily: "-apple-system, BlinkMacSystemFont, 'Inter', system-ui, sans-serif", ...SHARED_VARS }}>
      <OSProvider fallback={(status, message) =>
        status === "pending" ? <SetupPending /> : status === "error" ? <div style={{ padding: 40, color: T.muted }}>Could not load your dashboard: {message}</div>
          : <div style={{ padding: 40, color: T.muted }}>Loading your dashboard...</div>}>
        <Shell>{children}</Shell>
      </OSProvider>
    </div>
  )
}

function Shell({ children }: { children: ReactNode }) {
  const os = useOS()
  const pathname = usePathname()
  const router = useRouter()
  const [open, setOpen] = useState(false)
  const [email, setEmail] = useState("")
  const [mobile, setMobile] = useState(false)
  useEffect(() => { supabase.auth.getUser().then(({ data }) => setEmail(data.user?.email ?? "")) }, [])
  useEffect(() => { const f = () => setMobile(window.innerWidth < 860); f(); window.addEventListener("resize", f); return () => window.removeEventListener("resize", f) }, [])

  const questions = (os.bp.unknowns ?? []).filter((u) => u.required_action === "OWNER_CONFIRMATION")
  const item = (id: string) => {
    if (id.startsWith("feature:")) {
      const f = id.slice(8)
      return { href: `/dashboard/os/f/${f}`, label: FEATURE_LABELS[f] ?? f, icon: id }
    }
    const p = os.page(id)!
    return { href: `/dashboard/os/p/${p.id}`, label: p.label, icon: os.entity(p.entity).icon ?? "list" }
  }
  const active = (href: string) => href === "/dashboard/os" ? pathname === href : pathname.startsWith(href)
  async function signOut() { await supabase.auth.signOut(); router.push("/login") }

  const nav = (
    <nav aria-label="Main" style={{ padding: "8px 10px", flex: 1, overflowY: "auto" }}>
      <NavLink href="/dashboard/os" label="Today" icon="home_page" active={active("/dashboard/os")} accent={os.accent} />
      {os.bp.nav.map((g) => (
        <div key={g.label} style={{ marginTop: 16 }}>
          <div style={{ fontSize: 11, letterSpacing: 1, textTransform: "uppercase", color: T.faint, fontWeight: 700, padding: "0 10px 6px" }}>{g.label}</div>
          {g.items.map((id) => { const it = item(id); return <NavLink key={id} {...it} active={active(it.href)} accent={os.accent} /> })}
        </div>
      ))}
      {os.me.isOwner && (
        <div style={{ marginTop: 16 }}>
          <div style={{ fontSize: 11, letterSpacing: 1, textTransform: "uppercase", color: T.faint, fontWeight: 700, padding: "0 10px 6px" }}>Setup</div>
          <NavLink href="/dashboard/os/automations" label="Automations" icon="automations" active={active("/dashboard/os/automations")} accent={os.accent}
            badge={os.pendingApprovals ? String(os.pendingApprovals) : undefined} />
          <NavLink href="/dashboard/os/setup" label="Your setup" icon="clipboard" active={active("/dashboard/os/setup")} accent={os.accent}
            badge={questions.length ? String(questions.length) : undefined} />
        </div>
      )}
    </nav>
  )
  const brand = (
    <div style={{ display: "flex", alignItems: "center", gap: 10 }}>
      <div style={{ width: 36, height: 36, borderRadius: 10, background: os.accent, display: "flex", alignItems: "center", justifyContent: "center" }}>
        <Icon name={os.bp.brand.icon} size={19} color="#fff" /></div>
      <div style={{ minWidth: 0 }}>
        <div style={{ fontWeight: 800, fontSize: 15, whiteSpace: "nowrap", overflow: "hidden", textOverflow: "ellipsis" }}>{os.tenant.name || os.bp.brand.name}</div>
        <div style={{ fontSize: 12, color: T.muted }}>{os.bp.trade_label}</div>
      </div>
    </div>
  )
  const footer = (
    <div style={{ padding: "12px 16px calc(env(safe-area-inset-bottom) + 14px)", borderTop: `1px solid ${T.line}` }}>
      <div style={{ fontSize: 11.5, color: T.faint, marginBottom: 8, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>{email}</div>
      <button onClick={signOut} style={{ display: "flex", alignItems: "center", gap: 8, background: "none", border: "none", color: T.muted, fontSize: 13, cursor: "pointer", padding: 0 }}>
        <LogOut size={14} /> Sign out</button>
      <DeleteAccountLink />
    </div>
  )
  const banner = os.me.isOwner && questions.length > 0 && !pathname.startsWith("/dashboard/os/setup") && (
    <div style={{ display: "flex", gap: 14, alignItems: "center", justifyContent: "space-between", flexWrap: "wrap", border: "1px solid #78350f",
      background: "rgba(245,158,11,0.08)", borderRadius: 14, padding: "14px 18px", marginBottom: 22 }}>
      <div style={{ fontSize: 14 }}><b style={{ color: "#fcd34d" }}>{questions.length} {questions.length === 1 ? "thing needs" : "things need"} your answer:</b>{" "}
        <span style={{ color: T.muted }}>{questions.slice(0, 3).map((q) => q.field.replace(/_/g, " ")).join(", ")}{questions.length > 3 ? "..." : ""}</span></div>
      <Link href="/dashboard/os/setup" style={{ background: os.accent, color: "#fff", borderRadius: 10, padding: "9px 15px", fontWeight: 700, fontSize: 13.5, textDecoration: "none" }}>Answer now</Link>
    </div>
  )

  if (mobile) return (
    <div>
      <header style={{ position: "sticky", top: 0, zIndex: 40, background: T.panel, borderBottom: `1px solid ${T.line}`, display: "flex", justifyContent: "space-between",
        alignItems: "center", padding: "calc(env(safe-area-inset-top) + 10px) 16px 10px" }}>
        {brand}
        <button aria-label="Menu" onClick={() => setOpen((o) => !o)} style={{ background: "none", border: "none", color: T.text }}>{open ? <X size={22} /> : <Menu size={22} />}</button>
      </header>
      {open && <div onClick={(e) => { if ((e.target as HTMLElement).closest("a")) setOpen(false) }} style={{ position: "fixed", inset: 0, top: 60, zIndex: 39, background: T.panel, display: "flex", flexDirection: "column" }}>{nav}{footer}</div>}
      <main style={{ padding: "18px 16px 40px" }}>{banner}{children}</main>
    </div>
  )
  return (
    <div style={{ display: "flex", minHeight: "100vh" }}>
      <aside style={{ width: 250, flexShrink: 0, background: T.panel, borderRight: `1px solid ${T.line}`, display: "flex", flexDirection: "column",
        position: "sticky", top: 0, height: "100vh", paddingTop: "calc(env(safe-area-inset-top) + 18px)" }}>
        <div style={{ padding: "0 18px 16px", borderBottom: `1px solid ${T.line}` }}>{brand}</div>
        {nav}{footer}
      </aside>
      <main style={{ flex: 1, minWidth: 0, padding: "28px 34px 60px", maxWidth: 1320 }}>{banner}{children}</main>
    </div>
  )
}

function NavLink({ href, label, icon, active, accent, badge }: { href: string; label: string; icon: string; active: boolean; accent: string; badge?: string }) {
  return (
    <Link href={href} style={{ display: "flex", alignItems: "center", gap: 10, padding: "9px 10px", borderRadius: 10, textDecoration: "none", marginBottom: 2,
      background: active ? `${accent}22` : "transparent", color: active ? T.text : T.muted, fontWeight: active ? 700 : 500, fontSize: 14 }}>
      <Icon name={icon} size={16} color={active ? accent : undefined} /><span style={{ flex: 1 }}>{label}</span>
      {badge && <span style={{ background: "#78350f", color: "#fcd34d", borderRadius: 999, fontSize: 11, padding: "1px 7px", fontWeight: 700 }}>{badge}</span>}
    </Link>
  )
}
