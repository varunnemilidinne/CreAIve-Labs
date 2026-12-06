"use client"

import React, { useEffect, useState } from "react"
import { useRouter } from "next/navigation"
import AppShell, { GoLiveLink } from "@/components/shell/AppShell"
import { supabase } from "@/lib/supabase"
import { businessColor } from "@/lib/business-color"
import { LayoutDashboard, Phone, Calendar, Users, Receipt, BarChart2, DollarSign, UserSquare, Heart, Gift, ClipboardList, Clock, Megaphone, Star, Zap, Image, MessageSquare } from "lucide-react"

type NavItem = { href: string; label: string; Icon: React.ElementType; exact?: boolean }

const NAV_ITEMS: NavItem[] = [
  { href: "/dashboard/plumb", label: "Overview", Icon: LayoutDashboard, exact: true },
  { href: "/dashboard/plumb/calls", label: "AI Calls", Icon: Phone },
  { href: "/dashboard/plumb/schedule", label: "Schedule", Icon: Calendar },
  { href: "/dashboard/plumb/customers", label: "Customers", Icon: Users },
  { href: "/dashboard/plumb/job-photos", label: "Job Photos", Icon: Image },
  { href: "/dashboard/plumb/variations", label: "Variations", Icon: Zap },
  { href: "/dashboard/plumb/certificates", label: "Certificates", Icon: Zap },
  { href: "/dashboard/plumb/emergency-board", label: "Emergency Board", Icon: Zap },
  { href: "/dashboard/plumb/timesheets", label: "Timesheets", Icon: Zap },
  { href: "/dashboard/plumb/analytics",  label: "Analytics",     Icon: BarChart2 },
  { href: "/dashboard/plumb/expenses",   label: "Expenses",      Icon: DollarSign },
  { href: "/dashboard/plumb/staff",      label: "Staff",         Icon: UserSquare },
  { href: "/dashboard/plumb/timecards",  label: "Timecards",     Icon: Clock },
  { href: "/dashboard/plumb/loyalty",    label: "Loyalty",       Icon: Gift },
  { href: "/dashboard/plumb/retention",  label: "Retention",     Icon: Heart },
  { href: "/dashboard/plumb/prep-sheet", label: "Prep Sheet",    Icon: ClipboardList },
  { href: "/dashboard/plumb/marketing",  label: "Marketing",     Icon: Megaphone },
  { href: "/dashboard/plumb/reviews",    label: "Reviews",       Icon: Star },
  { href: "/dashboard/plumb/brain",      label: "Business Brain",Icon: Zap },
  { href: "/dashboard/plumb/sms", label: "Text campaigns", Icon: MessageSquare },
]

export default function PlumbLayout({ children }: { children: React.ReactNode }) {
  const router = useRouter()
  const [email, setEmail] = useState("")
  const [color, setColor] = useState(businessColor(null))
  const [brandName, setBrandName] = useState("plumb ")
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
