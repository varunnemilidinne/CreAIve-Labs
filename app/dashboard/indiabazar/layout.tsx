"use client"

import DeleteAccountLink from "@/components/DeleteAccountLink"
import React, { useEffect, useState } from "react"
import { usePathname, useRouter } from "next/navigation"
import Link from "next/link"
import { supabase } from "@/lib/supabase"
import { LayoutDashboard, Phone, Calendar, Users, Receipt, BarChart2, DollarSign, UserSquare, Heart, Gift, ClipboardList, Clock, Megaphone, Star, Zap, LogOut, Menu, X, ChevronRight, ShoppingCart, FileText } from "lucide-react"

type NavItem = { href: string; label: string; Icon: React.ElementType; exact?: boolean }

const NAV_ITEMS: NavItem[] = [
  { href: "/dashboard/indiabazar", label: "Overview", Icon: LayoutDashboard, exact: true },
  { href: "/dashboard/indiabazar/calls", label: "AI Calls", Icon: Phone },
  { href: "/dashboard/indiabazar/schedule", label: "Schedule", Icon: Calendar },
  { href: "/dashboard/indiabazar/customers", label: "Customers", Icon: Users },
  { href: "/dashboard/indiabazar/invoices", label: "Invoices", Icon: Receipt },
  { href: "/dashboard/indiabazar/expiry-tracker", label: "Expiry Tracker", Icon: Zap },
  { href: "/dashboard/indiabazar/suppliers-&-orders", label: "Suppliers & Orders", Icon: ShoppingCart },
  { href: "/dashboard/indiabazar/special-orders", label: "Special Orders", Icon: ShoppingCart },
  { href: "/dashboard/indiabazar/festival-planner", label: "Festival Planner", Icon: Zap },
  { href: "/dashboard/indiabazar/customer-profiles", label: "Customer Profiles", Icon: Zap },
  { href: "/dashboard/indiabazar/receiving-log", label: "Receiving Log", Icon: FileText },
  { href: "/dashboard/indiabazar/broadcasts", label: "Broadcasts", Icon: Zap },
  { href: "/dashboard/indiabazar/analytics",  label: "Analytics",     Icon: BarChart2 },
  { href: "/dashboard/indiabazar/expenses",   label: "Expenses",      Icon: DollarSign },
  { href: "/dashboard/indiabazar/staff",      label: "Staff",         Icon: UserSquare },
  { href: "/dashboard/indiabazar/timecards",  label: "Timecards",     Icon: Clock },
  { href: "/dashboard/indiabazar/loyalty",    label: "Loyalty",       Icon: Gift },
  { href: "/dashboard/indiabazar/retention",  label: "Retention",     Icon: Heart },
  { href: "/dashboard/indiabazar/prep-sheet", label: "Prep Sheet",    Icon: ClipboardList },
  { href: "/dashboard/indiabazar/marketing",  label: "Marketing",     Icon: Megaphone },
  { href: "/dashboard/indiabazar/reviews",    label: "Reviews",       Icon: Star },
  { href: "/dashboard/indiabazar/brain",      label: "Business Brain",Icon: Zap },
]

export default function IndiabazarLayout({ children }: { children: React.ReactNode }) {
  const pathname = usePathname()
  const router = useRouter()
  const [email, setEmail] = useState("")
  const [color, setColor] = useState("#FF6B00")
  const [brandName, setBrandName] = useState("Indiabazar")
  const [menuOpen, setMenuOpen] = useState(false)
  const [isMobile, setIsMobile] = useState(false)

  useEffect(() => {
    const check = () => setIsMobile(window.innerWidth < 768)
    check()
    window.addEventListener("resize", check)
    return () => window.removeEventListener("resize", check)
  }, [])

  useEffect(() => {
    supabase.auth.getUser().then(async ({ data }) => {
      if (!data.user) { router.push("/login"); return }
      setEmail(data.user.email ?? "")
      const { data: profile } = await supabase.from("profiles").select("tenant_id").eq("id", data.user.id).single()
      if (!profile?.tenant_id) return
      const { data: settings } = await supabase.from("tenant_settings").select("dashboard_config").eq("tenant_id", profile.tenant_id).single()
      if (settings?.dashboard_config) {
        const cfg = settings.dashboard_config as { color?: string; brandName?: string }
        if (cfg.color) setColor(cfg.color)
        if (cfg.brandName) setBrandName(cfg.brandName)
      }
    })
  }, [router])

  async function signOut() {
    await supabase.auth.signOut()
    router.push("/login")
  }

  function isActive(href: string, exact?: boolean) {
    return exact ? pathname === href : pathname.startsWith(href)
  }

  if (isMobile) {
    return (
      <div style={{ minHeight: "100vh", background: "#030303", color: "#fff" }}>
        <div style={{ position: "sticky", top: 0, zIndex: 50, background: "#080808", borderBottom: "1px solid #111", display: "flex", alignItems: "center", justifyContent: "space-between", padding: "12px 16px", paddingTop: "calc(env(safe-area-inset-top) + 12px)" }}>
          <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
            <div style={{ width: 28, height: 28, background: "linear-gradient(135deg,#cc2020,#ff4444)", borderRadius: 7, display: "flex", alignItems: "center", justifyContent: "center", fontWeight: 900, fontSize: 13, color: "#fff" }}>C</div>
            <div>
              <div style={{ fontSize: 9, color: "#444", textTransform: "uppercase", letterSpacing: 0.8, fontWeight: 600, lineHeight: 1 }}>creAIveLabs</div>
              <div style={{ fontWeight: 800, fontSize: 13, color: "#fff", lineHeight: 1.2 }}>{brandName}</div>
            </div>
          </div>
          <button onClick={() => setMenuOpen(o => !o)} style={{ background: "none", border: "none", color: "#666", cursor: "pointer" }}>
            {menuOpen ? <X size={20} /> : <Menu size={20} />}
          </button>
        </div>
        {menuOpen && (
          <div style={{ position: "fixed", inset: 0, zIndex: 40, background: "#030303", paddingTop: 60, overflowY: "auto" }}>
            {NAV_ITEMS.map(({ href, label, Icon, exact }) => {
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
            <a href="mailto:hello@creaivelabs.com?subject=Ready to go live&body=Hi, I'd like to activate my platform for my business." style={{ display: "block", background: "linear-gradient(135deg,#e05555,#c0392b)", color: "#fff", textDecoration: "none", padding: "16px 24px", textAlign: "center", fontSize: 14, fontWeight: 700, borderTop: "1px solid #111" }} onClick={() => setMenuOpen(false)}>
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
      <aside style={{ width: 224, flexShrink: 0, background: "#070707", borderRight: "1px solid #0e0e0e", display: "flex", flexDirection: "column", height: "100vh", position: "sticky", top: 0, paddingTop: "calc(env(safe-area-inset-top) + 20px)" }}>
        <div style={{ padding: "0 16px 18px", borderBottom: "1px solid #0e0e0e" }}>
          <div style={{ display: "flex", alignItems: "center", gap: 10 }}>
            <div style={{ width: 32, height: 32, background: "linear-gradient(135deg,#cc2020,#ff4444)", borderRadius: 8, display: "flex", alignItems: "center", justifyContent: "center", fontWeight: 900, fontSize: 15, color: "#fff", flexShrink: 0 }}>C</div>
            <div>
              <div style={{ fontSize: 10, color: "#444", letterSpacing: 0.8, textTransform: "uppercase", fontWeight: 600, lineHeight: 1 }}>creAIveLabs</div>
              <div style={{ fontWeight: 800, fontSize: 13, color: "#fff", lineHeight: 1.3, marginTop: 2 }}>{brandName}</div>
            </div>
          </div>
        </div>
        <nav style={{ flex: 1, overflowY: "auto", padding: "10px 8px" }}>
          {NAV_ITEMS.map(({ href, label, Icon, exact }) => {
            const active = isActive(href, exact)
            return (
              <Link key={href} href={href} style={{ textDecoration: "none" }}>
                <div style={{ display: "flex", alignItems: "center", gap: 10, padding: "9px 10px", borderRadius: 10, marginBottom: 2, background: active ? color + "18" : "transparent", color: active ? color : "#555", transition: "all 0.15s" }}>
                  <Icon size={15} />
                  <span style={{ fontSize: 13, fontWeight: active ? 700 : 500 }}>{label}</span>
                </div>
              </Link>
            )
          })}
        </nav>
        <div style={{ padding: "12px 16px", borderTop: "1px solid #0e0e0e", paddingBottom: "calc(env(safe-area-inset-bottom) + 16px)" }}>
          <a href="mailto:hello@creaivelabs.com?subject=Ready to go live&body=Hi, I'd like to activate my platform for my business." style={{ display: "block", background: "linear-gradient(135deg,#e05555,#c0392b)", color: "#fff", textDecoration: "none", borderRadius: 8, padding: "10px 14px", textAlign: "center", fontSize: 12, fontWeight: 700, marginBottom: 12 }}>
            Ready to go live? Contact us
          </a>
          <div style={{ fontSize: 11, color: "#2a2a2a", marginBottom: 8, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>{email}</div>
          <button onClick={signOut} style={{ display: "flex", alignItems: "center", gap: 8, background: "none", border: "none", color: "#333", fontSize: 12, cursor: "pointer", padding: 0 }}>
            <LogOut size={13} /> Sign Out
          </button>
<DeleteAccountLink />
        </div>
      </aside>
      <main style={{ flex: 1, overflowY: "auto" }}>{children}</main>
    </div>
  )
}
