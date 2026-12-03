"use client"

import { useEffect, useState } from "react"
import { supabase } from "@/lib/supabase"
import { Gift, Star, Crown, TrendingUp, Send, Check } from "lucide-react"

const COLOR = "#FF6B00"

interface Customer {
  id: string; name: string; phone: string
  visit_count: number; total_spent: number; last_visit: string
  loyalty_points?: number; loyalty_tier?: string
}

function getTier(visits: number, spent: number): { tier: string; color: string; icon: string; next: string } {
  if (visits >= 20 || spent >= 1000) return { tier:"Platinum", color:"#a8d8ea", icon:"👑", next:"You've reached the top!" }
  if (visits >= 10 || spent >= 500)  return { tier:"Gold",     color:"#f59e0b", icon:"⭐", next:"Reach Platinum at 20 visits or $1,000 spent" }
  if (visits >= 5  || spent >= 200)  return { tier:"Silver",   color:"#9ca3af", icon:"🥈", next:"Reach Gold at 10 visits or $500 spent" }
  return { tier:"Bronze", color:"#cd7f32", icon:"🥉", next:"Reach Silver at 5 visits or $200 spent" }
}

function fmt$(n: number) { return "$" + Number(n||0).toFixed(2) }

export default function LoyaltyPage() {
  const [customers, setCustomers] = useState<Customer[]>([])
  const [tenantId, setTenantId] = useState("")
  const [loading, setLoading] = useState(true)
  const [tab, setTab] = useState<"all"|"platinum"|"gold"|"silver">("all")
  const [sending, setSending] = useState<string|null>(null)
  const [sent, setSent] = useState<Set<string>>(new Set())
  const [search, setSearch] = useState("")

  useEffect(() => {
    supabase.auth.getUser().then(async ({ data }) => {
      if (!data.user) return
      const { data: prof } = await supabase.from("profiles").select("tenant_id").eq("id", data.user.id).single()
      if (!prof?.tenant_id) { setLoading(false); return }
      setTenantId(prof.tenant_id)
      const { data: rows } = await supabase.from("indiabazar_customers").select("id, name, phone, visit_count, total_spent, last_visit").eq("tenant_id", prof.tenant_id).order("visit_count", { ascending: false }).limit(300)
      setCustomers(rows ?? [])
      setLoading(false)
    })
  }, [])

  async function sendReward(c: Customer) {
    if (!c.phone) return alert("No phone number for this customer")
    setSending(c.id)
    const { tier } = getTier(c.visit_count, Number(c.total_spent))
    const msg = `Hi ${c.name.split(" ")[0]}! 🎉 You're a ${tier} member with ${c.visit_count} visit${c.visit_count!==1?"s":""}! Thank you for your loyalty — you've earned a special reward. Call us to redeem!`
    await fetch("/api/send-review-sms", { method:"POST", headers:{"Content-Type":"application/json"}, body: JSON.stringify({ phone: c.phone, customerName: c.name, tenantId, customMessage: msg }) })
    setSent(prev => new Set([...prev, c.id]))
    setSending(null)
  }

  const allWithTiers = customers.map(c => ({ ...c, ...getTier(c.visit_count, Number(c.total_spent)) }))
  const shown = (tab === "all" ? allWithTiers : allWithTiers.filter(c => c.tier.toLowerCase() === tab)).filter(c => !search || c.name.toLowerCase().includes(search.toLowerCase()))

  const platinum = allWithTiers.filter(c => c.tier === "Platinum").length
  const gold = allWithTiers.filter(c => c.tier === "Gold").length
  const silver = allWithTiers.filter(c => c.tier === "Silver").length
  const totalVisits = customers.reduce((s,c) => s + (c.visit_count||0), 0)

  return (
    <div style={{ padding:"24px 20px", maxWidth:900, margin:"0 auto", fontFamily:"system-ui,sans-serif" }}>
      <div style={{ marginBottom:24 }}>
        <h2 style={{ fontSize:20, fontWeight:800, margin:0, color:"#fff" }}>Loyalty Program</h2>
        <p style={{ fontSize:13, color:"#555", margin:"4px 0 0" }}>Reward your best customers and build lasting relationships</p>
      </div>

      {/* Summary */}
      <div style={{ display:"flex", gap:10, marginBottom:20, flexWrap:"wrap" }}>
        {[
          { label:"Platinum Members", count:platinum, color:"#a8d8ea", icon:"👑" },
          { label:"Gold Members",     count:gold,     color:"#f59e0b", icon:"⭐" },
          { label:"Silver Members",   count:silver,   color:"#9ca3af", icon:"🥈" },
          { label:"Total Visits",     count:totalVisits, color:COLOR,   icon:"🎯" },
        ].map(({ label, count, color, icon }) => (
          <div key={label} style={{ flex:1, minWidth:120, background:"#0a0a0a", border:"1px solid #111", borderRadius:14, padding:"14px 16px" }}>
            <div style={{ fontSize:18, marginBottom:4 }}>{icon}</div>
            <div style={{ fontSize:22, fontWeight:900, color:"#fff" }}>{count}</div>
            <div style={{ fontSize:11, color:"#555" }}>{label}</div>
          </div>
        ))}
      </div>

      {/* Search + Tabs */}
      <div style={{ display:"flex", gap:8, marginBottom:14, flexWrap:"wrap" }}>
        <input value={search} onChange={e => setSearch(e.target.value)} placeholder="Search customers..." style={{ flex:1, minWidth:160, background:"#0a0a0a", border:"1px solid #111", borderRadius:9, padding:"8px 12px", color:"#fff", fontSize:13 }} />
        {(["all","platinum","gold","silver"] as const).map(t => (
          <button key={t} onClick={() => setTab(t)} style={{ fontSize:11, fontWeight:600, padding:"5px 10px", borderRadius:8, border:"1px solid", borderColor: tab===t ? COLOR : "#1a1a1a", background: tab===t ? COLOR+"18" : "#0a0a0a", color: tab===t ? COLOR : "#555", cursor:"pointer", textTransform:"capitalize" }}>{t}</button>
        ))}
      </div>

      {loading ? (
        <div style={{ textAlign:"center", padding:"60px 0", color:"#555" }}>Loading...</div>
      ) : shown.length === 0 ? (
        <div style={{ textAlign:"center", padding:"60px 0" }}>
          <Gift size={32} style={{ display:"block", margin:"0 auto 12px", opacity:0.15 }} />
          <p style={{ fontSize:14, color:"#555" }}>No customers found. Start booking appointments to build loyalty.</p>
        </div>
      ) : (
        <div style={{ display:"flex", flexDirection:"column", gap:8 }}>
          {shown.map(c => (
            <div key={c.id} style={{ background:"#0a0a0a", border:"1px solid #111", borderRadius:12, padding:"14px 16px", display:"flex", alignItems:"center", gap:14 }}>
              <div style={{ width:40, height:40, borderRadius:10, background:c.color+"15", display:"flex", alignItems:"center", justifyContent:"center", flexShrink:0, fontSize:18 }}>
                {c.icon}
              </div>
              <div style={{ flex:1, minWidth:0 }}>
                <div style={{ display:"flex", alignItems:"center", gap:8 }}>
                  <span style={{ fontSize:14, fontWeight:700 }}>{c.name}</span>
                  <span style={{ fontSize:10, fontWeight:700, color:c.color, background:c.color+"15", borderRadius:5, padding:"2px 7px" }}>{c.tier}</span>
                </div>
                <div style={{ fontSize:11, color:"#555", marginTop:2, display:"flex", gap:12 }}>
                  <span>{c.visit_count} visits</span>
                  <span>{fmt$(Number(c.total_spent))}</span>
                  {c.last_visit && <span>Last: {new Date(c.last_visit+"T12:00:00").toLocaleDateString("en-US",{month:"short",day:"numeric"})}</span>}
                </div>
                <div style={{ fontSize:10, color:"#444", marginTop:3 }}>{c.next}</div>
              </div>
              {sent.has(c.id) ? (
                <span style={{ fontSize:11, color:"#50c8a0", display:"flex", alignItems:"center", gap:4 }}><Check size={11} /> Sent</span>
              ) : (
                <button onClick={() => sendReward(c)} disabled={sending===c.id || !c.phone} style={{ fontSize:11, fontWeight:600, color:"#fff", background:sending===c.id?"#333":COLOR, border:"none", borderRadius:8, padding:"7px 13px", cursor:c.phone?"pointer":"not-allowed", display:"flex", alignItems:"center", gap:4 }}>
                  <Send size={10} /> {sending===c.id ? "..." : "Reward"}
                </button>
              )}
            </div>
          ))}
        </div>
      )}
    </div>
  )
}
