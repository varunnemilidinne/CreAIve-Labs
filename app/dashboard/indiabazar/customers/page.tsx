"use client";

import { useEffect, useState, useRef } from "react";
import { useRouter } from "next/navigation";
import { supabase } from "@/lib/supabase";

const SEGMENTS = [
  "All",
  "New Walk-Ins",
  "Weekly Regulars",
  "Festival Shoppers",
  "Special Order Customers",
  "Bulk Buyers",
  "Lapsed Community",
  "Regional Niche Shoppers",
];

const SEGMENT_COLORS: Record<string, string> = {
  "New Walk-Ins": "#22C55E",
  "Weekly Regulars": "#3B82F6",
  "Festival Shoppers": "#F59E0B",
  "Special Order Customers": "#8B5CF6",
  "Bulk Buyers": "#EC4899",
  "Lapsed Community": "#6B7280",
  "Regional Niche Shoppers": "#FF6B00",
};

interface Customer {
  id: string;
  name: string;
  phone: string;
  email?: string;
  total_spent: number;
  last_visit: string;
  segment: string;
  notes?: string;
  address?: string;
  tenant_id: string;
}

interface OrderHistory {
  id: string;
  service: string;
  total_amount: number;
  created_at: string;
  status: string;
}

interface ModalState {
  open: boolean;
  mode: "create" | "edit";
  customer?: Customer;
}

function getInitials(name: string) {
  return name.split(" ").map(p => p[0]).join("").toUpperCase().slice(0, 2);
}

function avatarColor(name: string) {
  const colors = ["#FF6B00", "#3B82F6", "#8B5CF6", "#22C55E", "#EC4899", "#F59E0B"];
  let hash = 0;
  for (let i = 0; i < name.length; i++) hash = name.charCodeAt(i) + ((hash << 5) - hash);
  return colors[Math.abs(hash) % colors.length];
}

export default function CustomersPage() {
  const router = useRouter();
  const [tenantId, setTenantId] = useState<string | null>(null);
  const [brandName, setBrandName] = useState("");
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [customers, setCustomers] = useState<Customer[]>([]);
  const [filteredCustomers, setFilteredCustomers] = useState<Customer[]>([]);
  const [search, setSearch] = useState("");
  const [activeSegment, setActiveSegment] = useState("All");
  const [expandedId, setExpandedId] = useState<string | null>(null);
  const [expandedHistory, setExpandedHistory] = useState<Record<string, OrderHistory[]>>({});
  const [loadingHistory, setLoadingHistory] = useState<string | null>(null);
  const [modal, setModal] = useState<ModalState>({ open: false, mode: "create" });
  const [formState, setFormState] = useState({ name: "", phone: "", email: "", segment: "New Walk-Ins", notes: "", address: "" });
  const [saving, setSaving] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);
  const [smsCustomer, setSmsCustomer] = useState<Customer | null>(null);
  const [smsText, setSmsText] = useState("");
  const [smsSending, setSmsSending] = useState(false);

  useEffect(() => { initPage(); }, []);

  useEffect(() => {
    let list = customers;
    if (activeSegment !== "All") list = list.filter(c => c.segment === activeSegment);
    if (search.trim()) {
      const q = search.toLowerCase();
      list = list.filter(c => c.name.toLowerCase().includes(q) || c.phone.includes(q) || (c.email || "").toLowerCase().includes(q));
    }
    setFilteredCustomers(list);
  }, [customers, activeSegment, search]);

  async function initPage() {
    try {
      const { data: { user } } = await supabase.auth.getUser();
      if (!user) { router.push("/login"); return; }
      const { data: profile } = await supabase.from("profiles").select("tenant_id").eq("id", user.id).single();
      if (!profile) throw new Error("Profile not found");
      setTenantId(profile.tenant_id);
      const { data: settings } = await supabase.from("tenant_settings").select("dashboard_config").eq("tenant_id", profile.tenant_id).single();
      setBrandName(settings?.dashboard_config?.brandName || "Indiabazar");
      await fetchCustomers(profile.tenant_id);
    } catch (err: any) {
      setError(err.message);
    } finally {
      setLoading(false);
    }
  }

  async function fetchCustomers(tid: string) {
    const { data, error: err } = await supabase.from("customers").select("*").eq("tenant_id", tid).order("last_visit", { ascending: false });
    if (err) throw err;
    setCustomers(data || []);
  }

  async function fetchHistory(customerId: string) {
    if (!tenantId) return;
    setLoadingHistory(customerId);
    const { data } = await supabase.from("orders").select("id, service, total_amount, created_at, status").eq("tenant_id", tenantId).eq("customer_id", customerId).order("created_at", { ascending: false }).limit(10);
    setExpandedHistory(h => ({ ...h, [customerId]: data || [] }));
    setLoadingHistory(null);
  }

  function toggleExpand(id: string) {
    if (expandedId === id) { setExpandedId(null); return; }
    setExpandedId(id);
    if (!expandedHistory[id]) fetchHistory(id);
  }

  function openCreate() {
    setFormState({ name: "", phone: "", email: "", segment: "New Walk-Ins", notes: "", address: "" });
    setFormError(null);
    setModal({ open: true, mode: "create" });
  }

  function openEdit(c: Customer) {
    setFormState({ name: c.name, phone: c.phone, email: c.email || "", segment: c.segment, notes: c.notes || "", address: c.address || "" });
    setFormError(null);
    setModal({ open: true, mode: "edit", customer: c });
  }

  async function handleSave() {
    if (!tenantId) return;
    if (!formState.name.trim()) { setFormError("Name is required"); return; }
    if (!formState.phone.trim()) { setFormError("Phone is required"); return; }
    setSaving(true); setFormError(null);
    try {
      const payload = { tenant_id: tenantId, name: formState.name.trim(), phone: formState.phone.trim(), email: formState.email.trim() || null, segment: formState.segment, notes: formState.notes.trim(), address: formState.address.trim(), last_visit: new Date().toISOString() };
      if (modal.mode === "create") {
        const { error: e } = await supabase.from("customers").insert([{ ...payload, total_spent: 0 }]);
        if (e) throw e;
      } else if (modal.mode === "edit" && modal.customer) {
        const { error: e } = await supabase.from("customers").update(payload).eq("id", modal.customer.id).eq("tenant_id", tenantId);
        if (e) throw e;
      }
      setModal({ open: false, mode: "create" });
      await fetchCustomers(tenantId);
    } catch (err: any) {
      setFormError(err.message);
    } finally {
      setSaving(false);
    }
  }

  async function handleDelete() {
    if (!tenantId || !modal.customer) return;
    setSaving(true);
    const { error: e } = await supabase.from("customers").delete().eq("id", modal.customer.id).eq("tenant_id", tenantId);
    if (e) { setFormError(e.message); setSaving(false); return; }
    setModal({ open: false, mode: "create" });
    await fetchCustomers(tenantId);
    setSaving(false);
  }

  async function handleSendSms() {
    if (!smsCustomer || !smsText.trim()) return;
    setSmsSending(true);
    await supabase.from("sms_log").insert([{ tenant_id: tenantId, customer_id: smsCustomer.id, message: smsText.trim(), sent_at: new Date().toISOString(), phone: smsCustomer.phone }]);
    setSmsSending(false);
    setSmsCustomer(null);
    setSmsText("");
  }

  const segmentCounts = SEGMENTS.reduce<Record<string, number>>((acc, s) => {
    acc[s] = s === "All" ? customers.length : customers.filter(c => c.segment === s).length;
    return acc;
  }, {});

  if (loading) return (
    <div style={{ background: "#030303", minHeight: "100vh", display: "flex", alignItems: "center", justifyContent: "center" }}>
      <div style={{ textAlign: "center" }}>
        <div style={{ width: 48, height: 48, border: "3px solid #111", borderTop: "3px solid #FF6B00", borderRadius: "50%", animation: "spin 0.8s linear infinite", margin: "0 auto 16px" }} />
        <p style={{ color: "#555", fontFamily: "sans-serif" }}>Loading customers…</p>
      </div>
      <style>{`@keyframes spin{to{transform:rotate(360deg)}}`}</style>
    </div>
  );

  if (error) return (
    <div style={{ background: "#030303", minHeight: "100vh", display: "flex", alignItems: "center", justifyContent: "center", fontFamily: "sans-serif" }}>
      <div style={{ textAlign: "center" }}>
        <div style={{ fontSize: 48, marginBottom: 12 }}>⚠️</div>
        <h2 style={{ color: "#EF4444", marginBottom: 8 }}>Error loading customers</h2>
        <p style={{ color: "#555", marginBottom: 24 }}>{error}</p>
        <button onClick={() => { setLoading(true); setError(null); initPage(); }} style={{ background: "#FF6B00", color: "#fff", border: "none", borderRadius: 8, padding: "10px 24px", cursor: "pointer", fontWeight: 600 }}>Retry</button>
      </div>
    </div>
  );

  return (
    <div style={{ background: "#030303", minHeight: "100vh", fontFamily: "'Inter', sans-serif", color: "#fff" }}>
      <style>{`@keyframes spin{to{transform:rotate(360deg)}} *{box-sizing:border-box}`}</style>

      {/* Header */}
      <div style={{ background: "#0a0a0a", borderBottom: "1px solid #111", padding: "20px 32px", display: "flex", justifyContent: "space-between", alignItems: "center", flexWrap: "wrap", gap: 12 }}>
        <div style={{ display: "flex", alignItems: "center", gap: 10 }}>
          <span style={{ color: "#FF6B00", fontSize: 22 }}>👥</span>
          <h1 style={{ fontSize: 20, fontWeight: 700, margin: 0 }}>Customers</h1>
          <span style={{ color: "#555", fontSize: 13 }}>— {brandName}</span>
          <span style={{ background: "#111", border: "1px solid #222", borderRadius: 20, padding: "2px 10px", fontSize: 12, color: "#888", marginLeft: 4 }}>{customers.length}</span>
        </div>
        <button onClick={openCreate} style={{ background: "#FF6B00", color: "#fff", border: "none", borderRadius: 8, padding: "9px 18px", cursor: "pointer", fontWeight: 600, fontSize: 13 }}>+ Add Customer</button>
      </div>

      <div style={{ padding: "24px 32px" }}>

        {/* Search */}
        <div style={{ position: "relative", marginBottom: 16, maxWidth: 480 }}>
          <span style={{ position: "absolute", left: 12, top: "50%", transform: "translateY(-50%)", fontSize: 16, color: "#555" }}>🔍</span>
          <input value={search} onChange={e => setSearch(e.target.value)} placeholder="Search by name, phone or email…"
            style={{ width: "100%", background: "#0a0a0a", border: "1px solid #222", borderRadius: 10, padding: "11px 12px 11px 38px", color: "#fff", fontSize: 14, outline: "none" }} />
        </div>

        {/* Segment Chips */}
        <div style={{ display: "flex", gap: 8, flexWrap: "wrap", marginBottom: 24 }}>
          {SEGMENTS.map(s => (
            <button key={s} onClick={() => setActiveSegment(s)}
              style={{ background: activeSegment === s ? (s === "All" ? "#FF6B00" : SEGMENT_COLORS[s] || "#FF6B00") : "#0a0a0a", color: activeSegment === s ? "#fff" : "#888", border: `1px solid ${activeSegment === s ? "transparent" : "#222"}`, borderRadius: 20, padding: "6px 14px", cursor: "pointer", fontSize: 12, fontWeight: 500, display: "flex", alignItems: "center", gap: 6 }}>
              {s}
              <span style={{ background: activeSegment === s ? "#ffffff33" : "#111", borderRadius: 10, padding: "0px 6px", fontSize: 11 }}>{segmentCounts[s] || 0}</span>
            </button>
          ))}
        </div>

        {/* Customer List */}
        {filteredCustomers.length === 0 ? (
          <div style={{ background: "#0a0a0a", border: "1px solid #111", borderRadius: 12, padding: 60, textAlign: "center" }}>
            <div style={{ fontSize: 48, marginBottom: 12 }}>👤</div>
            <h3 style={{ color: "#555", margin: "0 0 8px" }}>No customers found</h3>
            <p style={{ color: "#333", margin: "0 0 24px", fontSize: 13 }}>{search ? "Try a different search term" : "Add your first customer to get started"}</p>
            <button onClick={openCreate} style={{ background: "#FF6B00", color: "#fff", border: "none", borderRadius: 8, padding: "10px 24px", cursor: "pointer", fontWeight: 600 }}>+ Add Customer</button>
          </div>
        ) : (
          <div style={{ background: "#0a0a0a", border: "1px solid #111", borderRadius: 12, overflow: "hidden" }}>
            {/* Table header */}
            <div style={{ display: "grid", gridTemplateColumns: "2fr 1.2fr 1fr 1fr 1.5fr 100px", gap: 0, padding: "10px 20px", borderBottom: "1px solid #111", background: "#050505" }}>
              {["Customer", "Phone", "Total Spent", "Last Visit", "Segment", "Actions"].map(h => (
                <div key={h} style={{ fontSize: 11, color: "#444", fontWeight: 600, textTransform: "uppercase", letterSpacing: "0.06em" }}>{h}</div>
              ))}
            </div>

            {filteredCustomers.map((c, i) => {
              const isExpanded = expandedId === c.id;
              return (
                <div key={c.id} style={{ borderBottom: i < filteredCustomers.length - 1 ? "1px solid #0d0d0d" : "none" }}>
                  {/* Main Row */}
                  <div style={{ display: "grid", gridTemplateColumns: "2fr 1.2fr 1fr 1fr 1.5fr 100px", gap: 0, padding: "14px 20px", alignItems: "center", cursor: "pointer" }} onClick={() => toggleExpand(c.id)}>
                    <div style={{ display: "flex", alignItems: "center", gap: 12 }}>
                      <div style={{ width: 38, height: 38, borderRadius: "50%", background: avatarColor(c.name), display: "flex", alignItems: "center", justifyContent: "center", fontSize: 13, fontWeight: 700, color: "#fff", flexShrink: 0 }}>
                        {getInitials(c.name)}
                      </div>
                      <div>
                        <div style={{ fontWeight: 600, fontSize: 14 }}>{c.name}</div>
                        {c.email && <div style={{ fontSize: 11, color: "#555" }}>{c.email}</div>}
                      </div>
                    </div>
                    <div style={{ fontSize: 13, color: "#bbb" }}>{c.phone}</div>
                    <div style={{ fontSize: 14, fontWeight: 600, color: "#FF6B00" }}>£{(c.total_spent || 0).toFixed(2)}</div>
                    <div style={{ fontSize: 12, color: "#555" }}>{c.last_visit ? new Date(c.last_visit).toLocaleDateString("en-GB", { day: "numeric", month: "short", year: "numeric" }) : "—"}</div>
                    <div>
                      <span style={{ background: `${SEGMENT_COLORS[c.segment] || "#555"}22`, color: SEGMENT_COLORS[c.segment] || "#888", borderRadius: 6, padding: "3px 10px", fontSize: 11, fontWeight: 500 }}>
                        {c.segment}
                      </span>
                    </div>
                    <div style={{ display: "flex", gap: 6 }} onClick={e => e.stopPropagation()}>
                      <button onClick={() => openEdit(c)} style={{ background: "#111", border: "1px solid #222", borderRadius: 6, color: "#888", cursor: "pointer", padding: "5px 10px", fontSize: 12 }}>✏️</button>
                      <button onClick={() => { setSmsCustomer(c); setSmsText(""); }} style={{ background: "#111", border: "1px solid #222", borderRadius: 6, color: "#888", cursor: "pointer", padding: "5px 10px", fontSize: 12 }}>💬</button>
                    </div>
                  </div>

                  {/* Expanded Row */}
                  {isExpanded && (
                    <div style={{ background: "#050505", borderTop: "1px solid #111", padding: "16px 20px 16px 70px" }}>
                      <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 20 }}>
                        {/* Notes */}
                        <div>
                          <div style={{ fontSize: 11, color: "#555", fontWeight: 600, textTransform: "uppercase", letterSpacing: "0.06em", marginBottom: 8 }}>Notes</div>
                          <p style={{ fontSize: 13, color: "#888", margin: 0, lineHeight: 1.6 }}>{c.notes || "No notes recorded for this customer."}</p>
                          {c.address && <p style={{ fontSize: 12, color: "#555", margin: "8px 0 0" }}>📍 {c.address}</p>}
                        </div>
                        {/* Order History */}
                        <div>
                          <div style={{ fontSize: 11, color: "#555", fontWeight: 600, textTransform: "uppercase", letterSpacing: "0.06em", marginBottom: 8 }}>Order History</div>
                          {loadingHistory === c.id ? (
                            <div style={{ color: "#555", fontSize: 13 }}>Loading…</div>
                          ) : (expandedHistory[c.id] || []).length === 0 ? (
                            <div style={{ color: "#444", fontSize: 13 }}>No orders recorded yet.</div>
                          ) : (
                            (expandedHistory[c.id] || []).map(o => (
                              <div key={o.id} style={{ display: "flex", justifyContent: "space-between", padding: "6px 0", borderBottom: "1px solid #111", fontSize: 12 }}>
                                <span style={{ color: "#bbb" }}>{o.service}</span>
                                <span style={{ color: "#555", marginLeft: 8 }}>{new Date(o.created_at).toLocaleDateString("en-GB")}</span>
                                <span style={{ color: "#FF6B00", fontWeight: 600 }}>£{(o.total_amount || 0).toFixed(2)}</span>
                              </div>
                            ))
                          )}
                        </div>
                      </div>
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        )}
      </div>

      {/* Add/Edit Modal */}
      {modal.open && (
        <div style={{ position: "fixed", inset: 0, background: "#000000cc", zIndex: 1000, display: "flex", alignItems: "center", justifyContent: "center", padding: 20 }} onClick={e => { if (e.target === e.currentTarget) setModal({ open: false, mode: "create" }); }}>
          <div style={{ background: "#0a0a0a", border: "1px solid #222", borderRadius: 14, padding: 28, width: "100%", maxWidth: 480, maxHeight: "90vh", overflowY: "auto" }}>
            <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: 24 }}>
              <h2 style={{ margin: 0, fontSize: 18, fontWeight: 700 }}>{modal.mode === "create" ? "Add Customer" : "Edit Customer"}</h2>
              <button onClick={() => setModal({ open: false, mode: "create" })} style={{ background: "transparent", border: "none", color: "#555", cursor: "pointer", fontSize: 22 }}>×</button>
            </div>
            {formError && <div style={{ background: "#EF444422", border: "1px solid #EF444444", borderRadius: 8, padding: "10px 14px", color: "#EF4444", fontSize: 13, marginBottom: 16 }}>{formError}</div>}
            {[
              { label: "Full Name *", key: "name", type: "text", placeholder: "Priya Sharma" },
              { label: "Phone *", key: "phone", type: "tel", placeholder: "+44 7700 000000" },
              { label: "Email", key: "email", type: "email", placeholder: "priya@example.com" },
              { label: "Address", key: "address", type: "text", placeholder: "123 High Street, London" },
            ].map(f => (
              <div key={f.key} style={{ marginBottom: 14 }}>
                <label style={{ display: "block", fontSize: 12, color: "#888", marginBottom: 6, fontWeight: 500 }}>{f.label}</label>
                <input type={f.type} value={(formState as any)[f.key]} placeholder={f.placeholder} onChange={e => setFormState(s => ({ ...s, [f.key]: e.target.value }))}
                  style={{ width: "100%", background: "#111", border: "1px solid #222", borderRadius: 8, padding: "10px 12px", color: "#fff", fontSize: 14, outline: "none" }} />
              </div>
            ))}
            <div style={{ marginBottom: 14 }}>
              <label style={{ display: "block", fontSize: 12, color: "#888", marginBottom: 6, fontWeight: 500 }}>Segment</label>
              <select value={formState.segment} onChange={e => setFormState(s => ({ ...s, segment: e.target.value }))}
                style={{ width: "100%", background: "#111", border: "1px solid #222", borderRadius: 8, padding: "10px 12px", color: "#fff", fontSize: 14, outline: "none" }}>
                {SEGMENTS.filter(s => s !== "All").map(s => <option key={s} value={s}>{s}</option>)}
              </select>
            </div>
            <div style={{ marginBottom: 20 }}>
              <label style={{ display: "block", fontSize: 12, color: "#888", marginBottom: 6, fontWeight: 500 }}>Notes</label>
              <textarea value={formState.notes} onChange={e => setFormState(s => ({ ...s, notes: e.target.value }))} rows={3} placeholder="Preferences, dietary requirements, special requests…"
                style={{ width: "100%", background: "#111", border: "1px solid #222", borderRadius: 8, padding: "10px 12px", color: "#fff", fontSize: 14, outline: "none", resize: "vertical" }} />
            </div>
            <div style={{ display: "flex", gap: 10 }}>
              {modal.mode === "edit" && (
                <button onClick={handleDelete} disabled={saving} style={{ background: "#EF444422", color: "#EF4444", border: "1px solid #EF444444", borderRadius: 8, padding: "10px 16px", cursor: "pointer", fontWeight: 600, fontSize: 13 }}>Delete</button>
              )}
              <div style={{ flex: 1 }} />
              <button onClick={() => setModal({ open: false, mode: "create" })} style={{ background: "#111", color: "#888", border: "1px solid #222", borderRadius: 8, padding: "10px 18px", cursor: "pointer", fontSize: 13 }}>Cancel</button>
              <button onClick={handleSave} disabled={saving} style={{ background: saving ? "#555" : "#FF6B00", color: "#fff", border: "none", borderRadius: 8, padding: "10px 24px", cursor: saving ? "not-allowed" : "pointer", fontWeight: 700, fontSize: 13 }}>
                {saving ? "Saving…" : modal.mode === "create" ? "Add Customer" : "Save Changes"}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* SMS Modal */}
      {smsCustomer && (
        <div style={{ position: "fixed", inset: 0, background: "#000000cc", zIndex: 1000, display: "flex", alignItems: "center", justifyContent: "center", padding: 20 }} onClick={e => { if (e.target === e.currentTarget) setSmsCustomer(null); }}>
          <div style={{ background: "#0a0a0a", border: "1px solid #222", borderRadius: 14, padding: 28, width: "100%", maxWidth: 420 }}>
            <h2 style={{ margin: "0 0 6px", fontSize: 18 }}>Send SMS</h2>
            <p style={{ color: "#555", fontSize: 13, margin: "0 0 20px" }}>To: {smsCustomer.name} · {smsCustomer.phone}</p>
            <textarea value={smsText} onChange={e => setSmsText(e.target.value)} rows={5} placeholder="Your message…"
              style={{ width: "100%", background: "#111", border: "1px solid #222", borderRadius: 8, padding: "10px 12px", color: "#fff", fontSize: 14, outline: "none", resize: "vertical", marginBottom: 16 }} />
            <div style={{ fontSize: 11, color: "#444", marginBottom: 16 }}>{smsText.length} / 160 characters</div>
            <div style={{ display: "flex", gap: 10, justifyContent: "flex-end" }}>
              <button onClick={() => setSmsCustomer(null)} style={{ background: "#111", color: "#888", border: "1px solid #222", borderRadius: 8, padding: "10px 18px", cursor: "pointer" }}>Cancel</button>
              <button onClick={handleSendSms} disabled={smsSending || !smsText.trim()} style={{ background: smsSending ? "#555" : "#FF6B00", color: "#fff", border: "none", borderRadius: 8, padding: "10px 20px", cursor: smsSending ? "not-allowed" : "pointer", fontWeight: 700 }}>
                {smsSending ? "Sending…" : "Send SMS"}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}