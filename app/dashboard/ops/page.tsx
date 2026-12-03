"use client"

// Production health — admin only. Data comes from the Python collector at
// /api/ops_metrics (api/ops_metrics.py), which re-checks admin access.

import { AdminMfaGate } from "@/lib/admin-mfa-gate"
import { useCallback, useEffect, useState } from "react"
import { supabase } from "@/lib/supabase"
import { ArrowLeft, Bell, Loader2, RefreshCw, Save } from "lucide-react"

type Status = "ok" | "warn" | "bad" | "off"
type Item = { label: string; value: string | number | null; unit: string; status: Status; target: string; note: string }
type Group = { id: string; title: string; items: Item[] }
type Check = { n: number; area: string; check: string; measure: string; status: Status; value: string | null; how: string }
type Snapshot = { created_at: string; summary: { counts: Record<Status, number>; availability: number | null; api_p95_ms: number | null; active_businesses: number | null; signups: string | null } }
type Report = {
  generated_at: string
  duration_ms: number
  summary: { counts: Record<Status, number> }
  groups: Group[]
  checklist: Check[]
  history: Snapshot[]
  history_available: boolean
  stored: boolean | null
  errors: Record<string, string>
}

const STATUS: Record<Status, { label: string; color: string; bg: string }> = {
  ok: { label: "Healthy", color: "#1a7f37", bg: "#dafbe1" },
  warn: { label: "Watch", color: "#9a6700", bg: "#fff8c5" },
  bad: { label: "Problem", color: "#cf222e", bg: "#ffebe9" },
  off: { label: "Not measured yet", color: "#6e7781", bg: "#f6f8fa" },
}

const FILTERS: { id: "all" | Status; label: string }[] = [
  { id: "all", label: "All 50" },
  { id: "bad", label: "Problems" },
  { id: "warn", label: "Watch" },
  { id: "ok", label: "Healthy" },
  { id: "off", label: "Not measured yet" },
]

function Dot({ s }: { s: Status }) {
  return <span aria-hidden style={{ width: 8, height: 8, borderRadius: "50%", background: STATUS[s].color, flexShrink: 0, marginTop: 6 }} />
}

function fmtValue(i: { value: string | number | null; unit: string }) {
  if (i.value === null || i.value === undefined) return "—"
  return `${i.value}${i.unit ? (i.unit.startsWith("/") || i.unit === "%" ? "" : " ") + i.unit : ""}`
}

function OpsPageInner() {
  const [report, setReport] = useState<Report | null>(null)
  const [loading, setLoading] = useState(true)
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState("")
  const [filter, setFilter] = useState<"all" | Status>("all")

  const load = useCallback(async (store = false) => {
    const { data: { session } } = await supabase.auth.getSession()
    if (!session) { window.location.href = "/login"; return }
    if (store) setSaving(true)
    else setLoading(true)
    setError("")
    try {
      const res = await fetch("/api/ops_metrics" + (store ? "?store=1" : ""), {
        headers: { Authorization: `Bearer ${session.access_token}` },
        cache: "no-store",
      })
      const data = await res.json().catch(() => ({ error: `Unexpected response (${res.status})` }))
      if (!res.ok) throw new Error(data.error || `Request failed (${res.status})`)
      setReport(data)
    } catch (e) {
      setError(e instanceof Error ? e.message : "Could not load metrics")
    } finally {
      setLoading(false)
      setSaving(false)
    }
  }, [])

  useEffect(() => {
    load()
  }, [load])

  const counts = report?.summary.counts
  const checklist = (report?.checklist ?? []).filter((c) => filter === "all" || c.status === filter)
  const checklistCounts = (report?.checklist ?? []).reduce<Record<string, number>>((a, c) => ({ ...a, [c.status]: (a[c.status] ?? 0) + 1 }), {})

  return (
    <div style={{ minHeight: "100vh", background: "#f6f8fa", color: "#1f2328", fontFamily: "var(--font-geist-sans), system-ui, -apple-system, sans-serif" }}>
      <style>{`@keyframes spin{to{transform:rotate(360deg)}} .ops-grid{display:grid;grid-template-columns:repeat(auto-fit,minmax(min(100%,340px),1fr));gap:16px}
        .ops-row{display:grid;grid-template-columns:28px minmax(0,1.1fr) minmax(0,1.2fr) minmax(0,1fr) minmax(0,2fr);gap:12px;align-items:start;padding:12px 16px;border-top:1px solid #eaeef2}
        @media (max-width:760px){.ops-row{grid-template-columns:28px minmax(0,1fr)}.ops-row .ops-hide{display:none}}`}</style>

      <header style={{ borderBottom: "1px solid #d0d7de", background: "#ffffff", padding: "16px 24px", display: "flex", alignItems: "center", justifyContent: "space-between", gap: 12, flexWrap: "wrap" }}>
        <a href="/dashboard" style={{ display: "flex", alignItems: "center", gap: 8, color: "#57606a", fontSize: 13, textDecoration: "none" }}>
          <ArrowLeft size={14} /> Admin dashboard
        </a>
        <div style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
          <a href="/dashboard/notifications" style={{ ...btn(false), textDecoration: "none" }}><Bell size={14} /> Notifications</a>
          <a href="/ai/overview" style={{ ...btn(false), textDecoration: "none" }}>AI Control Center</a>
          <button onClick={() => load(false)} disabled={loading || saving} style={btn(false, loading || saving)}>
            {loading ? <Loader2 size={14} style={{ animation: "spin 1s linear infinite" }} /> : <RefreshCw size={14} />} Run checks now
          </button>
          <button onClick={() => load(true)} disabled={loading || saving || report?.history_available === false} style={btn(true, loading || saving || report?.history_available === false)} title={report?.history_available === false ? "Create the ops_metrics_snapshots table first" : "Run and save to history"}>
            {saving ? <Loader2 size={14} style={{ animation: "spin 1s linear infinite" }} /> : <Save size={14} />} Save snapshot
          </button>
        </div>
      </header>

      <main style={{ maxWidth: 1200, margin: "0 auto", padding: "32px 24px 80px" }}>
        <h1 style={{ fontSize: 26, fontWeight: 900, margin: 0, letterSpacing: -0.6 }}>Production health</h1>
        <p style={{ color: "#57606a", fontSize: 13, margin: "6px 0 24px" }}>
          Live checks of creaivelabs.com and app.creaivelabs.com, collected in Python.
          {report && <> Last run {new Date(report.generated_at).toLocaleString()} in {(report.duration_ms / 1000).toFixed(1)}s.</>}
        </p>

        {error && <div style={{ background: "#ffebe9", border: "1px solid #ff818266", borderRadius: 10, padding: "12px 16px", color: "#cf222e", fontSize: 13, marginBottom: 20 }}>{error}</div>}
        {loading && !report && <p style={{ color: "#57606a", fontSize: 14 }}>Running checks. This takes about 10 to 50 seconds.</p>}

        {report && counts && (
          <>
            <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit,minmax(150px,1fr))", gap: 12, marginBottom: 28 }}>
              {(["bad", "warn", "ok", "off"] as Status[]).map((s) => (
                <div key={s} style={{ background: STATUS[s].bg, border: `1px solid ${STATUS[s].color}33`, borderRadius: 14, padding: "14px 16px" }}>
                  <div style={{ fontSize: 28, fontWeight: 900, color: STATUS[s].color }}>{counts[s] ?? 0}</div>
                  <div style={{ fontSize: 11, fontWeight: 700, letterSpacing: 0.6, textTransform: "uppercase", color: "#57606a", marginTop: 4 }}>{STATUS[s].label}</div>
                </div>
              ))}
            </div>

            {Object.keys(report.errors).length > 0 && (
              <p style={{ color: "#9a6700", fontSize: 12.5, marginBottom: 20 }}>
                Some sources failed this run: {Object.entries(report.errors).map(([k, v]) => `${k} (${v})`).join("; ")}
              </p>
            )}

            <div className="ops-grid" style={{ marginBottom: 40 }}>
              {report.groups.map((g) => (
                <section key={g.id} style={{ background: "#ffffff", border: "1px solid #d0d7de", borderRadius: 16, padding: "16px 18px", boxShadow: "0 1px 2px rgba(31,35,40,.04)" }}>
                  <h2 style={{ fontSize: 12, fontWeight: 800, letterSpacing: 1, textTransform: "uppercase", color: "#57606a", margin: "0 0 10px" }}>{g.title}</h2>
                  {g.items.map((i) => (
                    <div key={i.label} style={{ display: "flex", gap: 10, padding: "9px 0", borderTop: "1px solid #eaeef2" }}>
                      <Dot s={i.status} />
                      <div style={{ flex: 1, minWidth: 0 }}>
                        <div style={{ display: "flex", justifyContent: "space-between", gap: 10 }}>
                          <span style={{ fontSize: 13.5, fontWeight: 600, color: "#1f2328" }}>{i.label}</span>
                          <span style={{ fontSize: 13.5, fontWeight: 800, color: i.status === "off" ? "#8c959f" : "#0d1117", whiteSpace: "nowrap" }}>{fmtValue(i)}</span>
                        </div>
                        {(i.target || i.note) && (
                          <div style={{ fontSize: 11.5, color: "#6e7781", marginTop: 3, lineHeight: 1.5 }}>
                            {i.target && <span style={{ color: "#57606a", fontWeight: 600 }}>Target {i.target}. </span>}{i.note}
                          </div>
                        )}
                      </div>
                    </div>
                  ))}
                </section>
              ))}
            </div>

            <section style={{ marginBottom: 40 }}>
              <h2 style={{ fontSize: 20, fontWeight: 900, margin: "0 0 6px" }}>Production checklist</h2>
              <p style={{ color: "#57606a", fontSize: 13, margin: "0 0 14px" }}>All 50 areas. Measured ones show the live value; the rest say what is needed to start measuring them.</p>
              <div style={{ display: "flex", gap: 8, flexWrap: "wrap", marginBottom: 12 }}>
                {FILTERS.map((f) => (
                  <button key={f.id} onClick={() => setFilter(f.id)} style={{
                    padding: "7px 13px", borderRadius: 99, fontSize: 12.5, fontWeight: 700, cursor: "pointer",
                    background: filter === f.id ? "#1f2328" : "#ffffff", color: filter === f.id ? "#ffffff" : "#57606a",
                    border: "1px solid " + (filter === f.id ? "#1f2328" : "#d0d7de"),
                  }}>
                    {f.label}{f.id !== "all" ? ` (${checklistCounts[f.id] ?? 0})` : ""}
                  </button>
                ))}
              </div>
              <div style={{ background: "#ffffff", border: "1px solid #d0d7de", borderRadius: 16, overflow: "hidden" }}>
                <div className="ops-row" style={{ borderTop: "none", fontSize: 11, fontWeight: 700, letterSpacing: 0.6, textTransform: "uppercase", color: "#6e7781", background: "#f6f8fa" }}>
                  <span>#</span><span>Area</span><span className="ops-hide">What to check</span><span className="ops-hide">Status</span><span className="ops-hide">Value or how to measure</span>
                </div>
                {checklist.map((c) => (
                  <div key={c.n} className="ops-row">
                    <span style={{ fontSize: 12, color: "#8c959f", fontWeight: 700 }}>{c.n}</span>
                    <div>
                      <div style={{ fontSize: 13.5, fontWeight: 700, color: "#1f2328" }}>{c.area}</div>
                      <div style={{ fontSize: 11.5, color: "#6e7781", marginTop: 2 }}>{c.measure}</div>
                    </div>
                    <span className="ops-hide" style={{ fontSize: 12.5, color: "#57606a" }}>{c.check}</span>
                    <span className="ops-hide" style={{ display: "inline-flex", alignItems: "center", gap: 7, fontSize: 12.5, fontWeight: 700, color: STATUS[c.status].color }}>
                      <Dot s={c.status} /> {STATUS[c.status].label}
                    </span>
                    <span className="ops-hide" style={{ fontSize: 12.5, color: c.value ? "#1f2328" : "#6e7781", lineHeight: 1.5 }}>
                      {c.value && <strong style={{ marginRight: 6 }}>{c.value}</strong>}{c.how}
                    </span>
                  </div>
                ))}
              </div>
            </section>

            <section>
              <h2 style={{ fontSize: 20, fontWeight: 900, margin: "0 0 6px" }}>History</h2>
              {report.history_available ? (
                report.history.length ? (
                  <div style={{ background: "#ffffff", border: "1px solid #d0d7de", borderRadius: 16, overflow: "hidden" }}>
                    {report.history.map((h) => (
                      <div key={h.created_at} style={{ display: "flex", gap: 18, flexWrap: "wrap", padding: "11px 16px", borderTop: "1px solid #eaeef2", fontSize: 12.5, color: "#57606a" }}>
                        <span style={{ color: "#1f2328", fontWeight: 700, minWidth: 170 }}>{new Date(h.created_at).toLocaleString()}</span>
                        <span>Availability {h.summary?.availability ?? "—"}%</span>
                        <span>API p95 {h.summary?.api_p95_ms ?? "—"} ms</span>
                        <span>Active businesses {h.summary?.active_businesses ?? "—"}</span>
                        <span style={{ color: STATUS.bad.color }}>{h.summary?.counts?.bad ?? 0} problems</span>
                      </div>
                    ))}
                  </div>
                ) : (
                  <p style={{ color: "#57606a", fontSize: 13 }}>No snapshots yet. The daily cron saves one, or use Save snapshot.</p>
                )
              ) : (
                <p style={{ color: "#57606a", fontSize: 13, lineHeight: 1.7 }}>
                  History is off until the <code style={{ color: "#1f2328" }}>ops_metrics_snapshots</code> table exists.
                  Run <code style={{ color: "#1f2328" }}>sql/migration_ops_metrics.sql</code> in the Supabase SQL editor once.
                </p>
              )}
            </section>
          </>
        )}
      </main>
    </div>
  )
}

function btn(primary: boolean, disabled = false): React.CSSProperties {
  return {
    opacity: disabled ? 0.45 : 1,
    display: "inline-flex", alignItems: "center", gap: 7, padding: "8px 14px", borderRadius: 10, fontSize: 13, fontWeight: 700, cursor: "pointer",
    background: primary ? "#cc2020" : "#ffffff", color: primary ? "#fff" : "#1f2328", border: primary ? "none" : "1px solid #d0d7de",
  }
}

export default function OpsPage() {
  return (
    <AdminMfaGate>
      <OpsPageInner />
    </AdminMfaGate>
  )
}
