"use client"

import { useEffect, useState } from "react"
import { supabase } from "@/lib/supabase"
import { useRouter } from "next/navigation"
import { TrendingUp, MessageSquare, Calendar, LogOut } from "lucide-react"

const DESTINATIONS: Record<string, string> = {
  admin: "/dashboard",
  grooming: "/dashboard/grooming",
  restaurant: "/dashboard/restaurant",
  landscaping: "/dashboard/landscaping",
  contractor: "/dashboard/contractor",
  spa: "/dashboard/spa",
  clinic: "/dashboard/clinic",
  crew: "/crew",
  grooming_staff: "/crew",
  restaurant_staff: "/crew",
  landscaping_staff: "/crew",
  contractor_staff: "/crew",
  spa_staff: "/crew",
  clinic_staff: "/crew",
}

export default function ClientPortal() {
  const router = useRouter()
  const [user, setUser] = useState<{ email: string } | null>(null)
  const [checking, setChecking] = useState(true)

  useEffect(() => {
    supabase.auth.getUser().then(async ({ data }) => {
      if (!data.user) { router.push("/login"); return }

      const email = data.user.email ?? ""
      setUser({ email })

      const { data: profile } = await supabase
        .from("profiles")
        .select("role")
        .eq("id", data.user.id)
        .single()

      const dest = DESTINATIONS[profile?.role ?? ""]
      if (dest) {
        router.replace(dest)
        return
      }

      // No known role — stay on portal
      setChecking(false)
    })
  }, [router])

  async function signOut() {
    await supabase.auth.signOut()
    router.push("/login")
  }

  if (checking) return (
    <div className="min-h-screen bg-[#030303] flex items-center justify-center">
      <div className="text-center">
        <div className="w-8 h-8 border-2 border-[#e05555] border-t-transparent rounded-full animate-spin mx-auto mb-3" />
        <p className="text-zinc-600 text-sm">Loading your dashboard...</p>
      </div>
    </div>
  )

  return (
    <div className="min-h-screen bg-[#030303] text-white">
      {/* Navbar */}
      <header className="border-b border-white/6 bg-[#0a0a0a] px-6 py-4 flex items-center justify-between">
        <div className="flex items-center gap-2.5">
          <svg width="32" height="32" viewBox="0 0 32 32">
            <rect width="32" height="32" rx="7" fill="#0d0d0d"/>
            <path d="M16 7.5 L23.5 20.5 L8.5 20.5 Z" fill="none" stroke="#800000" strokeOpacity="0.28" strokeWidth="0.6"/>
            <line x1="16" y1="15.5" x2="16" y2="9" stroke="#c03030" strokeWidth="1.1" strokeOpacity="0.80" strokeLinecap="round"/>
            <line x1="16" y1="15.5" x2="22.5" y2="20" stroke="#c03030" strokeWidth="1.1" strokeOpacity="0.80" strokeLinecap="round"/>
            <line x1="16" y1="15.5" x2="9.5" y2="20" stroke="#c03030" strokeWidth="1.1" strokeOpacity="0.80" strokeLinecap="round"/>
            <circle cx="16" cy="7.5" r="2.2" fill="#e05555"/>
            <circle cx="22.5" cy="20.5" r="1.9" fill="#c03535"/>
            <circle cx="9.5" cy="20.5" r="1.9" fill="#c03535"/>
            <circle cx="16" cy="15.5" r="2.8" fill="#cc2020"/>
            <circle cx="16" cy="15.5" r="1.2" fill="#ff7070"/>
          </svg>
          <span className="font-bold text-sm">cre<span className="text-[#e05555]">AI</span>ve <span className="text-gray-500">Labs</span> — Portal</span>
        </div>
        <div className="flex items-center gap-4">
          <span className="text-xs text-gray-500">{user?.email}</span>
          <button onClick={signOut} className="flex items-center gap-1.5 text-xs text-gray-400 hover:text-white transition-colors">
            <LogOut className="h-3.5 w-3.5" /> Sign out
          </button>
        </div>
      </header>

      <main className="max-w-4xl mx-auto px-6 py-10">
        <div className="mb-10">
          <h1 className="text-2xl font-extrabold text-white">Your AI System</h1>
          <p className="text-gray-500 text-sm mt-1">Here's how your AI system is performing.</p>
        </div>

        {/* Stats */}
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-4 mb-10">
          {[
            { label: "Leads Captured", value: "0", icon: TrendingUp, color: "#e05555" },
            { label: "Messages Handled", value: "0", icon: MessageSquare, color: "#e07030" },
            { label: "Appointments Booked", value: "0", icon: Calendar, color: "#50c8a0" },
          ].map((s) => (
            <div key={s.label} className="rounded-2xl border border-white/6 bg-[#0a0a0a] p-5">
              <div className="flex items-center justify-between mb-4">
                <span className="text-xs text-gray-500 font-medium">{s.label}</span>
                <div className="h-8 w-8 rounded-xl flex items-center justify-center" style={{ background: `${s.color}18`, color: s.color }}>
                  <s.icon className="h-4 w-4" />
                </div>
              </div>
              <p className="text-3xl font-extrabold text-white">{s.value}</p>
            </div>
          ))}
        </div>

        {/* Support */}
        <div className="rounded-2xl border border-[#800000]/30 bg-[#800000]/05 p-6">
          <h3 className="font-bold text-white mb-1">Need help or have a question?</h3>
          <p className="text-sm text-gray-400 mb-4">Reach out to Varun directly — we typically respond within a few hours.</p>
          <a href="mailto:hello@creaivelabs.com"
            className="inline-flex items-center gap-2 text-sm font-semibold text-[#e07070] hover:underline">
            hello@creaivelabs.com
          </a>
        </div>
      </main>
    </div>
  )
}
