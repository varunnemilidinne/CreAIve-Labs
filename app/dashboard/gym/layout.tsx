"use client"

import { useEffect, useState } from "react"
import { useRouter } from "next/navigation"
import AppShell, { GoLiveLink } from "@/components/shell/AppShell"
import { supabase } from "@/lib/supabase"
import { businessColor } from "@/lib/business-color"
import { LayoutDashboard, Phone, Calendar, Users, Receipt, Megaphone, Star, CalendarDays, BarChart2, CreditCard, Zap, Wrench, Brain, MessageSquare } from "lucide-react"

type NavItem = { href: string; label: string; Icon: React.ElementType; exact?: boolean }

const NAV_ITEMS: NavItem[] = [
  { href: "/dashboard/gym", label: "Overview", Icon: LayoutDashboard, exact: true },
  { href: "/dashboard/gym/calls", label: "AI Calls", Icon: Phone },
  { href: "/dashboard/gym/members", label: "Members", Icon: Users },
  { href: "/dashboard/gym/classes", label: "Classes", Icon: CalendarDays },
  { href: "/dashboard/gym/attendance", label: "Attendance", Icon: BarChart2 },
  { href: "/dashboard/gym/plans", label: "Membership plans", Icon: CreditCard },
  { href: "/dashboard/gym/marketing", label: "Marketing", Icon: Megaphone },
  { href: "/dashboard/gym/reviews", label: "Reviews", Icon: Star },
  { href: "/dashboard/gym/brain", label: "Ask your business", Icon: Brain },
  { href: "/dashboard/gym/sms", label: "Text campaigns", Icon: MessageSquare },
  { href: "/dashboard/gym/expenses", label: "Expenses", Icon: Receipt },
  { href: "/dashboard/gym/staff", label: "Team", Icon: Users },
  { href: "/dashboard/gym/leads", label: "Leads", Icon: Users },
]

export default function GymLayout({ children }: { children: React.ReactNode }) {
  const router = useRouter()
  const [email, setEmail] = useState("")
  const [color, setColor] = useState(businessColor(null))
  const [brandName, setBrandName] = useState("Hifi Gym")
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
