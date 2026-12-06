"use client"
// One shell for every business dashboard. Sizes are fixed per screen class and decided by CSS,
// so the first paint is already the right layout (no desktop-then-phone jump):
//   phone   < 768 px      top bar + bottom tab bar, full menu in a sheet
//   tablet  768-1023 px   64 px icon rail
//   desktop >= 1024 px    240 px sidebar
// Content is capped at 1200 px. Each dashboard passes only its brand, accent and menu.
import { useEffect, useState, type ReactNode } from "react"
import { standardMenu } from "@/lib/standard-menu"
import { AI_TEAM, helperOf, type HelperKey } from "@/lib/ai-team"
import Link from "next/link"
import { usePathname } from "next/navigation"
import { ChevronsUpDown, LogOut, Moon, MoreHorizontal, Sun, KeyRound, X, SlidersHorizontal } from "lucide-react"
import DeleteAccountLink from "@/components/DeleteAccountLink"
import { supabase } from "@/lib/supabase"
import { useIosApp } from "@/lib/native"

export type ShellNavItem = { href: string; label: string; Icon: React.ElementType; exact?: boolean; badge?: string }
export type ShellNavGroup = { label?: string; items: ShellNavItem[] }

export const SHELL_DARK: Record<string, string> = {
  "--c-bg": "#141416", "--c-surface": "#1c1c1e", "--c-raised": "#232326", "--c-subtle": "#2c2c2e", "--c-border": "#38383a",
  "--c-text": "#f5f5f7", "--c-muted": "#a1a1a6", "--c-dim": "#8e8e93", "--c-faint": "#48484a",
}
// Light: grey page behind white cards (Apple grouped style). Pages paint cards with --c-bg and borders with
// --c-raised, and use --c-dim / --c-faint for secondary text, so those must stay clearly visible on white.
export const SHELL_LIGHT: Record<string, string> = {
  "--cls-page": "#f2f2f7",
  "--c-bg": "#ffffff", "--c-surface": "#ffffff", "--c-raised": "#e3e3e8", "--c-subtle": "#d1d1d6", "--c-border": "#c7c7cc",
  "--c-text": "#1d1d1f", "--c-muted": "#3a3a3c", "--c-dim": "#48484a", "--c-faint": "#636366",
}

type Props = {
  /** false while the account (brand, colour, section flags) is loading: brand and menu show placeholders, never defaults. */
  ready: boolean
  brand: { name: string; subtitle?: string; mark?: ReactNode }
  accent: string
  nav: ShellNavGroup[]
  /** Reorder the menu into the standard sections (default). Off for non-business areas (admin, client portal). */
  standard?: boolean
  /** Up to 4 items for the phone tab bar; defaults to the first 4 menu items. */
  tabs?: ShellNavItem[]
  email?: string
  onSignOut: () => void
  /** Extra rows for the account menu (billing, etc). */
  accountExtras?: ReactNode
  /** Shown at the bottom of the sidebar above the account button. */
  footer?: ReactNode
  /** Shown above page content (trial, payment, setup notices). */
  banner?: ReactNode
  theme?: "dark" | "light"
  onToggleTheme?: () => void
  /** Pad the content area. Off for dashboards whose pages pad themselves. */
  /** Ignored: every page now gets the same shell padding. Kept so existing callers compile. */
  padContent?: boolean
  children: ReactNode
}

const CSS = `
.cls{display:flex;min-height:100vh;background:radial-gradient(1100px 700px at 0% 0%,color-mix(in srgb,var(--cls-accent) 16%,transparent),transparent 65%),radial-gradient(900px 600px at 100% 100%,color-mix(in srgb,var(--cls-accent) 8%,transparent),transparent 60%),var(--cls-page,var(--c-bg));background-attachment:fixed;color:var(--c-text);
  font-family:-apple-system,BlinkMacSystemFont,"SF Pro Text","Inter",system-ui,sans-serif;-webkit-font-smoothing:antialiased}
.cls-glass{background:color-mix(in srgb,var(--c-surface) 62%,transparent);backdrop-filter:saturate(180%) blur(28px);-webkit-backdrop-filter:saturate(180%) blur(28px);
  border:1px solid color-mix(in srgb,#fff 12%,transparent);box-shadow:inset 0 1px 0 color-mix(in srgb,#fff 10%,transparent),0 10px 40px rgba(0,0,0,.28)}
/* Fixed to the window, not sticky: sticky depends on which element scrolls and on the page's height, and
   on long pages it scrolled away. Fixed stays put whatever a page does; .cls-main leaves room for it. */
.cls-side{width:240px;flex-shrink:0;position:fixed;z-index:50;top:10px;left:10px;bottom:10px;margin:0;height:auto;box-sizing:border-box;display:flex;flex-direction:column;
  border-radius:24px;overflow:hidden;padding-top:env(safe-area-inset-top)}
.cls-brand{display:flex;align-items:center;gap:10px;padding:18px 16px 14px;min-height:30px}
.cls-mark{width:32px;height:32px;border-radius:10px;flex-shrink:0;display:flex;align-items:center;justify-content:center;color:#fff;font-weight:700;font-size:14px}
.cls-bname{font-weight:600;font-size:14px;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
.cls-bsub{font-size:11px;color:var(--c-muted);white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
.cls-nav{flex:1;overflow-y:auto;padding:4px 10px 10px}
.cls-gl{font-size:11px;font-weight:600;color:var(--c-muted);padding:10px 8px 4px}
.cls-item{display:flex;align-items:center;gap:10px;height:34px;padding:0 10px;border-radius:999px;text-decoration:none;font-size:13px;color:var(--c-text);margin-bottom:1px}
.cls-item:hover{background:var(--c-raised)}
.cls-item[aria-current=page]{color:#fff;font-weight:500}
.cls-item span.l{flex:1;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
.cls-badge{font-size:11px;font-weight:600;border-radius:999px;padding:0 6px;background:var(--c-subtle);color:var(--c-text)}
.cls-skel{height:34px;border-radius:999px;background:var(--c-raised);margin-bottom:4px;opacity:.6}
.cls-acct{border-top:1px solid color-mix(in srgb,#fff 8%,transparent);padding:10px;padding-bottom:calc(env(safe-area-inset-bottom) + 10px);position:relative}
.cls-acctbtn{width:100%;display:flex;align-items:center;gap:10px;padding:6px 8px;border:none;border-radius:999px;background:transparent;color:var(--c-text);font:inherit;font-size:13px;cursor:pointer;text-align:left}
.cls-acctbtn:hover{background:var(--c-raised)}
.cls-av{width:28px;height:28px;border-radius:14px;background:var(--c-subtle);display:flex;align-items:center;justify-content:center;font-size:12px;font-weight:600;flex-shrink:0}
.cls-email{flex:1;min-width:0;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;color:var(--c-muted)}
.cls-pop{position:absolute;left:10px;right:10px;bottom:calc(100% - 4px);z-index:80;border-radius:20px;padding:6px;
  background:color-mix(in srgb,var(--c-surface) 80%,transparent);backdrop-filter:saturate(180%) blur(28px);-webkit-backdrop-filter:saturate(180%) blur(28px);
  border:1px solid color-mix(in srgb,#fff 12%,transparent);box-shadow:0 16px 48px rgba(0,0,0,.4)}
.cls-mi{width:100%;display:flex;align-items:center;gap:9px;padding:9px 12px;border:none;border-radius:14px;background:transparent;color:var(--c-text);font:inherit;font-size:13px;cursor:pointer;text-align:left;text-decoration:none}
.cls-mi:hover{background:var(--c-raised)}
.cls-sep{height:1px;background:var(--c-subtle);margin:5px 4px}
.cls-in{width:100%;box-sizing:border-box;background:var(--c-raised);border:1px solid var(--c-border);border-radius:12px;padding:7px 10px;color:var(--c-text);font:inherit;font-size:13px;outline:none}
.cls-btn{border:none;border-radius:999px;padding:8px 14px;color:#fff;font:inherit;font-size:13px;font-weight:600;cursor:pointer}
.cls-main{flex:1;min-width:0;display:flex;flex-direction:column;margin-left:260px}
.cls-content{width:100%;max-width:1200px;margin:0 auto;box-sizing:border-box;animation:page-in .22s ease both}
.cls-pad{padding:28px 32px 60px}
/* One frame for every page: the shell owns width, side spacing and top spacing. Pages used to set their
   own maxWidth (1000, 1100, none...) and padding (20-28 px), so the left edge moved between pages.
   The page's outer wrapper is flattened here; fixed-position overlays (modals) are left alone. */
.cls-content>:first-child:not([style*="position: fixed"]){max-width:none!important;width:auto!important;margin-left:0!important;margin-right:0!important;margin-top:0!important;
  padding-left:0!important;padding-right:0!important;padding-top:0!important;min-height:0!important;background:transparent!important;box-sizing:border-box}
/* Many pages wrap content in a second narrow column (maxWidth 600-1400, margin auto). Widen that one level too. */
.cls-content>:first-child>[style*="max-width"][style*="auto"]:not([style*="position: fixed"]){max-width:none!important;margin-left:0!important;margin-right:0!important;
  padding-left:0!important;padding-right:0!important}
.cls-top,.cls-tabs,.cls-sheet,.cls-scrim{display:none}
@media (min-width:768px) and (max-width:1023px){
  /* visible: the account menu (240px) opens wider than the 64px rail and was cut off at its edge */
  .cls-side{width:64px;border-radius:22px;overflow:visible}
  .cls-main{margin-left:84px}
  .cls-brand{justify-content:center;padding:18px 0 14px}
  .cls-brand .cls-btext,.cls-gl,.cls-item span.l,.cls-badge,.cls-email,.cls-chev,.cls-foot{display:none}
  .cls-nav{padding:4px 10px}
  .cls-item{justify-content:center;height:42px;padding:0}
  .cls-acctbtn{justify-content:center;padding:6px 0}
  .cls-pop{right:auto;width:240px;z-index:120}
  .cls-pad{padding:24px 24px 60px}
}
@media (max-width:767px){
  .cls{flex-direction:column}
  .cls-side{display:none}
  .cls-main{margin-left:0}
  .cls-top{display:flex;position:sticky;top:0;z-index:60;align-items:center;gap:10px;padding:calc(env(safe-area-inset-top) + 10px) 16px 10px;
    background:color-mix(in srgb,var(--c-bg) 70%,transparent);backdrop-filter:saturate(180%) blur(28px);-webkit-backdrop-filter:saturate(180%) blur(28px)}
  .cls-tabs{display:flex;position:fixed;left:12px;right:12px;bottom:calc(env(safe-area-inset-bottom) + 10px);z-index:60;padding:5px;border-radius:999px}
  .cls-tab{flex:1;display:flex;flex-direction:column;align-items:center;justify-content:center;gap:1px;height:52px;border:none;border-radius:999px;background:none;text-decoration:none;color:var(--c-text);font:inherit;font-size:10px;font-weight:500;cursor:pointer}
  .cls-tab[aria-current=page]{background:color-mix(in srgb,#fff 12%,transparent)}
  .cls-sheet{display:flex;flex-direction:column;position:fixed;left:8px;right:8px;bottom:8px;top:calc(env(safe-area-inset-top) + 40px);z-index:90;border-radius:34px;overflow:hidden;
    padding-bottom:env(safe-area-inset-bottom)}
  .cls-sheet[hidden]{display:none}
  .cls-scrim{display:block;position:fixed;inset:0;z-index:85;background:rgba(0,0,0,.45)}
  .cls-scrim[hidden]{display:none}
  .cls-item{height:46px;font-size:16px;padding:0 14px}
  .cls-pad{padding:18px 16px 24px}
  .cls-main{padding-bottom:calc(env(safe-area-inset-bottom) + 84px)}
}
`

export default function AppShell(p: Props) {
  const pathname = usePathname()
  // Menus remember which page they were opened on, so changing page closes them without an effect.
  const [acctAt, setAcctAt] = useState<string | null>(null)
  const [sheetAt, setSheetAt] = useState<string | null>(null)
  const acctOpen = acctAt === pathname
  const sheetOpen = sheetAt === pathname
  const setAcctOpen = (v: boolean | ((o: boolean) => boolean)) => setAcctAt((typeof v === "function" ? v(acctOpen) : v) ? pathname : null)
  const setSheetOpen = (v: boolean | ((o: boolean) => boolean)) => setSheetAt((typeof v === "function" ? v(sheetOpen) : v) ? pathname : null)

  const vars = p.theme === "light" ? SHELL_LIGHT : SHELL_DARK
  const isActive = (it: ShellNavItem) => (it.exact ? pathname === it.href : pathname === it.href || pathname.startsWith(it.href + "/"))
  // AI-team helpers this business switched off (Features in the account menu). Hiding only trims the menu.
  const [hidden, setHidden] = useState<HelperKey[]>([])
  const [canEdit, setCanEdit] = useState(false)
  const [featuresOpen, setFeaturesOpen] = useState(false)
  useEffect(() => {
    if (p.standard === false) return
    let live = true
    supabase.auth.getSession().then(async ({ data }) => {
      const token = data.session?.access_token
      if (!token) return
      const res = await fetch("/api/tenant/features", { headers: { Authorization: `Bearer ${token}` } }).catch(() => null)
      if (!res?.ok || !live) return
      const j = await res.json()
      setHidden(j.hidden ?? []); setCanEdit(!!j.isOwner)
    })
    return () => { live = false }
  }, [p.standard])
  const visible = (it: ShellNavItem) => { const h = helperOf(it); return !h || !hidden.includes(h) }
  const nav = p.standard === false ? p.nav
    : standardMenu(p.nav).map((g) => ({ ...g, items: g.items.filter(visible) })).filter((g) => g.items.length > 0)
  const all = nav.flatMap((g) => g.items)
  // Phone tab bar: Overview plus the first three Work screens, unless the dashboard chose its own.
  const work = nav.find((g) => g.label === "Work")?.items ?? []
  const tabs = (p.tabs ?? (p.standard === false ? all : [...all.slice(0, 1), ...work]).filter(Boolean)).slice(0, 4)
  const initial = (p.email || "?").charAt(0).toUpperCase()

  const mark = (
    <div className="cls-mark" style={{ background: p.ready ? p.accent : "var(--c-subtle)" }}>
      {p.ready ? (p.brand.mark ?? (p.brand.name || "?").charAt(0).toUpperCase()) : null}
    </div>
  )
  const brandText = (
    <div className="cls-btext" style={{ minWidth: 0, flex: 1 }}>
      {p.ready ? <>
        <div className="cls-bname">{p.brand.name}</div>
        {p.brand.subtitle && <div className="cls-bsub">{p.brand.subtitle}</div>}
      </> : <div className="cls-skel" style={{ height: 14, width: 110, margin: 0 }} />}
    </div>
  )

  const menu = (
    <nav aria-label="Main" className="cls-nav">
      {!p.ready ? Array.from({ length: 8 }, (_, i) => <div key={i} className="cls-skel" />)
        : nav.map((g, gi) => (
          <div key={g.label ?? gi}>
            {g.label && <div className="cls-gl">{g.label}</div>}
            {g.items.map((it) => {
              const on = isActive(it)
              return (
                <Link key={it.href} href={it.href} title={it.label} className="cls-item" aria-current={on ? "page" : undefined}
                  style={on ? { background: p.accent } : undefined}>
                  <it.Icon size={16} strokeWidth={1.8} color={on ? "#fff" : p.accent} aria-hidden />
                  <span className="l">{it.label}</span>
                  {it.badge && <span className="cls-badge">{it.badge}</span>}
                </Link>
              )
            })}
          </div>
        ))}
    </nav>
  )

  const featuresBtn = p.standard === false ? null : (
    <button className="cls-mi" onClick={() => { setFeaturesOpen(true); setAcctOpen(false); setSheetOpen(false) }}>
      <SlidersHorizontal size={15} aria-hidden /> Features
    </button>
  )

  const account = <AccountMenu accent={p.accent} email={p.email} theme={p.theme} onToggleTheme={p.onToggleTheme}
    extras={<>{featuresBtn}{p.accountExtras}</>} onSignOut={p.onSignOut} onClose={() => setAcctOpen(false)} />

  return (
    <div className="cls" style={{ ...vars, "--cls-accent": p.ready ? p.accent : "transparent" } as React.CSSProperties}>
      <style>{CSS}</style>

      {/* Desktop sidebar / tablet rail */}
      <aside className="cls-side cls-glass">
        <div className="cls-brand">{mark}{brandText}</div>
        {menu}
        {p.footer && <div className="cls-foot" style={{ padding: "0 10px 10px" }}>{p.footer}</div>}
        <div className="cls-acct">
          {acctOpen && account}
          <button className="cls-acctbtn" aria-label="Account and settings" aria-expanded={acctOpen} onClick={() => setAcctOpen((o) => !o)}>
            <span className="cls-av">{initial}</span>
            <span className="cls-email">{p.email}</span>
            <ChevronsUpDown className="cls-chev" size={14} color="var(--c-muted)" aria-hidden />
          </button>
        </div>
      </aside>

      {/* Phone top bar */}
      <header className="cls-top">
        {mark}{brandText}
      </header>

      <main className="cls-main">
        {p.banner}
        <div key={pathname} className="cls-content cls-pad">{p.children}</div>
      </main>

      {/* Phone tab bar */}
      <nav aria-label="Tabs" className="cls-tabs cls-glass">
        {p.ready && tabs.map((it) => {
          const on = isActive(it)
          return (
            <Link key={it.href} href={it.href} className="cls-tab" aria-current={on ? "page" : undefined} style={on ? { color: p.accent } : undefined}>
              <it.Icon size={22} strokeWidth={on ? 2.2 : 1.8} aria-hidden /><span>{shortLabel(it.label)}</span>
            </Link>
          )
        })}
        <button className="cls-tab" onClick={() => setSheetOpen(true)} aria-label="More" aria-expanded={sheetOpen}>
          <MoreHorizontal size={22} aria-hidden /><span>More</span>
        </button>
      </nav>
      {featuresOpen && <FeaturesDialog accent={p.accent} hidden={hidden} canEdit={canEdit}
        onSaved={setHidden} onClose={() => setFeaturesOpen(false)} />}
      <div className="cls-scrim" hidden={!sheetOpen} onClick={() => setSheetOpen(false)} />
      <div className="cls-sheet cls-glass" hidden={!sheetOpen} role="dialog" aria-label="Menu">
        <div style={{ display: "flex", alignItems: "center", gap: 10, padding: "14px 16px 6px" }}>
          {mark}{brandText}
          <button onClick={() => setSheetOpen(false)} aria-label="Close menu" style={{ border: "none", background: "var(--c-raised)", color: "var(--c-text)", borderRadius: 15, width: 30, height: 30, display: "flex", alignItems: "center", justifyContent: "center", cursor: "pointer" }}><X size={16} /></button>
        </div>
        {menu}
        {p.footer && <div style={{ padding: "0 16px 10px" }}>{p.footer}</div>}
        <div style={{ borderTop: "1px solid var(--c-subtle)", padding: 8 }}>
          <AccountMenu inline accent={p.accent} email={p.email} theme={p.theme} onToggleTheme={p.onToggleTheme}
            extras={<>{featuresBtn}{p.accountExtras}</>} onSignOut={p.onSignOut} onClose={() => setSheetOpen(false)} />
        </div>
      </div>
    </div>
  )
}

/** Owner switches for the six AI-team helpers. Staff see them read-only. */
function FeaturesDialog({ accent, hidden, canEdit, onSaved, onClose }: {
  accent: string; hidden: HelperKey[]; canEdit: boolean; onSaved: (h: HelperKey[]) => void; onClose: () => void
}) {
  const [off, setOff] = useState<HelperKey[]>(hidden)
  const [saving, setSaving] = useState(false)
  const [err, setErr] = useState<string | null>(null)
  async function save() {
    setSaving(true); setErr(null)
    const { data } = await supabase.auth.getSession()
    const res = await fetch("/api/tenant/features", { method: "POST",
      headers: { "Content-Type": "application/json", Authorization: `Bearer ${data.session?.access_token ?? ""}` },
      body: JSON.stringify({ hidden: off }) }).catch(() => null)
    setSaving(false)
    if (!res?.ok) { setErr((await res?.json().catch(() => null))?.error ?? "Could not save. Try again."); return }
    onSaved((await res.json()).hidden ?? off); onClose()
  }
  return (
    <>
      <div className="cls-scrim" style={{ display: "block", zIndex: 95 }} onClick={onClose} />
      <div role="dialog" aria-modal="true" aria-labelledby="cls-feat-t" className="cls-glass" onKeyDown={(e) => { if (e.key === "Escape") onClose() }}
        style={{ position: "fixed", zIndex: 100, left: "50%", top: "50%", transform: "translate(-50%,-50%)", width: "min(440px, calc(100vw - 24px))",
          maxHeight: "calc(100vh - 48px)", overflow: "auto", borderRadius: 24, padding: 20, color: "var(--c-text)" }}>
        <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", marginBottom: 4 }}>
          <h2 id="cls-feat-t" style={{ margin: 0, fontSize: 18, fontWeight: 700 }}>Your AI team</h2>
          <button onClick={onClose} aria-label="Close" style={{ border: "none", background: "var(--c-raised)", color: "var(--c-text)", borderRadius: 15, width: 30, height: 30, display: "flex", alignItems: "center", justifyContent: "center", cursor: "pointer" }}><X size={16} /></button>
        </div>
        <p style={{ margin: "0 0 14px", fontSize: 13, color: "var(--c-muted)" }}>
          {canEdit ? "Every helper is included. Switch off any you do not use to keep your menu short. Your data stays." : "Only the business owner can change these."}
        </p>
        {AI_TEAM.map((h) => {
          const on = !off.includes(h.key)
          return (
            <label key={h.key} style={{ display: "flex", alignItems: "center", gap: 12, padding: "10px 4px", borderTop: "1px solid var(--c-subtle)", cursor: canEdit ? "pointer" : "default" }}>
              <span style={{ flex: 1 }}>
                <span style={{ display: "block", fontSize: 14, fontWeight: 600 }}>{h.label}</span>
                <span style={{ display: "block", fontSize: 12, color: "var(--c-muted)" }}>{h.desc}</span>
              </span>
              <input type="checkbox" role="switch" checked={on} disabled={!canEdit} aria-label={h.label}
                onChange={() => setOff((o) => (on ? [...o, h.key] : o.filter((k) => k !== h.key)))}
                style={{ width: 20, height: 20, accentColor: accent, cursor: canEdit ? "pointer" : "default" }} />
            </label>
          )
        })}
        {err && <div role="alert" style={{ fontSize: 13, color: "#ff6961", marginTop: 8 }}>{err}</div>}
        {canEdit && (
          <div style={{ display: "flex", gap: 8, marginTop: 14 }}>
            <button className="cls-btn" onClick={save} disabled={saving} style={{ flex: 1, background: accent, opacity: saving ? 0.6 : 1 }}>{saving ? "Saving..." : "Save"}</button>
            <button className="cls-btn" onClick={onClose} style={{ background: "var(--c-raised)", color: "var(--c-text)" }}>Cancel</button>
          </div>
        )}
      </div>
    </>
  )
}

function shortLabel(s: string) { return s.length > 11 ? s.split(/[\s&]+/)[0] : s }

function AccountMenu({ inline, accent, email, theme, onToggleTheme, extras, onSignOut, onClose }: {
  inline?: boolean; accent: string; email?: string; theme?: "dark" | "light"; onToggleTheme?: () => void
  extras?: ReactNode; onSignOut: () => void; onClose: () => void
}) {
  const [pwdOpen, setPwdOpen] = useState(false)
  const [pwd, setPwd] = useState("")
  const [msg, setMsg] = useState<{ text: string; ok: boolean } | null>(null)
  const [saving, setSaving] = useState(false)

  async function savePwd(e: React.FormEvent) {
    e.preventDefault()
    if (pwd.length < 6) { setMsg({ text: "Use at least 6 characters", ok: false }); return }
    setSaving(true); setMsg(null)
    const { error } = await supabase.auth.updateUser({ password: pwd })
    setSaving(false)
    if (error) setMsg({ text: error.message, ok: false })
    else { setMsg({ text: "Password updated", ok: true }); setPwd(""); setPwdOpen(false) }
  }

  return (
    <div className={inline ? undefined : "cls-pop"} role={inline ? undefined : "menu"}
      onKeyDown={(e) => { if (e.key === "Escape") onClose() }}>
      {!inline && email && <div style={{ padding: "8px 10px 6px", fontSize: 12, color: "var(--c-muted)", overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>{email}</div>}
      {onToggleTheme && (
        <button className="cls-mi" onClick={onToggleTheme}>
          {theme === "dark" ? <Sun size={15} aria-hidden /> : <Moon size={15} aria-hidden />}
          {theme === "dark" ? "Light appearance" : "Dark appearance"}
        </button>
      )}
      {!pwdOpen ? (
        <button className="cls-mi" onClick={() => { setPwdOpen(true); setMsg(null) }}><KeyRound size={15} aria-hidden /> Change password</button>
      ) : (
        <form onSubmit={savePwd} style={{ display: "flex", flexDirection: "column", gap: 6, padding: "6px 6px 8px" }}>
          <label style={{ fontSize: 12, color: "var(--c-muted)" }} htmlFor="cls-newpwd">New password</label>
          <input id="cls-newpwd" className="cls-in" type="password" autoComplete="new-password" value={pwd} onChange={(e) => setPwd(e.target.value)} />
          <div style={{ display: "flex", gap: 6 }}>
            <button type="submit" className="cls-btn" disabled={saving} style={{ flex: 1, background: accent, opacity: saving ? 0.6 : 1 }}>{saving ? "Saving..." : "Save"}</button>
            <button type="button" className="cls-btn" style={{ background: "var(--c-raised)", color: "var(--c-text)" }} onClick={() => { setPwdOpen(false); setPwd("") }}>Cancel</button>
          </div>
        </form>
      )}
      {msg && <div style={{ fontSize: 12, padding: "2px 10px 6px", color: msg.ok ? "#30d158" : "#ff6961" }}>{msg.text}</div>}
      {extras}
      <div className="cls-sep" />
      <button className="cls-mi" onClick={onSignOut}><LogOut size={15} aria-hidden /> Sign out</button>
      <DeleteAccountLink style={{ padding: "4px 0 6px" }} />
    </div>
  )
}

/** "Ready to go live?" call to action used by demo dashboards. */
export function GoLiveLink() {
  // Asks the business to activate a paid plan: not in the iOS app (App Store rule 3.1.1).
  const ios = useIosApp()
  if (ios) return null
  return (
    <a href="mailto:hello@creaivelabs.com?subject=Ready to go live&body=Hi, I'd like to activate my platform for my business."
      style={{ display: "block", textAlign: "center", textDecoration: "none", borderRadius: 999, padding: "9px 12px", fontSize: 12.5, fontWeight: 600,
        color: "#fff", background: "var(--cls-accent)" }}>
      Ready to go live? Contact us
    </a>
  )
}
