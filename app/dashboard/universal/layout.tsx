"use client"

import DeleteAccountLink from "@/components/DeleteAccountLink"
import { useEffect, useState } from "react"
import { usePathname, useRouter } from "next/navigation"
import Link from "next/link"
import { supabase } from "@/lib/supabase"
import {
  LayoutDashboard, Phone, Users, Package, Calendar, Briefcase,
  UserSquare, Receipt, BarChart2, Star, MessageSquare, LogOut,
  Menu, X, ChevronRight, Tag, Megaphone, CalendarDays,
} from "lucide-react"

const ICON_MAP: Record<string, React.ElementType> = {
  overview: LayoutDashboard, calls: Phone, customers: Users,
  inventory: Package, appointments: Calendar, jobs: Briefcase,
  staff: UserSquare, expenses: Receipt, analytics: BarChart2,
  reviews: Star, sms: MessageSquare, services: Tag,
  schedule: CalendarDays, marketing: Megaphone,
}

export interface DashConfig {
  color: string
  icon: string
  brandName: string
  businessType: string
  welcomeMessage?: string
  terminology: {
    customer: string; customers: string
    appointment: string; appointments: string
    job: string; jobs: string
    inventory: string; staff: string
  }
  sections: { id: string; label: string; show: boolean }[]
  overviewCards: { label: string; metric: string; color: string }[]
}

export default function UniversalLayout({ children }: { children: React.ReactNode }) {
  const pathname = usePathname()
  const router = useRouter()
  const [email, setEmail] = useState("")
  const [config, setConfig] = useState<DashConfig | null>(null)
  const [menuOpen, setMenuOpen] = useState(false)
  const [isMobile, setIsMobile] = useState(false)
  const [tenantName, setTenantName] = useState("")
  const [tenantId, setTenantId] = useState("")

  useEffect(() => {
    const check = () => setIsMobile(window.innerWidth < 768)
    check()
    window.addEventListener("resize", check)
    return () => window.removeEventListener("resize", check)
  }, [])

  useEffect(() => {
    supabase.auth.getUser().then(async ({ data }) => {
      if (!data.user) { window.location.href = "/login"; return }
      setEmail(data.user.email ?? "")
      const { data: profile } = await supabase.from("profiles").select("tenant_id, name").eq("id", data.user.id).single()
      if (!profile?.tenant_id) return
      setTenantId(profile.tenant_id)
      if (profile.name) setTenantName(profile.name) // RLS-safe fallback
      const { data: tenant } = await supabase.from("tenants").select("name").eq("id", profile.tenant_id).single()
      if (tenant?.name) setTenantName(tenant.name) // prefer tenants.name
      const { data: settings } = await supabase
        .from("tenant_settings").select("dashboard_config")
        .eq("tenant_id", profile.tenant_id).single()
      if (settings?.dashboard_config) setConfig(settings.dashboard_config as DashConfig)
    })
  }, [])

  async function signOut() {
    await supabase.auth.signOut()
    router.push("/login")
  }

  const color = config?.color ?? "#6366f1"
  const brandName = config?.brandName ?? "My Business AI"
  const rawSections = config?.sections?.filter(s => s.show) ?? [
    { id: "overview", label: "Overview" },
    { id: "calls", label: "AI Calls" },
    { id: "schedule", label: "Schedule" },
    { id: "customers", label: "Customers" },
    { id: "services", label: "Services & Pricing" },
    { id: "marketing", label: "Marketing" },
    { id: "expenses", label: "Expenses" },
    { id: "analytics", label: "Analytics" },
  ]
  const sections = rawSections

  const navItems = sections.map((s: any) => ({
    href: s.id === "overview" ? "/dashboard/universal" : `/dashboard/universal/${s.id}`,
    label: s.label,
    Icon: ICON_MAP[s.id] ?? LayoutDashboard,
    exact: s.id === "overview",
  }))

  function isActive(href: string, exact?: boolean) {
    return exact ? pathname === href : pathname.startsWith(href)
  }

  const Sidebar = () => (
    <aside style={{
      width: 224, flexShrink: 0, background: "#070707", borderRight: "1px solid #0e0e0e",
      display: "flex", flexDirection: "column", height: "100vh", position: "sticky", top: 0,
      paddingTop: `calc(env(safe-area-inset-top) + 20px)`,
    }}>
      {/* Brand */}
      <div style={{ padding: "0 16px 18px", borderBottom: "1px solid #0e0e0e" }}>
        <div style={{ display: "flex", alignItems: "center", gap: 10, marginBottom: tenantId ? 8 : 0 }}>
          <div style={{ width: 32, height: 32, background: "linear-gradient(135deg,#cc2020,#ff4444)", borderRadius: 8, display: "flex", alignItems: "center", justifyContent: "center", fontWeight: 900, fontSize: 15, color: "#fff", flexShrink: 0 }}>C</div>
          <div>
            <div style={{ fontSize: 10, color: "#444", letterSpacing: 0.8, textTransform: "uppercase", fontWeight: 600, lineHeight: 1 }}>creAIveLabs</div>
            <div style={{ fontWeight: 800, fontSize: 13, color: "#fff", lineHeight: 1.3, marginTop: 2 }}>
              {tenantName || config?.brandName || "Your Business"}
            </div>
          </div>
        </div>
        {tenantId && (
          <div style={{ fontSize: 10, color: "#222", fontFamily: "monospace", letterSpacing: 0.3 }}>
            {tenantId.slice(0, 8).toUpperCase()}
          </div>
        )}
      </div>

      {/* Nav */}
      <nav style={{ flex: 1, overflowY: "auto", padding: "10px 8px" }}>
        {navItems.map(({ href, label, Icon, exact }) => {
          const active = isActive(href, exact)
          return (
            <Link key={href} href={href} style={{ textDecoration: "none" }}>
              <div style={{
                display: "flex", alignItems: "center", gap: 10, padding: "9px 10px", borderRadius: 10, marginBottom: 2,
                background: active ? `${color}18` : "transparent",
                color: active ? color : "#555", transition: "all 0.15s",
              }}>
                <Icon size={15} />
                <span style={{ fontSize: 13, fontWeight: active ? 700 : 500 }}>{label}</span>
              </div>
            </Link>
          )
        })}
      </nav>

      {/* Footer */}
      <div style={{ padding: "12px 16px", borderTop: "1px solid #0e0e0e", paddingBottom: `calc(env(safe-area-inset-bottom) + 16px)` }}>
        <a
          href="mailto:hello@creaivelabs.com?subject=Ready to go live&body=Hi, I'd like to activate my platform for my business."
          style={{ display: "block", background: "linear-gradient(135deg,#e05555,#c0392b)", color: "#fff", textDecoration: "none", borderRadius: 8, padding: "10px 14px", textAlign: "center", fontSize: 12, fontWeight: 700, marginBottom: 12 }}
        >
          Ready to go live? Contact us
        </a>
        <div style={{ fontSize: 11, color: "#2a2a2a", marginBottom: 8, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>{email}</div>
        <button onClick={signOut} style={{ display: "flex", alignItems: "center", gap: 8, background: "none", border: "none", color: "#333", fontSize: 12, cursor: "pointer", padding: 0 }}>
          <LogOut size={13} /> Sign Out
        </button>
<DeleteAccountLink />
      </div>
    </aside>
  )

  if (isMobile) {
    return (
      <div style={{ minHeight: "100vh", background: "#030303", color: "#fff" }}>
        <div style={{ position: "sticky", top: 0, zIndex: 50, background: "#080808", borderBottom: "1px solid #111", display: "flex", alignItems: "center", justifyContent: "space-between", padding: "12px 16px", paddingTop: `calc(env(safe-area-inset-top) + 12px)` }}>
          <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
            <div style={{ width: 28, height: 28, background: "linear-gradient(135deg,#cc2020,#ff4444)", borderRadius: 7, display: "flex", alignItems: "center", justifyContent: "center", fontWeight: 900, fontSize: 13, color: "#fff" }}>C</div>
            <div>
              <div style={{ fontSize: 9, color: "#444", textTransform: "uppercase", letterSpacing: 0.8, fontWeight: 600, lineHeight: 1 }}>creAIveLabs</div>
              <div style={{ fontWeight: 800, fontSize: 13, color: "#fff", lineHeight: 1.2 }}>{tenantName || config?.brandName || "Your Business"}</div>
            </div>
          </div>
          <button onClick={() => setMenuOpen(o => !o)} style={{ background: "none", border: "none", color: "#666", cursor: "pointer" }}>
            {menuOpen ? <X size={20} /> : <Menu size={20} />}
          </button>
        </div>

        {menuOpen && (
          <div style={{ position: "fixed", inset: 0, zIndex: 40, background: "#030303", paddingTop: 60, overflowY: "auto" }}>
            {navItems.map(({ href, label, Icon, exact }) => {
              const active = isActive(href, exact)
              return (
                <Link key={href} href={href} style={{ textDecoration: "none" }} onClick={() => setMenuOpen(false)}>
                  <div style={{ display: "flex", alignItems: "center", gap: 14, padding: "16px 24px", borderBottom: "1px solid #0a0a0a", color: active ? color : "#555" }}>
                    <Icon size={18} />
                    <span style={{ fontSize: 15, fontWeight: active ? 700 : 500 }}>{label}</span>
                    <ChevronRight size={14} style={{ marginLeft: "auto", opacity: 0.3 }} />
                  </div>
                </Link>
              )
            })}
            <a
              href="mailto:hello@creaivelabs.com?subject=Ready to go live&body=Hi, I'd like to activate my platform for my business."
              style={{ display: "block", background: "linear-gradient(135deg,#e05555,#c0392b)", color: "#fff", textDecoration: "none", padding: "16px 24px", textAlign: "center", fontSize: 14, fontWeight: 700, borderTop: "1px solid #111" }}
              onClick={() => setMenuOpen(false)}
            >
              Ready to go live? Contact us
            </a>
            <button onClick={signOut} style={{ display: "flex", alignItems: "center", gap: 14, padding: "16px 24px", width: "100%", background: "none", border: "none", borderTop: "1px solid #111", color: "#444", cursor: "pointer", fontSize: 15 }}>
              <LogOut size={18} /> Sign Out
            </button>
<DeleteAccountLink />
          </div>
        )}
        <main style={{ paddingBottom: "calc(env(safe-area-inset-bottom) + 20px)" }}>{children}</main>
      </div>
    )
  }

  return (
    <div style={{ display: "flex", minHeight: "100vh", background: "#030303", color: "#fff" }}>
      <Sidebar />
      <main style={{ flex: 1, overflowY: "auto" }}>{children}</main>
    </div>
  )
}
