"use client"

import { useEffect, useState } from "react"
import { supabase } from "@/lib/supabase"
import { Plus, Search, Gift, Star, Phone, ChevronDown, ChevronUp } from "lucide-react"

const ACCENT = "#9b6dca"

const TIERS = [
  { name: "New",      minPts: 0,    color: "#888"    },
  { name: "Regular",  minPts: 300,  color: "#4a9edd" },
  { name: "Loyal",    minPts: 800,  color: "#f0c040" },
  { name: "VIP",      minPts: 2000, color: "#9b6dca" },
]

const REWARDS = [
  { pts: 50,   label: "Free Manicure"          },
  { pts: 150,  label: "Free Pedicure"           },
  { pts: 300,  label: "10% Off Any Service"     },
  { pts: 600,  label: "Free Swedish Massage"    },
  { pts: 1200, label: "Free Spa Day Package"    },
]

const POINT_REASONS = ["Appointment", "Birthday Bonus", "Referral Bonus", "Upgrade Service", "Redeem Reward", "Manual Adjustment"]

interface LoyaltyCard {
  id: string; tenant_id: string; customer_phone: string
  customer_name: string; total_points: number; lifetime_points: number
  visit_count: number; created_at: string; last_visit: string | null
}
interface PointTransaction {
  id: string; card_id: string; points: number; reason: string; created_at: string
}

function getTier(pts: number) { return [...TIERS].reverse().find(t => pts >= t.minPts) ?? TIERS[0] }
function nextTier(pts: number) { return TIERS.find(t => t.minPts > pts) }

const inp: React.CSSProperties = {
  width: "100%", background: "#111", border: "1px solid #222", borderRadius: 6,
  padding: "8px 10px", color: "#fff", fontSize: 13, outline: "none", boxSizing: "border-box",
}

export default function SpaLoyalty() {
  const [cards, setCards] = useState<LoyaltyCard[]>([])
  const [loading, setLoading] = useState(true)
  const [tenantId, setTenantId] = useState("")
  const [search, setSearch] = useState("")
  const [expandedId, setExpandedId] = useState<string | null>(null)
  const [history, setHistory] = useState<Record<string, PointTransaction[]>>({})
  const [pointsModal, setPointsModal] = useState<LoyaltyCard | null>(null)
  const [pointsForm, setPointsForm] = useState({ points: "", reason: "Appointment" })
  const [saving, setSaving] = useState(false)
  const [showNewCard, setShowNewCard] = useState(false)
  const [newForm, setNewForm] = useState({ customer_name: "", customer_phone: "" })

  useEffect(() => {
    supabase.auth.getUser().then(async ({ data }) => {
      if (!data.user) return
      const { data: prof } = await supabase.from("profiles").select("tenant_id").eq("id", data.user.id).single()
      if (prof?.tenant_id) { setTenantId(prof.tenant_id); await loadCards(prof.tenant_id) }
      setLoading(false)
    })
  }, [])

  async function loadCards(tid: string) {
    const { data } = await supabase.from("loyalty_cards").select("*").eq("tenant_id", tid).order("total_points", { ascending: false })
    setCards(data ?? [])
  }

  async function loadHistory(cardId: string) {
    if (history[cardId]) return
    const { data } = await supabase.from("loyalty_transactions").select("*").eq("card_id", cardId).order("created_at", { ascending: false }).limit(20)
    setHistory(prev => ({ ...prev, [cardId]: data ?? [] }))
  }

  async function toggleExpand(card: LoyaltyCard) {
    if (expandedId === card.id) { setExpandedId(null); return }
    setExpandedId(card.id)
    await loadHistory(card.id)
  }

  async function awardPoints() {
    if (!pointsModal || !pointsForm.points || !tenantId) return
    setSaving(true)
    const pts = parseInt(pointsForm.points)
    if (!pts || pts === 0) { setSaving(false); return }
    const newTotal = pointsModal.total_points + pts
    const newLifetime = pointsModal.lifetime_points + (pts > 0 ? pts : 0)
    await supabase.from("loyalty_cards").update({
      total_points: newTotal, lifetime_points: newLifetime,
      visit_count: pts > 0 ? pointsModal.visit_count + 1 : pointsModal.visit_count,
      last_visit: pts > 0 ? new Date().toISOString().split("T")[0] : pointsModal.last_visit,
    }).eq("id", pointsModal.id)
    await supabase.from("loyalty_transactions").insert({ card_id: pointsModal.id, tenant_id: tenantId, points: pts, reason: pointsForm.reason })
    setCards(prev => prev.map(c => c.id === pointsModal.id ? { ...c, total_points: newTotal, lifetime_points: newLifetime, visit_count: pts > 0 ? c.visit_count + 1 : c.visit_count } : c).sort((a, b) => b.total_points - a.total_points))
    setHistory(prev => { const n = { ...prev }; delete n[pointsModal.id]; return n })
    setSaving(false); setPointsModal(null); setPointsForm({ points: "", reason: "Appointment" })
  }

  async function createCard() {
    if (!newForm.customer_name || !newForm.customer_phone || !tenantId) return
    setSaving(true)
    const { data, error } = await supabase.from("loyalty_cards").insert({ tenant_id: tenantId, customer_name: newForm.customer_name, customer_phone: newForm.customer_phone, total_points: 0, lifetime_points: 0, visit_count: 0 }).select().single()
    if (error) { alert(error.message); setSaving(false); return }
    if (data) setCards(prev => [data, ...prev])
    setSaving(false); setShowNewCard(false); setNewForm({ customer_name: "", customer_phone: "" })
  }

  const filtered = cards.filter(c => !search || c.customer_name.toLowerCase().includes(search.toLowerCase()) || c.customer_phone.includes(search))
  const vipCount = cards.filter(c => c.total_points >= 2000).length
  const totalPoints = cards.reduce((s, c) => s + c.total_points, 0)

  if (loading) return <div style={{ padding: 40, color: "#555", fontSize: 14 }}>Loading...</div>

  return (
    <div style={{ padding: "24px 20px", maxWidth: 860, margin: "0 auto" }}>
      <div style={{ display: "flex", alignItems: "flex-start", justifyContent: "space-between", marginBottom: 20, flexWrap: "wrap", gap: 12 }}>
        <div>
          <h1 style={{ fontSize: 22, fontWeight: 800, margin: 0 }}>Loyalty Program</h1>
          <p style={{ color: "#555", fontSize: 13, marginTop: 4 }}>Reward your best spa guests with points and perks</p>
        </div>
        <button onClick={() => { setNewForm({ customer_name: "", customer_phone: "" }); setShowNewCard(true) }}
          style={{ background: ACCENT, border: "none", borderRadius: 8, padding: "8px 16px", color: "#fff", fontSize: 13, fontWeight: 700, cursor: "pointer", display: "flex", alignItems: "center", gap: 6 }}>
          <Plus size={14} /> Add Member
        </button>
      </div>

      <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(120px,1fr))", gap: 10, marginBottom: 24 }}>
        {[
          { label: "Members",      value: cards.length,                    color: ACCENT },
          { label: "VIP Members",  value: vipCount,                        color: "#f0c040" },
          { label: "Total Points", value: totalPoints.toLocaleString(),     color: "#50c8a0" },
        ].map(s => (
          <div key={s.label} style={{ background: "#0a0a0a", border: "1px solid #111", borderRadius: 12, padding: "14px 16px" }}>
            <div style={{ fontSize: 22, fontWeight: 900, color: s.color }}>{s.value}</div>
            <div style={{ fontSize: 10, color: "#444", fontWeight: 700, textTransform: "uppercase", letterSpacing: 0.4, marginTop: 2 }}>{s.label}</div>
          </div>
        ))}
      </div>

      <div style={{ background: "#0a0a0a", border: "1px solid #111", borderRadius: 14, padding: "16px 20px", marginBottom: 20 }}>
        <div style={{ fontSize: 11, color: "#444", fontWeight: 700, textTransform: "uppercase", letterSpacing: 0.5, marginBottom: 14 }}>Reward Milestones</div>
        <div style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
          {REWARDS.map(r => (
            <div key={r.pts} style={{ background: "#111", border: "1px solid #1a1a1a", borderRadius: 10, padding: "12px 14px", textAlign: "center", flex: 1, minWidth: 90 }}>
              <div style={{ fontSize: 13, color: "#fff", fontWeight: 700, marginBottom: 4 }}>{r.label}</div>
              <div style={{ fontSize: 12, color: ACCENT, fontWeight: 800 }}>{r.pts} pts</div>
            </div>
          ))}
        </div>
      </div>

      <div style={{ background: "#0a0a0a", border: "1px solid #111", borderRadius: 14, padding: "16px 20px", marginBottom: 24 }}>
        <div style={{ fontSize: 11, color: "#444", fontWeight: 700, textTransform: "uppercase", letterSpacing: 0.5, marginBottom: 14 }}>Tier Levels</div>
        <div style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
          {TIERS.map(t => (
            <div key={t.name} style={{ background: "#111", border: `1px solid ${t.color}33`, borderRadius: 10, padding: "12px 14px", flex: 1, minWidth: 80 }}>
              <div style={{ width: 8, height: 8, borderRadius: "50%", background: t.color, marginBottom: 8 }} />
              <div style={{ fontSize: 13, fontWeight: 800, color: t.color }}>{t.name}</div>
              <div style={{ fontSize: 11, color: "#555" }}>{t.minPts === 0 ? "0+ pts" : `${t.minPts.toLocaleString()}+ pts`}</div>
            </div>
          ))}
        </div>
      </div>

      <div style={{ position: "relative", marginBottom: 16 }}>
        <Search size={14} style={{ position: "absolute", left: 12, top: "50%", transform: "translateY(-50%)", color: "#444" }} />
        <input value={search} onChange={e => setSearch(e.target.value)} placeholder="Search by name or phone..."
          style={{ ...inp, paddingLeft: 34, borderRadius: 10 }} />
      </div>

      {cards.length === 0 ? (
        <div style={{ background: "#0a0a0a", border: "1px solid #111", borderRadius: 14, padding: 48, textAlign: "center" }}>
          <div style={{ fontSize: 14, color: "#555", marginBottom: 4 }}>No loyalty members yet</div>
          <div style={{ fontSize: 12, color: "#333" }}>Add your first guest to start rewarding regulars</div>
        </div>
      ) : (
        <div style={{ display: "flex", flexDirection: "column", gap: 8 }}>
          {filtered.map(card => {
            const tier = getTier(card.total_points)
            const next = nextTier(card.total_points)
            const isExpanded = expandedId === card.id
            const pctToNext = next ? Math.min(100, Math.round(((card.total_points - getTier(card.total_points).minPts) / (next.minPts - getTier(card.total_points).minPts)) * 100)) : 100
            const txns = history[card.id] ?? []

            return (
              <div key={card.id} style={{ background: "#0a0a0a", border: "1px solid #111", borderRadius: 12, overflow: "hidden" }}>
                <div onClick={() => toggleExpand(card)} style={{ padding: "14px 16px", display: "flex", alignItems: "center", gap: 12, cursor: "pointer" }}>
                  <div style={{ width: 40, height: 40, borderRadius: 10, background: tier.color + "20", border: `1px solid ${tier.color}40`, display: "flex", alignItems: "center", justifyContent: "center", flexShrink: 0 }}>
                    <div style={{ fontSize: 11, fontWeight: 900, color: tier.color }}>{tier.name.slice(0,3).toUpperCase()}</div>
                  </div>
                  <div style={{ flex: 1, minWidth: 0 }}>
                    <div style={{ display: "flex", alignItems: "center", gap: 8, marginBottom: 2, flexWrap: "wrap" }}>
                      <span style={{ fontSize: 14, fontWeight: 800, color: "#fff" }}>{card.customer_name}</span>
                      <span style={{ fontSize: 10, fontWeight: 700, color: tier.color, background: tier.color + "20", padding: "1px 8px", borderRadius: 20 }}>{tier.name}</span>
                    </div>
                    <div style={{ fontSize: 11, color: "#555", marginBottom: 6 }}>
                      <Phone size={10} style={{ display: "inline", marginRight: 4 }} />{card.customer_phone} · {card.visit_count} visits
                    </div>
                    {next && (
                      <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
                        <div style={{ flex: 1, height: 4, background: "#1a1a1a", borderRadius: 2, overflow: "hidden" }}>
                          <div style={{ height: "100%", width: `${pctToNext}%`, background: tier.color, borderRadius: 2, transition: "width 0.4s" }} />
                        </div>
                        <span style={{ fontSize: 10, color: "#444", whiteSpace: "nowrap" }}>{next.minPts - card.total_points} to {next.name}</span>
                      </div>
                    )}
                  </div>
                  <div style={{ textAlign: "right", flexShrink: 0 }}>
                    <div style={{ fontSize: 20, fontWeight: 900, color: tier.color }}>{card.total_points.toLocaleString()}</div>
                    <div style={{ fontSize: 10, color: "#444" }}>pts</div>
                  </div>
                  {isExpanded ? <ChevronUp size={14} color="#555" /> : <ChevronDown size={14} color="#555" />}
                </div>

                {isExpanded && (
                  <div style={{ borderTop: "1px solid #111", padding: "14px 16px" }}>
                    <div style={{ display: "flex", gap: 8, marginBottom: 16 }}>
                      <button onClick={() => { setPointsForm({ points: "", reason: "Appointment" }); setPointsModal(card) }}
                        style={{ flex: 1, background: ACCENT + "18", border: `1px solid ${ACCENT}40`, borderRadius: 8, padding: "10px 0", color: ACCENT, fontSize: 13, fontWeight: 700, cursor: "pointer", display: "flex", alignItems: "center", justifyContent: "center", gap: 6 }}>
                        <Star size={13} /> Award Points
                      </button>
                      <button onClick={() => { setPointsForm({ points: "", reason: "Redeem Reward" }); setPointsModal(card) }}
                        style={{ flex: 1, background: "#50c8a015", border: "1px solid #50c8a040", borderRadius: 8, padding: "10px 0", color: "#50c8a0", fontSize: 13, fontWeight: 700, cursor: "pointer", display: "flex", alignItems: "center", justifyContent: "center", gap: 6 }}>
                        <Gift size={13} /> Redeem
                      </button>
                    </div>
                    <div style={{ display: "flex", gap: 16, marginBottom: 16, fontSize: 12 }}>
                      <div><span style={{ color: "#555" }}>Lifetime: </span><span style={{ color: "#fff", fontWeight: 700 }}>{card.lifetime_points.toLocaleString()} pts</span></div>
                      {card.last_visit && <div><span style={{ color: "#555" }}>Last visit: </span><span style={{ color: "#fff", fontWeight: 700 }}>{card.last_visit}</span></div>}
                    </div>
                    <div style={{ marginBottom: 14 }}>
                      <div style={{ fontSize: 11, color: "#444", fontWeight: 700, textTransform: "uppercase", letterSpacing: 0.4, marginBottom: 8 }}>Available Rewards</div>
                      <div style={{ display: "flex", gap: 6, flexWrap: "wrap" }}>
                        {REWARDS.filter(r => card.total_points >= r.pts).map(r => (
                          <span key={r.pts} style={{ background: "#50c8a015", border: "1px solid #50c8a040", borderRadius: 6, padding: "3px 10px", fontSize: 11, color: "#50c8a0", fontWeight: 700 }}>{r.label}</span>
                        ))}
                        {REWARDS.filter(r => card.total_points >= r.pts).length === 0 && (
                          <span style={{ color: "#444", fontSize: 12 }}>Earn {50 - card.total_points} more points to unlock first reward</span>
                        )}
                      </div>
                    </div>
                    {txns.length > 0 && (
                      <div>
                        <div style={{ fontSize: 11, color: "#444", fontWeight: 700, textTransform: "uppercase", letterSpacing: 0.4, marginBottom: 8 }}>Recent Activity</div>
                        <div style={{ display: "flex", flexDirection: "column", gap: 4 }}>
                          {txns.slice(0, 5).map(tx => (
                            <div key={tx.id} style={{ display: "flex", justifyContent: "space-between", fontSize: 12, padding: "6px 0", borderBottom: "1px solid #0f0f0f" }}>
                              <span style={{ color: "#888" }}>{tx.reason}</span>
                              <span style={{ fontWeight: 700, color: tx.points > 0 ? "#50c8a0" : "#e05555" }}>{tx.points > 0 ? "+" : ""}{tx.points} pts</span>
                            </div>
                          ))}
                        </div>
                      </div>
                    )}
                  </div>
                )}
              </div>
            )
          })}
        </div>
      )}

      {pointsModal && (
        <div style={{ position: "fixed", inset: 0, background: "rgba(0,0,0,0.85)", zIndex: 200, display: "flex", alignItems: "flex-end", justifyContent: "center" }} onClick={e => { if (e.target === e.currentTarget) setPointsModal(null) }}>
          <div style={{ background: "#0d0d0d", border: "1px solid #222", borderRadius: "20px 20px 0 0", padding: 24, width: "100%", maxWidth: 440 }}>
            <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: 20 }}>
              <div>
                <div style={{ fontSize: 16, fontWeight: 800 }}>Adjust Points</div>
                <div style={{ fontSize: 12, color: "#555", marginTop: 2 }}>{pointsModal.customer_name} · {pointsModal.total_points.toLocaleString()} pts</div>
              </div>
              <button onClick={() => setPointsModal(null)} style={{ background: "#111", border: "1px solid #222", borderRadius: 8, width: 32, height: 32, color: "#888", cursor: "pointer", fontSize: 16 }}>×</button>
            </div>
            <div style={{ display: "flex", flexDirection: "column", gap: 12 }}>
              <div>
                <div style={{ fontSize: 11, color: "#555", marginBottom: 4 }}>Points (use negative to deduct)</div>
                <input type="number" value={pointsForm.points} onChange={e => setPointsForm(p => ({ ...p, points: e.target.value }))} placeholder="e.g. 50 or -100" style={inp} autoFocus />
              </div>
              <div>
                <div style={{ fontSize: 11, color: "#555", marginBottom: 4 }}>Reason</div>
                <select value={pointsForm.reason} onChange={e => setPointsForm(p => ({ ...p, reason: e.target.value }))} style={inp}>
                  {POINT_REASONS.map(r => <option key={r}>{r}</option>)}
                </select>
              </div>
              <div style={{ display: "flex", gap: 6, flexWrap: "wrap" }}>
                {[25, 50, 100, 200].map(n => (
                  <button key={n} onClick={() => setPointsForm(p => ({ ...p, points: String(n) }))}
                    style={{ background: "#111", border: "1px solid #222", borderRadius: 6, padding: "5px 12px", color: "#888", fontSize: 12, fontWeight: 700, cursor: "pointer" }}>+{n}</button>
                ))}
              </div>
              <button onClick={awardPoints} disabled={saving || !pointsForm.points}
                style={{ background: ACCENT, border: "none", borderRadius: 10, padding: "13px 0", color: "#fff", fontSize: 14, fontWeight: 700, cursor: "pointer", marginTop: 4, opacity: !pointsForm.points ? 0.5 : 1 }}>
                {saving ? "Saving..." : "Confirm"}
              </button>
            </div>
          </div>
        </div>
      )}

      {showNewCard && (
        <div style={{ position: "fixed", inset: 0, background: "rgba(0,0,0,0.85)", zIndex: 200, display: "flex", alignItems: "flex-end", justifyContent: "center" }} onClick={e => { if (e.target === e.currentTarget) setShowNewCard(false) }}>
          <div style={{ background: "#0d0d0d", border: "1px solid #222", borderRadius: "20px 20px 0 0", padding: 24, width: "100%", maxWidth: 440 }}>
            <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: 20 }}>
              <div style={{ fontSize: 16, fontWeight: 800 }}>New Loyalty Member</div>
              <button onClick={() => setShowNewCard(false)} style={{ background: "#111", border: "1px solid #222", borderRadius: 8, width: 32, height: 32, color: "#888", cursor: "pointer", fontSize: 16 }}>×</button>
            </div>
            <div style={{ display: "flex", flexDirection: "column", gap: 12 }}>
              <div>
                <div style={{ fontSize: 11, color: "#555", marginBottom: 4 }}>Full Name *</div>
                <input value={newForm.customer_name} onChange={e => setNewForm(p => ({ ...p, customer_name: e.target.value }))} placeholder="Guest name" style={inp} autoFocus />
              </div>
              <div>
                <div style={{ fontSize: 11, color: "#555", marginBottom: 4 }}>Phone Number *</div>
                <input value={newForm.customer_phone} onChange={e => setNewForm(p => ({ ...p, customer_phone: e.target.value }))} placeholder="+1 (555) 000-0000" type="tel" style={inp} />
              </div>
              <button onClick={createCard} disabled={saving || !newForm.customer_name || !newForm.customer_phone}
                style={{ background: ACCENT, border: "none", borderRadius: 10, padding: "13px 0", color: "#fff", fontSize: 14, fontWeight: 700, cursor: "pointer", marginTop: 4, opacity: (!newForm.customer_name || !newForm.customer_phone) ? 0.5 : 1 }}>
                {saving ? "Creating..." : "Create Card"}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  )
}
