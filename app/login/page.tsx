"use client"

import { useState, useEffect, Suspense } from "react"
import { supabase } from "@/lib/supabase"
import { useIosApp } from "@/lib/native"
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

// Light, Apple-style sign-in (design option B): grouped fields on a grey page, one demo entry point.
const Shell = ({ children }: { children: React.ReactNode }) => (
  <div className="min-h-screen bg-[#f2f2f7] text-[#1d1d1f] flex flex-col items-center px-5 pt-16 pb-8 sm:justify-center sm:pt-8"
    style={{ fontFamily: "-apple-system, BlinkMacSystemFont, 'Inter', system-ui, sans-serif" }}>
    <div className="w-full max-w-[400px] flex flex-col flex-1 sm:flex-none">{children}</div>
  </div>
)

const Brand = () => (
  <div className="flex items-center gap-3 px-1">
    <div className="w-11 h-11 rounded-xl bg-[#1d1d1f] flex items-center justify-center" aria-hidden="true">
      <svg width="24" height="24" viewBox="0 0 24 24" fill="none">
        <circle cx="12" cy="5" r="2.4" fill="#ff5a4e" /><circle cx="5" cy="18" r="2.4" fill="#ff5a4e" />
        <circle cx="19" cy="18" r="2.4" fill="#ff5a4e" /><circle cx="12" cy="13" r="2.8" fill="#ff5a4e" />
        <path d="M12 7.4V10.2M10 14.6 6.7 16.6M14 14.6l3.3 2" stroke="#ff5a4e" strokeWidth="1.6" strokeLinecap="round" />
      </svg>
    </div>
    <span className="text-[17px] font-semibold">CreAIve Labs</span>
  </div>
)

const Footer = () => {
  // No business sign-up in the iOS app (App Store rule 3.1.1: registration counts as an external purchase path).
  const ios = useIosApp()
  return (
    <div className="mt-auto pt-10 flex flex-col items-center gap-3 text-sm text-[#48484a]">
      {!ios && <p>New to CreAIve Labs? <a href="/signup" className="font-semibold text-[#c4291f] hover:underline">Create an account</a></p>}
      <p className="flex gap-4 text-[13px]">
        <a href="/privacy" className="hover:underline">Privacy</a>
        <a href="mailto:hello@creaivelabs.com" className="hover:underline">Contact</a>
      </p>
    </div>
  )
}

const rowCls = "flex items-center gap-3 h-[52px] px-4 text-[15px] font-medium"
const inputCls = "flex-1 min-w-0 bg-transparent border-none outline-none text-base font-normal text-[#1d1d1f] placeholder:text-[#6e6e73]"
const primaryCls = "h-[52px] rounded-[14px] bg-[#c4291f] hover:bg-[#a82219] text-white text-[17px] font-semibold flex items-center justify-center gap-2 transition-colors disabled:opacity-60 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#c4291f]"
const Alert = ({ tone, text }: { tone: "ok" | "err"; text: string }) => (
  <p role={tone === "err" ? "alert" : "status"} className={"text-sm rounded-xl px-4 py-3 border " +
    (tone === "err" ? "text-[#a3150c] bg-[#fdecea] border-[#f5c2bd]" : "text-[#1e6b34] bg-[#e7f6ec] border-[#b9e2c5]")}>{text}</p>
)


function LoginPageInner() {
  // The guided tour ends in business sign-up, which the iOS app must not offer (App Store rule 3.1.1).
  const ios = useIosApp()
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

  if (mode === "forgot-sent") return (
    <Shell>
      <Brand />
      <h1 className="mt-10 mb-2 px-1 text-[34px] leading-tight font-bold tracking-tight">Check your email</h1>
      <p className="px-1 mb-6 text-[15px] text-[#48484a]">We sent a password reset link to <span className="font-semibold text-[#1d1d1f]">{email}</span>.</p>
      <button onClick={() => { setMode("password"); setError("") }} className={primaryCls}>Back to sign in</button>
      <Footer />
    </Shell>
  )

  return (
    <Shell>
      <Brand />

      {mode === "password" && (
        <>
          <h1 className="mt-10 mb-2 px-1 text-[34px] leading-tight font-bold tracking-tight">Welcome back</h1>
          <p className="px-1 mb-6 text-[15px] text-[#48484a]">Sign in to run your business.</p>

          <form onSubmit={handlePasswordLogin} className="flex flex-col gap-4">
            <div className="bg-white rounded-[14px] border border-[#d1d1d6] overflow-hidden">
              <label className={rowCls + " border-b border-[#e3e3e8]"}>
                <span className="w-[78px] shrink-0">Email</span>
                <input type="email" autoComplete="email" value={email} onChange={e => setEmail(e.target.value)} required
                  placeholder="you@business.com" className={inputCls} />
              </label>
              <label className={rowCls}>
                <span className="w-[78px] shrink-0">Password</span>
                <input type={showPw ? "text" : "password"} autoComplete="current-password" value={password} onChange={e => setPassword(e.target.value)} required
                  placeholder="Required" className={inputCls} />
                <button type="button" onClick={() => setShowPw(p => !p)} aria-label={showPw ? "Hide password" : "Show password"}
                  className="w-11 h-11 -mr-3 flex items-center justify-center text-[#6e6e73] hover:text-[#1d1d1f]">
                  {showPw ? <EyeOff size={18} /> : <Eye size={18} />}
                </button>
              </label>
            </div>

            {notice && <Alert tone="ok" text={notice} />}
            {error && <Alert tone="err" text={error} />}

            <button type="submit" disabled={loading} className={primaryCls}>
              {loading && <Loader2 className="h-4 w-4 animate-spin" />}
              {loading ? "Signing in..." : "Sign in"}
            </button>
            <button type="button" onClick={() => { setMode("forgot"); setError("") }}
              className="h-11 text-[15px] font-medium text-[#c4291f] hover:underline">Forgot password?</button>
          </form>

          <div className="mt-6 bg-white rounded-[14px] border border-[#d1d1d6] overflow-hidden">
            <div className="flex items-center gap-4 p-4">
              <div className="flex-1">
                <p className="text-[15px] font-semibold">Just looking?</p>
                <p className="text-[13px] text-[#48484a] mt-0.5">Open a sample restaurant, salon or contractor.</p>
              </div>
              <button type="button" disabled={loading} onClick={() => setShowDemoPicker(p => !p)} aria-expanded={showDemoPicker}
                className="h-11 px-4 rounded-full bg-[#e3e3e8] hover:bg-[#d1d1d6] text-sm font-semibold">Try demo</button>
            </div>
            {showDemoPicker && (
              <div className="border-t border-[#e3e3e8]">
                {!ios && <button type="button" onClick={() => { setShowDemoPicker(false); router.push("/demo") }}
                  className="w-full flex items-center gap-3 px-4 h-12 hover:bg-[#f2f2f7] text-left text-[15px] font-medium border-b border-[#e3e3e8]">
                  <span className="w-2 h-2 rounded-full bg-[#1d1d1f]" aria-hidden="true" />Guided tour
                </button>}
                {DEMO_TYPES.map(d => (
                  <button key={d.label} type="button" onClick={() => { setShowDemoPicker(false); router.push(d.path) }}
                    className="w-full flex items-center gap-3 px-4 h-12 hover:bg-[#f2f2f7] text-left text-[15px] font-medium border-b border-[#e3e3e8] last:border-b-0">
                    <span className="w-2 h-2 rounded-full shrink-0" style={{ background: d.color }} aria-hidden="true" />{d.label}
                  </button>
                ))}
              </div>
            )}
          </div>
        </>
      )}

      {mode === "forgot" && (
        <>
          <h1 className="mt-10 mb-2 px-1 text-[34px] leading-tight font-bold tracking-tight">Reset password</h1>
          <p className="px-1 mb-6 text-[15px] text-[#48484a]">Enter your email and we&apos;ll send you a reset link.</p>
          <form onSubmit={handleForgotPassword} className="flex flex-col gap-4">
            <div className="bg-white rounded-[14px] border border-[#d1d1d6] overflow-hidden">
              <label className={rowCls}>
                <span className="w-[78px] shrink-0">Email</span>
                <input type="email" autoComplete="email" value={email} onChange={e => setEmail(e.target.value)} required
                  placeholder="you@business.com" className={inputCls} />
              </label>
            </div>
            {error && <Alert tone="err" text={error} />}
            <button type="submit" disabled={loading} className={primaryCls}>
              {loading && <Loader2 className="h-4 w-4 animate-spin" />}
              {loading ? "Sending..." : "Send reset link"}
            </button>
            <button type="button" onClick={() => { setMode("password"); setError("") }}
              className="h-11 text-[15px] font-medium text-[#c4291f] hover:underline">Back to sign in</button>
          </form>
        </>
      )}

      <Footer />
    </Shell>
  )
}

export default function LoginPage() {
  return (
    <Suspense fallback={null}>
      <LoginPageInner />
    </Suspense>
  )
}
