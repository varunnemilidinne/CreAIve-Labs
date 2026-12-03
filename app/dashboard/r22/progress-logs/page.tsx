"use client";

import { useEffect, useState, useRef } from "react";
import { useRouter } from "next/navigation";
import { supabase } from "@/lib/supabase";

interface ProgressLog {
  id: string;
  tenant_id: string;
  client_id: string;
  log_date: string;
  body_weight_lbs: number | null;
  body_fat_percent: number | null;
  chest_inches: number | null;
  waist_inches: number | null;
  hips_inches: number | null;
  thigh_inches: number | null;
  arm_inches: number | null;
  before_photo_url: string | null;
  current_photo_url: string | null;
  energy_level_1to10: number | null;
  sleep_quality_1to10: number | null;
  strength_notes: string | null;
  notes: string | null;
  logged_by: string | null;
  created_at: string;
}

interface Client {
  id: string;
  full_name: string;
}

const BG = "#030303";
const CARD = "#0a0a0a";
const BORDER = "#111";
const MUTED = "#555";
const ACCENT = "#16A34A";

const inputStyle: React.CSSProperties = {
  background: "#111",
  border: `1px solid ${BORDER}`,
  borderRadius: 6,
  color: "#fff",
  padding: "10px 12px",
  fontSize: 14,
  width: "100%",
  outline: "none",
  boxSizing: "border-box",
};

const labelStyle: React.CSSProperties = {
  color: "#aaa",
  fontSize: 12,
  fontWeight: 600,
  marginBottom: 6,
  display: "block",
  textTransform: "uppercase" as const,
  letterSpacing: "0.05em",
};

export default function ProgressLogsPage() {
  const router = useRouter();
  const [tenantId, setTenantId] = useState<string | null>(null);
  const [userId, setUserId] = useState<string>("");
  const [logs, setLogs] = useState<ProgressLog[]>([]);
  const [clients, setClients] = useState<Client[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [showModal, setShowModal] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [deletingId, setDeletingId] = useState<string | null>(null);
  const [searchQuery, setSearchQuery] = useState("");
  const [dateFrom, setDateFrom] = useState("");
  const [dateTo, setDateTo] = useState("");
  const [filterClient, setFilterClient] = useState("");
  const modalRef = useRef<HTMLDivElement>(null);

  const emptyForm = {
    client_id: "",
    log_date: new Date().toISOString().split("T")[0],
    body_weight_lbs: "",
    body_fat_percent: "",
    chest_inches: "",
    waist_inches: "",
    hips_inches: "",
    thigh_inches: "",
    arm_inches: "",
    before_photo_url: "",
    current_photo_url: "",
    energy_level_1to10: "",
    sleep_quality_1to10: "",
    strength_notes: "",
    notes: "",
    logged_by: "",
  };

  const [formData, setFormData] = useState(emptyForm);

  useEffect(() => {
    async function init() {
      try {
        const { data: userData, error: authError } = await supabase.auth.getUser();
        if (authError || !userData?.user) {
          router.replace("/login");
          return;
        }
        const uid = userData.user.id;
        setUserId(uid);
        const { data: profileData, error: profileError } = await supabase
          .from("profiles")
          .select("tenant_id, full_name")
          .eq("id", uid)
          .single();
        if (profileError || !profileData?.tenant_id) {
          setError("Unable to load tenant information.");
          setLoading(false);
          return;
        }
        setTenantId(profileData.tenant_id);
        setFormData((f) => ({ ...f, logged_by: profileData.full_name || uid }));
        await fetchData(profileData.tenant_id);
      } catch {
        setError("An unexpected error occurred.");
        setLoading(false);
      }
    }
    init();
  }, [router]);

  async function fetchData(tid: string) {
    setLoading(true);
    setError(null);
    try {
      const [logsRes, clientsRes] = await Promise.all([
        supabase
          .from("progress_logs")
          .select("*")
          .eq("tenant_id", tid)
          .order("log_date", { ascending: false }),
        supabase
          .from("clients")
          .select("id, full_name")
          .eq("tenant_id", tid)
          .order("full_name"),
      ]);
      if (logsRes.error) throw logsRes.error;
      if (clientsRes.error) throw clientsRes.error;
      setLogs(logsRes.data || []);
      setClients(clientsRes.data || []);
    } catch (err: any) {
      setError(err.message || "Failed to load data.");
    } finally {
      setLoading(false);
    }
  }

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (!tenantId) return;
    if (!formData.client_id || !formData.log_date) {
      setError("Client and date are required.");
      return;
    }
    setSubmitting(true);
    setError(null);
    try {
      const payload = {
        tenant_id: tenantId,
        client_id: formData.client_id,
        log_date: formData.log_date,
        body_weight_lbs: formData.body_weight_lbs !== "" ? parseFloat(formData.body_weight_lbs) : null,
        body_fat_percent: formData.body_fat_percent !== "" ? parseFloat(formData.body_fat_percent) : null,
        chest_inches: formData.chest_inches !== "" ? parseFloat(formData.chest_inches) : null,
        waist_inches: formData.waist_inches !== "" ? parseFloat(formData.waist_inches) : null,
        hips_inches: formData.hips_inches !== "" ? parseFloat(formData.hips_inches) : null,
        thigh_inches: formData.thigh_inches !== "" ? parseFloat(formData.thigh_inches) : null,
        arm_inches: formData.arm_inches !== "" ? parseFloat(formData.arm_inches) : null,
        before_photo_url: formData.before_photo_url || null,
        current_photo_url: formData.current_photo_url || null,
        energy_level_1to10: formData.energy_level_1to10 !== "" ? parseInt(formData.energy_level_1to10) : null,
        sleep_quality_1to10: formData.sleep_quality_1to10 !== "" ? parseInt(formData.sleep_quality_1to10) : null,
        strength_notes: formData.strength_notes || null,
        notes: formData.notes || null,
        logged_by: formData.logged_by || null,
      };
      const { error: insertError } = await supabase.from("progress_logs").insert([payload]);
      if (insertError) throw insertError;
      await fetchData(tenantId);
      setShowModal(false);
      setFormData({ ...emptyForm, logged_by: formData.logged_by });
    } catch (err: any) {
      setError(err.message || "Failed to save log entry.");
    } finally {
      setSubmitting(false);
    }
  }

  async function handleDelete(id: string) {
    if (!tenantId) return;
    if (!confirm("Delete this progress log entry? This cannot be undone.")) return;
    setDeletingId(id);
    setError(null);
    try {
      const { error: delError } = await supabase
        .from("progress_logs")
        .delete()
        .eq("id", id)
        .eq("tenant_id", tenantId);
      if (delError) throw delError;
      setLogs((prev) => prev.filter((l) => l.id !== id));
    } catch (err: any) {
      setError(err.message || "Failed to delete entry.");
    } finally {
      setDeletingId(null);
    }
  }

  function handleExportCSV() {
    if (filteredLogs.length === 0) return;
    const headers = [
      "Client", "Date", "Weight (lbs)", "Body Fat %", "Chest", "Waist", "Hips", "Thigh", "Arm",
      "Energy (1-10)", "Sleep (1-10)", "Strength Notes", "Notes", "Logged By"
    ];
    const rows = filteredLogs.map((l) => [
      getClientName(l.client_id),
      l.log_date,
      l.body_weight_lbs ?? "",
      l.body_fat_percent ?? "",
      l.chest_inches ?? "",
      l.waist_inches ?? "",
      l.hips_inches ?? "",
      l.thigh_inches ?? "",
      l.arm_inches ?? "",
      l.energy_level_1to10 ?? "",
      l.sleep_quality_1to10 ?? "",
      `"${(l.strength_notes || "").replace(/"/g, '""')}"`,
      `"${(l.notes || "").replace(/"/g, '""')}"`,
      l.logged_by ?? "",
    ]);
    const csv = [headers.join(","), ...rows.map((r) => r.join(","))].join("\n");
    const blob = new Blob([csv], { type: "text/csv" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `progress-logs-${new Date().toISOString().split("T")[0]}.csv`;
    a.click();
    URL.revokeObjectURL(url);
  }

  function getClientName(clientId: string) {
    return clients.find((c) => c.id === clientId)?.full_name || clientId;
  }

  const filteredLogs = logs.filter((l) => {
    const nameMatch = getClientName(l.client_id).toLowerCase().includes(searchQuery.toLowerCase());
    const clientMatch = filterClient ? l.client_id === filterClient : true;
    const fromMatch = dateFrom ? l.log_date >= dateFrom : true;
    const toMatch = dateTo ? l.log_date <= dateTo : true;
    return nameMatch && clientMatch && fromMatch && toMatch;
  });

  const scoreBar = (value: number | null, max: number = 10) => {
    if (value === null) return <span style={{ color: MUTED, fontSize: 13 }}>—</span>;
    const pct = (value / max) * 100;
    const color = pct >= 70 ? ACCENT : pct >= 40 ? "#F59E0B" : "#EF4444";
    return (
      <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
        <div style={{ flex: 1, height: 6, background: "#1a1a1a", borderRadius: 3, overflow: "hidden", minWidth: 50 }}>
          <div style={{ width: `${pct}%`, height: "100%", background: color, borderRadius: 3 }} />
        </div>
        <span style={{ color: "#fff", fontSize: 13, minWidth: 16 }}>{value}</span>
      </div>
    );
  };

  if (loading) {
    return (
      <div style={{ background: BG, minHeight: "100vh", display: "flex", alignItems: "center", justifyContent: "center" }}>
        <div style={{ textAlign: "center" }}>
          <div style={{ width: 40, height: 40, border: `3px solid ${BORDER}`, borderTop: `3px solid ${ACCENT}`, borderRadius: "50%", animation: "spin 1s linear infinite", margin: "0 auto 16px" }} />
          <style>{`@keyframes spin { to { transform: rotate(360deg); } }`}</style>
          <p style={{ color: MUTED, fontSize: 14 }}>Loading progress logs...</p>
        </div>
      </div>
    );
  }

  return (
    <div style={{ background: BG, minHeight: "100vh", padding: "32px 24px", fontFamily: "system-ui, sans-serif" }}>
      <div style={{ maxWidth: 1200, margin: "0 auto" }}>
        {/* Header */}
        <div style={{ display: "flex", justifyContent: "space-between", alignItems: "flex-start", marginBottom: 32 }}>
          <div>
            <h1 style={{ color: "#fff", fontSize: 28, fontWeight: 800, margin: 0 }}>Progress Logs</h1>
            <p style={{ color: MUTED, fontSize: 14, marginTop: 6 }}>Track client measurements, body composition, and wellness over time</p>
          </div>
          <div style={{ display: "flex", gap: 12 }}>
            <button
              onClick={handleExportCSV}
              disabled={filteredLogs.length === 0}
              style={{ background: CARD, border: `1px solid ${BORDER}`, color: filteredLogs.length === 0 ? MUTED : "#fff", padding: "11px 18px", borderRadius: 10, cursor: filteredLogs.length === 0 ? "not-allowed" : "pointer", fontSize: 13, fontWeight: 600 }}
            >
              ↓ Export CSV
            </button>
            <button
              onClick={() => setShowModal(true)}
              style={{ background: ACCENT, border: "none", color: "#fff", padding: "12px 22px", borderRadius: 10, cursor: "pointer", fontSize: 14, fontWeight: 700 }}
            >
              + Add Entry
            </button>
          </div>
        </div>

        {error && (
          <div style={{ background: "#1a0a0a", border: "1px solid #3a1a1a", borderRadius: 8, padding: "12px 16px", marginBottom: 24, color: "#EF4444", fontSize: 14 }}>
            {error}
          </div>
        )}

        {/* Stats */}
        <div style={{ display: "grid", gridTemplateColumns: "repeat(4, 1fr)", gap: 16, marginBottom: 28 }}>
          {[
            { label: "Total Entries", value: logs.length },
            { label: "Unique Clients", value: new Set(logs.map((l) => l.client_id)).size },
            { label: "This Month", value: logs.filter((l) => l.log_date.startsWith(new Date().toISOString().slice(0, 7))).length },
            { label: "Avg Energy", value: (() => { const v = logs.map((l) => l.energy_level_1to10).filter((v) => v !== null) as number[]; return v.length ? (v.reduce((a, b) => a + b, 0) / v.length).toFixed(1) : "—"; })() },
          ].map((s) => (
            <div key={s.label} style={{ background: CARD, border: `1px solid ${BORDER}`, borderRadius: 10, padding: "20px 24px" }}>
              <p style={{ color: MUTED, fontSize: 12, fontWeight: 600, textTransform: "uppercase", letterSpacing: "0.05em", margin: "0 0 8px" }}>{s.label}</p>
              <p style={{ color: "#fff", fontSize: 28, fontWeight: 800, margin: 0 }}>{s.value}</p>
            </div>
          ))}
        </div>

        {/* Filters */}
        <div style={{ display: "flex", gap: 12, marginBottom: 20, flexWrap: "wrap" }}>
          <input
            type="text"
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            placeholder="Search by client..."
            style={{ ...inputStyle, maxWidth: 220, width: "auto" }}
          />
          <select
            value={filterClient}
            onChange={(e) => setFilterClient(e.target.value)}
            style={{ ...inputStyle, maxWidth: 200, width: "auto" }}
          >
            <option value="">All Clients</option>
            {clients.map((c) => <option key={c.id} value={c.id}>{c.full_name}</option>)}
          </select>
          <input
            type="date"
            value={dateFrom}
            onChange={(e) => setDateFrom(e.target.value)}
            style={{ ...inputStyle, maxWidth: 160, width: "auto" }}
          />
          <span style={{ color: MUTED, alignSelf: "center", fontSize: 13 }}>to</span>
          <input
            type="date"
            value={dateTo}
            onChange={(e) => setDateTo(e.target.value)}
            style={{ ...inputStyle, maxWidth: 160, width: "auto" }}
          />
          {(searchQuery || filterClient || dateFrom || dateTo) && (
            <button
              onClick={() => { setSearchQuery(""); setFilterClient(""); setDateFrom(""); setDateTo(""); }}
              style={{ background: "none", border: `1px solid ${BORDER}`, color: MUTED, padding: "10px 14px", borderRadius: 6, cursor: "pointer", fontSize: 13 }}
            >
              ✕ Clear
            </button>
          )}
        </div>

        {/* Table */}
        {filteredLogs.length === 0 ? (
          <div style={{ background: CARD, border: `1px solid ${BORDER}`, borderRadius: 12, padding: "64px 32px", textAlign: "center" }}>
            <div style={{ fontSize: 48, marginBottom: 16 }}>📊</div>
            <h3 style={{ color: "#fff", fontSize: 18, fontWeight: 700, margin: "0 0 8px" }}>
              {searchQuery || filterClient || dateFrom || dateTo ? "No matching entries" : "No progress logs yet"}
            </h3>
            <p style={{ color: MUTED, fontSize: 14, margin: "0 0 24px" }}>
              {searchQuery || filterClient || dateFrom || dateTo
                ? "Try adjusting your filters"
                : "Start tracking client progress to document results and prove value."}
            </p>
            {!searchQuery && !filterClient && !dateFrom && !dateTo && (
              <button
                onClick={() => setShowModal(true)}
                style={{ background: ACCENT, border: "none", color: "#fff", padding: "12px 24px", borderRadius: 8, cursor: "pointer", fontSize: 14, fontWeight: 700 }}
              >
                + Add First Entry
              </button>
            )}
          </div>
        ) : (
          <div style={{ background: CARD, border: `1px solid ${BORDER}`, borderRadius: 12, overflow: "auto" }}>
            <table style={{ width: "100%", borderCollapse: "collapse", minWidth: 900 }}>
              <thead>
                <tr style={{ borderBottom: `1px solid ${BORDER}` }}>
                  {["Date", "Client", "Weight", "Body Fat", "Waist", "Hips", "Energy", "Sleep", "Notes", ""].map((h) => (
                    <th key={h} style={{ color: MUTED, fontSize: 11, fontWeight: 600, textTransform: "uppercase", letterSpacing: "0.05em", padding: "13px 14px", textAlign: "left", whiteSpace: "nowrap" }}>
                      {h}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {filteredLogs.map((log, idx) => (
                  <tr key={log.id}
                    style={{ borderBottom: idx < filteredLogs.length - 1 ? `1px solid ${BORDER}` : "none" }}
                    onMouseEnter={(e) => (e.currentTarget.style.background = "#111")}
                    onMouseLeave={(e) => (e.currentTarget.style.background = "transparent")}
                  >
                    <td style={{ padding: "13px 14px", color: MUTED, fontSize: 13, whiteSpace: "nowrap" }}>{log.log_date}</td>
                    <td style={{ padding: "13px 14px", color: "#fff", fontSize: 14, fontWeight: 600, whiteSpace: "nowrap" }}>{getClientName(log.client_id)}</td>
                    <td style={{ padding: "13px 14px", color: "#fff", fontSize: 13 }}>{log.body_weight_lbs !== null ? `${log.body_weight_lbs} lbs` : <span style={{ color: MUTED }}>—</span>}</td>
                    <td style={{ padding: "13px 14px", color: "#fff", fontSize: 13 }}>{log.body_fat_percent !== null ? `${log.body_fat_percent}%` : <span style={{ color: MUTED }}>—</span>}</td>
                    <td style={{ padding: "13px 14px", color: "#fff", fontSize: 13 }}>{log.waist_inches !== null ? `${log.waist_inches}"` : <span style={{ color: MUTED }}>—</span>}</td>
                    <td style={{ padding: "13px 14px", color: "#fff", fontSize: 13 }}>{log.hips_inches !== null ? `${log.hips_inches}"` : <span style={{ color: MUTED }}>—</span>}</td>
                    <td style={{ padding: "13px 14px", minWidth: 90 }}>{scoreBar(log.energy_level_1to10)}</td>
                    <td style={{ padding: "13px 14px", minWidth: 90 }}>{scoreBar(log.sleep_quality_1to10)}</td>
                    <td style={{ padding: "13px 14px", color: MUTED, fontSize: 12, maxWidth: 180, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>
                      {log.notes || log.strength_notes || "—"}
                    </td>
                    <td style={{ padding: "13px 14px" }}>
                      <button
                        onClick={() => handleDelete(log.id)}
                        disabled={deletingId === log.id}
                        style={{ background: "none", border: `1px solid #3a1a1a`, color: "#EF4444", padding: "5px 10px", borderRadius: 6, cursor: deletingId === log.id ? "not-allowed" : "pointer", fontSize: 12, opacity: deletingId === log.id ? 0.5 : 1 }}
                      >
                        {deletingId === log.id ? "..." : "Delete"}
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}

        {/* Modal */}
        {showModal && (
          <div style={{ position: "fixed", inset: 0, background: "rgba(0,0,0,0.85)", display: "flex", alignItems: "center", justifyContent: "center", zIndex: 1000, padding: 24 }}>
            <div ref={modalRef} style={{ background: CARD, border: `1px solid ${BORDER}`, borderRadius: 16, padding: 32, width: "100%", maxWidth: 680, maxHeight: "90vh", overflowY: "auto" }}>
              <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: 28 }}>
                <h2 style={{ color: "#fff", fontSize: 20, fontWeight: 700, margin: 0 }}>Add Progress Log Entry</h2>
                <button onClick={() => { setShowModal(false); setError(null); }} style={{ background: "none", border: "none", color: MUTED, cursor: "pointer", fontSize: 22, lineHeight: 1 }}>×</button>
              </div>

              {error && (
                <div style={{ background: "#1a0a0a", border: "1px solid #3a1a1a", borderRadius: 8, padding: "10px 14px", marginBottom: 20, color: "#EF4444", fontSize: 13 }}>
                  {error}
                </div>
              )}

              <form onSubmit={handleSubmit}>
                <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 16, marginBottom: 16 }}>
                  <div>
                    <label style={labelStyle}>Client *</label>
                    <select
                      value={formData.client_id}
                      onChange={(e) => setFormData({ ...formData, client_id: e.target.value })}
                      style={inputStyle}
                      required
                    >
                      <option value="">Select client...</option>
                      {clients.map((c) => <option key={c.id} value={c.id}>{c.full_name}</option>)}
                    </select>
                  </div>
                  <div>
                    <label style={labelStyle}>Log Date *</label>
                    <input type="date" value={formData.log_date} onChange={(e) => setFormData({ ...formData, log_date: e.target.value })} style={inputStyle} required />
                  </div>
                </div>

                <p style={{ color: MUTED, fontSize: 12, fontWeight: 600, textTransform: "uppercase", letterSpacing: "0.05em", margin: "20px 0 12px", paddingBottom: 8, borderBottom: `1px solid ${BORDER}` }}>Body Measurements</p>
                <div style={{ display: "grid", gridTemplateColumns: "repeat(3, 1fr)", gap: 12, marginBottom: 16 }}>
                  {[
                    { key: "body_weight_lbs", label: "Weight (lbs)" },
                    { key: "body_fat_percent", label: "Body Fat %" },
                    { key: "chest_inches", label: "Chest (in)" },
                    { key: "waist_inches", label: "Waist (in)" },
                    { key: "hips_inches", label: "Hips (in)" },
                    { key: "thigh_inches", label: "Thigh (in)" },
                    { key: "arm_inches", label: "Arm (in)" },
                  ].map((field) => (
                    <div key={field.key}>
                      <label style={labelStyle}>{field.label}</label>
                      <input
                        type="number"
                        step="0.1"
                        value={formData[field.key as keyof typeof formData] as string}
                        onChange={(e) => setFormData({ ...formData, [field.key]: e.target.value })}
                        style={inputStyle}
                        placeholder="0.0"
                      />
                    </div>
                  ))}
                </div>

                <p style={{ color: MUTED, fontSize: 12, fontWeight: 600, textTransform: "uppercase", letterSpacing: "0.05em", margin: "20px 0 12px", paddingBottom: 8, borderBottom: `1px solid ${BORDER}` }}>Wellness Scores</p>
                <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 16, marginBottom: 16 }}>
                  <div>
                    <label style={labelStyle}>Energy Level (1–10)</label>
                    <input
                      type="number"
                      min={1}
                      max={10}
                      value={formData.energy_level_1to10}
                      onChange={(e) => setFormData({ ...formData, energy_level_1to10: e.target.value })}
                      style={inputStyle}
                      placeholder="1–10"
                    />
                  </div>
                  <div>
                    <label style={labelStyle}>Sleep Quality (1–10)</label>
                    <input
                      type="number"
                      min={1}
                      max={10}
                      value={formData.sleep_quality_1to10}
                      onChange={(e) => setFormData({ ...formData, sleep_quality_1to10: e.target.value })}
                      style={inputStyle}
                      placeholder="1–10"
                    />
                  </div>
                </div>

                <p style={{ color: MUTED, fontSize: 12, fontWeight: 600, textTransform: "uppercase", letterSpacing: "0.05em", margin: "20px 0 12px", paddingBottom: 8, borderBottom: `1px solid ${BORDER}` }}>Photos & Notes</p>
                <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 16, marginBottom: 16 }}>
                  <div>
                    <label style={labelStyle}>Before Photo URL</label>
                    <input type="url" value={formData.before_photo_url} onChange={(e) => setFormData({ ...formData, before_photo_url: e.target.value })} style={inputStyle} placeholder="https://..." />
                  </div>
                  <div>
                    <label style={labelStyle}>Current Photo URL</label>
                    <input type="url" value={formData.current_photo_url} onChange={(e) => setFormData({ ...formData, current_photo_url: e.target.value })} style={inputStyle} placeholder="https://..." />
                  </div>
                </div>
                <div style={{ marginBottom: 16 }}>
                  <label style={labelStyle}>Strength Notes</label>
                  <textarea value={formData.strength_notes} onChange={(e) => setFormData({ ...formData, strength_notes: e.target.value })} style={{ ...inputStyle, minHeight: 80, resize: "vertical" }} placeholder="Notable strength improvements, PRs, performance notes..." />
                </div>
                <div style={{ marginBottom: 16 }}>
                  <label style={labelStyle}>General Notes</label>
                  <textarea value={formData.notes} onChange={(e) => setFormData({ ...formData, notes: e.target.value })} style={{ ...inputStyle, minHeight: 80, resize: "vertical" }} placeholder="Overall progress observations, client feedback, areas to focus on..." />
                </div>
                <div style={{ marginBottom: 24 }}>
                  <label style={labelStyle}>Logged By</label>
                  <input type="text" value={formData.logged_by} onChange={(e) => setFormData({ ...formData, logged_by: e.target.value })} style={inputStyle} placeholder="Trainer name" />
                </div>

                <div style={{ display: "flex", justifyContent: "flex-end", gap: 12 }}>
                  <button
                    type="button"
                    onClick={() => { setShowModal(false); setError(null); }}
                    style={{ background: "none", border: `1px solid ${BORDER}`, color: "#fff", padding: "10px 20px", borderRadius: 8, cursor: "pointer", fontSize: 14, fontWeight: 600 }}
                  >
                    Cancel
                  </button>
                  <button
                    type="submit"
                    disabled={submitting}
                    style={{ background: submitting ? MUTED : ACCENT, border: "none", color: "#fff", padding: "10px 24px", borderRadius: 8, cursor: submitting ? "not-allowed" : "pointer", fontSize: 14, fontWeight: 700 }}
                  >
                    {submitting ? "Saving..." : "✓ Save Entry"}
                  </button>
                </div>
              </form>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}