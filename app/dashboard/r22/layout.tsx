"use client"

import React, { useEffect, useState } from "react"
import { useRouter } from "next/navigation"
import AppShell, { GoLiveLink } from "@/components/shell/AppShell"
import { supabase } from "@/lib/supabase"
import { businessColor } from "@/lib/business-color"
import { LayoutDashboard, Phone, Calendar, Users, Receipt, BarChart2, DollarSign, UserSquare, Heart, Gift, ClipboardList, Clock, Megaphone, Star, Zap, FileText, CalendarDays, Tag, MessageSquare } from "lucide-react"

type NavItem = { href: string; label: string; Icon: React.ElementType; exact?: boolean }

const NAV_ITEMS: NavItem[] = [
  { href: "/dashboard/r22", label: "Overview", Icon: LayoutDashboard, exact: true },
  { href: "/dashboard/r22/calls", label: "AI Calls", Icon: Phone },
  { href: "/dashboard/r22/schedule", label: "Schedule", Icon: Calendar },
  { href: "/dashboard/r22/customers", label: "Customers", Icon: Users },
  { href: "/dashboard/r22/waivers-&-health", label: "Waivers & Health", Icon: Heart },
  { href: "/dashboard/r22/progress-logs", label: "Progress Logs", Icon: FileText },
  { href: "/dashboard/r22/programs-&-packages", label: "Programs & Packages", Icon: Zap },
  { href: "/dashboard/r22/corporate-&-groups", label: "Corporate & Groups", Icon: Tag },
  { href: "/dashboard/r22/analytics",  label: "Analytics",     Icon: BarChart2 },
  { href: "/dashboard/r22/expenses",   label: "Expenses",      Icon: DollarSign },
  { href: "/dashboard/r22/staff",      label: "Staff",         Icon: UserSquare },
  { href: "/dashboard/r22/timecards",  label: "Timecards",     Icon: Clock },
  { href: "/dashboard/r22/loyalty",    label: "Loyalty",       Icon: Gift },
  { href: "/dashboard/r22/retention",  label: "Retention",     Icon: Heart },
  { href: "/dashboard/r22/prep-sheet", label: "Prep Sheet",    Icon: ClipboardList },
  { href: "/dashboard/r22/marketing",  label: "Marketing",     Icon: Megaphone },
  { href: "/dashboard/r22/reviews",    label: "Reviews",       Icon: Star },
  { href: "/dashboard/r22/brain",      label: "Business Brain",Icon: Zap },
  { href: "/dashboard/r22/sms", label: "Text campaigns", Icon: MessageSquare },
]

export default function R22Layout({ children }: { children: React.ReactNode }) {
  const router = useRouter()
  const [email, setEmail] = useState("")
  const [color, setColor] = useState(businessColor(null))
  const [brandName, setBrandName] = useState("R22")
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
