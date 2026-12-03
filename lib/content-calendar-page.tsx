"use client"

import { useEffect, useState, useMemo } from "react"
import Link from "next/link"
import { supabase } from "@/lib/supabase"
import { ChevronLeft, ChevronRight, Plus, Globe, Clock, CheckCircle2, XCircle, Image as ImageIcon } from "lucide-react"

type Post = {
  id: string
  caption: string
  photo_urls: string[]
  platforms: string[]
  scheduled_at: string
  status: "pending" | "posted" | "failed"
}

const STATUS_COLOR: Record<string, string> = {
  pending: "#f0c040",
  posted: "#50c8a0",
  failed: "#e05555",
}

const STATUS_LABEL: Record<string, string> = {
  pending: "Scheduled",
  posted: "Published",
  failed: "Failed",
}

const PLATFORM_COLOR: Record<string, string> = {
  instagram: "#c13584",
  facebook: "#1877f2",
  twitter: "#1da1f2",
  tiktok: "#ff0050",
}

function toLocalDateStr(isoString: string) {
  const d = new Date(isoString)
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`
}

function formatTime(isoString: string) {
  return new Date(isoString).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" })
}

function daysInMonth(year: number, month: number) { return new Date(year, month + 1, 0).getDate() }
function firstDayOfMonth(year: number, month: number) { return new Date(year, month, 1).getDay() }

interface Props {
  accent: string
  composeHref: string
  onNewPost?: () => void
}

export default function ContentCalendarPage({ accent, composeHref, onNewPost }: Props) {
  const today = new Date()
  const [year, setYear] = useState(today.getFullYear())
  const [month, setMonth] = useState(today.getMonth())
  const [posts, setPosts] = useState<Post[]>([])
  const [loading, setLoading] = useState(true)
  const [tenantId, setTenantId] = useState("")
  const [authToken, setAuthToken] = useState("")
  const [selectedDate, setSelectedDate] = useState<string | null>(null)

  useEffect(() => {
    supabase.auth.getSession().then(async ({ data: { session } }) => {
      const token = session?.access_token
      if (!token) return
      setAuthToken(token)
      const { data: { user } } = await supabase.auth.getUser()
      if (!user) return
      const { data: prof } = await supabase.from("profiles").select("tenant_id").eq("id", user.id).single()
      if (prof?.tenant_id) setTenantId(prof.tenant_id)
    })
  }, [])

  useEffect(() => {
    if (!tenantId || !authToken) return
    setLoading(true)
    fetch(`/api/social/schedule?tenantId=${tenantId}`, {
      headers: { "Authorization": `Bearer ${authToken}` },
    })
      .then(r => r.json())
      .then(d => { setPosts(d.posts ?? []); setLoading(false) })
      .catch(() => setLoading(false))
  }, [tenantId, authToken])

  const postsByDate = useMemo(() => {
    const map: Record<string, Post[]> = {}
    for (const p of posts) {
      const key = toLocalDateStr(p.scheduled_at)
      if (!map[key]) map[key] = []
      map[key].push(p)
    }
    return map
  }, [posts])

  function prevMonth() {
    if (month === 0) { setYear(y => y - 1); setMonth(11) } else setMonth(m => m - 1)
    setSelectedDate(null)
  }
  function nextMonth() {
    if (month === 11) { setYear(y => y + 1); setMonth(0) } else setMonth(m => m + 1)
    setSelectedDate(null)
  }

  const totalDays = daysInMonth(year, month)
  const startOffset = firstDayOfMonth(year, month)
  const monthName = new Date(year, month, 1).toLocaleString("default", { month: "long" })
  const todayStr = toLocalDateStr(today.toISOString())
  const selectedPosts = selectedDate ? (postsByDate[selectedDate] ?? []) : []

  const monthStats = useMemo(() => {
    const prefix = `${year}-${String(month + 1).padStart(2, "0")}`
    const mp = posts.filter(p => toLocalDateStr(p.scheduled_at).startsWith(prefix))
    return { total: mp.length, posted: mp.filter(p => p.status === "posted").length, pending: mp.filter(p => p.status === "pending").length, failed: mp.filter(p => p.status === "failed").length }
  }, [posts, year, month])

  return (
    <div style={{ maxWidth: 1100, margin: "0 auto", padding: "24px 16px 80px" }}>
      <div style={{ display: "flex", alignItems: "flex-start", justifyContent: "space-between", marginBottom: 24, gap: 12, flexWrap: "wrap" }}>
        <div>
          <h1 style={{ fontSize: 22, fontWeight: 700, margin: 0, letterSpacing: "-0.3px" }}>Content Calendar</h1>
          <p style={{ margin: "4px 0 0", fontSize: 13, color: "#555" }}>Track and manage your scheduled social posts</p>
        </div>
        {onNewPost ? (
          <button onClick={onNewPost} style={{ display: "flex", alignItems: "center", gap: 6, background: accent, color: "#fff", borderRadius: 8, padding: "9px 16px", fontSize: 13, fontWeight: 600, border: "none", cursor: "pointer" }}>
            <Plus size={15} strokeWidth={2.5} /> New Post
          </button>
        ) : (
          <Link href={composeHref} style={{ display: "flex", alignItems: "center", gap: 6, background: accent, color: "#fff", borderRadius: 8, padding: "9px 16px", fontSize: 13, fontWeight: 600, textDecoration: "none" }}>
            <Plus size={15} strokeWidth={2.5} /> New Post
          </Link>
        )}
      </div>

      <div style={{ display: "grid", gridTemplateColumns: "repeat(4, 1fr)", gap: 10, marginBottom: 20 }}>
        {[
          { label: "Total Posts", value: monthStats.total, color: "#888" },
          { label: "Published",   value: monthStats.posted,  color: "#50c8a0" },
          { label: "Scheduled",   value: monthStats.pending, color: "#f0c040" },
          { label: "Failed",      value: monthStats.failed,  color: "#e05555" },
        ].map(s => (
          <div key={s.label} style={{ background: "#0d0d0d", border: "1px solid #1a1a1a", borderRadius: 10, padding: "12px 14px" }}>
            <div style={{ fontSize: 22, fontWeight: 700, color: s.color }}>{s.value}</div>
            <div style={{ fontSize: 11, color: "#555", marginTop: 2 }}>{s.label}</div>
          </div>
        ))}
      </div>

      <div style={{ display: "grid", gridTemplateColumns: selectedDate ? "1fr 340px" : "1fr", gap: 16, alignItems: "start" }}>
        <div style={{ background: "#0d0d0d", border: "1px solid #1a1a1a", borderRadius: 12, overflow: "hidden" }}>
          <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", padding: "16px 20px", borderBottom: "1px solid #1a1a1a" }}>
            <button onClick={prevMonth} style={{ background: "#111", border: "1px solid #222", borderRadius: 7, padding: "6px 10px", cursor: "pointer", color: "#888", display: "flex", alignItems: "center" }}><ChevronLeft size={15} /></button>
            <span style={{ fontWeight: 700, fontSize: 16 }}>{monthName} {year}</span>
            <button onClick={nextMonth} style={{ background: "#111", border: "1px solid #222", borderRadius: 7, padding: "6px 10px", cursor: "pointer", color: "#888", display: "flex", alignItems: "center" }}><ChevronRight size={15} /></button>
          </div>
          <div style={{ display: "grid", gridTemplateColumns: "repeat(7, 1fr)", borderBottom: "1px solid #1a1a1a" }}>
            {["Sun","Mon","Tue","Wed","Thu","Fri","Sat"].map(d => (
              <div key={d} style={{ textAlign: "center", fontSize: 11, color: "#444", padding: "8px 4px", fontWeight: 600, letterSpacing: "0.05em" }}>{d}</div>
            ))}
          </div>
          <div style={{ display: "grid", gridTemplateColumns: "repeat(7, 1fr)" }}>
            {Array.from({ length: startOffset }).map((_, i) => (
              <div key={`e-${i}`} style={{ minHeight: 80, borderRight: "1px solid #111", borderBottom: "1px solid #111" }} />
            ))}
            {Array.from({ length: totalDays }).map((_, i) => {
              const day = i + 1
              const dateStr = `${year}-${String(month + 1).padStart(2, "0")}-${String(day).padStart(2, "0")}`
              const dayPosts = postsByDate[dateStr] ?? []
              const isToday = dateStr === todayStr
              const isSelected = dateStr === selectedDate
              const isLastCol = (startOffset + i) % 7 === 6
              return (
                <div key={dateStr} onClick={() => setSelectedDate(isSelected ? null : dateStr)}
                  style={{ minHeight: 80, padding: "6px 8px", borderRight: isLastCol ? "none" : "1px solid #111", borderBottom: "1px solid #111", cursor: "pointer", background: isSelected ? "#0f0a0a" : "transparent", transition: "background 0.15s" }}
                  onMouseEnter={e => { if (!isSelected) (e.currentTarget as HTMLElement).style.background = "#111" }}
                  onMouseLeave={e => { if (!isSelected) (e.currentTarget as HTMLElement).style.background = "transparent" }}>
                  <div style={{ fontSize: 12, fontWeight: isToday ? 700 : 400, color: isToday ? "#fff" : "#666", width: 22, height: 22, borderRadius: "50%", background: isToday ? accent : "transparent", display: "flex", alignItems: "center", justifyContent: "center", marginBottom: 4 }}>{day}</div>
                  <div style={{ display: "flex", flexWrap: "wrap", gap: 3 }}>
                    {dayPosts.slice(0, 4).map((p, idx) => (
                      <div key={idx} style={{ width: 8, height: 8, borderRadius: "50%", background: STATUS_COLOR[p.status] ?? "#888", flexShrink: 0 }} />
                    ))}
                    {dayPosts.length > 4 && <div style={{ fontSize: 9, color: "#555", lineHeight: "8px" }}>+{dayPosts.length - 4}</div>}
                  </div>
                  {dayPosts.length > 0 && <div style={{ fontSize: 10, color: "#444", marginTop: 2 }}>{dayPosts.length} post{dayPosts.length > 1 ? "s" : ""}</div>}
                </div>
              )
            })}
          </div>
        </div>

        {selectedDate && (
          <div style={{ background: "#0d0d0d", border: "1px solid #1a1a1a", borderRadius: 12, overflow: "hidden" }}>
            <div style={{ padding: "14px 16px", borderBottom: "1px solid #1a1a1a", display: "flex", alignItems: "center", justifyContent: "space-between" }}>
              <div>
                <div style={{ fontSize: 13, fontWeight: 700 }}>{new Date(selectedDate + "T00:00:00").toLocaleDateString("default", { weekday: "long", month: "long", day: "numeric" })}</div>
                <div style={{ fontSize: 11, color: "#555", marginTop: 1 }}>{selectedPosts.length} post{selectedPosts.length !== 1 ? "s" : ""}</div>
              </div>
              <button onClick={() => setSelectedDate(null)} style={{ background: "none", border: "none", color: "#555", cursor: "pointer", fontSize: 18, lineHeight: 1 }}>×</button>
            </div>
            <div style={{ padding: "12px", display: "flex", flexDirection: "column", gap: 10, maxHeight: 600, overflowY: "auto" }}>
              {selectedPosts.length === 0 ? (
                <div style={{ textAlign: "center", padding: "32px 16px" }}>
                  <div style={{ color: "#333", fontSize: 13, marginBottom: 12 }}>No posts scheduled</div>
                  {onNewPost ? (
                    <button onClick={onNewPost} style={{ background: accent, color: "#fff", borderRadius: 7, padding: "8px 14px", fontSize: 12, fontWeight: 600, border: "none", cursor: "pointer", display: "inline-flex", alignItems: "center", gap: 5 }}>
                      <Plus size={13} /> Schedule Post
                    </button>
                  ) : (
                    <Link href={composeHref} style={{ background: accent, color: "#fff", borderRadius: 7, padding: "8px 14px", fontSize: 12, fontWeight: 600, textDecoration: "none", display: "inline-flex", alignItems: "center", gap: 5 }}>
                      <Plus size={13} /> Schedule Post
                    </Link>
                  )}
                </div>
              ) : selectedPosts.sort((a, b) => new Date(a.scheduled_at).getTime() - new Date(b.scheduled_at).getTime()).map(post => (
                <PostCard key={post.id} post={post} />
              ))}
            </div>
          </div>
        )}
      </div>

      <div style={{ marginTop: 16, display: "flex", alignItems: "center", gap: 16, padding: "12px 16px", background: "#0d0d0d", border: "1px solid #1a1a1a", borderRadius: 10 }}>
        <span style={{ fontSize: 11, color: "#444", fontWeight: 600, letterSpacing: "0.05em" }}>LEGEND</span>
        {Object.entries(STATUS_LABEL).map(([key, label]) => (
          <div key={key} style={{ display: "flex", alignItems: "center", gap: 5 }}>
            <div style={{ width: 8, height: 8, borderRadius: "50%", background: STATUS_COLOR[key] }} />
            <span style={{ fontSize: 11, color: "#555" }}>{label}</span>
          </div>
        ))}
      </div>
    </div>
  )
}

function PostCard({ post }: { post: Post }) {
  const StatusIcon = post.status === "posted" ? CheckCircle2 : post.status === "failed" ? XCircle : Clock
  const statusColor = STATUS_COLOR[post.status] ?? "#888"
  return (
    <div style={{ background: "#111", border: "1px solid #1a1a1a", borderRadius: 10, overflow: "hidden" }}>
      {post.photo_urls?.[0] ? (
        <div style={{ height: 140, overflow: "hidden", position: "relative" }}>
          <img src={post.photo_urls[0]} alt="" style={{ width: "100%", height: "100%", objectFit: "cover" }} />
          {post.photo_urls.length > 1 && (
            <div style={{ position: "absolute", top: 6, right: 6, background: "rgba(0,0,0,0.7)", borderRadius: 5, padding: "3px 7px", fontSize: 10, color: "#ccc", display: "flex", alignItems: "center", gap: 3 }}>
              <ImageIcon size={10} />{post.photo_urls.length}
            </div>
          )}
        </div>
      ) : (
        <div style={{ height: 80, background: "#181818", display: "flex", alignItems: "center", justifyContent: "center" }}><ImageIcon size={24} color="#333" /></div>
      )}
      <div style={{ padding: "10px 12px" }}>
        <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", marginBottom: 6 }}>
          <div style={{ display: "flex", alignItems: "center", gap: 5 }}>
            <StatusIcon size={13} color={statusColor} />
            <span style={{ fontSize: 11, color: statusColor, fontWeight: 600 }}>{STATUS_LABEL[post.status]}</span>
          </div>
          <span style={{ fontSize: 11, color: "#444" }}>{formatTime(post.scheduled_at)}</span>
        </div>
        <p style={{ margin: "0 0 8px", fontSize: 12, color: "#888", display: "-webkit-box", WebkitLineClamp: 2, WebkitBoxOrient: "vertical", overflow: "hidden", lineHeight: 1.5 }}>{post.caption}</p>
        <div style={{ display: "flex", gap: 5, flexWrap: "wrap" }}>
          {post.platforms.map(p => (
            <div key={p} style={{ display: "flex", alignItems: "center", gap: 4, background: "#1a1a1a", borderRadius: 5, padding: "3px 8px", fontSize: 11, color: PLATFORM_COLOR[p] ?? "#666" }}>
              <Globe size={11} /><span style={{ textTransform: "capitalize" }}>{p}</span>
            </div>
          ))}
        </div>
      </div>
    </div>
  )
}
