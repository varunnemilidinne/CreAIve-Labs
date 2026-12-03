"use client";

import { useEffect, useState, useCallback } from "react";
import { useRouter } from "next/navigation";
import { supabase } from "@/lib/supabase";

const PIPELINE_STATUSES = [
  "Order Received",
  "Picking & Packing",
  "Stock Check Needed",
  "Awaiting Supplier",
  "Ready for Pickup",
  "Out for Delivery",
  "Completed",
  "Uncollected",
  "Cancelled / Refunded",
];

const STATUS_COLORS: Record<string, string> = {
  "Order Received": "#3B82F6",
  "Picking & Packing": "#8B5CF6",
  "Stock Check Needed": "#F59E0B",
  "Awaiting Supplier": "#EC4899",
  "Ready for Pickup": "#10B981",
  "Out for Delivery": "#FF6B00",
  "Completed": "#22C55E",
  "Uncollected": "#EF4444",
  "Cancelled / Refunded": "#6B7280",
};

const DAYS = ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"];

interface Appointment {
  id: string;
  customer_name: string;
  customer_id?: string;
  service: string;
  scheduled_at: string;
  status: string;
  price: number;
  notes?: string;
  phone?: string;
  tenant_id: string;
}

interface ModalState {
  open: boolean;
  mode: "create" | "edit";
  appointment?: Appointment;
  date?: string;
  hour?: number;
}

function getWeekDates(baseDate: Date): Date[] {
  const d = new Date(baseDate);
  const day = d.getDay();
  const diff = day === 0 ? -6 : 1 - day;
  d.setDate(d.getDate() + diff);
  d.setHours(0, 0, 0, 0);
  return Array.from({ length: 7 }, (_, i) => {
    const nd = new Date(d);
    nd.setDate(nd.getDate() + i);
    return nd;
  });
}

export default function SchedulePage() {
  const router = useRouter();
  const [tenantId, setTenantId] = useState<string | null>(null);
  const [brandName, setBrandName] = useState("");
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [weekBase, setWeekBase] = useState(new Date());
  const [weekDates, setWeekDates] = useState<Date[]>([]);
  const [appointments, setAppointments] = useState<Appointment[]>([]);
  const [modal, setModal] = useState<ModalState>({ open: false, mode: "create" });
  const [formState, setFormState] = useState({ customer_name: "", service: "", scheduled_at: "", status: "Order Received", price: "", notes: "", phone: "" });
  const [saving, setSaving] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);

  useEffect(() => {
    initPage();
  }, []);

  useEffect(() => {
    const dates = getWeekDates(weekBase);
    setWeekDates(dates);
    if (tenantId) fetchAppointments(tenantId, dates[0], dates[6]);
  }, [weekBase, tenantId]);

  async function initPage() {
    try {
      const { data: { user } } = await supabase.auth.getUser();
      if (!user) { router.push("/login"); return; }
      const { data: profile } = await supabase.from("profiles").select("tenant_id").eq("id", user.id).single();
      if (!profile) throw new Error("Profile not found");
      setTenantId(profile.tenant_id);
      const { data: settings } = await supabase.from("tenant_settings").select("dashboard_config").eq("tenant_id", profile.tenant_id).single();
      setBrandName(settings?.dashboard_config?.brandName || "Indiabazar");
    } catch (err: any) {
      setError(err.message);
    } finally {
      setLoading(false);
    }
  }

  async function fetchAppointments(tid: string, from: Date, to: Date) {
    const end = new Date(to); end.setHours(23, 59, 59, 999);
    const { data, error: err } = await supabase
      .from("appointments")
      .select("*")
      .eq("tenant_id", tid)
      .gte("scheduled_at", from.toISOString())
      .lte("scheduled_at", end.toISOString())
      .order("scheduled_at", { ascending: true });
    if (err) { setError(err.message); return; }
    setAppointments(data || []);
  }

  function getApptsForDay(date: Date): Appointment[] {
    const ds = date.toISOString().split("T")[0];
    return appointments.filter((a) => a.scheduled_at.split("T")[0] === ds);
  }

  function openCreate(date: Date) {
    const iso = new Date(date.getTime() + 9 * 3600000).toISOString().slice(0, 16);
    setFormState({ customer_name: "", service: "", scheduled_at: iso, status: "Order Received", price: "", notes: "", phone: "" });
    setFormError(null);
    setModal({ open: true, mode: "create", date: date.toISOString() });
  }

  function openEdit(appt: Appointment) {
    setFormState({
      customer_name: appt.customer_name,
      service: appt.service,
      scheduled_at: appt.scheduled_at.slice(0, 16),
      status: appt.status,
      price: String(appt.price || ""),
      notes: appt.notes || "",
      phone: appt.phone || "",
    });
    setFormError(null);
    setModal({ open: true, mode: "edit", appointment: appt });
  }

  async function handleSave() {
    if (!tenantId) return;
    if (!formState.customer_name.trim()) { setFormError("Customer name is required"); return; }
    if (!formState.service.trim()) { setFormError("Service is required"); return; }
    if (!formState.scheduled_at) { setFormError("Date & time is required"); return; }
    setSaving(true); setFormError(null);
    try {
      const payload = {
        tenant_id: tenantId,
        customer_name: formState.customer_name.trim(),
        service: formState.service.trim(),
        scheduled_at: new Date(formState.scheduled_at).toISOString(),
        status: formState.status,
        price: parseFloat(formState.price) || 0,
        notes: formState.notes.trim(),
        phone: formState.phone.trim(),
      };
      if (modal.mode === "create") {
        const { error: insertErr } = await supabase.from("appointments").insert([payload]);
        if (insertErr) throw insertErr;
      } else if (modal.mode === "edit" && modal.appointment) {
        const { error: updateErr } = await supabase.from("appointments").update(payload).eq("id", modal.appointment.id).eq("tenant_id", tenantId);
        if (updateErr) throw updateErr;
        if (formState.status === "Completed") await autoCreateDraftInvoice(modal.appointment.id, payload);
      }
      setModal({ open: false, mode: "create" });
      if (weekDates.length) fetchAppointments(tenantId, weekDates[0], weekDates[6]);
    } catch (err: any) {
      setFormError(err.message || "Save failed");
    } finally {
      setSaving(false);
    }
  }

  async function autoCreateDraftInvoice(appointmentId: string, appt: any) {
    if (!tenantId) return;
    const existing = await supabase.from("invoices").select("id").eq("tenant_id", tenantId).eq("appointment_id", appointmentId).single();
    if (existing.data) return;
    await supabase.from("invoices").insert([{
      tenant_id: tenantId,
      appointment_id: appointmentId,
      customer_name: appt.customer_name,
      status: "Draft",
      total_amount: appt.price,
      line_items: [{ description: appt.service, qty: 1, unit_price: appt.price }],
      tax_percent: 0,
      created_at: new Date().toISOString(),
    }]);
  }

  async function handleDelete() {
    if (!tenantId || !modal.appointment) return;
    setSaving(true);
    const { error: delErr } = await supabase.from("appointments").delete().eq("id", modal.appointment.id).eq("tenant_id", tenantId);
    if (delErr) { setFormError(delErr.message); setSaving(false); return; }
    setModal({ open: false, mode: "create" });
    if (weekDates.length) fetchAppointments(tenantId, weekDates[0], weekDates[6]);
    setSaving(false);
  }

  function weekLabel() {
    if (!weekDates.length) return "";
    const f = (d: Date) => d.toLocaleDateString("en-GB", { day: "numeric", month: "short" });
    return `${f(weekDates[0])} – ${f(weekDates[6])} ${weekDates[0].getFullYear()}`;
  }

  if (loading) return (
    <div style={{ background: "#030303", minHeight: "100vh", display: "flex", alignItems: "center", justifyContent: "center" }}>
      <div style={{ textAlign: "center" }}>
        <div style={{ width: 48, height: 48, border: "3px solid #111", borderTop: "3px solid #FF6B00", borderRadius: "50%", animation: "spin 0.8s linear infinite", margin: "0 auto 16px" }} />
        <p style={{ color: "#555", fontFamily: "sans-serif" }}>Loading schedule…</p>
      </div>
      <style>{`@keyframes spin{to{transform:rotate(360deg)}}`}</style>
    </div>
  );

  if (error) return (
    <div style={{ background: "#030303", minHeight: "100vh", display: "flex", alignItems: "center", justifyContent: "center", fontFamily: "sans-serif" }}>
      <div style={{ textAlign: "center" }}>
        <div style={{ fontSize: 48, marginBottom: 12 }}>⚠️</div>
        <h2 style={{ color: "#EF4444", marginBottom: 8 }}>Error loading schedule</h2>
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
        <div>
          <div style={{ display: "flex", alignItems: "center", gap: 10 }}>
            <span style={{ color: "#FF6B00", fontSize: 22 }}>📅</span>
            <h1 style={{ fontSize: 20, fontWeight: 700, margin: 0 }}>Schedule</h1>
            <span style={{ color: "#555", fontSize: 13, marginLeft: 4 }}>— {brandName}</span>
          </div>
        </div>
        <div style={{ display: "flex", gap: 10, alignItems: "center" }}>
          <button onClick={() => setWeekBase(new Date())} style={{ background: "#111", color: "#aaa", border: "1px solid #222", borderRadius: 8, padding: "8px 16px", cursor: "pointer", fontSize: 13 }}>Today</button>
          <button onClick={() => setWeekBase(d => { const n = new Date(d); n.setDate(n.getDate() - 7); return n; })} style={{ background: "#111", color: "#fff", border: "1px solid #222", borderRadius: 8, padding: "8px 14px", cursor: "pointer", fontSize: 16 }}>‹</button>
          <span style={{ color: "#888", fontSize: 14, minWidth: 200, textAlign: "center" }}>{weekLabel()}</span>
          <button onClick={() => setWeekBase(d => { const n = new Date(d); n.setDate(n.getDate() + 7); return n; })} style={{ background: "#111", color: "#fff", border: "1px solid #222", borderRadius: 8, padding: "8px 14px", cursor: "pointer", fontSize: 16 }}>›</button>
          <button onClick={() => weekDates.length && openCreate(weekDates[0])} style={{ background: "#FF6B00", color: "#fff", border: "none", borderRadius: 8, padding: "8px 18px", cursor: "pointer", fontWeight: 600, fontSize: 13 }}>+ New Appointment</button>
        </div>
      </div>

      {/* Week Grid */}
      <div style={{ padding: "24px 32px" }}>
        {weekDates.length === 0 ? (
          <div style={{ textAlign: "center", padding: 60 }}>
            <div style={{ fontSize: 48, marginBottom: 12 }}>📆</div>
            <p style={{ color: "#555" }}>Loading week…</p>
          </div>
        ) : (
          <div style={{ display: "grid", gridTemplateColumns: "repeat(7, 1fr)", gap: 12 }}>
            {weekDates.map((date, i) => {
              const dayAppts = getApptsForDay(date);
              const isToday = date.toDateString() === new Date().toDateString();
              return (
                <div key={i} style={{ background: "#0a0a0a", border: `1px solid ${isToday ? "#FF6B00" : "#111"}`, borderRadius: 10, minHeight: 180, overflow: "hidden" }}>
                  {/* Day header */}
                  <div style={{ padding: "10px 12px", borderBottom: "1px solid #111", background: isToday ? "#FF6B0011" : "transparent", display: "flex", justifyContent: "space-between", alignItems: "center" }}>
                    <div>
                      <div style={{ fontSize: 11, color: isToday ? "#FF6B00" : "#555", fontWeight: 600, textTransform: "uppercase", letterSpacing: "0.06em" }}>{DAYS[i]}</div>
                      <div style={{ fontSize: 18, fontWeight: 700, color: isToday ? "#FF6B00" : "#fff" }}>{date.getDate()}</div>
                    </div>
                    <button onClick={() => openCreate(date)} style={{ background: "transparent", border: "1px solid #222", borderRadius: 6, color: "#555", cursor: "pointer", width: 24, height: 24, display: "flex", alignItems: "center", justifyContent: "center", fontSize: 14 }}>+</button>
                  </div>
                  {/* Appointments */}
                  <div style={{ padding: 8 }}>
                    {dayAppts.length === 0 ? (
                      <div onClick={() => openCreate(date)} style={{ padding: "20px 8px", textAlign: "center", color: "#333", fontSize: 12, cursor: "pointer" }}>
                        <div style={{ fontSize: 20, marginBottom: 4 }}>+</div>
                        <div>Add</div>
                      </div>
                    ) : (
                      dayAppts.map((appt) => (
                        <div key={appt.id} onClick={() => openEdit(appt)}
                          style={{ background: "#111", border: `1px solid ${STATUS_COLORS[appt.status] || "#222"}44`, borderLeft: `3px solid ${STATUS_COLORS[appt.status] || "#555"}`, borderRadius: 6, padding: "8px 10px", marginBottom: 6, cursor: "pointer" }}>
                          <div style={{ fontSize: 11, color: "#888", marginBottom: 2 }}>
                            {new Date(appt.scheduled_at).toLocaleTimeString("en-GB", { hour: "2-digit", minute: "2-digit" })}
                          </div>
                          <div style={{ fontSize: 12, fontWeight: 600, color: "#ddd", marginBottom: 2, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>{appt.customer_name}</div>
                          <div style={{ fontSize: 11, color: "#555", overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>{appt.service}</div>
                          <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginTop: 4 }}>
                            <span style={{ fontSize: 11, color: "#FF6B00" }}>£{(appt.price || 0).toFixed(2)}</span>
                            <span style={{ width: 8, height: 8, borderRadius: "50%", background: STATUS_COLORS[appt.status] || "#555", display: "inline-block" }} />
                          </div>
                        </div>
                      ))
                    )}
                  </div>
                </div>
              );
            })}
          </div>
        )}

        {/* Legend */}
        <div style={{ marginTop: 24, display: "flex", flexWrap: "wrap", gap: 12 }}>
          {PIPELINE_STATUSES.map((s) => (
            <div key={s} style={{ display: "flex", alignItems: "center", gap: 6 }}>
              <span style={{ width: 10, height: 10, borderRadius: "50%", background: STATUS_COLORS[s], display: "inline-block" }} />
              <span style={{ fontSize: 11, color: "#555" }}>{s}</span>
            </div>
          ))}
        </div>
      </div>

      {/* Modal */}
      {modal.open && (
        <div style={{ position: "fixed", inset: 0, background: "#000000cc", zIndex: 1000, display: "flex", alignItems: "center", justifyContent: "center", padding: 20 }} onClick={(e) => { if (e.target === e.currentTarget) setModal({ open: false, mode: "create" }); }}>
          <div style={{ background: "#0a0a0a", border: "1px solid #222", borderRadius: 14, padding: 28, width: "100%", maxWidth: 500, maxHeight: "90vh", overflowY: "auto" }}>
            <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: 24 }}>
              <h2 style={{ margin: 0, fontSize: 18, fontWeight: 700 }}>{modal.mode === "create" ? "New Appointment" : "Edit Appointment"}</h2>
              <button onClick={() => setModal({ open: false, mode: "create" })} style={{ background: "transparent", border: "none", color: "#555", cursor: "pointer", fontSize: 22 }}>×</button>
            </div>

            {formError && <div style={{ background: "#EF444422", border: "1px solid #EF444444", borderRadius: 8, padding: "10px 14px", color: "#EF4444", fontSize: 13, marginBottom: 16 }}>{formError}</div>}

            {[
              { label: "Customer Name *", key: "customer_name", type: "text", placeholder: "e.g. Priya Sharma" },
              { label: "Service / Item *", key: "service", type: "text", placeholder: "e.g. Weekly Grocery Order" },
              { label: "Phone", key: "phone", type: "tel", placeholder: "+44 7700 000000" },
              { label: "Date & Time *", key: "scheduled_at", type: "datetime-local", placeholder: "" },
              { label: "Price (£)", key: "price", type: "number", placeholder: "0.00" },
            ].map((field) => (
              <div key={field.key} style={{ marginBottom: 14 }}>
                <label style={{ display: "block", fontSize: 12, color: "#888", marginBottom: 6, fontWeight: 500 }}>{field.label}</label>
                <input
                  type={field.type}
                  value={(formState as any)[field.key]}
                  placeholder={field.placeholder}
                  onChange={(e) => setFormState(s => ({ ...s, [field.key]: e.target.value }))}
                  style={{ width: "100%", background: "#111", border: "1px solid #222", borderRadius: 8, padding: "10px 12px", color: "#fff", fontSize: 14, outline: "none" }}
                />
              </div>
            ))}

            <div style={{ marginBottom: 14 }}>
              <label style={{ display: "block", fontSize: 12, color: "#888", marginBottom: 6, fontWeight: 500 }}>Status</label>
              <select value={formState.status} onChange={(e) => setFormState(s => ({ ...s, status: e.target.value }))}
                style={{ width: "100%", background: "#111", border: "1px solid #222", borderRadius: 8, padding: "10px 12px", color: "#fff", fontSize: 14, outline: "none" }}>
                {PIPELINE_STATUSES.map((st) => <option key={st} value={st}>{st}</option>)}
              </select>
            </div>

            <div style={{ marginBottom: 20 }}>
              <label style={{ display: "block", fontSize: 12, color: "#888", marginBottom: 6, fontWeight: 500 }}>Notes</label>
              <textarea value={formState.notes} onChange={(e) => setFormState(s => ({ ...s, notes: e.target.value }))} rows={3} placeholder="Any special instructions or notes…"
                style={{ width: "100%", background: "#111", border: "1px solid #222", borderRadius: 8, padding: "10px 12px", color: "#fff", fontSize: 14, outline: "none", resize: "vertical" }} />
            </div>

            {formState.status === "Completed" && modal.mode === "edit" && (
              <div style={{ background: "#22C55E22", border: "1px solid #22C55E44", borderRadius: 8, padding: "10px 14px", color: "#22C55E", fontSize: 12, marginBottom: 16 }}>
                ✓ Saving as Completed will automatically create a Draft Invoice
              </div>
            )}

            <div style={{ display: "flex", gap: 10 }}>
              {modal.mode === "edit" && (
                <button onClick={handleDelete} disabled={saving}
                  style={{ background: "#EF444422", color: "#EF4444", border: "1px solid #EF444444", borderRadius: 8, padding: "10px 18px", cursor: "pointer", fontWeight: 600, fontSize: 13 }}>
                  Delete
                </button>
              )}
              <div style={{ flex: 1 }} />
              <button onClick={() => setModal({ open: false, mode: "create" })} style={{ background: "#111", color: "#888", border: "1px solid #222", borderRadius: 8, padding: "10px 18px", cursor: "pointer", fontSize: 13 }}>Cancel</button>
              <button onClick={handleSave} disabled={saving}
                style={{ background: saving ? "#555" : "#FF6B00", color: "#fff", border: "none", borderRadius: 8, padding: "10px 24px", cursor: saving ? "not-allowed" : "pointer", fontWeight: 700, fontSize: 13 }}>
                {saving ? "Saving…" : modal.mode === "create" ? "Create" : "Save Changes"}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}