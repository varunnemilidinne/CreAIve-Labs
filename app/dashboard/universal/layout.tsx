"use client"

import { useEffect, useState } from "react"
import { useRouter } from "next/navigation"
import AppShell, { GoLiveLink } from "@/components/shell/AppShell"
import { businessColor } from "@/lib/business-color"
import { supabase } from "@/lib/supabase"
import {
  LayoutDashboard, Phone, Users, Package, Calendar, Briefcase,
  UserSquare, Receipt, BarChart2, Star, MessageSquare,
  Tag, Megaphone, CalendarDays, Brain } from "lucide-react"

const ICON_MAP: Record<string, React.ElementType> = {
  overview: LayoutDashboard, calls: Phone, customers: Users,
  inventory: Package, appointments: Calendar, jobs: Briefcase,
  staff: UserSquare, expenses: Receipt, analytics: BarChart2,
  reviews: Star, sms: MessageSquare, services: Tag,
  schedule: CalendarDays, marketing: Megaphone, brain: Brain,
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
  const router = useRouter()
  const [email, setEmail] = useState("")
  const [config, setConfig] = useState<DashConfig | null>(null)
  const [ready, setReady] = useState(false)
  const [tenantName, setTenantName] = useState("")
  const [tenantId, setTenantId] = useState("")

  useEffect(() => {
    supabase.auth.getUser().then(async ({ data }) => {
      if (!data.user) { window.location.href = "/login"; return }
      setEmail(data.user.email ?? "")
      const { data: profile } = await supabase.from("profiles").select("tenant_id, name").eq("id", data.user.id).single()
      if (!profile?.tenant_id) { setReady(true); return }
      setTenantId(profile.tenant_id)
      if (profile.name) setTenantName(profile.name) // RLS-safe fallback
      const { data: tenant } = await supabase.from("tenants").select("name").eq("id", profile.tenant_id).single()
      if (tenant?.name) setTenantName(tenant.name) // prefer tenants.name
      const { data: settings } = await supabase
        .from("tenant_settings").select("dashboard_config")
        .eq("tenant_id", profile.tenant_id).single()
      if (settings?.dashboard_config) setConfig(settings.dashboard_config as DashConfig)
      setReady(true)
    })
  }, [])

  async function signOut() {
    await supabase.auth.signOut()
    router.push("/login")
  }

  const color = businessColor(tenantId)
  const DEFAULT_SECTIONS = [
    { id: "overview", label: "Overview" },
    { id: "calls", label: "AI Calls" },
    { id: "schedule", label: "Schedule" },
    { id: "customers", label: "Customers" },
    { id: "services", label: "Services & Pricing" },
    { id: "marketing", label: "Marketing" },
    { id: "expenses", label: "Expenses" },
    { id: "analytics", label: "Analytics" },
  ]
  // Section flags: show only sections switched on, only ones that have a page, each once,
  // with Overview always first. Order otherwise follows the account's saved order.
  const flagged = Array.isArray(config?.sections) ? config!.sections.filter((s) => s && s.show) : DEFAULT_SECTIONS
  const seen = new Set<string>()
  // The AI team is in every system: its pages are added even when this account's setup did not list them.
  // The owner hides what they do not use from Features in the account menu.
  const CORE_SECTIONS = [
    { id: "brain", label: "Ask your business" }, { id: "calls", label: "AI Calls" }, { id: "customers", label: "Customers" },
    { id: "reviews", label: "Reviews" }, { id: "marketing", label: "Marketing" }, { id: "sms", label: "Text campaigns" },
    { id: "expenses", label: "Expenses" }, { id: "analytics", label: "Reports" }, { id: "staff", label: "Team" },
  ]
  const sections = [{ id: "overview", label: "Overview" }, ...flagged.filter((s) => s.id !== "overview"),
    ...CORE_SECTIONS.filter((c) => !flagged.some((s) => s.id === c.id))]
    .filter((s) => ICON_MAP[s.id] && !seen.has(s.id) && seen.add(s.id))
    .map((s) => ({ id: s.id, label: s.label || s.id }))

  const navItems = sections.map((s) => ({
    href: s.id === "overview" ? "/dashboard/universal" : `/dashboard/universal/${s.id}`,
    label: s.label,
    Icon: ICON_MAP[s.id],
    exact: s.id === "overview",
  }))

  return (
    <AppShell ready={ready} brand={{ name: tenantName || config?.brandName || "Your Business", subtitle: "CreAIve Labs" }} accent={color}
      nav={[{ items: navItems }]} email={email} onSignOut={signOut} footer={<GoLiveLink />}>
      {children}
    </AppShell>
  )
}
