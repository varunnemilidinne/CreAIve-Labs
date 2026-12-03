"use client"

import { useEffect, useState } from "react"
import { supabase } from "@/lib/supabase"
import Link from "next/link"

const BLUE = "#0ea5e9"

const FALLBACK_PRICES: Record<string, number> = {
  "consultation": 150, "checkup": 100, "annual checkup": 100, "vaccination": 75,
  "blood test": 80, "follow-up": 80, "physical exam": 120, "urgent care": 200,
  "lab work": 90,
}

function estPrice(s: string): number {
  if (!s) return 100
  const sl = s.toLowerCase()
  for (const [k, v] of Object.entries(FALLBACK_PRICES)) { if (sl.includes(k)) return v }
  return 100
}

export default function ClinicOverview() {
  const [stats, setStats] = useState({ todayAppts: 0, totalPatients: 0, vaccinationsDue: 0, completedToday: 0 })
  const [recentAppts, setRecentAppts] = useState<any[]>([])
  const [loading, setLoading] = useState(true)
  const [forecast, setForecast] = useState<{ thisWeek: number; lastWeek: number } | null>(null)
  const dayName = new Date().toLocaleDateString("en-US", { weekday: "long", month: "long", day: "numeric" })
  const todayStr = new Date().toISOString().split("T")[0]
  const weekLater = new Date(Date.now() + 7 * 24 * 60 * 60 * 1000).toISOString().split("T")[0]

  useEffect(() => {
    supabase.auth.getUser().then(async ({ data: { user } }) => {
      if (!user) { setLoading(false); return }
      const { data: p } = await supabase.from("profiles").select("tenant_id").eq("id", user.id).single()
      const tid = p?.tenant_id
      if (!tid) { setLoading(false); return }

      const weekAgo = new Date(Date.now() - 7 * 24 * 60 * 60 * 1000).toISOString()
      const twoWeeksAgo = new Date(Date.now() - 14 * 24 * 60 * 60 * 1000).toISOString()

      Promise.all([
        supabase.from("clinic_appointments").select("id", { count: "exact", head: true }).eq("tenant_id", tid).eq("requested_date", todayStr).neq("status", "cancelled"),
        supabase.from("patient_profiles").select("id", { count: "exact", head: true }).eq("tenant_id", tid),
        supabase.from("vaccination_records").select("id", { count: "exact", head: true }).eq("tenant_id", tid).gte("next_due_date", todayStr).lte("next_due_date", weekLater),
        supabase.from("clinic_appointments").select("id", { count: "exact", head: true }).eq("tenant_id", tid).eq("requested_date", todayStr).eq("status", "completed"),
        supabase.from("clinic_appointments").select("*").eq("tenant_id", tid).order("created_at", { ascending: false }).limit(5),
        supabase.from("clinic_appointments").select("service_type").eq("tenant_id", tid).in("status", ["completed", "confirmed"]).gte("created_at", weekAgo),
        supabase.from("clinic_appointments").select("service_type").eq("tenant_id", tid).eq("status", "completed").gte("created_at", twoWeeksAgo).lt("created_at", weekAgo),
      ]).then(([todayA, patients, vacDue, completedA, recent, thisW, lastW]) => {
        setStats({
          todayAppts: todayA.count ?? 0,
          totalPatients: patients.count ?? 0,
          vaccinationsDue: vacDue.count ?? 0,
          completedToday: completedA.count ?? 0,
        })
        setRecentAppts(recent.data ?? [])
        const tw = (thisW.data ?? []).reduce((s: number, a: any) => s + estPrice(a.service_type ?? ""), 0)
        const lw = (lastW.data ?? []).reduce((s: number, a: any) => s + estPrice(a.service_type ?? ""), 0)
        setForecast({ thisWeek: tw, lastWeek: lw })
        setLoading(false)
      })
    })
  }, [])

  const statCards = [
    { label: "Today's Appointments", value: stats.todayAppts,      color: BLUE,       href: "/dashboard/clinic/appointments" },
    { label: "Total Patients",        value: stats.totalPatients,   color: "#50c8a0",  href: "/dashboard/clinic/patients" },
    { label: "Vaccinations Due",      value: stats.vaccinationsDue, color: "#e07030",  href: "/dashboard/clinic/vaccinations" },
    { label: "Completed Today",       value: stats.completedToday,  color: "#50c8a0",  href: "/dashboard/clinic/appointments" },
  ]

  const statusColor: Record<string, string> = {
    new: "#e05555", confirmed: BLUE, "in-progress": "#e07030",
    completed: "#50c8a0", cancelled: "#555", "no-show": "#888",
  }

  return (
    <div style={{ padding: "20px 16px", maxWidth: 900, margin: "0 auto" }}>
      <div style={{ marginBottom: 24 }}>
        <h1 style={{ fontSize: 22, fontWeight: 900, marginBottom: 4 }}>ClinicAI Dashboard</h1>
        <p style={{ color: "#555", fontSize: 13 }}>{dayName}</p>
      </div>

      <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 12, marginBottom: 28 }}>
        {statCards.map(s => (
          <Link key={s.label} href={s.href} style={{ textDecoration: "none" }}>
            <div style={{ background: "#0a0a0a", border: "1px solid #111", borderRadius: 14, padding: 16 }}>
              <div style={{ marginBottom: 10 }}>
                <span style={{ color: "#555", fontSize: 11, fontWeight: 600, textTransform: "uppercase", letterSpacing: 0.5 }}>{s.label}</span>
              </div>
              <div style={{ fontSize: 32, fontWeight: 900, color: s.color }}>{loading ? "—" : s.value}</div>
            </div>
          </Link>
        ))}
      </div>

      {forecast !== null && (
        <div style={{ background: "#0a0a0a", border: "1px solid #111", borderRadius: 14, padding: 16, marginBottom: 16, display: "flex", alignItems: "center", justifyContent: "space-between" }}>
          <div>
            <div style={{ fontSize: 11, color: "#555", fontWeight: 600, textTransform: "uppercase", letterSpacing: 0.5, marginBottom: 6 }}>Revenue Forecast (this week)</div>
            <div style={{ fontSize: 28, fontWeight: 900, color: "#50c8a0" }}>${forecast.thisWeek.toLocaleString()}</div>
            <div style={{ fontSize: 12, color: "#555", marginTop: 4 }}>
              {forecast.lastWeek > 0
                ? forecast.thisWeek >= forecast.lastWeek
                  ? `↑ $${(forecast.thisWeek - forecast.lastWeek).toLocaleString()} more than last week`
                  : `↓ $${(forecast.lastWeek - forecast.thisWeek).toLocaleString()} less than last week`
                : "First week of tracking"}
            </div>
          </div>
          <div style={{ textAlign: "right" }}>
            <div style={{ fontSize: 11, color: "#555", marginBottom: 4 }}>Last week</div>
            <div style={{ fontSize: 20, fontWeight: 700, color: "#555" }}>${forecast.lastWeek.toLocaleString()}</div>
          </div>
        </div>
      )}

      <div style={{ background: "#0a0a0a", border: "1px solid #111", borderRadius: 14, overflow: "hidden" }}>
        <div style={{ padding: "16px 20px", borderBottom: "1px solid #111", display: "flex", justifyContent: "space-between", alignItems: "center" }}>
          <span style={{ fontWeight: 700, fontSize: 14 }}>Recent Appointment Requests</span>
          <Link href="/dashboard/clinic/appointments" style={{ color: BLUE, fontSize: 12, textDecoration: "none", fontWeight: 600 }}>View all →</Link>
        </div>
        {loading && <div style={{ padding: 20, color: "#555", fontSize: 13 }}>Loading...</div>}
        {!loading && recentAppts.length === 0 && <div style={{ padding: 20, color: "#333", fontSize: 13 }}>No appointments yet — AI calls will appear here.</div>}
        {recentAppts.map((a, i) => (
          <div key={a.id} style={{ padding: "14px 20px", borderBottom: i < recentAppts.length - 1 ? "1px solid #111" : "none", display: "flex", justifyContent: "space-between", alignItems: "center" }}>
            <div>
              <div style={{ fontSize: 14, fontWeight: 600, color: "#fff", marginBottom: 2 }}>
                {a.patient_name || "Patient"}
              </div>
              <div style={{ fontSize: 12, color: "#555" }}>
                {a.service_type || "Service TBD"} · {a.doctor_name || "Any doctor"}
                {a.requested_date ? ` · ${a.requested_date}` : ""}
              </div>
            </div>
            <span style={{ background: (statusColor[a.status] ?? "#555") + "22", color: statusColor[a.status] ?? "#555", padding: "3px 10px", borderRadius: 20, fontSize: 11, fontWeight: 700 }}>
              {a.status}
            </span>
          </div>
        ))}
      </div>
    </div>
  )
}
