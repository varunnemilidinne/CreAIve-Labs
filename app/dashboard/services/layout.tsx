"use client"

import DeleteAccountLink from "@/components/DeleteAccountLink"
import { useEffect, useState } from "react"
import { usePathname } from "next/navigation"
import Link from "next/link"
import { supabase } from "@/lib/supabase"
import {
  LayoutGrid, Star, Camera, MessageSquare,
  LayoutDashboard, UtensilsCrossed, Sprout, Hammer, Scissors,
} from "lucide-react"

const navItems = [
  { href: "/dashboard/services", label: "All Services", Icon: LayoutGrid },
  { href: "/dashboard/services/reviews", label: "Reviews", Icon: Star },
  { href: "/dashboard/services/photos", label: "Marketing", Icon: Camera },
  { href: "/dashboard/services/sms", label: "SMS Activity", Icon: MessageSquare },
]

const dashboardLinks = [
  { href: "/dashboard/master", label: "Master", Icon: LayoutDashboard },
  { href: "/dashboard/restaurant", label: "Restaurant", Icon: UtensilsCrossed },
  { href: "/dashboard/landscaping", label: "Landscaping", Icon: Sprout },
  { href: "/dashboard/contractor", label: "Contractor", Icon: Hammer },
  { href: "/dashboard/grooming", label: "Woof Gang", Icon: Scissors },
]

const ACCENT = "#8060e0"
const ACCENT_BG = "#1a1030"

export default function ServicesLayout({ children }: { children: React.ReactNode }) {
  const pathname = usePathname()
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
      if (profile?.role !== "admin") { window.location.href = "/login"; return }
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

  const Sidebar = () => (
    <aside style={{
      width: 240, background: "#080808", borderRight: "1px solid #111",
      display: "flex", flexDirection: "column", height: "100vh",
      position: "fixed", top: 0, left: isMobile ? (menuOpen ? 0 : -260) : 0,
      zIndex: 100, transition: "left 0.25s ease",
      boxShadow: isMobile && menuOpen ? "4px 0 24px rgba(0,0,0,0.6)" : "none",
    }}>
      <div style={{ padding: "20px 20px 16px", borderBottom: "1px solid #111", display: "flex", alignItems: "center", justifyContent: "space-between" }}>
        <div style={{ display: "flex", alignItems: "center", gap: 10 }}>
          <div style={{ background: ACCENT_BG, borderRadius: 8, width: 34, height: 34, display: "flex", alignItems: "center", justifyContent: "center", fontSize: 16, fontWeight: 800, color: ACCENT }}>C</div>
          <span style={{ fontWeight: 800, fontSize: 15 }}>cre<span style={{ color: ACCENT }}>AI</span>ve</span>
        </div>
        {isMobile && <button onClick={() => setMenuOpen(false)} style={{ background: "none", border: "none", color: "#555", fontSize: 22, cursor: "pointer", lineHeight: 1 }}>x</button>}
      </div>
      <nav style={{ flex: 1, padding: "12px 10px", display: "flex", flexDirection: "column", gap: 2, overflowY: "auto" }}>
        {navItems.map(({ href, label, Icon }) => {
          const active = href === "/dashboard/services" ? pathname === "/dashboard/services" : pathname.startsWith(href)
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
        <div style={{ marginTop: 12, paddingTop: 12, borderTop: "1px solid #111" }}>
          <div style={{ fontSize: 10, color: "#333", fontWeight: 700, textTransform: "uppercase", letterSpacing: 0.5, padding: "4px 12px", marginBottom: 4 }}>Dashboards</div>
          {dashboardLinks.map(({ href, label, Icon }) => (
            <Link key={href} href={href} style={{
              display: "flex", alignItems: "center", gap: 10, padding: "9px 12px",
              borderRadius: 8, textDecoration: "none", fontSize: 13, color: "#444",
            }}>
              <Icon size={14} strokeWidth={1.8} />
              {label}
            </Link>
          ))}
        </div>
      </nav>
      <div style={{ padding: "16px 14px", borderTop: "1px solid #111" }}>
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
  )

  return (
    <div style={{ display: "flex", minHeight: "100vh", background: "#030303" }}>
      <Sidebar />
      {isMobile && menuOpen && <div onClick={() => setMenuOpen(false)} style={{ position: "fixed", inset: 0, background: "rgba(0,0,0,0.6)", zIndex: 99 }} />}
      <main style={{ marginLeft: isMobile ? 0 : 240, flex: 1, minHeight: "100vh", width: "100%" }}>
        {isMobile && (
          <div style={{ position: "sticky", top: 0, zIndex: 50, background: "#080808", borderBottom: "1px solid #111", padding: "14px 16px", display: "flex", alignItems: "center", justifyContent: "space-between" }}>
            <span style={{ fontWeight: 800, fontSize: 15 }}>cre<span style={{ color: ACCENT }}>AI</span>ve Services</span>
            <button onClick={() => setMenuOpen(true)} style={{ background: "#111", border: "1px solid #222", borderRadius: 8, padding: "8px 12px", cursor: "pointer", display: "flex", flexDirection: "column", gap: 4 }}>
              <div style={{ width: 18, height: 2, background: "#888", borderRadius: 2 }} />
              <div style={{ width: 18, height: 2, background: "#888", borderRadius: 2 }} />
              <div style={{ width: 18, height: 2, background: "#888", borderRadius: 2 }} />
            </button>
          </div>
        )}
        {children}
      </main>
    </div>
  )
}
