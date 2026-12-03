"use client";

import { useEffect, useState, useCallback } from "react";
import { useRouter } from "next/navigation";
import { supabase } from "@/lib/supabase";

const BG = "#030303";
const CARD = "#0a0a0a";
const BORDER = "#111";
const MUTED = "#555";
const ACCENT = "#FF6B00";

interface CustomerProfile {
  id?: string;
  customer_id: string;
  customer_name: string;
  phone: string;
  regional_background: string;
  preferred_brands: string;
  dietary_restrictions: string;
  frequently_bought_categories: string;
  watchlist_items: string;
  loyalty_points: number;
  total_lifetime_spend: number;
  whatsapp_opted_in: boolean;
  sms_opted_in: boolean;
  birthday: string;
  anniversary: string;
  customer_since: string;
  segment: string;
  last_purchase_date: string;
  notes: string;
  tenant_id?: string;
}

const EMPTY_CUSTOMER: CustomerProfile = {
  customer_id: "",
  customer_name: "",
  phone: "",
  regional_background: "",
  preferred_brands: "",
  dietary_restrictions: "",
  frequently_bought_categories: "",
  watchlist_items: "",
  loyalty_points: 0,
  total_lifetime_spend: 0,
  whatsapp_opted_in: false,
  sms_opted_in: false,
  birthday: "",
  anniversary: "",
  customer_since: "",
  segment: "Regular",
  last_purchase_date: "",
  notes: "",
};

const SEGMENTS = ["VIP", "Regular", "Occasional", "At-Risk", "New"];

const REGIONAL_BACKGROUNDS = ["North Indian", "South Indian", "West Indian", "East Indian", "Punjabi", "Bengali", "Gujarati", "Tamil", "Telugu", "Marathi", "Kashmiri", "Pakistani", "Bangladeshi", "Sri Lankan", "Other"];

export default function CustomerProfilesPage() {
  const router = useRouter();
  const [tenantId, setTenantId] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [customers, setCustomers] = useState<CustomerProfile[]>([]);
  const [search, setSearch] = useState("");
  const [filterSegment, setFilterSegment] = useState("all");
  const [filterRegion, setFilterRegion] = useState("all");
  const [sortField, setSortField] = useState<keyof CustomerProfile>("customer_name");
  const [sortDir, setSortDir] = useState<"asc" | "desc">("asc");
  const [modalOpen, setModalOpen] = useState(false);
  const [editingCustomer, setEditingCustomer] = useState<CustomerProfile | null>(null);
  const [saving, setSaving] = useState(false);
  const [deleteConfirm, setDeleteConfirm] = useState<string | null>(null);
  const [viewCustomer, setViewCustomer] = useState<CustomerProfile | null>(null);

  useEffect(() => {
    (async () => {
      const { data: { user } } = await supabase.auth.getUser();
      if (!user) { router.replace("/login"); return; }
      setTenantId(user.id);
    })();
  }, [router]);

  const fetchCustomers = useCallback(async () => {
    if (!tenantId) return;
    setLoading(true);
    setError(null);
    try {
      const { data, error: e } = await supabase
        .from("customer_preferences")
        .select("*")
        .eq("tenant_id", tenantId)
        .order("customer_name", { ascending: true });
      if (e) throw e;
      setCustomers(data || []);
    } catch (e: any) {
      setError(e.message || "Failed to load customers");
    } finally {
      setLoading(false);
    }
  }, [tenantId]);

  useEffect(() => { fetchCustomers(); }, [fetchCustomers]);

  const regions = ["all", ...Array.from(new Set(customers.map(c => c.regional_background).filter(Boolean)))];

  const filtered = customers
    .filter(c => {
      const q = search.toLowerCase();
      const matchSearch = c.customer_name.toLowerCase().includes(q) || c.phone.includes(q) || c.customer_id.toLowerCase().includes(q) || c.regional_background.toLowerCase().includes(q);
      const matchSegment = filterSegment === "all" || c.segment === filterSegment;
      const matchRegion = filterRegion === "all" || c.regional_background === filterRegion;
      return matchSearch && matchSegment && matchRegion;
    })
    .sort((a, b) => {
      const av = (a[sortField] ?? "") as any;
      const bv = (b[sortField] ?? "") as any;
      if (av < bv) return sortDir === "asc" ? -1 : 1;
      if (av > bv) return sortDir === "asc" ? 1 : -1;
      return 0;
    });

  const handleSort = (field: keyof CustomerProfile) => {
    if (sortField === field) setSortDir(d => d === "asc" ? "desc" : "asc");
    else { setSortField(field); setSortDir("asc"); }
  };

  const openCreate = () => {
    setEditingCustomer({ ...EMPTY_CUSTOMER, customer_id: `CUST-${Date.now()}`, customer_since: new Date().toISOString().split("T")[0] });
    setModalOpen(true);
  };

  const openEdit = (c: CustomerProfile) => {
    setEditingCustomer({ ...c });
    setModalOpen(true);
  };

  const handleSave = async () => {
    if (!editingCustomer || !tenantId) return;
    setSaving(true);
    try {
      const payload = { ...editingCustomer, tenant_id: tenantId };
      const isNew = !customers.find(c => c.customer_id === editingCustomer.customer_id && c.id);
      if (isNew) {
        const { error: e } = await supabase.from("customer_preferences").insert([payload]);
        if (e) throw e;
      } else {
        const { error: e } = await supabase.from("customer_preferences").update(payload).eq("tenant_id", tenantId).eq("customer_id", editingCustomer.customer_id);
        if (e) throw e;
      }
      setModalOpen(false);
      await fetchCustomers();
    } catch (e: any) {
      setError(e.message || "Save failed");
    } finally {
      setSaving(false);
    }
  };

  const handleDelete = async (customerId: string) => {
    if (!tenantId) return;
    try {
      const { error: e } = await supabase.from("customer_preferences").delete().eq("tenant_id", tenantId).eq("customer_id", customerId);
      if (e) throw e;
      setDeleteConfirm(null);
      await fetchCustomers();
    } catch (e: any) {
      setError(e.message || "Delete failed");
    }
  };

  const exportCSV = () => {
    const headers = ["customer_id", "customer_name", "phone", "regional_background", "preferred_brands", "dietary_restrictions", "frequently_bought_categories", "watchlist_items", "loyalty_points", "total_lifetime_spend", "whatsapp_opted_in", "sms_opted_in", "birthday", "anniversary", "customer_since", "segment", "last_purchase_date", "notes"];
    const rows = filtered.map(c => headers.map(h => {
      const v = (c as any)[h];
      return typeof v === "string" && v.includes(",") ? `"${v}"` : v ?? "";
    }).join(","));
    const csv = [headers.join(","), ...rows].join("\n");
    const blob = new Blob([csv], { type: "text/csv" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a"); a.href = url; a.download = "customer_profiles.csv"; a.click();
    URL.revokeObjectURL(url);
  };

  const segmentColor = (seg: string) => {
    switch (seg) {
      case "VIP": return "#a855f7";
      case "Regular": return "#16a34a";
      case "Occasional": return "#ca8a04";
      case "At-Risk": return "#dc2626";
      case "New": return ACCENT;
      default: return MUTED;
    }
  };

  const formatDate = (d: string) => d ? new Date(d).toLocaleDateString("en-IN", { day: "numeric", month: "short", year: "numeric" }) : "—";
  const formatCurrency = (n: number) => `₹${(n || 0).toLocaleString("en-IN", { minimumFractionDigits: 0 })}`;

  const stats = {
    total: customers.length,
    vip: customers.filter(c => c.segment === "VIP").length,
    totalSpend: customers.reduce((s, c) => s + (c.total_lifetime_spend || 0), 0),
    whatsapp: customers.filter(c => c.whatsapp_opted_in).length,
  };

  if (loading) return (
    <div style={{ background: BG, minHeight: "100vh", display: "flex", alignItems: "center", justifyContent: "center" }}>
      <div style={{ color: ACCENT, fontSize: 18 }}>Loading Customer Profiles…</div>
    </div>
  );

  return (
    <div style={{ background: BG, minHeight: "100vh", color: "#fff", fontFamily: "system-ui, sans-serif", padding: "32px 24px" }}>
      {/* Header */}
      <div style={{ display: "flex", justifyContent: "space-between", alignItems: "flex-start", marginBottom: 28, flexWrap: "wrap", gap: 12 }}>
        <div>
          <div style={{ color: MUTED, fontSize: 13, marginBottom: 4 }}>Indiabazar</div>
          <h1 style={{ margin: 0, fontSize: 26, fontWeight: 700, color: "#fff" }}>👥 Customer Profiles</h1>
          <div style={{ color: MUTED, fontSize: 13, marginTop: 4 }}>Loyalty, preferences & regional personalization for your community</div>
        </div>
        <div style={{ display: "flex", gap: 10 }}>
          <button onClick={exportCSV} style={{ background: CARD, border: `1px solid ${BORDER}`, color: "#fff", padding: "9px 18px", borderRadius: 8, cursor: "pointer", fontSize: 13 }}>↓ Export CSV</button>
          <button onClick={openCreate} style={{ background: ACCENT, border: "none", color: "#fff", padding: "9px 20px", borderRadius: 8, cursor: "pointer", fontWeight: 600, fontSize: 14 }}>+ Add Customer</button>
        </div>
      </div>

      {/* Stats */}
      <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(160px, 1fr))", gap: 14, marginBottom: 24 }}>
        {[
          { label: "Total Customers", value: stats.total, icon: "👥" },
          { label: "VIP Members", value: stats.vip, icon: "⭐" },
          { label: "Total Lifetime Spend", value: formatCurrency(stats.totalSpend), icon: "💰" },
          { label: "WhatsApp Opted-In", value: stats.whatsapp, icon: "📱" },
        ].map(s => (
          <div key={s.label} style={{ background: CARD, border: `1px solid ${BORDER}`, borderRadius: 10, padding: "16px 18px" }}>
            <div style={{ fontSize: 22, marginBottom: 8 }}>{s.icon}</div>
            <div style={{ color: "#fff", fontSize: 22, fontWeight: 700 }}>{s.value}</div>
            <div style={{ color: MUTED, fontSize: 12, marginTop: 2 }}>{s.label}</div>
          </div>
        ))}
      </div>

      {/* Error */}
      {error && (
        <div style={{ background: "#1a0000", border: "1px solid #dc2626", borderRadius: 8, padding: "12px 16px", marginBottom: 20, color: "#f87171", display: "flex", justifyContent: "space-between" }}>
          <span>⚠ {error}</span>
          <button onClick={() => setError(null)} style={{ background: "none", border: "none", color: "#f87171", cursor: "pointer" }}>✕</button>
        </div>
      )}

      {/* Filters */}
      <div style={{ display: "flex", gap: 10, marginBottom: 20, flexWrap: "wrap" }}>
        <input value={search} onChange={e => setSearch(e.target.value)} placeholder="Search by name, phone, region…"
          style={{ background: CARD, border: `1px solid ${BORDER}`, color: "#fff", padding: "9px 14px", borderRadius: 8, fontSize: 14, flex: 1, minWidth: 220, outline: "none" }} />
        <select value={filterSegment} onChange={e => setFilterSegment(e.target.value)}
          style={{ background: CARD, border: `1px solid ${BORDER}`, color: "#fff", padding: "9px 12px", borderRadius: 8, fontSize: 13, cursor: "pointer", outline: "none" }}>
          <option value="all">All Segments</option>
          {SEGMENTS.map(s => <option key={s} value={s}>{s}</option>)}
        </select>
        <select value={filterRegion} onChange={e => setFilterRegion(e.target.value)}
          style={{ background: CARD, border: `1px solid ${BORDER}`, color: "#fff", padding: "9px 12px", borderRadius: 8, fontSize: 13, cursor: "pointer", outline: "none" }}>
          {regions.map(r => <option key={r} value={r}>{r === "all" ? "All Regions" : r}</option>)}
        </select>
      </div>

      {/* Table */}
      {filtered.length === 0 ? (
        <div style={{ background: CARD, border: `1px solid ${BORDER}`, borderRadius: 12, padding: "60px 24px", textAlign: "center" }}>
          <div style={{ fontSize: 48, marginBottom: 16 }}>👥</div>
          <div style={{ color: "#fff", fontSize: 18, marginBottom: 8 }}>No customers found</div>
          <div style={{ color: MUTED, fontSize: 14, marginBottom: 24 }}>Start building your customer loyalty database</div>
          <button onClick={openCreate} style={{ background: ACCENT, border: "none", color: "#fff", padding: "10px 24px", borderRadius: 8, cursor: "pointer", fontWeight: 600 }}>+ Add First Customer</button>
        </div>
      ) : (
        <div style={{ background: CARD, border: `1px solid ${BORDER}`, borderRadius: 12, overflow: "hidden" }}>
          <div style={{ overflowX: "auto" }}>
            <table style={{ width: "100%", borderCollapse: "collapse" }}>
              <thead>
                <tr style={{ borderBottom: `1px solid ${BORDER}` }}>
                  {[
                    { label: "Customer", field: "customer_name" },
                    { label: "Region", field: "regional_background" },
                    { label: "Segment", field: "segment" },
                    { label: "Loyalty Pts", field: "loyalty_points" },
                    { label: "Lifetime Spend", field: "total_lifetime_spend" },
                    { label: "Last Purchase", field: "last_purchase_date" },
                    { label: "Notifications", field: null },
                    { label: "Actions", field: null },
                  ].map(col => (
                    <th key={col.label} onClick={() => col.field && handleSort(col.field as keyof CustomerProfile)}
                      style={{ padding: "14px 16px", textAlign: "left", color: MUTED, fontSize: 12, fontWeight: 600, textTransform: "uppercase", cursor: col.field ? "pointer" : "default", userSelect: "none", whiteSpace: "nowrap" }}>
                      {col.label} {col.field && sortField === col.field ? (sortDir === "asc" ? "↑" : "↓") : ""}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {filtered.map(c => (
                  <tr key={c.customer_id} style={{ borderBottom: `1px solid ${BORDER}` }}
                    onMouseEnter={e => (e.currentTarget.style.background = "#0f0f0f")}
                    onMouseLeave={e => (e.currentTarget.style.background = "transparent")}>
                    <td style={{ padding: "14px 16px" }}>
                      <div style={{ fontWeight: 600, color: "#fff" }}>{c.customer_name}</div>
                      <div style={{ color: MUTED, fontSize: 12 }}>{c.phone}</div>
                      {c.birthday && (() => {
                        const bday = new Date(c.birthday);
                        const today = new Date();
                        const upcoming = bday.getMonth() === today.getMonth() && bday.getDate() >= today.getDate() - 1 && bday.getDate() <= today.getDate() + 7;
                        return upcoming ? <div style={{ color: ACCENT, fontSize: 11, marginTop: 2 }}>🎂 Birthday soon!</div> : null;
                      })()}
                    </td>
                    <td style={{ padding: "14px 16px" }}>
                      <div style={{ color: "#fff", fontSize: 13 }}>{c.regional_background || "—"}</div>
                      {c.dietary_restrictions && <div style={{ color: MUTED, fontSize: 11, marginTop: 2 }}>🌿 {c.dietary_restrictions}</div>}
                    </td>
                    <td style={{ padding: "14px 16px" }}>
                      <span style={{ background: `${segmentColor(c.segment)}20`, color: segmentColor(c.segment), border: `1px solid ${segmentColor(c.segment)}40`, borderRadius: 20, padding: "3px 10px", fontSize: 12, fontWeight: 600 }}>
                        {c.segment}
                      </span>
                    </td>
                    <td style={{ padding: "14px 16px", color: ACCENT, fontWeight: 700 }}>{(c.loyalty_points || 0).toLocaleString()}</td>
                    <td style={{ padding: "14px 16px", color: "#fff", fontWeight: 600 }}>{formatCurrency(c.total_lifetime_spend)}</td>
                    <td style={{ padding: "14px 16px", color: "#fff", fontSize: 13 }}>{formatDate(c.last_purchase_date)}</td>
                    <td style={{ padding: "14px 16px" }}>
                      <div style={{ display: "flex", gap: 6 }}>
                        {c.whatsapp_opted_in && <span style={{ background: "#16a34a20", color: "#16a34a", border: "1px solid #16a34a40", borderRadius: 4, padding: "2px 6px", fontSize: 11 }}>WA</span>}
                        {c.sms_opted_in && <span style={{ background: "#2563eb20", color: "#60a5fa", border: "1px solid #2563eb40", borderRadius: 4, padding: "2px 6px", fontSize: 11 }}>SMS</span>}
                        {!c.whatsapp_opted_in && !c.sms_opted_in && <span style={{ color: MUTED, fontSize: 11 }}>None</span>}
                      </div>
                    </td>
                    <td style={{ padding: "14px 16px" }}>
                      <div style={{ display: "flex", gap: 8 }}>
                        <button onClick={() => setViewCustomer(c)} style={{ background: "none", border: `1px solid ${BORDER}`, color: MUTED, padding: "5px 10px", borderRadius: 6, cursor: "pointer", fontSize: 12 }}>View</button>
                        <button onClick={() => openEdit(c)} style={{ background: "none", border: `1px solid ${BORDER}`, color: "#fff", padding: "5px 10px", borderRadius: 6, cursor: "pointer", fontSize: 12 }}>Edit</button>
                        <button onClick={() => setDeleteConfirm(c.customer_id)} style={{ background: "none", border: `1px solid #dc262640`, color: "#dc2626", padding: "5px 10px", borderRadius: 6, cursor: "pointer", fontSize: 12 }}>Del</button>
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <div style={{ padding: "12px 16px", color: MUTED, fontSize: 12, borderTop: `1px solid ${BORDER}` }}>
            {filtered.length} customer{filtered.length !== 1 ? "s" : ""} · {customers.filter(c => c.whatsapp_opted_in).length} on WhatsApp
          </div>
        </div>
      )}

      {/* View Customer Panel */}
      {viewCustomer && (
        <div style={{ position: "fixed", inset: 0, background: "rgba(0,0,0,0.85)", display: "flex", alignItems: "center", justifyContent: "center", zIndex: 200, padding: 16 }}>
          <div style={{ background: CARD, border: `1px solid ${BORDER}`, borderRadius: 16, width: "100%", maxWidth: 560, maxHeight: "90vh", overflowY: "auto", padding: 28 }}>
            <div style={{ display: "flex", justifyContent: "space-between", alignItems: "flex-start", marginBottom: 20 }}>
              <div>
                <h2 style={{ margin: 0, color: "#fff", fontSize: 22 }}>{viewCustomer.customer_name}</h2>
                <div style={{ color: MUTED, fontSize: 13, marginTop: 4 }}>{viewCustomer.phone} · Since {formatDate(viewCustomer.customer_since)}</div>
              </div>
              <button onClick={() => setViewCustomer(null)} style={{ background: "none", border: "none", color: MUTED, fontSize: 22, cursor: "pointer" }}>✕</button>
            </div>

            <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 16 }}>
              {[
                { label: "Segment", value: <span style={{ color: segmentColor(viewCustomer.segment), fontWeight: 700 }}>{viewCustomer.segment}</span> },
                { label: "Regional Background", value: viewCustomer.regional_background || "—" },
                { label: "Loyalty Points", value: <span style={{ color: ACCENT, fontWeight: 700 }}>{(viewCustomer.loyalty_points || 0).toLocaleString()}</span> },
                { label: "Lifetime Spend", value: <span style={{ color: "#16a34a", fontWeight: 700 }}>{formatCurrency(viewCustomer.total_lifetime_spend)}</span> },
                { label: "Birthday", value: formatDate(viewCustomer.birthday) },
                { label: "Anniversary", value: formatDate(viewCustomer.anniversary) },
                { label: "Last Purchase", value: formatDate(viewCustomer.last_purchase_date) },
                { label: "WhatsApp", value: viewCustomer.whatsapp_opted_in ? "✅ Opted-In" : "❌ No" },
                { label: "SMS", value: viewCustomer.sms_opted_in ? "✅ Opted-In" : "❌ No" },
              ].map(row => (
                <div key={row.label} style={{ background: BG, border: `1px solid ${BORDER}`, borderRadius: 8, padding: "12px 14px" }}>
                  <div style={{ color: MUTED, fontSize: 11, marginBottom: 4, textTransform: "uppercase", letterSpacing: "0.05em" }}>{row.label}</div>
                  <div style={{ color: "#fff", fontSize: 14 }}>{row.value}</div>
                </div>
              ))}
            </div>

            {viewCustomer.preferred_brands && (
              <div style={{ background: BG, border: `1px solid ${BORDER}`, borderRadius: 8, padding: "12px 14px", marginTop: 12 }}>
                <div style={{ color: MUTED, fontSize: 11, marginBottom: 6, textTransform: "uppercase" }}>Preferred Brands</div>
                <div style={{ color: "#fff", fontSize: 14 }}>{viewCustomer.preferred_brands}</div>
              </div>
            )}
            {viewCustomer.watchlist_items && (
              <div style={{ background: `${ACCENT}10`, border: `1px solid ${ACCENT}30`, borderRadius: 8, padding: "12px 14px", marginTop: 12 }}>
                <div style={{ color: ACCENT, fontSize: 11, marginBottom: 6, textTransform: "uppercase", fontWeight: 700 }}>👁 Watchlist Items</div>
                <div style={{ color: "#fff", fontSize: 14 }}>{viewCustomer.watchlist_items}</div>
              </div>
            )}
            {viewCustomer.dietary_restrictions && (
              <div style={{ background: "#16a34a10", border: "1px solid #16a34a30", borderRadius: 8, padding: "12px 14px", marginTop: 12 }}>
                <div style={{ color: "#16a34a", fontSize: 11, marginBottom: 6, textTransform: "uppercase", fontWeight: 700 }}>🌿 Dietary Restrictions</div>
                <div style={{ color: "#fff", fontSize: 14 }}>{viewCustomer.dietary_restrictions}</div>
              </div>
            )}
            {viewCustomer.notes && (
              <div style={{ background: BG, border: `1px solid ${BORDER}`, borderRadius: 8, padding: "12px 14px", marginTop: 12 }}>
                <div style={{ color: MUTED, fontSize: 11, marginBottom: 6 }}>Notes</div>
                <div style={{ color: "#fff", fontSize: 14 }}>{viewCustomer.notes}</div>
              </div>
            )}
            <div style={{ display: "flex", gap: 10, marginTop: 20 }}>
              <button onClick={() => { setViewCustomer(null); openEdit(viewCustomer); }} style={{ flex: 1, background: ACCENT, border: "none", color: "#fff", padding: "10px", borderRadius: 8, cursor: "pointer", fontWeight: 600 }}>Edit Profile</button>
              <button onClick={() => setViewCustomer(null)} style={{ flex: 1, background: "none", border: `1px solid ${BORDER}`, color: "#fff", padding: "10px", borderRadius: 8, cursor: "pointer" }}>Close</button>
            </div>
          </div>
        </div>
      )}

      {/* Delete Confirm */}
      {deleteConfirm && (
        <div style={{ position: "fixed", inset: 0, background: "rgba(0,0,0,0.8)", display: "flex", alignItems: "center", justifyContent: "center", zIndex: 200 }}>
          <div style={{ background: CARD, border: `1px solid ${BORDER}`, borderRadius: 12, padding: 28, maxWidth: 380, width: "90%" }}>
            <div style={{ fontSize: 20, fontWeight: 700, color: "#fff", marginBottom: 10 }}>Delete Customer?</div>
            <div style={{ color: MUTED, marginBottom: 24, fontSize: 14 }}>
              This will permanently delete <strong style={{ color: "#fff" }}>{customers.find(c => c.customer_id === deleteConfirm)?.customer_name}</strong> and all their preferences. This cannot be undone.
            </div>
            <div style={{ display: "flex", gap: 10, justifyContent: "flex-end" }}>
              <button onClick={() => setDeleteConfirm(null)} style={{ background: "none", border: `1px solid ${BORDER}`, color: "#fff", padding: "9px 20px", borderRadius: 8, cursor: "pointer" }}>Cancel</button>
              <button onClick={() => handleDelete(deleteConfirm)} style={{ background: "#dc2626", border: "none", color: "#fff", padding: "9px 20px", borderRadius: 8, cursor: "pointer", fontWeight: 600 }}>Delete</button>
            </div>
          </div>
        </div>
      )}

      {/* Create/Edit Modal */}
      {modalOpen && editingCustomer && (
        <div style={{ position: "fixed", inset: 0, background: "rgba(0,0,0,0.85)", display: "flex", alignItems: "flex-end", justifyContent: "center", zIndex: 100 }}>
          <div style={{ background: CARD, border: `1px solid ${BORDER}`, borderRadius: "16px 16px 0 0", width: "100%", maxWidth: 800, maxHeight: "94vh", overflowY: "auto", padding: 28 }}>
            <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: 24 }}>
              <h2 style={{ margin: 0, color: "#fff", fontSize: 20 }}>{customers.find(c => c.customer_id === editingCustomer.customer_id && c.id) ? "Edit" : "New"} Customer Profile</h2>
              <button onClick={() => setModalOpen(false)} style={{ background: "none", border: "none", color: MUTED, fontSize: 22, cursor: "pointer" }}>✕</button>
            </div>

            {/* Section: Basic Info */}
            <div style={{ color: ACCENT, fontSize: 12, fontWeight: 700, textTransform: "uppercase", letterSpacing: "0.08em", marginBottom: 12 }}>Basic Information</div>
            <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 14, marginBottom: 20 }}>
              {[
                { label: "Customer Name *", field: "customer_name", type: "text" },
                { label: "Phone", field: "phone", type: "text" },
                { label: "Birthday", field: "birthday", type: "date" },
                { label: "Anniversary", field: "anniversary", type: "date" },
                { label: "Customer Since", field: "customer_since", type: "date" },
                { label: "Last Purchase Date", field: "last_purchase_date", type: "date" },
              ].map(f => (
                <div key={f.field}>
                  <label style={{ color: MUTED, fontSize: 12, display: "block", marginBottom: 5 }}>{f.label}</label>
                  <input type={f.type} value={(editingCustomer as any)[f.field] ?? ""} onChange={e => setEditingCustomer(c => c ? { ...c, [f.field]: e.target.value } : c)}
                    style={{ width: "100%", background: BG, border: `1px solid ${BORDER}`, color: "#fff", padding: "9px 12px", borderRadius: 8, fontSize: 14, boxSizing: "border-box", outline: "none" }} />
                </div>
              ))}
              <div>
                <label style={{ color: MUTED, fontSize: 12, display: "block", marginBottom: 5 }}>Segment</label>
                <select value={editingCustomer.segment} onChange={e => setEditingCustomer(c => c ? { ...c, segment: e.target.value } : c)}
                  style={{ width: "100%", background: BG, border: `1px solid ${BORDER}`, color: "#fff", padding: "9px 12px", borderRadius: 8, fontSize: 14, cursor: "pointer", outline: "none" }}>
                  {SEGMENTS.map(s => <option key={s} value={s}>{s}</option>)}
                </select>
              </div>
              <div>
                <label style={{ color: MUTED, fontSize: 12, display: "block", marginBottom: 5 }}>Regional Background</label>
                <select value={editingCustomer.regional_background} onChange={e => setEditingCustomer(c => c ? { ...c, regional_background: e.target.value } : c)}
                  style={{ width: "100%", background: BG, border: `1px solid ${BORDER}`, color: "#fff", padding: "9px 12px", borderRadius: 8, fontSize: 14, cursor: "pointer", outline: "none" }}>
                  <option value="">Select Region</option>
                  {REGIONAL_BACKGROUNDS.map(r => <option key={r} value={r}>{r}</option>)}
                </select>
              </div>
            </div>

            {/* Section: Preferences */}
            <div style={{ color: ACCENT, fontSize: 12, fontWeight: 700, textTransform: "uppercase", letterSpacing: "0.08em", marginBottom: 12 }}>Preferences & Behaviour</div>
            <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 14, marginBottom: 20 }}>
              {[
                { label: "Preferred Brands", field: "preferred_brands" },
                { label: "Dietary Restrictions", field: "dietary_restrictions" },
                { label: "Frequently Bought Categories", field: "frequently_bought_categories" },
                { label: "Watchlist Items", field: "watchlist_items" },
              ].map(f => (
                <div key={f.field}>
                  <label style={{ color: MUTED, fontSize: 12, display: "block", marginBottom: 5 }}>{f.label}</label>
                  <input value={(editingCustomer as any)[f.field] ?? ""} onChange={e => setEditingCustomer(c => c ? { ...c, [f.field]: e.target.value } : c)}
                    placeholder="Comma-separated"
                    style={{ width: "100%", background: BG, border: `1px solid ${BORDER}`, color: "#fff", padding: "9px 12px", borderRadius: 8, fontSize: 14, boxSizing: "border-box", outline: "none" }} />
                </div>
              ))}
            </div>

            {/* Section: Financial */}
            <div style={{ color: ACCENT, fontSize: 12, fontWeight: 700, textTransform: "uppercase", letterSpacing: "0.08em", marginBottom: 12 }}>Financial & Loyalty</div>
            <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 14, marginBottom: 20 }}>
              {[
                { label: "Loyalty Points", field: "loyalty_points" },
                { label: "Total Lifetime Spend (₹)", field: "total_lifetime_spend" },
              ].map(f => (
                <div key={f.field}>
                  <label style={{ color: MUTED, fontSize: 12, display: "block", marginBottom: 5 }}>{f.label}</label>
                  <input type="number" value={(editingCustomer as any)[f.field] ?? 0} onChange={e => setEditingCustomer(c => c ? { ...c, [f.field]: parseFloat(e.target.value) || 0 } : c)}
                    style={{ width: "100%", background: BG, border: `1px solid ${BORDER}`, color: "#fff", padding: "9px 12px", borderRadius: 8, fontSize: 14, boxSizing: "border-box", outline: "none" }} />
                </div>
              ))}
            </div>

            {/* Notifications */}
            <div style={{ display: "flex", gap: 28, marginBottom: 20 }}>
              {[
                { label: "WhatsApp Opted-In", field: "whatsapp_opted_in" },
                { label: "SMS Opted-In", field: "sms_opted_in" },
              ].map(f => (
                <label key={f.field} style={{ display: "flex", alignItems: "center", gap: 8, cursor: "pointer", color: "#fff", fontSize: 14 }}>
                  <input type="checkbox" checked={(editingCustomer as any)[f.field]} onChange={e => setEditingCustomer(c => c ? { ...c, [f.field]: e.target.checked } : c)}
                    style={{ accentColor: ACCENT, width: 16, height: 16 }} />
                  {f.label}
                </label>
              ))}
            </div>

            <div style={{ marginBottom: 20 }}>
              <label style={{ color: MUTED, fontSize: 12, display: "block", marginBottom: 5 }}>Notes</label>
              <textarea value={editingCustomer.notes} onChange={e => setEditingCustomer(c => c ? { ...c, notes: e.target.value } : c)} rows={3}
                style={{ width: "100%", background: BG, border: `1px solid ${BORDER}`, color: "#fff", padding: "9px 12px", borderRadius: 8, fontSize: 14, boxSizing: "border-box", outline: "none", resize: "vertical" }} />
            </div>

            <div style={{ display: "flex", gap: 12, justifyContent: "flex-end", paddingTop: 16, borderTop: `1px solid ${BORDER}` }}>
              <button onClick={() => setModalOpen(false)} style={{ background: "none", border: `1px solid ${BORDER}`, color: "#fff", padding: "10px 24px", borderRadius: 8, cursor: "pointer" }}>Cancel</button>
              <button onClick={handleSave} disabled={saving || !editingCustomer.customer_name} style={{ background: ACCENT, border: "none", color: "#fff", padding: "10px 24px", borderRadius: 8, cursor: saving ? "not-allowed" : "pointer", fontWeight: 600, opacity: saving || !editingCustomer.customer_name ? 0.7 : 1 }}>
                {saving ? "Saving…" : "Save Customer"}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}