"use client"

import React, { useEffect, useState } from "react"
import { useRouter } from "next/navigation"
import AppShell, { GoLiveLink } from "@/components/shell/AppShell"
import { supabase } from "@/lib/supabase"
import { businessColor } from "@/lib/business-color"
import { LayoutDashboard, Phone, Calendar, Users, Receipt, BarChart2, DollarSign, UserSquare, Heart, Gift, ClipboardList, Clock, Megaphone, Star, Zap, Image, FileText, MessageSquare } from "lucide-react"

type NavItem = { href: string; label: string; Icon: React.ElementType; exact?: boolean }

const NAV_ITEMS: NavItem[] = [
  { href: "/dashboard/other", label: "Overview", Icon: LayoutDashboard, exact: true },
  { href: "/dashboard/other/calls", label: "AI Calls", Icon: Phone },
  { href: "/dashboard/other/schedule", label: "Schedule", Icon: Calendar },
  { href: "/dashboard/other/customers", label: "Customers", Icon: Users },
  { href: "/dashboard/other/invoices", label: "Invoices", Icon: Receipt },
  { href: "/dashboard/other/waivers", label: "Waivers", Icon: Zap },
  { href: "/dashboard/other/flash-gallery", label: "Flash Gallery", Icon: Image },
  { href: "/dashboard/other/design-portfolio", label: "Design portfolio", Icon: FileText },
  { href: "/dashboard/other/healed-photos", label: "Healed Photos", Icon: Image },
  { href: "/dashboard/other/artists", label: "Artists", Icon: Zap },
  { href: "/dashboard/other/deposits", label: "Deposits", Icon: Zap },
  { href: "/dashboard/other/analytics",  label: "Analytics",     Icon: BarChart2 },
  { href: "/dashboard/other/expenses",   label: "Expenses",      Icon: DollarSign },
  { href: "/dashboard/other/staff",      label: "Staff",         Icon: UserSquare },
  { href: "/dashboard/other/timecards",  label: "Timecards",     Icon: Clock },
  { href: "/dashboard/other/loyalty",    label: "Loyalty",       Icon: Gift },
  { href: "/dashboard/other/retention",  label: "Retention",     Icon: Heart },
  { href: "/dashboard/other/prep-sheet", label: "Prep Sheet",    Icon: ClipboardList },
  { href: "/dashboard/other/marketing",  label: "Marketing",     Icon: Megaphone },
  { href: "/dashboard/other/reviews",    label: "Reviews",       Icon: Star },
  { href: "/dashboard/other/brain",      label: "Business Brain",Icon: Zap },
  { href: "/dashboard/other/sms", label: "Text campaigns", Icon: MessageSquare },
  { href: "/dashboard/other/design-gallery", label: "Design gallery", Icon: Image },
]

export default function OtherLayout({ children }: { children: React.ReactNode }) {
  const router = useRouter()
  const [email, setEmail] = useState("")
  const [color, setColor] = useState(businessColor(null))
  const [brandName, setBrandName] = useState("TATI")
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
