"use client"

import DeleteAccountLink from "@/components/DeleteAccountLink"
import { isIosApp } from "@/lib/native"
import { useEffect, useState } from "react"
import { usePathname } from "next/navigation"
import Link from "next/link"
import { supabase } from "@/lib/supabase"
import { usePushNotifications } from "@/lib/use-push"
import {
  LayoutDashboard,
  UtensilsCrossed,
  CalendarCheck,
  Phone,
  Star,
  Megaphone,
  Users,
  MessageSquare,
  BookUser,
  Brain,
  HeartHandshake,
  Clock,
  ClipboardList,
  Receipt,
  TrendingUp,
  Trash2,
  Package,
  ChefHat,
  LayoutGrid,
  Gift,
  BarChart2,
  Sun,
  Moon,
  CheckSquare,
} from "lucide-react"

const navItems: { href: string; label: string; Icon: React.ElementType; exact?: boolean }[] = [
  { href: "/dashboard/restaurant", label: "Overview", Icon: LayoutDashboard, exact: true },
  { href: "/dashboard/restaurant/setup", label: "Setup Guide", Icon: CheckSquare },
  { href: "/dashboard/restaurant/sales", label: "Live Sales", Icon: TrendingUp },
  { href: "/dashboard/restaurant/orders", label: "Orders", Icon: UtensilsCrossed },
  { href: "/dashboard/restaurant/tables", label: "Floor View", Icon: LayoutGrid },
  { href: "/dashboard/restaurant/reservations", label: "Reservations", Icon: CalendarCheck },
  { href: "/dashboard/restaurant/menu", label: "Menu", Icon: ChefHat },
  { href: "/dashboard/restaurant/inventory", label: "Inventory", Icon: Package },
  { href: "/dashboard/restaurant/prep", label: "Prep Sheet", Icon: ClipboardList },
  { href: "/dashboard/restaurant/analytics", label: "Analytics", Icon: BarChart2 },
  { href: "/dashboard/restaurant/expenses", label: "Expenses", Icon: Receipt },
  { href: "/dashboard/restaurant/waste", label: "Waste Log", Icon: Trash2 },
  { href: "/dashboard/restaurant/loyalty", label: "Loyalty", Icon: Gift },
  { href: "/dashboard/restaurant/customers", label: "Customers", Icon: BookUser },
  { href: "/dashboard/restaurant/retention", label: "Retention", Icon: HeartHandshake },
  { href: "/dashboard/restaurant/enquiries", label: "Enquiries", Icon: MessageSquare },
  { href: "/dashboard/restaurant/calls", label: "Call Logs", Icon: Phone },
  { href: "/dashboard/restaurant/marketing", label: "Marketing", Icon: Megaphone },
  { href: "/dashboard/restaurant/sms", label: "SMS Campaigns", Icon: MessageSquare },
  { href: "/dashboard/restaurant/reviews", label: "Reviews", Icon: Star },
  { href: "/dashboard/restaurant/brain", label: "Business Brain", Icon: Brain },
  { href: "/dashboard/restaurant/timecards", label: "Time Cards", Icon: Clock },
  { href: "/dashboard/restaurant/crew", label: "Staff", Icon: Users },
]

const DARK: Record<string, string> = {
  "--c-bg":      "#0a0a0a",
  "--c-surface": "#0d0d0d",
  "--c-raised":  "#111111",
  "--c-subtle":  "#1a1a1a",
  "--c-border":  "#222222",
  "--c-text":    "#ffffff",
  "--c-muted":   "#888888",
  "--c-dim":     "#555555",
  "--c-faint":   "#333333",
}

const LIGHT: Record<string, string> = {
  "--c-bg":      "#f0f2f5",
  "--c-surface": "#ffffff",
  "--c-raised":  "#e8eaed",
  "--c-subtle":  "#d8dce2",
  "--c-border":  "#bec4cc",
  "--c-text":    "#0d1117",
  "--c-muted":   "#0d1117",
  "--c-dim":     "#2d333b",
  "--c-faint":   "#444c56",
}

export default function RestaurantLayout({ children }: { children: React.ReactNode }) {
  const pathname = usePathname()
  usePushNotifications()
  const [iosApp, setIosApp] = useState(false)
  useEffect(() => { setIosApp(isIosApp()) }, [])
  const [email, setEmail] = useState("")
  const [businessName, setBusinessName] = useState("")
  const [checking, setChecking] = useState(true)
  const [menuOpen, setMenuOpen] = useState(false)
  const [isMobile, setIsMobile] = useState(false)
  const [showChangePwd, setShowChangePwd] = useState(false)
  const [newPassword, setNewPassword] = useState("")
  const [pwdMsg, setPwdMsg] = useState<{ text: string; ok: boolean } | null>(null)
  const [pwdSaving, setPwdSaving] = useState(false)
  const [theme, setTheme] = useState<"dark" | "light">("dark")
  const [trialDaysLeft, setTrialDaysLeft] = useState<number | null>(null)
  const [subStatus, setSubStatus] = useState<string | null>(null)

  useEffect(() => {
    const saved = localStorage.getItem("resto-theme")
    if (saved === "light" || saved === "dark") {
      setTheme(saved)
    } else {
      const prefersDark = window.matchMedia("(prefers-color-scheme: dark)").matches
      setTheme(prefersDark ? "dark" : "light")
    }
  }, [])

  function toggleTheme() {
    const next = theme === "dark" ? "light" : "dark"
    setTheme(next)
    localStorage.setItem("resto-theme", next)
  }

  useEffect(() => {
    const check = () => setIsMobile(window.innerWidth < 768)
    check()
    window.addEventListener("resize", check)
    return () => window.removeEventListener("resize", check)
  }, [])

  useEffect(() => {
    supabase.auth.getUser().then(async ({ data }) => {
      if (!data.user) { window.location.href = "/login"; return }
      const { data: profile } = await supabase.from("profiles").select("role, tenant_id").eq("id", data.user.id).single()
      if (!profile || (profile.role !== "restaurant" && profile.role !== "admin")) {
        window.location.href = "/login"
        return
      }
      setEmail(data.user.email ?? "")
      const { data: tenant } = await supabase.from("tenants").select("name, subscription_status, trial_ends_at, onboarding_complete").eq("id", profile?.tenant_id ?? "").maybeSingle()
      setBusinessName(tenant?.name ?? "")
      if (tenant?.subscription_status) setSubStatus(tenant.subscription_status)
      if (tenant?.trial_ends_at) {
        const msLeft = new Date(tenant.trial_ends_at).getTime() - Date.now()
        setTrialDaysLeft(Math.max(0, Math.ceil(msLeft / 86400000)))
      }
      if (tenant && !tenant.onboarding_complete) {
        window.location.href = "/onboarding"
        return
      }
      setChecking(false)
    })
  }, [])

  useEffect(() => { setMenuOpen(false) }, [pathname])

  async function signOut() {
    await supabase.auth.signOut()
    window.location.href = "/login"
  }

  async function changePassword(e: React.FormEvent) {
    e.preventDefault()
    if (newPassword.length < 6) {
      setPwdMsg({ text: "Password must be at least 6 characters", ok: false })
      return
    }
    setPwdSaving(true)
    setPwdMsg(null)
    const { error } = await supabase.auth.updateUser({ password: newPassword })
    if (error) {
      setPwdMsg({ text: error.message, ok: false })
    } else {
      setPwdMsg({ text: "Password updated successfully", ok: true })
      setNewPassword("")
      setShowChangePwd(false)
    }
    setPwdSaving(false)
  }

  const vars = theme === "dark" ? DARK : LIGHT

  if (checking) return (
    <div style={{ minHeight: "100vh", background: vars["--c-bg"], display: "flex", alignItems: "center", justifyContent: "center", ...vars } as React.CSSProperties}>
      <div style={{ color: "var(--c-dim)", fontSize: 14 }}>Loading...</div>
    </div>
  )

  const sidebarStyle: React.CSSProperties = {
    width: 240, background: "var(--c-bg)", borderRight: "1px solid var(--c-subtle)",
    display: "flex", flexDirection: "column", height: "100vh",
    position: "fixed", top: 0, left: isMobile ? (menuOpen ? 0 : -260) : 0,
    zIndex: 100, transition: "left 0.25s ease",
    boxShadow: isMobile && menuOpen ? "4px 0 24px rgba(0,0,0,0.15)" : "none",
    paddingLeft: "env(safe-area-inset-left)",
  }

  const bottomNavItems = [
    { href: "/dashboard/restaurant", label: "Home", Icon: LayoutDashboard, exact: true },
    { href: "/dashboard/restaurant/orders", label: "Orders", Icon: UtensilsCrossed },
    { href: "/dashboard/restaurant/reservations", label: "Bookings", Icon: CalendarCheck },
    { href: "/dashboard/restaurant/crew", label: "Staff", Icon: Users },
  ]

  return (
    <div style={{ display: "flex", minHeight: "100vh", background: "var(--c-bg)", ...vars } as React.CSSProperties}>
      <aside style={sidebarStyle}>
      <div style={{ padding: "20px 20px 16px", paddingTop: "calc(env(safe-area-inset-top) + 20px)", borderBottom: "1px solid var(--c-subtle)", display: "flex", alignItems: "center", justifyContent: "space-between" }}>
        <div style={{ display: "flex", alignItems: "center", gap: 10 }}>
          <div style={{ background: "#800000", borderRadius: 8, width: 34, height: 34, display: "flex", alignItems: "center", justifyContent: "center", flexShrink: 0 }}>
            <svg width="18" height="18" viewBox="0 0 24 24" fill="none">
              <path d="M8 3v3.5a2.5 2.5 0 005 0V3M10.5 10v11" stroke="#fff" strokeWidth="1.8" strokeLinecap="round"/>
              <path d="M16 3v18M14.5 3c0 3.5 1.5 5 1.5 5" stroke="#fff" strokeWidth="1.8" strokeLinecap="round"/>
            </svg>
          </div>
          <span style={{ fontWeight: 800, fontSize: 15, color: "var(--c-text)" }}>{businessName || "Resto"}<span style={{ color: "#e05555" }}>AI</span></span>
        </div>
        {isMobile && (
          <button onClick={() => setMenuOpen(false)} style={{ background: "none", border: "none", color: "var(--c-dim)", fontSize: 22, cursor: "pointer", lineHeight: 1 }}>×</button>
        )}
      </div>
      <nav style={{ flex: 1, padding: "12px 10px", display: "flex", flexDirection: "column", gap: 2, overflowY: "auto" }}>
        {navItems.map(({ href, label, Icon, exact }) => {
          const active = (exact || href === "/dashboard/restaurant") ? pathname === href : pathname.startsWith(href)
          return (
            <Link key={href} href={href} style={{
              display: "flex", alignItems: "center", gap: 10, padding: "11px 12px",
              borderRadius: 8, textDecoration: "none", fontSize: 14,
              fontWeight: active ? 600 : 400,
              background: active ? "#800000" : "transparent",
              color: active ? "#fff" : "var(--c-muted)",
            }}>
              <Icon size={16} strokeWidth={active ? 2.5 : 1.8} />
              {label}
            </Link>
          )
        })}
      </nav>
      <div style={{ padding: "16px 14px", paddingBottom: "calc(env(safe-area-inset-bottom) + 16px)", borderTop: "1px solid var(--c-subtle)" }}>
        <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", marginBottom: 10 }}>
          <div style={{ fontSize: 12, color: "var(--c-dim)", overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap", flex: 1, marginRight: 8 }}>{email}</div>
          <button onClick={toggleTheme} title={theme === "dark" ? "Switch to light mode" : "Switch to dark mode"}
            style={{ background: "var(--c-raised)", border: "1px solid var(--c-border)", borderRadius: 8, padding: "6px 8px", cursor: "pointer", color: "var(--c-muted)", display: "flex", alignItems: "center", flexShrink: 0 }}>
            {theme === "dark" ? <Sun size={14} /> : <Moon size={14} />}
          </button>
        </div>
        {pwdMsg && (
          <div style={{ background: pwdMsg.ok ? "#50c8a020" : "#e0555520", border: `1px solid ${pwdMsg.ok ? "#50c8a0" : "#e05555"}`, borderRadius: 6, padding: "6px 10px", color: pwdMsg.ok ? "#50c8a0" : "#e05555", fontSize: 11, marginBottom: 8 }}>
            {pwdMsg.text}
          </div>
        )}
        {showChangePwd && (
          <form onSubmit={changePassword} style={{ marginBottom: 8, display: "flex", flexDirection: "column", gap: 6 }}>
            <input
              type="password"
              placeholder="New password"
              value={newPassword}
              onChange={e => setNewPassword(e.target.value)}
              style={{ background: "var(--c-raised)", border: "1px solid var(--c-border)", borderRadius: 6, padding: "7px 10px", color: "var(--c-text)", fontSize: 12, outline: "none", width: "100%" }}
            />
            <div style={{ display: "flex", gap: 6 }}>
              <button type="submit" disabled={pwdSaving} style={{ flex: 1, background: "#800000", border: "none", borderRadius: 6, padding: "7px 0", color: "#fff", fontSize: 12, fontWeight: 600, cursor: "pointer", opacity: pwdSaving ? 0.6 : 1 }}>
                {pwdSaving ? "Updating..." : "Update"}
              </button>
              <button type="button" onClick={() => { setShowChangePwd(false); setNewPassword(""); setPwdMsg(null) }} style={{ background: "var(--c-raised)", border: "1px solid var(--c-border)", borderRadius: 6, padding: "7px 10px", color: "var(--c-muted)", fontSize: 12, cursor: "pointer" }}>
                Cancel
              </button>
            </div>
          </form>
        )}
        {!showChangePwd && (
          <button onClick={() => setShowChangePwd(true)} style={{ background: "none", border: "none", color: "var(--c-dim)", fontSize: 11, cursor: "pointer", padding: "0 0 8px 0", textDecoration: "underline" }}>
            Change Password
          </button>
        )}
        {!iosApp && (
<button
          onClick={async () => {
            const { data: { session } } = await supabase.auth.getSession()
            if (!session?.access_token) return
            const res = await fetch("/api/stripe/portal", { method: "POST", headers: { Authorization: `Bearer ${session.access_token}` } })
            const data = await res.json()
            if (data.url) window.location.href = data.url
          }}
          style={{ width: "100%", background: "var(--c-raised)", border: "1px solid var(--c-subtle)", borderRadius: 8, padding: "8px 12px", color: "var(--c-dim)", fontSize: 12, cursor: "pointer", fontWeight: 600, marginBottom: 6 }}
        >
          Billing & Plan
        </button>
)}
        <button onClick={signOut} style={{ width: "100%", background: "var(--c-raised)", border: "1px solid var(--c-subtle)", borderRadius: 8, padding: "10px 12px", color: "var(--c-muted)", fontSize: 13, cursor: "pointer", fontWeight: 600 }}>Sign Out</button>
<DeleteAccountLink />
      </div>
    </aside>
      {isMobile && menuOpen && <div onClick={() => setMenuOpen(false)} style={{ position: "fixed", inset: 0, background: "rgba(0,0,0,0.5)", zIndex: 99 }} />}
      <main style={{
        marginLeft: isMobile ? 0 : 240,
        flex: 1,
        minHeight: "100vh",
        minWidth: 0,
        maxWidth: "100%",
        overflowX: "hidden",
        paddingBottom: isMobile ? "calc(env(safe-area-inset-bottom) + 64px)" : "env(safe-area-inset-bottom)",
      }}>
        {isMobile && (
          <div style={{
            position: "sticky", top: 0, zIndex: 50,
            background: "var(--c-bg)", borderBottom: "1px solid var(--c-subtle)",
            padding: "14px 16px",
            paddingTop: "env(safe-area-inset-top)",
            display: "flex", alignItems: "center", justifyContent: "space-between",
          }}>
            <div style={{ display: "flex", alignItems: "center", gap: 10 }}>
              <div style={{ background: "#800000", borderRadius: 7, width: 30, height: 30, display: "flex", alignItems: "center", justifyContent: "center", flexShrink: 0 }}>
                <svg width="15" height="15" viewBox="0 0 24 24" fill="none">
                  <path d="M8 3v3.5a2.5 2.5 0 005 0V3M10.5 10v11" stroke="#fff" strokeWidth="1.8" strokeLinecap="round"/>
                  <path d="M16 3v18M14.5 3c0 3.5 1.5 5 1.5 5" stroke="#fff" strokeWidth="1.8" strokeLinecap="round"/>
                </svg>
              </div>
              <span style={{ fontWeight: 800, fontSize: 15, color: "var(--c-text)" }}>{businessName || "Resto"}<span style={{ color: "#e05555" }}>AI</span></span>
            </div>
            <button onClick={toggleTheme} style={{ background: "var(--c-raised)", border: "1px solid var(--c-border)", borderRadius: 8, padding: "7px 10px", cursor: "pointer", color: "var(--c-muted)", display: "flex", alignItems: "center" }}>
              {theme === "dark" ? <Sun size={14} /> : <Moon size={14} />}
            </button>
          </div>
        )}
        {/* Trial / payment status banner */}
        {subStatus === "trialing" && trialDaysLeft !== null && trialDaysLeft <= 7 && (
          <div style={{ background: trialDaysLeft <= 2 ? "#1a0500" : "#0d0a00", borderBottom: `1px solid ${trialDaysLeft <= 2 ? "#e0553355" : "#f59e0b44"}`, padding: "10px 20px", display: "flex", alignItems: "center", justifyContent: "space-between", flexWrap: "wrap", gap: 8 }}>
            <div style={{ fontSize: 13, color: trialDaysLeft <= 2 ? "#e05555" : "#f59e0b", fontWeight: 600 }}>
              {trialDaysLeft === 0 ? " Your free trial ends today" : `⏳ ${trialDaysLeft} day${trialDaysLeft === 1 ? "" : "s"} left in your free trial`}
            </div>
            {!iosApp && (
<button
              onClick={async () => {
                const { data: { session } } = await supabase.auth.getSession()
                if (!session?.access_token) return
                const res = await fetch("/api/stripe/portal", { method: "POST", headers: { Authorization: `Bearer ${session.access_token}` } })
                const data = await res.json()
                if (data.url) window.location.href = data.url
              }}
              style={{ background: "#cc2020", border: "none", borderRadius: 8, padding: "6px 14px", color: "#fff", fontSize: 12, fontWeight: 700, cursor: "pointer" }}
            >
              Add payment method →
            </button>
)}
          </div>
        )}
        {subStatus === "past_due" && (
          <div style={{ background: "#1a0000", borderBottom: "1px solid #e0555544", padding: "10px 20px", display: "flex", alignItems: "center", justifyContent: "space-between", flexWrap: "wrap", gap: 8 }}>
            <div style={{ fontSize: 13, color: "#e05555", fontWeight: 600 }}> Payment failed — please update your card to keep access</div>
            {!iosApp && (
<button
              onClick={async () => {
                const { data: { session } } = await supabase.auth.getSession()
                if (!session?.access_token) return
                const res = await fetch("/api/stripe/portal", { method: "POST", headers: { Authorization: `Bearer ${session.access_token}` } })
                const data = await res.json()
                if (data.url) window.location.href = data.url
              }}
              style={{ background: "#cc2020", border: "none", borderRadius: 8, padding: "6px 14px", color: "#fff", fontSize: 12, fontWeight: 700, cursor: "pointer" }}
            >
              Update card →
            </button>
)}
          </div>
        )}
        <div key={pathname} style={{ animation: "page-in 0.22s ease both" }}>
          {children}
        </div>
      </main>

      {/* Mobile bottom nav */}
      {isMobile && (
        <nav style={{
          position: "fixed", bottom: 0, left: 0, right: 0, zIndex: 50,
          background: "var(--c-bg)", borderTop: "1px solid var(--c-subtle)",
          display: "flex", alignItems: "stretch",
          paddingBottom: "calc(env(safe-area-inset-bottom) + 8px)",
        }}>
          {bottomNavItems.map(({ href, label, Icon, exact }) => {
            const active = exact ? pathname === href : pathname.startsWith(href)
            return (
              <Link key={href} href={href} style={{
                flex: 1, display: "flex", flexDirection: "column", alignItems: "center",
                justifyContent: "center", gap: 3, padding: "10px 4px",
                textDecoration: "none",
                color: active ? "#e05555" : "var(--c-dim)",
                borderTop: active ? "2px solid #e05555" : "2px solid transparent",
              }}>
                <Icon size={20} strokeWidth={active ? 2.5 : 1.8} />
                <span style={{ fontSize: 10, fontWeight: active ? 700 : 500 }}>{label}</span>
              </Link>
            )
          })}
          <button onClick={() => setMenuOpen(true)} style={{
            flex: 1, display: "flex", flexDirection: "column", alignItems: "center",
            justifyContent: "center", gap: 3, padding: "10px 4px",
            background: "none", border: "none", borderTop: "2px solid transparent",
            cursor: "pointer", color: "var(--c-dim)",
          }}>
            <div style={{ display: "flex", flexDirection: "column", gap: 3.5 }}>
              <div style={{ width: 18, height: 2, background: "currentColor", borderRadius: 2 }} />
              <div style={{ width: 14, height: 2, background: "currentColor", borderRadius: 2 }} />
              <div style={{ width: 18, height: 2, background: "currentColor", borderRadius: 2 }} />
            </div>
            <span style={{ fontSize: 10, fontWeight: 500 }}>More</span>
          </button>
        </nav>
      )}
    </div>
  )
}
