"use client"

import { useEffect, useState } from "react"
import { supabase } from "@/lib/supabase"

interface Invoice {
  id: string; user_id: string; client_name: string; client_email: string; client_phone: string
  job_title: string; line_items: { description: string; amount: number }[]; tax_rate: number
  status: string; due_date: string; notes: string; created_at: string
}

const statusColor: Record<string, string> = { draft: "#888", sent: "#4a9edd", paid: "#50c8a0", overdue: "#e05555" }
const inputStyle = { background: "#111", border: "1px solid #222", borderRadius: 8, padding: "10px 12px", color: "#fff", fontSize: 14, width: "100%", outline: "none" } as const

export default function ContractorInvoices() {
  const [invoices, setInvoices] = useState<Invoice[]>([])
  const [userId, setUserId] = useState("")
  const [showAdd, setShowAdd] = useState(false)
  const [viewing, setViewing] = useState<Invoice | null>(null)
  const [form, setForm] = useState({ client_name: "", client_email: "", client_phone: "", job_title: "", tax_rate: "0", due_date: "", notes: "", status: "draft" })
  const [lineItems, setLineItems] = useState([{ description: "", amount: "" }])

  useEffect(() => {
    supabase.auth.getUser().then(({ data }) => {
      if (!data.user) return
      setUserId(data.user.id)
      supabase.from("contractor_invoices").select("*").eq("user_id", data.user.id).order("created_at", { ascending: false })
        .then(({ data: rows }) => setInvoices(rows ?? []))
    })
  }, [])

  function subtotal(items: { description: string; amount: number }[]) {
    return items.reduce((s, i) => s + (i.amount || 0), 0)
  }
  function total(inv: Invoice) {
    const sub = subtotal(inv.line_items)
    return sub + sub * (inv.tax_rate / 100)
  }

  async function createInvoice(e: React.FormEvent) {
    e.preventDefault()
    const items = lineItems.filter(i => i.description).map(i => ({ description: i.description, amount: parseFloat(i.amount) || 0 }))
    const { data } = await supabase.from("contractor_invoices").insert([{
      ...form, user_id: userId, tax_rate: parseFloat(form.tax_rate) || 0, line_items: items
    }]).select().single()
    if (data) { setInvoices(prev => [data, ...prev]); setShowAdd(false); setLineItems([{ description: "", amount: "" }]) }
  }

  async function updateStatus(id: string, status: string) {
    await supabase.from("contractor_invoices").update({ status }).eq("id", id)
    setInvoices(prev => prev.map(i => i.id === id ? { ...i, status } : i))
  }

  function printInvoice(inv: Invoice) {
    const sub = subtotal(inv.line_items)
    const tax = sub * (inv.tax_rate / 100)
    const tot = sub + tax
    const w = window.open("", "_blank")
    w?.document.write(`<html><head><title>Invoice</title><style>body{font-family:Arial;padding:40px;color:#111}h1{color:#1a3a5c}.items{width:100%;border-collapse:collapse;margin:20px 0}.items td,.items th{border:1px solid #ddd;padding:10px;text-align:left}.total{text-align:right;margin-top:20px;font-size:18px;font-weight:bold}</style></head><body>
      <h1>Invoice</h1>
      <p><strong>To:</strong> ${inv.client_name}</p>
      ${inv.client_email ? `<p><strong>Email:</strong> ${inv.client_email}</p>` : ""}
      ${inv.client_phone ? `<p><strong>Phone:</strong> ${inv.client_phone}</p>` : ""}
      <p><strong>Job:</strong> ${inv.job_title}</p>
      <p><strong>Due Date:</strong> ${inv.due_date || "On receipt"}</p>
      <p><strong>Date:</strong> ${new Date(inv.created_at).toLocaleDateString()}</p>
      <table class="items"><tr><th>Description</th><th>Amount</th></tr>
      ${inv.line_items.map(i => `<tr><td>${i.description}</td><td>$${i.amount.toFixed(2)}</td></tr>`).join("")}
      </table>
      <p style="text-align:right">Subtotal: $${sub.toFixed(2)}</p>
      ${inv.tax_rate > 0 ? `<p style="text-align:right">Tax (${inv.tax_rate}%): $${tax.toFixed(2)}</p>` : ""}
      <div class="total">Total: $${tot.toFixed(2)}</div>
      ${inv.notes ? `<p style="margin-top:20px;color:#666">${inv.notes}</p>` : ""}
      </body></html>`)
    w?.document.close()
    w?.print()
  }

  return (
    <div style={{ padding: 32 }}>
      <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: 28 }}>
        <div>
          <h1 style={{ fontSize: 24, fontWeight: 800, marginBottom: 4 }}>Invoices</h1>
          <p style={{ color: "#555", fontSize: 14 }}>Create and manage client invoices</p>
        </div>
        <button onClick={() => setShowAdd(!showAdd)} style={{ background: "#1a3a5c", border: "none", borderRadius: 10, padding: "10px 20px", color: "#fff", fontSize: 14, fontWeight: 700, cursor: "pointer" }}>+ New Invoice</button>
      </div>

      {showAdd && (
        <div style={{ background: "#0a0a0a", border: "1px solid #1a3a5c", borderRadius: 14, padding: 24, marginBottom: 24 }}>
          <h3 style={{ fontSize: 15, fontWeight: 700, marginBottom: 18 }}>New Invoice</h3>
          <form onSubmit={createInvoice} style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 14 }}>
            {[
              { label: "Client Name", key: "client_name", type: "text", required: true },
              { label: "Client Email", key: "client_email", type: "email", required: false },
              { label: "Client Phone", key: "client_phone", type: "text", required: false },
              { label: "Job / Description", key: "job_title", type: "text", required: true },
              { label: "Tax Rate (%)", key: "tax_rate", type: "number", required: false },
              { label: "Due Date", key: "due_date", type: "date", required: false },
            ].map(({ label, key, type, required }) => (
              <div key={key} style={{ display: "flex", flexDirection: "column", gap: 6 }}>
                <label style={{ color: "#888", fontSize: 12, fontWeight: 600 }}>{label}</label>
                <input required={required} type={type} style={inputStyle} value={(form as any)[key]}
                  onChange={e => setForm(p => ({ ...p, [key]: e.target.value }))} />
              </div>
            ))}
            <div style={{ gridColumn: "1 / -1" }}>
              <label style={{ color: "#888", fontSize: 12, fontWeight: 600, display: "block", marginBottom: 10 }}>Line Items</label>
              {lineItems.map((item, i) => (
                <div key={i} style={{ display: "grid", gridTemplateColumns: "1fr auto auto", gap: 8, marginBottom: 8 }}>
                  <input placeholder="Description" style={inputStyle} value={item.description}
                    onChange={e => setLineItems(prev => prev.map((li, idx) => idx === i ? { ...li, description: e.target.value } : li))} />
                  <input placeholder="$0.00" type="number" style={{ ...inputStyle, width: 100 }} value={item.amount}
                    onChange={e => setLineItems(prev => prev.map((li, idx) => idx === i ? { ...li, amount: e.target.value } : li))} />
                  <button type="button" onClick={() => setLineItems(prev => prev.filter((_, idx) => idx !== i))}
                    style={{ background: "#111", border: "1px solid #333", borderRadius: 8, padding: "0 12px", color: "#555", cursor: "pointer" }}>×</button>
                </div>
              ))}
              <button type="button" onClick={() => setLineItems(prev => [...prev, { description: "", amount: "" }])}
                style={{ background: "transparent", border: "1px dashed #333", borderRadius: 8, padding: "8px 16px", color: "#555", fontSize: 13, cursor: "pointer" }}>+ Add Line Item</button>
              <div style={{ textAlign: "right", marginTop: 10, fontSize: 14, color: "#50c8a0", fontWeight: 700 }}>
                Total: ${(lineItems.reduce((s, i) => s + (parseFloat(i.amount) || 0), 0) * (1 + (parseFloat(form.tax_rate) || 0) / 100)).toFixed(2)}
              </div>
            </div>
            <div style={{ gridColumn: "1 / -1", display: "flex", flexDirection: "column", gap: 6 }}>
              <label style={{ color: "#888", fontSize: 12, fontWeight: 600 }}>Notes</label>
              <input style={inputStyle} value={form.notes} onChange={e => setForm(p => ({ ...p, notes: e.target.value }))} />
            </div>
            <div style={{ gridColumn: "1 / -1", display: "flex", gap: 10 }}>
              <button type="submit" style={{ background: "#1a3a5c", border: "none", borderRadius: 8, padding: "10px 20px", color: "#fff", fontSize: 14, fontWeight: 700, cursor: "pointer" }}>Create Invoice</button>
              <button type="button" onClick={() => setShowAdd(false)} style={{ background: "#111", border: "1px solid #222", borderRadius: 8, padding: "10px 20px", color: "#888", fontSize: 14, cursor: "pointer" }}>Cancel</button>
            </div>
          </form>
        </div>
      )}

      {invoices.length === 0 && <div style={{ background: "#0a0a0a", border: "1px solid #111", borderRadius: 14, padding: 40, textAlign: "center" }}><p style={{ color: "#555", fontSize: 14 }}>No invoices yet.</p></div>}

      <div style={{ display: "flex", flexDirection: "column", gap: 10 }}>
        {invoices.map(inv => {
          const tot = total(inv)
          return (
            <div key={inv.id} style={{ background: "#0a0a0a", border: "1px solid #111", borderRadius: 12, padding: 20, display: "flex", justifyContent: "space-between", alignItems: "center" }}>
              <div>
                <div style={{ display: "flex", alignItems: "center", gap: 10, marginBottom: 6 }}>
                  <span style={{ fontSize: 15, fontWeight: 700, color: "#fff" }}>{inv.job_title}</span>
                  <span style={{ background: (statusColor[inv.status] ?? "#555") + "22", color: statusColor[inv.status] ?? "#888", padding: "2px 10px", borderRadius: 20, fontSize: 11, fontWeight: 700, textTransform: "capitalize" }}>{inv.status}</span>
                </div>
                <div style={{ color: "#666", fontSize: 13 }}>{inv.client_name} {inv.client_email && `· ${inv.client_email}`}</div>
                {inv.due_date && <div style={{ color: "#666", fontSize: 13, marginTop: 2 }}>Due: {inv.due_date}</div>}
              </div>
              <div style={{ display: "flex", flexDirection: "column", alignItems: "flex-end", gap: 8, marginLeft: 20 }}>
                <span style={{ fontSize: 20, fontWeight: 800, color: "#50c8a0" }}>${tot.toFixed(2)}</span>
                <div style={{ display: "flex", gap: 6 }}>
                  {inv.status === "draft" && <button onClick={() => updateStatus(inv.id, "sent")} style={{ background: "#4a9edd22", border: "1px solid #4a9edd", borderRadius: 7, padding: "5px 10px", color: "#4a9edd", fontSize: 11, fontWeight: 700, cursor: "pointer" }}>Mark Sent</button>}
                  {inv.status === "sent" && <button onClick={() => updateStatus(inv.id, "paid")} style={{ background: "#50c8a022", border: "1px solid #50c8a0", borderRadius: 7, padding: "5px 10px", color: "#50c8a0", fontSize: 11, fontWeight: 700, cursor: "pointer" }}>Mark Paid</button>}
                  <button onClick={() => printInvoice(inv)} style={{ background: "#111", border: "1px solid #333", borderRadius: 7, padding: "5px 10px", color: "#888", fontSize: 11, cursor: "pointer" }}>Print</button>
                </div>
              </div>
            </div>
          )
        })}
      </div>
    </div>
  )
}
