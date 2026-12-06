"use client"

import { useEffect, useState } from "react"
import AppShell from "@/components/shell/AppShell"
import { businessColor } from "@/lib/business-color"
import { supabase } from "@/lib/supabase"
import { usePushNotifications } from "@/lib/use-push"
import {
  LayoutDashboard, Briefcase, FileText, Receipt,
  Building2, Phone, Users, BookUser,
  Brain, HeartHandshake, Clock, MessageSquare, ClipboardList, Trash2,
  BarChart2, Gift, Megaphone, CalendarDays, Wrench,
} from "lucide-react"

const navItems: { href: string; label: string; Icon: React.ElementType; exact?: boolean }[] = [
  { href: "/dashboard/contractor", label: "Overview", Icon: LayoutDashboard },
  { href: "/dashboard/contractor/jobs", label: "Jobs", Icon: Briefcase },
  { href: "/dashboard/contractor/job-types", label: "Job Types", Icon: Wrench },
  { href: "/dashboard/contractor/estimates", label: "Estimates", Icon: FileText },
  { href: "/dashboard/contractor/invoices", label: "Invoices", Icon: Receipt },
  { href: "/dashboard/contractor/prep", label: "Prep Sheet", Icon: ClipboardList },
  { href: "/dashboard/contractor/expenses", label: "Expenses", Icon: Receipt },
  { href: "/dashboard/contractor/waste", label: "Waste Log", Icon: Trash2 },
  { href: "/dashboard/contractor/clients", label: "Clients", Icon: Building2 },
  { href: "/dashboard/contractor/customers", label: "Customer Memory", Icon: BookUser },
  { href: "/dashboard/contractor/retention", label: "Retention", Icon: HeartHandshake },
  { href: "/dashboard/contractor/analytics", label: "Analytics", Icon: BarChart2 },
  { href: "/dashboard/contractor/loyalty", label: "Loyalty", Icon: Gift },
  { href: "/dashboard/contractor/marketing", label: "Marketing", Icon: Megaphone, exact: true },
  { href: "/dashboard/contractor/calls", label: "Call Logs", Icon: Phone },
  { href: "/dashboard/contractor/sms", label: "SMS Campaigns", Icon: MessageSquare },
  { href: "/dashboard/contractor/brain", label: "Business Brain", Icon: Brain },
  { href: "/dashboard/contractor/timecards", label: "Time Cards", Icon: Clock },
  { href: "/dashboard/contractor/crew", label: "Staff", Icon: Users },
]

const ACCENT = "#4a9edd"
const ACCENT_BG = "#1a3a5c"

export default function ContractorLayout({ children }: { children: React.ReactNode }) {
  usePushNotifications()
  const [email, setEmail] = useState("")
  const [checking, setChecking] = useState(true)
  const [tenantId, setTenantId] = useState<string | null>(null)
  const [bizName, setBizName] = useState("")

  useEffect(() => {
    supabase.auth.getUser().then(async ({ data }) => {
      if (!data.user) { window.location.href = "/login"; return }
      const { data: profile } = await supabase.from("profiles").select("role, tenant_id").eq("id", data.user.id).single()
      if (!profile || (profile.role !== "contractor" && profile.role !== "admin")) {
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
    { href: "/dashboard/contractor", label: "Home", Icon: LayoutDashboard, exact: true },
    { href: "/dashboard/contractor/jobs", label: "Jobs", Icon: Briefcase },
    { href: "/dashboard/contractor/estimates", label: "Estimates", Icon: FileText },
    { href: "/dashboard/contractor/crew", label: "Staff", Icon: Users },
  ]
  return (
    <AppShell ready={!checking} brand={{ name: bizName || "HomePro", subtitle: "HomePro" }} accent={businessColor(tenantId)}
      nav={[{ items: navItems.map((i) => ({ ...i, exact: i.href === "/dashboard/contractor" || ("exact" in i && !!i.exact) })) }]} tabs={bottomNavItems} email={email} onSignOut={signOut}>
      {checking ? null : children}
    </AppShell>
  )
}
