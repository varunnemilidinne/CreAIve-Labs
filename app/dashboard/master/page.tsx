"use client"

import { useEffect, useState } from "react"
import { supabase } from "@/lib/supabase"
import Link from "next/link"

interface Stat { label: string; value: string | number; color: string; sub?: string }

export default function MasterDashboard() {
  const [loading, setLoading] = useState(true)
  const [calls, setCalls] = useState({ total: 0, successful: 0, negative: 0 })
  const [reviews, setReviews] = useState({ sent: 0 })
  const [rebooks, setRebooks] = useState({ sent: 0 })
  const [jobs, setJobs] = useState({ completed: 0, active: 0, revenue: 0 })
  const [smsAlerts, setSmsAlerts] = useState({ booking: 0 })

  useEffect(() => {
    supabase.auth.getUser().then(({ data }) => {
      if (!data.user) { window.location.href = "/login"; return }
      loadData()
    })
  }, [])

  function loadData() {
    const today = new Date()
    const weekAgo = new Date(today.getTime() - 7 * 24 * 60 * 60 * 1000).toISOString()
    const monthAgo = new Date(today.getTime() - 30 * 24 * 60 * 60 * 1000).toISOString()

    Promise.all([
      // Calls this week
      supabase.from("calls").select("id, sentiment", { count: "exact" }).gte("created_at", weekAgo),
      // Reviews sent this month
      supabase.from("review_requests").select("id", { count: "exact" }).gte("sent_at", monthAgo),
      // Rebook SMS sent this month
      supabase.from("rebook_requests").select("id", { count: "exact" }).gte("sent_at", monthAgo),
      // Landscaping jobs
      supabase.from("landscaping_projects").select("id, status, job_value", { count: "exact" }).gte("created_at", monthAgo),
      // Contractor jobs
      supabase.from("contractor_jobs").select("id, status, value", { count: "exact" }).gte("created_at", monthAgo),
    ]).then(([callsRes, reviewsRes, rebooksRes, lsRes, ctRes]) => {
      const allCalls = callsRes.data ?? []
      const negativeCalls = allCalls.filter((c: any) => c.sentiment === "Negative").length
      setCalls({ total: callsRes.count ?? 0, successful: allCalls.length - negativeCalls, negative: negativeCalls })
      setReviews({ sent: reviewsRes.count ?? 0 })
      setRebooks({ sent: rebooksRes.count ?? 0 })

      const lsJobs = lsRes.data ?? []
      const ctJobs = ctRes.data ?? []
      const allJobs = [...lsJobs.map((j: any) => ({ ...j, value: j.job_value })), ...ctJobs]
      const completed = allJobs.filter(j => j.status === "completed").length
      const active = allJobs.filter(j => j.status === "in_progress" || j.status === "scheduled").length
      const revenue = allJobs.filter(j => j.status === "completed").reduce((sum, j) => sum + (j.value ?? 0), 0)
      setJobs({ completed, active, revenue })
      setLoading(false)
    })
  }

  const statGroups = [
    {
      title: "AI Calls — This Week",
      color: "#4a9edd",
      stats: [
        { label: "Total Calls", value: calls.total, color: "#4a9edd" },
        { label: "Successful", value: calls.successful, color: "#50c8a0" },
        { label: "Unhappy Callers", value: calls.negative, color: "#e05555" },
      ]
    },
    {
      title: "SMS Automation — This Month",
      color: "#8060e0",
      stats: [
        { label: "Review Requests Sent", value: reviews.sent, color: "#8060e0" },
        { label: "Rebook Reminders Sent", value: rebooks.sent, color: "#e07030" },
      ]
    },
    {
      title: "Jobs — This Month",
      color: "#50c8a0",
      stats: [
        { label: "Active Jobs", value: jobs.active, color: "#4a9edd" },
        { label: "Completed", value: jobs.completed, color: "#50c8a0" },
        { label: "Revenue", value: jobs.revenue > 0 ? `$${jobs.revenue.toLocaleString()}` : "—", color: "#50c8a0" },
      ]
    },
  ]

  const quickLinks = [
    { label: "Voice of Market", href: "/dashboard/master/voice-of-market", color: "#4a9edd" },
    { label: "Landscaping", href: "/dashboard/landscaping", color: "#50c8a0" },
    { label: "Contractor", href: "/dashboard/contractor", color: "#e07030" },
    { label: "Restaurant", href: "/dashboard/restaurant", color: "#e05555" },
    { label: "Woof Gang", href: "/dashboard/grooming", color: "#c47a2b" },
    { label: "Services & AI", href: "/dashboard/services", color: "#8060e0" },
    { label: "Crew Portal", href: "/crew", color: "#8060e0" },
    { label: "Time Cards", href: "/dashboard/landscaping/timecards", color: "#4a9edd" },
    { label: "Onboard Clients", href: "/dashboard/master/clients", color: "#cc2020" },
    { label: "Client Setup", href: "/dashboard/master/setup", color: "#cc2020" },
    { label: "Pipeline Monitor", href: "/dashboard/master/pipeline", color: "#50c8a0" },
    { label: "Pending Review", href: "/dashboard/master/pending", color: "#f59e0b" },
  ]

  return (
    <div style={{ minHeight: "100vh", background: "#030303", color: "#fff", fontFamily: "system-ui, sans-serif" }}>

      {/* Header */}
      <div style={{ background: "#080808", borderBottom: "1px solid #111", padding: "20px 28px", display: "flex", justifyContent: "space-between", alignItems: "center" }}>
        <div>
          <h1 style={{ fontSize: 22, fontWeight: 900, marginBottom: 2 }}>
            cre<span style={{ color: "#e05555" }}>AI</span>ve Labs
          </h1>
          <p style={{ color: "#555", fontSize: 13 }}>
            {new Date().toLocaleDateString("en-US", { weekday: "long", month: "long", day: "numeric", year: "numeric" })}
          </p>
        </div>
        <div style={{ display: "flex", gap: 10 }}>
          <Link href="/dashboard" style={{ textDecoration: "none", background: "#111", border: "1px solid #222", borderRadius: 8, padding: "8px 16px", color: "#888", fontSize: 13 }}>
            Admin →
          </Link>
        </div>
      </div>

      <div style={{ padding: "24px 28px", maxWidth: 1000, margin: "0 auto" }}>

        {loading ? (
          <div style={{ textAlign: "center", color: "#555", padding: 60 }}>Loading...</div>
        ) : (
          <>
            {/* Stat Groups */}
            {statGroups.map(group => (
              <div key={group.title} style={{ marginBottom: 28 }}>
                <div style={{ fontSize: 12, fontWeight: 700, color: "#555", textTransform: "uppercase", letterSpacing: 0.5, marginBottom: 12 }}>
                  {group.title}
                </div>
                <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(160px, 1fr))", gap: 12 }}>
                  {group.stats.map(s => (
                    <div key={s.label} style={{ background: "#0a0a0a", border: "1px solid #111", borderRadius: 14, padding: 20 }}>
                      <div style={{ marginBottom: 12 }}>
                        <span style={{ fontSize: 11, color: "#555", fontWeight: 700, textTransform: "uppercase", letterSpacing: 0.5 }}>{s.label}</span>
                      </div>
                      <div style={{ fontSize: 32, fontWeight: 900, color: s.color }}>{s.value}</div>
                    </div>
                  ))}
                </div>
              </div>
            ))}

            {/* AI Systems Status */}
            <div style={{ marginBottom: 28 }}>
              <div style={{ fontSize: 12, fontWeight: 700, color: "#555", textTransform: "uppercase", letterSpacing: 0.5, marginBottom: 12 }}>
                AI Systems Status
              </div>
              <div style={{ background: "#0a0a0a", border: "1px solid #111", borderRadius: 14, overflow: "hidden" }}>
                {[
                  { name: "AI Phone Answering", status: "Active", color: "#50c8a0", desc: "Answering calls 24/7" },
                  { name: "Review Automation", status: "Active", color: "#50c8a0", desc: "Sends review SMS daily at 8pm" },
                  { name: "Rebooking SMS", status: "Active", color: "#50c8a0", desc: "Runs daily at 10am" },
                  { name: "Booking Alerts", status: "Active", color: "#50c8a0", desc: "Instant SMS on new bookings" },
                  { name: "Complaint Detection", status: "Active", color: "#50c8a0", desc: "Alerts on negative calls" },
                  { name: "Social Media Posting", status: "Needs Setup", color: "#e07030", desc: "Add Meta API keys in Vercel" },
                  { name: "Google Business", status: "Needs Setup", color: "#e07030", desc: "Add Google API keys in Vercel" },
                ].map((sys, i, arr) => (
                  <div key={sys.name} style={{
                    padding: "14px 20px", borderBottom: i < arr.length - 1 ? "1px solid #111" : "none",
                    display: "flex", justifyContent: "space-between", alignItems: "center"
                  }}>
                    <div>
                      <div style={{ fontSize: 14, fontWeight: 600, color: "#fff", marginBottom: 2 }}>{sys.name}</div>
                      <div style={{ fontSize: 12, color: "#555" }}>{sys.desc}</div>
                    </div>
                    <span style={{
                      background: sys.color + "22", color: sys.color,
                      padding: "4px 12px", borderRadius: 20, fontSize: 11, fontWeight: 700
                    }}>{sys.status}</span>
                  </div>
                ))}
              </div>
            </div>

            {/* Quick Links */}
            <div>
              <div style={{ fontSize: 12, fontWeight: 700, color: "#555", textTransform: "uppercase", letterSpacing: 0.5, marginBottom: 12 }}>
                Quick Access
              </div>
              <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fill, minmax(140px, 1fr))", gap: 10 }}>
                {quickLinks.map(link => (
                  <Link key={link.label} href={link.href} style={{ textDecoration: "none" }}>
                    <div style={{ background: "#0a0a0a", border: "1px solid #111", borderRadius: 12, padding: "16px 12px", textAlign: "center" }}>
                      <div style={{ width: 32, height: 32, borderRadius: 8, background: link.color + "22", margin: "0 auto 8px", display: "flex", alignItems: "center", justifyContent: "center" }}>
                        <span style={{ fontSize: 11, fontWeight: 900, color: link.color }}>{link.label.slice(0, 2).toUpperCase()}</span>
                      </div>
                      <div style={{ fontSize: 12, fontWeight: 600, color: "#888" }}>{link.label}</div>
                    </div>
                  </Link>
                ))}
              </div>
            </div>
          </>
        )}
      </div>
    </div>
  )
}
