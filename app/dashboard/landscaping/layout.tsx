"use client"

import { useEffect, useState } from "react"
import AppShell from "@/components/shell/AppShell"
import { businessColor } from "@/lib/business-color"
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
  usePushNotifications()
  const [email, setEmail] = useState("")
  const [checking, setChecking] = useState(true)
  const [tenantId, setTenantId] = useState<string | null>(null)
  const [bizName, setBizName] = useState("")

  useEffect(() => {
    supabase.auth.getUser().then(async ({ data }) => {
      if (!data.user) { window.location.href = "/login"; return }
      const { data: profile } = await supabase.from("profiles").select("role, tenant_id").eq("id", data.user.id).single()
      if (profile && profile.role !== "landscaping" && profile.role !== "admin") { window.location.href = "/login"; return }
      setEmail(data.user.email ?? "")
      if (profile?.tenant_id) {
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
    { href: "/dashboard/landscaping", label: "Home", Icon: LayoutDashboard, exact: true },
    { href: "/dashboard/landscaping/projects", label: "Projects", Icon: FolderKanban },
    { href: "/dashboard/landscaping/schedule", label: "Schedule", Icon: CalendarDays },
    { href: "/dashboard/landscaping/team", label: "Team", Icon: Users },
  ]
  return (
    <AppShell ready={!checking} brand={{ name: bizName || "LawnAI", subtitle: "LawnAI" }} accent={businessColor(tenantId)}
      nav={[{ items: navItems.map((i) => ({ ...i, exact: i.href === "/dashboard/landscaping" || ("exact" in i && !!i.exact) })) }]} tabs={bottomNavItems} email={email} onSignOut={signOut}>
      {checking ? null : children}
    </AppShell>
  )
}
