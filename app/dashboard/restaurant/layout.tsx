"use client"

import { isIosApp } from "@/lib/native"
import { useEffect, useState } from "react"
import { usePathname } from "next/navigation"
import AppShell, { type ShellNavGroup } from "@/components/shell/AppShell"
import { businessColor } from "@/lib/business-color"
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
  CheckSquare,
  CreditCard,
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

export default function RestaurantLayout({ children }: { children: React.ReactNode }) {
  const pathname = usePathname()
  usePushNotifications()
  const [iosApp, setIosApp] = useState(false)
  useEffect(() => { setIosApp(isIosApp()) }, [])
  const [email, setEmail] = useState("")
  const [businessName, setBusinessName] = useState("")
  const [tenantId, setTenantId] = useState<string | null>(null)
  const [checking, setChecking] = useState(true)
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
      setTenantId(profile?.tenant_id ?? null)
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

  async function signOut() {
    await supabase.auth.signOut()
    window.location.href = "/login"
  }

  async function openBilling() {
    const { data: { session } } = await supabase.auth.getSession()
    if (!session?.access_token) return
    const res = await fetch("/api/stripe/portal", { method: "POST", headers: { Authorization: `Bearer ${session.access_token}` } })
    const data = await res.json()
    if (data.url) window.location.href = data.url
  }

  const NAV: ShellNavGroup[] = [
    { label: "Today", items: pick("Overview", "Setup Guide", "Live Sales") },
    { label: "Service", items: pick("Orders", "Floor View", "Reservations") },
    { label: "Kitchen", items: pick("Menu", "Inventory", "Prep Sheet", "Waste Log") },
    { label: "Guests", items: pick("Customers", "Loyalty", "Retention", "Enquiries", "Reviews") },
    { label: "Marketing", items: pick("Marketing", "SMS Campaigns", "Call Logs") },
    { label: "Business", items: pick("Analytics", "Expenses", "Business Brain", "Staff", "Time Cards") },
  ]

  const notice = (text: string, cta: string, urgent: boolean) => (
    <div style={{ margin: "12px 16px 0", borderRadius: 18, padding: "10px 16px", display: "flex", alignItems: "center", justifyContent: "space-between", flexWrap: "wrap", gap: 8,
      background: urgent ? "rgba(255,69,58,0.12)" : "rgba(255,159,10,0.12)", border: `1px solid ${urgent ? "rgba(255,69,58,0.35)" : "rgba(255,159,10,0.35)"}` }}>
      <div style={{ fontSize: 13, fontWeight: 600, color: urgent ? "#ff6961" : "#ffb340" }}>{text}</div>
      {!iosApp && <button onClick={openBilling} style={{ background: urgent ? "#d70015" : "#c93400", border: "none", borderRadius: 999, padding: "6px 14px", color: "#fff", fontSize: 12, fontWeight: 600, cursor: "pointer" }}>{cta}</button>}
    </div>
  )
  // Trial and payment notices point to paying outside Apple: never in the iOS app (App Store rule 3.1.1).
  const banner = iosApp ? null : subStatus === "past_due"
    ? notice("Payment failed. Update your card to keep access.", "Update card", true)
    : subStatus === "trialing" && trialDaysLeft !== null && trialDaysLeft <= 7
      ? notice(trialDaysLeft === 0 ? "Your free trial ends today" : `${trialDaysLeft} day${trialDaysLeft === 1 ? "" : "s"} left in your free trial`, "Add payment method", trialDaysLeft <= 2)
      : null

  return (
    <AppShell ready={!checking} brand={{ name: businessName || "RestoAI", subtitle: "Restaurant" }} accent={businessColor(tenantId)}
      nav={NAV} tabs={bottomNavItems} email={email} onSignOut={signOut} banner={banner}
      theme={theme} onToggleTheme={toggleTheme}
      accountExtras={!iosApp ? <button className="cls-mi" onClick={openBilling}><CreditCard size={15} aria-hidden /> Billing and plan</button> : null}>
      {checking ? null : children}
    </AppShell>
  )
}

const bottomNavItems = [
  { href: "/dashboard/restaurant", label: "Home", Icon: LayoutDashboard, exact: true },
  { href: "/dashboard/restaurant/orders", label: "Orders", Icon: UtensilsCrossed },
  { href: "/dashboard/restaurant/reservations", label: "Bookings", Icon: CalendarCheck },
  { href: "/dashboard/restaurant/crew", label: "Staff", Icon: Users },
]

function pick(...labels: string[]) {
  return labels.map((l) => navItems.find((n) => n.label === l)!).filter(Boolean)
}
