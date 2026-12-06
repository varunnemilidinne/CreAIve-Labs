"use client"

import { useEffect, useState } from "react"
import AppShell from "@/components/shell/AppShell"
import { businessColor } from "@/lib/business-color"
import { supabase } from "@/lib/supabase"
import { LayoutDashboard, Phone, Image, Users, Star, MessageSquare, Brain } from "lucide-react"

const ACCENT = "#4a9edd"
const ACCENT_DARK = "#0d1f2d"

export default function ClientLayout({ children }: { children: React.ReactNode }) {
  const [email, setEmail]       = useState("")
  const [bizName, setBizName]   = useState("My Business")
  const [tenantId, setTenantId] = useState<string | null>(null)
  const [checking, setChecking] = useState(true)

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
        setTenantId(profile.tenant_id)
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

  async function signOut() {
    await supabase.auth.signOut()
    window.location.href = "/login"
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

  const bottomNavItems = [
    { href: "/dashboard/client",           label: "Home",     Icon: LayoutDashboard },
    { href: "/dashboard/client/calls",     label: "Calls",    Icon: Phone },
    { href: "/dashboard/client/customers", label: "Customers",Icon: Users },
    { href: "/dashboard/client/reviews",   label: "Reviews",  Icon: Star },
  ]
  return (
    <AppShell ready={!checking} brand={{ name: bizName || "My Business", subtitle: "CreAIve Labs" }} accent={businessColor(tenantId)}
      standard={false} nav={[{ items: navItems.map((i) => ({ ...i, exact: i.href === "/dashboard/client" || ("exact" in i && !!i.exact) })) }]} tabs={bottomNavItems} email={email} onSignOut={signOut}>
      {checking ? null : children}
    </AppShell>
  )
}
