"use client"

import { useEffect, useRef, useState } from "react"
import { supabase } from "@/lib/supabase"
import { Camera, Upload, X, ChevronDown, ChevronUp, Trash2 } from "lucide-react"

interface ExpensesProps {
  businessType: string
  accent: string
}

interface Expense {
  id: string; vendor_name: string; receipt_date: string; total_amount: number
  items: any[]; receipt_url: string | null; created_at: string
}

const CATEGORIES = ["All","Food & Ingredients","Grooming Supplies","Cleaning Supplies","Equipment","Packaging","Personal Care Products","Office Supplies","Other"]

function fmtDate(d: string) {
  const [y,m,day] = d.split("-").map(Number)
  return new Date(y,m-1,day).toLocaleDateString("en-US",{month:"short",day:"numeric",year:"numeric"})
}

export default function ExpensesPage({ businessType, accent }: ExpensesProps) {
  const [expenses, setExpenses] = useState<Expense[]>([])
  const [loading, setLoading] = useState(true)
  const [scanning, setScanning] = useState(false)
  const [scanResult, setScanResult] = useState<any>(null)
  const [scanError, setScanError] = useState("")
  const [tenantId, setTenantId] = useState<string|null>(null)
  const [token, setToken] = useState("")
  const [catFilter, setCatFilter] = useState("All")
  const [expandedId, setExpandedId] = useState<string|null>(null)
  const fileRef = useRef<HTMLInputElement>(null)

  useEffect(() => {
    supabase.auth.getSession().then(async ({ data: { session } }) => {
      if (!session) return
      setToken(session.access_token)
      const { data: prof } = await supabase.from("profiles").select("tenant_id").eq("id", session.user.id).single()
      const tid = prof?.tenant_id ?? null
      setTenantId(tid)
      if (tid) await loadExpenses(tid)
    })
  }, [])

  async function loadExpenses(tid: string) {
    setLoading(true)
    const { data } = await supabase.from("expenses")
      .select("*").eq("tenant_id", tid)
      .order("receipt_date", { ascending: false }).limit(200)
    setExpenses(data ?? [])
    setLoading(false)
  }

  async function deleteExpense(id: string) {
    if (!confirm("Delete this receipt?")) return
    await supabase.from("expenses").delete().eq("id", id)
    setExpenses(prev => prev.filter(e => e.id !== id))
    setExpandedId(null)
  }

  async function scanReceipt(file: File) {
    setScanning(true); setScanError(""); setScanResult(null)
    const form = new FormData()
    form.append("file", file)
    form.append("tenantId", tenantId ?? "")
    form.append("businessType", businessType)
    try {
      const res = await fetch("/api/expenses/scan", {
        method: "POST",
        headers: { Authorization: `Bearer ${token}` },
        body: form,
      })
      const json = await res.json()
      if (!res.ok) throw new Error(json.error)
      setScanResult(json.expense)
      if (tenantId) await loadExpenses(tenantId)
    } catch (e: any) {
      setScanError(e.message)
    }
    setScanning(false)
  }

  // Aggregate stats
  const totalSpend = expenses.reduce((s, e) => s + (e.total_amount ?? 0), 0)
  const thisMonthStr = `${new Date().getFullYear()}-${String(new Date().getMonth()+1).padStart(2,"0")}`
  const monthExpenses = expenses.filter(e => e.receipt_date?.startsWith(thisMonthStr))
  const monthSpend = monthExpenses.reduce((s, e) => s + (e.total_amount ?? 0), 0)

  // Category breakdown from all items
  const catTotals: Record<string, number> = {}
  expenses.forEach(e => {
    (e.items ?? []).forEach((item: any) => {
      const cat = item.category || "Other"
      catTotals[cat] = (catTotals[cat] ?? 0) + (item.total ?? 0)
    })
  })
  const catSorted = Object.entries(catTotals).sort((a,b)=>b[1]-a[1])

  // Filter expenses by category
  const filteredExpenses = catFilter === "All" ? expenses : expenses.filter(e =>
    (e.items ?? []).some((item: any) => item.category === catFilter)
  )

  const accentBg = accent + "18"
  const accentBorder = accent + "44"

  return (
    <div style={{ maxWidth: 900, margin: "0 auto", padding: "20px 16px 80px" }}>

      {/* Header */}
      <div style={{ display: "flex", alignItems: "flex-start", justifyContent: "space-between", marginBottom: 24, flexWrap: "wrap", gap: 12 }}>
        <div>
          <h1 style={{ fontSize: 22, fontWeight: 900, margin: 0 }}>Expense Tracker</h1>
          <p style={{ color: "#555", fontSize: 13, margin: "4px 0 0" }}>Snap a receipt — AI extracts every item automatically</p>
        </div>
        <div style={{ display: "flex", gap: 8 }}>
          <label style={{ display: "flex", alignItems: "center", gap: 6, background: accent, border: "none", borderRadius: 10, padding: "10px 16px", color: "#fff", fontSize: 13, fontWeight: 700, cursor: "pointer" }}>
            <Camera size={14} /> Scan Receipt
            <input ref={fileRef} type="file" accept="image/*" capture="environment" style={{ display: "none" }}
              onChange={e => { const f = e.target.files?.[0]; if (f) scanReceipt(f); e.target.value = "" }} />
          </label>
          <label style={{ display: "flex", alignItems: "center", gap: 6, background: "#111", border: `1px solid ${accentBorder}`, borderRadius: 10, padding: "10px 16px", color: accent, fontSize: 13, fontWeight: 700, cursor: "pointer" }}>
            <Upload size={14} /> Upload
            <input type="file" accept="image/*" style={{ display: "none" }}
              onChange={e => { const f = e.target.files?.[0]; if (f) scanReceipt(f); e.target.value = "" }} />
          </label>
        </div>
      </div>

      {/* Scanning state */}
      {scanning && (
        <div style={{ background: accentBg, border: `1px solid ${accentBorder}`, borderRadius: 14, padding: "20px 24px", marginBottom: 20, textAlign: "center" }}>
          <div style={{ fontSize: 24, marginBottom: 8 }}></div>
          <div style={{ fontSize: 14, fontWeight: 700, color: accent }}>AI Reading Receipt...</div>
          <div style={{ fontSize: 12, color: "#666", marginTop: 4 }}>Extracting items, quantities and prices</div>
        </div>
      )}

      {scanError && (
        <div style={{ background: "#e0555520", border: "1px solid #e05555", borderRadius: 10, padding: "12px 16px", color: "#e05555", fontSize: 13, marginBottom: 20, display: "flex", justifyContent: "space-between", alignItems: "center" }}>
          {scanError}
          <button onClick={() => setScanError("")} style={{ background: "none", border: "none", color: "#e05555", cursor: "pointer" }}><X size={14}/></button>
        </div>
      )}

      {scanResult && (
        <div style={{ background: "#0a1a0a", border: "1px solid #50c8a044", borderRadius: 14, padding: "16px 20px", marginBottom: 20 }}>
          <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: 12 }}>
            <div style={{ fontSize: 14, fontWeight: 800, color: "#50c8a0" }}> Receipt Scanned Successfully</div>
            <button onClick={() => setScanResult(null)} style={{ background: "none", border: "none", color: "#555", cursor: "pointer" }}><X size={14}/></button>
          </div>
          <div style={{ display: "flex", flexWrap: "wrap", gap: 12, fontSize: 13, color: "#888" }}>
            <span><b style={{ color: "#fff" }}>{scanResult.vendor_name}</b></span>
            <span>{fmtDate(scanResult.receipt_date)}</span>
            <span style={{ color: "#50c8a0", fontWeight: 800 }}>${Number(scanResult.total_amount).toFixed(2)}</span>
            <span>{(scanResult.items ?? []).length} items extracted</span>
          </div>
        </div>
      )}

      {/* Stats */}
      <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(140px,1fr))", gap: 10, marginBottom: 24 }}>
        {[
          { label: "This Month", value: `$${monthSpend.toFixed(0)}`, color: accent },
          { label: "Total Logged", value: `$${totalSpend.toFixed(0)}`, color: "#4a9edd" },
          { label: "Receipts", value: String(expenses.length), color: "#50c8a0" },
          { label: "Avg per Receipt", value: expenses.length ? `$${(totalSpend/expenses.length).toFixed(0)}` : "$0", color: "#e07030" },
        ].map(s => (
          <div key={s.label} style={{ background: "#0a0a0a", border: "1px solid #111", borderRadius: 12, padding: "14px 16px" }}>
            <div style={{ fontSize: 22, fontWeight: 900, color: s.color, marginBottom: 4 }}>{s.value}</div>
            <div style={{ fontSize: 10, color: "#555", fontWeight: 700, textTransform: "uppercase", letterSpacing: 0.4 }}>{s.label}</div>
          </div>
        ))}
      </div>

      {/* Spending by category */}
      {catSorted.length > 0 && (
        <div style={{ background: "#0a0a0a", border: "1px solid #111", borderRadius: 14, padding: "16px 20px", marginBottom: 20 }}>
          <div style={{ fontSize: 11, color: "#555", fontWeight: 700, textTransform: "uppercase", letterSpacing: 0.5, marginBottom: 14 }}>Spending by Category</div>
          <div style={{ display: "flex", flexDirection: "column", gap: 8 }}>
            {catSorted.slice(0, 8).map(([cat, total]) => {
              const pct = Math.round((total / totalSpend) * 100)
              return (
                <div key={cat} style={{ display: "flex", alignItems: "center", gap: 10 }}>
                  <div style={{ width: 120, flexShrink: 0, fontSize: 12, color: "#888", overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>{cat}</div>
                  <div style={{ flex: 1, height: 6, background: "#111", borderRadius: 3, overflow: "hidden" }}>
                    <div style={{ height: "100%", width: `${pct}%`, background: accent, borderRadius: 3, transition: "width 0.4s" }} />
                  </div>
                  <div style={{ minWidth: 70, textAlign: "right", fontSize: 12, fontWeight: 700, color: "#fff" }}>${total.toFixed(0)} <span style={{ color: "#444" }}>{pct}%</span></div>
                </div>
              )
            })}
          </div>
        </div>
      )}

      {/* Category filter */}
      <div style={{ display: "flex", gap: 6, flexWrap: "wrap", marginBottom: 16 }}>
        {CATEGORIES.filter(c => c === "All" || catTotals[c]).map(c => (
          <button key={c} onClick={() => setCatFilter(c)} style={{
            background: catFilter === c ? accentBg : "#111",
            border: `1px solid ${catFilter === c ? accentBorder : "#1a1a1a"}`,
            borderRadius: 20, padding: "5px 12px", color: catFilter === c ? accent : "#555",
            fontSize: 11, fontWeight: 700, cursor: "pointer",
          }}>{c}</button>
        ))}
      </div>

      {/* Expense list */}
      {loading ? (
        <div style={{ textAlign: "center", padding: 40, color: "#555", fontSize: 14 }}>Loading expenses...</div>
      ) : filteredExpenses.length === 0 ? (
        <div style={{ background: "#0a0a0a", border: "1px solid #111", borderRadius: 14, padding: 40, textAlign: "center" }}>
          <div style={{ fontSize: 28, marginBottom: 8 }}></div>
          <div style={{ fontSize: 14, color: "#555", marginBottom: 4 }}>No expenses logged yet</div>
          <div style={{ fontSize: 12, color: "#333" }}>Tap "Scan Receipt" to snap your first bill</div>
        </div>
      ) : (
        <div style={{ display: "flex", flexDirection: "column", gap: 8 }}>
          {filteredExpenses.map(exp => {
            const isOpen = expandedId === exp.id
            const filteredItems = catFilter === "All" ? (exp.items ?? []) : (exp.items ?? []).filter((item: any) => item.category === catFilter)
            return (
              <div key={exp.id} style={{ background: "#0a0a0a", border: "1px solid #111", borderRadius: 12, overflow: "hidden" }}>
                <div onClick={() => setExpandedId(isOpen ? null : exp.id)}
                  style={{ padding: "14px 16px", display: "flex", alignItems: "center", gap: 12, cursor: "pointer" }}>
                  <div style={{ flex: 1 }}>
                    <div style={{ display: "flex", alignItems: "center", gap: 8, marginBottom: 3 }}>
                      <span style={{ fontSize: 14, fontWeight: 800, color: "#fff" }}>{exp.vendor_name}</span>
                      <span style={{ fontSize: 11, color: "#555" }}>{fmtDate(exp.receipt_date)}</span>
                    </div>
                    <div style={{ fontSize: 12, color: "#666" }}>{(exp.items ?? []).length} items</div>
                  </div>
                  <div style={{ fontSize: 18, fontWeight: 900, color: accent }}>${Number(exp.total_amount).toFixed(2)}</div>
                  {isOpen ? <ChevronUp size={14} color="#555"/> : <ChevronDown size={14} color="#555"/>}
                </div>

                {isOpen && (
                  <div style={{ borderTop: "1px solid #111", padding: "12px 16px" }}>
                    {exp.receipt_url && (
                      <a href={exp.receipt_url} target="_blank" rel="noreferrer"
                        style={{ display: "inline-block", marginBottom: 12, fontSize: 11, color: accent, textDecoration: "none", background: accentBg, border: `1px solid ${accentBorder}`, borderRadius: 6, padding: "4px 10px" }}>
                        View Receipt Image ↗
                      </a>
                    )}
                    <div style={{ display: "grid", gridTemplateColumns: "1fr 44px 56px 56px", gap: "8px 8px", fontSize: 12, marginBottom: 4 }}>
                      <div style={{ color: "#444", fontWeight: 700 }}>Item</div>
                      <div style={{ color: "#444", fontWeight: 700, textAlign: "right" }}>Qty</div>
                      <div style={{ color: "#444", fontWeight: 700, textAlign: "right" }}>Unit $</div>
                      <div style={{ color: "#444", fontWeight: 700, textAlign: "right" }}>Total</div>
                    </div>
                    <div style={{ height: 1, background: "#111", marginBottom: 8 }} />
                    {filteredItems.map((item: any, i: number) => (
                      <div key={i} style={{ display: "grid", gridTemplateColumns: "1fr 44px 56px 56px", gap: "6px 8px", fontSize: 12, padding: "4px 0", borderBottom: "1px solid #0d0d0d" }}>
                        <div style={{ minWidth: 0 }}>
                          <div style={{ color: "#ccc", overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>{item.name}</div>
                          {item.category && <div style={{ fontSize: 10, color: "#444" }}>{item.category}</div>}
                        </div>
                        <div style={{ color: "#888", textAlign: "right" }}>{item.quantity}</div>
                        <div style={{ color: "#888", textAlign: "right" }}>${Number(item.unit_price ?? 0).toFixed(2)}</div>
                        <div style={{ color: "#fff", fontWeight: 700, textAlign: "right" }}>${Number(item.total ?? 0).toFixed(2)}</div>
                      </div>
                    ))}
                    <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginTop: 10, paddingTop: 8, borderTop: "1px solid #111" }}>
                      <button onClick={() => deleteExpense(exp.id)} style={{ background: "none", border: "none", color: "#444", cursor: "pointer", display: "flex", alignItems: "center", gap: 5, fontSize: 12, padding: 0 }}>
                        <Trash2 size={13} /> Delete receipt
                      </button>
                      <span style={{ fontSize: 14, fontWeight: 900, color: accent }}>Total: ${Number(exp.total_amount).toFixed(2)}</span>
                    </div>
                  </div>
                )}
              </div>
            )
          })}
        </div>
      )}
    </div>
  )
}
