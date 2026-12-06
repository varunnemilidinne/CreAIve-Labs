"use client"

import React, { useEffect, useState } from "react"
import { useRouter } from "next/navigation"
import AppShell, { GoLiveLink } from "@/components/shell/AppShell"
import { supabase } from "@/lib/supabase"
import { businessColor } from "@/lib/business-color"
import { LayoutDashboard, Phone, Calendar, Users, Receipt, BarChart2, DollarSign, UserSquare, Heart, Gift, ClipboardList, Clock, Megaphone, Star, Zap, ShoppingCart, FileText } from "lucide-react"

type NavItem = { href: string; label: string; Icon: React.ElementType; exact?: boolean }

const NAV_ITEMS: NavItem[] = [
  { href: "/dashboard/indiabazar", label: "Overview", Icon: LayoutDashboard, exact: true },
  { href: "/dashboard/indiabazar/calls", label: "AI Calls", Icon: Phone },
  { href: "/dashboard/indiabazar/schedule", label: "Schedule", Icon: Calendar },
  { href: "/dashboard/indiabazar/customers", label: "Customers", Icon: Users },
  { href: "/dashboard/indiabazar/expiry-tracker", label: "Expiry Tracker", Icon: Zap },
  { href: "/dashboard/indiabazar/suppliers-&-orders", label: "Suppliers & Orders", Icon: ShoppingCart },
  { href: "/dashboard/indiabazar/festival-planner", label: "Festival Planner", Icon: Zap },
  { href: "/dashboard/indiabazar/customer-profiles", label: "Customer Profiles", Icon: Zap },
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
  const router = useRouter()
  const [email, setEmail] = useState("")
  const [color, setColor] = useState(businessColor(null))
  const [brandName, setBrandName] = useState("Indiabazar")
  const [ready, setReady] = useState(false)

  useEffect(() => {
    supabase.auth.getUser().then(async ({ data }) => {
      if (!data.user) { router.push("/login"); return }
      setEmail(data.user.email ?? "")
      const { data: profile } = await supabase.from("profiles").select("tenant_id").eq("id", data.user.id).single()
      if (!profile?.tenant_id) { setReady(true); return }
      setColor(businessColor(profile.tenant_id))
      const { data: settings } = await supabase.from("tenant_settings").select("dashboard_config").eq("tenant_id", profile.tenant_id).single()
      if (settings?.dashboard_config) {
        const cfg = settings.dashboard_config as { brandName?: string }
        if (cfg.brandName) setBrandName(cfg.brandName)
      }
      setReady(true)
    })
  }, [router])

  async function signOut() {
    await supabase.auth.signOut()
    router.push("/login")
  }

  return (
    <AppShell ready={ready} brand={{ name: brandName.trim(), subtitle: "CreAIve Labs" }} accent={color}
      nav={[{ items: NAV_ITEMS }]} email={email} onSignOut={signOut} footer={<GoLiveLink />}>
      {children}
    </AppShell>
  )
}
