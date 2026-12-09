"use client";

import { useEffect, useState, useCallback } from "react";
import { useRouter } from "next/navigation";
import { supabase } from "@/lib/supabase";

const PIPELINE_STAGES = [
  "New Inquiry",
  "Site Visit Needed",
  "Quote In Progress",
  "Quote Sent",
  "Deposit Pending",
  "Scheduled",
  "On Site",
  "Variation Approval",
  "Awaiting Sign-Off",
  "Invoice Sent",
  "Overdue Payment",
  "Complete",
];

const STATUS_COLORS: Record<string, string> = {
  "New Inquiry": "#6366f1",
  "Site Visit Needed": "#8b5cf6",
  "Quote In Progress": "#f59e0b",
  "Quote Sent": "#0EA5E9",
  "Deposit Pending": "#f97316",
  Scheduled: "#10b981",
  "On Site": "#22c55e",
  "Variation Approval": "#eab308",
  "Awaiting Sign-Off": "#14b8a6",
  "Invoice Sent": "#3b82f6",
  "Overdue Payment": "#ef4444",
  Complete: "#555",
};

const DAYS = ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"];

function getWeekDates(offsetWeeks: number): Date[] {
  const now = new Date();
  const day = now.getDay();
  const mondayOffset = day === 0 ? -6 : 1 - day;
  const monday = new Date(now);
  monday.setDate(now.getDate() + mondayOffset + offsetWeeks * 7);
  monday.setHours(0, 0, 0, 0);
  return Array.from({ length: 7 }, (_, i) => {
    const d = new Date(monday);
    d.setDate(monday.getDate() + i);
    return d;
  });
}

function toDateStr(d: Date) {
  return d.toISOString().split("T")[0];
}

const emptyForm = {
  title: "",
  customer_id: "",
  customer_name: "",
  scheduled_date: "",
  scheduled_time: "",
  service_type: "",
  price: "",
  status: "Scheduled",
  notes: "",
  technician_id: "",
};

export default function SchedulePage() {
  const router = useRouter();
  const [tenantId, setTenantId] = useState<string | null>(null);
  const [brandName, setBrandName] = useState("");
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [weekOffset, setWeekOffset] = useState(0);
  const [weekDates, setWeekDates] = useState<Date[]>([]);
  const [jobs, setJobs] = useState<any[]>([]);
  const [customers, setCustomers] = useState<any[]>([]);

  // Modal state
  const [showModal, setShowModal] = useState(false);
  const [editingJob, setEditingJob] = useState<any | null>(null);
  const [selectedDate, setSelectedDate] = useState<string>("");
  const [form, setForm] = useState({ ...emptyForm });
  const [saving, setSaving] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);

  // Invoice creation modal
  const [showInvoicePrompt, setShowInvoicePrompt] = useState(false);
  const [completedJob, setCompletedJob] = useState<any | null>(null);

  const fetchData = useCallback(async (tid: string, dates: Date[]) => {
    setLoading(true);
    setError(null);
    try {
      const start = toDateStr(dates[0]);
      const end = toDateStr(dates[6]);
      const { data: jobsData, error: jobsErr } = await supabase
        .from("jobs")
        .select("id, title, scheduled_date, scheduled_time, status, service_type, price, customer_id, technician_id, customers(full_name, phone)")
        .eq("tenant_id", tid)
        .gte("scheduled_date", start)
        .lte("scheduled_date", end)
        .order("scheduled_time", { ascending: true });
      if (jobsErr) throw jobsErr;
      setJobs(jobsData || []);

      const { data: custs } = await supabase
        .from("customers")
        .select("id, full_name, phone")
        .eq("tenant_id", tid)
        .order("full_name");
      setCustomers(custs || []);
    } catch (err: any) {
      setError(err.message || "Failed to load schedule.");
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    supabase.auth.getUser().then(({ data }) => {
      if (!data?.user) { router.push("/login"); return; }
      const tid = data.user.user_metadata?.tenant_id || data.user.id;
      setTenantId(tid);
      supabase
        .from("tenant_settings")
        .select("dashboard_config")
        .eq("tenant_id", tid)
        .single()
        .then(({ data: s }) => {
          if (s?.dashboard_config?.brandName) setBrandName(s.dashboard_config.brandName);
        });
    });
  }, [router]);

  useEffect(() => {
    const dates = getWeekDates(weekOffset);
    setWeekDates(dates);
    if (tenantId) fetchData(tenantId, dates);
  }, [weekOffset, tenantId, fetchData]);

  const openCreateModal = (date: string) => {
    setEditingJob(null);
    setForm({ ...emptyForm, scheduled_date: date });
    setSelectedDate(date);
    setFormError(null);
    setShowModal(true);
  };

  const openEditModal = (job: any) => {
    setEditingJob(job);
    setForm({
      title: job.title || "",
      customer_id: job.customer_id || "",
      customer_name: job.customers?.full_name || "",
      scheduled_date: job.scheduled_date || "",
      scheduled_time: job.scheduled_time || "",
      service_type: job.service_type || "",
      price: job.price?.toString() || "",
      status: job.status || "Scheduled",
      notes: job.notes || "",
      technician_id: job.technician_id || "",
    });
    setFormError(null);
    setShowModal(true);
  };

  const handleSave = async () => {
    if (!tenantId) return;
    setFormError(null);
    if (!form.title.trim()) { setFormError("Job title is required."); return; }
    if (!form.scheduled_date) { setFormError("Scheduled date is required."); return; }
    setSaving(true);
    try {
      const payload: any = {
        tenant_id: tenantId,
        title: form.title.trim(),
        customer_id: form.customer_id || null,
        scheduled_date: form.scheduled_date,
        scheduled_time: form.scheduled_time || null,
        service_type: form.service_type || null,
        price: form.price ? parseFloat(form.price) : null,
        status: form.status,
        notes: form.notes || null,
        technician_id: form.technician_id || null,
        updated_at: new Date().toISOString(),
      };
      const prevStatus = editingJob?.status;
      if (editingJob) {
        const { error: upErr } = await supabase
          .from("jobs")
          .update(payload)
          .eq("id", editingJob.id)
          .eq("tenant_id", tenantId);
        if (upErr) throw upErr;

        // Auto-create draft invoice on Complete
        if (form.status === "Complete" && prevStatus !== "Complete") {
          setCompletedJob({ ...editingJob, ...payload });
          setShowInvoicePrompt(true);
        }
      } else {
        const { error: insErr } = await supabase
          .from("jobs")
          .insert({ ...payload, created_at: new Date().toISOString() });
        if (insErr) throw insErr;
      }
      setShowModal(false);
      fetchData(tenantId, weekDates);
    } catch (err: any) {
      setFormError(err.message || "Failed to save job.");
    } finally {
      setSaving(false);
    }
  };

  const handleDeleteJob = async () => {
    if (!tenantId || !editingJob) return;
    if (!confirm("Delete this job? This cannot be undone.")) return;
    setSaving(true);
    try {
      const { error: delErr } = await supabase
        .from("jobs")
        .delete()
        .eq("id", editingJob.id)
        .eq("tenant_id", tenantId);
      if (delErr) throw delErr;
      setShowModal(false);
      fetchData(tenantId, weekDates);
    } catch (err: any) {
      setFormError(err.message || "Failed to delete job.");
    } finally {
      setSaving(false);
    }
  };

  const handleCreateInvoice = async () => {
    if (!tenantId || !completedJob) return;
    try {
      await supabase.from("invoices").insert({
        tenant_id: tenantId,
        job_id: completedJob.id,
        customer_id: completedJob.customer_id,
        status: "draft",
        total_amount: completedJob.price || 0,
        line_items: [
          {
            description: completedJob.title,
            qty: 1,
            unit_price: completedJob.price || 0,
          },
        ],
        created_at: new Date().toISOString(),
        updated_at: new Date().toISOString(),
      });
      setShowInvoicePrompt(false);
      router.push("/dashboard/plumb/invoices");
    } catch {
      setShowInvoicePrompt(false);
    }
  };

  const jobsByDate: Record<string, any[]> = {};
  weekDates.forEach((d) => { jobsByDate[toDateStr(d)] = []; });
  jobs.forEach((j) => { if (jobsByDate[j.scheduled_date]) jobsByDate[j.scheduled_date].push(j); });

  const weekLabel = weekDates.length
    ? `${weekDates[0].toLocaleDateString("en-AU", { day: "numeric", month: "short" })} – ${weekDates[6].toLocaleDateString("en-AU", { day: "numeric", month: "short", year: "numeric" })}`
    : "";

  if (loading && !weekDates.length) {
    return (
      <div style={{ minHeight: "100vh", background: "#030303", display: "flex", alignItems: "center", justifyContent: "center", flexDirection: "column", gap: 16 }}>
        <div style={{ width: 48, height: 48, border: "3px solid #111", borderTop: "3px solid #0EA5E9", borderRadius: "50%", animation: "spin 0.8s linear infinite" }} />
        <style>{`@keyframes spin{to{transform:rotate(360deg)}}`}</style>
        <p style={{ color: "#555", fontSize: 14 }}>Loading schedule…</p>
      </div>
    );
  }

  if (error) {
    return (
      <div style={{ minHeight: "100vh", background: "#030303", display: "flex", alignItems: "center", justifyContent: "center", flexDirection: "column", gap: 16 }}>
        <span style={{ fontSize: 48 }}>⚠️</span>
        <p style={{ color: "#ef4444", fontSize: 16, fontWeight: 600 }}>Something went wrong</p>
        <p style={{ color: "#555", fontSize: 13 }}>{error}</p>
        <button onClick={() => tenantId && fetchData(tenantId, weekDates)} style={{ padding: "10px 24px", background: "#0EA5E9", color: "#fff", border: "none", borderRadius: 8, cursor: "pointer", fontSize: 14, fontWeight: 600 }}>Retry</button>
      </div>
    );
  }

  return (
    <div style={{ minHeight: "100vh", background: "#030303", color: "#e5e5e5", fontFamily: "-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,sans-serif", padding: "32px 24px", maxWidth: 1400, margin: "0 auto" }}>
      {/* Header */}
      <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: 28, flexWrap: "wrap", gap: 12 }}>
        <div>
          <h1 style={{ fontSize: 24, fontWeight: 700, color: "#fff", margin: 0 }}>Schedule</h1>
          {brandName && <p style={{ color: "#555", fontSize: 13, marginTop: 4 }}>{brandName}</p>}
        </div>
        <div style={{ display: "flex", alignItems: "center", gap: 12 }}>
          <button onClick={() => router.push("/dashboard/plumb")} style={{ padding: "8px 16px", background: "#0a0a0a", color: "#aaa", border: "1px solid #111", borderRadius: 8, cursor: "pointer", fontSize: 13 }}>← Dashboard</button>
          <button
            onClick={() => openCreateModal(toDateStr(new Date()))}
            style={{ padding: "9px 18px", background: "#0EA5E9", color: "#fff", border: "none", borderRadius: 8, cursor: "pointer", fontSize: 13, fontWeight: 600 }}
          >
            + New Job
          </button>
        </div>
      </div>

      {/* Week Navigation */}
      <div style={{ display: "flex", alignItems: "center", justifyContent: "center", flexWrap: "wrap", gap: 12, marginBottom: 24 }}>
        <button onClick={() => setWeekOffset((w) => w - 1)} style={{ width: 36, height: 36, borderRadius: 8, background: "#0a0a0a", border: "1px solid #111", color: "#e5e5e5", cursor: "pointer", fontSize: 18, display: "flex", alignItems: "center", justifyContent: "center" }}>‹</button>
        <span style={{ color: "#fff", fontWeight: 600, fontSize: 15, minWidth: 0, textAlign: "center" }}>{weekLabel}</span>
        <button onClick={() => setWeekOffset((w) => w + 1)} style={{ width: 36, height: 36, borderRadius: 8, background: "#0a0a0a", border: "1px solid #111", color: "#e5e5e5", cursor: "pointer", fontSize: 18, display: "flex", alignItems: "center", justifyContent: "center" }}>›</button>
        <button onClick={() => setWeekOffset(0)} style={{ padding: "6px 12px", background: "#0a0a0a", border: "1px solid #111", color: "#555", borderRadius: 6, cursor: "pointer", fontSize: 12 }}>Today</button>
      </div>

      {/* 7-day grid */}
      <div style={{ overflowX: "auto", WebkitOverflowScrolling: "touch" }}>
      <div style={{ display: "grid", gridTemplateColumns: "repeat(7, 1fr)", gap: 10, minWidth: 900 }}>
        {weekDates.map((date, idx) => {
          const dateStr = toDateStr(date);
          const isToday = dateStr === toDateStr(new Date());
          const dayJobs = jobsByDate[dateStr] || [];
          return (
            <div key={dateStr} style={{ background: "#0a0a0a", border: `1px solid ${isToday ? "#0EA5E9" : "#111"}`, borderRadius: 12, minHeight: 220, display: "flex", flexDirection: "column" }}>
              {/* Day header */}
              <div
                style={{ padding: "10px 12px", borderBottom: "1px solid #111", display: "flex", justifyContent: "space-between", alignItems: "center", background: isToday ? "rgba(14,165,233,0.08)" : "transparent", borderRadius: "12px 12px 0 0" }}
              >
                <span style={{ color: isToday ? "#0EA5E9" : "#aaa", fontSize: 12, fontWeight: 700 }}>{DAYS[idx]}</span>
                <span style={{ color: isToday ? "#0EA5E9" : "#555", fontSize: 13, fontWeight: isToday ? 700 : 400 }}>{date.getDate()}</span>
              </div>

              {/* Jobs */}
              <div style={{ padding: 8, flex: 1, display: "flex", flexDirection: "column", gap: 6 }}>
                {dayJobs.length === 0 && (
                  <button
                    onClick={() => openCreateModal(dateStr)}
                    style={{ border: "1px dashed #1a1a1a", borderRadius: 8, padding: "8px", background: "transparent", color: "#333", cursor: "pointer", fontSize: 12, width: "100%", marginTop: 4 }}
                  >
                    + Add
                  </button>
                )}
                {dayJobs.map((job) => (
                  <div
                    key={job.id}
                    onClick={() => openEditModal(job)}
                    style={{ background: "#111", border: `1px solid ${STATUS_COLORS[job.status] || "#222"}33`, borderLeft: `3px solid ${STATUS_COLORS[job.status] || "#555"}`, borderRadius: 7, padding: "8px 10px", cursor: "pointer", transition: "background 0.15s" }}
                    onMouseEnter={(e) => (e.currentTarget.style.background = "#1a1a1a")}
                    onMouseLeave={(e) => (e.currentTarget.style.background = "#111")}
                  >
                    <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: 4 }}>
                      <span style={{ color: "#e5e5e5", fontSize: 12, fontWeight: 600, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap", flex: 1 }}>{job.title}</span>
                      <span style={{ width: 8, height: 8, borderRadius: "50%", background: STATUS_COLORS[job.status] || "#555", flexShrink: 0 }} />
                    </div>
                    <p style={{ color: "#555", fontSize: 11, margin: "3px 0 0" }}>{job.customers?.full_name || "—"}</p>
                    {job.scheduled_time && <p style={{ color: "#444", fontSize: 11, margin: "2px 0 0" }}>⏰ {job.scheduled_time}</p>}
                    {job.price && <p style={{ color: "#22c55e", fontSize: 11, margin: "2px 0 0" }}>${parseFloat(job.price).toLocaleString()}</p>}
                    <p style={{ color: STATUS_COLORS[job.status] || "#555", fontSize: 10, margin: "4px 0 0", fontWeight: 600 }}>{job.status}</p>
                  </div>
                ))}
                {dayJobs.length > 0 && (
                  <button
                    onClick={() => openCreateModal(dateStr)}
                    style={{ border: "1px dashed #1a1a1a", borderRadius: 8, padding: "6px", background: "transparent", color: "#333", cursor: "pointer", fontSize: 11, width: "100%" }}
                  >
                    + Add
                  </button>
                )}
              </div>
            </div>
          );
        })}
      </div>
      </div>

      {/* Legend */}
      <div style={{ marginTop: 24, display: "flex", flexWrap: "wrap", gap: 10 }}>
        {PIPELINE_STAGES.map((s) => (
          <div key={s} style={{ display: "flex", alignItems: "center", gap: 5 }}>
            <span style={{ width: 8, height: 8, borderRadius: "50%", background: STATUS_COLORS[s], flexShrink: 0 }} />
            <span style={{ color: "#444", fontSize: 11 }}>{s}</span>
          </div>
        ))}
      </div>

      {/* Invoice prompt modal */}
      {showInvoicePrompt && completedJob && (
        <div style={{ position: "fixed", inset: 0, background: "rgba(0,0,0,0.8)", display: "flex", alignItems: "center", justifyContent: "center", zIndex: 100 }}>
          <div style={{ background: "#0a0a0a", border: "1px solid #111", borderRadius: 16, padding: 32, maxWidth: 420, width: "90%", textAlign: "center" }}>
            <p style={{ fontSize: 36, margin: "0 0 12px" }}>🎉</p>
            <h2 style={{ color: "#fff", fontSize: 18, fontWeight: 700, margin: "0 0 8px" }}>Job Marked Complete!</h2>
            <p style={{ color: "#555", fontSize: 14, margin: "0 0 24px" }}>Would you like to create a draft invoice for <strong style={{ color: "#e5e5e5" }}>{completedJob.title}</strong>?</p>
            <div style={{ display: "flex", gap: 10, justifyContent: "center" }}>
              <button onClick={() => setShowInvoicePrompt(false)} style={{ padding: "10px 20px", background: "#111", color: "#aaa", border: "1px solid #222", borderRadius: 8, cursor: "pointer", fontSize: 13 }}>Skip</button>
              <button onClick={handleCreateInvoice} style={{ padding: "10px 20px", background: "#0EA5E9", color: "#fff", border: "none", borderRadius: 8, cursor: "pointer", fontSize: 13, fontWeight: 600 }}>Create Draft Invoice</button>
            </div>
          </div>
        </div>
      )}

      {/* Create/Edit Modal */}
      {showModal && (
        <div style={{ position: "fixed", inset: 0, background: "rgba(0,0,0,0.85)", display: "flex", alignItems: "center", justifyContent: "center", zIndex: 100, padding: 20 }}>
          <div style={{ background: "#0a0a0a", border: "1px solid #111", borderRadius: 16, padding: 28, width: "100%", maxWidth: 540, maxHeight: "90vh", overflowY: "auto" }}>
            <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: 24 }}>
              <h2 style={{ color: "#fff", fontSize: 18, fontWeight: 700, margin: 0 }}>
                {editingJob ? "Edit Job" : "Create Job"}
              </h2>
              <button onClick={() => setShowModal(false)} style={{ background: "none", border: "none", color: "#555", cursor: "pointer", fontSize: 20, lineHeight: 1 }}>✕</button>
            </div>

            {formError && (
              <div style={{ background: "rgba(239,68,68,0.1)", border: "1px solid rgba(239,68,68,0.3)", borderRadius: 8, padding: "10px 14px", marginBottom: 16 }}>
                <p style={{ color: "#ef4444", fontSize: 13, margin: 0 }}>{formError}</p>
              </div>
            )}

            <div style={{ display: "flex", flexDirection: "column", gap: 14 }}>
              {/* Title */}
              <div>
                <label style={{ color: "#555", fontSize: 12, display: "block", marginBottom: 6 }}>Job Title *</label>
                <input value={form.title} onChange={(e) => setForm((f) => ({ ...f, title: e.target.value }))} placeholder="e.g. Hot water system replacement" style={{ width: "100%", background: "#111", border: "1px solid #222", borderRadius: 8, padding: "10px 12px", color: "#fff", fontSize: 14, outline: "none", boxSizing: "border-box" }} />
              </div>

              {/* Customer */}
              <div>
                <label style={{ color: "#555", fontSize: 12, display: "block", marginBottom: 6 }}>Customer</label>
                <select value={form.customer_id} onChange={(e) => setForm((f) => ({ ...f, customer_id: e.target.value }))} style={{ width: "100%", background: "#111", border: "1px solid #222", borderRadius: 8, padding: "10px 12px", color: form.customer_id ? "#fff" : "#555", fontSize: 14, outline: "none", boxSizing: "border-box" }}>
                  <option value="">Select customer…</option>
                  {customers.map((c) => <option key={c.id} value={c.id}>{c.full_name}</option>)}
                </select>
              </div>

              {/* Date + Time */}
              <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 12 }}>
                <div>
                  <label style={{ color: "#555", fontSize: 12, display: "block", marginBottom: 6 }}>Date *</label>
                  <input type="date" value={form.scheduled_date} onChange={(e) => setForm((f) => ({ ...f, scheduled_date: e.target.value }))} style={{ width: "100%", background: "#111", border: "1px solid #222", borderRadius: 8, padding: "10px 12px", color: "#fff", fontSize: 14, outline: "none", boxSizing: "border-box" }} />
                </div>
                <div>
                  <label style={{ color: "#555", fontSize: 12, display: "block", marginBottom: 6 }}>Time</label>
                  <input type="time" value={form.scheduled_time} onChange={(e) => setForm((f) => ({ ...f, scheduled_time: e.target.value }))} style={{ width: "100%", background: "#111", border: "1px solid #222", borderRadius: 8, padding: "10px 12px", color: "#fff", fontSize: 14, outline: "none", boxSizing: "border-box" }} />
                </div>
              </div>

              {/* Service type + Price */}
              <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 12 }}>
                <div>
                  <label style={{ color: "#555", fontSize: 12, display: "block", marginBottom: 6 }}>Service Type</label>
                  <input value={form.service_type} onChange={(e) => setForm((f) => ({ ...f, service_type: e.target.value }))} placeholder="e.g. Hot water" style={{ width: "100%", background: "#111", border: "1px solid #222", borderRadius: 8, padding: "10px 12px", color: "#fff", fontSize: 14, outline: "none", boxSizing: "border-box" }} />
                </div>
                <div>
                  <label style={{ color: "#555", fontSize: 12, display: "block", marginBottom: 6 }}>Price ($)</label>
                  <input type="number" value={form.price} onChange={(e) => setForm((f) => ({ ...f, price: e.target.value }))} placeholder="0.00" style={{ width: "100%", background: "#111", border: "1px solid #222", borderRadius: 8, padding: "10px 12px", color: "#fff", fontSize: 14, outline: "none", boxSizing: "border-box" }} />
                </div>
              </div>

              {/* Status */}
              <div>
                <label style={{ color: "#555", fontSize: 12, display: "block", marginBottom: 6 }}>Status</label>
                <select value={form.status} onChange={(e) => setForm((f) => ({ ...f, status: e.target.value }))} style={{ width: "100%", background: "#111", border: "1px solid #222", borderRadius: 8, padding: "10px 12px", color: "#fff", fontSize: 14, outline: "none", boxSizing: "border-box" }}>
                  {PIPELINE_STAGES.map((s) => <option key={s} value={s}>{s}</option>)}
                </select>
              </div>

              {/* Notes */}
              <div>
                <label style={{ color: "#555", fontSize: 12, display: "block", marginBottom: 6 }}>Notes</label>
                <textarea value={form.notes} onChange={(e) => setForm((f) => ({ ...f, notes: e.target.value }))} rows={3} placeholder="Any additional notes…" style={{ width: "100%", background: "#111", border: "1px solid #222", borderRadius: 8, padding: "10px 12px", color: "#fff", fontSize: 14, outline: "none", resize: "vertical", boxSizing: "border-box" }} />
              </div>
            </div>

            <div style={{ display: "flex", justifyContent: "space-between", marginTop: 24, gap: 10 }}>
              {editingJob ? (
                <button onClick={handleDeleteJob} disabled={saving} style={{ padding: "10px 18px", background: "rgba(239,68,68,0.1)", color: "#ef4444", border: "1px solid rgba(239,68,68,0.3)", borderRadius: 8, cursor: "pointer", fontSize: 13, fontWeight: 600 }}>Delete</button>
              ) : <div />}
              <div style={{ display: "flex", gap: 10 }}>
                <button onClick={() => setShowModal(false)} style={{ padding: "10px 18px", background: "#111", color: "#aaa", border: "1px solid #222", borderRadius: 8, cursor: "pointer", fontSize: 13 }}>Cancel</button>
                <button onClick={handleSave} disabled={saving} style={{ padding: "10px 22px", background: "#0EA5E9", color: "#fff", border: "none", borderRadius: 8, cursor: "pointer", fontSize: 13, fontWeight: 600, opacity: saving ? 0.6 : 1 }}>
                  {saving ? "Saving…" : editingJob ? "Save Changes" : "Create Job"}
                </button>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}