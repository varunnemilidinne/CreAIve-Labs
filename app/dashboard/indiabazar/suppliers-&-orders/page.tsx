"use client";

import { useEffect, useState, useCallback } from "react";
import { useRouter } from "next/navigation";
import { supabase } from "@/lib/supabase";

interface Supplier {
  id?: string;
  supplier_id: string;
  supplier_name: string;
  contact_person: string;
  phone: string;
  email: string;
  product_categories: string;
  payment_terms: string;
  lead_time_days: number;
  notes: string;
  tenant_id?: string;
}

interface PurchaseOrder {
  id?: string;
  supplier_id: string;
  supplier_name?: string;
  order_date: string;
  expected_delivery_date: string;
  received_date: string;
  order_status: string;
  total_amount: number;
  invoice_number: string;
  notes: string;
  tenant_id?: string;
}

const ORDER_STATUSES = ["pending", "confirmed", "shipped", "delivered", "cancelled", "disputed"];
const PAYMENT_TERMS = ["Net 7", "Net 14", "Net 30", "Net 60", "COD", "Prepaid"];

const EMPTY_SUPPLIER: Omit<Supplier, "id" | "tenant_id"> = {
  supplier_id: "", supplier_name: "", contact_person: "", phone: "",
  email: "", product_categories: "", payment_terms: "Net 30", lead_time_days: 7, notes: "",
};

const EMPTY_ORDER: Omit<PurchaseOrder, "id" | "tenant_id"> = {
  supplier_id: "", order_date: "", expected_delivery_date: "",
  received_date: "", order_status: "pending", total_amount: 0, invoice_number: "", notes: "",
};

type SortField = "supplier_name" | "order_date" | "total_amount" | "order_status";
type SortDir = "asc" | "desc";
type ActiveTab = "suppliers" | "orders";

export default function SuppliersOrdersPage() {
  const router = useRouter();
  const [tenantId, setTenantId] = useState<string | null>(null);
  const [activeTab, setActiveTab] = useState<ActiveTab>("suppliers");
  const [suppliers, setSuppliers] = useState<Supplier[]>([]);
  const [orders, setOrders] = useState<PurchaseOrder[]>([]);
  const [filteredSuppliers, setFilteredSuppliers] = useState<Supplier[]>([]);
  const [filteredOrders, setFilteredOrders] = useState<PurchaseOrder[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [search, setSearch] = useState("");
  const [statusFilter, setStatusFilter] = useState("all");
  const [sortField, setSortField] = useState<SortField>("order_date");
  const [sortDir, setSortDir] = useState<SortDir>("desc");
  const [showModal, setShowModal] = useState(false);
  const [modalType, setModalType] = useState<"supplier" | "order">("supplier");
  const [editingSupplier, setEditingSupplier] = useState<Supplier | null>(null);
  const [editingOrder, setEditingOrder] = useState<PurchaseOrder | null>(null);
  const [supplierForm, setSupplierForm] = useState(EMPTY_SUPPLIER);
  const [orderForm, setOrderForm] = useState(EMPTY_ORDER);
  const [formError, setFormError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const [deleteTarget, setDeleteTarget] = useState<{ id: string; type: "supplier" | "order" } | null>(null);
  const [deleting, setDeleting] = useState(false);

  useEffect(() => {
    (async () => {
      const { data: { user } } = await supabase.auth.getUser();
      if (!user) { router.push("/login"); return; }
      setTenantId(user.id);
    })();
  }, [router]);

  const fetchAll = useCallback(async () => {
    if (!tenantId) return;
    setLoading(true);
    setError(null);
    try {
      const [{ data: suppData, error: suppErr }, { data: ordData, error: ordErr }] = await Promise.all([
        supabase.from("suppliers").select("*").eq("tenant_id", tenantId).order("supplier_name"),
        supabase.from("purchase_orders").select("*").eq("tenant_id", tenantId).order("order_date", { ascending: false }),
      ]);
      if (suppErr) throw suppErr;
      if (ordErr) throw ordErr;
      setSuppliers(suppData || []);
      setOrders(ordData || []);
    } catch (e: unknown) {
      setError(e instanceof Error ? e.message : "Failed to load data");
    } finally {
      setLoading(false);
    }
  }, [tenantId]);

  useEffect(() => { if (tenantId) fetchAll(); }, [tenantId, fetchAll]);

  useEffect(() => {
    const s = search.toLowerCase();
    setFilteredSuppliers(suppliers.filter(sup =>
      !s || sup.supplier_name.toLowerCase().includes(s) ||
      sup.contact_person.toLowerCase().includes(s) ||
      sup.phone.includes(s) || sup.email.toLowerCase().includes(s)
    ));
    let ords = [...orders];
    if (s) ords = ords.filter(o =>
      o.invoice_number.toLowerCase().includes(s) ||
      o.supplier_id.toLowerCase().includes(s) ||
      o.notes.toLowerCase().includes(s)
    );
    if (statusFilter !== "all") ords = ords.filter(o => o.order_status === statusFilter);
    ords.sort((a, b) => {
      let av: string | number = "", bv: string | number = "";
      if (sortField === "supplier_name") { av = a.supplier_id; bv = b.supplier_id; }
      else if (sortField === "order_date") { av = a.order_date; bv = b.order_date; }
      else if (sortField === "total_amount") { av = a.total_amount; bv = b.total_amount; }
      else if (sortField === "order_status") { av = a.order_status; bv = b.order_status; }
      if (av < bv) return sortDir === "asc" ? -1 : 1;
      if (av > bv) return sortDir === "asc" ? 1 : -1;
      return 0;
    });
    setFilteredOrders(ords);
  }, [suppliers, orders, search, statusFilter, sortField, sortDir]);

  const handleSort = (field: SortField) => {
    if (sortField === field) setSortDir(d => d === "asc" ? "desc" : "asc");
    else { setSortField(field); setSortDir("asc"); }
  };

  const openAddSupplier = () => {
    setEditingSupplier(null); setSupplierForm(EMPTY_SUPPLIER);
    setModalType("supplier"); setFormError(null); setShowModal(true);
  };
  const openEditSupplier = (s: Supplier) => {
    setEditingSupplier(s);
    setSupplierForm({ supplier_id: s.supplier_id, supplier_name: s.supplier_name, contact_person: s.contact_person, phone: s.phone, email: s.email, product_categories: s.product_categories, payment_terms: s.payment_terms, lead_time_days: s.lead_time_days, notes: s.notes });
    setModalType("supplier"); setFormError(null); setShowModal(true);
  };
  const openAddOrder = () => {
    setEditingOrder(null); setOrderForm(EMPTY_ORDER);
    setModalType("order"); setFormError(null); setShowModal(true);
  };
  const openEditOrder = (o: PurchaseOrder) => {
    setEditingOrder(o);
    setOrderForm({ supplier_id: o.supplier_id, order_date: o.order_date, expected_delivery_date: o.expected_delivery_date, received_date: o.received_date, order_status: o.order_status, total_amount: o.total_amount, invoice_number: o.invoice_number, notes: o.notes });
    setModalType("order"); setFormError(null); setShowModal(true);
  };

  const saveSupplier = async () => {
    if (!tenantId) return;
    if (!supplierForm.supplier_name.trim()) { setFormError("Supplier name is required"); return; }
    setSaving(true); setFormError(null);
    try {
      if (editingSupplier?.id) {
        const { error: err } = await supabase.from("suppliers").update({ ...supplierForm }).eq("id", editingSupplier.id).eq("tenant_id", tenantId);
        if (err) throw err;
      } else {
        const { error: err } = await supabase.from("suppliers").insert({ ...supplierForm, tenant_id: tenantId });
        if (err) throw err;
      }
      setShowModal(false); await fetchAll();
    } catch (e: unknown) { setFormError(e instanceof Error ? e.message : "Save failed"); }
    finally { setSaving(false); }
  };

  const saveOrder = async () => {
    if (!tenantId) return;
    if (!orderForm.supplier_id.trim()) { setFormError("Supplier ID is required"); return; }
    if (!orderForm.order_date) { setFormError("Order date is required"); return; }
    setSaving(true); setFormError(null);
    try {
      if (editingOrder?.id) {
        const { error: err } = await supabase.from("purchase_orders").update({ ...orderForm }).eq("id", editingOrder.id).eq("tenant_id", tenantId);
        if (err) throw err;
      } else {
        const { error: err } = await supabase.from("purchase_orders").insert({ ...orderForm, tenant_id: tenantId });
        if (err) throw err;
      }
      setShowModal(false); await fetchAll();
    } catch (e: unknown) { setFormError(e instanceof Error ? e.message : "Save failed"); }
    finally { setSaving(false); }
  };

  const handleDelete = async () => {
    if (!deleteTarget || !tenantId) return;
    setDeleting(true);
    try {
      const table = deleteTarget.type === "supplier" ? "suppliers" : "purchase_orders";
      const { error: err } = await supabase.from(table).delete().eq("id", deleteTarget.id).eq("tenant_id", tenantId);
      if (err) throw err;
      setDeleteTarget(null); await fetchAll();
    } catch (e: unknown) { setError(e instanceof Error ? e.message : "Delete failed"); }
    finally { setDeleting(false); }
  };

  const exportCSV = () => {
    const headers = ["Invoice #", "Supplier ID", "Order Date", "Expected Delivery", "Received Date", "Status", "Total Amount", "Notes"];
    const rows = filteredOrders.map(o => [o.invoice_number, o.supplier_id, o.order_date, o.expected_delivery_date, o.received_date, o.order_status, o.total_amount, o.notes]);
    const csv = [headers, ...rows].map(r => r.map(c => `"${String(c || "").replace(/"/g, '""')}"`).join(",")).join("\n");
    const blob = new Blob([csv], { type: "text/csv" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a"); a.href = url; a.download = "purchase_orders.csv"; a.click();
    URL.revokeObjectURL(url);
  };

  const getStatusStyle = (status: string): React.CSSProperties => {
    const map: Record<string, string> = { pending: "#F59E0B", confirmed: "#3B82F6", shipped: "#8B5CF6", delivered: "#22C55E", cancelled: "#EF4444", disputed: "#FF6B00" };
    const c = map[status] || "#555";
    return { background: `${c}22`, color: c, border: `1px solid ${c}44`, padding: "2px 10px", borderRadius: 20, fontSize: 11, fontWeight: 600, textTransform: "uppercase" as const };
  };

  const inputStyle: React.CSSProperties = { background: "#111", border: "1px solid #222", borderRadius: 8, color: "#fff", padding: "10px 14px", fontSize: 14, width: "100%", outline: "none" };
  const labelStyle: React.CSSProperties = { color: "#888", fontSize: 12, marginBottom: 4, display: "block" };
  const btnPrimary: React.CSSProperties = { background: "#FF6B00", color: "#fff", border: "none", borderRadius: 8, padding: "10px 20px", fontSize: 14, fontWeight: 600, cursor: "pointer" };
  const btnSecondary: React.CSSProperties = { background: "#111", color: "#aaa", border: "1px solid #222", borderRadius: 8, padding: "10px 20px", fontSize: 14, fontWeight: 600, cursor: "pointer" };
  const tabStyle = (active: boolean): React.CSSProperties => ({
    padding: "10px 24px", borderRadius: 8, fontWeight: 600, fontSize: 14, cursor: "pointer", border: "none",
    background: active ? "#FF6B00" : "transparent", color: active ? "#fff" : "#555", transition: "all 0.2s",
  });

  const totalOrderValue = orders.reduce((s, o) => s + (o.total_amount || 0), 0);
  const pendingOrders = orders.filter(o => o.order_status === "pending").length;

  return (
    <div style={{ minHeight: "100vh", background: "#030303", color: "#fff", fontFamily: "'Inter', sans-serif" }}>
      {/* Header */}
      <div style={{ borderBottom: "1px solid #111", padding: "24px 32px", display: "flex", alignItems: "center", justifyContent: "space-between" }}>
        <div style={{ display: "flex", alignItems: "center", gap: 12 }}>
          <div style={{ width: 36, height: 36, borderRadius: 8, background: "#FF6B0022", border: "1px solid #FF6B0044", display: "flex", alignItems: "center", justifyContent: "center", fontSize: 18 }}>🏭</div>
          <div>
            <h1 style={{ fontSize: 22, fontWeight: 700, margin: 0 }}>Suppliers & Orders</h1>
            <p style={{ fontSize: 12, color: "#555", margin: 0 }}>Purchase order management & supplier directory</p>
          </div>
        </div>
        <div style={{ display: "flex", gap: 10 }}>
          {activeTab === "orders" && <button onClick={exportCSV} style={btnSecondary}>⬇ Export CSV</button>}
          <button onClick={activeTab === "suppliers" ? openAddSupplier : openAddOrder} style={btnPrimary}>
            + {activeTab === "suppliers" ? "Add Supplier" : "New Order"}
          </button>
        </div>
      </div>

      {/* Stats */}
      <div style={{ display: "grid", gridTemplateColumns: "repeat(4, 1fr)", gap: 16, padding: "24px 32px 0" }}>
        {[
          { label: "Total Suppliers", value: suppliers.length, color: "#FF6B00", icon: "🏭" },
          { label: "Total Orders", value: orders.length, color: "#3B82F6", icon: "📋" },
          { label: "Pending Orders", value: pendingOrders, color: "#F59E0B", icon: "⏳" },
          { label: "Total Order Value", value: `₹${totalOrderValue.toLocaleString("en-IN", { minimumFractionDigits: 2 })}`, color: "#22C55E", icon: "💰" },
        ].map(s => (
          <div key={s.label} style={{ background: "#0a0a0a", border: "1px solid #111", borderRadius: 12, padding: "18px 20px" }}>
            <div style={{ fontSize: 22 }}>{s.icon}</div>
            <div style={{ fontSize: typeof s.value === "string" && s.value.length > 10 ? 18 : 28, fontWeight: 700, color: s.color, margin: "8px 0 2px" }}>{s.value}</div>
            <div style={{ fontSize: 12, color: "#555" }}>{s.label}</div>
          </div>
        ))}
      </div>

      {/* Tabs + Filters */}
      <div style={{ padding: "20px 32px 0", display: "flex", alignItems: "center", justifyContent: "space-between", flexWrap: "wrap", gap: 12 }}>
        <div style={{ display: "flex", gap: 4, background: "#0a0a0a", border: "1px solid #111", borderRadius: 10, padding: 4 }}>
          <button style={tabStyle(activeTab === "suppliers")} onClick={() => setActiveTab("suppliers")}>Suppliers ({suppliers.length})</button>
          <button style={tabStyle(activeTab === "orders")} onClick={() => setActiveTab("orders")}>Purchase Orders ({orders.length})</button>
        </div>
        <div style={{ display: "flex", gap: 10, flexWrap: "wrap" }}>
          <input placeholder="🔍 Search..." value={search} onChange={e => setSearch(e.target.value)}
            style={{ ...inputStyle, width: 240 }} />
          {activeTab === "orders" && (
            <select value={statusFilter} onChange={e => setStatusFilter(e.target.value)} style={{ ...inputStyle, width: 160 }}>
              <option value="all">All Statuses</option>
              {ORDER_STATUSES.map(s => <option key={s} value={s}>{s}</option>)}
            </select>
          )}
        </div>
      </div>

      {/* Content */}
      <div style={{ padding: "20px 32px 40px" }}>
        {loading ? (
          <div style={{ textAlign: "center", padding: "80px 0" }}>
            <div style={{ width: 40, height: 40, border: "3px solid #FF6B0033", borderTopColor: "#FF6B00", borderRadius: "50%", animation: "spin 0.8s linear infinite", margin: "0 auto 16px" }} />
            <p style={{ color: "#555" }}>Loading...</p>
          </div>
        ) : error ? (
          <div style={{ textAlign: "center", padding: "80px 0" }}>
            <div style={{ fontSize: 40 }}>⚠️</div>
            <p style={{ color: "#EF4444", margin: "12px 0" }}>{error}</p>
            <button onClick={fetchAll} style={btnPrimary}>Retry</button>
          </div>
        ) : activeTab === "suppliers" ? (
          filteredSuppliers.length === 0 ? (
            <div style={{ textAlign: "center", padding: "80px 0" }}>
              <div style={{ fontSize: 48 }}>🏭</div>
              <p style={{ color: "#555", marginTop: 12, fontSize: 16 }}>{suppliers.length === 0 ? "No suppliers added yet" : "No suppliers match your search"}</p>
              {suppliers.length === 0 && <button onClick={openAddSupplier} style={{ ...btnPrimary, marginTop: 16 }}>Add First Supplier</button>}
            </div>
          ) : (
            <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fill, minmax(340px, 1fr))", gap: 16 }}>
              {filteredSuppliers.map(s => (
                <div key={s.id} style={{ background: "#0a0a0a", border: "1px solid #111", borderRadius: 12, padding: 20, transition: "border-color 0.2s" }}
                  onMouseEnter={e => (e.currentTarget.style.borderColor = "#FF6B0044")}
                  onMouseLeave={e => (e.currentTarget.style.borderColor = "#111")}>
                  <div style={{ display: "flex", justifyContent: "space-between", alignItems: "flex-start", marginBottom: 12 }}>
                    <div>
                      <div style={{ fontWeight: 700, fontSize: 16 }}>{s.supplier_name}</div>
                      <div style={{ color: "#FF6B00", fontSize: 12, fontFamily: "monospace" }}>{s.supplier_id}</div>
                    </div>
                    <div style={{ display: "flex", gap: 6 }}>
                      <button onClick={() => openEditSupplier(s)} style={{ background: "#FF6B0022", color: "#FF6B00", border: "1px solid #FF6B0044", borderRadius: 6, padding: "4px 10px", fontSize: 12, cursor: "pointer" }}>Edit</button>
                      <button onClick={() => setDeleteTarget({ id: s.id!, type: "supplier" })} style={{ background: "#EF444422", color: "#EF4444", border: "1px solid #EF444444", borderRadius: 6, padding: "4px 10px", fontSize: 12, cursor: "pointer" }}>Del</button>
                    </div>
                  </div>
                  <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 8 }}>
                    {[
                      { label: "Contact", value: s.contact_person },
                      { label: "Phone", value: s.phone },
                      { label: "Email", value: s.email },
                      { label: "Payment", value: s.payment_terms },
                      { label: "Lead Time", value: `${s.lead_time_days} days` },
                      { label: "Categories", value: s.product_categories },
                    ].map(f => (
                      <div key={f.label}>
                        <div style={{ color: "#555", fontSize: 11 }}>{f.label}</div>
                        <div style={{ color: "#ccc", fontSize: 13, marginTop: 2, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>{f.value || "—"}</div>
                      </div>
                    ))}
                  </div>
                  {s.notes && <div style={{ marginTop: 12, color: "#555", fontSize: 12, borderTop: "1px solid #111", paddingTop: 10 }}>{s.notes}</div>}
                </div>
              ))}
            </div>
          )
        ) : (
          filteredOrders.length === 0 ? (
            <div style={{ textAlign: "center", padding: "80px 0" }}>
              <div style={{ fontSize: 48 }}>📋</div>
              <p style={{ color: "#555", marginTop: 12, fontSize: 16 }}>{orders.length === 0 ? "No purchase orders yet" : "No orders match your filters"}</p>
              {orders.length === 0 && <button onClick={openAddOrder} style={{ ...btnPrimary, marginTop: 16 }}>Create First Order</button>}
            </div>
          ) : (
            <div style={{ background: "#0a0a0a", border: "1px solid #111", borderRadius: 12, overflow: "hidden" }}>
              <table style={{ width: "100%", borderCollapse: "collapse" }}>
                <thead>
                  <tr style={{ borderBottom: "1px solid #111" }}>
                    {[
                      { label: "Invoice #", field: null },
                      { label: "Supplier", field: "supplier_name" as SortField },
                      { label: "Order Date", field: "order_date" as SortField },
                      { label: "Expected Delivery", field: null },
                      { label: "Status", field: "order_status" as SortField },
                      { label: "Total", field: "total_amount" as SortField },
                      { label: "Actions", field: null },
                    ].map(h => (
                      <th key={h.label} onClick={() => h.field && handleSort(h.field)}
                        style={{ padding: "14px 16px", textAlign: "left", fontSize: 11, color: "#555", fontWeight: 600, textTransform: "uppercase" as const, cursor: h.field ? "pointer" : "default", userSelect: "none", whiteSpace: "nowrap" }}>
                        {h.label} {h.field && sortField === h.field && (sortDir === "asc" ? "↑" : "↓")}
                      </th>
                    ))}
                  </tr>
                </thead>
                <tbody>
                  {filteredOrders.map((o, idx) => (
                    <tr key={o.id || idx} style={{ borderBottom: "1px solid #0d0d0d" }}
                      onMouseEnter={e => (e.currentTarget.style.background = "#111")}
                      onMouseLeave={e => (e.currentTarget.style.background = "transparent")}>
                      <td style={{ padding: "14px 16px", color: "#FF6B00", fontFamily: "monospace", fontSize: 13 }}>{o.invoice_number || "—"}</td>
                      <td style={{ padding: "14px 16px", fontSize: 14, fontWeight: 600 }}>{o.supplier_id}</td>
                      <td style={{ padding: "14px 16px", fontSize: 13, color: "#aaa" }}>{o.order_date ? new Date(o.order_date).toLocaleDateString("en-IN") : "—"}</td>
                      <td style={{ padding: "14px 16px", fontSize: 13, color: "#aaa" }}>{o.expected_delivery_date ? new Date(o.expected_delivery_date).toLocaleDateString("en-IN") : "—"}</td>
                      <td style={{ padding: "14px 16px" }}><span style={getStatusStyle(o.order_status)}>{o.order_status}</span></td>
                      <td style={{ padding: "14px 16px", fontSize: 14, fontWeight: 600, color: "#22C55E" }}>₹{(o.total_amount || 0).toLocaleString("en-IN", { minimumFractionDigits: 2 })}</td>
                      <td style={{ padding: "14px 16px" }}>
                        <div style={{ display: "flex", gap: 6 }}>
                          <button onClick={() => openEditOrder(o)} style={{ background: "#FF6B0022", color: "#FF6B00", border: "1px solid #FF6B0044", borderRadius: 6, padding: "4px 10px", fontSize: 12, cursor: "pointer" }}>Edit</button>
                          <button onClick={() => setDeleteTarget({ id: o.id!, type: "order" })} style={{ background: "#EF444422", color: "#EF4444", border: "1px solid #EF444444", borderRadius: 6, padding: "4px 10px", fontSize: 12, cursor: "pointer" }}>Del</button>
                        </div>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
              <div style={{ padding: "12px 16px", borderTop: "1px solid #111", color: "#555", fontSize: 12 }}>
                Showing {filteredOrders.length} of {orders.length} orders · Total: ₹{filteredOrders.reduce((s, o) => s + (o.total_amount || 0), 0).toLocaleString("en-IN", { minimumFractionDigits: 2 })}
              </div>
            </div>
          )
        )}
      </div>

      {/* Modal */}
      {showModal && (
        <div style={{ position: "fixed", inset: 0, background: "rgba(0,0,0,0.85)", zIndex: 50, display: "flex", alignItems: "flex-end", justifyContent: "center" }}>
          <div style={{ background: "#0a0a0a", border: "1px solid #1a1a1a", borderRadius: "16px 16px 0 0", width: "100%", maxWidth: 720, maxHeight: "90vh", overflow: "auto" }}>
            <div style={{ padding: "24px 28px", borderBottom: "1px solid #111", display: "flex", justifyContent: "space-between", alignItems: "center" }}>
              <h2 style={{ margin: 0, fontSize: 18, fontWeight: 700 }}>
                {modalType === "supplier" ? (editingSupplier ? "Edit Supplier" : "Add Supplier") : (editingOrder ? "Edit Order" : "New Purchase Order")}
              </h2>
              <button onClick={() => setShowModal(false)} style={{ background: "none", border: "none", color: "#555", fontSize: 20, cursor: "pointer" }}>✕</button>
            </div>
            <div style={{ padding: "24px 28px" }}>
              {formError && <div style={{ background: "#EF444411", border: "1px solid #EF444433", borderRadius: 8, padding: "10px 14px", color: "#EF4444", fontSize: 13, marginBottom: 20 }}>{formError}</div>}
              {modalType === "supplier" ? (
                <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 16 }}>
                  {[
                    { label: "Supplier ID", key: "supplier_id", placeholder: "SUP-001" },
                    { label: "Supplier Name *", key: "supplier_name", placeholder: "ABC Foods Pvt Ltd" },
                    { label: "Contact Person", key: "contact_person", placeholder: "Rajesh Kumar" },
                    { label: "Phone", key: "phone", placeholder: "+91 98765 43210" },
                    { label: "Email", key: "email", placeholder: "contact@supplier.com" },
                    { label: "Product Categories", key: "product_categories", placeholder: "Dairy, Spices, Snacks" },
                    { label: "Lead Time (Days)", key: "lead_time_days", type: "number" },
                  ].map(f => (
                    <div key={f.key}>
                      <label style={labelStyle}>{f.label}</label>
                      <input type={f.type || "text"} placeholder={f.placeholder || ""}
                        value={String((supplierForm as Record<string, unknown>)[f.key] || "")}
                        onChange={e => setSupplierForm(p => ({ ...p, [f.key]: f.type === "number" ? parseFloat(e.target.value) || 0 : e.target.value }))}
                        style={inputStyle} />
                    </div>
                  ))}
                  <div>
                    <label style={labelStyle}>Payment Terms</label>
                    <select value={supplierForm.payment_terms} onChange={e => setSupplierForm(p => ({ ...p, payment_terms: e.target.value }))} style={inputStyle}>
                      {PAYMENT_TERMS.map(t => <option key={t} value={t}>{t}</option>)}
                    </select>
                  </div>
                  <div style={{ gridColumn: "1 / -1" }}>
                    <label style={labelStyle}>Notes</label>
                    <textarea rows={3} value={supplierForm.notes} onChange={e => setSupplierForm(p => ({ ...p, notes: e.target.value }))} style={{ ...inputStyle, resize: "vertical" }} />
                  </div>
                </div>
              ) : (
                <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 16 }}>
                  {[
                    { label: "Supplier ID *", key: "supplier_id", placeholder: "SUP-001" },
                    { label: "Invoice Number", key: "invoice_number", placeholder: "INV-2024-001" },
                    { label: "Total Amount (₹)", key: "total_amount", type: "number" },
                  ].map(f => (
                    <div key={f.key}>
                      <label style={labelStyle}>{f.label}</label>
                      <input type={f.type || "text"} placeholder={f.placeholder || ""}
                        value={String((orderForm as Record<string, unknown>)[f.key] || "")}
                        onChange={e => setOrderForm(p => ({ ...p, [f.key]: f.type === "number" ? parseFloat(e.target.value) || 0 : e.target.value }))}
                        style={inputStyle} />
                    </div>
                  ))}
                  <div>
                    <label style={labelStyle}>Order Status</label>
                    <select value={orderForm.order_status} onChange={e => setOrderForm(p => ({ ...p, order_status: e.target.value }))} style={inputStyle}>
                      {ORDER_STATUSES.map(s => <option key={s} value={s}>{s}</option>)}
                    </select>
                  </div>
                  {[
                    { label: "Order Date *", key: "order_date" },
                    { label: "Expected Delivery", key: "expected_delivery_date" },
                    { label: "Received Date", key: "received_date" },
                  ].map(f => (
                    <div key={f.key}>
                      <label style={labelStyle}>{f.label}</label>
                      <input type="date" value={String((orderForm as Record<string, unknown>)[f.key] || "")}
                        onChange={e => setOrderForm(p => ({ ...p, [f.key]: e.target.value }))} style={inputStyle} />
                    </div>
                  ))}
                  <div style={{ gridColumn: "1 / -1" }}>
                    <label style={labelStyle}>Notes</label>
                    <textarea rows={3} value={orderForm.notes} onChange={e => setOrderForm(p => ({ ...p, notes: e.target.value }))} style={{ ...inputStyle, resize: "vertical" }} />
                  </div>
                </div>
              )}
            </div>
            <div style={{ padding: "16px 28px", borderTop: "1px solid #111", display: "flex", gap: 10, justifyContent: "flex-end" }}>
              <button onClick={() => setShowModal(false)} style={btnSecondary}>Cancel</button>
              <button onClick={modalType === "supplier" ? saveSupplier : saveOrder} disabled={saving} style={{ ...btnPrimary, opacity: saving ? 0.6 : 1 }}>
                {saving ? "Saving..." : editingSupplier || editingOrder ? "Update" : "Create"}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Delete Confirm */}
      {deleteTarget && (
        <div style={{ position: "fixed", inset: 0, background: "rgba(0,0,0,0.85)", zIndex: 60, display: "flex", alignItems: "center", justifyContent: "center" }}>
          <div style={{ background: "#0a0a0a", border: "1px solid #1a1a1a", borderRadius: 16, padding: 32, maxWidth: 400, textAlign: "center" }}>
            <div style={{ fontSize: 40, marginBottom: 16 }}>🗑️</div>
            <h3 style={{ margin: "0 0 8px", fontSize: 18 }}>Delete this {deleteTarget.type}?</h3>
            <p style={{ color: "#555", fontSize: 14, marginBottom: 24 }}>This action cannot be undone.</p>
            <div style={{ display: "flex", gap: 10, justifyContent: "center" }}>
              <button onClick={() => setDeleteTarget(null)} style={btnSecondary}>Cancel</button>
              <button onClick={handleDelete} disabled={deleting} style={{ ...btnPrimary, background: "#EF4444", opacity: deleting ? 0.6 : 1 }}>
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