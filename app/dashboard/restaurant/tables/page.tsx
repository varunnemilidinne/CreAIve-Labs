"use client"

import { useEffect, useRef, useState } from "react"
import { supabase } from "@/lib/supabase"
import { Plus, Edit2, Trash2, Clock, Users, LayoutGrid, Move, Gift, Star } from "lucide-react"

const ACCENT = "#e05555"

type TableStatus = "available" | "occupied" | "cleaning" | "reserved"

interface RestaurantTable {
  id: string; tenant_id: string; table_number: string
  seats: number; section: string; status: TableStatus
  occupied_since: string | null; party_size: number | null
  customer_name: string | null; reservation_id: string | null; notes: string | null
  x_pos: number | null; y_pos: number | null; shape: string | null
}

const STATUS_CONFIG: Record<TableStatus, { label: string; color: string; bg: string; border: string }> = {
  available: { label: "Available", color: "#50c8a0", bg: "#50c8a015", border: "#50c8a040" },
  occupied:  { label: "Occupied",  color: "#e05555", bg: "#e0555515", border: "#e0555540" },
  cleaning:  { label: "Cleaning",  color: "#e07030", bg: "#e0703015", border: "#e0703040" },
  reserved:  { label: "Reserved",  color: "#4a9edd", bg: "#4a9edd15", border: "#4a9edd40" },
}

const SECTIONS = ["Main", "Patio", "Bar", "Private", "Window"]
const inp: React.CSSProperties = {
  width: "100%", background: "var(--c-raised)", border: "1px solid var(--c-border)", borderRadius: 6,
  padding: "8px 10px", color: "var(--c-text)", fontSize: 13, outline: "none", boxSizing: "border-box",
}

function elapsed(since: string) {
  const mins = Math.round((Date.now() - new Date(since).getTime()) / 60000)
  if (mins < 60) return `${mins}m`
  return `${Math.floor(mins / 60)}h ${mins % 60}m`
}

function tableSize(seats: number) {
  if (seats <= 2) return 70
  if (seats <= 4) return 82
  if (seats <= 6) return 96
  return 112
}

function defaultPos(index: number, canvasW: number) {
  const cols = Math.max(1, Math.floor((canvasW - 60) / 130))
  const col = index % cols
  const row = Math.floor(index / cols)
  return { x: 60 + col * 130, y: 60 + row * 130 }
}

export default function TablesPage() {
  const [tables, setTables] = useState<RestaurantTable[]>([])
  const [loading, setLoading] = useState(true)
  const [tenantId, setTenantId] = useState("")
  const [notifyBanner, setNotifyBanner] = useState<{ text: string; type: "success" | "warn" | "error" } | null>(null)
  const [sectionFilter, setSectionFilter] = useState("All")
  const [floorPlan, setFloorPlan] = useState(false)

  // Drag state
  const canvasRef = useRef<HTMLDivElement>(null)
  const dragRef = useRef<{ id: string; ox: number; oy: number; startX: number; startY: number } | null>(null)
  const [draggingId, setDraggingId] = useState<string | null>(null)

  // Add/edit modal
  const [showModal, setShowModal] = useState(false)
  const [editing, setEditing] = useState<RestaurantTable | null>(null)
  const [saving, setSaving] = useState(false)
  const [form, setForm] = useState({ table_number: "", seats: "4", section: "Main", shape: "square" })

  // Seat modal
  const [seatModal, setSeatModal] = useState<RestaurantTable | null>(null)
  const [seatForm, setSeatForm] = useState({ party_size: "2", customer_name: "", notes: "" })

  // Reserve modal
  const [reserveModal, setReserveModal] = useState<RestaurantTable | null>(null)
  const [reserveForm, setReserveForm] = useState({ customer_name: "", party_size: "2", time: "", notes: "" })

  // Table ordering
  const [orderModal, setOrderModal] = useState<RestaurantTable | null>(null)
  const [menuItems, setMenuItems] = useState<any[]>([])
  const [orderCart, setOrderCart] = useState<any[]>([])
  const [orderTab, setOrderTab] = useState<"menu" | "tab">("menu")
  const [existingOrderItems, setExistingOrderItems] = useState<any[]>([])
  const [orderCatFilter, setOrderCatFilter] = useState("All")
  const [placingOrder, setPlacingOrder] = useState(false)
  const [qrModal, setQrModal] = useState<RestaurantTable | null>(null)
  const [appUrl, setAppUrl] = useState("")

  // Reservation briefing (server view before seating a reserved table)
  const [briefingTable, setBriefingTable] = useState<RestaurantTable | null>(null)

  // Loyalty enrollment after walk-in seated
  const [loyaltyModal, setLoyaltyModal] = useState<RestaurantTable | null>(null)
  const [loyaltyForm, setLoyaltyForm] = useState({ name: "", phone: "" })
  const [loyaltySaving, setLoyaltySaving] = useState(false)
  const [loyaltyDone, setLoyaltyDone] = useState(false)

  // Waitlist
  const [waitlist, setWaitlist] = useState<{ id: string; customer_phone: string; party_size: number; added_at: string; status: string }[]>([])
  const [addWaitModal, setAddWaitModal] = useState(false)
  const [waitForm, setWaitForm] = useState({ customer_phone: "", party_size: "2" })

  async function loadWaitlist(tid: string) {
    const { data } = await supabase.from("restaurant_waitlist")
      .select("id,customer_phone,party_size,added_at,status")
      .eq("tenant_id", tid).eq("status", "waiting").order("added_at", { ascending: true })
    setWaitlist(data ?? [])
  }

  async function removeFromWaitlist(id: string) {
    await supabase.from("restaurant_waitlist").update({ status: "cancelled" }).eq("id", id)
    setWaitlist(prev => prev.filter(w => w.id !== id))
  }

  async function addToWaitlist() {
    if (!waitForm.customer_phone || !tenantId) return
    setSaving(true)
    const { data } = await supabase.from("restaurant_waitlist").insert({
      tenant_id: tenantId, customer_phone: waitForm.customer_phone,
      party_size: parseInt(waitForm.party_size) || 2, status: "waiting",
      added_at: new Date().toISOString(),
    }).select().single()
    if (data) setWaitlist(prev => [...prev, data])
    setSaving(false); setAddWaitModal(false)
    setWaitForm({ customer_phone: "", party_size: "2" })
  }

  useEffect(() => {
    supabase.auth.getUser().then(async ({ data }) => {
      if (!data.user) return
      const { data: prof } = await supabase.from("profiles").select("tenant_id").eq("id", data.user.id).single()
      if (prof?.tenant_id) {
        setTenantId(prof.tenant_id)
        await loadTables(prof.tenant_id)
        await loadWaitlist(prof.tenant_id)
      }
      setLoading(false)
    })
  }, [])

  useEffect(() => {
    const t = setInterval(() => setTables(prev => [...prev]), 60000)
    return () => clearInterval(t)
  }, [])

  async function loadTables(tid: string) {
    const { data } = await supabase.from("restaurant_tables")
      .select("*").eq("tenant_id", tid).order("section").order("table_number")
    setTables(data ?? [])
  }

  async function saveTable() {
    if (!form.table_number || !tenantId) return
    setSaving(true)
    const payload = {
      tenant_id: tenantId,
      table_number: form.table_number,
      seats: parseInt(form.seats) || 4,
      section: form.section,
      shape: form.shape,
    }
    if (editing) {
      const { data } = await supabase.from("restaurant_tables").update(payload).eq("id", editing.id).select().single()
      if (data) setTables(prev => prev.map(t => t.id === editing.id ? { ...t, ...data } : t))
    } else {
      const { data, error } = await supabase.from("restaurant_tables")
        .insert({ ...payload, status: "available" }).select().single()
      if (error) { alert(error.message); setSaving(false); return }
      if (data) setTables(prev => [...prev, data])
    }
    setSaving(false); setShowModal(false)
  }

  async function deleteTable(id: string) {
    if (!confirm("Remove this table?")) return
    await supabase.from("restaurant_tables").delete().eq("id", id)
    setTables(prev => prev.filter(t => t.id !== id))
  }

  async function setStatus(table: RestaurantTable, status: TableStatus) {
    const update: Partial<RestaurantTable> = { status }
    if (status !== "occupied") {
      update.occupied_since = null; update.party_size = null
      update.customer_name = null; update.reservation_id = null
    }
    await supabase.from("restaurant_tables").update(update).eq("id", table.id)
    setTables(prev => prev.map(t => t.id === table.id ? { ...t, ...update } : t))

    if (status === "available" && tenantId) {
      try {
        const { data: { session } } = await supabase.auth.getSession()
        const res = await fetch("/api/restaurant/notify-waitlist", {
          method: "POST",
          headers: { "Content-Type": "application/json", Authorization: `Bearer ${session?.access_token ?? ""}` },
          body: JSON.stringify({ tenantId, tableNumber: table.table_number, seats: table.seats }),
        })
        const d = await res.json()
        if (d.notified) {
          setNotifyBanner({ text: `Calling ${d.customer_phone} — their table for ${d.party_size} is ready!`, type: "success" })
          loadWaitlist(tenantId)
        } else if (d.error) {
          setNotifyBanner({ text: d.error, type: "error" })
        } else {
          setNotifyBanner({ text: `Waitlist: ${d.message ?? "no one waiting"}`, type: "warn" })
        }
      } catch (e: any) {
        setNotifyBanner({ text: `Network error: ${e.message}`, type: "error" })
      }
    }
  }

  async function seatTable() {
    if (!seatModal) return
    const wasWalkIn = seatModal.status === "available"
    setSaving(true)
    const update = {
      status: "occupied" as TableStatus,
      party_size: parseInt(seatForm.party_size) || 2,
      customer_name: seatForm.customer_name || null,
      notes: seatForm.notes || null,
      occupied_since: new Date().toISOString(),
    }
    await supabase.from("restaurant_tables").update(update).eq("id", seatModal.id)
    setTables(prev => prev.map(t => t.id === seatModal.id ? { ...t, ...update } : t))
    setSaving(false)
    const seated = { ...seatModal, ...update }
    setSeatModal(null)
    // Prompt loyalty enrollment for walk-ins only
    if (wasWalkIn) {
      setLoyaltyForm({ name: seatForm.customer_name || "", phone: "" })
      setLoyaltyDone(false)
      setLoyaltyModal(seated as RestaurantTable)
    }
  }

  async function saveReservation() {
    if (!reserveModal) return
    setSaving(true)
    const timeLabel = reserveForm.time
      ? new Date(`1970-01-01T${reserveForm.time}`).toLocaleTimeString("en-US", { hour: "numeric", minute: "2-digit" })
      : ""
    const notesValue = [timeLabel, reserveForm.notes].filter(Boolean).join(" — ") || null
    const update = {
      status: "reserved" as TableStatus,
      customer_name: reserveForm.customer_name || null,
      party_size: parseInt(reserveForm.party_size) || null,
      notes: notesValue,
    }
    await supabase.from("restaurant_tables").update(update).eq("id", reserveModal.id)
    setTables(prev => prev.map(t => t.id === reserveModal.id ? { ...t, ...update } : t))
    setSaving(false); setReserveModal(null)
  }

  async function openOrderModal(table: RestaurantTable) {
    setOrderModal(table); setOrderCart([]); setOrderTab("menu"); setOrderCatFilter("All")
    setAppUrl(window.location.origin)
    const [menuRes, tabRes] = await Promise.all([
      fetch(`/api/order/menu?tenantId=${tenantId}`).then(r => r.json()),
      fetch(`/api/order/submit?tenantId=${tenantId}&tableNumber=${table.table_number}`).then(r => r.json()),
    ])
    setMenuItems(menuRes.items ?? [])
    setExistingOrderItems(tabRes.items ?? [])
  }

  async function placeServerOrder() {
    if (!orderCart.length || !orderModal) return
    setPlacingOrder(true)
    await fetch("/api/order/submit", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        tenantId, tableNumber: orderModal.table_number, addedBy: "server",
        items: orderCart.map(c => ({ name: c.name, category: c.category, price: c.price, quantity: c.quantity })),
      }),
    })
    const tabRes = await fetch(`/api/order/submit?tenantId=${tenantId}&tableNumber=${orderModal.table_number}`).then(r => r.json())
    setExistingOrderItems(tabRes.items ?? [])
    setOrderCart([])
    setOrderTab("tab")
    setPlacingOrder(false)
  }

  function addToCart(item: any) {
    setOrderCart(prev => {
      const ex = prev.find(c => c.id === item.id)
      if (ex) return prev.map(c => c.id === item.id ? { ...c, quantity: c.quantity + 1 } : c)
      return [...prev, { ...item, quantity: 1 }]
    })
  }

  function removeFromCart(id: string) {
    setOrderCart(prev => prev.map(c => c.id === id ? { ...c, quantity: c.quantity - 1 } : c).filter(c => c.quantity > 0))
  }

  async function enrollLoyalty() {
    if (!loyaltyForm.name || !loyaltyForm.phone || !tenantId) return
    setLoyaltySaving(true)
    const { error } = await supabase.from("loyalty_cards").insert({
      tenant_id: tenantId,
      customer_name: loyaltyForm.name,
      customer_phone: loyaltyForm.phone,
      total_points: 50,
      lifetime_points: 50,
      visit_count: 1,
    })
    if (!error) setLoyaltyDone(true)
    setLoyaltySaving(false)
  }

  //  Drag handlers 
  function onMouseDown(e: React.MouseEvent, table: RestaurantTable) {
    if (!floorPlan) return
    e.preventDefault(); e.stopPropagation()
    const canvas = canvasRef.current
    if (!canvas) return
    const rect = canvas.getBoundingClientRect()
    const size = tableSize(table.seats)
    const cx = table.x_pos ?? defaultPos(tables.indexOf(table), rect.width).x
    const cy = table.y_pos ?? defaultPos(tables.indexOf(table), rect.width).y
    dragRef.current = { id: table.id, ox: e.clientX - rect.left - cx, oy: e.clientY - rect.top - cy, startX: cx, startY: cy }
    setDraggingId(table.id)
  }

  useEffect(() => {
    function onMouseMove(e: MouseEvent) {
      if (!dragRef.current || !canvasRef.current) return
      const rect = canvasRef.current.getBoundingClientRect()
      const { id, ox, oy } = dragRef.current
      const x = Math.max(0, Math.min(rect.width - 120, e.clientX - rect.left - ox))
      const y = Math.max(0, Math.min(rect.height - 120, e.clientY - rect.top - oy))
      setTables(prev => prev.map(t => t.id === id ? { ...t, x_pos: x, y_pos: y } : t))
    }
    async function onMouseUp() {
      if (!dragRef.current) return
      const { id } = dragRef.current
      const table = tables.find(t => t.id === id)
      dragRef.current = null
      setDraggingId(null)
      if (table) {
        await supabase.from("restaurant_tables")
          .update({ x_pos: table.x_pos, y_pos: table.y_pos }).eq("id", id)
      }
    }
    window.addEventListener("mousemove", onMouseMove)
    window.addEventListener("mouseup", onMouseUp)
    return () => { window.removeEventListener("mousemove", onMouseMove); window.removeEventListener("mouseup", onMouseUp) }
  }, [tables])

  // Touch support
  function onTouchStart(e: React.TouchEvent, table: RestaurantTable) {
    if (!floorPlan) return
    const canvas = canvasRef.current
    if (!canvas) return
    const rect = canvas.getBoundingClientRect()
    const touch = e.touches[0]
    const cx = table.x_pos ?? defaultPos(tables.indexOf(table), rect.width).x
    const cy = table.y_pos ?? defaultPos(tables.indexOf(table), rect.width).y
    dragRef.current = { id: table.id, ox: touch.clientX - rect.left - cx, oy: touch.clientY - rect.top - cy, startX: cx, startY: cy }
    setDraggingId(table.id)
  }

  useEffect(() => {
    function onTouchMove(e: TouchEvent) {
      if (!dragRef.current || !canvasRef.current) return
      e.preventDefault()
      const rect = canvasRef.current.getBoundingClientRect()
      const { id, ox, oy } = dragRef.current
      const touch = e.touches[0]
      const x = Math.max(0, Math.min(rect.width - 120, touch.clientX - rect.left - ox))
      const y = Math.max(0, Math.min(rect.height - 120, touch.clientY - rect.top - oy))
      setTables(prev => prev.map(t => t.id === id ? { ...t, x_pos: x, y_pos: y } : t))
    }
    async function onTouchEnd() {
      if (!dragRef.current) return
      const { id } = dragRef.current
      const table = tables.find(t => t.id === id)
      dragRef.current = null
      setDraggingId(null)
      if (table) {
        await supabase.from("restaurant_tables")
          .update({ x_pos: table.x_pos, y_pos: table.y_pos }).eq("id", id)
      }
    }
    window.addEventListener("touchmove", onTouchMove, { passive: false })
    window.addEventListener("touchend", onTouchEnd)
    return () => { window.removeEventListener("touchmove", onTouchMove); window.removeEventListener("touchend", onTouchEnd) }
  }, [tables])

  const sections = ["All", ...Array.from(new Set(tables.map(t => t.section)))]
  const filtered = sectionFilter === "All" ? tables : tables.filter(t => t.section === sectionFilter)

  const stats = {
    available: tables.filter(t => t.status === "available").length,
    occupied: tables.filter(t => t.status === "occupied").length,
    cleaning: tables.filter(t => t.status === "cleaning").length,
    reserved: tables.filter(t => t.status === "reserved").length,
    totalSeats: tables.filter(t => t.status === "occupied").reduce((s, t) => s + (t.party_size ?? 0), 0),
  }

  if (loading) return <div style={{ padding: 40, color: "var(--c-dim)", fontSize: 14 }}>Loading...</div>

  return (
    <div style={{ padding: "24px 20px", maxWidth: 1000, margin: "0 auto" }}>

      {/* Banner */}
      {notifyBanner && (() => {
        const colors = {
          success: { bg: "#50c8a015", border: "#50c8a040", text: "#50c8a0", icon: "" },
          warn:    { bg: "#e0703015", border: "#e0703040", text: "#e07030", icon: "⏳" },
          error:   { bg: "#e0555515", border: "#e0555540", text: "#e05555", icon: "×" },
        }[notifyBanner.type]
        return (
          <div style={{ background: colors.bg, border: `1px solid ${colors.border}`, borderRadius: 10, padding: "12px 16px", marginBottom: 16, display: "flex", alignItems: "center", gap: 10, fontSize: 13, color: colors.text, fontWeight: 600 }}>
            <span style={{ fontSize: 16 }}>{colors.icon}</span>
            <span style={{ flex: 1 }}>{notifyBanner.text}</span>
            <button onClick={() => setNotifyBanner(null)} style={{ background: "none", border: "none", color: colors.text, cursor: "pointer", fontSize: 16, opacity: 0.6, padding: "0 4px" }}>×</button>
          </div>
        )
      })()}

      {/* Header */}
      <div style={{ display: "flex", alignItems: "flex-start", justifyContent: "space-between", marginBottom: 20, flexWrap: "wrap", gap: 12 }}>
        <div>
          <h1 style={{ fontSize: 22, fontWeight: 800, margin: 0 }}>Floor View</h1>
          <p style={{ color: "var(--c-dim)", fontSize: 13, marginTop: 4 }}>Live table status — tap any table to manage it</p>
        </div>
        <div style={{ display: "flex", gap: 8 }}>
          {/* View toggle */}
          <div style={{ display: "flex", background: "var(--c-bg)", border: "1px solid var(--c-subtle)", borderRadius: 8, overflow: "hidden" }}>
            <button onClick={() => setFloorPlan(false)} style={{ padding: "8px 14px", background: !floorPlan ? "var(--c-subtle)" : "transparent", border: "none", color: !floorPlan ? "var(--c-text)" : "var(--c-dim)", fontSize: 12, fontWeight: 700, cursor: "pointer", display: "flex", alignItems: "center", gap: 5 }}>
              <LayoutGrid size={13} /> Grid
            </button>
            <button onClick={() => setFloorPlan(true)} style={{ padding: "8px 14px", background: floorPlan ? "var(--c-subtle)" : "transparent", border: "none", color: floorPlan ? "var(--c-text)" : "var(--c-dim)", fontSize: 12, fontWeight: 700, cursor: "pointer", display: "flex", alignItems: "center", gap: 5 }}>
              <Move size={13} /> Floor Plan
            </button>
          </div>
          <button onClick={() => { setEditing(null); setForm({ table_number: "", seats: "4", section: "Main", shape: "square" }); setShowModal(true) }}
            style={{ background: ACCENT, border: "none", borderRadius: 8, padding: "8px 16px", color: "#fff", fontSize: 13, fontWeight: 700, cursor: "pointer", display: "flex", alignItems: "center", gap: 6 }}>
            <Plus size={14} /> Add Table
          </button>
        </div>
      </div>

      {/* Stats */}
      <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(100px,1fr))", gap: 10, marginBottom: 24 }}>
        {[
          { label: "Available", value: stats.available, color: "#50c8a0" },
          { label: "Occupied", value: stats.occupied, color: "#e05555" },
          { label: "Cleaning", value: stats.cleaning, color: "#e07030" },
          { label: "Reserved", value: stats.reserved, color: "#4a9edd" },
          { label: "Covers Seated", value: stats.totalSeats, color: "var(--c-text)" },
        ].map(s => (
          <div key={s.label} style={{ background: "var(--c-bg)", border: "1px solid var(--c-raised)", borderRadius: 12, padding: "12px 14px" }}>
            <div style={{ fontSize: 22, fontWeight: 900, color: s.color }}>{s.value}</div>
            <div style={{ fontSize: 10, color: "var(--c-faint)", fontWeight: 700, textTransform: "uppercase", letterSpacing: 0.4, marginTop: 2 }}>{s.label}</div>
          </div>
        ))}
      </div>

      {/* Section filter (grid only) */}
      {!floorPlan && sections.length > 2 && (
        <div style={{ display: "flex", gap: 6, flexWrap: "wrap", marginBottom: 20 }}>
          {sections.map(s => (
            <button key={s} onClick={() => setSectionFilter(s)} style={{
              background: sectionFilter === s ? "#e0555518" : "var(--c-raised)",
              border: `1px solid ${sectionFilter === s ? "#e0555540" : "var(--c-subtle)"}`,
              borderRadius: 20, padding: "5px 14px", color: sectionFilter === s ? ACCENT : "var(--c-dim)",
              fontSize: 11, fontWeight: 700, cursor: "pointer",
            }}>{s}</button>
          ))}
        </div>
      )}

      {/* Tables */}
      {tables.length === 0 ? (
        <div style={{ background: "var(--c-bg)", border: "1px solid var(--c-raised)", borderRadius: 14, padding: 48, textAlign: "center" }}>
          <div style={{ fontSize: 32, marginBottom: 8 }}></div>
          <div style={{ fontSize: 14, color: "var(--c-dim)", marginBottom: 4 }}>No tables set up yet</div>
          <div style={{ fontSize: 12, color: "var(--c-faint)" }}>Tap "Add Table" to create your floor plan</div>
        </div>
      ) : floorPlan ? (
        /*  FLOOR PLAN CANVAS  */
        <div style={{ position: "relative", marginBottom: 24 }}>
          {floorPlan && <div style={{ fontSize: 11, color: "var(--c-faint)", marginBottom: 10, display: "flex", alignItems: "center", gap: 6 }}><Move size={11} /> Drag tables to position them — saved automatically</div>}
          <div
            ref={canvasRef}
            style={{
              position: "relative", width: "100%", height: 560,
              background: "var(--c-surface)",
              border: "1px solid var(--c-subtle)", borderRadius: 16, overflow: "hidden",
              backgroundImage: "radial-gradient(circle, var(--c-subtle) 1px, transparent 1px)",
              backgroundSize: "28px 28px",
              cursor: draggingId ? "grabbing" : "default",
            }}
          >
            {filtered.map((table, idx) => {
              const cfg = STATUS_CONFIG[table.status]
              const size = tableSize(table.seats)
              const isCircle = table.shape === "circle"
              const canvas = canvasRef.current
              const cw = canvas?.offsetWidth ?? 800
              const pos = { x: table.x_pos ?? defaultPos(idx, cw).x, y: table.y_pos ?? defaultPos(idx, cw).y }
              const isDragging = draggingId === table.id

              return (
                <div
                  key={table.id}
                  onMouseDown={e => onMouseDown(e, table)}
                  onTouchStart={e => onTouchStart(e, table)}
                  onClick={() => {
                    if (isDragging) return
                    if (table.status === "reserved") {
                      setBriefingTable(table)
                    } else if (table.status === "available") {
                      setSeatForm({ party_size: "2", customer_name: "", notes: "" })
                      setSeatModal(table)
                    } else if (table.status === "occupied") {
                      openOrderModal(table)
                    }
                  }}
                  style={{
                    position: "absolute",
                    left: pos.x, top: pos.y,
                    width: size, height: size,
                    borderRadius: isCircle ? "50%" : 12,
                    background: cfg.bg,
                    border: `2px solid ${cfg.border}`,
                    cursor: isDragging ? "grabbing" : "grab",
                    display: "flex", flexDirection: "column",
                    alignItems: "center", justifyContent: "center",
                    userSelect: "none", boxSizing: "border-box",
                    boxShadow: isDragging ? `0 8px 32px rgba(0,0,0,0.6), 0 0 0 2px ${cfg.color}` : "none",
                    transition: isDragging ? "none" : "box-shadow 0.15s",
                    zIndex: isDragging ? 10 : 1,
                  }}
                >
                  {/* Edit btn */}
                  <button
                    onMouseDown={e => e.stopPropagation()}
                    onClick={e => { e.stopPropagation(); setEditing(table); setForm({ table_number: table.table_number, seats: String(table.seats), section: table.section, shape: table.shape ?? "square" }); setShowModal(true) }}
                    style={{ position: "absolute", top: 4, right: 4, background: "rgba(0,0,0,0.5)", border: "none", borderRadius: 4, color: "var(--c-dim)", cursor: "pointer", padding: "2px 4px", lineHeight: 1 }}>
                    <Edit2 size={9} />
                  </button>

                  <div style={{ fontSize: isCircle ? 15 : 17, fontWeight: 900, color: "var(--c-text)", lineHeight: 1 }}>T{table.table_number}</div>
                  <div style={{ fontSize: 9, color: cfg.color, fontWeight: 700, marginTop: 2, textTransform: "uppercase" }}>{cfg.label}</div>
                  <div style={{ fontSize: 9, color: "var(--c-dim)", marginTop: 1 }}>{table.seats}</div>
                  {table.status === "occupied" && table.occupied_since && (
                    <div style={{ fontSize: 8, color: "#e07030", marginTop: 2 }}>{elapsed(table.occupied_since)}</div>
                  )}

                  {/* Quick actions */}
                  <div style={{ display: "flex", gap: 3, marginTop: 5 }} onMouseDown={e => e.stopPropagation()} onClick={e => e.stopPropagation()}>
                    {table.status !== "available" && (
                      <button onClick={() => setStatus(table, "available")}
                        style={{ fontSize: 8, fontWeight: 700, padding: "2px 5px", borderRadius: 4, background: "#50c8a015", border: "1px solid #50c8a040", color: "#50c8a0", cursor: "pointer" }}>Free</button>
                    )}
                    {table.status !== "cleaning" && (
                      <button onClick={() => setStatus(table, "cleaning")}
                        style={{ fontSize: 8, fontWeight: 700, padding: "2px 5px", borderRadius: 4, background: "#e0703015", border: "1px solid #e0703040", color: "#e07030", cursor: "pointer" }}>Clean</button>
                    )}
                  </div>
                </div>
              )
            })}
          </div>
        </div>
      ) : (
        /*  GRID VIEW  */
        <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fill, minmax(140px, 1fr))", gap: 10, marginBottom: 24 }}>
          {filtered.map(table => {
            const cfg = STATUS_CONFIG[table.status]
            return (
              <div key={table.id} style={{ background: cfg.bg, border: `1.5px solid ${cfg.border}`, borderRadius: 14, padding: 16, position: "relative", cursor: "pointer" }}
                onClick={() => { if (table.status === "available" || table.status === "reserved") { setSeatForm({ party_size: "2", customer_name: "", notes: "" }); setSeatModal(table) } }}>

                <div style={{ display: "flex", justifyContent: "space-between", alignItems: "flex-start", marginBottom: 10 }}>
                  <div style={{ fontSize: 22, fontWeight: 900, color: "var(--c-text)" }}>T{table.table_number}</div>
                  <button onClick={e => { e.stopPropagation(); setEditing(table); setForm({ table_number: table.table_number, seats: String(table.seats), section: table.section, shape: table.shape ?? "square" }); setShowModal(true) }}
                    style={{ background: "none", border: "none", color: "var(--c-faint)", cursor: "pointer", padding: 2 }}>
                    <Edit2 size={12} />
                  </button>
                </div>

                <div style={{ fontSize: 10, color: "var(--c-faint)", fontWeight: 700, textTransform: "uppercase", letterSpacing: 0.4, marginBottom: 8 }}>{table.section}</div>

                <div style={{ background: cfg.bg, border: `1px solid ${cfg.border}`, borderRadius: 20, padding: "3px 8px", display: "inline-flex", alignItems: "center", gap: 4, marginBottom: 8 }}>
                  <div style={{ width: 6, height: 6, borderRadius: "50%", background: cfg.color }} />
                  <span style={{ fontSize: 10, fontWeight: 700, color: cfg.color }}>{cfg.label}</span>
                </div>

                <div style={{ display: "flex", alignItems: "center", gap: 4, fontSize: 11, color: "var(--c-dim)" }}>
                  <Users size={11} />
                  {table.status === "occupied" && table.party_size
                    ? <span style={{ color: "var(--c-text)", fontWeight: 700 }}>{table.party_size}/{table.seats}</span>
                    : <span>{table.seats} seats</span>}
                </div>

                {table.status === "occupied" && (
                  <div style={{ marginTop: 8 }}>
                    {table.customer_name && <div style={{ fontSize: 11, color: "var(--c-muted)", marginBottom: 2 }}>{table.customer_name}</div>}
                    {table.occupied_since && <div style={{ display: "flex", alignItems: "center", gap: 4, fontSize: 11, color: "#e07030" }}><Clock size={10} /> {elapsed(table.occupied_since)}</div>}
                  </div>
                )}
                {table.status === "reserved" && (
                  <div style={{ marginTop: 8 }}>
                    {table.customer_name && <div style={{ fontSize: 11, color: "#4a9edd", fontWeight: 600, marginBottom: 2 }}>{table.customer_name}</div>}
                    {table.notes && <div style={{ display: "flex", alignItems: "center", gap: 4, fontSize: 11, color: "var(--c-muted)" }}><Clock size={10} /> {table.notes}</div>}
                  </div>
                )}

                <div style={{ display: "flex", gap: 4, marginTop: 10, flexWrap: "wrap" }} onClick={e => e.stopPropagation()}>
                  {table.status !== "available" && <button onClick={() => setStatus(table, "available")} style={{ fontSize: 10, fontWeight: 700, padding: "3px 8px", borderRadius: 6, background: "#50c8a015", border: "1px solid #50c8a040", color: "#50c8a0", cursor: "pointer" }}>Free</button>}
                  {table.status !== "cleaning" && <button onClick={() => setStatus(table, "cleaning")} style={{ fontSize: 10, fontWeight: 700, padding: "3px 8px", borderRadius: 6, background: "#e0703015", border: "1px solid #e0703040", color: "#e07030", cursor: "pointer" }}>Clean</button>}
                  {table.status !== "reserved" && table.status !== "occupied" && <button onClick={() => { setReserveForm({ customer_name: "", party_size: "2", time: "", notes: "" }); setReserveModal(table) }} style={{ fontSize: 10, fontWeight: 700, padding: "3px 8px", borderRadius: 6, background: "#4a9edd15", border: "1px solid #4a9edd40", color: "#4a9edd", cursor: "pointer" }}>Reserve</button>}
                  <button onClick={() => deleteTable(table.id)} style={{ fontSize: 10, fontWeight: 700, padding: "3px 8px", borderRadius: 6, background: "var(--c-subtle)", border: "1px solid var(--c-border)", color: "var(--c-faint)", cursor: "pointer" }}><Trash2 size={10} /></button>
                </div>
              </div>
            )
          })}
        </div>
      )}

      {/* Waiting Queue */}
      <div style={{ marginTop: 32 }}>
        <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", marginBottom: 14 }}>
          <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
            <span style={{ background: waitlist.length > 0 ? "#e07030" : "var(--c-border)", color: waitlist.length > 0 ? "#fff" : "var(--c-dim)", borderRadius: "50%", width: 22, height: 22, display: "inline-flex", alignItems: "center", justifyContent: "center", fontSize: 11, fontWeight: 900 }}>{waitlist.length}</span>
            <span style={{ fontSize: 14, fontWeight: 800, color: "var(--c-text)" }}>Waiting Queue</span>
            <span style={{ fontSize: 11, color: "var(--c-dim)" }}>— auto-called when table frees</span>
          </div>
          <button onClick={() => setAddWaitModal(true)} style={{ background: "#e0703015", border: "1px solid #e0703040", borderRadius: 8, padding: "6px 14px", color: "#e07030", fontSize: 11, fontWeight: 700, cursor: "pointer" }}>+ Add to Queue</button>
        </div>

        {waitlist.length === 0 ? (
          <div style={{ background: "var(--c-bg)", border: "1px dashed var(--c-subtle)", borderRadius: 12, padding: "28px 20px", textAlign: "center" }}>
            <div style={{ fontSize: 24, marginBottom: 6 }}></div>
            <div style={{ fontSize: 13, color: "var(--c-faint)" }}>No one waiting right now</div>
          </div>
        ) : (
          <div style={{ display: "flex", flexDirection: "column", gap: 6 }}>
            {waitlist.map((w, i) => {
              const waitMins = Math.round((Date.now() - new Date(w.added_at).getTime()) / 60000)
              return (
                <div key={w.id} style={{ background: "var(--c-bg)", border: "1px solid #e0703025", borderRadius: 10, padding: "12px 16px", display: "flex", alignItems: "center", gap: 14 }}>
                  <div style={{ width: 28, height: 28, borderRadius: "50%", background: "#e0703020", border: "1px solid #e0703040", display: "flex", alignItems: "center", justifyContent: "center", fontSize: 12, fontWeight: 900, color: "#e07030", flexShrink: 0 }}>{i + 1}</div>
                  <div style={{ flex: 1 }}>
                    <div style={{ fontSize: 14, fontWeight: 600, color: "var(--c-text)" }}>{w.customer_phone}</div>
                    <div style={{ fontSize: 12, color: "var(--c-dim)", marginTop: 2 }}>Party of {w.party_size} · waiting {waitMins < 1 ? "just now" : `${waitMins}m`}</div>
                  </div>
                  <div style={{ fontSize: 11, color: "#e07030", fontWeight: 700, background: "#e0703015", padding: "3px 10px", borderRadius: 6 }}>{w.party_size}+ seats</div>
                  <button onClick={() => removeFromWaitlist(w.id)} style={{ background: "none", border: "none", color: "var(--c-faint)", cursor: "pointer", fontSize: 16, padding: "0 4px" }}>×</button>
                </div>
              )
            })}
          </div>
        )}
      </div>

      {/* Add to waitlist modal */}
      {addWaitModal && (
        <div style={{ position: "fixed", inset: 0, background: "rgba(0,0,0,0.85)", zIndex: 200, display: "flex", alignItems: "flex-end", justifyContent: "center" }} onClick={e => { if (e.target === e.currentTarget) setAddWaitModal(false) }}>
          <div style={{ background: "var(--c-surface)", border: "1px solid var(--c-border)", borderRadius: "20px 20px 0 0", padding: 24, width: "100%", maxWidth: 440 }}>
            <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: 20 }}>
              <div style={{ fontSize: 16, fontWeight: 800 }}>Add to Waiting Queue</div>
              <button onClick={() => setAddWaitModal(false)} style={{ background: "var(--c-raised)", border: "1px solid var(--c-border)", borderRadius: 8, width: 32, height: 32, color: "var(--c-muted)", cursor: "pointer", fontSize: 16 }}>×</button>
            </div>
            <div style={{ display: "flex", flexDirection: "column", gap: 12 }}>
              <div>
                <div style={{ fontSize: 11, color: "var(--c-dim)", marginBottom: 4 }}>Phone Number *</div>
                <input value={waitForm.customer_phone} onChange={e => setWaitForm(p => ({ ...p, customer_phone: e.target.value }))} placeholder="+1 (555) 000-0000" style={inp} />
              </div>
              <div>
                <div style={{ fontSize: 11, color: "var(--c-dim)", marginBottom: 4 }}>Party Size</div>
                <select value={waitForm.party_size} onChange={e => setWaitForm(p => ({ ...p, party_size: e.target.value }))} style={inp}>
                  {Array.from({length: 20}, (_, i) => i + 1).map(n => <option key={n} value={n}>{n} {n === 1 ? "guest" : "guests"}</option>)}
                </select>
              </div>
              <button onClick={addToWaitlist} disabled={saving || !waitForm.customer_phone}
                style={{ background: "#e07030", border: "none", borderRadius: 10, padding: "13px 0", color: "#fff", fontSize: 14, fontWeight: 700, cursor: "pointer", marginTop: 4, opacity: !waitForm.customer_phone ? 0.5 : 1 }}>
                {saving ? "Adding..." : "Add to Queue"}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Seat modal */}
      {seatModal && (
        <div style={{ position: "fixed", inset: 0, background: "rgba(0,0,0,0.85)", zIndex: 200, display: "flex", alignItems: "flex-end", justifyContent: "center" }} onClick={e => { if (e.target === e.currentTarget) setSeatModal(null) }}>
          <div style={{ background: "var(--c-surface)", border: "1px solid var(--c-border)", borderRadius: "20px 20px 0 0", padding: 24, width: "100%", maxWidth: 440 }}>
            <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: 20 }}>
              <div style={{ fontSize: 16, fontWeight: 800 }}>Seat Table {seatModal.table_number}</div>
              <button onClick={() => setSeatModal(null)} style={{ background: "var(--c-raised)", border: "1px solid var(--c-border)", borderRadius: 8, width: 32, height: 32, color: "var(--c-muted)", cursor: "pointer", fontSize: 16 }}>×</button>
            </div>
            <div style={{ display: "flex", flexDirection: "column", gap: 12 }}>
              <div>
                <div style={{ fontSize: 11, color: "var(--c-dim)", marginBottom: 4 }}>Party Size</div>
                <select value={seatForm.party_size} onChange={e => setSeatForm(p => ({ ...p, party_size: e.target.value }))} style={inp}>
                  {Array.from({ length: Math.max(seatModal.seats, 20) }, (_, i) => i + 1).map(n => <option key={n} value={n}>{n} {n === 1 ? "guest" : "guests"}</option>)}
                </select>
              </div>
              <div>
                <div style={{ fontSize: 11, color: "var(--c-dim)", marginBottom: 4 }}>Customer Name (optional)</div>
                <input value={seatForm.customer_name} onChange={e => setSeatForm(p => ({ ...p, customer_name: e.target.value }))} placeholder="e.g. Smith party" style={inp} />
              </div>
              <div>
                <div style={{ fontSize: 11, color: "var(--c-dim)", marginBottom: 4 }}>Notes (optional)</div>
                <input value={seatForm.notes} onChange={e => setSeatForm(p => ({ ...p, notes: e.target.value }))} placeholder="e.g. Birthday, allergies..." style={inp} />
              </div>
              <button onClick={seatTable} disabled={saving}
                style={{ background: ACCENT, border: "none", borderRadius: 10, padding: "13px 0", color: "#fff", fontSize: 14, fontWeight: 700, cursor: "pointer", marginTop: 4, opacity: saving ? 0.6 : 1 }}>
                {saving ? "Seating..." : "Seat Now"}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Reserve modal */}
      {reserveModal && (
        <div style={{ position: "fixed", inset: 0, background: "rgba(0,0,0,0.85)", zIndex: 200, display: "flex", alignItems: "flex-end", justifyContent: "center" }} onClick={e => { if (e.target === e.currentTarget) setReserveModal(null) }}>
          <div style={{ background: "var(--c-surface)", border: "1px solid var(--c-border)", borderRadius: "20px 20px 0 0", padding: 24, width: "100%", maxWidth: 440 }}>
            <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: 20 }}>
              <div style={{ fontSize: 16, fontWeight: 800 }}>Reserve Table {reserveModal.table_number}</div>
              <button onClick={() => setReserveModal(null)} style={{ background: "var(--c-raised)", border: "1px solid var(--c-border)", borderRadius: 8, width: 32, height: 32, color: "var(--c-muted)", cursor: "pointer", fontSize: 16 }}>×</button>
            </div>
            <div style={{ display: "flex", flexDirection: "column", gap: 12 }}>
              <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 10 }}>
                <div>
                  <div style={{ fontSize: 11, color: "var(--c-dim)", marginBottom: 4 }}>Reservation Time *</div>
                  <input type="time" value={reserveForm.time} onChange={e => setReserveForm(p => ({ ...p, time: e.target.value }))} style={{ ...inp, colorScheme: "dark" }} />
                </div>
                <div>
                  <div style={{ fontSize: 11, color: "var(--c-dim)", marginBottom: 4 }}>Party Size</div>
                  <select value={reserveForm.party_size} onChange={e => setReserveForm(p => ({ ...p, party_size: e.target.value }))} style={inp}>
                    {Array.from({ length: Math.max(reserveModal.seats, 20) }, (_, i) => i + 1).map(n => <option key={n} value={n}>{n} {n === 1 ? "guest" : "guests"}</option>)}
                  </select>
                </div>
              </div>
              <div>
                <div style={{ fontSize: 11, color: "var(--c-dim)", marginBottom: 4 }}>Customer Name (optional)</div>
                <input value={reserveForm.customer_name} onChange={e => setReserveForm(p => ({ ...p, customer_name: e.target.value }))} placeholder="e.g. Johnson party" style={inp} />
              </div>
              <div>
                <div style={{ fontSize: 11, color: "var(--c-dim)", marginBottom: 4 }}>Notes (optional)</div>
                <input value={reserveForm.notes} onChange={e => setReserveForm(p => ({ ...p, notes: e.target.value }))} placeholder="e.g. Birthday, window seat, allergy..." style={inp} />
              </div>
              <button onClick={saveReservation} disabled={saving || !reserveForm.time}
                style={{ background: "#4a9edd", border: "none", borderRadius: 10, padding: "13px 0", color: "#fff", fontSize: 14, fontWeight: 700, cursor: "pointer", marginTop: 4, opacity: (saving || !reserveForm.time) ? 0.5 : 1 }}>
                {saving ? "Reserving..." : "Confirm Reservation"}
              </button>
            </div>
          </div>
        </div>
      )}

      {/*  Table Order Modal (server POS)  */}
      {orderModal && (() => {
        const cats = ["All", ...Array.from(new Set(menuItems.map((i: any) => i.category)))]
        const filtered = menuItems.filter((i: any) => orderCatFilter === "All" || i.category === orderCatFilter)
        const cartTotal = orderCart.reduce((s: number, c: any) => s + c.price * c.quantity, 0)
        const tabTotal = existingOrderItems.reduce((s: number, i: any) => s + i.price * i.quantity, 0)
        const orderUrl = `${appUrl}/order/${tenantId}/${orderModal.table_number}`
        return (
          <div style={{ position: "fixed", inset: 0, background: "rgba(0,0,0,0.92)", zIndex: 200, display: "flex", alignItems: "flex-end", justifyContent: "center" }}>
            <div style={{ background: "var(--c-surface)", border: "1px solid var(--c-subtle)", borderRadius: "20px 20px 0 0", width: "100%", maxWidth: 540, maxHeight: "92vh", display: "flex", flexDirection: "column" }}>
              {/* Header */}
              <div style={{ padding: "18px 20px 0", flexShrink: 0 }}>
                <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: 14 }}>
                  <div>
                    <div style={{ fontSize: 17, fontWeight: 900 }}>Table {orderModal.table_number}</div>
                    {orderModal.customer_name && <div style={{ fontSize: 12, color: "var(--c-dim)", marginTop: 2 }}>{orderModal.customer_name}</div>}
                  </div>
                  <div style={{ display: "flex", gap: 8 }}>
                    <button onClick={() => { setQrModal(orderModal); setOrderModal(null) }}
                      style={{ background: "var(--c-subtle)", border: "1px solid var(--c-border)", borderRadius: 8, padding: "7px 12px", color: "var(--c-muted)", fontSize: 11, fontWeight: 700, cursor: "pointer" }}>QR Code</button>
                    <button onClick={() => setOrderModal(null)} style={{ background: "var(--c-raised)", border: "1px solid var(--c-border)", borderRadius: 8, width: 32, height: 32, color: "var(--c-muted)", cursor: "pointer", fontSize: 16 }}>×</button>
                  </div>
                </div>
                {/* Tab toggle */}
                <div style={{ display: "flex", background: "var(--c-raised)", borderRadius: 10, overflow: "hidden", marginBottom: 14 }}>
                  {[{ key: "menu", label: `Add Items${orderCart.length ? ` (${orderCart.reduce((s,c)=>s+c.quantity,0)})` : ""}` }, { key: "tab", label: `Current Tab${existingOrderItems.length ? ` (${existingOrderItems.length})` : ""}` }].map(t => (
                    <button key={t.key} onClick={() => setOrderTab(t.key as "menu" | "tab")} style={{ flex: 1, padding: "9px 0", background: orderTab === t.key ? ACCENT : "transparent", border: "none", color: orderTab === t.key ? "#fff" : "var(--c-dim)", fontSize: 12, fontWeight: 700, cursor: "pointer" }}>{t.label}</button>
                  ))}
                </div>
              </div>

              {/* Body */}
              <div style={{ flex: 1, overflowY: "auto", padding: "0 20px" }}>
                {orderTab === "menu" ? (
                  <>
                    {/* Category filter */}
                    <div style={{ display: "flex", gap: 6, overflowX: "auto", paddingBottom: 10, marginBottom: 8 }}>
                      {cats.map(c => (
                        <button key={c} onClick={() => setOrderCatFilter(c)} style={{ flexShrink: 0, padding: "5px 12px", borderRadius: 20, background: orderCatFilter === c ? ACCENT : "var(--c-raised)", border: `1px solid ${orderCatFilter === c ? ACCENT : "var(--c-subtle)"}`, color: orderCatFilter === c ? "#fff" : "var(--c-dim)", fontSize: 11, fontWeight: 700, cursor: "pointer" }}>{c}</button>
                      ))}
                    </div>
                    <div style={{ display: "flex", flexDirection: "column", gap: 6, paddingBottom: 16 }}>
                      {filtered.map((item: any) => {
                        const inCart = orderCart.find(c => c.id === item.id)
                        return (
                          <div key={item.id} style={{ background: "var(--c-raised)", border: `1px solid ${inCart ? ACCENT + "50" : "var(--c-subtle)"}`, borderRadius: 10, padding: "10px 14px", display: "flex", alignItems: "center", gap: 10 }}>
                            <div style={{ flex: 1 }}>
                              <div style={{ fontSize: 13, fontWeight: 700, color: "var(--c-text)" }}>{item.name}</div>
                              <div style={{ fontSize: 12, color: ACCENT, fontWeight: 700 }}>${Number(item.price).toFixed(2)}</div>
                            </div>
                            <div style={{ display: "flex", alignItems: "center", gap: 6 }}>
                              {inCart && <>
                                <button onClick={() => removeFromCart(item.id)} style={{ width: 26, height: 26, borderRadius: "50%", background: "var(--c-subtle)", border: "1px solid var(--c-faint)", color: "var(--c-text)", fontSize: 15, cursor: "pointer", display: "flex", alignItems: "center", justifyContent: "center" }}>−</button>
                                <span style={{ fontSize: 14, fontWeight: 900, minWidth: 16, textAlign: "center" }}>{inCart.quantity}</span>
                              </>}
                              <button onClick={() => addToCart(item)} style={{ width: 26, height: 26, borderRadius: "50%", background: ACCENT, border: "none", color: "#fff", fontSize: 17, cursor: "pointer", display: "flex", alignItems: "center", justifyContent: "center" }}>+</button>
                            </div>
                          </div>
                        )
                      })}
                    </div>
                  </>
                ) : (
                  <div style={{ paddingBottom: 16 }}>
                    {existingOrderItems.length === 0 ? (
                      <div style={{ textAlign: "center", padding: 32, color: "var(--c-faint)", fontSize: 13 }}>No items ordered yet</div>
                    ) : (
                      <>
                        {existingOrderItems.map((item: any) => (
                          <div key={item.id} style={{ background: "var(--c-raised)", borderRadius: 10, padding: "10px 14px", marginBottom: 6, display: "flex", justifyContent: "space-between", alignItems: "center" }}>
                            <div>
                              <div style={{ fontSize: 13, fontWeight: 700, color: "var(--c-text)" }}>{item.quantity}× {item.item_name}</div>
                              <div style={{ fontSize: 11, color: item.added_by === "customer" ? "#4a9edd" : "#50c8a0", fontWeight: 600, marginTop: 2 }}>{item.added_by === "customer" ? "Customer" : "Server"}{item.notes ? ` · ${item.notes}` : ""}</div>
                            </div>
                            <div style={{ fontSize: 13, fontWeight: 800, color: ACCENT }}>${(item.price * item.quantity).toFixed(2)}</div>
                          </div>
                        ))}
                        <div style={{ borderTop: "1px solid var(--c-subtle)", marginTop: 12, paddingTop: 12, display: "flex", justifyContent: "space-between", fontSize: 15, fontWeight: 900 }}>
                          <span>Tab Total</span>
                          <span style={{ color: ACCENT }}>${tabTotal.toFixed(2)}</span>
                        </div>
                      </>
                    )}
                  </div>
                )}
              </div>

              {/* Footer */}
              {orderTab === "menu" && orderCart.length > 0 && (
                <div style={{ padding: "12px 20px 28px", borderTop: "1px solid var(--c-raised)", flexShrink: 0 }}>
                  <button onClick={placeServerOrder} disabled={placingOrder}
                    style={{ width: "100%", background: ACCENT, border: "none", borderRadius: 12, padding: "14px 20px", color: "#fff", fontSize: 14, fontWeight: 800, cursor: "pointer", display: "flex", alignItems: "center", justifyContent: "space-between", boxSizing: "border-box" }}>
                    <span>{orderCart.reduce((s, c) => s + c.quantity, 0)} items</span>
                    <span>Send to Kitchen</span>
                    <span>${cartTotal.toFixed(2)}</span>
                  </button>
                </div>
              )}
            </div>
          </div>
        )
      })()}

      {/*  QR Code Modal  */}
      {qrModal && (
        <div style={{ position: "fixed", inset: 0, background: "rgba(0,0,0,0.92)", zIndex: 210, display: "flex", alignItems: "flex-start", justifyContent: "center", padding: "24px 16px", paddingTop: "calc(env(safe-area-inset-top) + 24px)", overflowY: "auto" }} onClick={e => { if (e.target === e.currentTarget) setQrModal(null) }}>
          <div style={{ background: "var(--c-surface)", border: "1px solid var(--c-subtle)", borderRadius: 20, padding: 32, width: "100%", maxWidth: 360, textAlign: "center" }}>
            <div style={{ fontSize: 14, color: "var(--c-dim)", marginBottom: 4 }}>Scan to order</div>
            <div style={{ fontSize: 20, fontWeight: 900, color: "var(--c-text)", marginBottom: 20 }}>Table {qrModal.table_number}</div>
            <div style={{ background: "#fff", borderRadius: 12, padding: 12, display: "inline-block", marginBottom: 20 }}>
              <img
                src={`https://api.qrserver.com/v1/create-qr-code/?size=200x200&data=${encodeURIComponent(`${appUrl}/order/${tenantId}/${qrModal.table_number}`)}`}
                alt="QR Code" width={200} height={200} style={{ display: "block" }}
              />
            </div>
            <div style={{ fontSize: 11, color: "var(--c-faint)", marginBottom: 20, wordBreak: "break-all" }}>
              {appUrl}/order/{tenantId}/{qrModal.table_number}
            </div>
            <div style={{ display: "flex", gap: 10 }}>
              <button onClick={() => { setOrderModal(qrModal); setQrModal(null) }}
                style={{ flex: 1, padding: "11px 0", borderRadius: 10, background: "transparent", border: "1px solid var(--c-border)", color: "var(--c-dim)", fontSize: 13, fontWeight: 700, cursor: "pointer" }}>Back</button>
              <button onClick={() => window.print()}
                style={{ flex: 1, padding: "11px 0", borderRadius: 10, background: ACCENT, border: "none", color: "#fff", fontSize: 13, fontWeight: 700, cursor: "pointer" }}>Print</button>
            </div>
          </div>
        </div>
      )}

      {/*  Reservation Briefing Modal  */}
      {briefingTable && (
        <div style={{ position: "fixed", inset: 0, background: "rgba(0,0,0,0.9)", zIndex: 200, display: "flex", alignItems: "flex-end", justifyContent: "center" }} onClick={e => { if (e.target === e.currentTarget) setBriefingTable(null) }}>
          <div style={{ background: "var(--c-surface)", border: "1px solid #4a9edd40", borderRadius: "20px 20px 0 0", padding: 24, width: "100%", maxWidth: 480 }}>
            <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: 20 }}>
              <div>
                <div style={{ fontSize: 11, color: "#4a9edd", fontWeight: 700, textTransform: "uppercase", letterSpacing: 1, marginBottom: 4 }}>Server Briefing</div>
                <div style={{ fontSize: 18, fontWeight: 900, color: "var(--c-text)" }}>Table {briefingTable.table_number}</div>
              </div>
              <button onClick={() => setBriefingTable(null)} style={{ background: "var(--c-raised)", border: "1px solid var(--c-border)", borderRadius: 8, width: 32, height: 32, color: "var(--c-muted)", cursor: "pointer", fontSize: 16 }}>×</button>
            </div>

            {/* Customer info cards */}
            <div style={{ display: "flex", flexDirection: "column", gap: 10, marginBottom: 20 }}>
              {briefingTable.customer_name && (
                <div style={{ background: "var(--c-raised)", borderRadius: 10, padding: "12px 14px", display: "flex", gap: 12, alignItems: "center" }}>
                  <div style={{ width: 36, height: 36, borderRadius: "50%", background: "#4a9edd20", border: "1px solid #4a9edd40", display: "flex", alignItems: "center", justifyContent: "center", fontSize: 16, fontWeight: 900, color: "#4a9edd", flexShrink: 0 }}>
                    {briefingTable.customer_name[0].toUpperCase()}
                  </div>
                  <div>
                    <div style={{ fontSize: 11, color: "var(--c-dim)", marginBottom: 2 }}>Guest Name</div>
                    <div style={{ fontSize: 15, fontWeight: 800, color: "var(--c-text)" }}>{briefingTable.customer_name}</div>
                  </div>
                </div>
              )}

              <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 10 }}>
                <div style={{ background: "var(--c-raised)", borderRadius: 10, padding: "12px 14px" }}>
                  <div style={{ fontSize: 11, color: "var(--c-dim)", marginBottom: 4 }}>Party Size</div>
                  <div style={{ fontSize: 20, fontWeight: 900, color: "#50c8a0" }}>{briefingTable.party_size ?? "—"} guests</div>
                </div>
                <div style={{ background: "var(--c-raised)", borderRadius: 10, padding: "12px 14px" }}>
                  <div style={{ fontSize: 11, color: "var(--c-dim)", marginBottom: 4 }}>Table Capacity</div>
                  <div style={{ fontSize: 20, fontWeight: 900, color: "var(--c-text)" }}>{briefingTable.seats} seats</div>
                </div>
              </div>

              {briefingTable.notes && (
                <div style={{ background: "#e0703015", border: "1px solid #e0703040", borderRadius: 10, padding: "12px 14px" }}>
                  <div style={{ fontSize: 11, color: "#e07030", fontWeight: 700, marginBottom: 4 }}> Special Notes / Time</div>
                  <div style={{ fontSize: 13, color: "#e0a870", lineHeight: 1.5 }}>{briefingTable.notes}</div>
                </div>
              )}

              {!briefingTable.customer_name && !briefingTable.notes && (
                <div style={{ background: "var(--c-raised)", borderRadius: 10, padding: "16px", textAlign: "center" }}>
                  <div style={{ fontSize: 13, color: "var(--c-dim)" }}>Reserved — no additional details on file</div>
                </div>
              )}
            </div>

            <div style={{ display: "flex", gap: 10 }}>
              <button onClick={() => setBriefingTable(null)}
                style={{ flex: 1, padding: "13px 0", borderRadius: 10, background: "transparent", border: "1px solid var(--c-border)", color: "var(--c-dim)", fontSize: 14, fontWeight: 700, cursor: "pointer" }}>
                Back
              </button>
              <button onClick={() => {
                setSeatForm({ party_size: String(briefingTable.party_size ?? 2), customer_name: briefingTable.customer_name ?? "", notes: "" })
                setSeatModal(briefingTable)
                setBriefingTable(null)
              }}
                style={{ flex: 2, padding: "13px 0", borderRadius: 10, background: "#4a9edd", border: "none", color: "#fff", fontSize: 14, fontWeight: 700, cursor: "pointer" }}>
                Seat Now →
              </button>
            </div>
          </div>
        </div>
      )}

      {/*  Loyalty Enrollment Modal (walk-in)  */}
      {loyaltyModal && (
        <div style={{ position: "fixed", inset: 0, background: "rgba(0,0,0,0.9)", zIndex: 200, display: "flex", alignItems: "flex-end", justifyContent: "center" }}>
          <div style={{ background: "var(--c-surface)", border: "1px solid #f59e0b40", borderRadius: "20px 20px 0 0", padding: 24, width: "100%", maxWidth: 480 }}>
            {!loyaltyDone ? (
              <>
                <div style={{ textAlign: "center", marginBottom: 20 }}>
                  <div style={{ fontSize: 36, marginBottom: 8 }}></div>
                  <div style={{ fontSize: 18, fontWeight: 900, color: "var(--c-text)", marginBottom: 4 }}>Loyalty Program</div>
                  <div style={{ fontSize: 13, color: "var(--c-dim)" }}>Ask the guest to join — they get 50 points just for signing up today</div>
                </div>

                <div style={{ display: "flex", flexDirection: "column", gap: 10, marginBottom: 16 }}>
                  <div>
                    <div style={{ fontSize: 11, color: "var(--c-dim)", marginBottom: 4 }}>Guest Name</div>
                    <input value={loyaltyForm.name} onChange={e => setLoyaltyForm(p => ({ ...p, name: e.target.value }))}
                      placeholder="e.g. Sarah Johnson" style={inp} />
                  </div>
                  <div>
                    <div style={{ fontSize: 11, color: "var(--c-dim)", marginBottom: 4 }}>Phone Number</div>
                    <input value={loyaltyForm.phone} onChange={e => setLoyaltyForm(p => ({ ...p, phone: e.target.value }))}
                      placeholder="+1 (555) 000-0000" style={inp} type="tel" />
                  </div>
                </div>

                <div style={{ display: "flex", gap: 10 }}>
                  <button onClick={() => setLoyaltyModal(null)}
                    style={{ flex: 1, padding: "13px 0", borderRadius: 10, background: "transparent", border: "1px solid var(--c-border)", color: "var(--c-dim)", fontSize: 13, fontWeight: 700, cursor: "pointer" }}>
                    Skip
                  </button>
                  <button onClick={enrollLoyalty} disabled={loyaltySaving || !loyaltyForm.name || !loyaltyForm.phone}
                    style={{ flex: 2, padding: "13px 0", borderRadius: 10, background: "#f59e0b", border: "none", color: "#000", fontSize: 14, fontWeight: 800, cursor: "pointer", display: "flex", alignItems: "center", justifyContent: "center", gap: 6, opacity: (!loyaltyForm.name || !loyaltyForm.phone) ? 0.5 : 1 }}>
                    <Gift size={15} /> {loyaltySaving ? "Enrolling..." : "Enroll & Give 50 pts"}
                  </button>
                </div>
              </>
            ) : (
              <div style={{ textAlign: "center", padding: "20px 0" }}>
                <div style={{ fontSize: 40, marginBottom: 12 }}></div>
                <div style={{ fontSize: 18, fontWeight: 900, color: "#f59e0b", marginBottom: 6 }}>Enrolled!</div>
                <div style={{ fontSize: 13, color: "var(--c-muted)", marginBottom: 20 }}>{loyaltyForm.name} is now a loyalty member with 50 points</div>
                <button onClick={() => setLoyaltyModal(null)}
                  style={{ padding: "12px 32px", borderRadius: 10, background: "#f59e0b", border: "none", color: "#000", fontSize: 14, fontWeight: 800, cursor: "pointer" }}>
                  Done
                </button>
              </div>
            )}
          </div>
        </div>
      )}

      {/* Add/Edit modal */}
      {showModal && (
        <div style={{ position: "fixed", inset: 0, background: "rgba(0,0,0,0.85)", zIndex: 200, display: "flex", alignItems: "flex-end", justifyContent: "center" }} onClick={e => { if (e.target === e.currentTarget) setShowModal(false) }}>
          <div style={{ background: "var(--c-surface)", border: "1px solid var(--c-border)", borderRadius: "20px 20px 0 0", padding: 24, width: "100%", maxWidth: 440 }}>
            <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: 20 }}>
              <div style={{ fontSize: 16, fontWeight: 800 }}>{editing ? "Edit Table" : "Add Table"}</div>
              <button onClick={() => setShowModal(false)} style={{ background: "var(--c-raised)", border: "1px solid var(--c-border)", borderRadius: 8, width: 32, height: 32, color: "var(--c-muted)", cursor: "pointer", fontSize: 16 }}>×</button>
            </div>
            <div style={{ display: "flex", flexDirection: "column", gap: 12 }}>
              <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 10 }}>
                <div>
                  <div style={{ fontSize: 11, color: "var(--c-dim)", marginBottom: 4 }}>Table Number *</div>
                  <input value={form.table_number} onChange={e => setForm(p => ({ ...p, table_number: e.target.value }))} placeholder="e.g. 1, 2A, Bar1" style={inp} />
                </div>
                <div>
                  <div style={{ fontSize: 11, color: "var(--c-dim)", marginBottom: 4 }}>Seats</div>
                  <input type="number" value={form.seats} onChange={e => setForm(p => ({ ...p, seats: e.target.value }))} min="1" max="20" style={inp} />
                </div>
              </div>
              <div>
                <div style={{ fontSize: 11, color: "var(--c-dim)", marginBottom: 4 }}>Section</div>
                <select value={form.section} onChange={e => setForm(p => ({ ...p, section: e.target.value }))} style={inp}>
                  {SECTIONS.map(s => <option key={s}>{s}</option>)}
                </select>
              </div>
              {/* Shape selector */}
              <div>
                <div style={{ fontSize: 11, color: "var(--c-dim)", marginBottom: 8 }}>Table Shape</div>
                <div style={{ display: "flex", gap: 10 }}>
                  {[{ key: "square", label: "Square", radius: "10px" }, { key: "circle", label: "Round", radius: "50%" }].map(s => (
                    <button key={s.key} onClick={() => setForm(p => ({ ...p, shape: s.key }))
                    } style={{
                      flex: 1, padding: "14px 0", border: `2px solid ${form.shape === s.key ? ACCENT : "var(--c-border)"}`,
                      borderRadius: 10, background: form.shape === s.key ? "#e0555515" : "var(--c-raised)",
                      color: form.shape === s.key ? ACCENT : "var(--c-dim)", cursor: "pointer",
                      display: "flex", flexDirection: "column", alignItems: "center", gap: 8,
                    }}>
                      <div style={{ width: 36, height: 36, borderRadius: s.radius, background: form.shape === s.key ? ACCENT + "30" : "var(--c-subtle)", border: `2px solid ${form.shape === s.key ? ACCENT : "var(--c-faint)"}` }} />
                      <span style={{ fontSize: 12, fontWeight: 700 }}>{s.label}</span>
                    </button>
                  ))}
                </div>
              </div>
              <button onClick={saveTable} disabled={saving || !form.table_number}
                style={{ background: ACCENT, border: "none", borderRadius: 10, padding: "13px 0", color: "#fff", fontSize: 14, fontWeight: 700, cursor: "pointer", marginTop: 4, opacity: !form.table_number ? 0.5 : 1 }}>
                {saving ? "Saving..." : editing ? "Save Changes" : "Add Table"}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  )
}
