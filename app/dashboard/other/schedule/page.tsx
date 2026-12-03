"use client";

import { useEffect, useState, useCallback } from "react";
import { useRouter } from "next/navigation";
import { supabase } from "@/lib/supabase";

const PIPELINE_STAGES = [
  "New Inquiry",
  "Awaiting References",
  "Consultation Scheduled",
  "Quote Sent",
  "Deposit Paid",
  "Design In Review",
  "Design Approved",
  "Waiver Pending",
  "In Session",
  "Balance Due",
  "Healing Phase",
  "Complete",
];

const DAYS = ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"];

function getWeekDates(offset: number) {
  const now = new Date();
  const day = now.getDay();
  const diff = day === 0 ? -6 : 1 - day;
  const monday = new Date(now);
  monday.setDate(now.getDate() + diff + offset * 7);
  monday.setHours(0, 0, 0, 0);
  return Array.from({ length: 7 }, (_, i) => {
    const d = new Date(monday);
    d.setDate(monday.getDate() + i);
    return d;
  });
}

const statusColor = (status: string) => {
  const map: Record<string, string> = {
    "New Inquiry": "#3b82f6",
    "Awaiting References": "#8b5cf6",
    "Consultation Scheduled": "#06b6d4",
    "Quote Sent": "#f59e0b",
    "Deposit Paid": "#10b981",
    "Design In Review": "#f97316",
    "Design Approved": "#22c55e",
    "Waiver Pending": "#ef4444",
    "In Session": "#a855f7",
    "Balance Due": "#ef4444",
    "Healing Phase": "#14b8a6",
    "Complete": "#6b7280",
  };
  return map[status] || "#555";
};

const defaultForm = {
  customer_name: "",
  customer_id: "",
  scheduled_at: "",
  service: "",
  price: "",
  duration_hours: "",
  status: "New Inquiry",
  notes: "",
  deposit_paid: false,
  waiver_signed: false,
  healed_photo_submitted: false,
};

export default function SchedulePage() {
  const router = useRouter();
  const [tenantId, setTenantId] = useState<string | null>(null);
  const [brandName, setBrandName] = useState("");
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [weekOffset, setWeekOffset] = useState(0);
  const [weekDates, setWeekDates] = useState<Date[]>([]);
  const [appointments, setAppointments] = useState<any[]>([]);
  const [customers, setCustomers] = useState<any[]>([]);

  const [modalOpen, setModalOpen] = useState(false);
  const [editId, setEditId] = useState<string | null>(null);
  const [form, setForm] = useState({ ...defaultForm });
  const [slotDate, setSlotDate] = useState<Date | null>(null);
  const [saving, setSaving] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);

  const fetchAppointments = useCallback(async (tid: string, dates: Date[]) => {
    const start = dates[0].toISOString();
    const end = new Date(dates[6]);
    end.setHours(23, 59, 59, 999);
    const { data, error: err } = await supabase
      .from("appointments")
      .select("*")
      .eq("tenant_id", tid)
      .gte("scheduled_at", start)
      .lte("scheduled_at", end.toISOString())
      .order("scheduled_at", { ascending: true });
    if (err) throw err;
    setAppointments(data || []);
  }, []);

  const fetchCustomers = useCallback(async (tid: string) => {
    const { data } = await supabase
      .from("customers")
      .select("id, name, phone")
      .eq("tenant_id", tid)
      .order("name");
    setCustomers(data || []);
  }, []);

  useEffect(() => {
    const init = async () => {
      const { data: { user } } = await supabase.auth.getUser();
      if (!user) { router.push("/login"); return; }
      const { data: profile } = await supabase
        .from("profiles").select("tenant_id").eq("id", user.id).single();
      if (!profile?.tenant_id) { router.push("/login"); return; }
      setTenantId(profile.tenant_id);
      const { data: settings } = await supabase
        .from("tenant_settings").select("dashboard_config").eq("tenant_id", profile.tenant_id).single();
      setBrandName(settings?.dashboard_config?.brandName || "TATI");
      const dates = getWeekDates(0);
      setWeekDates(dates);
      try {
        await fetchAppointments(profile.tenant_id, dates);
        await fetchCustomers(profile.tenant_id);
      } catch (e: any) {
        setError(e.message);
      }
      setLoading(false);
    };
    init();
  }, [router, fetchAppointments, fetchCustomers]);

  useEffect(() => {
    if (!tenantId) return;
    const dates = getWeekDates(weekOffset);
    setWeekDates(dates);
    fetchAppointments(tenantId, dates).catch((e) => setError(e.message));
  }, [weekOffset, tenantId, fetchAppointments]);

  const openCreate = (date: Date) => {
    setEditId(null);
    const iso = new Date(date);
    iso.setHours(10, 0, 0, 0);
    setForm({ ...defaultForm, scheduled_at: iso.toISOString().slice(0, 16) });
    setSlotDate(date);
    setFormError(null);
    setModalOpen(true);
  };

  const openEdit = (apt: any) => {
    setEditId(apt.id);
    setForm({
      customer_name: apt.customer_name || "",
      customer_id: apt.customer_id || "",
      scheduled_at: apt.scheduled_at ? apt.scheduled_at.slice(0, 16) : "",
      service: apt.service || "",
      price: apt.price?.toString() || "",
      duration_hours: apt.duration_hours?.toString() || "",
      status: apt.status || "New Inquiry",
      notes: apt.notes || "",
      deposit_paid: apt.deposit_paid || false,
      waiver_signed: apt.waiver_signed || false,
      healed_photo_submitted: apt.healed_photo_submitted || false,
    });
    setSlotDate(null);
    setFormError(null);
    setModalOpen(true);
  };

  const createDraftInvoice = async (apt: any, tid: string) => {
    await supabase.from("invoices").insert({
      tenant_id: tid,
      customer_id: apt.customer_id,
      customer_name: apt.customer_name,
      appointment_id: apt.id,
      status: "Draft",
      line_items: [{ description: apt.service, qty: 1, unit_price: apt.price || 0 }],
      tax_percent: 0,
      total: apt.price || 0,
      created_at: new Date().toISOString(),
    });
  };

  const handleSave = async () => {
    if (!tenantId) return;
    if (!form.customer_name.trim() || !form.scheduled_at || !form.service.trim()) {
      setFormError("Customer name, date/time, and service are required.");
      return;
    }
    setSaving(true);
    setFormError(null);
    try {
      const payload = {
        tenant_id: tenantId,
        customer_name: form.customer_name,
        customer_id: form.customer_id || null,
        scheduled_at: new Date(form.scheduled_at).toISOString(),
        service: form.service,
        price: parseFloat(form.price) || 0,
        duration_hours: parseFloat(form.duration_hours) || 1,
        status: form.status,
        notes: form.notes,
        deposit_paid: form.deposit_paid,
        waiver_signed: form.waiver_signed,
        healed_photo_submitted: form.healed_photo_submitted,
        updated_at: new Date().toISOString(),
      };

      if (editId) {
        const prevApt = appointments.find((a) => a.id === editId);
        await supabase.from("appointments").update(payload).eq("id", editId).eq("tenant_id", tenantId);
        if (form.status === "Complete" && prevApt?.status !== "Complete") {
          await createDraftInvoice({ ...payload, id: editId }, tenantId);
        }
      } else {
        const { data: inserted } = await supabase.from("appointments").insert({ ...payload, created_at: new Date().toISOString() }).select().single();
        if (form.status === "Complete" && inserted) {
          await createDraftInvoice(inserted, tenantId);
        }
      }
      await fetchAppointments(tenantId, weekDates);
      setModalOpen(false);
    } catch (e: any) {
      setFormError(e.message || "Save failed");
    }
    setSaving(false);
  };

  const handleDelete = async () => {
    if (!tenantId || !editId) return;
    setSaving(true);
    await supabase.from("appointments").delete().eq("id", editId).eq("tenant_id", tenantId);
    await fetchAppointments(tenantId, weekDates);
    setModalOpen(false);
    setSaving(false);
  };

  const aptsForDay = (date: Date) => {
    const d = date.toISOString().split("T")[0];
    return appointments.filter((a) => a.scheduled_at?.split("T")[0] === d);
  };

  const weekLabel = () => {
    if (weekDates.length === 0) return "";
    return `${weekDates[0].toLocaleDateString("en-US", { month: "short", day: "numeric" })} – ${weekDates[6].toLocaleDateString("en-US", { month: "short", day: "numeric", year: "numeric" })}`;
  };

  if (loading) return (
    <div style={{ minHeight: "100vh", background: "#030303", display: "flex", alignItems: "center", justifyContent: "center" }}>
      <div style={{ textAlign: "center" }}>
        <div style={{ width: 48, height: 48, border: "3px solid #111", borderTop: "3px solid #1A1A2E", borderRadius: "50%", animation: "spin 1s linear infinite", margin: "0 auto 16px" }} />
        <p style={{ color: "#555", fontFamily: "sans-serif" }}>Loading schedule…</p>
      </div>
      <style>{`@keyframes spin{to{transform:rotate(360deg)}}`}</style>
    </div>
  );

  if (error) return (
    <div style={{ minHeight: "100vh", background: "#030303", display: "flex", alignItems: "center", justifyContent: "center" }}>
      <div style={{ textAlign: "center", padding: 40 }}>
        <div style={{ fontSize: 48, marginBottom: 16 }}>⚠️</div>
        <p style={{ color: "#ef4444", fontFamily: "sans-serif", marginBottom: 24 }}>{error}</p>
        <button onClick={() => { setError(null); if (tenantId) fetchAppointments(tenantId, weekDates); }} style={{ background: "#1A1A2E", color: "#fff", border: "1px solid #333", borderRadius: 8, padding: "12px 24px", cursor: "pointer", fontFamily: "sans-serif" }}>
          Retry
        </button>
      </div>
    </div>
  );

  return (
    <div style={{ minHeight: "100vh", background: "#030303", fontFamily: "'Inter', sans-serif", color: "#fff", padding: 32 }}>
      <style>{`@keyframes spin{to{transform:rotate(360deg)}} * { box-sizing: border-box; }`}</style>

      {/* Header */}
      <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: 32, flexWrap: "wrap", gap: 16 }}>
        <div>
          <h1 style={{ margin: "0 0 4px", fontSize: 26, fontWeight: 700 }}>Schedule — {brandName}</h1>
          <p style={{ margin: 0, color: "#555", fontSize: 14 }}>{weekLabel()}</p>
        </div>
        <div style={{ display: "flex", gap: 10, alignItems: "center" }}>
          <button onClick={() => setWeekOffset((w) => w - 1)} style={{ background: "#0a0a0a", border: "1px solid #111", borderRadius: 8, color: "#aaa", padding: "10px 16px", cursor: "pointer", fontSize: 18 }}>←</button>
          <button onClick={() => setWeekOffset(0)} style={{ background: "#1A1A2E", border: "none", borderRadius: 8, color: "#fff", padding: "10px 18px", cursor: "pointer", fontSize: 13, fontWeight: 600 }}>Today</button>
          <button onClick={() => setWeekOffset((w) => w + 1)} style={{ background: "#0a0a0a", border: "1px solid #111", borderRadius: 8, color: "#aaa", padding: "10px 16px", cursor: "pointer", fontSize: 18 }}>→</button>
        </div>
      </div>

      {/* Week Grid */}
      <div style={{ display: "grid", gridTemplateColumns: "repeat(7, 1fr)", gap: 8 }}>
        {DAYS.map((day, i) => {
          const date = weekDates[i];
          if (!date) return null;
          const isToday = date.toDateString() === new Date().toDateString();
          const dayApts = aptsForDay(date);
          return (
            <div key={day} style={{ minHeight: 300 }}>
              {/* Day header */}
              <div style={{ textAlign: "center", marginBottom: 8, padding: "10px 4px", background: isToday ? "#1A1A2E" : "#0a0a0a", borderRadius: 8, border: "1px solid #111" }}>
                <p style={{ margin: "0 0 2px", fontSize: 11, color: "#555", fontWeight: 500, textTransform: "uppercase" }}>{day}</p>
                <p style={{ margin: 0, fontSize: 18, fontWeight: 700, color: isToday ? "#fff" : "#aaa" }}>{date.getDate()}</p>
              </div>
              {/* Appointments */}
              <div style={{ display: "flex", flexDirection: "column", gap: 6 }}>
                {dayApts.map((apt) => (
                  <div key={apt.id} onClick={() => openEdit(apt)}
                    style={{ background: "#0a0a0a", border: `1px solid ${statusColor(apt.status)}44`, borderLeft: `3px solid ${statusColor(apt.status)}`, borderRadius: 8, padding: "10px 10px", cursor: "pointer", transition: "background 0.15s" }}
                    onMouseEnter={(e) => (e.currentTarget.style.background = "#111")}
                    onMouseLeave={(e) => (e.currentTarget.style.background = "#0a0a0a")}>
                    <p style={{ margin: "0 0 3px", fontSize: 12, fontWeight: 600, color: "#fff" }}>{new Date(apt.scheduled_at).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" })}</p>
                    <p style={{ margin: "0 0 3px", fontSize: 12, color: "#ddd" }}>{apt.customer_name}</p>
                    <p style={{ margin: "0 0 5px", fontSize: 11, color: "#555" }}>{apt.service}</p>
                    <div style={{ display: "flex", alignItems: "center", gap: 4 }}>
                      <div style={{ width: 6, height: 6, borderRadius: "50%", background: statusColor(apt.status) }} />
                      <p style={{ margin: 0, fontSize: 10, color: "#555" }}>{apt.status}</p>
                    </div>
                    <p style={{ margin: "4px 0 0", fontSize: 12, color: "#22c55e", fontWeight: 600 }}>${apt.price}</p>
                  </div>
                ))}
                {/* Empty slot */}
                <div onClick={() => openCreate(date)}
                  style={{ border: "1px dashed #222", borderRadius: 8, padding: "14px 10px", cursor: "pointer", textAlign: "center", color: "#333", fontSize: 20, transition: "all 0.15s" }}
                  onMouseEnter={(e) => { e.currentTarget.style.borderColor = "#444"; e.currentTarget.style.color = "#555"; }}
                  onMouseLeave={(e) => { e.currentTarget.style.borderColor = "#222"; e.currentTarget.style.color = "#333"; }}>
                  +
                </div>
              </div>
            </div>
          );
        })}
      </div>

      {/* Empty state */}
      {appointments.length === 0 && (
        <div style={{ textAlign: "center", padding: "48px 16px" }}>
          <div style={{ fontSize: 48, marginBottom: 12 }}>📅</div>
          <p style={{ color: "#555", margin: "0 0 16px", fontSize: 16 }}>No appointments this week</p>
          <button onClick={() => weekDates[0] && openCreate(weekDates[0])} style={{ background: "#1A1A2E", color: "#fff", border: "none", borderRadius: 8, padding: "12px 24px", cursor: "pointer", fontSize: 14, fontWeight: 600 }}>
            + Book First Appointment
          </button>
        </div>
      )}

      {/* Modal */}
      {modalOpen && (
        <div style={{ position: "fixed", inset: 0, background: "rgba(0,0,0,0.8)", display: "flex", alignItems: "center", justifyContent: "center", zIndex: 1000, padding: 16 }}>
          <div style={{ background: "#0a0a0a", border: "1px solid #222", borderRadius: 16, padding: 32, width: "100%", maxWidth: 520, maxHeight: "90vh", overflowY: "auto" }}>
            <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: 24 }}>
              <h2 style={{ margin: 0, fontSize: 20, fontWeight: 700 }}>{editId ? "Edit Appointment" : "New Appointment"}</h2>
              <button onClick={() => setModalOpen(false)} style={{ background: "none", border: "none", color: "#555", cursor: "pointer", fontSize: 22 }}>✕</button>
            </div>

            {formError && <p style={{ color: "#ef4444", fontSize: 13, marginBottom: 16, background: "#ef444411", padding: "10px 14px", borderRadius: 8 }}>{formError}</p>}

            <div style={{ display: "flex", flexDirection: "column", gap: 16 }}>
              <div>
                <label style={{ display: "block", fontSize: 12, color: "#555", marginBottom: 6, fontWeight: 500 }}>Customer Name *</label>
                <input value={form.customer_name} onChange={(e) => setForm((f) => ({ ...f, customer_name: e.target.value }))}
                  list="customer-list"
                  style={{ width: "100%", background: "#111", border: "1px solid #222", borderRadius: 8, padding: "10px 14px", color: "#fff", fontSize: 14, outline: "none" }} placeholder="Customer name" />
                <datalist id="customer-list">
                  {customers.map((c) => <option key={c.id} value={c.name} />)}
                </datalist>
              </div>
              <div>
                <label style={{ display: "block", fontSize: 12, color: "#555", marginBottom: 6, fontWeight: 500 }}>Date & Time *</label>
                <input type="datetime-local" value={form.scheduled_at} onChange={(e) => setForm((f) => ({ ...f, scheduled_at: e.target.value }))}
                  style={{ width: "100%", background: "#111", border: "1px solid #222", borderRadius: 8, padding: "10px 14px", color: "#fff", fontSize: 14, outline: "none" }} />
              </div>
              <div>
                <label style={{ display: "block", fontSize: 12, color: "#555", marginBottom: 6, fontWeight: 500 }}>Service *</label>
                <input value={form.service} onChange={(e) => setForm((f) => ({ ...f, service: e.target.value }))}
                  style={{ width: "100%", background: "#111", border: "1px solid #222", borderRadius: 8, padding: "10px 14px", color: "#fff", fontSize: 14, outline: "none" }} placeholder="e.g. Full sleeve session" />
              </div>
              <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 12 }}>
                <div>
                  <label style={{ display: "block", fontSize: 12, color: "#555", marginBottom: 6, fontWeight: 500 }}>Price ($)</label>
                  <input type="number" value={form.price} onChange={(e) => setForm((f) => ({ ...f, price: e.target.value }))}
                    style={{ width: "100%", background: "#111", border: "1px solid #222", borderRadius: 8, padding: "10px 14px", color: "#fff", fontSize: 14, outline: "none" }} placeholder="0" />
                </div>
                <div>
                  <label style={{ display: "block", fontSize: 12, color: "#555", marginBottom: 6, fontWeight: 500 }}>Duration (hrs)</label>
                  <input type="number" value={form.duration_hours} onChange={(e) => setForm((f) => ({ ...f, duration_hours: e.target.value }))}
                    style={{ width: "100%", background: "#111", border: "1px solid #222", borderRadius: 8, padding: "10px 14px", color: "#fff", fontSize: 14, outline: "none" }} placeholder="1" />
                </div>
              </div>
              <div>
                <label style={{ display: "block", fontSize: 12, color: "#555", marginBottom: 6, fontWeight: 500 }}>Status</label>
                <select value={form.status} onChange={(e) => setForm((f) => ({ ...f, status: e.target.value }))}
                  style={{ width: "100%", background: "#111", border: "1px solid #222", borderRadius: 8, padding: "10px 14px", color: "#fff", fontSize: 14, outline: "none" }}>
                  {PIPELINE_STAGES.map((s) => <option key={s} value={s}>{s}</option>)}
                </select>
              </div>
              <div>
                <label style={{ display: "block", fontSize: 12, color: "#555", marginBottom: 6, fontWeight: 500 }}>Notes</label>
                <textarea value={form.notes} onChange={(e) => setForm((f) => ({ ...f, notes: e.target.value }))} rows={3}
                  style={{ width: "100%", background: "#111", border: "1px solid #222", borderRadius: 8, padding: "10px 14px", color: "#fff", fontSize: 14, outline: "none", resize: "vertical" }} placeholder="Artist notes, references, placement…" />
              </div>
              <div style={{ display: "flex", gap: 20, flexWrap: "wrap" }}>
                {[
                  { key: "deposit_paid", label: "Deposit Paid" },
                  { key: "waiver_signed", label: "Waiver Signed" },
                  { key: "healed_photo_submitted", label: "Healed Photo Submitted" },
                ].map(({ key, label }) => (
                  <label key={key} style={{ display: "flex", alignItems: "center", gap: 8, cursor: "pointer", fontSize: 13, color: "#aaa" }}>
                    <input type="checkbox" checked={(form as any)[key]} onChange={(e) => setForm((f) => ({ ...f, [key]: e.target.checked }))}
                      style={{ width: 16, height: 16, accentColor: "#1A1A2E" }} />
                    {label}
                  </label>
                ))}
              </div>
              {form.status === "Complete" && !editId && (
                <p style={{ margin: 0, color: "#22c55e", fontSize: 12, background: "#22c55e11", padding: "8px 12px", borderRadius: 6 }}>
                  ✓ A draft invoice will be auto-created when you save.
                </p>
              )}
            </div>

            <div style={{ display: "flex", justifyContent: "space-between", marginTop: 24, gap: 12 }}>
              {editId && (
                <button onClick={handleDelete} disabled={saving}
                  style={{ background: "#ef444411", color: "#ef4444", border: "1px solid #ef444433", borderRadius: 8, padding: "10px 20px", cursor: "pointer", fontSize: 13 }}>
                  Delete
                </button>
              )}
              <div style={{ display: "flex", gap: 10, marginLeft: "auto" }}>
                <button onClick={() => setModalOpen(false)} style={{ background: "#111", color: "#aaa", border: "1px solid #222", borderRadius: 8, padding: "10px 20px", cursor: "pointer", fontSize: 13 }}>
                  Cancel
                </button>
                <button onClick={handleSave} disabled={saving}
                  style={{ background: "#1A1A2E", color: "#fff", border: "none", borderRadius: 8, padding: "10px 24px", cursor: "pointer", fontSize: 13, fontWeight: 600, opacity: saving ? 0.7 : 1 }}>
                  {saving ? "Saving…" : editId ? "Save Changes" : "Create Appointment"}
                </button>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}