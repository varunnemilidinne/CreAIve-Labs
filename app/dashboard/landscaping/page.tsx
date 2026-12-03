"use client"

import { useEffect, useState } from "react"
import { supabase } from "@/lib/supabase"
import Link from "next/link"

interface Project { id: string; title: string; client_name: string; status: string; scheduled_date: string; service_type: string }
interface Timecard { id: string; email: string; clock_in: string; clock_out: string | null }

const serviceLabel: Record<string, string> = {
  lawn_mowing: "Mowing", landscaping: "Landscaping",
  irrigation: "Irrigation", cleanup: "Cleanup", other: "Other"
}
const statusColor: Record<string, string> = { scheduled: "#4a9edd", in_progress: "#e07030", completed: "#50c8a0" }

export default function LandscapingOverview() {
  const [stats, setStats] = useState({ activeProjects: 0, scheduledToday: 0, totalClients: 0, crewOnline: 0 })
  const [todayProjects, setTodayProjects] = useState<Project[]>([])
  const [recentProjects, setRecentProjects] = useState<Project[]>([])
  const [activeTimecards, setActiveTimecards] = useState<Timecard[]>([])
  const [loading, setLoading] = useState(true)
  const today = new Date().toISOString().split("T")[0]
  const dayName = new Date().toLocaleDateString("en-US", { weekday: "long", month: "long", day: "numeric" })

  useEffect(() => {
    supabase.auth.getUser().then(async ({ data }) => {
      if (!data.user) return
      const uid = data.user.id
      const todayStart = new Date(); todayStart.setHours(0, 0, 0, 0)

      const [active, todayJobs, clients, crew, todayProjData, recentProjData, timecardData] = await Promise.all([
        supabase.from("landscaping_projects").select("id", { count: "exact", head: true }).eq("user_id", uid).in("status", ["scheduled", "in_progress"]),
        supabase.from("landscaping_projects").select("id", { count: "exact", head: true }).eq("user_id", uid).eq("scheduled_date", today),
        supabase.from("landscaping_clients").select("id", { count: "exact", head: true }).eq("user_id", uid),
        supabase.from("crew_locations").select("id", { count: "exact", head: true }).gte("updated_at", new Date(Date.now() - 30 * 60 * 1000).toISOString()),
        supabase.from("landscaping_projects").select("*").eq("user_id", uid).eq("scheduled_date", today).order("status"),
        supabase.from("landscaping_projects").select("*").eq("user_id", uid).order("created_at", { ascending: false }).limit(5),
        supabase.from("crew_timecards").select("*").eq("date", today).is("clock_out", null),
      ])

      setStats({
        activeProjects: active.count ?? 0,
        scheduledToday: todayJobs.count ?? 0,
        totalClients: clients.count ?? 0,
        crewOnline: crew.count ?? 0,
      })
      setTodayProjects(todayProjData.data ?? [])
      setRecentProjects(recentProjData.data ?? [])
      setActiveTimecards(timecardData.data ?? [])
      setLoading(false)
    })
  }, [])

  if (loading) return (
    <div style={{ padding: 24, display: "flex", alignItems: "center", justifyContent: "center", minHeight: 300 }}>
      <div style={{ color: "#555", fontSize: 14 }}>Loading...</div>
    </div>
  )

  return (
    <div style={{ padding: "20px 16px", maxWidth: 900, margin: "0 auto" }}>

      {/* Stats */}
      <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 12, marginBottom: 24 }}>
        {[
          { label: "Active Jobs", value: stats.activeProjects, color: "#50c8a0", href: "/dashboard/landscaping/projects" },
          { label: "Today's Jobs", value: stats.scheduledToday, color: "#4a9edd", href: "/dashboard/landscaping/schedule" },
          { label: "Crew Online", value: stats.crewOnline, color: "#e07030", href: "/dashboard/landscaping/map" },
          { label: "Total Clients", value: stats.totalClients, color: "#8060e0", href: "/dashboard/landscaping/clients" },
        ].map(s => (
          <Link key={s.label} href={s.href} style={{ textDecoration: "none" }}>
            <div style={{ background: "#0a0a0a", border: "1px solid #111", borderRadius: 14, padding: 16, cursor: "pointer" }}>
              <div style={{ marginBottom: 10 }}>
                <span style={{ color: "#555", fontSize: 11, fontWeight: 600, textTransform: "uppercase", letterSpacing: 0.5 }}>{s.label}</span>
              </div>
              <div style={{ fontSize: 32, fontWeight: 900, color: s.color }}>{s.value}</div>
            </div>
          </Link>
        ))}
      </div>

      {/* Today's Jobs */}
      <div style={{ background: "#0a0a0a", border: "1px solid #111", borderRadius: 14, marginBottom: 16, overflow: "hidden" }}>
        <div style={{ padding: "14px 16px", borderBottom: "1px solid #111", display: "flex", justifyContent: "space-between", alignItems: "center" }}>
          <span style={{ fontSize: 14, fontWeight: 700, color: "#fff" }}>Today's Jobs</span>
          <Link href="/dashboard/landscaping/schedule" style={{ color: "#50c8a0", fontSize: 12, textDecoration: "none" }}>View all →</Link>
        </div>
        {todayProjects.length === 0
          ? <div style={{ padding: 24, color: "#333", fontSize: 13, textAlign: "center" }}>No jobs scheduled today</div>
          : todayProjects.map(p => (
            <div key={p.id} style={{ padding: "12px 16px", borderBottom: "1px solid #0f0f0f", display: "flex", justifyContent: "space-between", alignItems: "center" }}>
              <div>
                <div style={{ fontSize: 14, fontWeight: 600, color: "#fff", marginBottom: 2 }}>{p.title}</div>
                <div style={{ fontSize: 12, color: "#666" }}>{p.client_name} · {serviceLabel[p.service_type] ?? p.service_type}</div>
              </div>
              <span style={{ background: (statusColor[p.status] ?? "#555") + "22", color: statusColor[p.status] ?? "#888", padding: "3px 10px", borderRadius: 20, fontSize: 11, fontWeight: 700, textTransform: "capitalize", whiteSpace: "nowrap" }}>
                {p.status.replace("_", " ")}
              </span>
            </div>
          ))
        }
      </div>

      {/* Crew Clocked In */}
      {activeTimecards.length > 0 && (
        <div style={{ background: "#0a0a0a", border: "1px solid #111", borderRadius: 14, marginBottom: 16, overflow: "hidden" }}>
          <div style={{ padding: "14px 16px", borderBottom: "1px solid #111", display: "flex", justifyContent: "space-between", alignItems: "center" }}>
            <span style={{ fontSize: 14, fontWeight: 700, color: "#fff" }}>Crew Working Now</span>
            <Link href="/dashboard/landscaping/timecards" style={{ color: "#50c8a0", fontSize: 12, textDecoration: "none" }}>View all →</Link>
          </div>
          {activeTimecards.map(tc => {
            const minsWorked = Math.floor((Date.now() - new Date(tc.clock_in).getTime()) / 60000)
            const hrs = Math.floor(minsWorked / 60)
            const mins = minsWorked % 60
            return (
              <div key={tc.id} style={{ padding: "12px 16px", borderBottom: "1px solid #0f0f0f", display: "flex", justifyContent: "space-between", alignItems: "center" }}>
                <div>
                  <div style={{ fontSize: 14, fontWeight: 600, color: "#fff" }}>{tc.email.split("@")[0]}</div>
                  <div style={{ fontSize: 12, color: "#666", marginTop: 2 }}>Clocked in at {new Date(tc.clock_in).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" })}</div>
                </div>
                <div style={{ textAlign: "right" }}>
                  <div style={{ fontSize: 14, fontWeight: 700, color: "#50c8a0" }}>{hrs > 0 ? `${hrs}h ${mins}m` : `${mins}m`}</div>
                  <div style={{ fontSize: 11, color: "#555" }}>working</div>
                </div>
              </div>
            )
          })}
        </div>
      )}

      {/* Quick Actions */}
      <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fill, minmax(90px, 1fr))", gap: 10, marginBottom: 16 }}>
        {[
          { label: "New Project", href: "/dashboard/landscaping/projects" },
          { label: "Fleet Map", href: "/dashboard/landscaping/map" },
          { label: "Job Photos", href: "/dashboard/landscaping/photos" },
          { label: "Time Cards", href: "/dashboard/landscaping/timecards" },
          { label: "Team", href: "/dashboard/landscaping/team" },
          { label: "Call Logs", href: "/dashboard/landscaping/calls" },
        ].map(item => (
          <Link key={item.label} href={item.href} style={{ textDecoration: "none" }}>
            <div style={{ background: "#0a0a0a", border: "1px solid #111", borderRadius: 12, padding: "14px 10px", textAlign: "center", cursor: "pointer" }}>
              <div style={{ fontSize: 11, fontWeight: 600, color: "#888" }}>{item.label}</div>
            </div>
          </Link>
        ))}
      </div>

      {/* Recent Projects */}
      <div style={{ background: "#0a0a0a", border: "1px solid #111", borderRadius: 14, overflow: "hidden" }}>
        <div style={{ padding: "14px 16px", borderBottom: "1px solid #111", display: "flex", justifyContent: "space-between", alignItems: "center" }}>
          <span style={{ fontSize: 14, fontWeight: 700, color: "#fff" }}>Recent Projects</span>
          <Link href="/dashboard/landscaping/projects" style={{ color: "#50c8a0", fontSize: 12, textDecoration: "none" }}>View all →</Link>
        </div>
        {recentProjects.length === 0
          ? <div style={{ padding: 24, color: "#333", fontSize: 13, textAlign: "center" }}>No projects yet — add your first one</div>
          : recentProjects.map(p => (
            <div key={p.id} style={{ padding: "12px 16px", borderBottom: "1px solid #0f0f0f", display: "flex", justifyContent: "space-between", alignItems: "center" }}>
              <div>
                <div style={{ fontSize: 13, fontWeight: 600, color: "#fff", marginBottom: 2 }}>{p.title}</div>
                <div style={{ fontSize: 11, color: "#666" }}>{p.client_name} · {p.scheduled_date || "No date"}</div>
              </div>
              <span style={{ background: (statusColor[p.status] ?? "#555") + "22", color: statusColor[p.status] ?? "#888", padding: "2px 8px", borderRadius: 20, fontSize: 10, fontWeight: 700, textTransform: "capitalize", whiteSpace: "nowrap" }}>
                {p.status.replace("_", " ")}
              </span>
            </div>
          ))
        }
      </div>
    </div>
  )
}
