"use client"

import { useEffect, useState } from "react"
import { supabase } from "@/lib/supabase"
import dynamic from "next/dynamic"

const MapView = dynamic(() => import("@/components/landscaping/MapView"), {
  ssr: false,
  loading: () => <div style={{ height: "100%", background: "#0a0a0a", display: "flex", alignItems: "center", justifyContent: "center", color: "#555", fontSize: 14 }}>Loading map...</div>
})

interface CrewLocation {
  user_id: string; lat: number; lng: number; updated_at: string
  email?: string
}

interface Job {
  id: string; title: string; client_name: string; scheduled_date: string
  status: string; crew_id: string
}

export default function FleetMapPage() {
  const [locations, setLocations] = useState<CrewLocation[]>([])
  const [jobs, setJobs] = useState<Job[]>([])

  const today = new Date().toISOString().split("T")[0]

  useEffect(() => {
    loadData()

    const channel = supabase.channel("fleet-map")
      .on("postgres_changes", { event: "*", schema: "public", table: "crew_locations" }, () => loadData())
      .subscribe()

    return () => { supabase.removeChannel(channel) }
  }, [])

  async function loadData() {
    const [locs, jobsRes] = await Promise.all([
      supabase.from("crew_locations").select("*"),
      supabase.from("landscaping_projects").select("*").eq("scheduled_date", today).in("status", ["scheduled", "in_progress"]),
    ])
    setLocations(locs.data ?? [])
    setJobs(jobsRes.data ?? [])
  }

  const activeJobs = jobs.filter(j => j.status === "in_progress").length
  const scheduledJobs = jobs.filter(j => j.status === "scheduled").length

  return (
    <div style={{ padding: 32 }}>
      <div style={{ marginBottom: 24 }}>
        <h1 style={{ fontSize: 24, fontWeight: 800, marginBottom: 4 }}>Fleet Map</h1>
        <p style={{ color: "#555", fontSize: 14 }}>Live crew locations — updates every 15 seconds</p>
      </div>

      <div style={{ display: "grid", gridTemplateColumns: "repeat(3, 1fr)", gap: 14, marginBottom: 24 }}>
        {[
          { label: "Crews Online", value: locations.length, color: "#50c8a0" },
          { label: "Active Jobs", value: activeJobs, color: "#e07030" },
          { label: "Scheduled Today", value: scheduledJobs, color: "#4a9edd" },
        ].map(s => (
          <div key={s.label} style={{ background: "#0a0a0a", border: "1px solid #111", borderRadius: 12, padding: 16 }}>
            <div style={{ fontSize: 12, color: "#555", fontWeight: 600, textTransform: "uppercase", letterSpacing: 0.5, marginBottom: 8 }}>{s.label}</div>
            <div style={{ fontSize: 28, fontWeight: 900, color: s.color }}>{s.value}</div>
          </div>
        ))}
      </div>

      <div style={{ background: "#0a0a0a", border: "1px solid #111", borderRadius: 16, overflow: "hidden", height: 500 }}>
        <MapView locations={locations} />
      </div>

      {/* Crew list */}
      {locations.length > 0 && (
        <div style={{ marginTop: 20 }}>
          <h3 style={{ fontSize: 14, fontWeight: 700, color: "#888", textTransform: "uppercase", letterSpacing: 0.5, marginBottom: 12 }}>Active Crew</h3>
          <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fill, minmax(240px, 1fr))", gap: 10 }}>
            {locations.map(loc => {
              const crewJob = jobs.find(j => j.crew_id === loc.user_id)
              const minsAgo = Math.floor((Date.now() - new Date(loc.updated_at).getTime()) / 60000)
              return (
                <div key={loc.user_id} style={{ background: "#0a0a0a", border: "1px solid #111", borderRadius: 12, padding: 14 }}>
                  <div style={{ display: "flex", justifyContent: "space-between", marginBottom: 6 }}>
                    <span style={{ fontSize: 13, fontWeight: 600, color: "#fff" }}>{loc.email?.split("@")[0] ?? "Crew Member"}</span>
                    <span style={{ fontSize: 11, color: minsAgo < 2 ? "#50c8a0" : "#555" }}>{minsAgo < 1 ? "just now" : `${minsAgo}m ago`}</span>
                  </div>
                  {loc.email && <div style={{ fontSize: 11, color: "#555", marginBottom: 4 }}>{loc.email}</div>}
                  {crewJob && <div style={{ fontSize: 12, color: "#888" }}>{crewJob.title} — {crewJob.client_name}</div>}
                  <div style={{ fontSize: 11, color: "#333", marginTop: 4 }}>{loc.lat.toFixed(4)}, {loc.lng.toFixed(4)}</div>
                </div>
              )
            })}
          </div>
        </div>
      )}
    </div>
  )
}
