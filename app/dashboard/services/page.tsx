"use client"

import { useEffect, useState } from "react"
import { supabase } from "@/lib/supabase"
import Link from "next/link"

interface Stats {
  calls: { restaurant: number; landscaping: number; contractor: number; grooming: number }
  reviews: { total: number; landscaping: number; contractor: number; restaurant: number; grooming: number }
  rebooks: { total: number }
  photos: { total: number }
  appointments: { total: number }
}

const AGENTS = [
  { label: "Restaurant AI", abbr: "RS", color: "#e05555", bg: "#1a0808", desc: "Takes orders, detects complaints, sends to Clover POS", href: "/dashboard/restaurant/calls", statKey: "restaurant" },
  { label: "Landscaping AI", abbr: "LS", color: "#50c8a0", bg: "#0a1a10", desc: "Handles booking calls, qualifies leads, routes to crew", href: "/dashboard/landscaping/calls", statKey: "landscaping" },
  { label: "Contractor AI", abbr: "CT", color: "#e07030", bg: "#1a0e08", desc: "Answers estimate requests, captures contact details", href: "/dashboard/contractor/calls", statKey: "contractor" },
  { label: "Woof Gang AI", abbr: "WG", color: "#c47a2b", bg: "#1a1008", desc: "Books grooming appointments, detects unhappy pet owners", href: "/dashboard/grooming/calls", statKey: "grooming" },
]

const CRONS = [
  { label: "Review Request SMS", color: "#8060e0", schedule: "Daily at 8:00 PM", desc: "Sends Google review request after every completed job — landscaping, contractor, restaurant", path: "/api/reviews/auto-send" },
  { label: "Rebook Reminders", color: "#e07030", schedule: "Daily at 10:00 AM", desc: "SMS reminder sent 6–7 weeks after last service to clients who haven't rebooked", path: "/api/rebook" },
  { label: "Google Business Post", color: "#4a9edd", schedule: "Every Monday at 9:00 AM", desc: "AI writes and publishes a weekly Google Business update post automatically", path: "/api/google-business/weekly-post" },
  { label: "Photo Cleanup", color: "#555", schedule: "Daily at 2:00 AM", desc: "Removes orphaned photos from storage that no longer belong to active jobs", path: "/api/cleanup-photos" },
]

const FEATURES = [
  { label: "AI Review Responses", color: "#8060e0", desc: "Claude reads each Google review and writes a personalized, human-sounding reply — posted automatically" },
  { label: "Auto Social Posts", color: "#4a9edd", desc: "Upload a before/after job photo → Claude writes the caption → posts to Instagram & Facebook instantly" },
  { label: "Unhappy Caller Alerts", color: "#e05555", desc: "Retell AI detects negative sentiment in real-time — owner gets an SMS before the call even ends" },
  { label: "Clover POS Integration", color: "#50c8a0", desc: "Restaurant orders taken by AI are automatically sent to the Clover POS system — no manual entry" },
  { label: "Pickup Ready SMS", color: "#c47a2b", desc: "One-click SMS to notify customers their order or groomed pet is ready for pickup" },
  { label: "Crew App", color: "#8060e0", desc: "Field crew clocks in/out, uploads job photos, and views assigned jobs — all from their phone" },
]

export default function ServicesHub() {
  const [stats, setStats] = useState<Stats>({
    calls: { restaurant: 0, landscaping: 0, contractor: 0, grooming: 0 },
    reviews: { total: 0, landscaping: 0, contractor: 0, restaurant: 0, grooming: 0 },
    rebooks: { total: 0 },
    photos: { total: 0 },
    appointments: { total: 0 },
  })
  const [loading, setLoading] = useState(true)
  const weekAgo = new Date(Date.now() - 7 * 24 * 60 * 60 * 1000).toISOString()
  const monthAgo = new Date(Date.now() - 30 * 24 * 60 * 60 * 1000).toISOString()

  useEffect(() => {
    Promise.all([
      supabase.from("calls").select("business_type", { count: "exact" }).eq("business_type", "restaurant").gte("created_at", weekAgo),
      supabase.from("calls").select("business_type", { count: "exact" }).eq("business_type", "landscaping").gte("created_at", weekAgo),
      supabase.from("calls").select("business_type", { count: "exact" }).eq("business_type", "contractor").gte("created_at", weekAgo),
      supabase.from("calls").select("business_type", { count: "exact" }).eq("business_type", "grooming").gte("created_at", weekAgo),
      supabase.from("review_requests").select("id, business_type", { count: "exact" }).gte("sent_at", monthAgo),
      supabase.from("rebook_requests").select("id", { count: "exact" }).gte("sent_at", monthAgo),
      supabase.from("job_photos").select("id", { count: "exact" }),
      supabase.from("grooming_appointments").select("id", { count: "exact" }),
    ]).then(([rCall, lCall, cCall, gCall, reviews, rebooks, photos, appts]) => {
      const reviewData = reviews.data ?? []
      setStats({
        calls: {
          restaurant: rCall.count ?? 0,
          landscaping: lCall.count ?? 0,
          contractor: cCall.count ?? 0,
          grooming: gCall.count ?? 0,
        },
        reviews: {
          total: reviews.count ?? 0,
          landscaping: reviewData.filter((r: any) => r.business_type === "landscaping").length,
          contractor: reviewData.filter((r: any) => r.business_type === "contractor").length,
          restaurant: reviewData.filter((r: any) => r.business_type === "restaurant").length,
          grooming: reviewData.filter((r: any) => r.business_type === "grooming").length,
        },
        rebooks: { total: rebooks.count ?? 0 },
        photos: { total: photos.count ?? 0 },
        appointments: { total: appts.count ?? 0 },
      })
      setLoading(false)
    })
  }, [])

  return (
    <div style={{ padding: "24px 20px", maxWidth: 960, margin: "0 auto" }}>
      <div style={{ marginBottom: 28 }}>
        <h1 style={{ fontSize: 24, fontWeight: 900, marginBottom: 4 }}>Services & Automations</h1>
        <p style={{ color: "#555", fontSize: 13 }}>Everything creAIve Labs runs for your clients — all in one place</p>
      </div>

      {/* AI Phone Agents */}
      <section style={{ marginBottom: 36 }}>
        <div style={{ fontSize: 11, fontWeight: 700, color: "#555", textTransform: "uppercase", letterSpacing: 0.8, marginBottom: 14 }}>AI Phone Agents</div>
        <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fill, minmax(220px, 1fr))", gap: 12 }}>
          {AGENTS.map(a => (
            <Link key={a.label} href={a.href} style={{ textDecoration: "none" }}>
              <div style={{ background: "#0a0a0a", border: `1px solid #1a1a1a`, borderRadius: 14, padding: 18, height: "100%", transition: "border-color 0.15s" }}
                onMouseEnter={e => (e.currentTarget.style.borderColor = a.color + "66")}
                onMouseLeave={e => (e.currentTarget.style.borderColor = "#1a1a1a")}>
                <div style={{ display: "flex", justifyContent: "space-between", alignItems: "flex-start", marginBottom: 12 }}>
                  <div style={{ background: a.bg, borderRadius: 9, width: 38, height: 38, display: "flex", alignItems: "center", justifyContent: "center" }}>
                    <span style={{ fontSize: 11, fontWeight: 900, color: a.color }}>{a.abbr}</span>
                  </div>
                  <div style={{ textAlign: "right" }}>
                    <div style={{ fontSize: 22, fontWeight: 900, color: a.color }}>{loading ? "—" : (stats.calls as any)[a.statKey]}</div>
                    <div style={{ fontSize: 10, color: "#444", fontWeight: 600 }}>calls / 7d</div>
                  </div>
                </div>
                <div style={{ fontSize: 14, fontWeight: 700, color: "#fff", marginBottom: 6 }}>{a.label}</div>
                <div style={{ fontSize: 12, color: "#555", lineHeight: 1.5 }}>{a.desc}</div>
                <div style={{ marginTop: 12, fontSize: 11, color: a.color, fontWeight: 600 }}>View call logs →</div>
              </div>
            </Link>
          ))}
        </div>
      </section>

      {/* Top Stats Bar */}
      <section style={{ marginBottom: 36 }}>
        <div style={{ fontSize: 11, fontWeight: 700, color: "#555", textTransform: "uppercase", letterSpacing: 0.8, marginBottom: 14 }}>This Month — Automation Activity</div>
        <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fill, minmax(180px, 1fr))", gap: 12 }}>
          {[
            { label: "Review Requests Sent", value: stats.reviews.total, color: "#8060e0", href: "/dashboard/services/reviews" },
            { label: "Rebook Reminders Sent", value: stats.rebooks.total, color: "#e07030", href: "/dashboard/services/sms" },
            { label: "Job Photos Uploaded", value: stats.photos.total, color: "#4a9edd", href: "/dashboard/services/photos" },
            { label: "Grooming Appointments", value: stats.appointments.total, color: "#c47a2b", href: "/dashboard/grooming/appointments" },
          ].map(s => (
            <Link key={s.label} href={s.href} style={{ textDecoration: "none" }}>
              <div style={{ background: "#0a0a0a", border: "1px solid #1a1a1a", borderRadius: 14, padding: 16 }}>
                <div style={{ marginBottom: 10 }}>
                  <span style={{ fontSize: 26, fontWeight: 900, color: s.color }}>{loading ? "—" : s.value}</span>
                </div>
                <div style={{ fontSize: 12, color: "#555", fontWeight: 600 }}>{s.label}</div>
              </div>
            </Link>
          ))}
        </div>
      </section>

      {/* Scheduled Crons */}
      <section style={{ marginBottom: 36 }}>
        <div style={{ fontSize: 11, fontWeight: 700, color: "#555", textTransform: "uppercase", letterSpacing: 0.8, marginBottom: 14 }}>Scheduled Automations (Cron Jobs)</div>
        <div style={{ background: "#0a0a0a", border: "1px solid #1a1a1a", borderRadius: 14, overflow: "hidden" }}>
          {CRONS.map((c, i) => (
            <div key={c.label} style={{ padding: "16px 20px", borderBottom: i < CRONS.length - 1 ? "1px solid #111" : "none", display: "flex", alignItems: "center", gap: 16 }}>
              <div style={{ width: 38, height: 38, borderRadius: 9, background: c.color + "18", display: "flex", alignItems: "center", justifyContent: "center", flexShrink: 0 }}>
                <span style={{ fontSize: 10, fontWeight: 900, color: c.color }}>{c.label.slice(0, 2).toUpperCase()}</span>
              </div>
              <div style={{ flex: 1, minWidth: 0 }}>
                <div style={{ display: "flex", alignItems: "center", gap: 10, marginBottom: 3 }}>
                  <span style={{ fontSize: 14, fontWeight: 700, color: "#fff" }}>{c.label}</span>
                  <span style={{ background: "#50c8a018", color: "#50c8a0", fontSize: 10, fontWeight: 700, padding: "2px 8px", borderRadius: 20, flexShrink: 0 }}>ACTIVE</span>
                </div>
                <div style={{ fontSize: 12, color: "#555", lineHeight: 1.5 }}>{c.desc}</div>
              </div>
              <div style={{ textAlign: "right", flexShrink: 0 }}>
                <div style={{ fontSize: 12, color: c.color, fontWeight: 600 }}>{c.schedule}</div>
                <div style={{ fontSize: 11, color: "#333", marginTop: 2 }}>Vercel Cron</div>
              </div>
            </div>
          ))}
        </div>
      </section>

      {/* Feature Cards */}
      <section style={{ marginBottom: 36 }}>
        <div style={{ fontSize: 11, fontWeight: 700, color: "#555", textTransform: "uppercase", letterSpacing: 0.8, marginBottom: 14 }}>Additional AI Features</div>
        <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fill, minmax(280px, 1fr))", gap: 12 }}>
          {FEATURES.map(f => (
            <div key={f.label} style={{ background: "#0a0a0a", border: "1px solid #1a1a1a", borderRadius: 14, padding: 18 }}>
              <div style={{ display: "flex", alignItems: "center", gap: 10, marginBottom: 10 }}>
                <div style={{ width: 34, height: 34, borderRadius: 8, background: f.color + "18", display: "flex", alignItems: "center", justifyContent: "center" }}>
                  <span style={{ fontSize: 10, fontWeight: 900, color: f.color }}>{f.label.slice(0, 2).toUpperCase()}</span>
                </div>
                <span style={{ fontSize: 14, fontWeight: 700, color: "#fff" }}>{f.label}</span>
              </div>
              <p style={{ fontSize: 12, color: "#555", lineHeight: 1.6 }}>{f.desc}</p>
            </div>
          ))}
        </div>
      </section>

      {/* Review breakdown */}
      <section style={{ marginBottom: 36 }}>
        <div style={{ fontSize: 11, fontWeight: 700, color: "#555", textTransform: "uppercase", letterSpacing: 0.8, marginBottom: 14 }}>Review Requests — Breakdown by Business</div>
        <div style={{ background: "#0a0a0a", border: "1px solid #1a1a1a", borderRadius: 14, overflow: "hidden" }}>
          {[
            { label: "Landscaping", color: "#50c8a0", value: stats.reviews.landscaping },
            { label: "Contractor", color: "#e07030", value: stats.reviews.contractor },
            { label: "Restaurant", color: "#e05555", value: stats.reviews.restaurant },
            { label: "Woof Gang Grooming", color: "#c47a2b", value: stats.reviews.grooming },
          ].map((b, i, arr) => (
            <div key={b.label} style={{ padding: "14px 20px", borderBottom: i < arr.length - 1 ? "1px solid #111" : "none", display: "flex", justifyContent: "space-between", alignItems: "center" }}>
              <div style={{ display: "flex", alignItems: "center", gap: 12 }}>
                <div style={{ width: 8, height: 8, borderRadius: "50%", background: b.color, flexShrink: 0 }} />
                <span style={{ fontSize: 14, fontWeight: 600, color: "#ccc" }}>{b.label}</span>
              </div>
              <div style={{ display: "flex", alignItems: "center", gap: 12 }}>
                <div style={{ height: 6, width: 100, background: "#111", borderRadius: 10, overflow: "hidden" }}>
                  <div style={{ height: "100%", width: stats.reviews.total > 0 ? `${Math.round((b.value / stats.reviews.total) * 100)}%` : "0%", background: b.color, borderRadius: 10 }} />
                </div>
                <span style={{ fontSize: 14, fontWeight: 700, color: b.color, minWidth: 24, textAlign: "right" }}>{loading ? "—" : b.value}</span>
              </div>
            </div>
          ))}
          <div style={{ padding: "12px 20px", background: "#060606", display: "flex", justifyContent: "flex-end" }}>
            <Link href="/dashboard/services/reviews" style={{ fontSize: 12, color: "#8060e0", textDecoration: "none", fontWeight: 600 }}>View all review requests →</Link>
          </div>
        </div>
      </section>
    </div>
  )
}
