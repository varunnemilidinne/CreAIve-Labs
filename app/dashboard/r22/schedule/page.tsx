"use client";

import { useEffect, useState, useCallback } from "react";
import { useRouter } from "next/navigation";
import { supabase } from "@/lib/supabase";

const PIPELINE_STAGES = [
  "New Inquiry",
  "Intake Received",
  "Consultation Booked",
  "Proposal Sent",
  "Deposit / Payment Received",
  "Onboarding",
  "Active Program",
  "Progress Review Due",
  "Renewal Pending",
  "At Risk",
  "Paused",
  "Churned / Alumni",
];

const STATUS_COLORS: Record<string, string> = {
  "New Inquiry": "#3B82F6",
  "Intake Received": "#8B5CF6",
  "Consultation Booked": "#F59E0B",
  "Proposal Sent": "#EC4899",
  "Deposit / Payment Received": "#10B981",
  "Onboarding": "#06B6D4",
  "Active Program": "#16A34A",
  "Progress Review Due": "#F97316",
  "Renewal Pending": "#EAB308",
  "At Risk": "#EF4444",
  "Paused": "#6B7280",
  "Churned / Alumni": "#374151",
};

const HOURS = Array.from({ length: 14 }, (_, i) => i + 7); // 7am to 8pm

interface Appointment {
  id: string;
  customer_name: string;
  customer_id: string;
  service: string;
  scheduled_at: string;
  duration_minutes: number;
  status: string;
  price: number;
  notes: string;
  waiver_on_file: boolean;
}

interface Customer {
  id: string;
  name: string;
}

interface AppointmentForm {
  customer_id: string;
  customer_name: string;
  service: string;
  scheduled_at: string;
  duration_minutes: number;
  status: string;
  price: string;
  notes: string;
}

const SERVICES = [
  "Personal Training Session",
  "Initial Consultation",
  "Fitness Assessment",
  "Nutrition Coaching",
  "Group Training",
  "Recovery & Mobility",
  "Progress Review",
  "Transformation Coaching",
];

export default function SchedulePage() {
  const router = useRouter();
  const [tenantId, setTenantId] = useState("");
  const [brandName, setBrandName] = useState("");
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  const [weekStart, setWeekStart] = useState<Date>(() => {
    const d = new Date();
    const day = d.getDay();
    const diff = day === 0 ? -6 : 1 - day;
    d.setDate(d.getDate() + diff);
    d.setHours(0, 0, 0, 0);
    return d;
  });

  const [appointments, setAppointments] = useState<Appointment[]>([]);
  const [customers, setCustomers] = useState<Customer[]>([]);
  const [selectedAppt, setSelectedAppt] = useState<Appointment | null>(null);
  const [showModal, setShowModal] = useState(false);
  const [modalMode, setModalMode] = useState<"create" | "edit">("create");
  const [slotDate, setSlotDate] = useState<Date | null>(null);

  const [form, setForm] = useState<AppointmentForm>({
    customer_id: "",
    customer_name: "",
    service: SERVICES[0],
    scheduled_at: "",
    duration_minutes: 60,
    status: "Consultation Booked",
    price: "",
    notes: "",
  });
  const [formError, setFormError] = useState("");

  const weekDays = Array.from({ length: 7 }, (_, i) => {
    const d = new Date(weekStart);
    d.setDate(weekStart.getDate() + i);
    return d;
  });

  const fetchAppointments = useCallback(async (tid: string) => {
    const weekEnd = new Date(weekStart);
    weekEnd.setDate(weekStart.getDate() + 7);

    const { data, error: err } = await supabase
      .from("appointments")
      .select("id, customer_name, customer_id, service, scheduled_at, duration_minutes, status, price, notes, waiver_on_file")
      .eq("tenant_id", tid)
      .gte("scheduled_at", weekStart.toISOString())
      .lt("scheduled_at", weekEnd.toISOString())
      .order("scheduled_at", { ascending: true });

    if (err) throw err;
    setAppointments(data || []);
  }, [weekStart]);

  useEffect(() => {
    const init = async () => {
      const { data: { user } } = await supabase.auth.getUser();
      if (!user) { router.push("/login"); return; }

      const { data: profile } = await supabase
        .from("profiles")
        .select("tenant_id")
        .eq("id", user.id)
        .single();
      if (!profile?.tenant_id) { router.push("/login"); return; }

      const tid = profile.tenant_id;
      setTenantId(tid);

      const { data: settings } = await supabase
        .from("tenant_settings")
        .select("dashboard_config")
        .eq("tenant_id", tid)
        .single();
      setBrandName(settings?.dashboard_config?.brandName || "R22");

      const { data: custData } = await supabase
        .from("customers")
        .select("id, name")
        .eq("tenant_id", tid)
        .order("name");
      setCustomers(custData || []);

      try {
        await fetchAppointments(tid);
      } catch (e: unknown) {
        setError(e instanceof Error ? e.message : "Failed to load schedule");
      }
      setLoading(false);
    };
    init();
  }, [router, fetchAppointments]);

  useEffect(() => {
    if (tenantId) {
      setLoading(true);
      fetchAppointments(tenantId)
        .catch((e) => setError(e instanceof Error ? e.message : "Failed to load"))
        .finally(() => setLoading(false));
    }
  }, [weekStart, tenantId, fetchAppointments]);

  const getApptsForDay = (day: Date) =>
    appointments.filter((a) => {
      const d = new Date(a.scheduled_at);
      return d.toDateString() === day.toDateString();
    });

  const openCreate = (day: Date, hour?: number) => {
    const dt = new Date(day);
    dt.setHours(hour || 9, 0, 0, 0);
    setSlotDate(dt);
    setForm({
      customer_id: "",
      customer_name: "",
      service: SERVICES[0],
      scheduled_at: dt.toISOString().slice(0, 16),
      duration_minutes: 60,
      status: "Consultation Booked",
      price: "",
      notes: "",
    });
    setFormError("");
    setModalMode("create");
    setSelectedAppt(null);
    setShowModal(true);
  };

  const openEdit = (appt: Appointment) => {
    setSelectedAppt(appt);
    setForm({
      customer_id: appt.customer_id,
      customer_name: appt.customer_name,
      service: appt.service,
      scheduled_at: new Date(appt.scheduled_at).toISOString().slice(0, 16),
      duration_minutes: appt.duration_minutes,
      status: appt.status,
      price: String(appt.price),
      notes: appt.notes || "",
    });
    setFormError("");
    setModalMode("edit");
    setShowModal(true);
  };

  const createDraftInvoice = async (appt: Appointment, tid: string) => {
    await supabase.from("invoices").insert({
      tenant_id: tid,
      customer_id: appt.customer_id,
      customer_name: appt.customer_name,
      status: "Draft",
      line_items: [{ description: appt.service, qty: 1, unit_price: appt.price }],
      tax_percent: 0,
      total: appt.price,
      created_at: new Date().toISOString(),
      appointment_id: appt.id,
    });
  };

  const handleSave = async () => {
    if (!form.customer_name.trim()) { setFormError("Customer name is required"); return; }
    if (!form.service) { setFormError("Service is required"); return; }
    if (!form.scheduled_at) { setFormError("Date and time are required"); return; }
    if (!form.price || isNaN(parseFloat(form.price))) { setFormError("Valid price is required"); return; }

    setSaving(true);
    setFormError("");
    try {
      const payload = {
        tenant_id: tenantId,
        customer_id: form.customer_id || null,
        customer_name: form.customer_name,
        service: form.service,
        scheduled_at: new Date(form.scheduled_at).toISOString(),
        duration_minutes: form.duration_minutes,
        status: form.status,
        price: parseFloat(form.price),
        notes: form.notes,
        updated_at: new Date().toISOString(),
      };

      if (modalMode === "create") {
        const { data, error: insErr } = await supabase
          .from("appointments")
          .insert({ ...payload, created_at: new Date().toISOString() })
          .select()
          .single();
        if (insErr) throw insErr;

        // Log activity
        await supabase.from("activity_log").insert({
          tenant_id: tenantId,
          description: `New appointment created for ${form.customer_name} — ${form.service}`,
          type: "appointment_created",
          created_at: new Date().toISOString(),
        });

        if (form.status === "Completed" && data) {
          await createDraftInvoice(data, tenantId);
        }
      } else if (modalMode === "edit" && selectedAppt) {
        const { data: updated, error: updErr } = await supabase
          .from("appointments")
          .update(payload)
          .eq("id", selectedAppt.id)
          .eq("tenant_id", tenantId)
          .select()
          .single();
        if (updErr) throw updErr;

        // If just marked completed, create draft invoice
        if (form.status === "Completed" && selectedAppt.status !== "Completed" && updated) {
          await createDraftInvoice(updated, tenantId);
          await supabase.from("activity_log").insert({
            tenant_id: tenantId,
            description: `Session completed for ${form.customer_name} — draft invoice created`,
            type: "invoice_draft_created",
            created_at: new Date().toISOString(),
          });
        }
      }

      await fetchAppointments(tenantId);
      setShowModal(false);
    } catch (e: unknown) {
      setFormError(e instanceof Error ? e.message : "Failed to save");
    } finally {
      setSaving(false);
    }
  };

  const handleDelete = async () => {
    if (!selectedAppt) return;
    setSaving(true);
    try {
      const { error: delErr } = await supabase
        .from("appointments")
        .delete()
        .eq("id", selectedAppt.id)
        .eq("tenant_id", tenantId);
      if (delErr) throw delErr;
      await fetchAppointments(tenantId);
      setShowModal(false);
    } catch (e: unknown) {
      setFormError(e instanceof Error ? e.message : "Failed to delete");
    } finally {
      setSaving(false);
    }
  };

  const navigateWeek = (dir: number) => {
    setWeekStart((prev) => {
      const d = new Date(prev);
      d.setDate(d.getDate() + dir * 7);
      return d;
    });
  };

  const weekLabel = `${weekDays[0].toLocaleDateString("en-US", { month: "short", day: "numeric" })} – ${weekDays[6].toLocaleDateString("en-US", { month: "short", day: "numeric", year: "numeric" })}`;

  if (loading) {
    return (
      <div style={{ background: "#030303", minHeight: "100vh", display: "flex", alignItems: "center", justifyContent: "center" }}>
        <div style={{ textAlign: "center" }}>
          <div style={{ width: 48, height: 48, border: "3px solid #111", borderTop: "3px solid #16A34A", borderRadius: "50%", animation: "spin 1s linear infinite", margin: "0 auto 16px" }} />
          <p style={{ color: "#555" }}>Loading schedule...</p>
        </div>
        <style>{`@keyframes spin { to { transform: rotate(360deg); } }`}</style>
      </div>
    );
  }

  if (error) {
    return (
      <div style={{ background: "#030303", minHeight: "100vh", display: "flex", alignItems: "center", justifyContent: "center" }}>
        <div style={{ textAlign: "center" }}>
          <div style={{ fontSize: 48, marginBottom: 12 }}>⚠️</div>
          <h2 style={{ color: "#EF4444", marginBottom: 8 }}>Schedule Error</h2>
          <p style={{ color: "#555", marginBottom: 20 }}>{error}</p>
          <button onClick={() => window.location.reload()} style={{ background: "#16A34A", color: "#fff", border: "none", borderRadius: 8, padding: "10px 24px", cursor: "pointer" }}>Retry</button>
        </div>
      </div>
    );
  }

  return (
    <div style={{ background: "#030303", minHeight: "100vh", color: "#fff", fontFamily: "system-ui, sans-serif" }}>
      {/* Header */}
      <div style={{ borderBottom: "1px solid #111", padding: "20px 28px", display: "flex", justifyContent: "space-between", alignItems: "center" }}>
        <div>
          <h1 style={{ fontSize: 22, fontWeight: 700, margin: 0 }}>Schedule</h1>
          <p style={{ color: "#555", fontSize: 13, margin: "2px 0 0" }}>{brandName}</p>
        </div>
        <div style={{ display: "flex", gap: 10, alignItems: "center" }}>
          <button
            onClick={() => navigateWeek(-1)}
            style={{ background: "#0a0a0a", border: "1px solid #111", color: "#fff", borderRadius: 8, padding: "8px 14px", cursor: "pointer", fontSize: 16 }}
          >
            ←
          </button>
          <span style={{ color: "#fff", fontSize: 14, fontWeight: 500, minWidth: 200, textAlign: "center" }}>{weekLabel}</span>
          <button
            onClick={() => navigateWeek(1)}
            style={{ background: "#0a0a0a", border: "1px solid #111", color: "#fff", borderRadius: 8, padding: "8px 14px", cursor: "pointer", fontSize: 16 }}
          >
            →
          </button>
          <button
            onClick={() => openCreate(new Date())}
            style={{ background: "#16A34A", color: "#fff", border: "none", borderRadius: 8, padding: "9px 18px", cursor: "pointer", fontSize: 13, fontWeight: 600 }}
          >
            + New Appointment
          </button>
        </div>
      </div>

      {/* Week Grid */}
      <div style={{ overflowX: "auto", padding: "16px 28px" }}>
        <div style={{ display: "grid", gridTemplateColumns: "60px repeat(7, 1fr)", minWidth: 900, gap: 0, border: "1px solid #111", borderRadius: 12, overflow: "hidden" }}>
          {/* Day headers */}
          <div style={{ background: "#0a0a0a", borderBottom: "1px solid #111", borderRight: "1px solid #111", padding: "12px 0" }} />
          {weekDays.map((day) => {
            const isToday = day.toDateString() === new Date().toDateString();
            return (
              <div
                key={day.toISOString()}
                style={{
                  background: "#0a0a0a",
                  borderBottom: "1px solid #111",
                  borderRight: "1px solid #111",
                  padding: "12px 8px",
                  textAlign: "center",
                }}
              >
                <p style={{ fontSize: 11, color: "#555", margin: "0 0 2px", textTransform: "uppercase", letterSpacing: "0.06em" }}>
                  {day.toLocaleDateString("en-US", { weekday: "short" })}
                </p>
                <p style={{
                  fontSize: 18, fontWeight: 700, margin: 0,
                  color: isToday ? "#16A34A" : "#fff",
                  background: isToday ? "rgba(22,163,74,0.12)" : "transparent",
                  borderRadius: isToday ? "50%" : 0,
                  width: isToday ? 32 : "auto",
                  height: isToday ? 32 : "auto",
                  lineHeight: isToday ? "32px" : "normal",
                  display: "inline-flex",
                  alignItems: "center",
                  justifyContent: "center",
                }}>
                  {day.getDate()}
                </p>
                <p style={{ fontSize: 11, color: "#16A34A", margin: "2px 0 0" }}>
                  {getApptsForDay(day).length > 0 ? `${getApptsForDay(day).length} session${getApptsForDay(day).length > 1 ? "s" : ""}` : ""}
                </p>
              </div>
            );
          })}

          {/* Time slots */}
          {HOURS.map((hour) => (
            <>
              <div
                key={`hour-${hour}`}
                style={{ background: "#030303", borderBottom: "1px solid #111", borderRight: "1px solid #111", padding: "8px 6px", textAlign: "right" }}
              >
                <span style={{ fontSize: 11, color: "#555" }}>
                  {hour === 12 ? "12pm" : hour < 12 ? `${hour}am` : `${hour - 12}pm`}
                </span>
              </div>
              {weekDays.map((day) => {
                const dayAppts = getApptsForDay(day).filter((a) => new Date(a.scheduled_at).getHours() === hour);
                return (
                  <div
                    key={`${day.toISOString()}-${hour}`}
                    style={{
                      background: "#030303",
                      borderBottom: "1px solid #111",
                      borderRight: "1px solid #111",
                      minHeight: 52,
                      padding: 3,
                      cursor: dayAppts.length === 0 ? "pointer" : "default",
                      position: "relative",
                    }}
                    onClick={() => { if (dayAppts.length === 0) openCreate(day, hour); }}
                  >
                    {dayAppts.map((appt) => (
                      <div
                        key={appt.id}
                        onClick={(e) => { e.stopPropagation(); openEdit(appt); }}
                        style={{
                          background: `${STATUS_COLORS[appt.status] || "#555"}18`,
                          border: `1px solid ${STATUS_COLORS[appt.status] || "#555"}`,
                          borderRadius: 6,
                          padding: "4px 7px",
                          marginBottom: 2,
                          cursor: "pointer",
                        }}
                      >
                        <div style={{ display: "flex", alignItems: "center", gap: 4, marginBottom: 1 }}>
                          <div style={{ width: 6, height: 6, borderRadius: "50%", background: STATUS_COLORS[appt.status] || "#555", flexShrink: 0 }} />
                          <p style={{ fontSize: 11, fontWeight: 600, color: "#fff", margin: 0, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>{appt.customer_name}</p>
                        </div>
                        <p style={{ fontSize: 10, color: "#9CA3AF", margin: 0, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>{appt.service}</p>
                        <p style={{ fontSize: 10, color: "#16A34A", margin: 0 }}>${appt.price}</p>
                      </div>
                    ))}
                    {dayAppts.length === 0 && (
                      <div style={{ position: "absolute", inset: 0, display: "flex", alignItems: "center", justifyContent: "center", opacity: 0 }}
                        onMouseEnter={(e) => { (e.currentTarget as HTMLDivElement).style.opacity = "1"; }}
                        onMouseLeave={(e) => { (e.currentTarget as HTMLDivElement).style.opacity = "0"; }}
                      >
                        <span style={{ fontSize: 18, color: "#16A34A" }}>+</span>
                      </div>
                    )}
                  </div>
                );
              })}
            </>
          ))}
        </div>
      </div>

      {/* No appointments empty state */}
      {appointments.length === 0 && (
        <div style={{ textAlign: "center", padding: "48px 0" }}>
          <div style={{ fontSize: 48, marginBottom: 12 }}>📅</div>
          <h3 style={{ color: "#fff", marginBottom: 6 }}>No appointments this week</h3>
          <p style={{ color: "#555", marginBottom: 20, fontSize: 14 }}>Click any time slot or the button above to schedule a session</p>
          <button
            onClick={() => openCreate(weekDays[0])}
            style={{ background: "#16A34A", color: "#fff", border: "none", borderRadius: 8, padding: "10px 24px", cursor: "pointer" }}
          >
            Schedule First Session
          </button>
        </div>
      )}

      {/* Modal */}
      {showModal && (
        <div style={{ position: "fixed", inset: 0, background: "rgba(0,0,0,0.75)", display: "flex", alignItems: "center", justifyContent: "center", zIndex: 50, padding: 20 }}>
          <div style={{ background: "#0a0a0a", border: "1px solid #111", borderRadius: 16, width: "100%", maxWidth: 520, maxHeight: "90vh", overflowY: "auto", padding: 28 }}>
            <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: 22 }}>
              <h2 style={{ fontSize: 18, fontWeight: 700, margin: 0 }}>
                {modalMode === "create" ? "New Appointment" : "Edit Appointment"}
              </h2>
              <button onClick={() => setShowModal(false)} style={{ background: "none", border: "none", color: "#555", fontSize: 22, cursor: "pointer" }}>×</button>
            </div>

            {formError && (
              <div style={{ background: "rgba(239,68,68,0.1)", border: "1px solid #EF4444", borderRadius: 8, padding: "10px 14px", marginBottom: 16 }}>
                <p style={{ color: "#EF4444", fontSize: 13, margin: 0 }}>{formError}</p>
              </div>
            )}

            <div style={{ display: "flex", flexDirection: "column", gap: 14 }}>
              <div>
                <label style={{ fontSize: 12, color: "#555", display: "block", marginBottom: 6 }}>Customer Name *</label>
                <input
                  value={form.customer_name}
                  onChange={(e) => {
                    setForm((f) => ({ ...f, customer_name: e.target.value }));
                    const match = customers.find((c) => c.name.toLowerCase() === e.target.value.toLowerCase());
                    if (match) setForm((f) => ({ ...f, customer_id: match.id, customer_name: e.target.value }));
                  }}
                  list="customers-list"
                  placeholder="Type or select a customer..."
                  style={{ width: "100%", background: "#030303", border: "1px solid #111", borderRadius: 8, padding: "10px 12px", color: "#fff", fontSize: 14, boxSizing: "border-box" }}
                />
                <datalist id="customers-list">
                  {customers.map((c) => <option key={c.id} value={c.name} />)}
                </datalist>
              </div>

              <div>
                <label style={{ fontSize: 12, color: "#555", display: "block", marginBottom: 6 }}>Service *</label>
                <select
                  value={form.service}
                  onChange={(e) => setForm((f) => ({ ...f, service: e.target.value }))}
                  style={{ width: "100%", background: "#030303", border: "1px solid #111", borderRadius: 8, padding: "10px 12px", color: "#fff", fontSize: 14, boxSizing: "border-box" }}
                >
                  {SERVICES.map((s) => <option key={s} value={s}>{s}</option>)}
                </select>
              </div>

              <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 12 }}>
                <div>
                  <label style={{ fontSize: 12, color: "#555", display: "block", marginBottom: 6 }}>Date & Time *</label>
                  <input
                    type="datetime-local"
                    value={form.scheduled_at}
                    onChange={(e) => setForm((f) => ({ ...f, scheduled_at: e.target.value }))}
                    style={{ width: "100%", background: "#030303", border: "1px solid #111", borderRadius: 8, padding: "10px 12px", color: "#fff", fontSize: 14, boxSizing: "border-box" }}
                  />
                </div>
                <div>
                  <label style={{ fontSize: 12, color: "#555", display: "block", marginBottom: 6 }}>Duration (minutes)</label>
                  <select
                    value={form.duration_minutes}
                    onChange={(e) => setForm((f) => ({ ...f, duration_minutes: parseInt(e.target.value) }))}
                    style={{ width: "100%", background: "#030303", border: "1px solid #111", borderRadius: 8, padding: "10px 12px", color: "#fff", fontSize: 14, boxSizing: "border-box" }}
                  >
                    {[30, 45, 60, 75, 90, 120].map((d) => <option key={d} value={d}>{d} min</option>)}
                  </select>
                </div>
              </div>

              <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 12 }}>
                <div>
                  <label style={{ fontSize: 12, color: "#555", display: "block", marginBottom: 6 }}>Status</label>
                  <select
                    value={form.status}
                    onChange={(e) => setForm((f) => ({ ...f, status: e.target.value }))}
                    style={{ width: "100%", background: "#030303", border: "1px solid #111", borderRadius: 8, padding: "10px 12px", color: "#fff", fontSize: 14, boxSizing: "border-box" }}
                  >
                    {PIPELINE_STAGES.map((s) => <option key={s} value={s}>{s}</option>)}
                    <option value="Completed">Completed</option>
                    <option value="Missed">Missed</option>
                    <option value="Cancelled">Cancelled</option>
                  </select>
                </div>
                <div>
                  <label style={{ fontSize: 12, color: "#555", display: "block", marginBottom: 6 }}>Price ($) *</label>
                  <input
                    type="number"
                    value={form.price}
                    onChange={(e) => setForm((f) => ({ ...f, price: e.target.value }))}
                    placeholder="0.00"
                    min="0"
                    style={{ width: "100%", background: "#030303", border: "1px solid #111", borderRadius: 8, padding: "10px 12px", color: "#fff", fontSize: 14, boxSizing: "border-box" }}
                  />
                </div>
              </div>

              <div>
                <label style={{ fontSize: 12, color: "#555", display: "block", marginBottom: 6 }}>Notes</label>
                <textarea
                  value={form.notes}
                  onChange={(e) => setForm((f) => ({ ...f, notes: e.target.value }))}
                  placeholder="Session notes, client goals, observations..."
                  rows={3}
                  style={{ width: "100%", background: "#030303", border: "1px solid #111", borderRadius: 8, padding: "10px 12px", color: "#fff", fontSize: 14, resize: "vertical", boxSizing: "border-box" }}
                />
              </div>

              {form.status === "Completed" && modalMode === "edit" && selectedAppt?.status !== "Completed" && (
                <div style={{ background: "rgba(22,163,74,0.1)", border: "1px solid #16A34A", borderRadius: 8, padding: "10px 14px" }}>
                  <p style={{ color: "#16A34A", fontSize: 12, margin: 0 }}>
                    ✓ Marking as Completed will automatically create a draft invoice for this session.
                  </p>
                </div>
              )}

              <div style={{ display: "flex", gap: 10, justifyContent: "space-between", marginTop: 6 }}>
                {modalMode === "edit" && (
                  <button
                    onClick={handleDelete}
                    disabled={saving}
                    style={{ background: "rgba(239,68,68,0.1)", border: "1px solid #EF4444", color: "#EF4444", borderRadius: 8, padding: "10px 18px", cursor: "pointer", fontSize: 13 }}
                  >
                    Delete
                  </button>
                )}
                <div style={{ display: "flex", gap: 10, marginLeft: "auto" }}>
                  <button
                    onClick={() => setShowModal(false)}
                    style={{ background: "transparent", border: "1px solid #111", color: "#555", borderRadius: 8, padding: "10px 18px", cursor: "pointer", fontSize: 13 }}
                  >
                    Cancel
                  </button>
                  <button
                    onClick={handleSave}
                    disabled={saving}
                    style={{ background: "#16A34A", color: "#fff", border: "none", borderRadius: 8, padding: "10px 24px", cursor: saving ? "not-allowed" : "pointer", fontSize: 13, fontWeight: 600, opacity: saving ? 0.7 : 1 }}
                  >
                    {saving ? "Saving..." : modalMode === "create" ? "Create Appointment" : "Save Changes"}
                  </button>
                </div>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}