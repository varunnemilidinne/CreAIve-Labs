"use client";

import { supabase } from "@/lib/supabase";
import { useEffect, useState, useCallback } from "react";
import { useRouter } from "next/navigation";

interface Timesheet {
  entry_id: string;
  job_id: string;
  technician_id: string;
  date: string;
  clock_in: string;
  clock_out: string;
  total_hours: number;
  travel_time_minutes: number;
  hourly_rate: number;
  labour_cost: number;
  quoted_hours: number;
  variance_hours: number;
  notes: string;
  tenant_id: string;
}

const ACCENT = "#0EA5E9";
const BG = "#030303";
const CARD = "#0a0a0a";
const BORDER = "#111";
const MUTED = "#555";

function formatDateTime(ts: string) {
  if (!ts) return "—";
  return new Date(ts).toLocaleString("en-AU", {
    day: "2-digit",
    month: "short",
    year: "numeric",
    hour: "2-digit",
    minute: "2-digit",
  });
}

function formatDate(d: string) {
  if (!d) return "—";
  return new Date(d).toLocaleDateString("en-AU", {
    day: "2-digit",
    month: "short",
    year: "numeric",
  });
}

function generateId() {
  return `ts_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`;
}

export default function TimesheetsPage() {
  const router = useRouter();
  const [tenantId, setTenantId] = useState<string | null>(null);
  const [timesheets, setTimesheets] = useState<Timesheet[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [search, setSearch] = useState("");
  const [dateFrom, setDateFrom] = useState("");
  const [dateTo, setDateTo] = useState("");
  const [showModal, setShowModal] = useState(false);
  const [deleting, setDeleting] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);

  const [form, setForm] = useState({
    entry_id: "",
    job_id: "",
    technician_id: "",
    date: "",
    clock_in: "",
    clock_out: "",
    total_hours: "",
    travel_time_minutes: "",
    hourly_rate: "",
    labour_cost: "",
    quoted_hours: "",
    variance_hours: "",
    notes: "",
  });

  useEffect(() => {
    (async () => {
      const { data: { user } } = await supabase.auth.getUser();
      if (!user) {
        router.replace("/login");
        return;
      }
      const { data: profile, error: profileError } = await supabase
        .from("profiles")
        .select("tenant_id")
        .eq("id", user.id)
        .single();
      if (profileError || !profile?.tenant_id) {
        setError("Could not load tenant profile.");
        setLoading(false);
        return;
      }
      setTenantId(profile.tenant_id);
    })();
  }, [router]);

  const fetchTimesheets = useCallback(async () => {
    if (!tenantId) return;
    setLoading(true);
    setError(null);
    try {
      let query = supabase
        .from("technician_timesheets")
        .select("*")
        .eq("tenant_id", tenantId)
        .order("date", { ascending: false });

      if (dateFrom) query = query.gte("date", dateFrom);
      if (dateTo) query = query.lte("date", dateTo);

      const { data, error: fetchError } = await query;
      if (fetchError) throw new Error(fetchError.message);
      setTimesheets(data || []);
    } catch (e: unknown) {
      setError((e as Error).message || "Failed to load timesheets.");
    } finally {
      setLoading(false);
    }
  }, [tenantId, dateFrom, dateTo]);

  useEffect(() => {
    if (tenantId) fetchTimesheets();
  }, [tenantId, fetchTimesheets]);

  const filteredTimesheets = timesheets.filter((ts) => {
    if (!search) return true;
    const q = search.toLowerCase();
    return (
      ts.job_id?.toLowerCase().includes(q) ||
      ts.technician_id?.toLowerCase().includes(q) ||
      ts.notes?.toLowerCase().includes(q)
    );
  });

  function openModal() {
    setForm({
      entry_id: generateId(),
      job_id: "",
      technician_id: "",
      date: new Date().toISOString().slice(0, 10),
      clock_in: "",
      clock_out: "",
      total_hours: "",
      travel_time_minutes: "",
      hourly_rate: "",
      labour_cost: "",
      quoted_hours: "",
      variance_hours: "",
      notes: "",
    });
    setFormError(null);
    setShowModal(true);
  }

  function closeModal() {
    setShowModal(false);
    setFormError(null);
  }

  function handleFormChange(field: string, value: string) {
    setForm((prev) => {
      const updated = { ...prev, [field]: value };
      // Auto-calculate total_hours from clock_in and clock_out
      if (field === "clock_in" || field === "clock_out") {
        const cin = field === "clock_in" ? value : prev.clock_in;
        const cout = field === "clock_out" ? value : prev.clock_out;
        if (cin && cout) {
          const diff = (new Date(cout).getTime() - new Date(cin).getTime()) / 3600000;
          if (diff > 0) {
            updated.total_hours = diff.toFixed(2);
            const rate = parseFloat(updated.hourly_rate || prev.hourly_rate || "0");
            updated.labour_cost = (diff * rate).toFixed(2);
          }
        }
      }
      // Auto-calculate labour_cost
      if (field === "hourly_rate" || field === "total_hours") {
        const hours = parseFloat(field === "total_hours" ? value : updated.total_hours || "0");
        const rate = parseFloat(field === "hourly_rate" ? value : updated.hourly_rate || "0");
        if (!isNaN(hours) && !isNaN(rate)) {
          updated.labour_cost = (hours * rate).toFixed(2);
        }
      }
      // Auto-calculate variance
      if (field === "total_hours" || field === "quoted_hours") {
        const actual = parseFloat(field === "total_hours" ? value : updated.total_hours || "0");
        const quoted = parseFloat(field === "quoted_hours" ? value : updated.quoted_hours || "0");
        if (!isNaN(actual) && !isNaN(quoted)) {
          updated.variance_hours = (actual - quoted).toFixed(2);
        }
      }
      return updated;
    });
  }

  async function handleSubmit() {
    if (!tenantId) return;
    if (!form.job_id.trim()) { setFormError("Job ID is required."); return; }
    if (!form.technician_id.trim()) { setFormError("Technician ID is required."); return; }
    if (!form.date) { setFormError("Date is required."); return; }
    if (!form.clock_in) { setFormError("Clock-in time is required."); return; }
    if (!form.clock_out) { setFormError("Clock-out time is required."); return; }
    if (new Date(form.clock_out) <= new Date(form.clock_in)) {
      setFormError("Clock-out must be after clock-in.");
      return;
    }
    setSubmitting(true);
    setFormError(null);
    try {
      const payload = {
        entry_id: form.entry_id,
        tenant_id: tenantId,
        job_id: form.job_id.trim(),
        technician_id: form.technician_id.trim(),
        date: form.date,
        clock_in: form.clock_in,
        clock_out: form.clock_out,
        total_hours: parseFloat(form.total_hours) || 0,
        travel_time_minutes: parseFloat(form.travel_time_minutes) || 0,
        hourly_rate: parseFloat(form.hourly_rate) || 0,
        labour_cost: parseFloat(form.labour_cost) || 0,
        quoted_hours: parseFloat(form.quoted_hours) || 0,
        variance_hours: parseFloat(form.variance_hours) || 0,
        notes: form.notes.trim(),
      };
      const { error: insertError } = await supabase
        .from("technician_timesheets")
        .insert([payload]);
      if (insertError) throw new Error(insertError.message);
      closeModal();
      await fetchTimesheets();
    } catch (e: unknown) {
      setFormError((e as Error).message || "Failed to save timesheet entry.");
    } finally {
      setSubmitting(false);
    }
  }

  async function handleDelete(entryId: string) {
    if (!tenantId) return;
    if (!confirm("Delete this timesheet entry? This cannot be undone.")) return;
    setDeleting(entryId);
    try {
      const { error: delError } = await supabase
        .from("technician_timesheets")
        .delete()
        .eq("entry_id", entryId)
        .eq("tenant_id", tenantId);
      if (delError) throw new Error(delError.message);
      setTimesheets((prev) => prev.filter((ts) => ts.entry_id !== entryId));
    } catch (e: unknown) {
      alert((e as Error).message || "Failed to delete entry.");
    } finally {
      setDeleting(null);
    }
  }

  function exportCSV() {
    if (filteredTimesheets.length === 0) return;
    const headers = [
      "Entry ID", "Job ID", "Technician ID", "Date", "Clock In", "Clock Out",
      "Total Hours", "Travel Time (mins)", "Hourly Rate ($)", "Labour Cost ($)",
      "Quoted Hours", "Variance Hours", "Notes",
    ];
    const rows = filteredTimesheets.map((ts) => [
      ts.entry_id, ts.job_id, ts.technician_id, ts.date,
      ts.clock_in, ts.clock_out, ts.total_hours, ts.travel_time_minutes,
      ts.hourly_rate, ts.labour_cost, ts.quoted_hours, ts.variance_hours,
      `"${(ts.notes || "").replace(/"/g, '""')}"`,
    ]);
    const csv = [headers.join(","), ...rows.map((r) => r.join(","))].join("\n");
    const blob = new Blob([csv], { type: "text/csv" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `plumb-timesheets-${new Date().toISOString().slice(0, 10)}.csv`;
    a.click();
    URL.revokeObjectURL(url);
  }

  function getVarianceColor(variance: number) {
    if (variance > 1) return "#ef4444";
    if (variance > 0) return "#f97316";
    if (variance < -0.5) return "#22c55e";
    return "#a3a3a3";
  }

  const totalLabour = filteredTimesheets.reduce((s, t) => s + (Number(t.labour_cost) || 0), 0);
  const totalHours = filteredTimesheets.reduce((s, t) => s + (Number(t.total_hours) || 0), 0);
  const totalVariance = filteredTimesheets.reduce((s, t) => s + (Number(t.variance_hours) || 0), 0);

  return (
    <div style={{ minHeight: "100vh", background: BG, color: "#fff", fontFamily: "'Inter', system-ui, sans-serif", padding: "32px 24px" }}>
      {/* Header */}
      <div style={{ display: "flex", alignItems: "flex-start", justifyContent: "space-between", marginBottom: 32, flexWrap: "wrap", gap: 16 }}>
        <div>
          <div style={{ display: "flex", alignItems: "center", gap: 12, marginBottom: 6 }}>
            <div style={{ width: 36, height: 36, background: `${ACCENT}22`, border: `1px solid ${ACCENT}44`, borderRadius: 8, display: "flex", alignItems: "center", justifyContent: "center" }}>
              <svg width="18" height="18" fill="none" stroke={ACCENT} strokeWidth="2" viewBox="0 0 24 24">
                <rect x="3" y="4" width="18" height="18" rx="2" />
                <line x1="16" y1="2" x2="16" y2="6" />
                <line x1="8" y1="2" x2="8" y2="6" />
                <line x1="3" y1="10" x2="21" y2="10" />
                <line x1="8" y1="14" x2="16" y2="14" />
                <line x1="8" y1="18" x2="12" y2="18" />
              </svg>
            </div>
            <h1 style={{ fontSize: 24, fontWeight: 700, margin: 0, letterSpacing: "-0.5px" }}>Technician Timesheets</h1>
          </div>
          <p style={{ color: MUTED, fontSize: 14, margin: 0 }}>Track hours per job against quoted labour to protect your margins</p>
        </div>
        <div style={{ display: "flex", gap: 10 }}>
          <button
            onClick={exportCSV}
            disabled={filteredTimesheets.length === 0}
            style={{ padding: "10px 18px", background: "transparent", border: `1px solid ${BORDER}`, borderRadius: 8, color: filteredTimesheets.length === 0 ? MUTED : "#fff", fontSize: 14, cursor: filteredTimesheets.length === 0 ? "not-allowed" : "pointer", display: "flex", alignItems: "center", gap: 8, transition: "border-color 0.2s" }}
          >
            <svg width="15" height="15" fill="none" stroke="currentColor" strokeWidth="2" viewBox="0 0 24 24">
              <path d="M21 15v4a2 2 0 01-2 2H5a2 2 0 01-2-2v-4" />
              <polyline points="7 10 12 15 17 10" />
              <line x1="12" y1="15" x2="12" y2="3" />
            </svg>
            Export CSV
          </button>
          <button
            onClick={openModal}
            style={{ padding: "10px 20px", background: ACCENT, border: "none", borderRadius: 8, color: "#fff", fontSize: 14, fontWeight: 600, cursor: "pointer", display: "flex", alignItems: "center", gap: 8 }}
          >
            <svg width="15" height="15" fill="none" stroke="currentColor" strokeWidth="2.5" viewBox="0 0 24 24">
              <line x1="12" y1="5" x2="12" y2="19" />
              <line x1="5" y1="12" x2="19" y2="12" />
            </svg>
            Log Hours
          </button>
        </div>
      </div>

      {/* Summary Cards */}
      {!loading && !error && timesheets.length > 0 && (
        <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(200px, 1fr))", gap: 12, marginBottom: 24 }}>
          {[
            { label: "Total Entries", value: filteredTimesheets.length.toString(), sub: "in current filter", color: ACCENT },
            { label: "Total Hours", value: `${totalHours.toFixed(1)}h`, sub: "actual time logged", color: "#a78bfa" },
            { label: "Total Labour Cost", value: `$${totalLabour.toLocaleString("en-AU", { minimumFractionDigits: 2 })}`, sub: "billed labour", color: "#22c55e" },
            { label: "Net Variance", value: `${totalVariance > 0 ? "+" : ""}${totalVariance.toFixed(1)}h`, sub: totalVariance > 0 ? "over quoted — at risk" : totalVariance < 0 ? "under quoted — efficient" : "on target", color: totalVariance > 0 ? "#ef4444" : totalVariance < 0 ? "#22c55e" : "#a3a3a3" },
          ].map((card) => (
            <div key={card.label} style={{ background: CARD, border: `1px solid ${BORDER}`, borderRadius: 10, padding: "16px 20px" }}>
              <p style={{ color: MUTED, fontSize: 12, margin: "0 0 6px", textTransform: "uppercase", letterSpacing: "0.5px" }}>{card.label}</p>
              <p style={{ fontSize: 22, fontWeight: 700, margin: "0 0 2px", color: card.color }}>{card.value}</p>
              <p style={{ color: MUTED, fontSize: 12, margin: 0 }}>{card.sub}</p>
            </div>
          ))}
        </div>
      )}

      {/* Filters */}
      <div style={{ background: CARD, border: `1px solid ${BORDER}`, borderRadius: 10, padding: "16px 20px", marginBottom: 20, display: "flex", gap: 12, flexWrap: "wrap", alignItems: "center" }}>
        <div style={{ flex: "1 1 200px", position: "relative" }}>
          <svg style={{ position: "absolute", left: 10, top: "50%", transform: "translateY(-50%)" }} width="14" height="14" fill="none" stroke={MUTED} strokeWidth="2" viewBox="0 0 24 24">
            <circle cx="11" cy="11" r="8" /><line x1="21" y1="21" x2="16.65" y2="16.65" />
          </svg>
          <input
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search job ID, technician, notes…"
            style={{ width: "100%", background: BG, border: `1px solid ${BORDER}`, borderRadius: 8, padding: "9px 12px 9px 32px", color: "#fff", fontSize: 14, outline: "none", boxSizing: "border-box" }}
          />
        </div>
        <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
          <label style={{ color: MUTED, fontSize: 13, whiteSpace: "nowrap" }}>From</label>
          <input
            type="date"
            value={dateFrom}
            onChange={(e) => setDateFrom(e.target.value)}
            style={{ background: BG, border: `1px solid ${BORDER}`, borderRadius: 8, padding: "9px 12px", color: "#fff", fontSize: 14, outline: "none", colorScheme: "dark" }}
          />
        </div>
        <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
          <label style={{ color: MUTED, fontSize: 13, whiteSpace: "nowrap" }}>To</label>
          <input
            type="date"
            value={dateTo}
            onChange={(e) => setDateTo(e.target.value)}
            style={{ background: BG, border: `1px solid ${BORDER}`, borderRadius: 8, padding: "9px 12px", color: "#fff", fontSize: 14, outline: "none", colorScheme: "dark" }}
          />
        </div>
        {(dateFrom || dateTo || search) && (
          <button
            onClick={() => { setDateFrom(""); setDateTo(""); setSearch(""); }}
            style={{ padding: "9px 14px", background: "transparent", border: `1px solid ${BORDER}`, borderRadius: 8, color: MUTED, fontSize: 13, cursor: "pointer" }}
          >
            Clear
          </button>
        )}
      </div>

      {/* Content */}
      {loading ? (
        <div style={{ display: "flex", flexDirection: "column", alignItems: "center", justifyContent: "center", padding: "80px 0", gap: 16 }}>
          <div style={{ width: 40, height: 40, border: `3px solid ${BORDER}`, borderTop: `3px solid ${ACCENT}`, borderRadius: "50%", animation: "spin 0.8s linear infinite" }} />
          <p style={{ color: MUTED, fontSize: 14 }}>Loading timesheets…</p>
          <style>{`@keyframes spin { to { transform: rotate(360deg); } }`}</style>
        </div>
      ) : error ? (
        <div style={{ background: "#1a0a0a", border: "1px solid #3a1a1a", borderRadius: 10, padding: "32px 24px", textAlign: "center" }}>
          <svg width="40" height="40" fill="none" stroke="#ef4444" strokeWidth="1.5" viewBox="0 0 24 24" style={{ marginBottom: 12 }}>
            <circle cx="12" cy="12" r="10" /><line x1="12" y1="8" x2="12" y2="12" /><line x1="12" y1="16" x2="12.01" y2="16" />
          </svg>
          <p style={{ color: "#ef4444", fontSize: 15, fontWeight: 600, margin: "0 0 6px" }}>Failed to load timesheets</p>
          <p style={{ color: MUTED, fontSize: 13, margin: "0 0 16px" }}>{error}</p>
          <button onClick={fetchTimesheets} style={{ padding: "9px 20px", background: ACCENT, border: "none", borderRadius: 8, color: "#fff", fontSize: 14, cursor: "pointer" }}>Retry</button>
        </div>
      ) : filteredTimesheets.length === 0 ? (
        <div style={{ background: CARD, border: `1px solid ${BORDER}`, borderRadius: 10, padding: "60px 24px", textAlign: "center" }}>
          <div style={{ width: 56, height: 56, background: `${ACCENT}11`, border: `1px solid ${ACCENT}22`, borderRadius: 12, display: "flex", alignItems: "center", justifyContent: "center", margin: "0 auto 16px" }}>
            <svg width="26" height="26" fill="none" stroke={ACCENT} strokeWidth="1.5" viewBox="0 0 24 24">
              <rect x="3" y="4" width="18" height="18" rx="2" /><line x1="16" y1="2" x2="16" y2="6" /><line x1="8" y1="2" x2="8" y2="6" /><line x1="3" y1="10" x2="21" y2="10" />
            </svg>
          </div>
          <p style={{ fontSize: 16, fontWeight: 600, margin: "0 0 6px" }}>
            {search || dateFrom || dateTo ? "No entries match your filters" : "No timesheet entries yet"}
          </p>
          <p style={{ color: MUTED, fontSize: 13, margin: "0 0 20px", maxWidth: 380, marginLeft: "auto", marginRight: "auto" }}>
            {search || dateFrom || dateTo
              ? "Try adjusting your search or date range."
              : "Start logging technician hours to track labour costs against quoted amounts and protect your margins."}
          </p>
          {!search && !dateFrom && !dateTo && (
            <button onClick={openModal} style={{ padding: "10px 22px", background: ACCENT, border: "none", borderRadius: 8, color: "#fff", fontSize: 14, fontWeight: 600, cursor: "pointer" }}>
              Log First Entry
            </button>
          )}
        </div>
      ) : (
        <div style={{ background: CARD, border: `1px solid ${BORDER}`, borderRadius: 10, overflow: "hidden" }}>
          <div style={{ overflowX: "auto" }}>
            <table style={{ width: "100%", borderCollapse: "collapse", fontSize: 13 }}>
              <thead>
                <tr style={{ borderBottom: `1px solid ${BORDER}` }}>
                  {["Date", "Job ID", "Technician", "Clock In", "Clock Out", "Hours", "Travel", "Rate/hr", "Labour Cost", "Quoted", "Variance", "Notes", ""].map((h) => (
                    <th key={h} style={{ padding: "12px 14px", textAlign: "left", color: MUTED, fontWeight: 500, whiteSpace: "nowrap", background: "#0d0d0d" }}>{h}</th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {filteredTimesheets.map((ts, i) => {
                  const variance = Number(ts.variance_hours) || 0;
                  return (
                    <tr
                      key={ts.entry_id}
                      style={{ borderBottom: `1px solid ${BORDER}`, background: i % 2 === 0 ? CARD : "#0c0c0c", transition: "background 0.15s" }}
                      onMouseEnter={(e) => (e.currentTarget.style.background = "#111")}
                      onMouseLeave={(e) => (e.currentTarget.style.background = i % 2 === 0 ? CARD : "#0c0c0c")}
                    >
                      <td style={{ padding: "12px 14px", color: "#d4d4d4", whiteSpace: "nowrap" }}>{formatDate(ts.date)}</td>
                      <td style={{ padding: "12px 14px" }}>
                        <span style={{ background: `${ACCENT}15`, border: `1px solid ${ACCENT}30`, borderRadius: 5, padding: "2px 8px", color: ACCENT, fontSize: 12, fontWeight: 500 }}>{ts.job_id || "—"}</span>
                      </td>
                      <td style={{ padding: "12px 14px", color: "#d4d4d4", maxWidth: 120, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>{ts.technician_id || "—"}</td>
                      <td style={{ padding: "12px 14px", color: "#a3a3a3", whiteSpace: "nowrap", fontSize: 12 }}>{formatDateTime(ts.clock_in)}</td>
                      <td style={{ padding: "12px 14px", color: "#a3a3a3", whiteSpace: "nowrap", fontSize: 12 }}>{formatDateTime(ts.clock_out)}</td>
                      <td style={{ padding: "12px 14px", color: "#fff", fontWeight: 600, whiteSpace: "nowrap" }}>{Number(ts.total_hours).toFixed(2)}h</td>
                      <td style={{ padding: "12px 14px", color: "#a3a3a3", whiteSpace: "nowrap" }}>{Number(ts.travel_time_minutes).toFixed(0)}m</td>
                      <td style={{ padding: "12px 14px", color: "#a3a3a3", whiteSpace: "nowrap" }}>${Number(ts.hourly_rate).toFixed(2)}</td>
                      <td style={{ padding: "12px 14px", color: "#22c55e", fontWeight: 600, whiteSpace: "nowrap" }}>${Number(ts.labour_cost).toLocaleString("en-AU", { minimumFractionDigits: 2 })}</td>
                      <td style={{ padding: "12px 14px", color: "#a3a3a3", whiteSpace: "nowrap" }}>{Number(ts.quoted_hours).toFixed(2)}h</td>
                      <td style={{ padding: "12px 14px", whiteSpace: "nowrap" }}>
                        <span style={{ color: getVarianceColor(variance), fontWeight: 600 }}>
                          {variance > 0 ? "+" : ""}{variance.toFixed(2)}h
                        </span>
                      </td>
                      <td style={{ padding: "12px 14px", color: MUTED, maxWidth: 160, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>{ts.notes || "—"}</td>
                      <td style={{ padding: "12px 14px" }}>
                        <button
                          onClick={() => handleDelete(ts.entry_id)}
                          disabled={deleting === ts.entry_id}
                          style={{ background: "transparent", border: `1px solid #3a1a1a`, borderRadius: 6, color: deleting === ts.entry_id ? MUTED : "#ef4444", padding: "5px 10px", cursor: deleting === ts.entry_id ? "not-allowed" : "pointer", fontSize: 12, whiteSpace: "nowrap" }}
                        >
                          {deleting === ts.entry_id ? "…" : "Delete"}
                        </button>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
          <div style={{ padding: "12px 18px", borderTop: `1px solid ${BORDER}`, color: MUTED, fontSize: 12 }}>
            Showing {filteredTimesheets.length} of {timesheets.length} entries
          </div>
        </div>
      )}

      {/* Add Entry Modal */}
      {showModal && (
        <div
          style={{ position: "fixed", inset: 0, background: "rgba(0,0,0,0.85)", zIndex: 1000, display: "flex", alignItems: "center", justifyContent: "center", padding: 20 }}
          onClick={(e) => { if (e.target === e.currentTarget) closeModal(); }}
        >
          <div style={{ background: CARD, border: `1px solid ${BORDER}`, borderRadius: 14, width: "100%", maxWidth: 680, maxHeight: "90vh", overflowY: "auto", padding: 28 }}>
            <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", marginBottom: 24 }}>
              <div>
                <h2 style={{ margin: 0, fontSize: 18, fontWeight: 700 }}>Log Timesheet Entry</h2>
                <p style={{ color: MUTED, fontSize: 13, margin: "4px 0 0" }}>Record technician hours against a job</p>
              </div>
              <button onClick={closeModal} style={{ background: "transparent", border: `1px solid ${BORDER}`, borderRadius: 8, color: MUTED, width: 34, height: 34, cursor: "pointer", fontSize: 18, display: "flex", alignItems: "center", justifyContent: "center" }}>×</button>
            </div>

            {formError && (
              <div style={{ background: "#1a0a0a", border: "1px solid #3a1a1a", borderRadius: 8, padding: "10px 14px", marginBottom: 18, color: "#ef4444", fontSize: 13 }}>
                {formError}
              </div>
            )}

            <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 14 }}>
              {/* Entry ID */}
              <div style={{ gridColumn: "1 / -1" }}>
                <label style={{ display: "block", color: MUTED, fontSize: 12, marginBottom: 5, textTransform: "uppercase", letterSpacing: "0.5px" }}>Entry ID</label>
                <input
                  value={form.entry_id}
                  onChange={(e) => handleFormChange("entry_id", e.target.value)}
                  style={{ width: "100%", background: BG, border: `1px solid ${BORDER}`, borderRadius: 8, padding: "9px 12px", color: MUTED, fontSize: 14, outline: "none", boxSizing: "border-box" }}
                  readOnly
                />
              </div>

              {/* Job ID */}
              <div>
                <label style={{ display: "block", color: MUTED, fontSize: 12, marginBottom: 5, textTransform: "uppercase", letterSpacing: "0.5px" }}>Job ID <span style={{ color: ACCENT }}>*</span></label>
                <input
                  value={form.job_id}
                  onChange={(e) => handleFormChange("job_id", e.target.value)}
                  placeholder="e.g. JOB-0042"
                  style={{ width: "100%", background: BG, border: `1px solid ${BORDER}`, borderRadius: 8, padding: "9px 12px", color: "#fff", fontSize: 14, outline: "none", boxSizing: "border-box" }}
                />
              </div>

              {/* Technician ID */}
              <div>
                <label style={{ display: "block", color: MUTED, fontSize: 12, marginBottom: 5, textTransform: "uppercase", letterSpacing: "0.5px" }}>Technician ID <span style={{ color: ACCENT }}>*</span></label>
                <input
                  value={form.technician_id}
                  onChange={(e) => handleFormChange("technician_id", e.target.value)}
                  placeholder="e.g. TECH-001 or name"
                  style={{ width: "100%", background: BG, border: `1px solid ${BORDER}`, borderRadius: 8, padding: "9px 12px", color: "#fff", fontSize: 14, outline: "none", boxSizing: "border-box" }}
                />
              </div>

              {/* Date */}
              <div>
                <label style={{ display: "block", color: MUTED, fontSize: 12, marginBottom: 5, textTransform: "uppercase", letterSpacing: "0.5px" }}>Date <span style={{ color: ACCENT }}>*</span></label>
                <input
                  type="date"
                  value={form.date}
                  onChange={(e) => handleFormChange("date", e.target.value)}
                  style={{ width: "100%", background: BG, border: `1px solid ${BORDER}`, borderRadius: 8, padding: "9px 12px", color: "#fff", fontSize: 14, outline: "none", boxSizing: "border-box", colorScheme: "dark" }}
                />
              </div>

              {/* Travel Time */}
              <div>
                <label style={{ display: "block", color: MUTED, fontSize: 12, marginBottom: 5, textTransform: "uppercase", letterSpacing: "0.5px" }}>Travel Time (minutes)</label>
                <input
                  type="number"
                  value={form.travel_time_minutes}
                  onChange={(e) => handleFormChange("travel_time_minutes", e.target.value)}
                  placeholder="0"
                  min="0"
                  style={{ width: "100%", background: BG, border: `1px solid ${BORDER}`, borderRadius: 8, padding: "9px 12px", color: "#fff", fontSize: 14, outline: "none", boxSizing: "border-box" }}
                />
              </div>

              {/* Clock In */}
              <div>
                <label style={{ display: "block", color: MUTED, fontSize: 12, marginBottom: 5, textTransform: "uppercase", letterSpacing: "0.5px" }}>Clock In <span style={{ color: ACCENT }}>*</span></label>
                <input
                  type="datetime-local"
                  value={form.clock_in}
                  onChange={(e) => handleFormChange("clock_in", e.target.value)}
                  style={{ width: "100%", background: BG, border: `1px solid ${BORDER}`, borderRadius: 8, padding: "9px 12px", color: "#fff", fontSize: 14, outline: "none", boxSizing: "border-box", colorScheme: "dark" }}
                />
              </div>

              {/* Clock Out */}
              <div>
                <label style={{ display: "block", color: MUTED, fontSize: 12, marginBottom: 5, textTransform: "uppercase", letterSpacing: "0.5px" }}>Clock Out <span style={{ color: ACCENT }}>*</span></label>
                <input
                  type="datetime-local"
                  value={form.clock_out}
                  onChange={(e) => handleFormChange("clock_out", e.target.value)}
                  style={{ width: "100%", background: BG, border: `1px solid ${BORDER}`, borderRadius: 8, padding: "9px 12px", color: "#fff", fontSize: 14, outline: "none", boxSizing: "border-box", colorScheme: "dark" }}
                />
              </div>

              {/* Total Hours (auto-calculated) */}
              <div>
                <label style={{ display: "block", color: MUTED, fontSize: 12, marginBottom: 5, textTransform: "uppercase", letterSpacing: "0.5px" }}>Total Hours <span style={{ color: MUTED, fontWeight: 400 }}>(auto)</span></label>
                <input
                  type="number"
                  value={form.total_hours}
                  onChange={(e) => handleFormChange("total_hours", e.target.value)}
                  placeholder="0.00"
                  min="0"
                  step="0.01"
                  style={{ width: "100%", background: "#0d1117", border: `1px solid ${ACCENT}33`, borderRadius: 8, padding: "9px 12px", color: ACCENT, fontSize: 14, fontWeight: 600, outline: "none", boxSizing: "border-box" }}
                />
              </div>

              {/* Hourly Rate */}
              <div>
                <label style={{ display: "block", color: MUTED, fontSize: 12, marginBottom: 5, textTransform: "uppercase", letterSpacing: "0.5px" }}>Hourly Rate ($)</label>
                <input
                  type="number"
                  value={form.hourly_rate}
                  onChange={(e) => handleFormChange("hourly_rate", e.target.value)}
                  placeholder="0.00"
                  min="0"
                  step="0.01"
                  style={{ width: "100%", background: BG, border: `1px solid ${BORDER}`, borderRadius: 8, padding: "9px 12px", color: "#fff", fontSize: 14, outline: "none", boxSizing: "border-box" }}
                />
              </div>

              {/* Labour Cost (auto-calculated) */}
              <div>
                <label style={{ display: "block", color: MUTED, fontSize: 12, marginBottom: 5, textTransform: "uppercase", letterSpacing: "0.5px" }}>Labour Cost ($) <span style={{ color: MUTED, fontWeight: 400 }}>(auto)</span></label>
                <input
                  type="number"
                  value={form.labour_cost}
                  onChange={(e) => handleFormChange("labour_cost", e.target.value)}
                  placeholder="0.00"
                  min="0"
                  step="0.01"
                  style={{ width: "100%", background: "#0a140a", border: "1px solid #1a3a1a", borderRadius: 8, padding: "9px 12px", color: "#22c55e", fontSize: 14, fontWeight: 600, outline: "none", boxSizing: "border-box" }}
                />
              </div>

              {/* Quoted Hours */}
              <div>
                <label style={{ display: "block", color: MUTED, fontSize: 12, marginBottom: 5, textTransform: "uppercase", letterSpacing: "0.5px" }}>Quoted Hours</label>
                <input
                  type="number"
                  value={form.quoted_hours}
                  onChange={(e) => handleFormChange("quoted_hours", e.target.value)}
                  placeholder="0.00"
                  min="0"
                  step="0.01"
                  style={{ width: "100%", background: BG, border: `1px solid ${BORDER}`, borderRadius: 8, padding: "9px 12px", color: "#fff", fontSize: 14, outline: "none", boxSizing: "border-box" }}
                />
              </div>

              {/* Variance Hours (auto-calculated) */}
              <div>
                <label style={{ display: "block", color: MUTED, fontSize: 12, marginBottom: 5, textTransform: "uppercase", letterSpacing: "0.5px" }}>Variance Hours <span style={{ color: MUTED, fontWeight: 400 }}>(auto)</span></label>
                <input
                  type="number"
                  value={form.variance_hours}
                  onChange={(e) => handleFormChange("variance_hours", e.target.value)}
                  placeholder="0.00"
                  step="0.01"
                  style={{
                    width: "100%",
                    background: parseFloat(form.variance_hours) > 0 ? "#1a0a0a" : parseFloat(form.variance_hours) < 0 ? "#0a140a" : BG,
                    border: `1px solid ${parseFloat(form.variance_hours) > 0 ? "#3a1a1a" : parseFloat(form.variance_hours) < 0 ? "#1a3a1a" : BORDER}`,
                    borderRadius: 8,
                    padding: "9px 12px",
                    color: getVarianceColor(parseFloat(form.variance_hours) || 0),
                    fontSize: 14,
                    fontWeight: 600,
                    outline: "none",
                    boxSizing: "border-box",
                  }}
                />
              </div>

              {/* Notes */}
              <div style={{ gridColumn: "1 / -1" }}>
                <label style={{ display: "block", color: MUTED, fontSize: 12, marginBottom: 5, textTransform: "uppercase", letterSpacing: "0.5px" }}>Notes</label>
                <textarea
                  value={form.notes}
                  onChange={(e) => handleFormChange("notes", e.target.value)}
                  placeholder="Any additional context about this time entry…"
                  rows={3}
                  style={{ width: "100%", background: BG, border: `1px solid ${BORDER}`, borderRadius: 8, padding: "9px 12px", color: "#fff", fontSize: 14, outline: "none", boxSizing: "border-box", resize: "vertical", fontFamily: "inherit" }}
                />
              </div>
            </div>

            {/* Variance Banner */}
            {form.variance_hours && parseFloat(form.variance_hours) !== 0 && (
              <div style={{
                marginTop: 16,
                background: parseFloat(form.variance_hours) > 0 ? "#1a0808" : "#081a08",
                border: `1px solid ${parseFloat(form.variance_hours) > 0 ? "#3a1515" : "#153a15"}`,
                borderRadius: 8,
                padding: "10px 14px",
                display: "flex",
                alignItems: "center",
                gap: 10,
              }}>
                <svg width="15" height="15" fill="none" stroke={parseFloat(form.variance_hours) > 0 ? "#ef4444" : "#22c55e"} strokeWidth="2" viewBox="0 0 24 24">
                  {parseFloat(form.variance_hours) > 0
                    ? <><circle cx="12" cy="12" r="10" /><line x1="12" y1="8" x2="12" y2="12" /><line x1="12" y1="16" x2="12.01" y2="16" /></>
                    : <><polyline points="20 6 9 17 4 12" /></>
                  }
                </svg>
                <p style={{ margin: 0, fontSize: 13, color: parseFloat(form.variance_hours) > 0 ? "#ef4444" : "#22c55e" }}>
                  {parseFloat(form.variance_hours) > 0
                    ? `This job ran ${Math.abs(parseFloat(form.variance_hours)).toFixed(2)}h over quote — review pricing for similar jobs.`
                    : `This job came in ${Math.abs(parseFloat(form.variance_hours)).toFixed(2)}h under quote — great efficiency!`
                  }
                </p>
              </div>
            )}

            <div style={{ display: "flex", gap: 10, marginTop: 24, justifyContent: "flex-end" }}>
              <button
                onClick={closeModal}
                style={{ padding: "10px 20px", background: "transparent", border: `1px solid ${BORDER}`, borderRadius: 8, color: "#fff", fontSize: 14, cursor: "pointer" }}
              >
                Cancel
              </button>
              <button
                onClick={handleSubmit}
                disabled={submitting}
                style={{ padding: "10px 24px", background: submitting ? MUTED : ACCENT, border: "none", borderRadius: 8, color: "#fff", fontSize: 14, fontWeight: 600, cursor: submitting ? "not-allowed" : "pointer", display: "flex", alignItems: "center", gap: 8 }}
              >
                {submitting ? (
                  <>
                    <div style={{ width: 14, height: 14, border: "2px solid rgba(255,255,255,0.3)", borderTop: "2px solid #fff", borderRadius: "50%", animation: "spin 0.8s linear infinite" }} />
                    Saving…
                  </>
                ) : "Save Entry"}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}