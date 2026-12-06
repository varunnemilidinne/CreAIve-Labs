"use client"

import { useEffect, useState } from "react"
import AppShell from "@/components/shell/AppShell"
import { businessColor } from "@/lib/business-color"
import { supabase } from "@/lib/supabase"
import { usePushNotifications } from "@/lib/use-push"
import {
  LayoutDashboard,
  CalendarCheck,
  Phone,
  Image,
  Star,
  Users,
  BookUser,
  CalendarDays,
  Brain,
  HeartHandshake,
  Sparkles,
  Clock,
  MessageSquare,
  ClipboardList,
  Receipt,
  TrendingUp,
  Trash2,
  BarChart2,
  Gift,
  Megaphone,
  DollarSign,
  Package,
} from "lucide-react"

const PURPLE = "#9b6dca"
const PURPLE_DARK = "#1a0f2e"

const navItems: { href: string; label: string; Icon: React.ElementType; exact?: boolean }[] = [
  { href: "/dashboard/spa", label: "Overview", Icon: LayoutDashboard, exact: true },
  { href: "/dashboard/spa/sales", label: "Live Revenue", Icon: TrendingUp },
  { href: "/dashboard/spa/services", label: "Services & Pricing", Icon: DollarSign },
  { href: "/dashboard/spa/inventory", label: "Inventory", Icon: Package },
  { href: "/dashboard/spa/crew", label: "Therapists", Icon: Users },
  { href: "/dashboard/spa/timecards", label: "Timecards", Icon: Clock },
  { href: "/dashboard/spa/prep", label: "Prep Sheet", Icon: ClipboardList },
  { href: "/dashboard/spa/expenses", label: "Expenses", Icon: Receipt },
  { href: "/dashboard/spa/waste", label: "Waste Log", Icon: Trash2 },
  { href: "/dashboard/spa/customers", label: "Customers", Icon: BookUser },
  { href: "/dashboard/spa/retention", label: "Retention", Icon: HeartHandshake },
  { href: "/dashboard/spa/calls", label: "Call Logs", Icon: Phone },
  { href: "/dashboard/spa/analytics", label: "Analytics", Icon: BarChart2 },
  { href: "/dashboard/spa/loyalty", label: "Loyalty", Icon: Gift },
  { href: "/dashboard/spa/marketing", label: "Marketing", Icon: Megaphone, exact: true },
  { href: "/dashboard/spa/reviews", label: "Reviews", Icon: Star },
  { href: "/dashboard/spa/sms", label: "SMS Campaigns", Icon: MessageSquare },
  { href: "/dashboard/spa/brain", label: "Business Brain", Icon: Brain },
]

export default function SpaLayout({ children }: { children: React.ReactNode }) {
  usePushNotifications()
  const [email, setEmail] = useState("")
  const [checking, setChecking] = useState(true)
  const [tenantId, setTenantId] = useState<string | null>(null)
  const [bizName, setBizName] = useState("")

  useEffect(() => {
    supabase.auth.getUser().then(async ({ data }) => {
      if (!data.user) { window.location.href = "/login"; return }
      const { data: profile } = await supabase.from("profiles").select("role, tenant_id").eq("id", data.user.id).single()
      if (!profile || (profile.role !== "spa" && profile.role !== "admin")) {
        window.location.href = "/login"
        return
      }
      setEmail(data.user.email ?? "")
      if (profile.tenant_id) {
        setTenantId(profile.tenant_id)
        const { data: tenant } = await supabase.from("tenants").select("name").eq("id", profile.tenant_id).maybeSingle()
        if (tenant?.name) setBizName(tenant.name)
      }
      setChecking(false)
    })
  }, [])

  async function signOut() {
    await supabase.auth.signOut()
    window.location.href = "/login"
  }

  const bottomNavItems = [
    { href: "/dashboard/spa", label: "Home", Icon: LayoutDashboard, exact: true },
    { href: "/dashboard/spa/appointments", label: "Bookings", Icon: CalendarCheck },
    { href: "/dashboard/spa/customers", label: "Clients", Icon: BookUser },
    { href: "/dashboard/spa/crew", label: "Therapists", Icon: Users },
  ]
  return (
    <AppShell ready={!checking} brand={{ name: bizName || "SpaAI", subtitle: "SpaAI" }} accent={businessColor(tenantId)}
      nav={[{ items: navItems.map((i) => ({ ...i, exact: i.href === "/dashboard/spa" || ("exact" in i && !!i.exact) })) }]} tabs={bottomNavItems} email={email} onSignOut={signOut}>
      {checking ? null : children}
    </AppShell>
  )
}
