"use client"
// Shared across dashboards (restaurant, generated business systems). Accent and goals are per business.
/* eslint-disable @typescript-eslint/no-explicit-any, react-hooks/exhaustive-deps -- moved as-is from the restaurant marketing page */
import React, { useEffect, useState } from "react"
import { supabase } from "@/lib/supabase"

export const RESTAURANT_AD_GOALS = [
  { value: "more orders", label: "More Orders" }, { value: "more reservations", label: "More Reservations" },
  { value: "brand awareness", label: "Brand Awareness" }, { value: "promote a dish", label: "Promote a Dish" },
]
export const SERVICE_AD_GOALS = [
  { value: "more bookings", label: "More Bookings" }, { value: "more calls", label: "More Calls" },
  { value: "brand awareness", label: "Brand Awareness" }, { value: "promote a service", label: "Promote a Service" },
]

export default function SpendAnalyzer({ tenantId, accent, goals = RESTAURANT_AD_GOALS }: { tenantId: string; accent: string; goals?: { value: string; label: string }[] }) {
  const ACCENT = accent
  const [campaigns, setCampaigns] = useState<any[]>([])
  const [loading, setLoading] = useState(true)
  const [showForm, setShowForm] = useState(false)
  const [saving, setSaving] = useState(false)
  const [form, setForm] = useState({ campaign_name: "", platform: "instagram", budget: "", spent: "", start_date: "", end_date: "", goal: goals[0]?.value ?? "brand awareness", impressions: "", clicks: "", new_customers: "" })

  useEffect(() => { load() }, [tenantId])

  async function load() {
    setLoading(true)
    const { data } = await supabase.from("ad_campaigns").select("*").eq("tenant_id", tenantId).order("created_at", { ascending: false })
    setCampaigns(data ?? [])
    setLoading(false)
  }

  async function save() {
    if (!form.campaign_name) return
    setSaving(true)
    await supabase.from("ad_campaigns").insert({
      tenant_id: tenantId,
      campaign_name: form.campaign_name,
      platform: form.platform,
      budget: parseFloat(form.budget) || 0,
      spent: parseFloat(form.spent) || 0,
      start_date: form.start_date || null,
      end_date: form.end_date || null,
      goal: form.goal,
      impressions: parseInt(form.impressions) || 0,
      clicks: parseInt(form.clicks) || 0,
      new_customers: parseInt(form.new_customers) || 0,
      status: "active",
    })
    setForm({ campaign_name: "", platform: "instagram", budget: "", spent: "", start_date: "", end_date: "", goal: goals[0]?.value ?? "brand awareness", impressions: "", clicks: "", new_customers: "" })
    setShowForm(false)
    await load()
    setSaving(false)
  }

  async function deleteCampaign(id: string) {
    await supabase.from("ad_campaigns").delete().eq("id", id)
    setCampaigns(p => p.filter(c => c.id !== id))
  }

  const totalSpent = campaigns.reduce((s, c) => s + (c.spent || 0), 0)
  const totalImpressions = campaigns.reduce((s, c) => s + (c.impressions || 0), 0)
  const totalClicks = campaigns.reduce((s, c) => s + (c.clicks || 0), 0)
  const totalNewCustomers = campaigns.reduce((s, c) => s + (c.new_customers || 0), 0)
  const avgCPC = totalClicks > 0 ? (totalSpent / totalClicks).toFixed(2) : "—"
  const avgCPA = totalNewCustomers > 0 ? (totalSpent / totalNewCustomers).toFixed(2) : "—"

  const inputStyle = { width: "100%", background: "var(--c-surface)", border: "1px solid var(--c-border)", borderRadius: 10, padding: "10px 14px", color: "var(--c-text)", fontSize: 13, outline: "none", boxSizing: "border-box" as const }
  const labelStyle = { fontSize: 11, fontWeight: 700, color: "var(--c-dim)", textTransform: "uppercase" as const, letterSpacing: 0.5, marginBottom: 6, display: "block" }
  const platformColor: Record<string, string> = { instagram: "#e1306c", facebook: "#1877f2", tiktok: "#69c9d0", google: "#4285f4" }

  if (loading) return <div style={{ padding: "32px 0", textAlign: "center", color: "var(--c-dim)", fontSize: 13 }}>Loading...</div>

  return (
    <div>
      <div style={{ display: "flex", justifyContent: "space-between", alignItems: "flex-start", marginBottom: 20 }}>
        <div>
          <div style={{ fontSize: 15, fontWeight: 800, color: "var(--c-text)", marginBottom: 4 }}>Spend Analyzer</div>
          <div style={{ fontSize: 12, color: "var(--c-dim)" }}>Track ad spend, ROI, and performance across platforms</div>
        </div>
        <button onClick={() => setShowForm(!showForm)} style={{ background: ACCENT, border: "none", borderRadius: 10, padding: "10px 18px", color: "#fff", fontSize: 13, fontWeight: 700, cursor: "pointer" }}>
          + Add Campaign
        </button>
      </div>

      {/* Summary stats */}
      <div style={{ display: "grid", gridTemplateColumns: "repeat(4, 1fr)", gap: 10, marginBottom: 24 }}>
        {[
          { label: "Total Spent", value: `$${totalSpent.toFixed(0)}`, color: ACCENT },
          { label: "Impressions", value: totalImpressions > 1000 ? `${(totalImpressions/1000).toFixed(1)}k` : String(totalImpressions), color: "#4a9edd" },
          { label: "Cost / Click", value: `$${avgCPC}`, color: "#f59e0b" },
          { label: "Cost / Customer", value: `$${avgCPA}`, color: "#50c8a0" },
        ].map(s => (
          <div key={s.label} style={{ background: "var(--c-surface)", border: "1px solid var(--c-subtle)", borderRadius: 14, padding: "14px 12px", textAlign: "center" }}>
            <div style={{ fontSize: 20, fontWeight: 900, color: s.color, marginBottom: 4 }}>{s.value}</div>
            <div style={{ fontSize: 10, color: "var(--c-dim)", fontWeight: 600, textTransform: "uppercase", letterSpacing: 0.4 }}>{s.label}</div>
          </div>
        ))}
      </div>

      {/* Add campaign form */}
      {showForm && (
        <div style={{ background: "var(--c-surface)", border: "1px solid var(--c-border)", borderRadius: 16, padding: 20, marginBottom: 24 }}>
          <div style={{ fontSize: 13, fontWeight: 700, color: "var(--c-text)", marginBottom: 16 }}>New Campaign</div>
          <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 12, marginBottom: 12 }}>
            <div style={{ gridColumn: "1 / -1" }}>
              <label style={labelStyle}>Campaign Name</label>
              <input value={form.campaign_name} onChange={e => setForm(f => ({ ...f, campaign_name: e.target.value }))} placeholder="e.g. Weekend Biryani Special" style={inputStyle} />
            </div>
            <div>
              <label style={labelStyle}>Platform</label>
              <select value={form.platform} onChange={e => setForm(f => ({ ...f, platform: e.target.value }))} style={inputStyle}>
                <option value="instagram">Instagram</option>
                <option value="facebook">Facebook</option>
                <option value="tiktok">TikTok</option>
                <option value="google">Google</option>
              </select>
            </div>
            <div>
              <label style={labelStyle}>Goal</label>
              <select value={form.goal} onChange={e => setForm(f => ({ ...f, goal: e.target.value }))} style={inputStyle}>
                {goals.map((g) => <option key={g.value} value={g.value}>{g.label}</option>)}
              </select>
            </div>
            <div>
              <label style={labelStyle}>Budget ($)</label>
              <input type="number" value={form.budget} onChange={e => setForm(f => ({ ...f, budget: e.target.value }))} placeholder="100" style={inputStyle} />
            </div>
            <div>
              <label style={labelStyle}>Spent ($)</label>
              <input type="number" value={form.spent} onChange={e => setForm(f => ({ ...f, spent: e.target.value }))} placeholder="0" style={inputStyle} />
            </div>
            <div>
              <label style={labelStyle}>Start Date</label>
              <input type="date" value={form.start_date} onChange={e => setForm(f => ({ ...f, start_date: e.target.value }))} style={inputStyle} />
            </div>
            <div>
              <label style={labelStyle}>End Date</label>
              <input type="date" value={form.end_date} onChange={e => setForm(f => ({ ...f, end_date: e.target.value }))} style={inputStyle} />
            </div>
            <div>
              <label style={labelStyle}>Impressions</label>
              <input type="number" value={form.impressions} onChange={e => setForm(f => ({ ...f, impressions: e.target.value }))} placeholder="0" style={inputStyle} />
            </div>
            <div>
              <label style={labelStyle}>Clicks</label>
              <input type="number" value={form.clicks} onChange={e => setForm(f => ({ ...f, clicks: e.target.value }))} placeholder="0" style={inputStyle} />
            </div>
            <div>
              <label style={labelStyle}>New Customers</label>
              <input type="number" value={form.new_customers} onChange={e => setForm(f => ({ ...f, new_customers: e.target.value }))} placeholder="0" style={inputStyle} />
            </div>
          </div>
          <div style={{ display: "flex", gap: 10 }}>
            <button onClick={save} disabled={saving} style={{ flex: 1, background: ACCENT, border: "none", borderRadius: 10, padding: "12px 0", color: "#fff", fontSize: 13, fontWeight: 700, cursor: "pointer" }}>
              {saving ? "Saving..." : "Save Campaign"}
            </button>
            <button onClick={() => setShowForm(false)} style={{ background: "transparent", border: "1px solid var(--c-border)", borderRadius: 10, padding: "12px 20px", color: "var(--c-dim)", fontSize: 13, cursor: "pointer" }}>
              Cancel
            </button>
          </div>
        </div>
      )}

      {/* Campaign list */}
      {campaigns.length === 0 ? (
        <div style={{ padding: "40px 0", textAlign: "center", color: "var(--c-faint)", fontSize: 13 }}>No campaigns yet — add your first one above</div>
      ) : (
        <div style={{ display: "flex", flexDirection: "column", gap: 10 }}>
          {campaigns.map(c => {
            const cpc = c.clicks > 0 ? (c.spent / c.clicks).toFixed(2) : "—"
            const cpa = c.new_customers > 0 ? (c.spent / c.new_customers).toFixed(2) : "—"
            const pct = c.budget > 0 ? Math.min(100, Math.round((c.spent / c.budget) * 100)) : 0
            const pc = platformColor[c.platform] ?? "#888"
            return (
              <div key={c.id} style={{ background: "var(--c-surface)", border: "1px solid var(--c-subtle)", borderRadius: 14, padding: 16 }}>
                <div style={{ display: "flex", justifyContent: "space-between", alignItems: "flex-start", marginBottom: 12 }}>
                  <div>
                    <div style={{ fontSize: 14, fontWeight: 800, color: "var(--c-text)", marginBottom: 4 }}>{c.campaign_name}</div>
                    <div style={{ display: "flex", gap: 8, alignItems: "center" }}>
                      <span style={{ fontSize: 11, color: pc, fontWeight: 700, textTransform: "capitalize" }}>{c.platform}</span>
                      <span style={{ fontSize: 11, color: "var(--c-faint)" }}>·</span>
                      <span style={{ fontSize: 11, color: "var(--c-dim)" }}>{c.goal}</span>
                      {c.start_date && <span style={{ fontSize: 11, color: "var(--c-faint)" }}>· {c.start_date}{c.end_date ? ` → ${c.end_date}` : ""}</span>}
                    </div>
                  </div>
                  <button onClick={() => deleteCampaign(c.id)} style={{ background: "transparent", border: "none", color: "var(--c-faint)", fontSize: 18, cursor: "pointer", lineHeight: 1 }}>×</button>
                </div>

                {/* Budget progress bar */}
                <div style={{ marginBottom: 12 }}>
                  <div style={{ display: "flex", justifyContent: "space-between", marginBottom: 6 }}>
                    <span style={{ fontSize: 11, color: "var(--c-dim)" }}>Spent ${c.spent} of ${c.budget}</span>
                    <span style={{ fontSize: 11, color: pct >= 90 ? "#f87171" : "var(--c-dim)" }}>{pct}%</span>
                  </div>
                  <div style={{ height: 4, background: "var(--c-subtle)", borderRadius: 4 }}>
                    <div style={{ height: "100%", width: `${pct}%`, background: pct >= 90 ? "#f87171" : ACCENT, borderRadius: 4 }} />
                  </div>
                </div>

                <div style={{ display: "grid", gridTemplateColumns: "repeat(4,1fr)", gap: 8 }}>
                  {[
                    { label: "Impressions", value: c.impressions > 1000 ? `${(c.impressions/1000).toFixed(1)}k` : c.impressions },
                    { label: "Clicks", value: c.clicks },
                    { label: "Cost/Click", value: `$${cpc}` },
                    { label: "Cost/Customer", value: `$${cpa}` },
                  ].map(s => (
                    <div key={s.label} style={{ background: "var(--c-raised)", borderRadius: 8, padding: "8px 10px", textAlign: "center" }}>
                      <div style={{ fontSize: 13, fontWeight: 800, color: "var(--c-text)" }}>{s.value}</div>
                      <div style={{ fontSize: 9, color: "var(--c-faint)", textTransform: "uppercase", fontWeight: 600 }}>{s.label}</div>
                    </div>
                  ))}
                </div>
              </div>
            )
          })}
        </div>
      )}
    </div>
  )
}

//  REFERRAL PROGRAM 
