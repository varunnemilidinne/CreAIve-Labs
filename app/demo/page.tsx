"use client"
import { useIosApp } from "@/lib/native"

import { useState, useEffect } from "react"
import { useRouter } from "next/navigation"

const FEATURES = [
  { title: "AI Receptionist", desc: "Your phone is answered 24/7 by an AI that books appointments, takes job requests, and captures every customer detail — automatically." },
  { title: "Overview Dashboard", desc: "See everything at a glance — today's jobs, crew status, new calls, revenue, and pending tasks — the moment you open the app." },
  { title: "Smart Scheduling", desc: "See your full team schedule at a glance. Assign jobs, track who's overdue, and get notified the moment work is done." },
  { title: "Crew Portal", desc: "Your crew gets a simple mobile app to see assigned jobs, clock in/out, and update job status in real time." },
  { title: "Business Brain", desc: "AI analyzes your call history, job data, and customer patterns to surface insights, flag slow periods, and tell you exactly what's working." },
  { title: "Predict & Prevent", desc: "Know which customers are about to churn before they do. AI predicts rebooking gaps and tells you who to reach out to — and when." },
  { title: "Search Dominator", desc: "Automatically post to Google, respond to reviews, optimize your listing, and keep your online presence sharp — without lifting a finger." },
  { title: "Customer Memory", desc: "Every caller's history is remembered. Your AI greets returning customers by name and knows their preferences before they say a word." },
  { title: "Push Notifications", desc: "Instant alerts when new jobs come in, crew members clock in, or your AI books an appointment." },
  { title: "Timecards & Pay", desc: "Track hours, set hourly rates, and calculate pay for every crew member — all in one place." },
]

const INDUSTRIES = [
  { name: "Grooming Salons", color: "#c47a2b", desc: "Appointments, groomer scheduling, deposit collection, pup-ready calls" },
  { name: "Landscaping", color: "#50c8a0", desc: "Job scheduling, crew routing, project tracking, route optimization" },
  { name: "Contractors", color: "#4a9edd", desc: "Estimates, job management, crew timecards, client history" },
  { name: "Restaurants", color: "#e05555", desc: "Orders, reservations, review automation, kitchen coordination" },
  { name: "Wellness & Med Spa", color: "#9b6edc", desc: "Booking, staff scheduling, client notes, appointment reminders" },
  { name: "Cleaning Services", color: "#40b09a", desc: "Job assignments, crew check-ins, before/after photos, billing" },
  { name: "Retail & Boutiques", color: "#e07030", desc: "Customer management, staff scheduling, inventory calls" },
  { name: "Any Service Business", color: "#888", desc: "If you have a team and customers — creAIve Labs works for you" },
]

const STEPS = [
  { num: "01", title: "We set up your AI", desc: "We configure an AI receptionist trained on your business — your services, prices, hours, and personality." },
  { num: "02", title: "Calls come in, AI handles it", desc: "Customers call your number. The AI books appointments, answers questions, and captures every detail." },
  { num: "03", title: "You run the business", desc: "Jobs appear in your dashboard instantly. Assign crew, track progress, and never miss a beat." },
]

// Both pages lead to business sign-up, which the iOS app must not offer (App Store rule 3.1.1).
export default function DemoPage() {
  const ios = useIosApp()
  useEffect(() => { if (ios) window.location.replace("/login") }, [ios])
  if (ios) return null
  return <DemoContent />
}

function DemoContent() {
  const router = useRouter()
  const [activeIndustry, setActiveIndustry] = useState(0)

  return (
    <div style={{ background: "#030303", minHeight: "100vh", color: "#fff", fontFamily: "system-ui, -apple-system, sans-serif" }}>

      {/* NAV */}
      <nav style={{ display: "flex", alignItems: "center", justifyContent: "space-between", padding: "12px 16px", paddingTop: "calc(env(safe-area-inset-top) + 12px)", borderBottom: "1px solid #111", position: "sticky", top: 0, background: "#030303cc", backdropFilter: "blur(12px)", zIndex: 100 }}>
        <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
          <svg width="28" height="28" viewBox="0 0 52 52" fill="none">
            <rect width="52" height="52" rx="14" fill="#111"/>
            <path d="M34 17a12 12 0 1 0 0 18" stroke="#cc2020" strokeWidth="2.8" strokeLinecap="round"/>
            <circle cx="34" cy="26" r="4" fill="#cc2020"/>
          </svg>
          <span style={{ fontWeight: 800, fontSize: 15 }}>cre<span style={{ color: "#e05555" }}>AI</span>ve</span>
        </div>
        <button onClick={() => router.push("/login")} style={{ padding: "8px 20px", borderRadius: 10, background: "#800000", border: "none", color: "#fff", fontSize: 13, fontWeight: 700, cursor: "pointer" }}>Sign In</button>
      </nav>

      {/* HERO */}
      <section style={{ textAlign: "center", padding: "clamp(60px, 10vw, 100px) 24px clamp(50px, 8vw, 80px)" }}>
        <div style={{ display: "inline-block", background: "#1a0a0a", border: "1px solid #cc202033", borderRadius: 20, padding: "6px 16px", fontSize: 12, color: "#e05555", fontWeight: 700, marginBottom: 28, letterSpacing: 0.5 }}>
          AI-POWERED BUSINESS MANAGEMENT
        </div>
        <h1 style={{ fontSize: "clamp(32px, 6vw, 68px)", fontWeight: 900, lineHeight: 1.08, marginBottom: 24, letterSpacing: -1.5 }}>
          Your business runs itself.<br />
          <span style={{ color: "#e05555" }}>Your AI handles the rest.</span>
        </h1>
        <p style={{ fontSize: 18, color: "#555", maxWidth: 560, margin: "0 auto 40px", lineHeight: 1.7 }}>
          creAIve Labs gives every local business an AI receptionist, smart scheduling, crew management, and customer memory — all in one platform.
        </p>
        <div style={{ display: "flex", gap: 12, justifyContent: "center", flexWrap: "wrap" }}>
          <button onClick={() => router.push("/onboard")} style={{ padding: "14px 32px", borderRadius: 12, background: "#cc2020", border: "none", color: "#fff", fontWeight: 700, fontSize: 15, cursor: "pointer" }}>
            Build My AI — Free →
          </button>
          <button onClick={() => router.push("/login")} style={{ padding: "14px 32px", borderRadius: 12, background: "transparent", border: "1px solid #222", color: "#888", fontWeight: 600, fontSize: 15, cursor: "pointer" }}>
            Sign In
          </button>
        </div>
      </section>

      {/* STATS */}
      <section style={{ display: "flex", justifyContent: "center", borderTop: "1px solid #0e0e0e", borderBottom: "1px solid #0e0e0e", flexWrap: "wrap" }}>
        {[
          { val: "24/7", label: "AI Receptionist" },
          { val: "< 2s", label: "Call Response Time" },
          { val: "100%", label: "Calls Captured" },
          { val: "4+", label: "Industries Supported" },
        ].map((s, i) => (
          <div key={i} style={{ flex: "1 1 160px", textAlign: "center", padding: "28px 20px", borderRight: i < 3 ? "1px solid #111" : "none" }}>
            <div style={{ fontSize: 28, fontWeight: 900, color: "#e05555" }}>{s.val}</div>
            <div style={{ fontSize: 11, color: "#333", marginTop: 5, fontWeight: 600, textTransform: "uppercase", letterSpacing: 0.5 }}>{s.label}</div>
          </div>
        ))}
      </section>

      {/* HOW IT WORKS */}
      <section style={{ maxWidth: 860, margin: "0 auto", padding: "80px 24px" }}>
        <div style={{ textAlign: "center", marginBottom: 52 }}>
          <h2 style={{ fontSize: "clamp(26px, 4vw, 38px)", fontWeight: 900, marginBottom: 10 }}>How it works</h2>
          <p style={{ color: "#444", fontSize: 15 }}>Set up in hours. Your AI is live the same day.</p>
        </div>
        <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(240px, 1fr))", gap: 20 }}>
          {STEPS.map((step, i) => (
            <div key={i} style={{ background: "#080808", border: "1px solid #111", borderRadius: 16, padding: "28px 24px" }}>
              <div style={{ fontSize: 10, fontWeight: 900, color: "#e05555", letterSpacing: 2, marginBottom: 14 }}>STEP {step.num}</div>
              <h3 style={{ fontSize: 17, fontWeight: 800, marginBottom: 10 }}>{step.title}</h3>
              <p style={{ color: "#444", fontSize: 13, lineHeight: 1.75 }}>{step.desc}</p>
            </div>
          ))}
        </div>
      </section>

      {/* FEATURES */}
      <section style={{ background: "#050505", borderTop: "1px solid #0e0e0e", borderBottom: "1px solid #0e0e0e", padding: "80px 24px" }}>
        <div style={{ maxWidth: 1000, margin: "0 auto" }}>
          <div style={{ textAlign: "center", marginBottom: 52 }}>
            <h2 style={{ fontSize: "clamp(26px, 4vw, 38px)", fontWeight: 900, marginBottom: 10 }}>Everything your business needs</h2>
            <p style={{ color: "#444", fontSize: 15 }}>One platform. No extra tools.</p>
          </div>
          <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(280px, 1fr))", gap: 18 }}>
            {FEATURES.map((f, i) => (
              <div key={i} style={{ background: "#080808", border: "1px solid #111", borderRadius: 16, padding: "22px 22px", transition: "border-color 0.2s" }}
                onMouseEnter={e => (e.currentTarget.style.borderColor = "#cc202033")}
                onMouseLeave={e => (e.currentTarget.style.borderColor = "#111")}>
                <h3 style={{ fontSize: 15, fontWeight: 800, marginBottom: 8, color: "#e8e8e8" }}>{f.title}</h3>
                <p style={{ color: "#444", fontSize: 13, lineHeight: 1.75 }}>{f.desc}</p>
              </div>
            ))}
          </div>
        </div>
      </section>

      {/* ANY BUSINESS */}
      <section style={{ maxWidth: 680, margin: "0 auto", padding: "80px 24px", textAlign: "center" }}>
        <h2 style={{ fontSize: "clamp(26px, 4vw, 38px)", fontWeight: 900, marginBottom: 16 }}>Works for any service business</h2>
        <p style={{ color: "#444", fontSize: 15, lineHeight: 1.8, marginBottom: 40 }}>
          Just describe what your business does — our AI figures out the rest. It builds a custom phone receptionist, sets up your dashboard, and has everything running in minutes. No forms, no technical setup.
        </p>
        <button onClick={() => router.push("/onboard")}
          style={{ padding: "16px 40px", borderRadius: 14, background: "#cc2020", border: "none", color: "#fff", fontWeight: 700, fontSize: 16, cursor: "pointer" }}>
          Describe My Business →
        </button>
      </section>

      {/* CTA */}
      <section style={{ background: "#070707", borderTop: "1px solid #0e0e0e", padding: "80px 24px", textAlign: "center" }}>
        <h2 style={{ fontSize: "clamp(28px, 5vw, 48px)", fontWeight: 900, marginBottom: 16, lineHeight: 1.1 }}>Ready to put your business on autopilot?</h2>
        <p style={{ color: "#444", fontSize: 16, marginBottom: 36, maxWidth: 480, margin: "0 auto 36px" }}>
          We set everything up for you. Your AI is live the same day.
        </p>
        <div style={{ display: "flex", gap: 12, justifyContent: "center", flexWrap: "wrap" }}>
          <a href="mailto:hello@creaivelabs.com" style={{ padding: "16px 40px", borderRadius: 12, background: "#cc2020", color: "#fff", fontWeight: 700, fontSize: 16, textDecoration: "none" }}>
            Contact Us →
          </a>
        </div>
        <p style={{ color: "#333", fontSize: 12, marginTop: 20 }}>No contracts. Cancel anytime.</p>
      </section>

      {/* FOOTER */}
      <footer style={{ borderTop: "1px solid #0a0a0a", padding: "24px 32px", display: "flex", justifyContent: "space-between", alignItems: "center", flexWrap: "wrap", gap: 12 }}>
        <div style={{ display: "flex", flexDirection: "column", gap: 4 }}>
          <span style={{ color: "#2a2a2a", fontSize: 12 }}>© 2026 creAIve Labs. All rights reserved.</span>
          <span style={{ color: "#2a2a2a", fontSize: 11 }}>13503 Copper Bed Rd, Herndon, VA 20171, US</span>
        </div>
        <div style={{ display: "flex", gap: 20, flexWrap: "wrap" }}>
          <a href="/privacy" style={{ color: "#2a2a2a", fontSize: 12, textDecoration: "none" }}>Privacy Policy</a>
          <a href="mailto:hello@creaivelabs.com" style={{ color: "#2a2a2a", fontSize: 12, textDecoration: "none" }}>Contact</a>
          <button onClick={() => router.push("/login")} style={{ background: "none", border: "none", color: "#2a2a2a", fontSize: 12, cursor: "pointer" }}>Sign In</button>
        </div>
      </footer>

    </div>
  )
}
