"use client"

import { useEffect, useState } from "react"
import { supabase } from "@/lib/supabase"

const GREEN = "#4a9e4a"

interface Job {
  id: string
  title: string
  client_name: string
  scheduled_date: string
  status: string
  service_type: string
}

interface Photo { id: string; type: string; url: string; created_at: string }

export default function LandscapingJobPhotosPage() {
  const [jobs, setJobs]       = useState<Job[]>([])
  const [photos, setPhotos]   = useState<Record<string, Photo[]>>({})
  const [loading, setLoading] = useState(true)
  const [expanded, setExpanded] = useState<string | null>(null)
  const [filter, setFilter]   = useState<"all" | "with_photos" | "without_photos">("all")

  useEffect(() => {
    supabase.auth.getSession().then(async ({ data: { session } }) => {
      if (!session) return
      const { data } = await supabase
        .from("landscaping_projects")
        .select("id,title,client_name,scheduled_date,status,service_type")
        .eq("user_id", session.user.id)
        .order("scheduled_date", { ascending: false })
        .limit(100)
      const list = data ?? []
      setJobs(list)

      // Load photos for all jobs in parallel
      const allPhotos = await Promise.all(
        list.map(j =>
          supabase.from("job_photos").select("*").eq("job_id", j.id).order("created_at")
            .then(r => ({ id: j.id, photos: r.data ?? [] }))
        )
      )
      const map: Record<string, Photo[]> = {}
      allPhotos.forEach(({ id, photos }) => { map[id] = photos })
      setPhotos(map)
      setLoading(false)
    })
  }, [])

  const statusColor: Record<string, string> = {
    scheduled: "#4a9edd", in_progress: "#e07030", completed: "#50c8a0", cancelled: "#555"
  }

  const filtered = jobs.filter(j => {
    const p = photos[j.id] ?? []
    if (filter === "with_photos")    return p.length > 0
    if (filter === "without_photos") return p.length === 0
    return true
  })

  const withPhotos    = jobs.filter(j => (photos[j.id] ?? []).length > 0).length
  const withoutPhotos = jobs.filter(j => (photos[j.id] ?? []).length === 0).length

  return (
    <div style={{ padding: "20px 16px", maxWidth: 860, margin: "0 auto" }}>
      <div style={{ marginBottom: 20 }}>
        <h1 style={{ fontSize: 20, fontWeight: 900, color: "#fff", margin: 0 }}>Job Photos</h1>
        <p style={{ color: "#555", fontSize: 13, marginTop: 4 }}>Before & after photos taken by your crew on each job.</p>
      </div>

      {/* Filter tabs */}
      <div style={{ display: "flex", gap: 8, marginBottom: 20, flexWrap: "wrap" }}>
        {([
          { key: "all",            label: `All (${jobs.length})` },
          { key: "with_photos",    label: `With Photos (${withPhotos})` },
          { key: "without_photos", label: `No Photos Yet (${withoutPhotos})` },
        ] as const).map(f => (
          <button key={f.key} onClick={() => setFilter(f.key)}
            style={{ padding: "7px 14px", borderRadius: 10, border: `1px solid ${filter === f.key ? GREEN : "#1a1a1a"}`, background: filter === f.key ? `${GREEN}20` : "#0a0a0a", color: filter === f.key ? GREEN : "#555", fontSize: 12, fontWeight: 600, cursor: "pointer" }}>
            {f.label}
          </button>
        ))}
      </div>

      {loading && <div style={{ padding: 40, textAlign: "center", color: "#555" }}>Loading...</div>}

      <div style={{ display: "flex", flexDirection: "column", gap: 10 }}>
        {filtered.map(job => {
          const jobPhotos = photos[job.id] ?? []
          const before = jobPhotos.find(p => p.type === "before")
          const after  = jobPhotos.find(p => p.type === "after")
          const isOpen = expanded === job.id
          const date = job.scheduled_date
            ? new Date(job.scheduled_date + "T12:00:00").toLocaleDateString("en-US", { month: "short", day: "numeric" })
            : "—"

          return (
            <div key={job.id} style={{ background: "#0a0a0a", border: "1px solid #111", borderRadius: 14, overflow: "hidden" }}>
              {/* Job header */}
              <button onClick={() => setExpanded(isOpen ? null : job.id)}
                style={{ width: "100%", padding: "14px 16px", background: "none", border: "none", cursor: "pointer", display: "flex", justifyContent: "space-between", alignItems: "center", textAlign: "left" }}>
                <div style={{ display: "flex", alignItems: "center", gap: 12 }}>
                  {/* Photo count indicator */}
                  <div style={{
                    width: 40, height: 40, borderRadius: 10, flexShrink: 0,
                    background: jobPhotos.length > 0 ? `${GREEN}20` : "#111",
                    border: `1px solid ${jobPhotos.length > 0 ? GREEN : "#1a1a1a"}`,
                    display: "flex", alignItems: "center", justifyContent: "center", fontSize: 18
                  }}>
                    {jobPhotos.length > 0 ? "" : "+"}
                  </div>
                  <div>
                    <div style={{ fontSize: 14, fontWeight: 700, color: "#fff", marginBottom: 2 }}>{job.title}</div>
                    <div style={{ fontSize: 12, color: "#555" }}>
                      {job.client_name} · {date}
                      {jobPhotos.length > 0 && (
                        <span style={{ color: GREEN, marginLeft: 8, fontWeight: 600 }}>
                          {before ? " Before" : "× Before"} · {after ? " After" : "× After"}
                        </span>
                      )}
                    </div>
                  </div>
                </div>
                <div style={{ display: "flex", alignItems: "center", gap: 8, flexShrink: 0 }}>
                  <span style={{ fontSize: 11, fontWeight: 700, color: statusColor[job.status] ?? "#555", background: `${statusColor[job.status] ?? "#555"}18`, padding: "3px 8px", borderRadius: 6, textTransform: "capitalize" }}>
                    {job.status?.replace("_", " ")}
                  </span>
                  <span style={{ color: "#444" }}>{isOpen ? "" : ""}</span>
                </div>
              </button>

              {/* Expanded before/after */}
              {isOpen && (
                <div style={{ padding: "4px 16px 20px", borderTop: "1px solid #111" }}>
                  <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 12, marginTop: 14 }}>
                    {/* Before */}
                    <div>
                      <div style={{ fontSize: 11, fontWeight: 700, color: "#555", textTransform: "uppercase", letterSpacing: 0.5, marginBottom: 8 }}>Before</div>
                      {before ? (
                        <div style={{ position: "relative" }}>
                          <img src={before.url} alt="Before"
                            style={{ width: "100%", aspectRatio: "4/3", objectFit: "cover", borderRadius: 10, border: "1px solid #1a1a1a", display: "block" }} />
                          <div style={{ fontSize: 10, color: "#555", marginTop: 4 }}>
                            {new Date(before.created_at).toLocaleTimeString("en-US", { hour: "2-digit", minute: "2-digit" })}
                          </div>
                        </div>
                      ) : (
                        <div style={{ aspectRatio: "4/3", background: "#0d0d0d", border: "1px dashed #222", borderRadius: 10, display: "flex", alignItems: "center", justifyContent: "center", color: "#333", fontSize: 13 }}>
                          Crew hasn't uploaded yet
                        </div>
                      )}
                    </div>

                    {/* After */}
                    <div>
                      <div style={{ fontSize: 11, fontWeight: 700, color: "#555", textTransform: "uppercase", letterSpacing: 0.5, marginBottom: 8 }}>After</div>
                      {after ? (
                        <div>
                          <img src={after.url} alt="After"
                            style={{ width: "100%", aspectRatio: "4/3", objectFit: "cover", borderRadius: 10, border: `1px solid ${GREEN}55`, display: "block" }} />
                          <div style={{ fontSize: 10, color: "#555", marginTop: 4 }}>
                            {new Date(after.created_at).toLocaleTimeString("en-US", { hour: "2-digit", minute: "2-digit" })}
                          </div>
                        </div>
                      ) : (
                        <div style={{ aspectRatio: "4/3", background: "#0d0d0d", border: "1px dashed #222", borderRadius: 10, display: "flex", alignItems: "center", justifyContent: "center", color: "#333", fontSize: 13 }}>
                          Crew hasn't uploaded yet
                        </div>
                      )}
                    </div>
                  </div>

                  {before && after && (
                    <div style={{ marginTop: 12, background: `${GREEN}15`, border: `1px solid ${GREEN}30`, borderRadius: 10, padding: "10px 14px", fontSize: 13, color: GREEN, fontWeight: 600 }}>
                      Both photos submitted — job documented
                    </div>
                  )}
                  {(before || after) && !(before && after) && (
                    <div style={{ marginTop: 12, background: "#e0703015", border: "1px solid #e0703030", borderRadius: 10, padding: "10px 14px", fontSize: 13, color: "#e07030" }}>
                      Waiting for {!before ? "before" : "after"} photo from crew
                    </div>
                  )}
                </div>
              )}
            </div>
          )
        })}

        {!loading && filtered.length === 0 && (
          <div style={{ padding: 40, textAlign: "center", color: "#333", fontSize: 14 }}>
            {filter === "with_photos" ? "No jobs have photos yet." : "No jobs found."}
          </div>
        )}
      </div>
    </div>
  )
}
