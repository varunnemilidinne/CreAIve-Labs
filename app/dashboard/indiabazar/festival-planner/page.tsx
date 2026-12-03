"use client";

import { useEffect, useState, useCallback } from "react";
import { useRouter } from "next/navigation";
import { supabase } from "@/lib/supabase";

const BG = "#030303";
const CARD = "#0a0a0a";
const BORDER = "#111";
const MUTED = "#555";
const ACCENT = "#FF6B00";

interface FestivalEvent {
  id?: string;
  festival_id: string;
  festival_name: string;
  festival_date: string;
  campaign_send_date: string;
  featured_products: string;
  expected_demand_increase_pct: number;
  pre_order_open: boolean;
  pre_order_deadline: string;
  campaign_sent: boolean;
  notes: string;
  tenant_id?: string;
}

interface FestivalStockPlan {
  id?: string;
  festival_id: string;
  product_name: string;
  stock_target: number;
  stock_ordered: number;
  stock_received: number;
  tenant_id?: string;
}

const EMPTY_EVENT: FestivalEvent = {
  festival_id: "",
  festival_name: "",
  festival_date: "",
  campaign_send_date: "",
  featured_products: "",
  expected_demand_increase_pct: 0,
  pre_order_open: false,
  pre_order_deadline: "",
  campaign_sent: false,
  notes: "",
};

const EMPTY_STOCK: FestivalStockPlan = {
  festival_id: "",
  product_name: "",
  stock_target: 0,
  stock_ordered: 0,
  stock_received: 0,
};

export default function FestivalPlannerPage() {
  const router = useRouter();
  const [tenantId, setTenantId] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [events, setEvents] = useState<FestivalEvent[]>([]);
  const [stockPlans, setStockPlans] = useState<FestivalStockPlan[]>([]);
  const [search, setSearch] = useState("");
  const [filterStatus, setFilterStatus] = useState<string>("all");
  const [sortField, setSortField] = useState<keyof FestivalEvent>("festival_date");
  const [sortDir, setSortDir] = useState<"asc" | "desc">("asc");
  const [modalOpen, setModalOpen] = useState(false);
  const [editingEvent, setEditingEvent] = useState<FestivalEvent | null>(null);
  const [editingStocks, setEditingStocks] = useState<FestivalStockPlan[]>([]);
  const [saving, setSaving] = useState(false);
  const [deleteConfirm, setDeleteConfirm] = useState<string | null>(null);
  const [activeTab, setActiveTab] = useState<"events" | "stock">("events");
  const [selectedFestivalId, setSelectedFestivalId] = useState<string | null>(null);

  useEffect(() => {
    (async () => {
      const { data: { user } } = await supabase.auth.getUser();
      if (!user) { router.replace("/login"); return; }
      setTenantId(user.id);
    })();
  }, [router]);

  const fetchData = useCallback(async () => {
    if (!tenantId) return;
    setLoading(true);
    setError(null);
    try {
      const [evRes, stRes] = await Promise.all([
        supabase.from("festival_events").select("*").eq("tenant_id", tenantId).order("festival_date", { ascending: true }),
        supabase.from("festival_stock_plan").select("*").eq("tenant_id", tenantId),
      ]);
      if (evRes.error) throw evRes.error;
      if (stRes.error) throw stRes.error;
      setEvents(evRes.data || []);
      setStockPlans(stRes.data || []);
    } catch (e: any) {
      setError(e.message || "Failed to load data");
    } finally {
      setLoading(false);
    }
  }, [tenantId]);

  useEffect(() => { fetchData(); }, [fetchData]);

  const filtered = events
    .filter(ev => {
      const q = search.toLowerCase();
      const matchSearch = ev.festival_name.toLowerCase().includes(q) || ev.festival_id.toLowerCase().includes(q);
      if (filterStatus === "sent") return matchSearch && ev.campaign_sent;
      if (filterStatus === "pending") return matchSearch && !ev.campaign_sent;
      if (filterStatus === "preorder") return matchSearch && ev.pre_order_open;
      return matchSearch;
    })
    .sort((a, b) => {
      const av = a[sortField] ?? "";
      const bv = b[sortField] ?? "";
      if (av < bv) return sortDir === "asc" ? -1 : 1;
      if (av > bv) return sortDir === "asc" ? 1 : -1;
      return 0;
    });

  const handleSort = (field: keyof FestivalEvent) => {
    if (sortField === field) setSortDir(d => d === "asc" ? "desc" : "asc");
    else { setSortField(field); setSortDir("asc"); }
  };

  const openCreate = () => {
    setEditingEvent({ ...EMPTY_EVENT, festival_id: `FEST-${Date.now()}` });
    setEditingStocks([]);
    setModalOpen(true);
  };

  const openEdit = (ev: FestivalEvent) => {
    setEditingEvent({ ...ev });
    setEditingStocks(stockPlans.filter(s => s.festival_id === ev.festival_id).map(s => ({ ...s })));
    setModalOpen(true);
  };

  const addStockRow = () => {
    if (!editingEvent) return;
    setEditingStocks(s => [...s, { ...EMPTY_STOCK, festival_id: editingEvent.festival_id }]);
  };

  const updateStockRow = (idx: number, field: keyof FestivalStockPlan, value: any) => {
    setEditingStocks(rows => rows.map((r, i) => i === idx ? { ...r, [field]: value } : r));
  };

  const removeStockRow = (idx: number) => {
    setEditingStocks(rows => rows.filter((_, i) => i !== idx));
  };

  const handleSave = async () => {
    if (!editingEvent || !tenantId) return;
    setSaving(true);
    try {
      const payload = { ...editingEvent, tenant_id: tenantId };
      const isNew = !events.find(e => e.festival_id === editingEvent.festival_id && e.id);
      let eventId = editingEvent.festival_id;

      if (isNew) {
        const { data, error: e } = await supabase.from("festival_events").insert([payload]).select().single();
        if (e) throw e;
        eventId = data.festival_id;
      } else {
        const { error: e } = await supabase.from("festival_events").update(payload).eq("tenant_id", tenantId).eq("festival_id", eventId);
        if (e) throw e;
        await supabase.from("festival_stock_plan").delete().eq("tenant_id", tenantId).eq("festival_id", eventId);
      }

      if (editingStocks.length > 0) {
        const stockPayload = editingStocks.map(s => ({ ...s, festival_id: eventId, tenant_id: tenantId }));
        const { error: se } = await supabase.from("festival_stock_plan").insert(stockPayload);
        if (se) throw se;
      }

      setModalOpen(false);
      await fetchData();
    } catch (e: any) {
      setError(e.message || "Save failed");
    } finally {
      setSaving(false);
    }
  };

  const handleDelete = async (festivalId: string) => {
    if (!tenantId) return;
    try {
      await supabase.from("festival_stock_plan").delete().eq("tenant_id", tenantId).eq("festival_id", festivalId);
      const { error: e } = await supabase.from("festival_events").delete().eq("tenant_id", tenantId).eq("festival_id", festivalId);
      if (e) throw e;
      setDeleteConfirm(null);
      await fetchData();
    } catch (e: any) {
      setError(e.message || "Delete failed");
    }
  };

  const exportCSV = () => {
    const headers = ["festival_id", "festival_name", "festival_date", "campaign_send_date", "featured_products", "expected_demand_increase_pct", "pre_order_open", "pre_order_deadline", "campaign_sent", "notes"];
    const rows = filtered.map(ev => headers.map(h => {
      const v = (ev as any)[h];
      return typeof v === "string" && v.includes(",") ? `"${v}"` : v;
    }).join(","));
    const csv = [headers.join(","), ...rows].join("\n");
    const blob = new Blob([csv], { type: "text/csv" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a"); a.href = url; a.download = "festival_events.csv"; a.click();
    URL.revokeObjectURL(url);
  };

  const selectedEventStocks = selectedFestivalId ? stockPlans.filter(s => s.festival_id === selectedFestivalId) : [];

  const badge = (ev: FestivalEvent) => {
    if (ev.campaign_sent) return { label: "Campaign Sent", color: "#16a34a" };
    if (ev.pre_order_open) return { label: "Pre-Order Open", color: ACCENT };
    const today = new Date();
    const fd = new Date(ev.festival_date);
    const diff = Math.ceil((fd.getTime() - today.getTime()) / (1000 * 60 * 60 * 24));
    if (diff <= 7) return { label: "This Week", color: "#dc2626" };
    if (diff <= 30) return { label: "Upcoming", color: "#ca8a04" };
    return { label: "Planned", color: MUTED };
  };

  if (loading) return (
    <div style={{ background: BG, minHeight: "100vh", display: "flex", alignItems: "center", justifyContent: "center" }}>
      <div style={{ color: ACCENT, fontSize: 18 }}>Loading Festival Planner…</div>
    </div>
  );

  return (
    <div style={{ background: BG, minHeight: "100vh", color: "#fff", fontFamily: "system-ui, sans-serif", padding: "32px 24px" }}>
      {/* Header */}
      <div style={{ display: "flex", justifyContent: "space-between", alignItems: "flex-start", marginBottom: 28, flexWrap: "wrap", gap: 12 }}>
        <div>
          <div style={{ color: MUTED, fontSize: 13, marginBottom: 4 }}>Indiabazar</div>
          <h1 style={{ margin: 0, fontSize: 26, fontWeight: 700, color: "#fff" }}>🪔 Festival Planner</h1>
          <div style={{ color: MUTED, fontSize: 13, marginTop: 4 }}>Advance planning for Indian festival seasons — never miss peak demand again</div>
        </div>
        <div style={{ display: "flex", gap: 10 }}>
          <button onClick={exportCSV} style={{ background: CARD, border: `1px solid ${BORDER}`, color: "#fff", padding: "9px 18px", borderRadius: 8, cursor: "pointer", fontSize: 13 }}>
            ↓ Export CSV
          </button>
          <button onClick={openCreate} style={{ background: ACCENT, border: "none", color: "#fff", padding: "9px 20px", borderRadius: 8, cursor: "pointer", fontWeight: 600, fontSize: 14 }}>
            + New Festival
          </button>
        </div>
      </div>

      {/* Error */}
      {error && (
        <div style={{ background: "#1a0000", border: "1px solid #dc2626", borderRadius: 8, padding: "12px 16px", marginBottom: 20, color: "#f87171", display: "flex", justifyContent: "space-between" }}>
          <span>⚠ {error}</span>
          <button onClick={() => setError(null)} style={{ background: "none", border: "none", color: "#f87171", cursor: "pointer" }}>✕</button>
        </div>
      )}

      {/* Tabs */}
      <div style={{ display: "flex", gap: 4, marginBottom: 20 }}>
        {(["events", "stock"] as const).map(tab => (
          <button key={tab} onClick={() => setActiveTab(tab)} style={{ padding: "8px 20px", borderRadius: 8, border: "none", cursor: "pointer", fontWeight: 600, fontSize: 13, background: activeTab === tab ? ACCENT : CARD, color: activeTab === tab ? "#fff" : MUTED }}>
            {tab === "events" ? "📅 Events" : "📦 Stock Plans"}
          </button>
        ))}
      </div>

      {activeTab === "events" ? (
        <>
          {/* Search + Filter */}
          <div style={{ display: "flex", gap: 10, marginBottom: 20, flexWrap: "wrap" }}>
            <input
              value={search} onChange={e => setSearch(e.target.value)}
              placeholder="Search festivals…"
              style={{ background: CARD, border: `1px solid ${BORDER}`, color: "#fff", padding: "9px 14px", borderRadius: 8, fontSize: 14, flex: 1, minWidth: 200, outline: "none" }}
            />
            {["all", "sent", "pending", "preorder"].map(f => (
              <button key={f} onClick={() => setFilterStatus(f)} style={{ padding: "9px 16px", borderRadius: 8, border: `1px solid ${filterStatus === f ? ACCENT : BORDER}`, background: filterStatus === f ? `${ACCENT}20` : CARD, color: filterStatus === f ? ACCENT : MUTED, cursor: "pointer", fontSize: 13, fontWeight: 600 }}>
                {f === "all" ? "All" : f === "sent" ? "Sent" : f === "pending" ? "Pending" : "Pre-Order"}
              </button>
            ))}
          </div>

          {/* Table */}
          {filtered.length === 0 ? (
            <div style={{ background: CARD, border: `1px solid ${BORDER}`, borderRadius: 12, padding: "60px 24px", textAlign: "center" }}>
              <div style={{ fontSize: 48, marginBottom: 16 }}>🪔</div>
              <div style={{ color: "#fff", fontSize: 18, marginBottom: 8 }}>No festivals found</div>
              <div style={{ color: MUTED, fontSize: 14, marginBottom: 24 }}>Start planning Diwali, Eid, Holi and other key seasons</div>
              <button onClick={openCreate} style={{ background: ACCENT, border: "none", color: "#fff", padding: "10px 24px", borderRadius: 8, cursor: "pointer", fontWeight: 600 }}>
                + Create First Festival
              </button>
            </div>
          ) : (
            <div style={{ background: CARD, border: `1px solid ${BORDER}`, borderRadius: 12, overflow: "hidden" }}>
              <div style={{ overflowX: "auto" }}>
                <table style={{ width: "100%", borderCollapse: "collapse" }}>
                  <thead>
                    <tr style={{ borderBottom: `1px solid ${BORDER}` }}>
                      {[
                        { label: "Festival", field: "festival_name" },
                        { label: "Date", field: "festival_date" },
                        { label: "Campaign Date", field: "campaign_send_date" },
                        { label: "Demand ↑%", field: "expected_demand_increase_pct" },
                        { label: "Status", field: "campaign_sent" },
                        { label: "Actions", field: null },
                      ].map(col => (
                        <th key={col.label} onClick={() => col.field && handleSort(col.field as keyof FestivalEvent)} style={{ padding: "14px 16px", textAlign: "left", color: MUTED, fontSize: 12, fontWeight: 600, textTransform: "uppercase", letterSpacing: "0.05em", cursor: col.field ? "pointer" : "default", whiteSpace: "nowrap", userSelect: "none" }}>
                          {col.label} {col.field && sortField === col.field ? (sortDir === "asc" ? "↑" : "↓") : ""}
                        </th>
                      ))}
                    </tr>
                  </thead>
                  <tbody>
                    {filtered.map((ev) => {
                      const b = badge(ev);
                      return (
                        <tr key={ev.festival_id} style={{ borderBottom: `1px solid ${BORDER}` }}
                          onMouseEnter={e => (e.currentTarget.style.background = "#0f0f0f")}
                          onMouseLeave={e => (e.currentTarget.style.background = "transparent")}>
                          <td style={{ padding: "14px 16px" }}>
                            <div style={{ fontWeight: 600, color: "#fff", marginBottom: 2 }}>{ev.festival_name}</div>
                            <div style={{ color: MUTED, fontSize: 12 }}>{ev.festival_id}</div>
                            {ev.featured_products && <div style={{ color: MUTED, fontSize: 11, marginTop: 2 }}>🛒 {ev.featured_products.slice(0, 40)}{ev.featured_products.length > 40 ? "…" : ""}</div>}
                          </td>
                          <td style={{ padding: "14px 16px", color: "#fff", fontSize: 13 }}>{ev.festival_date ? new Date(ev.festival_date).toLocaleDateString("en-IN", { day: "numeric", month: "short", year: "numeric" }) : "—"}</td>
                          <td style={{ padding: "14px 16px", color: "#fff", fontSize: 13 }}>{ev.campaign_send_date ? new Date(ev.campaign_send_date).toLocaleDateString("en-IN", { day: "numeric", month: "short" }) : "—"}</td>
                          <td style={{ padding: "14px 16px", color: ACCENT, fontWeight: 700, fontSize: 15 }}>+{ev.expected_demand_increase_pct}%</td>
                          <td style={{ padding: "14px 16px" }}>
                            <span style={{ background: `${b.color}20`, color: b.color, border: `1px solid ${b.color}40`, borderRadius: 20, padding: "3px 10px", fontSize: 12, fontWeight: 600 }}>
                              {b.label}
                            </span>
                            {ev.pre_order_open && <div style={{ color: MUTED, fontSize: 11, marginTop: 4 }}>Deadline: {ev.pre_order_deadline ? new Date(ev.pre_order_deadline).toLocaleDateString("en-IN", { day: "numeric", month: "short" }) : "—"}</div>}
                          </td>
                          <td style={{ padding: "14px 16px" }}>
                            <div style={{ display: "flex", gap: 8 }}>
                              <button onClick={() => { setSelectedFestivalId(ev.festival_id); setActiveTab("stock"); }}
                                style={{ background: "none", border: `1px solid ${BORDER}`, color: MUTED, padding: "5px 10px", borderRadius: 6, cursor: "pointer", fontSize: 12 }}>
                                📦 Stock
                              </button>
                              <button onClick={() => openEdit(ev)}
                                style={{ background: "none", border: `1px solid ${BORDER}`, color: "#fff", padding: "5px 10px", borderRadius: 6, cursor: "pointer", fontSize: 12 }}>
                                Edit
                              </button>
                              <button onClick={() => setDeleteConfirm(ev.festival_id)}
                                style={{ background: "none", border: `1px solid #dc262640`, color: "#dc2626", padding: "5px 10px", borderRadius: 6, cursor: "pointer", fontSize: 12 }}>
                                Del
                              </button>
                            </div>
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
              <div style={{ padding: "12px 16px", color: MUTED, fontSize: 12, borderTop: `1px solid ${BORDER}` }}>
                {filtered.length} festival{filtered.length !== 1 ? "s" : ""} · {events.filter(e => e.campaign_sent).length} campaigns sent
              </div>
            </div>
          )}
        </>
      ) : (
        /* Stock Plans Tab */
        <div>
          {selectedFestivalId && (
            <div style={{ display: "flex", gap: 8, marginBottom: 16, alignItems: "center" }}>
              <span style={{ color: MUTED, fontSize: 13 }}>Showing stock for:</span>
              <span style={{ color: ACCENT, fontWeight: 600 }}>{events.find(e => e.festival_id === selectedFestivalId)?.festival_name || selectedFestivalId}</span>
              <button onClick={() => setSelectedFestivalId(null)} style={{ background: "none", border: `1px solid ${BORDER}`, color: MUTED, padding: "3px 8px", borderRadius: 6, cursor: "pointer", fontSize: 12 }}>Clear filter</button>
            </div>
          )}
          <div style={{ display: "flex", gap: 12, marginBottom: 20, flexWrap: "wrap" }}>
            {events.map(ev => (
              <button key={ev.festival_id} onClick={() => setSelectedFestivalId(selectedFestivalId === ev.festival_id ? null : ev.festival_id)}
                style={{ padding: "8px 16px", borderRadius: 8, border: `1px solid ${selectedFestivalId === ev.festival_id ? ACCENT : BORDER}`, background: selectedFestivalId === ev.festival_id ? `${ACCENT}20` : CARD, color: selectedFestivalId === ev.festival_id ? ACCENT : "#fff", cursor: "pointer", fontSize: 13 }}>
                {ev.festival_name}
              </button>
            ))}
          </div>

          {(selectedFestivalId ? selectedEventStocks : stockPlans).length === 0 ? (
            <div style={{ background: CARD, border: `1px solid ${BORDER}`, borderRadius: 12, padding: "60px 24px", textAlign: "center" }}>
              <div style={{ fontSize: 48, marginBottom: 16 }}>📦</div>
              <div style={{ color: "#fff", fontSize: 18, marginBottom: 8 }}>No stock plans yet</div>
              <div style={{ color: MUTED, fontSize: 14 }}>Select a festival and add stock plans via edit modal</div>
            </div>
          ) : (
            <div style={{ background: CARD, border: `1px solid ${BORDER}`, borderRadius: 12, overflow: "hidden" }}>
              <table style={{ width: "100%", borderCollapse: "collapse" }}>
                <thead>
                  <tr style={{ borderBottom: `1px solid ${BORDER}` }}>
                    {["Festival", "Product", "Target", "Ordered", "Received", "Coverage"].map(h => (
                      <th key={h} style={{ padding: "14px 16px", textAlign: "left", color: MUTED, fontSize: 12, fontWeight: 600, textTransform: "uppercase" }}>{h}</th>
                    ))}
                  </tr>
                </thead>
                <tbody>
                  {(selectedFestivalId ? selectedEventStocks : stockPlans).map((sp, i) => {
                    const ev = events.find(e => e.festival_id === sp.festival_id);
                    const coverage = sp.stock_target > 0 ? Math.round((sp.stock_received / sp.stock_target) * 100) : 0;
                    return (
                      <tr key={i} style={{ borderBottom: `1px solid ${BORDER}` }}
                        onMouseEnter={e => (e.currentTarget.style.background = "#0f0f0f")}
                        onMouseLeave={e => (e.currentTarget.style.background = "transparent")}>
                        <td style={{ padding: "14px 16px", color: ACCENT, fontSize: 13 }}>{ev?.festival_name || sp.festival_id}</td>
                        <td style={{ padding: "14px 16px", color: "#fff", fontWeight: 600 }}>{sp.product_name}</td>
                        <td style={{ padding: "14px 16px", color: "#fff" }}>{sp.stock_target}</td>
                        <td style={{ padding: "14px 16px", color: "#fff" }}>{sp.stock_ordered}</td>
                        <td style={{ padding: "14px 16px", color: "#fff" }}>{sp.stock_received}</td>
                        <td style={{ padding: "14px 16px" }}>
                          <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
                            <div style={{ flex: 1, height: 6, background: BORDER, borderRadius: 3, overflow: "hidden" }}>
                              <div style={{ height: "100%", width: `${Math.min(coverage, 100)}%`, background: coverage >= 80 ? "#16a34a" : coverage >= 50 ? ACCENT : "#dc2626", borderRadius: 3 }} />
                            </div>
                            <span style={{ color: coverage >= 80 ? "#16a34a" : coverage >= 50 ? ACCENT : "#dc2626", fontSize: 12, fontWeight: 700, minWidth: 36 }}>{coverage}%</span>
                          </div>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}
        </div>
      )}

      {/* Delete Confirm */}
      {deleteConfirm && (
        <div style={{ position: "fixed", inset: 0, background: "rgba(0,0,0,0.8)", display: "flex", alignItems: "center", justifyContent: "center", zIndex: 200 }}>
          <div style={{ background: CARD, border: `1px solid ${BORDER}`, borderRadius: 12, padding: 28, maxWidth: 380, width: "90%" }}>
            <div style={{ fontSize: 20, fontWeight: 700, color: "#fff", marginBottom: 10 }}>Delete Festival?</div>
            <div style={{ color: MUTED, marginBottom: 24, fontSize: 14 }}>This will also delete all stock plans for <strong style={{ color: "#fff" }}>{events.find(e => e.festival_id === deleteConfirm)?.festival_name}</strong>. This cannot be undone.</div>
            <div style={{ display: "flex", gap: 10, justifyContent: "flex-end" }}>
              <button onClick={() => setDeleteConfirm(null)} style={{ background: "none", border: `1px solid ${BORDER}`, color: "#fff", padding: "9px 20px", borderRadius: 8, cursor: "pointer" }}>Cancel</button>
              <button onClick={() => handleDelete(deleteConfirm)} style={{ background: "#dc2626", border: "none", color: "#fff", padding: "9px 20px", borderRadius: 8, cursor: "pointer", fontWeight: 600 }}>Delete</button>
            </div>
          </div>
        </div>
      )}

      {/* Modal */}
      {modalOpen && editingEvent && (
        <div style={{ position: "fixed", inset: 0, background: "rgba(0,0,0,0.85)", display: "flex", alignItems: "flex-end", justifyContent: "center", zIndex: 100 }}>
          <div style={{ background: CARD, border: `1px solid ${BORDER}`, borderRadius: "16px 16px 0 0", width: "100%", maxWidth: 760, maxHeight: "92vh", overflowY: "auto", padding: 28 }}>
            <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: 24 }}>
              <h2 style={{ margin: 0, color: "#fff", fontSize: 20 }}>{events.find(e => e.festival_id === editingEvent.festival_id && e.id) ? "Edit" : "New"} Festival</h2>
              <button onClick={() => setModalOpen(false)} style={{ background: "none", border: "none", color: MUTED, fontSize: 22, cursor: "pointer" }}>✕</button>
            </div>

            <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 16, marginBottom: 16 }}>
              {[
                { label: "Festival Name", field: "festival_name", type: "text" },
                { label: "Festival Date", field: "festival_date", type: "date" },
                { label: "Campaign Send Date", field: "campaign_send_date", type: "date" },
                { label: "Pre-Order Deadline", field: "pre_order_deadline", type: "date" },
                { label: "Expected Demand Increase %", field: "expected_demand_increase_pct", type: "number" },
              ].map(f => (
                <div key={f.field}>
                  <label style={{ color: MUTED, fontSize: 12, display: "block", marginBottom: 6 }}>{f.label}</label>
                  <input type={f.type} value={(editingEvent as any)[f.field] ?? ""} onChange={e => setEditingEvent(ev => ev ? { ...ev, [f.field]: f.type === "number" ? parseFloat(e.target.value) || 0 : e.target.value } : ev)}
                    style={{ width: "100%", background: BG, border: `1px solid ${BORDER}`, color: "#fff", padding: "9px 12px", borderRadius: 8, fontSize: 14, boxSizing: "border-box", outline: "none" }} />
                </div>
              ))}
              <div style={{ gridColumn: "1 / -1" }}>
                <label style={{ color: MUTED, fontSize: 12, display: "block", marginBottom: 6 }}>Featured Products (comma-separated)</label>
                <input value={editingEvent.featured_products} onChange={e => setEditingEvent(ev => ev ? { ...ev, featured_products: e.target.value } : ev)}
                  style={{ width: "100%", background: BG, border: `1px solid ${BORDER}`, color: "#fff", padding: "9px 12px", borderRadius: 8, fontSize: 14, boxSizing: "border-box", outline: "none" }} />
              </div>
              <div style={{ gridColumn: "1 / -1" }}>
                <label style={{ color: MUTED, fontSize: 12, display: "block", marginBottom: 6 }}>Notes</label>
                <textarea value={editingEvent.notes} onChange={e => setEditingEvent(ev => ev ? { ...ev, notes: e.target.value } : ev)} rows={3}
                  style={{ width: "100%", background: BG, border: `1px solid ${BORDER}`, color: "#fff", padding: "9px 12px", borderRadius: 8, fontSize: 14, boxSizing: "border-box", outline: "none", resize: "vertical" }} />
              </div>
              <div style={{ display: "flex", gap: 24 }}>
                {[
                  { label: "Pre-Order Open", field: "pre_order_open" },
                  { label: "Campaign Sent", field: "campaign_sent" },
                ].map(f => (
                  <label key={f.field} style={{ display: "flex", alignItems: "center", gap: 8, cursor: "pointer", color: "#fff", fontSize: 14 }}>
                    <input type="checkbox" checked={(editingEvent as any)[f.field]} onChange={e => setEditingEvent(ev => ev ? { ...ev, [f.field]: e.target.checked } : ev)}
                      style={{ accentColor: ACCENT, width: 16, height: 16 }} />
                    {f.label}
                  </label>
                ))}
              </div>
            </div>

            {/* Stock Plans */}
            <div style={{ marginTop: 24, borderTop: `1px solid ${BORDER}`, paddingTop: 20 }}>
              <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: 14 }}>
                <div style={{ color: "#fff", fontWeight: 600 }}>📦 Stock Plans</div>
                <button onClick={addStockRow} style={{ background: `${ACCENT}20`, border: `1px solid ${ACCENT}`, color: ACCENT, padding: "6px 14px", borderRadius: 8, cursor: "pointer", fontSize: 13 }}>+ Add Product</button>
              </div>
              {editingStocks.length === 0 && <div style={{ color: MUTED, fontSize: 13, textAlign: "center", padding: "20px 0" }}>No stock plans yet — add products to track</div>}
              {editingStocks.map((s, i) => (
                <div key={i} style={{ display: "grid", gridTemplateColumns: "2fr 1fr 1fr 1fr auto", gap: 8, marginBottom: 10, alignItems: "center" }}>
                  {[
                    { field: "product_name", placeholder: "Product Name" },
                    { field: "stock_target", placeholder: "Target" },
                    { field: "stock_ordered", placeholder: "Ordered" },
                    { field: "stock_received", placeholder: "Received" },
                  ].map(f => (
                    <input key={f.field} placeholder={f.placeholder} value={(s as any)[f.field] ?? ""} onChange={e => updateStockRow(i, f.field as keyof FestivalStockPlan, f.field === "product_name" ? e.target.value : parseFloat(e.target.value) || 0)}
                      style={{ background: BG, border: `1px solid ${BORDER}`, color: "#fff", padding: "8px 10px", borderRadius: 8, fontSize: 13, outline: "none" }} />
                  ))}
                  <button onClick={() => removeStockRow(i)} style={{ background: "none", border: "none", color: "#dc2626", cursor: "pointer", fontSize: 18, padding: "4px 6px" }}>✕</button>
                </div>
              ))}
            </div>

            <div style={{ display: "flex", gap: 12, justifyContent: "flex-end", marginTop: 24, paddingTop: 20, borderTop: `1px solid ${BORDER}` }}>
              <button onClick={() => setModalOpen(false)} style={{ background: "none", border: `1px solid ${BORDER}`, color: "#fff", padding: "10px 24px", borderRadius: 8, cursor: "pointer" }}>Cancel</button>
              <button onClick={handleSave} disabled={saving} style={{ background: ACCENT, border: "none", color: "#fff", padding: "10px 24px", borderRadius: 8, cursor: saving ? "not-allowed" : "pointer", fontWeight: 600, opacity: saving ? 0.7 : 1 }}>
                {saving ? "Saving…" : "Save Festival"}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}