"use client"

import { Suspense, useState, useEffect, useCallback } from "react"
import { useRouter, useSearchParams } from "next/navigation"
import { supabase } from "@/lib/supabase"
import { Activity, Search, X, RefreshCw, CheckCircle } from "lucide-react"

const ACCENT = "#16a34a"
const INPUT = { width: "100%", padding: "10px 12px", backgroundColor: "#1a1a1a", border: "1px solid #2a2a2a", borderRadius: 8, color: "#fff", fontSize: 14, outline: "none", boxSizing: "border-box" as const }
const BTN_PRIMARY = { padding: "10px 20px", backgroundColor: ACCENT, color: "#fff", border: "none", borderRadius: 8, cursor: "pointer", fontSize: 14, fontWeight: 600 as const }

function CheckInModal({ open, members, onCheckIn, onClose }: { open: boolean; members: any[]; onCheckIn: (id: string) => void; onClose: () => void }) {
  const [search, setSearch] = useState("")
  if (!open) return null
  const filtered = members.filter(m => m.name?.toLowerCase().includes(search.toLowerCase()) || m.phone?.includes(search))
  return (
    <div style={{ position: "fixed", inset: 0, backgroundColor: "rgba(0,0,0,0.85)", zIndex: 100, display: "flex", alignItems: "center", justifyContent: "center", padding: 20 }}>
      <div style={{ backgroundColor: "#0d0d0d", border: "1px solid #1a1a1a", borderRadius: 16, padding: 28, width: "100%", maxWidth: 480 }}>
        <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", marginBottom: 20 }}>
          <h2 style={{ fontSize: 18, fontWeight: 700, color: "#fff", margin: 0 }}>Check In Member</h2>
          <button onClick={onClose} style={{ background: "none", border: "none", color: "#666", cursor: "pointer" }}><X size={20} /></button>
        </div>
        <div style={{ position: "relative", marginBottom: 16 }}>
          <Search size={16} color="#555" style={{ position: "absolute", left: 12, top: "50%", transform: "translateY(-50%)" }} />
          <input autoFocus value={search} onChange={e => setSearch(e.target.value)} placeholder="Search member name or phone..." style={{ ...INPUT, paddingLeft: 36 }} />
        </div>
        <div style={{ maxHeight: 320, overflowY: "auto", display: "flex", flexDirection: "column", gap: 8 }}>
          {filtered.length === 0 ? (
            <div style={{ color: "#555", fontSize: 14, textAlign: "center", padding: "24px 0" }}>No members found</div>
          ) : filtered.map(m => (
            <button key={m.id} onClick={() => { onCheckIn(m.id); onClose() }} style={{ display: "flex", alignItems: "center", gap: 12, padding: "12px 16px", backgroundColor: "#111", border: "1px solid #1a1a1a", borderRadius: 10, cursor: "pointer", textAlign: "left", transition: "border-color 0.15s" }}
              onMouseEnter={e => (e.currentTarget.style.borderColor = ACCENT)}
              onMouseLeave={e => (e.currentTarget.style.borderColor = "#1a1a1a")}>
              <div style={{ width: 36, height: 36, borderRadius: 18, backgroundColor: `${ACCENT}20`, display: "flex", alignItems: "center", justifyContent: "center", fontSize: 14, fontWeight: 700, color: ACCENT }}>
                {m.name?.charAt(0).toUpperCase()}
              </div>
              <div>
                <div style={{ fontSize: 14, fontWeight: 600, color: "#fff" }}>{m.name}</div>
                <div style={{ fontSize: 12, color: "#666" }}>{m.gym_membership_plans?.name ?? "No plan"}{m.phone ? ` · ${m.phone}` : ""}</div>
              </div>
              <CheckCircle size={18} color={ACCENT} style={{ marginLeft: "auto" }} />
            </button>
          ))}
        </div>
      </div>
    </div>
  )
}

function AttendancePageInner() {
  const router = useRouter()
  const searchParams = useSearchParams()
  const [userId, setUserId] = useState("")
  const [tenantId, setTenantId] = useState("")
  const [members, setMembers] = useState<any[]>([])
  const [checkins, setCheckins] = useState<any[]>([])
  const [loading, setLoading] = useState(true)
  const [checkInModal, setCheckInModal] = useState(false)
  const [checkInSuccess, setCheckInSuccess] = useState("")
  const [dateFilter, setDateFilter] = useState(new Date().toISOString().split("T")[0])

  const load = useCallback(async (uid: string, tid: string) => {
    const since = `${dateFilter}T00:00:00.000Z`
    const until = `${dateFilter}T23:59:59.999Z`
    const [m, a] = await Promise.all([
      fetch(`/api/gym/members?user_id=${uid}`).then(r => r.json()),
      fetch(`/api/gym/attendance?user_id=${uid}&since=${since}`).then(r => r.json()),
    ])
    setMembers(Array.isArray(m) ? m.filter((mem: any) => mem.status === "active" || mem.status === "trial") : [])
    const filtered = (Array.isArray(a) ? a : []).filter((c: any) => c.check_in_at >= since && c.check_in_at <= until)
    setCheckins(filtered.sort((a: any, b: any) => new Date(b.check_in_at).getTime() - new Date(a.check_in_at).getTime()))
    setLoading(false)
  }, [dateFilter])

  useEffect(() => {
    supabase.auth.getUser().then(async ({ data }) => {
      if (!data.user) { router.push("/login"); return }
      const uid = data.user.id
      setUserId(uid)
      const { data: profile } = await supabase.from("profiles").select("tenant_id").eq("id", uid).single()
      const tid = profile?.tenant_id ?? uid
      setTenantId(tid)
      load(uid, tid)
      if (searchParams.get("checkin") === "1") setCheckInModal(true)
    })
  }, [router, load, searchParams])

  useEffect(() => {
    if (userId) load(userId, tenantId)
  }, [dateFilter, userId, tenantId, load])

  const handleCheckIn = async (memberId: string) => {
    const res = await fetch("/api/gym/attendance", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ tenant_id: tenantId, user_id: userId, member_id: memberId }) })
    const data = await res.json()
    const name = data?.gym_members?.name ?? "Member"
    setCheckInSuccess(`${name} checked in!`)
    setTimeout(() => setCheckInSuccess(""), 3000)
    load(userId, tenantId)
  }

  const fmt = (iso: string) => {
    const d = new Date(iso)
    return d.toLocaleTimeString("en-US", { hour: "numeric", minute: "2-digit", hour12: true })
  }

  if (loading) return (
    <div style={{ display: "flex", alignItems: "center", justifyContent: "center", minHeight: "60vh" }}>
      <RefreshCw size={28} color={ACCENT} style={{ animation: "spin 1s linear infinite" }} />
      <style>{`@keyframes spin { from { transform: rotate(0deg); } to { transform: rotate(360deg); } }`}</style>
    </div>
  )

  const isToday = dateFilter === new Date().toISOString().split("T")[0]

  return (
    <div style={{ padding: "24px 20px", maxWidth: 900, margin: "0 auto" }}>
      {checkInSuccess && (
        <div style={{ position: "fixed", top: 24, right: 24, zIndex: 200, backgroundColor: ACCENT, color: "#fff", padding: "14px 24px", borderRadius: 12, fontSize: 15, fontWeight: 700, display: "flex", alignItems: "center", gap: 10, boxShadow: `0 4px 20px ${ACCENT}60` }}>
          <CheckCircle size={20} />{checkInSuccess}
        </div>
      )}
      <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", marginBottom: 24, flexWrap: "wrap", gap: 12 }}>
        <div>
          <h1 style={{ fontSize: 24, fontWeight: 700, color: "#fff", margin: 0 }}>Attendance</h1>
          <p style={{ color: "#666", fontSize: 14, margin: "4px 0 0" }}>{checkins.length} check-ins{isToday ? " today" : ` on ${new Date(dateFilter + "T12:00:00").toLocaleDateString("en-US", { month: "short", day: "numeric" })}`}</p>
        </div>
        <div style={{ display: "flex", gap: 10, alignItems: "center" }}>
          <input type="date" value={dateFilter} onChange={e => setDateFilter(e.target.value)} style={{ ...INPUT, width: "auto" }} />
          <button onClick={() => setCheckInModal(true)} style={BTN_PRIMARY}><span style={{ display: "flex", alignItems: "center", gap: 8 }}><CheckCircle size={16} />Check In</span></button>
        </div>
      </div>

      {/* Stats bar */}
      <div style={{ display: "grid", gridTemplateColumns: "repeat(3, 1fr)", gap: 12, marginBottom: 24 }}>
        {[
          { label: "Check-ins", value: checkins.length },
          { label: "Unique Members", value: new Set(checkins.map((c: any) => c.member_id)).size },
          { label: "Active Members", value: members.length },
        ].map(({ label, value }) => (
          <div key={label} style={{ backgroundColor: "#0d0d0d", border: "1px solid #1a1a1a", borderRadius: 10, padding: "16px 20px", textAlign: "center" }}>
            <div style={{ fontSize: 28, fontWeight: 700, color: "#fff" }}>{value}</div>
            <div style={{ fontSize: 12, color: "#555", marginTop: 4 }}>{label}</div>
          </div>
        ))}
      </div>

      {/* Check-in log */}
      <div style={{ backgroundColor: "#0d0d0d", border: "1px solid #1a1a1a", borderRadius: 12, overflow: "hidden" }}>
        <div style={{ padding: "14px 20px", borderBottom: "1px solid #1a1a1a", fontSize: 14, fontWeight: 600, color: "#888" }}>
          Check-in Log
        </div>
        {checkins.length === 0 ? (
          <div style={{ display: "flex", flexDirection: "column", alignItems: "center", justifyContent: "center", padding: 64, gap: 12 }}>
            <Activity size={40} color="#333" />
            <div style={{ color: "#555", fontSize: 14 }}>No check-ins{isToday ? " yet today" : " on this date"}</div>
            {isToday && <button onClick={() => setCheckInModal(true)} style={BTN_PRIMARY}>Check In First Member</button>}
          </div>
        ) : checkins.map((c: any, idx: number) => (
          <div key={c.id} style={{ display: "flex", alignItems: "center", justifyContent: "space-between", padding: "14px 20px", borderBottom: idx < checkins.length - 1 ? "1px solid #111" : "none" }}>
            <div style={{ display: "flex", alignItems: "center", gap: 12 }}>
              <div style={{ width: 36, height: 36, borderRadius: 18, backgroundColor: `${ACCENT}20`, display: "flex", alignItems: "center", justifyContent: "center", fontSize: 14, fontWeight: 700, color: ACCENT }}>
                {c.gym_members?.name?.charAt(0).toUpperCase() ?? "?"}
              </div>
              <div>
                <div style={{ fontSize: 14, color: "#fff", fontWeight: 500 }}>{c.gym_members?.name ?? "Unknown"}</div>
                <div style={{ fontSize: 12, color: "#555" }}>Checked in at {fmt(c.check_in_at)}</div>
              </div>
            </div>
            <span style={{ fontSize: 12, color: ACCENT, backgroundColor: `${ACCENT}15`, padding: "3px 10px", borderRadius: 100, fontWeight: 600 }}>In</span>
          </div>
        ))}
      </div>

      <CheckInModal open={checkInModal} members={members} onCheckIn={handleCheckIn} onClose={() => setCheckInModal(false)} />
    </div>
  )
}

export default function AttendancePage() { return <Suspense fallback={null}><AttendancePageInner /></Suspense> }
