"use client"

import { useEffect, useState } from "react"
import { useParams } from "next/navigation"

type MenuItem = { id: string; name: string; category: string; price: number; description: string | null }
type CartItem = MenuItem & { quantity: number; notes: string }

export default function CustomerOrderPage() {
  const { tenantId, tableNumber } = useParams<{ tenantId: string; tableNumber: string }>()

  const [restaurantName, setRestaurantName] = useState("")
  const [items, setItems] = useState<MenuItem[]>([])
  const [cart, setCart] = useState<CartItem[]>([])
  const [view, setView] = useState<"menu" | "cart" | "done">("menu")
  const [submitting, setSubmitting] = useState(false)
  const [existingItems, setExistingItems] = useState<any[]>([])
  const [search, setSearch] = useState("")
  const [activeCategory, setActiveCategory] = useState("All")
  const [notesFor, setNotesFor] = useState<string | null>(null)
  const [noteText, setNoteText] = useState("")

  useEffect(() => {
    fetch(`/api/order/menu?tenantId=${tenantId}`)
      .then(r => { if (!r.ok) throw new Error("Failed to load menu"); return r.json() })
      .then(d => { setRestaurantName(d.restaurantName); setItems(d.items ?? []) })
      .catch(() => {})

    fetch(`/api/order/submit?tenantId=${tenantId}&tableNumber=${tableNumber}`)
      .then(r => { if (!r.ok) throw new Error(); return r.json() })
      .then(d => setExistingItems(d.items ?? []))
      .catch(() => setExistingItems([]))
  }, [tenantId, tableNumber])

  const categories = ["All", ...Array.from(new Set(items.map(i => i.category)))]
  const filtered = items.filter(i =>
    (activeCategory === "All" || i.category === activeCategory) &&
    (!search || i.name.toLowerCase().includes(search.toLowerCase()))
  )
  const total = cart.reduce((s, i) => s + i.price * i.quantity, 0)
  const cartCount = cart.reduce((s, i) => s + i.quantity, 0)

  function addItem(item: MenuItem) {
    setCart(prev => {
      const ex = prev.find(c => c.id === item.id)
      if (ex) return prev.map(c => c.id === item.id ? { ...c, quantity: c.quantity + 1 } : c)
      return [...prev, { ...item, quantity: 1, notes: "" }]
    })
  }

  function removeItem(id: string) {
    setCart(prev => prev.map(c => c.id === id ? { ...c, quantity: Math.max(0, c.quantity - 1) } : c).filter(c => c.quantity > 0))
  }

  function setNotes(id: string, notes: string) {
    setCart(prev => prev.map(c => c.id === id ? { ...c, notes } : c))
  }

  async function submitOrder() {
    if (!cart.length) return
    setSubmitting(true)
    try {
      const res = await fetch("/api/order/submit", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          tenantId, tableNumber,
          addedBy: "customer",
          items: cart.map(c => ({ name: c.name, category: c.category, price: c.price, quantity: c.quantity, notes: c.notes || null })),
        }),
      })
      if (!res.ok) {
        const err = await res.json().catch(() => ({}))
        alert("Order failed: " + (err.error ?? "Please try again"))
        setSubmitting(false)
        return
      }
      setView("done")
    } catch {
      alert("Order failed. Check your connection and try again.")
    }
    setSubmitting(false)
  }

  const ACCENT = "#e05555"
  const inp: React.CSSProperties = { width: "100%", background: "#1a1a1a", border: "1px solid #2a2a2a", borderRadius: 8, padding: "8px 12px", color: "#fff", fontSize: 13, outline: "none", boxSizing: "border-box" }

  if (view === "done") return (
    <div style={{ minHeight: "100vh", background: "#030303", display: "flex", flexDirection: "column", alignItems: "center", justifyContent: "center", padding: 24, textAlign: "center" }}>
      <div style={{ fontSize: 56, marginBottom: 16 }}></div>
      <div style={{ fontSize: 22, fontWeight: 900, color: "#fff", marginBottom: 8 }}>Order Sent!</div>
      <div style={{ fontSize: 14, color: "#555", marginBottom: 4 }}>Your order has been sent to the kitchen.</div>
      <div style={{ fontSize: 13, color: "#444", marginBottom: 32 }}>Table {tableNumber} · {restaurantName}</div>
      <button onClick={() => { setCart([]); setView("menu") }}
        style={{ background: ACCENT, border: "none", borderRadius: 12, padding: "14px 32px", color: "#fff", fontSize: 15, fontWeight: 800, cursor: "pointer" }}>
        Order More
      </button>
    </div>
  )

  return (
    <div style={{ minHeight: "100vh", background: "#030303", color: "#fff", fontFamily: "-apple-system, sans-serif", paddingBottom: 100 }}>

      {/* Header */}
      <div style={{ background: "#080808", borderBottom: "1px solid #111", padding: "16px 20px", position: "sticky", top: 0, zIndex: 50 }}>
        <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", maxWidth: 600, margin: "0 auto" }}>
          <div>
            <div style={{ fontSize: 18, fontWeight: 900, color: "#fff" }}>{restaurantName}</div>
            <div style={{ fontSize: 12, color: "#555", marginTop: 2 }}>Table {tableNumber}</div>
          </div>
          {existingItems.length > 0 && (
            <div style={{ fontSize: 12, color: "#50c8a0", background: "#50c8a015", border: "1px solid #50c8a030", borderRadius: 8, padding: "4px 10px", fontWeight: 700 }}>
              {existingItems.length} item{existingItems.length !== 1 ? "s" : ""} already ordered
            </div>
          )}
        </div>
      </div>

      <div style={{ maxWidth: 600, margin: "0 auto", padding: "16px 16px 0" }}>

        {/* Search */}
        <input value={search} onChange={e => setSearch(e.target.value)}
          placeholder="Search menu..." style={{ ...inp, marginBottom: 12 }} />

        {/* Category tabs */}
        <div style={{ display: "flex", gap: 6, overflowX: "auto", paddingBottom: 12, marginBottom: 4 }}>
          {categories.map(c => (
            <button key={c} onClick={() => setActiveCategory(c)} style={{
              flexShrink: 0, padding: "6px 14px", borderRadius: 20,
              background: activeCategory === c ? ACCENT : "#111",
              border: `1px solid ${activeCategory === c ? ACCENT : "#1a1a1a"}`,
              color: activeCategory === c ? "#fff" : "#555",
              fontSize: 12, fontWeight: 700, cursor: "pointer",
            }}>{c}</button>
          ))}
        </div>

        {/* Menu items */}
        {filtered.length === 0 ? (
          <div style={{ textAlign: "center", padding: 48, color: "#444" }}>No items found</div>
        ) : (
          <div style={{ display: "flex", flexDirection: "column", gap: 8, marginTop: 8 }}>
            {filtered.map(item => {
              const inCart = cart.find(c => c.id === item.id)
              return (
                <div key={item.id} style={{ background: "#0a0a0a", border: `1px solid ${inCart ? ACCENT + "40" : "#111"}`, borderRadius: 14, padding: "14px 16px", display: "flex", alignItems: "center", gap: 12 }}>
                  <div style={{ flex: 1 }}>
                    <div style={{ fontSize: 14, fontWeight: 700, color: "#fff", marginBottom: 2 }}>{item.name}</div>
                    {item.description && <div style={{ fontSize: 12, color: "#555", marginBottom: 4 }}>{item.description}</div>}
                    <div style={{ fontSize: 14, fontWeight: 800, color: ACCENT }}>${Number(item.price).toFixed(2)}</div>
                  </div>
                  <div style={{ display: "flex", alignItems: "center", gap: 8, flexShrink: 0 }}>
                    {inCart ? (
                      <>
                        <button onClick={() => removeItem(item.id)}
                          style={{ width: 30, height: 30, borderRadius: "50%", background: "#1a1a1a", border: "1px solid #333", color: "#fff", fontSize: 18, cursor: "pointer", display: "flex", alignItems: "center", justifyContent: "center" }}>−</button>
                        <span style={{ fontSize: 16, fontWeight: 900, color: "#fff", minWidth: 20, textAlign: "center" }}>{inCart.quantity}</span>
                        <button onClick={() => addItem(item)}
                          style={{ width: 30, height: 30, borderRadius: "50%", background: ACCENT, border: "none", color: "#fff", fontSize: 18, cursor: "pointer", display: "flex", alignItems: "center", justifyContent: "center" }}>+</button>
                      </>
                    ) : (
                      <button onClick={() => addItem(item)}
                        style={{ width: 36, height: 36, borderRadius: "50%", background: ACCENT, border: "none", color: "#fff", fontSize: 22, cursor: "pointer", display: "flex", alignItems: "center", justifyContent: "center" }}>+</button>
                    )}
                  </div>
                </div>
              )
            })}
          </div>
        )}
      </div>

      {/* Sticky cart bar */}
      {cartCount > 0 && (
        <div style={{ position: "fixed", bottom: 0, left: 0, right: 0, padding: "12px 16px 28px", background: "linear-gradient(to top, #030303 60%, transparent)", zIndex: 50 }}>
          <div style={{ maxWidth: 600, margin: "0 auto" }}>
            <button onClick={() => setView("cart")}
              style={{ width: "100%", background: ACCENT, border: "none", borderRadius: 14, padding: "16px 20px", color: "#fff", fontSize: 15, fontWeight: 800, cursor: "pointer", display: "flex", alignItems: "center", justifyContent: "space-between" }}>
              <span style={{ background: "rgba(255,255,255,0.25)", borderRadius: 8, padding: "2px 10px", fontSize: 13, fontWeight: 900 }}>{cartCount}</span>
              <span>Review Order</span>
              <span>${total.toFixed(2)}</span>
            </button>
          </div>
        </div>
      )}

      {/* Cart modal */}
      {view === "cart" && (
        <div style={{ position: "fixed", inset: 0, background: "rgba(0,0,0,0.9)", zIndex: 200, display: "flex", alignItems: "flex-end", justifyContent: "center" }}>
          <div style={{ background: "#0d0d0d", border: "1px solid #1a1a1a", borderRadius: "20px 20px 0 0", padding: 24, width: "100%", maxWidth: 600, maxHeight: "85vh", overflowY: "auto" }}>
            <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: 20 }}>
              <div style={{ fontSize: 17, fontWeight: 900 }}>Your Order</div>
              <button onClick={() => setView("menu")} style={{ background: "#111", border: "1px solid #222", borderRadius: 8, width: 32, height: 32, color: "#888", cursor: "pointer", fontSize: 16 }}>×</button>
            </div>

            <div style={{ display: "flex", flexDirection: "column", gap: 10, marginBottom: 20 }}>
              {cart.map(item => (
                <div key={item.id} style={{ background: "#111", borderRadius: 12, padding: "12px 14px" }}>
                  <div style={{ display: "flex", alignItems: "center", gap: 10, marginBottom: item.notes ? 8 : 0 }}>
                    <div style={{ flex: 1 }}>
                      <div style={{ fontSize: 14, fontWeight: 700, color: "#fff" }}>{item.name}</div>
                      <div style={{ fontSize: 12, color: ACCENT, fontWeight: 700 }}>${(item.price * item.quantity).toFixed(2)}</div>
                    </div>
                    <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
                      <button onClick={() => removeItem(item.id)} style={{ width: 28, height: 28, borderRadius: "50%", background: "#1a1a1a", border: "1px solid #333", color: "#fff", fontSize: 16, cursor: "pointer", display: "flex", alignItems: "center", justifyContent: "center" }}>−</button>
                      <span style={{ fontSize: 15, fontWeight: 900, minWidth: 18, textAlign: "center" }}>{item.quantity}</span>
                      <button onClick={() => addItem(item)} style={{ width: 28, height: 28, borderRadius: "50%", background: ACCENT, border: "none", color: "#fff", fontSize: 16, cursor: "pointer", display: "flex", alignItems: "center", justifyContent: "center" }}>+</button>
                    </div>
                  </div>
                  {notesFor === item.id ? (
                    <div style={{ display: "flex", gap: 6, marginTop: 8 }}>
                      <input value={noteText} onChange={e => setNoteText(e.target.value)}
                        placeholder="e.g. no onions, extra sauce..." style={{ flex: 1, background: "#1a1a1a", border: "1px solid #333", borderRadius: 6, padding: "6px 10px", color: "#fff", fontSize: 12, outline: "none" }} />
                      <button onClick={() => { setNotes(item.id, noteText); setNotesFor(null) }}
                        style={{ background: ACCENT, border: "none", borderRadius: 6, padding: "6px 12px", color: "#fff", fontSize: 12, fontWeight: 700, cursor: "pointer" }}>Save</button>
                    </div>
                  ) : (
                    <button onClick={() => { setNotesFor(item.id); setNoteText(item.notes) }}
                      style={{ fontSize: 11, color: item.notes ? "#50c8a0" : "#444", background: "none", border: "none", cursor: "pointer", padding: "4px 0", fontWeight: 600 }}>
                      {item.notes ? ` ${item.notes}` : "+ Add note"}
                    </button>
                  )}
                </div>
              ))}
            </div>

            <div style={{ borderTop: "1px solid #1a1a1a", paddingTop: 16, marginBottom: 16, display: "flex", justifyContent: "space-between", fontSize: 16, fontWeight: 800 }}>
              <span>Total</span>
              <span style={{ color: ACCENT }}>${total.toFixed(2)}</span>
            </div>

            <button onClick={submitOrder} disabled={submitting}
              style={{ width: "100%", background: ACCENT, border: "none", borderRadius: 14, padding: "16px 0", color: "#fff", fontSize: 15, fontWeight: 800, cursor: "pointer", opacity: submitting ? 0.7 : 1 }}>
              {submitting ? "Sending to Kitchen..." : "Place Order →"}
            </button>
          </div>
        </div>
      )}
    </div>
  )
}
