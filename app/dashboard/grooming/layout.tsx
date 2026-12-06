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

const BROWN = "#c47a2b"
const BROWN_DARK = "#3a2010"

const navItems: { href: string; label: string; Icon: React.ElementType; exact?: boolean }[] = [
  { href: "/dashboard/grooming", label: "Overview", Icon: LayoutDashboard },
  { href: "/dashboard/grooming/sales", label: "Live Revenue", Icon: TrendingUp },
  { href: "/dashboard/grooming/services", label: "Services & Pricing", Icon: DollarSign },
  { href: "/dashboard/grooming/inventory", label: "Inventory", Icon: Package },
  { href: "/dashboard/grooming/schedule", label: "Schedule", Icon: CalendarDays },
  { href: "/dashboard/grooming/prep", label: "Prep Sheet", Icon: ClipboardList },
  { href: "/dashboard/grooming/expenses", label: "Expenses", Icon: Receipt },
  { href: "/dashboard/grooming/waste", label: "Waste Log", Icon: Trash2 },
  { href: "/dashboard/grooming/customers", label: "Customers", Icon: BookUser },
  { href: "/dashboard/grooming/retention", label: "Retention", Icon: HeartHandshake },
  { href: "/dashboard/grooming/predict", label: "Predict & Prevent", Icon: Sparkles },
  { href: "/dashboard/grooming/calls", label: "Call Logs", Icon: Phone },
  { href: "/dashboard/grooming/analytics", label: "Analytics", Icon: BarChart2 },
  { href: "/dashboard/grooming/loyalty", label: "Loyalty", Icon: Gift },
  { href: "/dashboard/grooming/marketing", label: "Marketing", Icon: Megaphone, exact: true },
  { href: "/dashboard/grooming/reviews", label: "Reviews", Icon: Star },
  { href: "/dashboard/grooming/sms", label: "SMS Campaigns", Icon: MessageSquare },
  { href: "/dashboard/grooming/brain", label: "Business Brain", Icon: Brain },
  { href: "/dashboard/grooming/timecards", label: "Time Cards", Icon: Clock },
  { href: "/dashboard/grooming/crew", label: "Staff", Icon: Users },
]

export default function GroomingLayout({ children }: { children: React.ReactNode }) {
  usePushNotifications()
  const [email, setEmail] = useState("")
  const [checking, setChecking] = useState(true)
  const [tenantId, setTenantId] = useState<string | null>(null)
  const [bizName, setBizName] = useState("")

  useEffect(() => {
    supabase.auth.getUser().then(async ({ data }) => {
      if (!data.user) { window.location.href = "/login"; return }
      const { data: profile } = await supabase.from("profiles").select("role, tenant_id").eq("id", data.user.id).single()
      if (!profile || (profile.role !== "grooming" && profile.role !== "admin")) {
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
    { href: "/dashboard/grooming", label: "Home", Icon: LayoutDashboard, exact: true },
    { href: "/dashboard/grooming/appointments", label: "Bookings", Icon: CalendarCheck },
    { href: "/dashboard/grooming/customers", label: "Clients", Icon: BookUser },
    { href: "/dashboard/grooming/crew", label: "Staff", Icon: Users },
  ]
  return (
    <AppShell ready={!checking} brand={{ name: bizName || "WoofAI", subtitle: "WoofAI" }} accent={businessColor(tenantId)}
      nav={[{ items: navItems.map((i) => ({ ...i, exact: i.href === "/dashboard/grooming" || ("exact" in i && !!i.exact) })) }]} tabs={bottomNavItems} email={email} onSignOut={signOut}>
      {checking ? null : children}
    </AppShell>
  )
}
