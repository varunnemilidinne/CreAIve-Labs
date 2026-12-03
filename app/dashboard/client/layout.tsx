"use client"

import DeleteAccountLink from "@/components/DeleteAccountLink"
import { useEffect, useState } from "react"
import { usePathname } from "next/navigation"
import Link from "next/link"
import { supabase } from "@/lib/supabase"
import { LayoutDashboard, Phone, Image, Users, Star, MessageSquare, Brain } from "lucide-react"

const ACCENT = "#4a9edd"
const ACCENT_DARK = "#0d1f2d"

export default function ClientLayout({ children }: { children: React.ReactNode }) {
  const pathname = usePathname()
  const [email, setEmail]       = useState("")
  const [bizName, setBizName]   = useState("My Business")
  const [checking, setChecking] = useState(true)
  const [menuOpen, setMenuOpen] = useState(false)
  const [isMobile, setIsMobile] = useState(false)
  const [showChangePwd, setShowChangePwd] = useState(false)
  const [newPassword, setNewPassword]     = useState("")
  const [pwdMsg, setPwdMsg]               = useState<{ text: string; ok: boolean } | null>(null)
  const [pwdSaving, setPwdSaving]         = useState(false)

  useEffect(() => {
    const check = () => setIsMobile(window.innerWidth < 768)
    check()
    window.addEventListener("resize", check)
    return () => window.removeEventListener("resize", check)
  }, [])

  useEffect(() => {
    supabase.auth.getUser().then(async ({ data }) => {
      if (!data.user) { await supabase.auth.signOut({ scope: "local" }); window.location.href = "/login"; return }
      const { data: profile } = await supabase
        .from("profiles")
        .select("role, tenant_id, name")
        .eq("id", data.user.id)
        .single()
      // Redirect known types to their proper dashboards
      const knownRoles: Record<string, string> = {
        grooming: "/dashboard/grooming",
        restaurant: "/dashboard/restaurant",
        landscaping: "/dashboard/landscaping",
        contractor: "/dashboard/contractor",
        spa: "/dashboard/spa",
        clinic: "/dashboard/clinic",
        admin: "/dashboard",
        crew: "/crew",
        grooming_staff: "/crew", restaurant_staff: "/crew",
        landscaping_staff: "/crew", contractor_staff: "/crew",
        spa_staff: "/crew", clinic_staff: "/crew",
      }
      if (profile?.role && knownRoles[profile.role]) {
        window.location.href = knownRoles[profile.role]
        return
      }
      if (!profile) { await supabase.auth.signOut({ scope: "local" }); window.location.href = "/login"; return }
      // Load tenant name
      if (profile.tenant_id) {
        const { data: tenant } = await supabase
          .from("tenants")
          .select("name")
          .eq("id", profile.tenant_id)
          .single()
        if (tenant?.name) setBizName(tenant.name)
      } else if (profile.name) {
        setBizName(profile.name)
      }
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
    if (newPassword.length < 6) { setPwdMsg({ text: "Min 6 characters", ok: false }); return }
    setPwdSaving(true); setPwdMsg(null)
    const { error } = await supabase.auth.updateUser({ password: newPassword })
    if (error) { setPwdMsg({ text: error.message, ok: false }) }
    else { setPwdMsg({ text: "Password updated", ok: true }); setNewPassword(""); setShowChangePwd(false) }
    setPwdSaving(false)
  }

  const navItems = [
    { href: "/dashboard/client",           label: "Overview",       Icon: LayoutDashboard },
    { href: "/dashboard/client/calls",     label: "Call Logs",      Icon: Phone },
    { href: "/dashboard/client/photos",    label: "Marketing",      Icon: Image },
    { href: "/dashboard/client/customers", label: "Customers",      Icon: Users },
    { href: "/dashboard/client/reviews",   label: "Reviews",        Icon: Star },
    { href: "/dashboard/client/sms",       label: "SMS",            Icon: MessageSquare },
    { href: "/dashboard/client/brain",     label: "Business Brain", Icon: Brain },
  ]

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
      <div style={{ padding: "20px 20px 16px", paddingTop: "calc(env(safe-area-inset-top) + 20px)", borderBottom: "1px solid #111", display: "flex", alignItems: "center", justifyContent: "space-between" }}>
        <div>
          <div style={{ fontSize: 11, color: "#555", fontWeight: 600, letterSpacing: 0.5, textTransform: "uppercase", marginBottom: 2 }}>
            cre<span style={{ color: ACCENT }}>AI</span>ve Labs
          </div>
          <div style={{ fontSize: 14, fontWeight: 800, color: "#fff", lineHeight: 1.2 }}>{bizName}</div>
        </div>
        {isMobile && (
          <button onClick={() => setMenuOpen(false)} style={{ background: "none", border: "none", color: "#555", fontSize: 20, cursor: "pointer" }}>×</button>
        )}
      </div>

      <nav style={{ flex: 1, padding: "12px 10px", display: "flex", flexDirection: "column", gap: 2, overflowY: "auto" }}>
        {navItems.map(({ href, label, Icon }) => {
          const active = href === "/dashboard/client" ? pathname === "/dashboard/client" : pathname.startsWith(href)
          return (
            <Link key={href} href={href} style={{
              display: "flex", alignItems: "center", gap: 10, padding: "11px 12px",
              borderRadius: 8, textDecoration: "none", fontSize: 14,
              fontWeight: active ? 600 : 400,
              background: active ? ACCENT_DARK : "transparent",
              color: active ? "#fff" : "#666",
            }}>
              <Icon size={16} strokeWidth={active ? 2.5 : 1.8} color={active ? ACCENT : undefined} />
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
              <button type="submit" disabled={pwdSaving}
                style={{ flex: 1, background: ACCENT_DARK, border: `1px solid ${ACCENT}`, borderRadius: 6, padding: "7px 0", color: ACCENT, fontSize: 12, fontWeight: 600, cursor: "pointer", opacity: pwdSaving ? 0.6 : 1 }}>
                {pwdSaving ? "Saving..." : "Update"}
              </button>
              <button type="button" onClick={() => { setShowChangePwd(false); setNewPassword(""); setPwdMsg(null) }}
                style={{ background: "#111", border: "1px solid #222", borderRadius: 6, padding: "7px 10px", color: "#888", fontSize: 12, cursor: "pointer" }}>
                Cancel
              </button>
            </div>
          </form>
        )}
        {!showChangePwd && (
          <button onClick={() => setShowChangePwd(true)} style={{ background: "none", border: "none", color: "#555", fontSize: 11, cursor: "pointer", padding: "0 0 8px 0", textDecoration: "underline" }}>
            Change Password
          </button>
        )}
        <button onClick={signOut} style={{ width: "100%", background: "#111", border: "1px solid #1a1a1a", borderRadius: 8, padding: "10px 12px", color: "#888", fontSize: 13, cursor: "pointer", fontWeight: 600 }}>
          Sign Out
        </button>
<DeleteAccountLink />
      </div>
    </aside>
  )

  const bottomNavItems = [
    { href: "/dashboard/client",           label: "Home",     Icon: LayoutDashboard },
    { href: "/dashboard/client/calls",     label: "Calls",    Icon: Phone },
    { href: "/dashboard/client/customers", label: "Customers",Icon: Users },
    { href: "/dashboard/client/reviews",   label: "Reviews",  Icon: Star },
  ]

  return (
    <div style={{ display: "flex", minHeight: "100vh", background: "#030303" }}>
      <Sidebar />
      {isMobile && menuOpen && (
        <div onClick={() => setMenuOpen(false)} style={{ position: "fixed", inset: 0, background: "rgba(0,0,0,0.6)", zIndex: 99 }} />
      )}
      <main style={{ marginLeft: isMobile ? 0 : 240, flex: 1, minHeight: "100vh", width: "100%", paddingBottom: isMobile ? "calc(env(safe-area-inset-bottom) + 64px)" : undefined }}>
        {isMobile && (
          <div style={{ position: "sticky", top: 0, zIndex: 50, background: "#080808", borderBottom: "1px solid #111", padding: "14px 16px", paddingTop: "env(safe-area-inset-top)", display: "flex", alignItems: "center", justifyContent: "flex-start" }}>
            <div style={{ fontSize: 15, fontWeight: 800, color: "#fff" }}>{bizName}</div>
          </div>
        )}
        {children}
      </main>

      {isMobile && (
        <nav style={{ position: "fixed", bottom: 0, left: 0, right: 0, zIndex: 50, background: "#080808", borderTop: "1px solid #111", display: "flex", alignItems: "stretch", paddingBottom: "env(safe-area-inset-bottom)" }}>
          {bottomNavItems.map(({ href, label, Icon }) => {
            const active = href === "/dashboard/client" ? pathname === href : pathname.startsWith(href)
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
