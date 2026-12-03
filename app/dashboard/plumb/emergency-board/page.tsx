"use client";

import { useEffect, useState, useCallback } from "react";
import { supabase } from "@/lib/supabase";
import { useRouter } from "next/navigation";

interface Callout {
  id: string;
  callout_id: string;
  received_at: string;
  customer_name: string;
  customer_phone: string;
  property_address: string;
  issue_description: string;
  severity: string;
  assigned_technician: string;
  dispatch_time: string | null;
  eta_minutes: number | null;
  on_site_time: string | null;
  resolved: boolean;
  resolution_notes: string;
  after_hours: boolean;
  callout_fee_charged: number | null;
  tenant_id: string;
}

const EMPTY_FORM = {
  callout_id: "",
  received_at: "",
  customer_name: "",
  customer_phone: "",
  property_address: "",
  issue_description: "",
  severity: "medium",
  assigned_technician: "",
  dispatch_time: "",
  eta_minutes: "",
  on_site_time: "",
  resolved: false,
  resolution_notes: "",
  after_hours: false,
  callout_fee_charged: "",
};

const SEVERITY_COLORS: Record<string, { bg: string; color: string }> = {
  low:      { bg: "rgba(34,197,94,0.15)", color: "#22c55e" },
  medium:   { bg: "rgba(234,179,8,0.15)", color: "#eab308" },
  high:     { bg: "rgba(249,115,22,0.15)", color: "#f97316" },
  critical: { bg: "rgba(239,68,68,0.15)", color: "#ef4444" },
};

export default function EmergencyBoardPage() {
  const router = useRouter();
  const [tenantId, setTenantId] = useState<string | null>(null);
  const [callouts, setCallouts] = useState<Callout[]>([]);
  const [filtered, setFiltered] = useState<Callout[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [search, setSearch] = useState("");
  const [severityFilter, setSeverityFilter] = useState("all");
  const [resolvedFilter, setResolvedFilter] = useState("all");
  const [sortField, setSortField] = useState<keyof Callout>("received_at");
  const [sortDir, setSortDir] = useState<"asc" | "desc">("desc");
  const [showModal, setShowModal] = useState(false);
  const [editId, setEditId] = useState<string | null>(null);
  const [form, setForm] = useState({ ...EMPTY_FORM });
  const [saving, setSaving] = useState(false);
  const [deleteId, setDeleteId] = useState<string | null>(null);
  const [confirmDelete, setConfirmDelete] = useState(false);

  useEffect(() => {
    async function init() {
      const { data: { user } } = await supabase.auth.getUser();
      if (!user) { router.push("/login"); return; }
      const { data: profile, error: pe } = await supabase
        .from("profiles").select("tenant_id").eq("id", user.id).single();
      if (pe || !profile) { setError("Could not load profile."); setLoading(false); return; }
      setTenantId(profile.tenant_id);
    }
    init();
  }, [router]);

  const fetchCallouts = useCallback(async () => {
    if (!tenantId) return;
    setLoading(true); setError(null);
    const { data, error: fe } = await supabase
      .from("emergency_callouts").select("*")
      .eq("tenant_id", tenantId)
      .order("received_at", { ascending: false });
    if (fe) { setError(fe.message); setLoading(false); return; }
    setCallouts(data || []);
    setLoading(false);
  }, [tenantId]);

  useEffect(() => { fetchCallouts(); }, [fetchCallouts]);

  useEffect(() => {
    let res = [...callouts];
    if (search.trim()) {
      const q = search.toLowerCase();
      res = res.filter(c =>
        c.customer_name?.toLowerCase().includes(q) ||
        c.property_address?.toLowerCase().includes(q) ||
        c.issue_description?.toLowerCase().includes(q) ||
        c.assigned_technician?.toLowerCase().includes(q) ||
        c.callout_id?.toLowerCase().includes(q)
      );
    }
    if (severityFilter !== "all") res = res.filter(c => c.severity === severityFilter);
    if (resolvedFilter === "open") res = res.filter(c => !c.resolved);
    if (resolvedFilter === "resolved") res = res.filter(c => c.resolved);
    res.sort((a, b) => {
      const av = a[sortField] ?? "";
      const bv = b[sortField] ?? "";
      if (av < bv) return sortDir === "asc" ? -1 : 1;
      if (av > bv) return sortDir === "asc" ? 1 : -1;
      return 0;
    });
    setFiltered(res);
  }, [callouts, search, severityFilter, resolvedFilter, sortField, sortDir]);

  function handleSort(field: keyof Callout) {
    if (sortField === field) setSortDir(d => d === "asc" ? "desc" : "asc");
    else { setSortField(field); setSortDir("asc"); }
  }

  function openCreate() {
    setEditId(null);
    setForm({ ...EMPTY_FORM, received_at: new Date().toISOString().slice(0, 16) });
    setShowModal(true);
  }

  function openEdit(c: Callout) {
    setEditId(c.id);
    setForm({
      callout_id: c.callout_id || "",
      received_at: c.received_at ? c.received_at.slice(0, 16) : "",
      customer_name: c.customer_name || "",
      customer_phone: c.customer_phone || "",
      property_address: c.property_address || "",
      issue_description: c.issue_description || "",
      severity: c.severity || "medium",
      assigned_technician: c.assigned_technician || "",
      dispatch_time: c.dispatch_time ? c.dispatch_time.slice(0, 16) : "",
      eta_minutes: c.eta_minutes !== null ? String(c.eta_minutes) : "",
      on_site_time: c.on_site_time ? c.on_site_time.slice(0, 16) : "",
      resolved: c.resolved || false,
      resolution_notes: c.resolution_notes || "",
      after_hours: c.after_hours || false,
      callout_fee_charged: c.callout_fee_charged !== null ? String(c.callout_fee_charged) : "",
    });
    setShowModal(true);
  }

  async function handleSave() {
    if (!tenantId) return;
    setSaving(true);
    const payload = {
      callout_id: form.callout_id,
      received_at: form.received_at || null,
      customer_name: form.customer_name,
      customer_phone: form.customer_phone,
      property_address: form.property_address,
      issue_description: form.issue_description,
      severity: form.severity,
      assigned_technician: form.assigned_technician,
      dispatch_time: form.dispatch_time || null,
      eta_minutes: form.eta_minutes !== "" ? parseFloat(form.eta_minutes as string) : null,
      on_site_time: form.on_site_time || null,
      resolved: form.resolved,
      resolution_notes: form.resolution_notes,
      after_hours: form.after_hours,
      callout_fee_charged: form.callout_fee_charged !== "" ? parseFloat(form.callout_fee_charged as string) : null,
      tenant_id: tenantId,
    };
    let err;
    if (editId) {
      const { error: ue } = await supabase.from("emergency_callouts").update(payload).eq("id", editId).eq("tenant_id", tenantId);
      err = ue;
    } else {
      const { error: ie } = await supabase.from("emergency_callouts").insert([payload]);
      err = ie;
    }
    if (err) { setError(err.message); setSaving(false); return; }
    setSaving(false); setShowModal(false); fetchCallouts();
  }

  async function handleDelete() {
    if (!deleteId || !tenantId) return;
    const { error: de } = await supabase.from("emergency_callouts").delete().eq("id", deleteId).eq("tenant_id", tenantId);
    if (de) setError(de.message);
    setConfirmDelete(false); setDeleteId(null); fetchCallouts();
  }

  function exportCSV() {
    if (!filtered.length) return;
    const headers = ["callout_id","received_at","customer_name","customer_phone","property_address","issue_description","severity","assigned_technician","dispatch_time","eta_minutes","on_site_time","resolved","resolution_notes","after_hours","callout_fee_charged"];
    const rows = filtered.map(c => headers.map(h => {
      const v = (c as unknown as Record<string, unknown>)[h];
      return `"${v !== null && v !== undefined ? String(v).replace(/"/g,'""') : ''}"`;
    }).join(","));
    const csv = [headers.join(","), ...rows].join("\n");
    const blob = new Blob([csv], { type: "text/csv" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a"); a.href = url; a.download = "emergency_callouts.csv"; a.click();
    URL.revokeObjectURL(url);
  }

  const inputStyle: React.CSSProperties = { background: "#030303", border: "1px solid #111", color: "#fff", borderRadius: 6, padding: "8px 12px", width: "100%", fontSize: 14, outline: "none", boxSizing: "border-box" };
  const labelStyle: React.CSSProperties = { color: "#555", fontSize: 12, marginBottom: 4, display: "block" };
  const thStyle: React.CSSProperties = { textAlign: "left", padding: "10px 12px", color: "#555", fontWeight: 500, whiteSpace: "nowrap", cursor: "pointer", userSelect: "none" };
  const tdStyle: React.CSSProperties = { padding: "10px 12px", verticalAlign: "top" };

  function SortIcon({ field }: { field: keyof Callout }) {
    if (sortField !== field) return <span style={{ color: "#333" }}> ↕</span>;
    return <span style={{ color: "#0EA5E9" }}>{sortDir === "asc" ? " ↑" : " ↓"}</span>;
  }

  function sevBadge(s: string) {
    const c = SEVERITY_COLORS[s] || { bg: "rgba(85,85,85,0.2)", color: "#555" };
    return <span style={{ display: "inline-block", padding: "2px 10px", borderRadius: 12, fontSize: 11, fontWeight: 700, background: c.bg, color: c.color, textTransform: "uppercase" }}>{s}</span>;
  }

  return (
    <div style={{ background: "#030303", minHeight: "100vh", color: "#fff", fontFamily: "system-ui,sans-serif", padding: 24 }}>
      <div style={{ maxWidth: 1400, margin: "0 auto" }}>
        <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: 24 }}>
          <div>
            <h1 style={{ fontSize: 24, fontWeight: 700, margin: 0 }}>🚨 Emergency Callout Board</h1>
            <p style={{ color: "#555", margin: "4px 0 0", fontSize: 14 }}>Real-time emergency dispatch — plumb</p>
          </div>
          <div style={{ display: "flex", gap: 10 }}>
            <button onClick={exportCSV} style={{ background: "#0a0a0a", border: "1px solid #111", color: "#0EA5E9", borderRadius: 8, padding: "8px 16px", cursor: "pointer", fontSize: 14 }}>Export CSV</button>
            <button onClick={openCreate} style={{ background: "#ef4444", border: "none", color: "#fff", borderRadius: 8, padding: "8px 20px", cursor: "pointer", fontWeight: 700, fontSize: 14 }}>+ New Callout</button>
          </div>
        </div>

        {/* Stats bar */}
        {!loading && callouts.length > 0 && (
          <div style={{ display: "flex", gap: 12, marginBottom: 20, flexWrap: "wrap" }}>
            {[
              { label: "Total", val: callouts.length, color: "#0EA5E9" },
              { label: "Open", val: callouts.filter(c => !c.resolved).length, color: "#ef4444" },
              { label: "Critical", val: callouts.filter(c => c.severity === "critical").length, color: "#ef4444" },
              { label: "After Hours", val: callouts.filter(c => c.after_hours).length, color: "#eab308" },
              { label: "Resolved", val: callouts.filter(c => c.resolved).length, color: "#22c55e" },
            ].map(s => (
              <div key={s.label} style={{ background: "#0a0a0a", border: "1px solid #111", borderRadius: 8, padding: "10px 20px", minWidth: 110, textAlign: "center" }}>
                <div style={{ fontSize: 22, fontWeight: 700, color: s.color }}>{s.val}</div>
                <div style={{ fontSize: 12, color: "#555" }}>{s.label}</div>
              </div>
            ))}
          </div>
        )}

        {/* Filters */}
        <div style={{ display: "flex", gap: 12, marginBottom: 20, flexWrap: "wrap" }}>
          <input placeholder="Search callouts…" value={search} onChange={e => setSearch(e.target.value)} style={{ ...inputStyle, width: 260 }} />
          <select value={severityFilter} onChange={e => setSeverityFilter(e.target.value)} style={{ ...inputStyle, width: 150 }}>
            <option value="all">All Severities</option>
            <option value="low">Low</option>
            <option value="medium">Medium</option>
            <option value="high">High</option>
            <option value="critical">Critical</option>
          </select>
          <select value={resolvedFilter} onChange={e => setResolvedFilter(e.target.value)} style={{ ...inputStyle, width: 150 }}>
            <option value="all">All Status</option>
            <option value="open">Open</option>
            <option value="resolved">Resolved</option>
          </select>
          {(search || severityFilter !== "all" || resolvedFilter !== "all") && (
            <button onClick={() => { setSearch(""); setSeverityFilter("all"); setResolvedFilter("all"); }} style={{ background: "none", border: "1px solid #111", color: "#555", borderRadius: 6, padding: "8px 14px", cursor: "pointer", fontSize: 13 }}>Clear</button>
          )}
        </div>

        {error && <div style={{ background: "rgba(239,68,68,0.1)", border: "1px solid rgba(239,68,68,0.3)", borderRadius: 8, padding: "12px 16px", marginBottom: 16, color: "#ef4444", fontSize: 14 }}>{error}</div>}

        {loading && (
          <div style={{ textAlign: "center", padding: 80, color: "#555" }}>
            <div style={{ fontSize: 32, marginBottom: 12 }}>⟳</div>
            <p>Loading callouts…</p>
          </div>
        )}

        {!loading && !error && filtered.length === 0 && (
          <div style={{ textAlign: "center", padding: 80, color: "#555" }}>
            <div style={{ fontSize: 48, marginBottom: 12 }}>🚑</div>
            <p style={{ fontSize: 16, marginBottom: 8 }}>{callouts.length === 0 ? "No emergency callouts yet" : "No callouts match filters"}</p>
            <p style={{ fontSize: 13 }}>{callouts.length === 0 ? "Log your first emergency callout." : "Try adjusting your filters."}</p>
          </div>
        )}

        {!loading && filtered.length > 0 && (
          <div style={{ overflowX: "auto" }}>
            <table style={{ width: "100%", borderCollapse: "collapse", fontSize: 13 }}>
              <thead>
                <tr style={{ borderBottom: "1px solid #111" }}>
                  <th style={thStyle} onClick={() => handleSort("received_at")}>Received <SortIcon field="received_at" /></th>
                  <th style={thStyle} onClick={() => handleSort("customer_name")}>Customer <SortIcon field="customer_name" /></th>
                  <th style={thStyle}>Phone</th>
                  <th style={thStyle} onClick={() => handleSort("property_address")}>Address <SortIcon field="property_address" /></th>
                  <th style={thStyle} onClick={() => handleSort("severity")}>Severity <SortIcon field="severity" /></th>
                  <th style={thStyle} onClick={() => handleSort("assigned_technician")}>Technician <SortIcon field="assigned_technician" /></th>
                  <th style={thStyle}>ETA (min)</th>
                  <th style={thStyle}>After Hours</th>
                  <th style={thStyle}>Fee ($)</th>
                  <th style={thStyle} onClick={() => handleSort("resolved")}>Status <SortIcon field="resolved" /></th>
                  <th style={thStyle}>Actions</th>
                </tr>
              </thead>
              <tbody>
                {filtered.map(c => (
                  <tr key={c.id} style={{ borderBottom: "1px solid #0a0a0a" }} onMouseEnter={e => (e.currentTarget.style.background = "#0a0a0a")} onMouseLeave={e => (e.currentTarget.style.background = "transparent")}>
                    <td style={tdStyle}>{c.received_at ? new Date(c.received_at).toLocaleString() : "—"}</td>
                    <td style={{ ...tdStyle, fontWeight: 600 }}>{c.customer_name || "—"}</td>
                    <td style={{ ...tdStyle, color: "#0EA5E9" }}>{c.customer_phone || "—"}</td>
                    <td style={{ ...tdStyle, color: "#555", maxWidth: 180, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>{c.property_address || "—"}</td>
                    <td style={tdStyle}>{sevBadge(c.severity || "medium")}</td>
                    <td style={tdStyle}>{c.assigned_technician || <span style={{ color: "#ef4444" }}>Unassigned</span>}</td>
                    <td style={tdStyle}>{c.eta_minutes !== null ? c.eta_minutes : "—"}</td>
                    <td style={tdStyle}>
                      <span style={{ display: "inline-block", padding: "2px 10px", borderRadius: 12, fontSize: 11, fontWeight: 600, background: c.after_hours ? "rgba(234,179,8,0.15)" : "rgba(85,85,85,0.2)", color: c.after_hours ? "#eab308" : "#555" }}>
                        {c.after_hours ? "Yes" : "No"}
                      </span>
                    </td>
                    <td style={tdStyle}>{c.callout_fee_charged !== null ? `$${Number(c.callout_fee_charged).toFixed(2)}` : "—"}</td>
                    <td style={tdStyle}>
                      <span style={{ display: "inline-block", padding: "2px 10px", borderRadius: 12, fontSize: 11, fontWeight: 600, background: c.resolved ? "rgba(34,197,94,0.15)" : "rgba(239,68,68,0.15)", color: c.resolved ? "#22c55e" : "#ef4444" }}>
                        {c.resolved ? "Resolved" : "Open"}
                      </span>
                    </td>
                    <td style={tdStyle}>
                      <div style={{ display: "flex", gap: 8 }}>
                        <button onClick={() => openEdit(c)} style={{ background: "none", border: "1px solid #111", color: "#0EA5E9", borderRadius: 6, padding: "3px 10px", cursor: "pointer", fontSize: 12 }}>Edit</button>
                        <button onClick={() => { setDeleteId(c.id); setConfirmDelete(true); }} style={{ background: "none", border: "none", color: "#ef4444", cursor: "pointer", fontSize: 12 }}>Delete</button>
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {/* Modal */}
      {showModal && (
        <div style={{ position: "fixed", inset: 0, background: "rgba(0,0,0,0.85)", zIndex: 50, display: "flex", alignItems: "flex-end", justifyContent: "center" }}>
          <div style={{ background: "#0a0a0a", border: "1px solid #111", borderRadius: "16px 16px 0 0", padding: 28, width: "100%", maxWidth: 720, maxHeight: "90vh", overflowY: "auto" }}>
            <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: 20 }}>
              <h2 style={{ margin: 0, fontSize: 18, fontWeight: 700 }}>{editId ? "Edit Callout" : "New Emergency Callout"}</h2>
              <button onClick={() => setShowModal(false)} style={{ background: "none", border: "none", color: "#555", cursor: "pointer", fontSize: 24 }}>×</button>
            </div>
            <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 16 }}>
              {[
                ["callout_id","Callout ID","text"],["received_at","Received At","datetime-local"],
                ["customer_name","Customer Name","text"],["customer_phone","Customer Phone","tel"],
                ["assigned_technician","Assigned Technician","text"],["dispatch_time","Dispatch Time","datetime-local"],
                ["eta_minutes","ETA (minutes)","number"],["on_site_time","On Site Time","datetime-local"],
                ["callout_fee_charged","Callout Fee ($)","number"],
              ].map(([key, label, type]) => (
                <div key={key}>
                  <label style={labelStyle}>{label}</label>
                  <input type={type} value={(form as Record<string, unknown>)[key as string] as string || ""} onChange={e => setForm(f => ({ ...f, [key as string]: e.target.value }))} style={inputStyle} />
                </div>
              ))}
              <div>
                <label style={labelStyle}>Severity</label>
                <select value={form.severity} onChange={e => setForm(f => ({ ...f, severity: e.target.value }))} style={inputStyle}>
                  <option value="low">Low</option>
                  <option value="medium">Medium</option>
                  <option value="high">High</option>
                  <option value="critical">Critical</option>
                </select>
              </div>
              <div style={{ display: "flex", flexDirection: "column", gap: 10, justifyContent: "center" }}>
                {[["resolved","Resolved"],["after_hours","After Hours"]].map(([key, label]) => (
                  <div key={key} style={{ display: "flex", alignItems: "center", gap: 8 }}>
                    <input type="checkbox" id={key} checked={(form as Record<string, unknown>)[key] as boolean} onChange={e => setForm(f => ({ ...f, [key]: e.target.checked }))} style={{ accentColor: "#0EA5E9" }} />
                    <label htmlFor={key} style={{ color: "#fff", fontSize: 14, cursor: "pointer" }}>{label}</label>
                  </div>
                ))}
              </div>
              <div style={{ gridColumn: "1 / -1" }}>
                <label style={labelStyle}>Property Address</label>
                <input value={form.property_address} onChange={e => setForm(f => ({ ...f, property_address: e.target.value }))} style={inputStyle} />
              </div>
              <div style={{ gridColumn: "1 / -1" }}>
                <label style={labelStyle}>Issue Description</label>
                <textarea value={form.issue_description} onChange={e => setForm(f => ({ ...f, issue_description: e.target.value }))} rows={3} style={{ ...inputStyle, resize: "vertical" }} />
              </div>
              <div style={{ gridColumn: "1 / -1" }}>
                <label style={labelStyle}>Resolution Notes</label>
                <textarea value={form.resolution_notes} onChange={e => setForm(f => ({ ...f, resolution_notes: e.target.value }))} rows={2} style={{ ...inputStyle, resize: "vertical" }} />
              </div>
            </div>
            <div style={{ display: "flex", gap: 10, marginTop: 24, justifyContent: "flex-end" }}>
              <button onClick={() => setShowModal(false)} style={{ background: "none", border: "1px solid #111", color: "#555", borderRadius: 8, padding: "9px 20px", cursor: "pointer" }}>Cancel</button>
              <button onClick={handleSave} disabled={saving} style={{ background: "#ef4444", border: "none", color: "#fff", borderRadius: 8, padding: "9px 24px", cursor: saving ? "not-allowed" : "pointer", fontWeight: 700, opacity: saving ? 0.7 : 1 }}>
                {saving ? "Saving…" : editId ? "Update Callout" : "Log Callout"}
              </button>
            </div>
          </div>
        </div>
      )}

      {confirmDelete && (
        <div style={{ position: "fixed", inset: 0, background: "rgba(0,0,0,0.85)", zIndex: 60, display: "flex", alignItems: "center", justifyContent: "center" }}>
          <div style={{ background: "#0a0a0a", border: "1px solid #111", borderRadius: 12, padding: 28, width: 360, textAlign: "center" }}>
            <div style={{ fontSize: 36, marginBottom: 12 }}>⚠️</div>
            <h3 style={{ margin: "0 0 8px", fontSize: 17 }}>Delete Callout?</h3>
            <p style={{ color: "#555", fontSize: 14, marginBottom: 24 }}>This cannot be undone.</p>
            <div style={{ display: "flex", gap: 10, justifyContent: "center" }}>
              <button onClick={() => { setConfirmDelete(false); setDeleteId(null); }} style={{ background: "none", border: "1px solid #111", color: "#555", borderRadius: 8, padding: "9px 20px", cursor: "pointer" }}>Cancel</button>
              <button onClick={handleDelete} style={{ background: "#ef4444", border: "none", color: "#fff", borderRadius: 8, padding: "9px 20px", cursor: "pointer", fontWeight: 600 }}>Delete</button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}