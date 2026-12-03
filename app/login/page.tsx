"use client"

import { useState, useEffect, Suspense } from "react"
import { supabase } from "@/lib/supabase"
import { useRouter, useSearchParams } from "next/navigation"
import { Loader2, Eye, EyeOff } from "lucide-react"

type Mode = "password" | "forgot" | "forgot-sent"

const ROLE_DESTINATIONS: Record<string, string> = {
  admin: "/dashboard",
  restaurant: "/dashboard/restaurant",
  contractor: "/dashboard/contractor",
  landscaping: "/dashboard/landscaping",
  grooming: "/dashboard/grooming",
  barbershop: "/dashboard/grooming",
  barber: "/dashboard/grooming",
  spa: "/dashboard/spa",
  clinic: "/dashboard/clinic",
  client: "/dashboard/client",
  gym: "/dashboard/gym",
  fitness: "/dashboard/gym",
  auto: "/dashboard/auto",
  foodtruck: "/dashboard/foodtruck",
  photography: "/dashboard/photography",
  plumb: "/dashboard/plumb",
  indiabazar: "/dashboard/indiabazar",
  r22: "/dashboard/r22",
  universal: "/dashboard/universal",
  cleaning: "/dashboard/universal",
  realestate: "/dashboard/universal",
  dental: "/dashboard/universal",
  plumber: "/dashboard/universal",
  autodetail: "/dashboard/universal",
  tutoring: "/dashboard/universal",
  nailsalon: "/dashboard/universal",
  catering: "/dashboard/universal",
  retail: "/dashboard/universal",
  other: "/dashboard/other",
  os: "/dashboard/os",
  os_staff: "/dashboard/os",
  crew: "/crew",
  grooming_staff: "/crew",
  restaurant_staff: "/crew",
  landscaping_staff: "/crew",
  contractor_staff: "/crew",
  landscaping_crew: "/crew",
  contractor_crew: "/crew",
  spa_staff: "/crew",
  clinic_staff: "/crew",
}

// Stops a redirect cycle: more than 3 automatic redirects from this page in 20 seconds means
// something downstream keeps rejecting the session.
function loopGuard(): boolean {
  try {
    const now = Date.now()
    const hits = (JSON.parse(sessionStorage.getItem("login_redirects") || "[]") as number[]).filter((t) => now - t < 20_000)
    hits.push(now)
    sessionStorage.setItem("login_redirects", JSON.stringify(hits))
    return hits.length <= 3
  } catch { return true }
}

const DEMO_TYPES = [
  { label: "Restaurant",   color: "#e05555", path: "/dashboard/restaurant" },
  { label: "Grooming",     color: "#c47a2b", path: "/dashboard/grooming" },
  { label: "Landscaping",  color: "#50c8a0", path: "/dashboard/landscaping" },
  { label: "Contractor",   color: "#4a9edd", path: "/dashboard/contractor" },
  { label: "Spa / Salon",  color: "#9b6edc", path: "/dashboard/spa" },
  { label: "Clinic",       color: "#0ea5e9", path: "/dashboard/clinic" },
]

function LoginPageInner() {
  const router = useRouter()
  const searchParams = useSearchParams()
  const [mode, setMode]         = useState<Mode>("password")
  const [email, setEmail]       = useState("")
  const [password, setPassword] = useState("")
  const [showPw, setShowPw]     = useState(false)
  const [loading, setLoading]   = useState(false)
  const [error, setError]       = useState("")
  const [notice, setNotice]     = useState("")
  const [showDemoPicker, setShowDemoPicker] = useState(false)

  // Already signed in (e.g. the installed app reopening at /) -> straight to the dashboard.
  // The saved session is checked with the server first: a stale one is cleared instead of
  // bouncing between this page and a dashboard that rejects it.
  useEffect(() => {
    supabase.auth.getUser().then(async ({ data, error }) => {
      if (data.user && !error) {
        if (!loopGuard()) { await supabase.auth.signOut({ scope: "local" }); setNotice("Your session expired. Please sign in again."); return }
        redirect(data.user.id)
      } else {
        const { data: s } = await supabase.auth.getSession()
        if (s.session) await supabase.auth.signOut({ scope: "local" })
      }
    })
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  useEffect(() => {
    if (searchParams.get("existing") === "1") {
      setNotice("You already have an account — sign in below to access your dashboard.")
    }
  }, [searchParams])

  async function redirect(userId: string) {
    const { data: profile } = await supabase.from("profiles").select("role, tenant_id").eq("id", userId).single()
    if (!profile) {
      // No business linked to this login: say so here rather than sending it to a dashboard that sends it back.
      await supabase.auth.signOut({ scope: "local" })
      setError("This login is not linked to a business yet. Contact hello@creaivelabs.com.")
      setLoading(false)
      return
    }
    const role = profile?.role ?? ""

    // Known roles → static map
    if (ROLE_DESTINATIONS[role]) {
      window.location.href = ROLE_DESTINATIONS[role]
      return
    }

    // Custom / unknown business type — check build queue for actual dashboard URL
    if (profile?.tenant_id) {
      const { data: build } = await supabase
        .from("business_build_queue")
        .select("status, dashboard_url")
        .eq("tenant_id", profile.tenant_id)
        .order("created_at", { ascending: false })
        .limit(1)
        .single()

      if (build?.dashboard_url && ["complete", "complete_with_warnings"].includes(build.status ?? "")) {
        window.location.href = build.dashboard_url
        return
      }

      // Build still in progress or stuck → building page
      window.location.href = "/dashboard/building"
      return
    }

    window.location.href = "/dashboard/client"
  }

  async function handlePasswordLogin(e: React.FormEvent) {
    e.preventDefault()
    setLoading(true); setError("")
    const { data, error } = await supabase.auth.signInWithPassword({ email, password })
    if (error) { setError(error.message); setLoading(false); return }
    await redirect(data.user.id)
  }

  async function handleForgotPassword(e: React.FormEvent) {
    e.preventDefault()
    setLoading(true); setError("")
    const { error } = await supabase.auth.resetPasswordForEmail(email, {
      redirectTo: `${window.location.origin}/auth/reset-password`,
    })
    if (error) { setError(error.message); setLoading(false); return }
    setMode("forgot-sent")
    setLoading(false)
  }

  const Logo = () => (
    <div className="flex flex-col items-center mb-8">
      <svg width="52" height="52" viewBox="0 0 52 52" fill="none" className="mb-4">
        <rect width="52" height="52" rx="14" fill="#111"/>
        <rect x="1" y="1" width="50" height="50" rx="13" stroke="#cc2020" strokeOpacity="0.18"/>
        <path d="M34 17a12 12 0 1 0 0 18" stroke="#cc2020" strokeWidth="2.8" strokeLinecap="round"/>
        <circle cx="34" cy="26" r="4" fill="#cc2020"/>
      </svg>
      <h1 className="text-xl font-bold text-white">
        cre<span className="text-[#e05555]">AI</span>ve <span className="text-gray-500">Labs</span>
      </h1>
      <p className="text-sm text-gray-600 mt-1">Sign in to your account</p>
    </div>
  )

  if (mode === "forgot-sent") return (
    <div className="min-h-screen bg-[#030303] flex items-center justify-center px-4">
      <div className="w-full max-w-sm text-center">
        <Logo />
        <div className="bg-emerald-900/20 border border-emerald-700/30 rounded-2xl p-6 mb-4">
          <p className="text-white font-semibold mb-1">Check your email</p>
          <p className="text-sm text-gray-400">We sent a password reset link to <span className="text-white">{email}</span></p>
        </div>
        <button onClick={() => { setMode("password"); setError("") }} className="text-sm text-gray-500 hover:text-gray-300 transition-colors">
          ← Back to sign in
        </button>
      </div>
    </div>
  )

  return (
    <div className="min-h-screen bg-[#030303] flex items-center justify-center px-4">
      <div className="w-full max-w-sm">
        <Logo />

        {/*  Password form  */}
        {mode === "password" && (
          <form onSubmit={handlePasswordLogin} className="space-y-4">
            <div>
              <label className="block text-xs font-medium text-gray-400 mb-1.5">Email</label>
              <input type="email" value={email} onChange={e => setEmail(e.target.value)} required
                placeholder="you@company.com"
                className="w-full rounded-xl bg-[#0a0a0a] border border-white/8 px-4 py-3 text-sm text-white placeholder-gray-600 focus:outline-none focus:border-[#800000] transition-colors" />
            </div>
            <div>
              <div className="flex justify-between items-center mb-1.5">
                <label className="text-xs font-medium text-gray-400">Password</label>
                <button type="button" onClick={() => { setMode("forgot"); setError("") }}
                  className="text-xs text-[#e07070] hover:underline">Forgot password?</button>
              </div>
              <div className="relative">
                <input type={showPw ? "text" : "password"} value={password} onChange={e => setPassword(e.target.value)} required
                  placeholder="••••••••"
                  className="w-full rounded-xl bg-[#0a0a0a] border border-white/8 px-4 py-3 pr-11 text-sm text-white placeholder-gray-600 focus:outline-none focus:border-[#800000] transition-colors" />
                <button type="button" onClick={() => setShowPw(p => !p)}
                  className="absolute right-3 top-1/2 -translate-y-1/2 text-gray-600 hover:text-gray-400 transition-colors">
                  {showPw ? <EyeOff size={17} /> : <Eye size={17} />}
                </button>
              </div>
            </div>

            {notice && <p className="text-sm text-green-400 bg-green-900/20 border border-green-900/30 rounded-lg px-3 py-2">{notice}</p>}
            {error && <p className="text-sm text-red-400 bg-red-900/20 border border-red-900/30 rounded-lg px-3 py-2">{error}</p>}

            <button type="submit" disabled={loading}
              className="w-full py-3 rounded-xl bg-[#800000] hover:bg-[#a00000] text-white font-semibold text-sm transition-colors disabled:opacity-50 flex items-center justify-center gap-2">
              {loading && <Loader2 className="h-4 w-4 animate-spin" />}
              {loading ? "Signing in..." : "Sign In"}
            </button>

            <div className="relative my-2">
              <div className="absolute inset-0 flex items-center"><div className="w-full border-t border-white/6" /></div>
              <div className="relative flex justify-center"><span className="bg-[#030303] px-3 text-xs text-gray-600">or</span></div>
            </div>

            <div className="flex gap-2">
              <button type="button" disabled={loading} onClick={() => router.push("/demo")}
                className="flex-1 py-2.5 rounded-xl bg-[#0a0a0a] border border-white/8 hover:border-white/16 text-gray-400 hover:text-white font-semibold text-sm transition-colors">
                View Demo
              </button>
              <button type="button" disabled={loading} onClick={() => setShowDemoPicker(p => !p)}
                className="flex-1 py-2.5 rounded-xl bg-[#0a0a0a] border border-white/8 hover:border-white/16 text-gray-400 hover:text-white font-semibold text-sm transition-colors">
                Try Demo 
              </button>
            </div>

            {showDemoPicker && (
              <div className="rounded-xl border border-white/8 bg-[#0a0a0a] overflow-hidden mt-1">
                <div className="px-3 py-2 text-xs text-gray-600 border-b border-white/6">Choose a business type to demo</div>
                {DEMO_TYPES.map(d => (
                  <button key={d.label} type="button"
                    onClick={() => { setShowDemoPicker(false); router.push(d.path) }}
                    className="w-full flex items-center gap-3 px-3 py-2.5 hover:bg-white/4 text-left transition-colors">
                    <div style={{ width: 8, height: 8, borderRadius: "50%", background: d.color, flexShrink: 0 }} />
                    <span className="text-sm text-gray-300 font-medium">{d.label}</span>
                  </button>
                ))}
              </div>
            )}
          </form>
        )}

        {/*  Forgot password  */}
        {mode === "forgot" && (
          <form onSubmit={handleForgotPassword} className="space-y-4">
            <div className="text-center mb-2">
              <p className="text-white font-semibold">Reset your password</p>
              <p className="text-sm text-gray-500 mt-1">Enter your email and we'll send a reset link</p>
            </div>
            <div>
              <label className="block text-xs font-medium text-gray-400 mb-1.5">Email</label>
              <input type="email" value={email} onChange={e => setEmail(e.target.value)} required
                placeholder="you@company.com"
                className="w-full rounded-xl bg-[#0a0a0a] border border-white/8 px-4 py-3 text-sm text-white placeholder-gray-600 focus:outline-none focus:border-[#800000] transition-colors" />
            </div>
            {error && <p className="text-sm text-red-400 bg-red-900/20 border border-red-900/30 rounded-lg px-3 py-2">{error}</p>}
            <button type="submit" disabled={loading}
              className="w-full py-3 rounded-xl bg-[#800000] hover:bg-[#a00000] text-white font-semibold text-sm transition-colors disabled:opacity-50 flex items-center justify-center gap-2">
              {loading && <Loader2 className="h-4 w-4 animate-spin" />}
              {loading ? "Sending..." : "Send Reset Link"}
            </button>
            <button type="button" onClick={() => { setMode("password"); setError("") }}
              className="w-full text-sm text-gray-600 hover:text-gray-400 transition-colors">
              ← Back to sign in
            </button>
          </form>
        )}

          <p className="text-center text-sm text-gray-600 mt-6">
          Don&apos;t have an account?{" "}
          <a href="/signup" className="text-[#e07070] hover:underline font-semibold">Create one free →</a>
        </p>
        <p className="text-center text-xs text-gray-700 mt-3">
          <a href="/privacy" className="hover:text-gray-500">Privacy Policy</a>
          {" · "}
          <a href="mailto:hello@creaivelabs.com" className="hover:text-gray-500">Contact</a>
        </p>
      </div>
    </div>
  )
}

export default function LoginPage() {
  return (
    <Suspense fallback={null}>
      <LoginPageInner />
    </Suspense>
  )
}
