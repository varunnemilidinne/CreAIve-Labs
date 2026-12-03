"use client";

import { useEffect, useState, useCallback } from "react";
import { useRouter } from "next/navigation";
import { supabase } from "@/lib/supabase";

interface PerishableItem {
  id?: string;
  item_id: string;
  product_name: string;
  category: string;
  batch_number: string;
  quantity_on_hand: number;
  unit: string;
  expiry_date: string;
  received_date: string;
  storage_location: string;
  supplier_id: string;
  alert_sent: boolean;
  status: string;
  notes: string;
  tenant_id?: string;
}

const EMPTY_FORM: Omit<PerishableItem, "id" | "tenant_id"> = {
  item_id: "",
  product_name: "",
  category: "",
  batch_number: "",
  quantity_on_hand: 0,
  unit: "",
  expiry_date: "",
  received_date: "",
  storage_location: "",
  supplier_id: "",
  alert_sent: false,
  status: "active",
  notes: "",
};

const CATEGORIES = ["Dairy", "Produce", "Meat", "Bakery", "Frozen", "Beverages", "Spices", "Snacks", "Condiments", "Other"];
const STATUSES = ["active", "expiring_soon", "expired", "disposed", "returned"];
const UNITS = ["kg", "g", "L", "mL", "pcs", "box", "pack", "dozen"];

export default function ExpiryTrackerPage() {
  const router = useRouter();
  const [tenantId, setTenantId] = useState<string | null>(null);
  const [items, setItems] = useState<PerishableItem[]>([]);
  const [filtered, setFiltered] = useState<PerishableItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [search, setSearch] = useState("");
  const [dateFrom, setDateFrom] = useState("");
  const [dateTo, setDateTo] = useState("");
  const [statusFilter, setStatusFilter] = useState("all");
  const [showModal, setShowModal] = useState(false);
  const [form, setForm] = useState(EMPTY_FORM);
  const [formError, setFormError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const [deleteId, setDeleteId] = useState<string | null>(null);
  const [deleting, setDeleting] = useState(false);

  useEffect(() => {
    (async () => {
      const { data: { user } } = await supabase.auth.getUser();
      if (!user) { router.push("/login"); return; }
      setTenantId(user.id);
    })();
  }, [router]);

  const fetchItems = useCallback(async () => {
    if (!tenantId) return;
    setLoading(true);
    setError(null);
    try {
      const { data, error: err } = await supabase
        .from("perishable_items")
        .select("*")
        .eq("tenant_id", tenantId)
        .order("expiry_date", { ascending: true });
      if (err) throw err;
      setItems(data || []);
    } catch (e: unknown) {
      setError(e instanceof Error ? e.message : "Failed to load items");
    } finally {
      setLoading(false);
    }
  }, [tenantId]);

  useEffect(() => { if (tenantId) fetchItems(); }, [tenantId, fetchItems]);

  useEffect(() => {
    let result = [...items];
    if (search) {
      const s = search.toLowerCase();
      result = result.filter(i =>
        i.product_name.toLowerCase().includes(s) ||
        i.batch_number.toLowerCase().includes(s) ||
        i.category.toLowerCase().includes(s) ||
        i.storage_location.toLowerCase().includes(s)
      );
    }
    if (statusFilter !== "all") result = result.filter(i => i.status === statusFilter);
    if (dateFrom) result = result.filter(i => i.expiry_date >= dateFrom);
    if (dateTo) result = result.filter(i => i.expiry_date <= dateTo);
    setFiltered(result);
  }, [items, search, statusFilter, dateFrom, dateTo]);

  const getDaysUntilExpiry = (expiry: string) => {
    const today = new Date();
    today.setHours(0, 0, 0, 0);
    const exp = new Date(expiry);
    return Math.ceil((exp.getTime() - today.getTime()) / (1000 * 60 * 60 * 24));
  };

  const getExpiryColor = (expiry: string, status: string) => {
    if (status === "expired" || status === "disposed") return "#EF4444";
    const days = getDaysUntilExpiry(expiry);
    if (days < 0) return "#EF4444";
    if (days <= 3) return "#FF6B00";
    if (days <= 7) return "#F59E0B";
    return "#22C55E";
  };

  const getStatusBadgeStyle = (status: string): React.CSSProperties => {
    const colors: Record<string, string> = {
      active: "#22C55E",
      expiring_soon: "#F59E0B",
      expired: "#EF4444",
      disposed: "#6B7280",
      returned: "#3B82F6",
    };
    return {
      background: `${colors[status] || "#555"}22`,
      color: colors[status] || "#555",
      border: `1px solid ${colors[status] || "#555"}44`,
      padding: "2px 10px",
      borderRadius: "20px",
      fontSize: "11px",
      fontWeight: 600,
      textTransform: "uppercase" as const,
      letterSpacing: "0.05em",
    };
  };

  const handleSave = async () => {
    if (!tenantId) return;
    if (!form.product_name.trim()) { setFormError("Product name is required"); return; }
    if (!form.expiry_date) { setFormError("Expiry date is required"); return; }
    if (!form.batch_number.trim()) { setFormError("Batch number is required"); return; }
    setSaving(true);
    setFormError(null);
    try {
      const payload = { ...form, tenant_id: tenantId };
      const { error: err } = await supabase.from("perishable_items").insert(payload);
      if (err) throw err;
      setShowModal(false);
      setForm(EMPTY_FORM);
      await fetchItems();
    } catch (e: unknown) {
      setFormError(e instanceof Error ? e.message : "Failed to save");
    } finally {
      setSaving(false);
    }
  };

  const handleDelete = async (id: string) => {
    if (!tenantId) return;
    setDeleting(true);
    try {
      const { error: err } = await supabase
        .from("perishable_items")
        .delete()
        .eq("id", id)
        .eq("tenant_id", tenantId);
      if (err) throw err;
      setDeleteId(null);
      await fetchItems();
    } catch (e: unknown) {
      setError(e instanceof Error ? e.message : "Delete failed");
    } finally {
      setDeleting(false);
    }
  };

  const exportCSV = () => {
    const headers = ["Item ID", "Product Name", "Category", "Batch Number", "Quantity", "Unit", "Expiry Date", "Received Date", "Storage Location", "Supplier ID", "Alert Sent", "Status", "Notes"];
    const rows = filtered.map(i => [
      i.item_id, i.product_name, i.category, i.batch_number,
      i.quantity_on_hand, i.unit, i.expiry_date, i.received_date,
      i.storage_location, i.supplier_id, i.alert_sent, i.status, i.notes
    ]);
    const csv = [headers, ...rows].map(r => r.map(c => `"${String(c).replace(/"/g, '""')}"`).join(",")).join("\n");
    const blob = new Blob([csv], { type: "text/csv" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a"); a.href = url; a.download = "expiry_tracker.csv"; a.click();
    URL.revokeObjectURL(url);
  };

  const inputStyle: React.CSSProperties = {
    background: "#111", border: "1px solid #222", borderRadius: 8,
    color: "#fff", padding: "10px 14px", fontSize: 14, width: "100%", outline: "none",
  };
  const labelStyle: React.CSSProperties = { color: "#888", fontSize: 12, marginBottom: 4, display: "block" };
  const btnPrimary: React.CSSProperties = {
    background: "#FF6B00", color: "#fff", border: "none", borderRadius: 8,
    padding: "10px 20px", fontSize: 14, fontWeight: 600, cursor: "pointer",
  };
  const btnSecondary: React.CSSProperties = {
    background: "#111", color: "#aaa", border: "1px solid #222", borderRadius: 8,
    padding: "10px 20px", fontSize: 14, fontWeight: 600, cursor: "pointer",
  };
  const btnDanger: React.CSSProperties = {
    background: "#EF444422", color: "#EF4444", border: "1px solid #EF444444", borderRadius: 6,
    padding: "4px 12px", fontSize: 12, fontWeight: 600, cursor: "pointer",
  };

  const expiringSoon = items.filter(i => { const d = getDaysUntilExpiry(i.expiry_date); return d >= 0 && d <= 7 && i.status === "active"; }).length;
  const expired = items.filter(i => i.status === "expired" || getDaysUntilExpiry(i.expiry_date) < 0).length;

  return (
    <div style={{ minHeight: "100vh", background: "#030303", color: "#fff", fontFamily: "'Inter', sans-serif" }}>
      {/* Header */}
      <div style={{ borderBottom: "1px solid #111", padding: "24px 32px", display: "flex", alignItems: "center", justifyContent: "space-between" }}>
        <div>
          <div style={{ display: "flex", alignItems: "center", gap: 12 }}>
            <div style={{ width: 36, height: 36, borderRadius: 8, background: "#FF6B0022", border: "1px solid #FF6B0044", display: "flex", alignItems: "center", justifyContent: "center", fontSize: 18 }}>🥬</div>
            <div>
              <h1 style={{ fontSize: 22, fontWeight: 700, margin: 0, color: "#fff" }}>Expiry Tracker</h1>
              <p style={{ fontSize: 12, color: "#555", margin: 0 }}>Perishables & compliance monitoring</p>
            </div>
          </div>
        </div>
        <div style={{ display: "flex", gap: 10 }}>
          <button onClick={exportCSV} style={btnSecondary}>⬇ Export CSV</button>
          <button onClick={() => { setForm(EMPTY_FORM); setFormError(null); setShowModal(true); }} style={btnPrimary}>+ Add Entry</button>
        </div>
      </div>

      {/* Stats */}
      <div style={{ display: "grid", gridTemplateColumns: "repeat(4, 1fr)", gap: 16, padding: "24px 32px 0" }}>
        {[
          { label: "Total Items", value: items.length, color: "#FF6B00", icon: "📦" },
          { label: "Active", value: items.filter(i => i.status === "active").length, color: "#22C55E", icon: "✅" },
          { label: "Expiring Soon (7d)", value: expiringSoon, color: "#F59E0B", icon: "⚠️" },
          { label: "Expired", value: expired, color: "#EF4444", icon: "🚫" },
        ].map(s => (
          <div key={s.label} style={{ background: "#0a0a0a", border: "1px solid #111", borderRadius: 12, padding: "18px 20px" }}>
            <div style={{ fontSize: 22 }}>{s.icon}</div>
            <div style={{ fontSize: 28, fontWeight: 700, color: s.color, margin: "8px 0 2px" }}>{s.value}</div>
            <div style={{ fontSize: 12, color: "#555" }}>{s.label}</div>
          </div>
        ))}
      </div>

      {/* Filters */}
      <div style={{ padding: "20px 32px", display: "flex", gap: 12, flexWrap: "wrap", alignItems: "center" }}>
        <input placeholder="🔍 Search products, batches..." value={search} onChange={e => setSearch(e.target.value)}
          style={{ ...inputStyle, width: 280 }} />
        <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
          <span style={{ color: "#555", fontSize: 13 }}>Expiry from</span>
          <input type="date" value={dateFrom} onChange={e => setDateFrom(e.target.value)} style={{ ...inputStyle, width: 160 }} />
          <span style={{ color: "#555", fontSize: 13 }}>to</span>
          <input type="date" value={dateTo} onChange={e => setDateTo(e.target.value)} style={{ ...inputStyle, width: 160 }} />
        </div>
        <select value={statusFilter} onChange={e => setStatusFilter(e.target.value)} style={{ ...inputStyle, width: 160 }}>
          <option value="all">All Statuses</option>
          {STATUSES.map(s => <option key={s} value={s}>{s.replace("_", " ")}</option>)}
        </select>
        {(search || dateFrom || dateTo || statusFilter !== "all") && (
          <button onClick={() => { setSearch(""); setDateFrom(""); setDateTo(""); setStatusFilter("all"); }} style={btnSecondary}>Clear</button>
        )}
      </div>

      {/* Table */}
      <div style={{ padding: "0 32px 32px" }}>
        {loading ? (
          <div style={{ textAlign: "center", padding: "80px 0" }}>
            <div style={{ width: 40, height: 40, border: "3px solid #FF6B0033", borderTopColor: "#FF6B00", borderRadius: "50%", animation: "spin 0.8s linear infinite", margin: "0 auto 16px" }} />
            <p style={{ color: "#555" }}>Loading items...</p>
          </div>
        ) : error ? (
          <div style={{ textAlign: "center", padding: "80px 0" }}>
            <div style={{ fontSize: 40 }}>⚠️</div>
            <p style={{ color: "#EF4444", margin: "12px 0" }}>{error}</p>
            <button onClick={fetchItems} style={btnPrimary}>Retry</button>
          </div>
        ) : filtered.length === 0 ? (
          <div style={{ textAlign: "center", padding: "80px 0" }}>
            <div style={{ fontSize: 48 }}>🥬</div>
            <p style={{ color: "#555", marginTop: 12, fontSize: 16 }}>{items.length === 0 ? "No items tracked yet" : "No results match your filters"}</p>
            {items.length === 0 && <button onClick={() => { setForm(EMPTY_FORM); setShowModal(true); }} style={{ ...btnPrimary, marginTop: 16 }}>Add First Entry</button>}
          </div>
        ) : (
          <div style={{ background: "#0a0a0a", border: "1px solid #111", borderRadius: 12, overflow: "hidden" }}>
            <table style={{ width: "100%", borderCollapse: "collapse" }}>
              <thead>
                <tr style={{ borderBottom: "1px solid #111" }}>
                  {["Product Name", "Category", "Batch #", "Qty", "Expiry Date", "Days Left", "Location", "Status", "Alert", "Actions"].map(h => (
                    <th key={h} style={{ padding: "14px 16px", textAlign: "left", fontSize: 11, color: "#555", fontWeight: 600, textTransform: "uppercase", letterSpacing: "0.05em", whiteSpace: "nowrap" }}>{h}</th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {filtered.map((item, idx) => {
                  const days = getDaysUntilExpiry(item.expiry_date);
                  const expiryColor = getExpiryColor(item.expiry_date, item.status);
                  return (
                    <tr key={item.id || idx} style={{ borderBottom: "1px solid #0d0d0d", transition: "background 0.15s" }}
                      onMouseEnter={e => (e.currentTarget.style.background = "#111")}
                      onMouseLeave={e => (e.currentTarget.style.background = "transparent")}>
                      <td style={{ padding: "14px 16px", fontSize: 14, fontWeight: 600 }}>{item.product_name}</td>
                      <td style={{ padding: "14px 16px", fontSize: 13, color: "#888" }}>{item.category}</td>
                      <td style={{ padding: "14px 16px", fontSize: 13, color: "#FF6B00", fontFamily: "monospace" }}>{item.batch_number}</td>
                      <td style={{ padding: "14px 16px", fontSize: 13 }}>{item.quantity_on_hand} {item.unit}</td>
                      <td style={{ padding: "14px 16px", fontSize: 13, color: expiryColor, fontWeight: 600 }}>{item.expiry_date}</td>
                      <td style={{ padding: "14px 16px" }}>
                        <span style={{ color: expiryColor, fontWeight: 700, fontSize: 14 }}>
                          {days < 0 ? `${Math.abs(days)}d ago` : days === 0 ? "Today!" : `${days}d`}
                        </span>
                      </td>
                      <td style={{ padding: "14px 16px", fontSize: 13, color: "#888" }}>{item.storage_location}</td>
                      <td style={{ padding: "14px 16px" }}><span style={getStatusBadgeStyle(item.status)}>{item.status.replace("_", " ")}</span></td>
                      <td style={{ padding: "14px 16px", fontSize: 18 }}>{item.alert_sent ? "🔔" : "🔕"}</td>
                      <td style={{ padding: "14px 16px" }}>
                        <button onClick={() => setDeleteId(item.id || "")} style={btnDanger}>Delete</button>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
            <div style={{ padding: "12px 16px", borderTop: "1px solid #111", color: "#555", fontSize: 12 }}>
              Showing {filtered.length} of {items.length} items
            </div>
          </div>
        )}
      </div>

      {/* Add Modal */}
      {showModal && (
        <div style={{ position: "fixed", inset: 0, background: "rgba(0,0,0,0.85)", zIndex: 50, display: "flex", alignItems: "center", justifyContent: "center", padding: 20 }}>
          <div style={{ background: "#0a0a0a", border: "1px solid #1a1a1a", borderRadius: 16, width: "100%", maxWidth: 680, maxHeight: "90vh", overflow: "auto" }}>
            <div style={{ padding: "24px 28px", borderBottom: "1px solid #111", display: "flex", justifyContent: "space-between", alignItems: "center" }}>
              <h2 style={{ margin: 0, fontSize: 18, fontWeight: 700 }}>Add Perishable Item</h2>
              <button onClick={() => setShowModal(false)} style={{ background: "none", border: "none", color: "#555", fontSize: 20, cursor: "pointer" }}>✕</button>
            </div>
            <div style={{ padding: "24px 28px" }}>
              {formError && (
                <div style={{ background: "#EF444411", border: "1px solid #EF444433", borderRadius: 8, padding: "10px 14px", color: "#EF4444", fontSize: 13, marginBottom: 20 }}>
                  {formError}
                </div>
              )}
              <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 16 }}>
                {[
                  { label: "Item ID", key: "item_id", placeholder: "ITM-001" },
                  { label: "Product Name *", key: "product_name", placeholder: "e.g. Paneer 500g" },
                  { label: "Batch Number *", key: "batch_number", placeholder: "BATCH-2024-001" },
                  { label: "Quantity", key: "quantity_on_hand", type: "number", placeholder: "0" },
                  { label: "Supplier ID", key: "supplier_id", placeholder: "SUP-001" },
                  { label: "Storage Location", key: "storage_location", placeholder: "Fridge A - Shelf 2" },
                ].map(f => (
                  <div key={f.key}>
                    <label style={labelStyle}>{f.label}</label>
                    <input type={f.type || "text"} placeholder={f.placeholder}
                      value={String((form as Record<string, unknown>)[f.key] || "")}
                      onChange={e => setForm(prev => ({ ...prev, [f.key]: f.type === "number" ? parseFloat(e.target.value) || 0 : e.target.value }))}
                      style={inputStyle} />
                  </div>
                ))}
                <div>
                  <label style={labelStyle}>Category</label>
                  <select value={form.category} onChange={e => setForm(prev => ({ ...prev, category: e.target.value }))} style={inputStyle}>
                    <option value="">Select category</option>
                    {CATEGORIES.map(c => <option key={c} value={c}>{c}</option>)}
                  </select>
                </div>
                <div>
                  <label style={labelStyle}>Unit</label>
                  <select value={form.unit} onChange={e => setForm(prev => ({ ...prev, unit: e.target.value }))} style={inputStyle}>
                    <option value="">Select unit</option>
                    {UNITS.map(u => <option key={u} value={u}>{u}</option>)}
                  </select>
                </div>
                <div>
                  <label style={labelStyle}>Expiry Date *</label>
                  <input type="date" value={form.expiry_date} onChange={e => setForm(prev => ({ ...prev, expiry_date: e.target.value }))} style={inputStyle} />
                </div>
                <div>
                  <label style={labelStyle}>Received Date</label>
                  <input type="date" value={form.received_date} onChange={e => setForm(prev => ({ ...prev, received_date: e.target.value }))} style={inputStyle} />
                </div>
                <div>
                  <label style={labelStyle}>Status</label>
                  <select value={form.status} onChange={e => setForm(prev => ({ ...prev, status: e.target.value }))} style={inputStyle}>
                    {STATUSES.map(s => <option key={s} value={s}>{s.replace("_", " ")}</option>)}
                  </select>
                </div>
                <div style={{ display: "flex", alignItems: "center", gap: 10, paddingTop: 20 }}>
                  <input type="checkbox" id="alert_sent" checked={form.alert_sent} onChange={e => setForm(prev => ({ ...prev, alert_sent: e.target.checked }))}
                    style={{ width: 16, height: 16, cursor: "pointer" }} />
                  <label htmlFor="alert_sent" style={{ ...labelStyle, margin: 0, cursor: "pointer", color: "#aaa" }}>Alert Sent</label>
                </div>
              </div>
              <div style={{ marginTop: 16 }}>
                <label style={labelStyle}>Notes</label>
                <textarea rows={3} placeholder="Any additional notes..." value={form.notes}
                  onChange={e => setForm(prev => ({ ...prev, notes: e.target.value }))}
                  style={{ ...inputStyle, resize: "vertical" }} />
              </div>
            </div>
            <div style={{ padding: "16px 28px", borderTop: "1px solid #111", display: "flex", gap: 10, justifyContent: "flex-end" }}>
              <button onClick={() => setShowModal(false)} style={btnSecondary}>Cancel</button>
              <button onClick={handleSave} disabled={saving} style={{ ...btnPrimary, opacity: saving ? 0.6 : 1 }}>
                {saving ? "Saving..." : "Save Entry"}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Delete Confirm */}
      {deleteId && (
        <div style={{ position: "fixed", inset: 0, background: "rgba(0,0,0,0.85)", zIndex: 50, display: "flex", alignItems: "center", justifyContent: "center" }}>
          <div style={{ background: "#0a0a0a", border: "1px solid #1a1a1a", borderRadius: 16, padding: 32, maxWidth: 400, textAlign: "center" }}>
            <div style={{ fontSize: 40, marginBottom: 16 }}>🗑️</div>
            <h3 style={{ margin: "0 0 8px", fontSize: 18 }}>Delete this item?</h3>
            <p style={{ color: "#555", fontSize: 14, marginBottom: 24 }}>This action cannot be undone.</p>
            <div style={{ display: "flex", gap: 10, justifyContent: "center" }}>
              <button onClick={() => setDeleteId(null)} style={btnSecondary}>Cancel</button>
              <button onClick={() => handleDelete(deleteId)} disabled={deleting}
                style={{ ...btnPrimary, background: "#EF4444", opacity: deleting ? 0.6 : 1 }}>
                {deleting ? "Deleting..." : "Delete"}
              </button>
            </div>
          </div>
        </div>
      )}

      <style>{`@keyframes spin { to { transform: rotate(360deg); } }`}</style>
    </div>
  );
}