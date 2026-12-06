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
  Star,
  Users,
  CalendarDays,
  Brain,
  HeartHandshake,
  Clock,
  MessageSquare,
  Receipt,
  BarChart2,
  Megaphone,
  Package,
  Stethoscope,
  Syringe,
  Pill,
  UserCheck,
  CreditCard,
  FlaskConical,
  ClipboardList,
} from "lucide-react"

const BLUE = "#0ea5e9"
const BLUE_DARK = "#0c1a2e"

const navItems: { href: string; label: string; Icon: React.ElementType; exact?: boolean }[] = [
  { href: "/dashboard/clinic",                    label: "Overview",          Icon: LayoutDashboard,  exact: true },
  { href: "/dashboard/clinic/setup",             label: "Setup Guide",       Icon: ClipboardList },
  { href: "/dashboard/clinic/appointments",       label: "Appointments",      Icon: CalendarCheck },
  { href: "/dashboard/clinic/patients",           label: "Patients",          Icon: UserCheck },
  { href: "/dashboard/clinic/vaccinations",       label: "Vaccinations",      Icon: Syringe },
  { href: "/dashboard/clinic/medications",        label: "Medications",       Icon: Pill },
  { href: "/dashboard/clinic/staff",              label: "Staff",             Icon: Users },
  { href: "/dashboard/clinic/timecards",          label: "Timecards",         Icon: Clock },
  { href: "/dashboard/clinic/inventory",          label: "Inventory",         Icon: Package },
  { href: "/dashboard/clinic/expenses",           label: "Expenses",          Icon: Receipt },
  { href: "/dashboard/clinic/billing",            label: "Billing",           Icon: CreditCard },
  { href: "/dashboard/clinic/calls",              label: "Call Logs",         Icon: Phone },
  { href: "/dashboard/clinic/sms",               label: "SMS Campaigns",     Icon: MessageSquare },
  { href: "/dashboard/clinic/reviews",            label: "Reviews",           Icon: Star },
  { href: "/dashboard/clinic/retention",          label: "Retention",         Icon: HeartHandshake },
  { href: "/dashboard/clinic/analytics",          label: "Analytics",         Icon: BarChart2 },
  { href: "/dashboard/clinic/brain",              label: "Business Brain",    Icon: Brain },
  { href: "/dashboard/clinic/marketing",          label: "Marketing",         Icon: Megaphone,        exact: true },
]

export default function ClinicLayout({ children }: { children: React.ReactNode }) {
  usePushNotifications()
  const [email, setEmail] = useState("")
  const [checking, setChecking] = useState(true)
  const [tenantId, setTenantId] = useState<string | null>(null)
  const [bizName, setBizName] = useState("")

  useEffect(() => {
    supabase.auth.getUser().then(async ({ data }) => {
      if (!data.user) { window.location.href = "/login"; return }
      const { data: profile } = await supabase.from("profiles").select("role, tenant_id").eq("id", data.user.id).single()
      if (!profile || (profile.role !== "clinic" && profile.role !== "admin")) {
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

  useEffect(() => {
    const channel = supabase.channel("clinic-appts")
      .on("postgres_changes", { event: "INSERT", schema: "public", table: "clinic_appointments" }, () => {})
      .subscribe()
    return () => { supabase.removeChannel(channel) }
  }, [])

  async function signOut() {
    await supabase.auth.signOut()
    window.location.href = "/login"
  }

  const bottomNavItems = [
    { href: "/dashboard/clinic", label: "Home", Icon: LayoutDashboard, exact: true },
    { href: "/dashboard/clinic/appointments", label: "Bookings", Icon: CalendarCheck },
    { href: "/dashboard/clinic/patients", label: "Patients", Icon: UserCheck },
    { href: "/dashboard/clinic/staff", label: "Staff", Icon: Users },
  ]
  return (
    <AppShell ready={!checking} brand={{ name: bizName || "ClinicAI", subtitle: "ClinicAI" }} accent={businessColor(tenantId)}
      nav={[{ items: navItems.map((i) => ({ ...i, exact: i.href === "/dashboard/clinic" || ("exact" in i && !!i.exact) })) }]} tabs={bottomNavItems} email={email} onSignOut={signOut}>
      {checking ? null : children}
    </AppShell>
  )
}
