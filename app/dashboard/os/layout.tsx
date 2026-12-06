"use client"
// Shell for generated business operating systems: navigation, brand and open questions all come from the blueprint.
import { useEffect, useState, type ReactNode } from "react"
import Link from "next/link"
import { usePathname, useRouter } from "next/navigation"
import AppShell, { type ShellNavGroup, type ShellNavItem } from "@/components/shell/AppShell"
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
          : <AppShell ready={false} brand={{ name: "" }} accent="#8e8e93" nav={[]} onSignOut={() => {}}>{null}</AppShell>}>
        <Shell>{children}</Shell>
      </OSProvider>
    </div>
  )
}

function Shell({ children }: { children: ReactNode }) {
  const os = useOS()
  const pathname = usePathname()
  const router = useRouter()
  const [email, setEmail] = useState("")
  useEffect(() => { supabase.auth.getUser().then(({ data }) => setEmail(data.user?.email ?? "")) }, [])

  const questions = (os.bp.unknowns ?? []).filter((u) => u.required_action === "OWNER_CONFIRMATION")
  const item = (id: string): ShellNavItem => {
    if (id.startsWith("feature:")) {
      const f = id.slice(8)
      return { href: `/dashboard/os/f/${f}`, label: FEATURE_LABELS[f] ?? f, Icon: iconOf(id) }
    }
    const p = os.page(id)!
    return { href: `/dashboard/os/p/${p.id}`, label: p.label, Icon: iconOf(os.entity(p.entity).icon ?? "list") }
  }
  const nav: ShellNavGroup[] = [
    { items: [{ href: "/dashboard/os", label: "Today", Icon: iconOf("home_page"), exact: true }] },
    ...os.bp.nav.map((g) => ({ label: g.label, items: g.items.filter((id) => id.startsWith("feature:") || os.page(id)).map(item) })),
    // Shared features the generated plan left out of its menu; the standard menu files them in the right section.
    { items: os.bp.features.filter((f) => !os.bp.nav.some((g) => g.items.includes(`feature:${f}`))).map((f) => item(`feature:${f}`)) },
    ...(os.me.isOwner ? [{ label: "Setup", items: [
      { href: "/dashboard/os/automations", label: "Automations", Icon: iconOf("automations"), badge: os.pendingApprovals ? String(os.pendingApprovals) : undefined },
      { href: "/dashboard/os/setup", label: "Your setup", Icon: iconOf("clipboard"), badge: questions.length ? String(questions.length) : undefined },
    ] }] : []),
  ]
  async function signOut() { await supabase.auth.signOut(); router.push("/login") }

  const banner = os.me.isOwner && questions.length > 0 && !pathname.startsWith("/dashboard/os/setup") && (
    <div style={{ display: "flex", gap: 14, alignItems: "center", justifyContent: "space-between", flexWrap: "wrap", margin: "12px 16px 0",
      border: "1px solid rgba(255,159,10,0.35)", background: "rgba(255,159,10,0.10)", borderRadius: 18, padding: "12px 18px" }}>
      <div style={{ fontSize: 14 }}><b style={{ color: "#ffb340" }}>{questions.length} {questions.length === 1 ? "thing needs" : "things need"} your answer:</b>{" "}
        <span style={{ color: T.muted }}>{questions.slice(0, 3).map((q) => q.field.replace(/_/g, " ")).join(", ")}{questions.length > 3 ? "..." : ""}</span></div>
      <Link href="/dashboard/os/setup" style={{ background: os.accent, color: "#fff", borderRadius: 999, padding: "8px 16px", fontWeight: 600, fontSize: 13.5, textDecoration: "none" }}>Answer now</Link>
    </div>
  )

  return (
    <AppShell ready brand={{ name: os.tenant.name || os.bp.brand.name, subtitle: os.bp.trade_label, mark: <Icon name={os.bp.brand.icon} size={17} color="#fff" /> }}
      accent={os.accent} nav={nav} email={email} onSignOut={signOut} banner={banner || null} padContent>
      {children}
    </AppShell>
  )
}

const iconCache = new Map<string, React.ElementType>()
function iconOf(name: string): React.ElementType {
  let C = iconCache.get(name)
  if (!C) {
    const Named = ({ size, color }: { size?: number; color?: string }) => <Icon name={name} size={size} color={color} />
    Named.displayName = `OSIcon(${name})`
    C = Named
    iconCache.set(name, C)
  }
  return C
}
