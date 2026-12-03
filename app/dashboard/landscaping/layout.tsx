"use client"

import DeleteAccountLink from "@/components/DeleteAccountLink"
import { useEffect, useState } from "react"
import { usePathname } from "next/navigation"
import Link from "next/link"
import { supabase } from "@/lib/supabase"
import { usePushNotifications } from "@/lib/use-push"
import {
  LayoutDashboard, FolderKanban, CalendarDays, Map,
  Camera, Clock, Users, Building2, Phone, BookUser,
  Brain, HeartHandshake, MessageSquare, ClipboardList, Receipt, Trash2,
  BarChart2, Gift, Megaphone, FileText, Zap, ScanSearch, Ruler,
  CreditCard, FlaskConical, Wrench, BookOpen,
} from "lucide-react"

const navItems: { href: string; label: string; Icon: React.ElementType; exact?: boolean }[] = [
  { href: "/dashboard/landscaping", label: "Overview", Icon: LayoutDashboard },
  { href: "/dashboard/landscaping/projects", label: "Projects", Icon: FolderKanban },
  { href: "/dashboard/landscaping/estimates", label: "Estimates", Icon: FileText },
  { href: "/dashboard/landscaping/invoices", label: "Invoices", Icon: CreditCard },
  { href: "/dashboard/landscaping/measure", label: "Measure & Quote", Icon: Ruler },
  { href: "/dashboard/landscaping/site-visit", label: "Walk & Quote", Icon: ScanSearch },
  { href: "/dashboard/landscaping/rates", label: "Quick Quotes", Icon: Zap },
  { href: "/dashboard/landscaping/schedule", label: "Schedule", Icon: CalendarDays },
  { href: "/dashboard/landscaping/prep", label: "Prep Sheet", Icon: ClipboardList },
  { href: "/dashboard/landscaping/expenses", label: "Expenses", Icon: Receipt },
  { href: "/dashboard/landscaping/waste", label: "Waste Log", Icon: Trash2 },
  { href: "/dashboard/landscaping/chem-log", label: "Chem Log", Icon: FlaskConical },
  { href: "/dashboard/landscaping/equipment", label: "Equipment", Icon: Wrench },
  { href: "/dashboard/landscaping/map", label: "Fleet Map", Icon: Map },
  { href: "/dashboard/landscaping/job-photos", label: "Job Photos", Icon: Camera },
  { href: "/dashboard/landscaping/clients", label: "Clients", Icon: Building2 },
  { href: "/dashboard/landscaping/customers", label: "Customer Memory", Icon: BookUser },
  { href: "/dashboard/landscaping/retention", label: "Retention", Icon: HeartHandshake },
  { href: "/dashboard/landscaping/calls", label: "Call Logs", Icon: Phone },
  { href: "/dashboard/landscaping/analytics", label: "Analytics", Icon: BarChart2 },
  { href: "/dashboard/landscaping/loyalty", label: "Loyalty", Icon: Gift },
  { href: "/dashboard/landscaping/marketing", label: "Marketing", Icon: Megaphone, exact: true },
  { href: "/dashboard/landscaping/sms", label: "SMS Campaigns", Icon: MessageSquare },
  { href: "/dashboard/landscaping/brain", label: "Business Brain", Icon: Brain },
  { href: "/dashboard/landscaping/timecards", label: "Time Cards", Icon: Clock },
  { href: "/dashboard/landscaping/team", label: "Team", Icon: Users },
]

const ACCENT = "#50c8a0"
const ACCENT_BG = "#1a3a1a"

export default function LandscapingLayout({ children }: { children: React.ReactNode }) {
  const pathname = usePathname()
  usePushNotifications()
  const [email, setEmail] = useState("")
  const [checking, setChecking] = useState(true)
  const [menuOpen, setMenuOpen] = useState(false)
  const [isMobile, setIsMobile] = useState(false)
  const [showChangePwd, setShowChangePwd] = useState(false)
  const [newPassword, setNewPassword] = useState("")
  const [pwdMsg, setPwdMsg] = useState<{ text: string; ok: boolean } | null>(null)
  const [pwdSaving, setPwdSaving] = useState(false)

  useEffect(() => {
    const check = () => setIsMobile(window.innerWidth < 768)
    check()
    window.addEventListener("resize", check)
    return () => window.removeEventListener("resize", check)
  }, [])

  useEffect(() => {
    supabase.auth.getUser().then(async ({ data }) => {
      if (!data.user) { window.location.href = "/login"; return }
      const { data: profile } = await supabase.from("profiles").select("role").eq("id", data.user.id).single()
      if (profile && profile.role !== "landscaping" && profile.role !== "admin") { window.location.href = "/login"; return }
      setEmail(data.user.email ?? "")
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
    if (newPassword.length < 6) { setPwdMsg({ text: "Password must be at least 6 characters", ok: false }); return }
    setPwdSaving(true); setPwdMsg(null)
    const { error } = await supabase.auth.updateUser({ password: newPassword })
    if (error) { setPwdMsg({ text: error.message, ok: false }) }
    else { setPwdMsg({ text: "Password updated", ok: true }); setNewPassword(""); setShowChangePwd(false) }
    setPwdSaving(false)
  }

  if (checking) return (
    <div style={{ minHeight: "100vh", background: "#030303", display: "flex", alignItems: "center", justifyContent: "center" }}>
      <div style={{ color: "#555", fontSize: 14 }}>Loading...</div>
    </div>
  )

  const bottomNavItems = [
    { href: "/dashboard/landscaping", label: "Home", Icon: LayoutDashboard, exact: true },
    { href: "/dashboard/landscaping/projects", label: "Projects", Icon: FolderKanban },
    { href: "/dashboard/landscaping/schedule", label: "Schedule", Icon: CalendarDays },
    { href: "/dashboard/landscaping/team", label: "Team", Icon: Users },
  ]

  return (
    <div style={{ display: "flex", minHeight: "100vh", background: "#030303" }}>
      <aside style={{
        width: 240, background: "#080808", borderRight: "1px solid #111",
        display: "flex", flexDirection: "column", height: "100vh",
        position: "fixed", top: 0, left: isMobile ? (menuOpen ? 0 : -260) : 0,
        zIndex: 100, transition: "left 0.25s ease",
        boxShadow: isMobile && menuOpen ? "4px 0 24px rgba(0,0,0,0.6)" : "none",
      }}>
      <div style={{ padding: "20px 20px 16px", paddingTop: "calc(env(safe-area-inset-top) + 20px)", borderBottom: "1px solid #111", display: "flex", alignItems: "center", justifyContent: "space-between" }}>
        <div style={{ display: "flex", alignItems: "center", gap: 10 }}>
          <div style={{ background: ACCENT_BG, borderRadius: 8, width: 34, height: 34, display: "flex", alignItems: "center", justifyContent: "center" }}>
            <svg width="18" height="18" viewBox="0 0 24 24" fill="none">
              <path d="M12 2C9 6 5 10 5 15a7 7 0 0014 0c0-5-4-9-7-13z" fill="#50c8a0"/>
              <path d="M12 22V14" stroke="#071a10" strokeWidth="2.2" strokeLinecap="round"/>
            </svg>
          </div>
          <span style={{ fontWeight: 800, fontSize: 15 }}>Lawn<span style={{ color: ACCENT }}>AI</span></span>
        </div>
        {isMobile && <button onClick={() => setMenuOpen(false)} style={{ background: "none", border: "none", color: "#555", fontSize: 22, cursor: "pointer", lineHeight: 1 }}>x</button>}
      </div>
      <nav style={{ flex: 1, padding: "12px 10px", display: "flex", flexDirection: "column", gap: 2, overflowY: "auto" }}>
        {navItems.map(({ href, label, Icon, exact }) => {
          const active = (exact || href === "/dashboard/landscaping") ? pathname === href : pathname.startsWith(href)
          return (
            <Link key={href} href={href} style={{
              display: "flex", alignItems: "center", gap: 10, padding: "11px 12px",
              borderRadius: 8, textDecoration: "none", fontSize: 14,
              fontWeight: active ? 600 : 400,
              background: active ? ACCENT_BG : "transparent",
              color: active ? "#fff" : "#666",
            }}>
              <Icon size={16} strokeWidth={active ? 2.5 : 1.8} />
              {label}
            </Link>
          )
        })}
      </nav>
      <div style={{ padding: "16px 14px", paddingBottom: "calc(env(safe-area-inset-bottom) + 16px)", borderTop: "1px solid #111" }}>
        <div style={{ fontSize: 12, color: "#555", marginBottom: 8, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>{email}</div>
        {pwdMsg && (
          <div style={{ background: pwdMsg.ok ? "#50c8a020" : "#e0555520", border: `1px solid ${pwdMsg.ok ? "#50c8a0" : "#e05555"}`, borderRadius: 6, padding: "6px 10px", color: pwdMsg.ok ? "#50c8a0" : "#e05555", fontSize: 11, marginBottom: 8 }}>
            {pwdMsg.text}
          </div>
        )}
        {showChangePwd && (
          <form onSubmit={changePassword} style={{ marginBottom: 8, display: "flex", flexDirection: "column", gap: 6 }}>
            <input type="password" placeholder="New password" value={newPassword} onChange={e => setNewPassword(e.target.value)}
              style={{ background: "#111", border: "1px solid #222", borderRadius: 6, padding: "7px 10px", color: "#fff", fontSize: 12, outline: "none", width: "100%" }} />
            <div style={{ display: "flex", gap: 6 }}>
              <button type="submit" disabled={pwdSaving} style={{ flex: 1, background: ACCENT_BG, border: "none", borderRadius: 6, padding: "7px 0", color: ACCENT, fontSize: 12, fontWeight: 600, cursor: "pointer", opacity: pwdSaving ? 0.6 : 1 }}>
                {pwdSaving ? "Updating..." : "Update"}
              </button>
              <button type="button" onClick={() => { setShowChangePwd(false); setNewPassword(""); setPwdMsg(null) }} style={{ background: "#111", border: "1px solid #222", borderRadius: 6, padding: "7px 10px", color: "#888", fontSize: 12, cursor: "pointer" }}>Cancel</button>
            </div>
          </form>
        )}
        {!showChangePwd && (
          <button onClick={() => setShowChangePwd(true)} style={{ background: "none", border: "none", color: "#555", fontSize: 11, cursor: "pointer", padding: "0 0 8px 0", textDecoration: "underline" }}>
            Change Password
          </button>
        )}
        <button onClick={signOut} style={{ width: "100%", background: "#111", border: "1px solid #1a1a1a", borderRadius: 8, padding: "10px 12px", color: "#888", fontSize: 13, cursor: "pointer", fontWeight: 600 }}>Sign Out</button>
<DeleteAccountLink />
      </div>
    </aside>
      {isMobile && menuOpen && <div onClick={() => setMenuOpen(false)} style={{ position: "fixed", inset: 0, background: "rgba(0,0,0,0.6)", zIndex: 99 }} />}
      <main style={{ marginLeft: isMobile ? 0 : 240, flex: 1, minHeight: "100vh", width: "100%", paddingBottom: isMobile ? "calc(env(safe-area-inset-bottom) + 64px)" : undefined }}>
        {isMobile && (
          <div style={{ position: "sticky", top: 0, zIndex: 50, background: "#080808", borderBottom: "1px solid #111", padding: "14px 16px", paddingTop: "env(safe-area-inset-top)", display: "flex", alignItems: "center", justifyContent: "flex-start" }}>
            <div style={{ display: "flex", alignItems: "center", gap: 10 }}>
              <div style={{ background: ACCENT_BG, borderRadius: 7, width: 30, height: 30, display: "flex", alignItems: "center", justifyContent: "center" }}>
                <svg width="15" height="15" viewBox="0 0 24 24" fill="none">
                  <path d="M12 2C9 6 5 10 5 15a7 7 0 0014 0c0-5-4-9-7-13z" fill="#50c8a0"/>
                  <path d="M12 22V14" stroke="#071a10" strokeWidth="2.2" strokeLinecap="round"/>
                </svg>
              </div>
              <span style={{ fontWeight: 800, fontSize: 15 }}>Lawn<span style={{ color: ACCENT }}>AI</span></span>
            </div>
          </div>
        )}
        <div key={pathname} style={{ animation: "page-in 0.22s ease both" }}>
          {children}
        </div>
      </main>

      {isMobile && (
        <nav style={{ position: "fixed", bottom: 0, left: 0, right: 0, zIndex: 50, background: "#080808", borderTop: "1px solid #111", display: "flex", alignItems: "stretch", paddingBottom: "calc(env(safe-area-inset-bottom) + 8px)" }}>
          {bottomNavItems.map(({ href, label, Icon, exact }) => {
            const active = exact ? pathname === href : pathname.startsWith(href)
            return (
              <Link key={href} href={href} style={{ flex: 1, display: "flex", flexDirection: "column", alignItems: "center", justifyContent: "center", gap: 3, padding: "10px 4px", textDecoration: "none", color: active ? ACCENT : "#555", borderTop: active ? `2px solid ${ACCENT}` : "2px solid transparent" }}>
                <Icon size={20} strokeWidth={active ? 2.5 : 1.8} />
                <span style={{ fontSize: 10, fontWeight: active ? 700 : 500 }}>{label}</span>
              </Link>
            )
          })}
          <button onClick={() => setMenuOpen(true)} style={{ flex: 1, display: "flex", flexDirection: "column", alignItems: "center", justifyContent: "center", gap: 3, padding: "10px 4px", background: "none", border: "none", borderTop: "2px solid transparent", cursor: "pointer", color: "#555" }}>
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
