"use client"

import { useEffect, useState } from "react"
import { supabase } from "@/lib/supabase"
import { Package, AlertTriangle } from "lucide-react"
import type { DashConfig } from "../layout"

export default function UniversalInventory() {
  const [items, setItems] = useState<any[]>([])
  const [config, setConfig] = useState<DashConfig | null>(null)
  const [loading, setLoading] = useState(true)

  useEffect(() => {
    supabase.auth.getUser().then(async ({ data }) => {
      if (!data.user) return
      const { data: profile } = await supabase.from("profiles").select("tenant_id").eq("id", data.user.id).single()
      if (!profile?.tenant_id) { setLoading(false); return }
      const [{ data: rows }, { data: settings }] = await Promise.all([
        supabase.from("inventory").select("*").eq("tenant_id", profile.tenant_id).order("name"),
        supabase.from("tenant_settings").select("dashboard_config").eq("tenant_id", profile.tenant_id).single(),
      ])
      setItems(rows ?? [])
      setConfig(settings?.dashboard_config as DashConfig)
      setLoading(false)
    })
  }, [])

  const label = config?.terminology?.inventory ?? "Inventory"
  const color = config?.color ?? "#6366f1"
  const lowStock = items.filter(i => (i.quantity ?? 0) < 5)
  if (loading) return <div style={{ padding: 40, color: "#555", fontSize: 14, textAlign: "center" }}>Loading...</div>

  return (
    <div style={{ padding: "24px 20px", maxWidth: 860, margin: "0 auto" }}>
      <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: 20 }}>
        <h2 style={{ fontSize: 20, fontWeight: 800, margin: 0 }}>{label}</h2>
        <div style={{ display: "flex", gap: 12 }}>
          <div style={{ textAlign: "right" }}>
            <div style={{ fontSize: 20, fontWeight: 900, color }}>{items.length}</div>
            <div style={{ fontSize: 11, color: "#333" }}>items</div>
          </div>
          <div style={{ textAlign: "right" }}>
            <div style={{ fontSize: 20, fontWeight: 900, color: "#e05555" }}>{lowStock.length}</div>
            <div style={{ fontSize: 11, color: "#333" }}>low stock</div>
          </div>
        </div>
      </div>

      {/* Low stock alerts */}
      {lowStock.length > 0 && (
        <div style={{ background: "#e0555510", border: "1px solid #e0555530", borderRadius: 12, padding: "12px 16px", marginBottom: 16 }}>
          <div style={{ display: "flex", alignItems: "center", gap: 8, marginBottom: 8 }}>
            <AlertTriangle size={14} color="#e05555" />
            <span style={{ fontSize: 13, fontWeight: 700, color: "#e05555" }}>Low Stock Alerts</span>
          </div>
          {lowStock.map(i => (
            <div key={i.id} style={{ display: "flex", justifyContent: "space-between", fontSize: 12, color: "#888", marginBottom: 4 }}>
              <span>{i.name}</span>
              <span style={{ color: "#e05555", fontWeight: 700 }}>{i.quantity ?? 0} remaining</span>
            </div>
          ))}
        </div>
      )}

      {items.length === 0 ? (
        <div style={{ textAlign: "center", padding: "80px 0", color: "#333" }}>
          <Package size={36} style={{ marginBottom: 16, opacity: 0.2 }} />
          <p style={{ fontSize: 15, fontWeight: 600, color: "#444", marginBottom: 6 }}>No {label.toLowerCase()} added yet</p>
          <p style={{ fontSize: 13 }}>Add your first item to start tracking stock</p>
        </div>
      ) : (
        <div style={{ display: "flex", flexDirection: "column", gap: 6 }}>
          {items.map(item => {
            const qty = item.quantity ?? 0
            const isLow = qty < 5
            return (
              <div key={item.id} style={{ background: "#080808", border: `1px solid ${isLow ? "#e0555525" : "#111"}`, borderRadius: 12, padding: "14px 16px", display: "flex", justifyContent: "space-between", alignItems: "center" }}>
                <div>
                  <div style={{ fontSize: 14, fontWeight: 700 }}>{item.name}</div>
                  {item.category && <div style={{ fontSize: 12, color: "#444", marginTop: 2 }}>{item.category}</div>}
                  {item.unit && <div style={{ fontSize: 12, color: "#333", marginTop: 1 }}>Unit: {item.unit}</div>}
                </div>
                <div style={{ textAlign: "right" }}>
                  <div style={{ fontSize: 24, fontWeight: 900, color: isLow ? "#e05555" : "#50c8a0" }}>{qty}</div>
                  <div style={{ fontSize: 10, color: "#333" }}>in stock</div>
                  {isLow && <div style={{ fontSize: 10, color: "#e05555", fontWeight: 700, marginTop: 2 }}>LOW</div>}
                </div>
              </div>
            )
          })}
        </div>
      )}
    </div>
  )
}
