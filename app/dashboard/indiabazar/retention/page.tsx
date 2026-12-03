"use client"

import { useEffect, useState } from "react"
import { supabase } from "@/lib/supabase"
import { Heart, Send, Check, AlertTriangle, Star, UserCheck } from "lucide-react"

const COLOR = "#FF6B00"

interface Customer {
  id: string
  name: string
  phone: string
  visit_count: number
  total_spent: number
  last_visit: string
  daysAgo: number
}

type RiskLevel = "vip" | "at-risk" | "new" | "regular"

function getRisk(c: Customer): RiskLevel {
  if (c.visit_count >= 5) return "vip"
  if (c.visit_count === 0 && !c.last_visit) return "new"
  if (c.daysAgo > 60) return "at-risk"
  if (c.visit_count >= 3) return "vip"
  return "regular"
}

function fmt$(n: number) { return "$" + Number(n||0).toFixed(2) }

export default function RetentionPage() {
  const [customers, setCustomers] = useState<Customer[]>([])
  const [tenantId, setTenantId] = useState("")
  const [loading, setLoading] = useState(true)
  const [tab, setTab] = useState<"at-risk"|"vip"|"all">("at-risk")
  const [sending, setSending] = useState<string|null>(null)
  const [sent, setSent] = useState<Set<string>>(new Set())
  const [error, setError] = useState("")

  useEffect(() => {
    supabase.auth.getUser().then(async ({ data }) => {
      if (!data.user) return
      const { data: prof } = await supabase.from("profiles").select("tenant_id").eq("id", data.user.id).single()
      if (!prof?.tenant_id) { setLoading(false); return }
      setTenantId(prof.tenant_id)
      const { data: rows } = await supabase
        .from("indiabazar_customers")
        .select("id, name, phone, visit_count, total_spent, last_visit")
        .eq("tenant_id", prof.tenant_id)
        .order("last_visit", { ascending: true, nullsFirst: false })
        .limit(200)
      const today = new Date()
      setCustomers((rows ?? []).map(c => ({
        ...c,
        daysAgo: c.last_visit ? Math.floor((today.getTime() - new Date(c.last_visit + "T12:00:00").getTime()) / 86400000) : 999
      })))
      setLoading(false)
    })
  }, [])

  async function winBack(c: Customer) {
    if (!c.phone) return alert("No phone number on file")
    setSending(c.id)
    const msg = c.daysAgo > 60
      ? `Hi ${c.name.split(" ")[0]}, we miss you! It's been a while — we'd love to see you again. Reply to book or call us directly.`
      : `Hi ${c.name.split(" ")[0]}, thanks for being a loyal customer! Book again anytime. Reply or call us.`
    const res = await fetch("/api/send-review-sms", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ phone: c.phone, customerName: c.name, tenantId, customMessage: msg }),
    })
    if (res.ok) setSent(prev => new Set([...prev, c.id]))
    else setError("Failed to send SMS")
    setSending(null)
  }

  const atRisk = customers.filter(c => c.daysAgo > 45)
  const vip = customers.filter(c => c.visit_count >= 3 || (c.total_spent && Number(c.total_spent) > 200))
  const shown = tab === "at-risk" ? atRisk : tab === "vip" ? vip : customers

  const RISK_COLOR: Record<RiskLevel, string> = { vip: "#f59e0b", "at-risk": "#e05555", new: "#50c8a0", regular: "#555" }
  const RISK_LABEL: Record<RiskLevel, string> = { vip: "VIP", "at-risk": "At Risk", new: "New", regular: "Regular" }

  return (
    <div style={{ padding:"24px 20px", maxWidth:900, margin:"0 auto", fontFamily:"system-ui,sans-serif" }}>
      <div style={{ marginBottom:24 }}>
        <h2 style={{ fontSize:20, fontWeight:800, margin:0, color:"#fff" }}>Customer Retention</h2>
        <p style={{ fontSize:13, color:"#555", margin:"4px 0 0" }}>Re-engage at-risk customers and reward VIPs</p>
      </div>

      {/* Summary cards */}
      <div style={{ display:"flex", gap:10, marginBottom:20, flexWrap:"wrap" }}>
        {[
          { label:"At Risk (45+ days)", count:atRisk.length, icon:AlertTriangle, color:"#e05555" },
          { label:"VIP Customers", count:vip.length, icon:Star, color:"#f59e0b" },
          { label:"Total Customers", count:customers.length, icon:UserCheck, color:COLOR },
        ].map(({ label, count, icon:Icon, color }) => (
          <div key={label} style={{ flex:1, minWidth:150, background:"#0a0a0a", border:"1px solid #111", borderRadius:14, padding:"16px 18px", display:"flex", alignItems:"center", gap:12 }}>
            <div style={{ width:36, height:36, borderRadius:10, background:color+"18", display:"flex", alignItems:"center", justifyContent:"center" }}>
              <Icon size={16} color={color} />
            </div>
            <div>
              <div style={{ fontSize:22, fontWeight:900, color:"#fff" }}>{count}</div>
              <div style={{ fontSize:11, color:"#555" }}>{label}</div>
            </div>
          </div>
        ))}
      </div>

      {/* Tabs */}
      <div style={{ display:"flex", gap:6, marginBottom:16, borderBottom:"1px solid #111", paddingBottom:0 }}>
        {([["at-risk","At Risk (" + atRisk.length + ")"],["vip","VIP (" + vip.length + ")"],["all","All (" + customers.length + ")"]] as [typeof tab, string][]).map(([key, label]) => (
          <button key={key} onClick={() => setTab(key)} style={{ background:"none", border:"none", padding:"10px 14px", fontSize:13, fontWeight: tab===key ? 700 : 500, color: tab===key ? COLOR : "#555", cursor:"pointer", borderBottom: tab===key ? "2px solid "+COLOR : "2px solid transparent", marginBottom:-1 }}>
            {label}
          </button>
        ))}
      </div>

      {error && <p style={{ fontSize:12, color:"#e05555", marginBottom:12 }}>{error}</p>}

      {loading ? (
        <div style={{ textAlign:"center", padding:"60px 0", color:"#555", fontSize:14 }}>Loading...</div>
      ) : shown.length === 0 ? (
        <div style={{ textAlign:"center", padding:"60px 0" }}>
          <Heart size={32} style={{ display:"block", margin:"0 auto 12px", opacity:0.15 }} />
          <p style={{ fontSize:14, color:"#555" }}>{tab === "at-risk" ? "No at-risk customers right now!" : tab === "vip" ? "No VIP customers yet." : "No customers found."}</p>
        </div>
      ) : (
        <div style={{ display:"flex", flexDirection:"column", gap:8 }}>
          {shown.map(c => {
            const risk = getRisk(c)
            return (
              <div key={c.id} style={{ background:"#0a0a0a", border:"1px solid #111", borderRadius:12, padding:"14px 16px", display:"flex", alignItems:"center", gap:14 }}>
                <div style={{ width:38, height:38, borderRadius:10, background:RISK_COLOR[risk]+"15", display:"flex", alignItems:"center", justifyContent:"center", flexShrink:0, fontSize:15, fontWeight:800, color:RISK_COLOR[risk] }}>
                  {c.name.charAt(0).toUpperCase()}
                </div>
                <div style={{ flex:1, minWidth:0 }}>
                  <div style={{ display:"flex", alignItems:"center", gap:8 }}>
                    <span style={{ fontSize:14, fontWeight:700 }}>{c.name}</span>
                    <span style={{ fontSize:10, color:RISK_COLOR[risk], background:RISK_COLOR[risk]+"15", borderRadius:5, padding:"2px 7px", fontWeight:600 }}>{RISK_LABEL[risk]}</span>
                  </div>
                  <div style={{ fontSize:12, color:"#555", marginTop:2, display:"flex", gap:12 }}>
                    <span>{c.visit_count} visit{c.visit_count !== 1 ? "s" : ""}</span>
                    <span>Spent {fmt$(Number(c.total_spent))}</span>
                    {c.last_visit && <span>Last: {c.daysAgo === 999 ? "never" : c.daysAgo + " days ago"}</span>}
                  </div>
                </div>
                {sent.has(c.id) ? (
                  <span style={{ fontSize:11, color:"#50c8a0", display:"flex", alignItems:"center", gap:4 }}><Check size={11} /> Sent</span>
                ) : (
                  <button onClick={() => winBack(c)} disabled={sending === c.id || !c.phone} style={{ display:"flex", alignItems:"center", gap:4, fontSize:11, fontWeight:600, color:"#fff", background:sending===c.id?"#333":COLOR, border:"none", borderRadius:8, padding:"7px 13px", cursor:c.phone?"pointer":"not-allowed", opacity:sending===c.id?0.6:1 }}>
                    <Send size={10} /> {sending===c.id ? "Sending..." : "Win Back"}
                  </button>
                )}
              </div>
            )
          })}
        </div>
      )}
    </div>
  )
}
