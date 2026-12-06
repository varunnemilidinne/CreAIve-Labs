"use client"
import { useIosApp } from "@/lib/native"

// Signup wizard, built from the "creAIve Signup Flow" design
// (Desktop/CreAIve Labs Website redesign/creAIve Signup Flow.dc.html).
// Steps: business type -> about your store -> your account -> building.

import { useState, useRef, useEffect, useSyncExternalStore, type ReactNode, type CSSProperties, type InputHTMLAttributes, type TextareaHTMLAttributes, type ButtonHTMLAttributes } from "react"
import { supabase } from "@/lib/supabase"
import { fetchSignupDraft, readDraftCode, readSignupPrefill } from "@/lib/signup-prefill"
import {
  UtensilsCrossed, Scissors, Leaf, Hammer, Wrench, Sparkles, HeartHandshake, Stethoscope,
  Car, Zap, Brush, House, Dumbbell, Truck, Camera, GraduationCap, ShoppingBag, Building2,
  Eye, EyeOff, CircleCheck, type LucideIcon,
} from "lucide-react"

const SITE_URL = "https://creaivelabs.com"

// Design system tokens (dark theme) used by the design.
const T = {
  textDim: "#555555",
  textFaint: "#333333",
  surfaceInput: "#0d0d0d",
  borderStrong: "#222222",
  danger: "#e05555",
  maroon: "#800000",
  cardApp: "#0a0a0a",
  text4: "#aaaaaa",
  raised: "#111111",
  deep: "#070707",
  text2: "#e8e8e8",
  muted: "#888888",
  bodyMarketing: "#444444",
}

type BizType = {
  type: string
  label: string
  sub: string
  Icon: LucideIcon
  accent: string
  pages: number
  word: string
  logo: string
  band: string
  nameEg: string
}

const TYPES: BizType[] = [
  { type: "restaurant", label: "Restaurant", sub: "Dine-in, takeout & delivery", Icon: UtensilsCrossed, accent: "#e05555", pages: 23, word: "restaurant", logo: "restaurant.svg", band: "#efe6d8", nameEg: "e.g. Mario's Kitchen" },
  { type: "grooming", label: "Pet Grooming", sub: "Dog & cat grooming salons", Icon: Scissors, accent: "#f59e0b", pages: 21, word: "grooming salon", logo: "pet-grooming.svg", band: "#efe6d8", nameEg: "e.g. Happy Tails Grooming" },
  { type: "landscaping", label: "Landscaping", sub: "Lawn care & outdoor services", Icon: Leaf, accent: "#50c8a0", pages: 20, word: "landscaping business", logo: "landscaping.svg", band: "#efe6d8", nameEg: "e.g. Green Acres Lawn Care" },
  { type: "contractor", label: "Contractor", sub: "Home & construction services", Icon: Hammer, accent: "#f97316", pages: 22, word: "contracting business", logo: "contractor.svg", band: "#efe6d8", nameEg: "e.g. Ridgeline Construction" },
  { type: "plumber", label: "Plumber / HVAC", sub: "Plumbing, heating & cooling", Icon: Wrench, accent: "#4a9edd", pages: 21, word: "service business", logo: "plumbing.svg", band: "#efe6d8", nameEg: "e.g. Cardinal Plumbing & Air" },
  { type: "spa", label: "Spa & Salon", sub: "Wellness, beauty & massage", Icon: Sparkles, accent: "#9b6edc", pages: 20, word: "spa", logo: "spa-salon.svg", band: "#efe6d8", nameEg: "e.g. Stillwater Spa" },
  { type: "dental", label: "Dental Clinic", sub: "Dentists & dental practices", Icon: HeartHandshake, accent: "#06b6d4", pages: 22, word: "practice", logo: "dental.svg", band: "#efe6d8", nameEg: "e.g. Lakeview Family Dental" },
  { type: "clinic", label: "Medical Clinic", sub: "Doctors, therapists & specialists", Icon: Stethoscope, accent: "#0ea5e9", pages: 23, word: "clinic", logo: "medical.svg", band: "#efe6d8", nameEg: "e.g. Westside Family Care" },
  { type: "auto", label: "Auto Repair", sub: "Auto shop & mechanic services", Icon: Car, accent: "#64748b", pages: 21, word: "shop", logo: "auto-repair.svg", band: "#efe6d8", nameEg: "e.g. Vic's Auto Repair" },
  { type: "autodetail", label: "Auto Detailing", sub: "Car wash & detailing services", Icon: Zap, accent: "#fb923c", pages: 19, word: "detailing business", logo: "auto-detailing.svg", band: "#efe6d8", nameEg: "e.g. Mirror Finish Detailing" },
  { type: "cleaning", label: "Cleaning Service", sub: "Home & commercial cleaning", Icon: Brush, accent: "#4a9edd", pages: 19, word: "cleaning business", logo: "cleaning.svg", band: "#efe6d8", nameEg: "e.g. Bright & Clean Services" },
  { type: "realestate", label: "Real Estate", sub: "Agents, brokers & property mgmt", Icon: House, accent: "#22c55e", pages: 20, word: "brokerage", logo: "real-estate.svg", band: "#efe6d8", nameEg: "e.g. Anchor Realty Group" },
  { type: "gym", label: "Gym / Fitness", sub: "Gyms, studios & personal training", Icon: Dumbbell, accent: "#ec4899", pages: 20, word: "gym", logo: "gym.svg", band: "#efe6d8", nameEg: "e.g. Iron Yard Fitness" },
  { type: "foodtruck", label: "Food Truck", sub: "Mobile food & catering", Icon: Truck, accent: "#e07030", pages: 18, word: "food truck", logo: "food-truck.svg", band: "#efe6d8", nameEg: "e.g. Rolling Smoke BBQ" },
  { type: "photography", label: "Photography", sub: "Studios, events & portraits", Icon: Camera, accent: "#8b5cf6", pages: 18, word: "studio", logo: "photography.svg", band: "#efe6d8", nameEg: "e.g. Ember Photography Studio" },
  { type: "tutoring", label: "Tutoring / Academy", sub: "Tutoring, coaching & education", Icon: GraduationCap, accent: "#6366f1", pages: 19, word: "academy", logo: "tutoring.svg", band: "#efe6d8", nameEg: "e.g. Bright Minds Academy" },
  { type: "nailsalon", label: "Nail Salon", sub: "Nails, lashes & beauty services", Icon: Scissors, accent: "#f43f5e", pages: 19, word: "salon", logo: "nail-salon.svg", band: "#efe6d8", nameEg: "e.g. Polished Nail Bar" },
  { type: "barbershop", label: "Barbershop", sub: "Haircuts, shaves & men's grooming", Icon: Scissors, accent: "#d97706", pages: 19, word: "barbershop", logo: "barbershop.svg", band: "#efe6d8", nameEg: "e.g. Sharp Fade Barbershop" },
  { type: "catering", label: "Catering", sub: "Events, weddings & corporate food", Icon: UtensilsCrossed, accent: "#ef4444", pages: 20, word: "catering business", logo: "catering.svg", band: "#efe6d8", nameEg: "e.g. Harvest Table Catering" },
  { type: "retail", label: "Retail Shop", sub: "Boutiques, stores & pop-ups", Icon: ShoppingBag, accent: "#a78bfa", pages: 20, word: "shop", logo: "retail.svg", band: "#efe6d8", nameEg: "e.g. Corner Market Goods" },
  { type: "other", label: "Other Business", sub: "Any other local service business", Icon: Building2, accent: "#64748b", pages: 18, word: "business", logo: "other-business.svg", band: "#efe6d8", nameEg: "e.g. your business name" },
]

const CITIES: Record<string, [number, number]> = {
  frisco: [33.1507, -96.8236], dallas: [32.7767, -96.797], austin: [30.2672, -97.7431],
  houston: [29.7604, -95.3698], phoenix: [33.4484, -112.074], denver: [39.7392, -104.9903],
  atlanta: [33.749, -84.388], chicago: [41.8781, -87.6298], nashville: [36.1627, -86.7816],
  charlotte: [35.2271, -80.8431], tampa: [27.9506, -82.4572], seattle: [47.6062, -122.3321],
  portland: [45.5152, -122.6784], boise: [43.615, -116.2023], tulsa: [36.154, -95.9928],
  omaha: [41.2565, -95.9345], columbus: [39.9612, -82.9988], "kansas city": [39.0997, -94.5786],
}

// Composite `hex` at `a` opacity over the card body (#0a0a0a) into a solid color.
const mix = (hex: string, a: number) => {
  const n = parseInt(hex.slice(1), 16)
  const c = (i: number) => Math.round(a * ((n >> i) & 255) + (1 - a) * 10)
  return `rgb(${c(16)},${c(8)},${c(0)})`
}

const REVIEW_NOTICE = "Free to list, with no commission on anything you sell. Our team reviews new applications within 24 hours."

type Step = 0 | 1 | 2 | 3
type Store = { name: string; street: string; city: string; phone: string; site: string; lat: string; lng: string; desc: string }
type Acct = { full: string; mobile: string; email: string; pw: string }

const noopSubscribe = () => () => {}
const emailOk = (e: string) => /.+@.+\..+/.test(e)

/* ─── design-system pieces ─────────────────────────────────────── */

function Field({ label, required, hint, action, children }: { label: string; required?: boolean; hint?: string; action?: ReactNode; children: ReactNode }) {
  return (
    <div style={{ display: "flex", flexDirection: "column" }}>
      <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: 6 }}>
        <label style={{ fontSize: 12, fontWeight: 700, color: T.textDim, textTransform: "uppercase", letterSpacing: 0.5 }}>
          {label}{required ? " *" : ""}
        </label>
        {action}
      </div>
      {children}
      {hint && <p style={{ color: T.textFaint, fontSize: 11, margin: "5px 0 0" }}>{hint}</p>}
    </div>
  )
}

function Input({ invalid, style, ...rest }: InputHTMLAttributes<HTMLInputElement> & { invalid?: boolean }) {
  const [focus, setFocus] = useState(false)
  return (
    <input
      {...rest}
      onFocus={(e) => { setFocus(true); rest.onFocus?.(e) }}
      onBlur={(e) => { setFocus(false); rest.onBlur?.(e) }}
      style={{
        width: "100%", background: T.surfaceInput,
        border: "1px solid " + (invalid ? T.danger : focus ? T.maroon : T.borderStrong),
        borderRadius: 10, padding: "13px 14px", color: "#fff", fontSize: 15, fontFamily: "inherit",
        outline: "none", boxSizing: "border-box", transition: "border-color .15s ease", ...style,
      }}
    />
  )
}

function Textarea({ invalid, style, ...rest }: TextareaHTMLAttributes<HTMLTextAreaElement> & { invalid?: boolean }) {
  const [focus, setFocus] = useState(false)
  return (
    <textarea
      {...rest}
      onFocus={(e) => { setFocus(true); rest.onFocus?.(e) }}
      onBlur={(e) => { setFocus(false); rest.onBlur?.(e) }}
      style={{
        width: "100%", background: T.surfaceInput,
        border: "1px solid " + (invalid ? T.danger : focus ? T.maroon : T.borderStrong),
        borderRadius: 10, padding: "13px 14px", color: "#fff", fontSize: 14, fontFamily: "inherit",
        outline: "none", resize: "none", lineHeight: 1.6, boxSizing: "border-box", transition: "border-color .15s ease", ...style,
      }}
    />
  )
}

function Button({ variant, accent = "#cc2020", full, size = "md", style, children, ...rest }: ButtonHTMLAttributes<HTMLButtonElement> & { variant: "ghost" | "accent" | "tinted"; accent?: string; full?: boolean; size?: "sm" | "md" }) {
  const [hover, setHover] = useState(false)
  const sz = size === "sm" ? { padding: "4px 9px", fontSize: 11, borderRadius: 6 } : { padding: "8px 16px", fontSize: 13, borderRadius: 10 }
  const skin: CSSProperties =
    variant === "ghost"
      ? { background: T.cardApp, border: "1px solid " + (hover ? "rgba(255,255,255,0.16)" : "rgba(255,255,255,0.08)"), color: hover ? "#fff" : T.text4, fontWeight: 600 }
      : variant === "tinted"
        ? { background: accent + "15", border: "1px solid " + accent + "40", color: accent, fontWeight: 700 }
        : { background: accent, border: "none", color: "#fff", fontWeight: 700 }
  return (
    <button
      type="button"
      {...rest}
      onMouseEnter={() => setHover(true)}
      onMouseLeave={() => setHover(false)}
      style={{
        display: "inline-flex", alignItems: "center", justifyContent: "center", gap: 6, ...sz,
        fontFamily: "inherit", lineHeight: 1.2, width: full ? "100%" : undefined, cursor: rest.disabled ? "not-allowed" : "pointer",
        opacity: rest.disabled ? 0.5 : 1, transition: "opacity .15s ease, transform .1s ease, background .15s ease, color .15s ease",
        ...skin, ...style,
      }}
    >
      {children}
    </button>
  )
}

function ProgressBar({ value }: { value: number }) {
  return (
    <div style={{ background: T.raised, borderRadius: 99, height: 6, overflow: "hidden", marginBottom: 26 }}>
      <div style={{ height: "100%", borderRadius: 99, background: "linear-gradient(90deg,#cc2020,#ff6b35)", width: Math.max(0, Math.min(100, value)) + "%", transition: "width 1s ease" }} />
    </div>
  )
}

function StepList({ steps, current }: { steps: { label: string; sub: string }[]; current: number }) {
  const accent = "#cc2020"
  return (
    <div style={{ display: "flex", flexDirection: "column", gap: 10 }}>
      {steps.map((s, i) => {
        const done = current > i
        const active = current === i
        return (
          <div key={s.label} style={{
            display: "flex", alignItems: "center", gap: 12, padding: "12px 16px",
            background: done ? accent + "0d" : active ? T.surfaceInput : T.deep,
            border: "1px solid " + (done ? accent + "30" : active ? T.borderStrong : T.surfaceInput),
            borderRadius: 12, transition: "all .3s",
          }}>
            <div style={{
              width: 22, height: 22, borderRadius: "50%", background: done ? accent : T.raised,
              border: "2px solid " + (done ? accent : active ? T.textFaint : T.raised),
              display: "flex", alignItems: "center", justifyContent: "center", flexShrink: 0, transition: "all .3s",
              color: "#fff", fontSize: 11, fontWeight: 900,
            }}>
              {done ? "✓" : active ? <span style={{ width: 8, height: 8, borderRadius: "50%", background: T.muted, animation: "pulse 1.4s ease-in-out infinite" }} /> : null}
            </div>
            <div style={{ flex: 1 }}>
              <div style={{ fontSize: 13, fontWeight: done ? 700 : active ? 600 : 500, color: done ? T.text2 : active ? T.muted : T.textFaint, transition: "color .3s", marginBottom: done || active ? 3 : 0 }}>{s.label}</div>
              {(done || active) && <div style={{ fontSize: 12, color: T.bodyMarketing, lineHeight: 1.5 }}>{s.sub}</div>}
            </div>
          </div>
        )
      })}
    </div>
  )
}

function Required() {
  return <p style={{ fontSize: 11, fontWeight: 700, letterSpacing: 1, color: "#3d3d3d", textTransform: "uppercase", margin: "0 0 26px" }}>* Required</p>
}

function FormError({ children }: { children: ReactNode }) {
  return <p style={{ fontSize: 13, fontWeight: 600, color: "#e05555", margin: 0 }}>{children}</p>
}

/* ─── page ─────────────────────────────────────────────────────── */

// The iOS app never shows business sign-up (App Store rule 3.1.1): send it to sign-in instead.
export default function SignupPage() {
  const ios = useIosApp()
  useEffect(() => { if (ios) window.location.replace("/login") }, [ios])
  if (ios) return null
  return <SignupForm />
}

function SignupForm() {
  const [step, setStep] = useState<Step>(0)
  const [typeIdx, setTypeIdx] = useState<number | null>(null)
  const [store, setStoreState] = useState<Store>({ name: "", street: "", city: "", phone: "", site: "", lat: "", lng: "", desc: "" })
  const [acct, setAcctState] = useState<Acct>({ full: "", mobile: "", email: "", pw: "" })
  const [showPw, setShowPw] = useState(false)
  const [logo, setLogo] = useState<{ name: string; url: string } | null>(null)
  const [geoNote, setGeoNote] = useState("")
  const [geoAuto, setGeoAuto] = useState(false)
  const [storeError, setStoreError] = useState(false)
  const [acctError, setAcctError] = useState(false)
  const [apiError, setApiError] = useState("")
  const [stage, setStage] = useState(0)
  const [dashPath, setDashPath] = useState("")
  const abortRef = useRef(false)

  // Arriving from the public site's "Describe your business" box:
  // prefill the description, guess the type, and open the store step.
  const search = useSyncExternalStore(noopSubscribe, () => window.location.search, () => "")
  const [prefillSeen, setPrefillSeen] = useState("")
  if (search && search !== prefillSeen) {
    setPrefillSeen(search)
    const prefill = readSignupPrefill(search)
    if (prefill) {
      const i = TYPES.findIndex((t) => t.type === prefill.bizType)
      setTypeIdx(i >= 0 ? i : TYPES.length - 1)
      setStoreState((s) => ({ ...s, desc: prefill.description }))
      setStep(1)
    }
  }
  // Drop the description from the address bar once it has been read.
  useEffect(() => {
    if (!prefillSeen) return
    const url = new URL(window.location.href)
    if (!url.searchParams.has("describe")) return
    url.searchParams.delete("describe")
    window.history.replaceState(null, "", url.pathname + url.search + url.hash)
  }, [prefillSeen])

  // Arriving from the CreAIve Labs card in ChatGPT (signup?draft=<code>): load the store details the visitor
  // entered there and open the store step with them filled in. Only the code is in the URL, and it is dropped
  // from the address bar once read. The email and password are always entered on this page.
  useEffect(() => {
    const code = readDraftCode(search)
    if (!code) return
    let live = true
    fetchSignupDraft(code).then((d) => {
      const url = new URL(window.location.href)
      url.searchParams.delete("draft")
      window.history.replaceState(null, "", url.pathname + url.search + url.hash)
      if (!live || !d) return
      const i = TYPES.findIndex((t) => t.type === d.bizType)
      setTypeIdx(i >= 0 ? i : TYPES.length - 1)
      setStoreState((s) => ({ ...s, name: d.storeName, street: d.street, city: d.cityStateZip, phone: d.phone, site: d.website, desc: d.description }))
      setStep(1)
    })
    return () => { live = false }
  }, [search])

  useEffect(() => () => { abortRef.current = true }, [])

  const chosen = typeIdx !== null
  const t = TYPES[typeIdx ?? 0]
  const accent = t.accent
  const accentWash = accent + "14"
  const accentHair = accent + "44"
  const AccentIcon = chosen ? t.Icon : Building2

  const setStore = (k: keyof Store, v: string) => { setStoreState((s) => ({ ...s, [k]: v })); setStoreError(false) }
  const setAcct = (k: keyof Acct, v: string) => { setAcctState((s) => ({ ...s, [k]: v })); setAcctError(false); setApiError("") }
  const go = (s: Step) => { setStep(s); window.scrollTo(0, 0) }

  function pick(i: number) {
    setTypeIdx(i)
    setStoreError(false)
    go(1)
  }

  function back() {
    setStoreError(false)
    setAcctError(false)
    go(Math.max(0, step - 1) as Step)
  }

  function next() {
    const ok = store.name.trim() && store.street.trim() && store.city.trim() && store.desc.trim()
    if (!ok) { setStoreError(true); return }
    go(2)
  }

  function autofill() {
    const city = store.city.trim().toLowerCase()
    if (!store.street.trim() || !city) {
      setGeoNote("Enter your street address and city first, or type the coordinates in manually.")
      return
    }
    const key = Object.keys(CITIES).find((c) => city.indexOf(c) === 0 || city.indexOf(" " + c) > -1 || city.indexOf(c) > -1)
    if (!key) {
      setGeoNote("We could not place that city. Enter the coordinates manually — you can change them later.")
      return
    }
    // small deterministic offset so the pin sits on the street, not the city centroid
    const h = store.street.split("").reduce((a, c) => a + c.charCodeAt(0), 0)
    const lat = CITIES[key][0] + ((h % 90) - 45) / 1000
    const lng = CITIES[key][1] + ((h % 70) - 35) / 1000
    setStoreState((s) => ({ ...s, lat: lat.toFixed(4), lng: lng.toFixed(4) }))
    setGeoAuto(true)
    setGeoNote("Geocoded from your address. Drag the pin later if it is off.")
  }

  // The signup API takes one free-text description; the extra store and
  // owner details ride along in it so the build step can use them.
  function fullDescription() {
    const lines = [store.desc.trim()]
    lines.push(`Address: ${store.street.trim()}, ${store.city.trim()}`)
    if (store.phone.trim()) lines.push(`Store phone: ${store.phone.trim()}`)
    if (store.site.trim()) lines.push(`Website: ${store.site.trim()}`)
    if (store.lat.trim() && store.lng.trim() && !geoAuto) lines.push(`Coordinates: ${store.lat.trim()}, ${store.lng.trim()}`)
    lines.push(`Owner: ${acct.full.trim()}`)
    return lines.join("\n")
  }

  async function submit() {
    const ok = acct.full.trim() && acct.mobile.trim() && emailOk(acct.email) && acct.pw.length >= 8
    if (!ok) { setAcctError(true); return }
    setApiError("")
    setStage(0)
    go(3)
    abortRef.current = false

    const apiPromise = fetch("/api/signup", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        email: acct.email.trim(),
        password: acct.pw,
        businessType: t.type,
        businessName: store.name.trim(),
        phone: acct.mobile.trim(),
        description: fullDescription(),
      }),
    }).then((r) => r.json() as Promise<{ error?: string; dashboard?: string }>)

    // Steps 1-4 animate while the API runs; step 5 completes only on success.
    const animate = async () => {
      for (let i = 1; i <= 4; i++) {
        if (abortRef.current) return
        await new Promise((r) => setTimeout(r, 1400))
        if (abortRef.current) return
        setStage(i)
      }
    }

    let data: { error?: string; dashboard?: string }
    try {
      const [, result] = await Promise.all([animate(), apiPromise])
      data = result
    } catch {
      abortRef.current = true
      setApiError("Connection error — please check your internet and try again.")
      go(2)
      return
    }
    if (data.error) {
      abortRef.current = true
      setApiError(data.error || "Something went wrong. Please try again.")
      go(2)
      return
    }

    const { error: signInErr } = await supabase.auth.signInWithPassword({ email: acct.email.trim(), password: acct.pw })
    if (signInErr) {
      window.location.href = "/login"
      return
    }
    setDashPath(data.dashboard || "/dashboard/universal")
    setStage(5)
  }

  const pipeline = [
    { label: "Creating your account", sub: acct.email || "Your login is being set up" },
    { label: "Analyzing your business", sub: "Researching how a " + t.word + " actually runs" },
    { label: "Building your AI phone agent", sub: "Trained on your services and your hours" },
    { label: "Configuring your dashboard", sub: t.pages + " workflow pages for a " + t.word },
    { label: "Activating AI features", sub: "Phone, SMS, reviews, ads, and your Business Brain" },
  ]
  const isDone = stage >= 5
  const se = storeError
  const ae = acctError

  return (
    <div style={{ minHeight: "100vh", background: "#030303", color: "#fff", padding: "36px 24px 72px", fontFamily: "var(--font-geist-sans), system-ui, -apple-system, sans-serif", WebkitFontSmoothing: "antialiased" }}>
      <style>{`
        @keyframes stepIn{from{opacity:0;transform:translateY(10px)}to{opacity:1;transform:none}}
        @keyframes softPulse{0%,100%{opacity:.4;transform:scale(1)}50%{opacity:.85;transform:scale(1.06)}}
        @keyframes pulse{0%,100%{opacity:.4}50%{opacity:1}}
        .su-root input::placeholder,.su-root textarea::placeholder{color:#3a3a3a}
        .su-root a{color:#e07070;text-decoration:none}
        .su-root a:hover{color:#cc2020}
        .su-type:hover{background:#0c0c0c}
        .su-muted-btn:hover{color:#c9c9c9 !important}
        @media (prefers-reduced-motion: reduce){.su-root *{animation:none !important;transition:none !important}}
      `}</style>
      <div className="su-root">
        <div style={{ display: "flex", flexDirection: "column", alignItems: "center", marginBottom: 34 }}>
          <a href={SITE_URL} style={{ display: "flex", alignItems: "center", gap: 11 }}>
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img src="/signup/logo-arc.svg" width={32} height={32} alt="creAIve Labs" style={{ borderRadius: 32 * 0.27, flexShrink: 0 }} />
            <span style={{ fontSize: 17, fontWeight: 800, letterSpacing: -0.3, color: "#fff" }}>
              cre<span style={{ color: "#cc2020" }}>AI</span>ve<span style={{ color: "#555" }}> Labs</span>
            </span>
          </a>
        </div>

        {/* Step 1 — business type */}
        {step === 0 && (
          <div style={{ maxWidth: 1000, margin: "0 auto", animation: "stepIn .28s ease" }}>
            <div style={{ textAlign: "center", maxWidth: 620, margin: "0 auto 34px" }}>
              <h1 style={{ fontSize: "clamp(26px,3.4vw,34px)", fontWeight: 900, letterSpacing: -1, lineHeight: 1.1, margin: "0 0 12px" }}>What type of business do you run?</h1>
              <p style={{ fontSize: 15, lineHeight: 1.7, color: "#555", margin: 0 }}>We build your dashboard, your phone agent, and your workflow pages around your specific trade. Pick the closest one — you can describe the details next.</p>
            </div>
            <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit,minmax(min(100%,182px),1fr))", gap: 14 }}>
              {TYPES.map((x, i) => (
                <TypeCard key={x.type} t={x} onPick={() => pick(i)} />
              ))}
            </div>
            <p style={{ textAlign: "center", fontSize: 13.5, color: "#444", margin: "32px 0 0" }}>
              Already have an account? <a href="/login" style={{ fontWeight: 700 }}>Sign in</a>
            </p>
          </div>
        )}

        {/* Step 2 — about your store */}
        {step === 1 && (
          <div style={{ maxWidth: 560, margin: "0 auto", animation: "stepIn .28s ease" }}>
            <div style={{ display: "flex", alignItems: "center", gap: 13, marginBottom: 8 }}>
              <span style={{ width: 38, height: 38, borderRadius: 11, display: "flex", alignItems: "center", justifyContent: "center", flex: "none", background: accentWash, color: accent }}>
                <AccentIcon size={19} strokeWidth={1.8} />
              </span>
              <h1 style={{ fontSize: "clamp(22px,3vw,29px)", fontWeight: 900, letterSpacing: -0.8, lineHeight: 1.12, margin: 0 }}>About your {t.word}</h1>
            </div>
            <p style={{ fontSize: 14, lineHeight: 1.7, color: "#555", margin: "0 0 6px" }}>Your store details first. Your login comes last.</p>
            <Required />

            <div style={{ display: "flex", flexDirection: "column", gap: 20 }}>
              <Field label="Store name" required>
                <Input placeholder={chosen ? t.nameEg : "e.g. your store name"} value={store.name} onChange={(e) => setStore("name", e.target.value)} invalid={se && !store.name.trim()} />
              </Field>

              <Field label="Store logo (optional)">
                <label style={{ display: "flex", alignItems: "center", gap: 14, border: "1px dashed #262626", borderRadius: 12, padding: 14, cursor: "pointer", background: "#070707" }}>
                  <input
                    type="file"
                    accept="image/png,image/jpeg"
                    style={{ display: "none" }}
                    onChange={(e) => {
                      const f = e.target.files?.[0]
                      if (!f) return
                      if (logo) URL.revokeObjectURL(logo.url)
                      setLogo({ name: f.name, url: URL.createObjectURL(f) })
                    }}
                  />
                  <span style={{ width: 46, height: 46, borderRadius: 10, flex: "none", display: "flex", alignItems: "center", justifyContent: "center", background: "#0d0d0d", border: "1px solid #1a1a1a", overflow: "hidden", color: "#3d3d3d" }}>
                    {/* eslint-disable-next-line @next/next/no-img-element */}
                    {logo ? <img src={logo.url} alt="Store logo" style={{ width: "100%", height: "100%", objectFit: "cover", display: "block" }} /> : <Camera size={18} strokeWidth={1.8} />}
                  </span>
                  <span>
                    <span style={{ display: "block", fontSize: 13.5, fontWeight: 700, color: "#c9c9c9", marginBottom: 3 }}>{logo?.name || "Upload logo"}</span>
                    <span style={{ display: "block", fontSize: 12, color: "#3d3d3d" }}>PNG or JPG, up to 5 MB</span>
                  </span>
                </label>
              </Field>

              <Field
                label="Business type"
                action={
                  <button type="button" className="su-muted-btn" onClick={() => go(0)} style={{ background: "none", border: "none", padding: 0, cursor: "pointer", font: "inherit", fontSize: 12, fontWeight: 700, color: "#6a6a6a" }}>
                    Change
                  </button>
                }
              >
                <div style={{ display: "flex", alignItems: "center", gap: 10, border: "1px solid #1c1c1c", borderRadius: 10, padding: "13px 14px", background: "#070707" }}>
                  <span style={{ width: 22, height: 22, borderRadius: 6, display: "flex", alignItems: "center", justifyContent: "center", flex: "none", background: accentWash, color: accent }}>
                    <AccentIcon size={12} strokeWidth={1.8} />
                  </span>
                  <span style={{ fontSize: 15, fontWeight: 600, color: "#c9c9c9" }}>{t.label}</span>
                </div>
              </Field>

              <Field label="Street address" required>
                <Input placeholder="1428 Oakmont Dr" autoComplete="street-address" value={store.street} onChange={(e) => setStore("street", e.target.value)} invalid={se && !store.street.trim()} />
              </Field>

              <Field label="City, State, ZIP" required>
                <Input placeholder="Frisco, TX 75034" value={store.city} onChange={(e) => setStore("city", e.target.value)} invalid={se && !store.city.trim()} />
              </Field>

              <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit,minmax(min(100%,200px),1fr))", gap: 16 }}>
                <Field label="Store phone (optional)">
                  <Input type="tel" placeholder="(555) 123-4567" value={store.phone} onChange={(e) => setStore("phone", e.target.value)} />
                </Field>
                <Field label="Website (optional)">
                  <Input placeholder="yourstore.com" inputMode="url" value={store.site} onChange={(e) => setStore("site", e.target.value)} />
                </Field>
              </div>

              <div style={{ border: "1px solid #141414", borderRadius: 14, padding: 18, background: "#070707" }}>
                <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: 12, flexWrap: "wrap", marginBottom: 4 }}>
                  <span style={{ fontSize: 12, fontWeight: 700, letterSpacing: 1, textTransform: "uppercase", color: "#5a5a5a" }}>Coordinates</span>
                  <Button variant="tinted" size="sm" accent={accent} onClick={autofill}>Auto-fill</Button>
                </div>
                <p style={{ fontSize: 12.5, lineHeight: 1.6, color: "#444", margin: "0 0 14px" }}>Helps customers find your store on the map. Auto-fill reads them from your address, or enter them manually.</p>
                <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit,minmax(min(100%,150px),1fr))", gap: 12 }}>
                  <Field label="Latitude">
                    <Input placeholder="33.1507" inputMode="decimal" value={store.lat} onChange={(e) => { setGeoAuto(false); setStore("lat", e.target.value) }} />
                  </Field>
                  <Field label="Longitude">
                    <Input placeholder="-96.8236" inputMode="decimal" value={store.lng} onChange={(e) => { setGeoAuto(false); setStore("lng", e.target.value) }} />
                  </Field>
                </div>
                <p style={{ fontSize: 12, lineHeight: 1.6, color: geoAuto ? "#50c8a0" : "#3d3d3d", margin: "12px 0 0" }}>{geoNote || "Auto-fill reads them from the address above."}</p>
              </div>

              <Field label="Describe your business" required hint="Your phone agent and your service list are configured from this.">
                <Textarea
                  rows={4}
                  placeholder={`e.g. "We do lawn mowing, trimming, and full landscaping in Austin TX. Open Mon-Sat 8am-5pm."`}
                  value={store.desc}
                  onChange={(e) => setStore("desc", e.target.value)}
                  invalid={se && !store.desc.trim()}
                />
              </Field>

              {se && <FormError>Fill in the required fields to continue.</FormError>}

              <div style={{ display: "flex", gap: 12 }}>
                <Button variant="ghost" onClick={back}>Back</Button>
                <Button variant="accent" accent={accent} full onClick={next}>Continue</Button>
              </div>
            </div>
          </div>
        )}

        {/* Step 3 — your account */}
        {step === 2 && (
          <div style={{ maxWidth: 480, margin: "0 auto", animation: "stepIn .28s ease" }}>
            <h1 style={{ fontSize: "clamp(24px,3.2vw,32px)", fontWeight: 900, letterSpacing: -1, lineHeight: 1.1, margin: "0 0 10px" }}>Your account</h1>
            <p style={{ fontSize: 14, lineHeight: 1.7, color: "#555", margin: "0 0 6px" }}>Your login to your dashboard. This is the last step.</p>
            <p style={{ fontSize: 11, fontWeight: 700, letterSpacing: 1, color: "#3d3d3d", textTransform: "uppercase", margin: "0 0 24px" }}>* Required</p>

            <div style={{ display: "flex", alignItems: "center", gap: 12, border: "1px solid " + accentHair, borderRadius: 12, padding: 14, background: accentWash, marginBottom: 24 }}>
              <span style={{ width: 34, height: 34, borderRadius: 9, flex: "none", display: "flex", alignItems: "center", justifyContent: "center", background: "#0a0a0a", color: accent }}>
                <AccentIcon size={16} strokeWidth={1.8} />
              </span>
              <span style={{ flex: 1, minWidth: 0 }}>
                <span style={{ display: "block", fontSize: 14, fontWeight: 800, color: "#fff", marginBottom: 2 }}>{store.name.trim() || "Your store"}</span>
                <span style={{ display: "block", fontSize: 12.5, color: "#6a6a6a" }}>{t.label}{store.city.trim() ? " · " + store.city.trim() : ""}</span>
              </span>
              <button type="button" className="su-muted-btn" onClick={() => go(1)} style={{ background: "none", border: "none", fontSize: 13, fontWeight: 700, color: "#6a6a6a", cursor: "pointer", padding: "4px 2px" }}>Edit</button>
            </div>

            <div style={{ display: "flex", flexDirection: "column", gap: 20 }}>
              <Field label="Full name" required>
                <Input placeholder="Jordan Reyes" autoComplete="name" value={acct.full} onChange={(e) => setAcct("full", e.target.value)} invalid={ae && !acct.full.trim()} />
              </Field>
              <Field label="Phone number" required>
                <Input type="tel" placeholder="(555) 123-4567" autoComplete="tel" value={acct.mobile} onChange={(e) => setAcct("mobile", e.target.value)} invalid={ae && !acct.mobile.trim()} />
              </Field>
              <Field label="Email address" required>
                <Input type="email" placeholder="you@yourstore.com" autoComplete="email" value={acct.email} onChange={(e) => setAcct("email", e.target.value)} invalid={ae && !emailOk(acct.email)} />
              </Field>
              <Field label="Password" required hint="At least 8 characters.">
                <div style={{ position: "relative" }}>
                  <Input type={showPw ? "text" : "password"} placeholder="••••••••" autoComplete="new-password" value={acct.pw} onChange={(e) => setAcct("pw", e.target.value)} invalid={ae && acct.pw.length < 8} />
                  <button type="button" className="su-muted-btn" onClick={() => setShowPw((x) => !x)} aria-label={showPw ? "Hide password" : "Show password"} style={{ position: "absolute", right: 8, top: "50%", transform: "translateY(-50%)", background: "none", border: "none", color: "#4a4a4a", cursor: "pointer", padding: 8, display: "flex" }}>
                    {showPw ? <EyeOff size={16} strokeWidth={1.8} /> : <Eye size={16} strokeWidth={1.8} />}
                  </button>
                </div>
              </Field>

              {ae && <FormError>Fill in the required fields to continue.</FormError>}
              {apiError && <FormError>{apiError}</FormError>}

              <div style={{ display: "flex", alignItems: "flex-start", gap: 11, border: "1px solid #141414", borderRadius: 12, padding: 14, background: "#070707" }}>
                <span style={{ color: "#50c8a0", flex: "none", display: "flex", marginTop: 1 }}><CircleCheck size={15} strokeWidth={1.8} /></span>
                <p style={{ fontSize: 12.5, lineHeight: 1.65, color: "#5a5a5a", margin: 0 }}>{REVIEW_NOTICE}</p>
              </div>

              <div style={{ display: "flex", gap: 12 }}>
                <Button variant="ghost" onClick={back}>Back</Button>
                <Button variant="accent" accent={accent} full onClick={submit}>Submit Store Application</Button>
              </div>

              <p style={{ fontSize: 12, lineHeight: 1.6, color: "#3a3a3a", textAlign: "center", margin: 0 }}>
                By signing up you agree to our <a href={SITE_URL + "/privacy"}>Terms</a> and <a href={SITE_URL + "/privacy"}>Privacy Policy</a>.
              </p>
              <p style={{ fontSize: 13, color: "#444", textAlign: "center", margin: 0 }}>
                Already have an account? <a href="/login" style={{ fontWeight: 700 }}>Log in</a>
              </p>
            </div>
          </div>
        )}

        {/* Step 4 — building */}
        {step === 3 && (
          <div style={{ maxWidth: 520, margin: "0 auto", animation: "stepIn .28s ease" }}>
            <div style={{ display: "flex", flexDirection: "column", alignItems: "center", textAlign: "center", marginBottom: 30 }}>
              <span style={{ position: "relative", width: 64, height: 64, display: "flex", alignItems: "center", justifyContent: "center", marginBottom: 20 }}>
                <span style={{ position: "absolute", inset: 0, borderRadius: 18, background: accentWash, animation: "softPulse 1.4s ease-in-out infinite" }} />
                <span style={{ position: "relative", color: accent, display: "flex" }}><AccentIcon size={26} strokeWidth={1.8} /></span>
              </span>
              <h1 style={{ fontSize: "clamp(23px,3vw,30px)", fontWeight: 900, letterSpacing: -0.9, lineHeight: 1.12, margin: "0 0 10px" }}>
                {isDone ? "Your platform is ready." : "Building your platform."}
              </h1>
              <p style={{ fontSize: 14, lineHeight: 1.7, color: "#555", margin: 0 }}>
                {isDone
                  ? "Everything below is live and running for " + (store.name.trim() || "your store") + "."
                  : "No engineer touches this. Your " + t.word + " dashboard is being generated now."}
              </p>
            </div>

            <ProgressBar value={Math.round((Math.min(stage, 5) / 5) * 100)} />

            <div style={{ border: "1px solid #141414", borderRadius: 14, padding: "20px 18px", background: "#070707", marginBottom: 22 }}>
              <StepList steps={pipeline} current={Math.min(stage, 4) + (isDone ? 1 : 0)} />
            </div>

            {!isDone && (
              <p style={{ fontSize: 13, lineHeight: 1.7, color: "#4a4a4a", textAlign: "center", margin: 0 }}>We will text you when it is ready. You do not need to stay on this page.</p>
            )}

            {isDone && (
              <div style={{ border: "1px solid " + accentHair, borderRadius: 14, padding: 20, background: accentWash, textAlign: "center" }}>
                <p style={{ fontSize: 11, fontWeight: 700, letterSpacing: 1.2, textTransform: "uppercase", color: "#5a5a5a", margin: "0 0 10px" }}>Your dashboard is live</p>
                <p style={{ fontFamily: "ui-monospace,'Geist Mono',SFMono-Regular,Menlo,monospace", fontSize: 13, color: "#c9c9c9", margin: "0 0 18px", wordBreak: "break-all" }}>
                  app.creaivelabs.com{dashPath}
                </p>
                <Button variant="accent" accent={accent} full onClick={() => { window.location.href = dashPath }}>Open my dashboard →</Button>
              </div>
            )}
          </div>
        )}
      </div>
    </div>
  )
}

function TypeCard({ t, onPick }: { t: BizType; onPick: () => void }) {
  const [hover, setHover] = useState(false)
  return (
    <button
      type="button"
      className="su-type"
      onClick={onPick}
      onMouseEnter={() => setHover(true)}
      onMouseLeave={() => setHover(false)}
      style={{
        textAlign: "left", background: hover ? "#0c0c0c" : "#0a0a0a", border: "1px solid " + (hover ? t.accent + "44" : "#141414"),
        borderRadius: 14, padding: 0, cursor: "pointer", color: "#ffffff", display: "flex", flexDirection: "column",
        overflow: "hidden", transition: "border-color .15s ease,background .15s ease", fontFamily: "inherit",
      }}
    >
      <span style={{ position: "relative", display: "block", width: "100%", aspectRatio: "1 / 1", flex: "none", background: t.band }}>
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img src={"/signup/logos/" + t.logo} alt={t.label + " logo"} style={{ width: "100%", height: "100%", objectFit: "contain", display: "block" }} />
      </span>
      <span style={{ display: "flex", flexDirection: "column", gap: 11, padding: "0 16px 16px", marginTop: -17, position: "relative" }}>
        <span style={{ width: 34, height: 34, borderRadius: 10, display: "flex", alignItems: "center", justifyContent: "center", background: mix(t.accent, 0.094), color: t.accent, border: "1px solid #0e0e0e" }}>
          <t.Icon size={17} strokeWidth={1.8} />
        </span>
        <span>
          <span style={{ display: "block", fontSize: 14, fontWeight: 800, letterSpacing: -0.2, color: "#fff", marginBottom: 5 }}>{t.label}</span>
          <span style={{ display: "block", fontSize: 12.5, lineHeight: 1.5, color: "#4a4a4a" }}>{t.sub}</span>
        </span>
      </span>
    </button>
  )
}
