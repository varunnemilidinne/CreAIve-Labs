"use client"

import { useEffect, useState } from "react"
import { supabase } from "@/lib/supabase"
import { useRouter } from "next/navigation"
import { RefreshCw, ArrowLeft, CheckCircle, XCircle, Clock, AlertCircle } from "lucide-react"

const AGENTS = ["research", "strategy", "prompt", "builder", "provisioner", "verifier"]

interface Run {
  id: string
  email: string
  description: string | null
  status: "running" | "done" | "error" | "exists"
  business_name: string | null
  business_type: string | null
  error_message: string | null
  agents: Record<string, { status: string; label: string; ts: number }>
  created_at: string
  completed_at: string | null
}

const STATUS_COLOR: Record<string, string> = {
  done:    "#50c8a0",
  running: "#f59e0b",
  error:   "#e05555",
  exists:  "#888",
}

const STATUS_BG: Record<string, string> = {
  done:    "#50c8a015",
  running: "#f59e0b15",
  error:   "#e0555515",
  exists:  "#88888815",
}

function AgentDots({ agents }: { agents: Run["agents"] }) {
  return (
    <div style={{ display: "flex", gap: 4 }}>
      {AGENTS.map(id => {
        const a = agents[id]
        const color = a?.status === "done" ? "#50c8a0" : a?.status === "error" ? "#e05555" : a?.status === "running" ? "#f59e0b" : "#222"
        return (
          <div key={id} title={`${id}: ${a?.status ?? "pending"}`}
            style={{ width: 10, height: 10, borderRadius: "50%", background: color, flexShrink: 0 }} />
        )
      })}
    </div>
  )
}

function duration(run: Run) {
  if (!run.completed_at) return "—"
  const ms = new Date(run.completed_at).getTime() - new Date(run.created_at).getTime()
  return `${(ms / 1000).toFixed(0)}s`
}

function timeAgo(iso: string) {
  const diff = Date.now() - new Date(iso).getTime()
  const m = Math.floor(diff / 60000)
  if (m < 1) return "just now"
  if (m < 60) return `${m}m ago`
  const h = Math.floor(m / 60)
  if (h < 24) return `${h}h ago`
  return `${Math.floor(h / 24)}d ago`
}

export default function PipelineMonitorPage() {
  const router = useRouter()
  const [runs, setRuns] = useState<Run[]>([])
  const [loading, setLoading] = useState(true)
  const [expanded, setExpanded] = useState<string | null>(null)

  async function load() {
    setLoading(true)
    const { data } = await supabase
      .from("pipeline_runs")
      .select("*")
      .order("created_at", { ascending: false })
      .limit(100)
    setRuns((data as Run[]) ?? [])
    setLoading(false)
  }

  useEffect(() => { load() }, [])

  const total   = runs.length
  const success = runs.filter(r => r.status === "done").length
  const errors  = runs.filter(r => r.status === "error").length
  const running = runs.filter(r => r.status === "running").length

  return (
    <div style={{ minHeight: "100vh", background: "#030303", color: "#fff", fontFamily: "system-ui, sans-serif", padding: "24px 20px" }}>

      {/* Header */}
      <div style={{ display: "flex", alignItems: "center", gap: 12, marginBottom: 28 }}>
        <button onClick={() => router.push("/dashboard/master")}
          style={{ background: "none", border: "none", color: "#555", cursor: "pointer", padding: 4 }}>
          <ArrowLeft size={18} />
        </button>
        <h1 style={{ fontSize: 20, fontWeight: 800, margin: 0 }}>Pipeline Monitor</h1>
        <button onClick={load} style={{ marginLeft: "auto", background: "#111", border: "1px solid #1a1a1a", borderRadius: 8, padding: "6px 12px", color: "#666", cursor: "pointer", display: "flex", alignItems: "center", gap: 6, fontSize: 13 }}>
          <RefreshCw size={13} />
          Refresh
        </button>
      </div>

      {/* Stats */}
      <div style={{ display: "grid", gridTemplateColumns: "repeat(4, 1fr)", gap: 10, marginBottom: 24 }}>
        {[
          { label: "Total Runs",   value: total,   color: "#fff"     },
          { label: "Completed",    value: success, color: "#50c8a0"  },
          { label: "Errors",       value: errors,  color: "#e05555"  },
          { label: "In Progress",  value: running, color: "#f59e0b"  },
        ].map(s => (
          <div key={s.label} style={{ background: "#080808", border: "1px solid #111", borderRadius: 12, padding: "14px 16px" }}>
            <div style={{ fontSize: 24, fontWeight: 900, color: s.color }}>{loading ? "—" : s.value}</div>
            <div style={{ fontSize: 11, color: "#444", marginTop: 3, textTransform: "uppercase", letterSpacing: 0.5 }}>{s.label}</div>
          </div>
        ))}
      </div>

      {/* Agent legend */}
      <div style={{ display: "flex", gap: 12, flexWrap: "wrap", marginBottom: 16 }}>
        {AGENTS.map((id, i) => (
          <div key={id} style={{ display: "flex", alignItems: "center", gap: 5, fontSize: 11, color: "#444" }}>
            <div style={{ width: 8, height: 8, borderRadius: "50%", background: ["#cc4040","#e08040","#d0c040","#4090cc","#9060cc","#50c8a0"][i] }} />
            {id}
          </div>
        ))}
      </div>

      {/* Runs table */}
      {loading ? (
        <div style={{ textAlign: "center", color: "#333", paddingTop: 60, fontSize: 14 }}>Loading...</div>
      ) : runs.length === 0 ? (
        <div style={{ textAlign: "center", color: "#333", paddingTop: 60, fontSize: 14 }}>No pipeline runs yet. Go to /onboard to create one.</div>
      ) : (
        <div style={{ display: "flex", flexDirection: "column", gap: 8 }}>
          {runs.map(run => (
            <div key={run.id}>
              <div
                onClick={() => setExpanded(expanded === run.id ? null : run.id)}
                style={{ background: "#080808", border: `1px solid ${expanded === run.id ? "#222" : "#0e0e0e"}`, borderRadius: 12, padding: "14px 16px", cursor: "pointer", display: "flex", alignItems: "center", gap: 14 }}>

                {/* Status icon */}
                <div style={{ flexShrink: 0 }}>
                  {run.status === "done"    && <CheckCircle size={16} color="#50c8a0" />}
                  {run.status === "error"   && <XCircle     size={16} color="#e05555" />}
                  {run.status === "running" && <Clock       size={16} color="#f59e0b" />}
                  {run.status === "exists"  && <AlertCircle size={16} color="#888"    />}
                </div>

                {/* Info */}
                <div style={{ flex: 1, minWidth: 0 }}>
                  <div style={{ fontSize: 13, fontWeight: 700, color: "#e8e8e8", overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>
                    {run.email}
                  </div>
                  <div style={{ fontSize: 11, color: "#444", marginTop: 2, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>
                    {run.business_name ? `${run.business_name} · ${run.business_type}` : run.description?.slice(0, 60) ?? "—"}
                  </div>
                </div>

                {/* Agent dots */}
                <AgentDots agents={run.agents} />

                {/* Duration + time */}
                <div style={{ textAlign: "right", flexShrink: 0 }}>
                  <div style={{ fontSize: 12, color: "#555", fontFamily: "monospace" }}>{duration(run)}</div>
                  <div style={{ fontSize: 11, color: "#333", marginTop: 2 }}>{timeAgo(run.created_at)}</div>
                </div>

                {/* Status badge */}
                <div style={{ background: STATUS_BG[run.status] ?? "#111", color: STATUS_COLOR[run.status] ?? "#666", fontSize: 10, fontWeight: 800, padding: "3px 8px", borderRadius: 20, flexShrink: 0, textTransform: "uppercase", letterSpacing: 0.5 }}>
                  {run.status}
                </div>
              </div>

              {/* Expanded detail */}
              {expanded === run.id && (
                <div style={{ background: "#050505", border: "1px solid #0e0e0e", borderTop: "none", borderRadius: "0 0 12px 12px", padding: "14px 16px" }}>
                  {run.error_message && (
                    <div style={{ background: "#e0555510", border: "1px solid #e0555530", borderRadius: 8, padding: "10px 12px", marginBottom: 12, fontSize: 12, color: "#e05555" }}>
                      {run.error_message}
                    </div>
                  )}
                  {run.description && (
                    <p style={{ fontSize: 12, color: "#444", marginBottom: 12, lineHeight: 1.6 }}>"{run.description}"</p>
                  )}
                  <div style={{ display: "flex", flexDirection: "column", gap: 6 }}>
                    {AGENTS.map(id => {
                      const a = run.agents[id]
                      return (
                        <div key={id} style={{ display: "flex", alignItems: "center", gap: 10 }}>
                          <div style={{ width: 8, height: 8, borderRadius: "50%", flexShrink: 0,
                            background: a?.status === "done" ? "#50c8a0" : a?.status === "error" ? "#e05555" : a?.status === "running" ? "#f59e0b" : "#222" }} />
                          <span style={{ fontSize: 12, color: "#555", width: 80, flexShrink: 0 }}>{id}</span>
                          <span style={{ fontSize: 12, color: a ? "#888" : "#2a2a2a" }}>{a?.label ?? "not reached"}</span>
                        </div>
                      )
                    })}
                  </div>
                </div>
              )}
            </div>
          ))}
        </div>
      )}
    </div>
  )
}
