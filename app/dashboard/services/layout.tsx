"use client"

import { useEffect, useState } from "react"
import AppShell from "@/components/shell/AppShell"
import { businessColor } from "@/lib/business-color"
import { supabase } from "@/lib/supabase"
import {
  LayoutGrid, Star, Camera, MessageSquare,
  LayoutDashboard, UtensilsCrossed, Sprout, Hammer, Scissors,
} from "lucide-react"

const navItems = [
  { href: "/dashboard/services", label: "All Services", Icon: LayoutGrid },
  { href: "/dashboard/services/reviews", label: "Reviews", Icon: Star },
  { href: "/dashboard/services/photos", label: "Marketing", Icon: Camera },
  { href: "/dashboard/services/sms", label: "SMS Activity", Icon: MessageSquare },
]

const dashboardLinks = [
  { href: "/dashboard/master", label: "Master", Icon: LayoutDashboard },
  { href: "/dashboard/restaurant", label: "Restaurant", Icon: UtensilsCrossed },
  { href: "/dashboard/landscaping", label: "Landscaping", Icon: Sprout },
  { href: "/dashboard/contractor", label: "Contractor", Icon: Hammer },
  { href: "/dashboard/grooming", label: "Woof Gang", Icon: Scissors },
]

const ACCENT = "#8060e0"
const ACCENT_BG = "#1a1030"

export default function ServicesLayout({ children }: { children: React.ReactNode }) {
  const [email, setEmail] = useState("")
  const [checking, setChecking] = useState(true)
  const [tenantId, setTenantId] = useState<string | null>(null)
  const [bizName, setBizName] = useState("")

  useEffect(() => {
    supabase.auth.getUser().then(async ({ data }) => {
      if (!data.user) { window.location.href = "/login"; return }
      const { data: profile } = await supabase.from("profiles").select("role, tenant_id").eq("id", data.user.id).single()
      if (profile?.role !== "admin") { window.location.href = "/login"; return }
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

  return (
    <AppShell ready={!checking} brand={{ name: "CreAIve Services", subtitle: "Admin" }} accent={"#8060e0"}
      standard={false} nav={[{ items: navItems }, { label: "Dashboards", items: dashboardLinks }]} tabs={undefined} email={email} onSignOut={signOut}>
      {checking ? null : children}
    </AppShell>
  )
}
