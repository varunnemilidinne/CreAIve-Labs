"use client";

import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { supabase } from "@/lib/supabase";

interface HealthWaiver {
  id: string;
  tenant_id: string;
  client_id: string;
  submission_date: string;
  signature_url: string;
  has_heart_condition: boolean;
  has_recent_surgery: boolean;
  is_pregnant: boolean;
  has_diabetes: boolean;
  current_medications: string;
  injury_history: string;
  physician_clearance_required: boolean;
  physician_clearance_received: boolean;
  emergency_contact_name: string;
  emergency_contact_phone: string;
  waiver_version: string;
  ip_address: string;
  created_at: string;
}

interface Client {
  id: string;
  full_name: string;
}

type ViewMode = "list" | "create" | "view";
type Step = 1 | 2 | 3 | 4;

const BG = "#030303";
const CARD = "#0a0a0a";
const BORDER = "#111";
const MUTED = "#555";
const ACCENT = "#16A34A";

export default function WaiversHealthPage() {
  const router = useRouter();
  const [tenantId, setTenantId] = useState<string | null>(null);
  const [waivers, setWaivers] = useState<HealthWaiver[]>([]);
  const [clients, setClients] = useState<Client[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [viewMode, setViewMode] = useState<ViewMode>("list");
  const [selectedWaiver, setSelectedWaiver] = useState<HealthWaiver | null>(null);
  const [currentStep, setCurrentStep] = useState<Step>(1);
  const [submitting, setSubmitting] = useState(false);
  const [copySuccess, setCopySuccess] = useState(false);
  const [searchQuery, setSearchQuery] = useState("");

  const [formData, setFormData] = useState({
    client_id: "",
    submission_date: new Date().toISOString().split("T")[0],
    signature_url: "",
    has_heart_condition: false,
    has_recent_surgery: false,
    is_pregnant: false,
    has_diabetes: false,
    current_medications: "",
    injury_history: "",
    physician_clearance_required: false,
    physician_clearance_received: false,
    emergency_contact_name: "",
    emergency_contact_phone: "",
    waiver_version: "v1.0",
    ip_address: "",
  });

  useEffect(() => {
    async function init() {
      try {
        const { data: userData, error: authError } = await supabase.auth.getUser();
        if (authError || !userData?.user) {
          router.replace("/login");
          return;
        }
        const userId = userData.user.id;
        const { data: profileData, error: profileError } = await supabase
          .from("profiles")
          .select("tenant_id")
          .eq("id", userId)
          .single();
        if (profileError || !profileData?.tenant_id) {
          setError("Unable to load tenant information.");
          setLoading(false);
          return;
        }
        setTenantId(profileData.tenant_id);
        await fetchData(profileData.tenant_id);
      } catch (err) {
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
      const [waiversRes, clientsRes] = await Promise.all([
        supabase
          .from("health_waivers")
          .select("*")
          .eq("tenant_id", tid)
          .order("created_at", { ascending: false }),
        supabase
          .from("clients")
          .select("id, full_name")
          .eq("tenant_id", tid)
          .order("full_name"),
      ]);
      if (waiversRes.error) throw waiversRes.error;
      if (clientsRes.error) throw clientsRes.error;
      setWaivers(waiversRes.data || []);
      setClients(clientsRes.data || []);
    } catch (err: any) {
      setError(err.message || "Failed to load data.");
    } finally {
      setLoading(false);
    }
  }

  async function handleSubmit() {
    if (!tenantId) return;
    setSubmitting(true);
    setError(null);
    try {
      let ipAddr = formData.ip_address;
      if (!ipAddr) {
        try {
          const ipRes = await fetch("https://api.ipify.org?format=json");
          const ipJson = await ipRes.json();
          ipAddr = ipJson.ip || "";
        } catch {
          ipAddr = "";
        }
      }
      const payload = {
        ...formData,
        ip_address: ipAddr,
        tenant_id: tenantId,
      };
      const { error: insertError } = await supabase
        .from("health_waivers")
        .insert([payload]);
      if (insertError) throw insertError;
      await fetchData(tenantId);
      setViewMode("list");
      resetForm();
    } catch (err: any) {
      setError(err.message || "Failed to save waiver.");
    } finally {
      setSubmitting(false);
    }
  }

  function resetForm() {
    setFormData({
      client_id: "",
      submission_date: new Date().toISOString().split("T")[0],
      signature_url: "",
      has_heart_condition: false,
      has_recent_surgery: false,
      is_pregnant: false,
      has_diabetes: false,
      current_medications: "",
      injury_history: "",
      physician_clearance_required: false,
      physician_clearance_received: false,
      emergency_contact_name: "",
      emergency_contact_phone: "",
      waiver_version: "v1.0",
      ip_address: "",
    });
    setCurrentStep(1);
  }

  function handleCopyLink(waiver: HealthWaiver) {
    const link = `${window.location.origin}/waiver/${waiver.id}`;
    navigator.clipboard.writeText(link).then(() => {
      setCopySuccess(true);
      setTimeout(() => setCopySuccess(false), 2000);
    });
  }

  function handlePrint() {
    window.print();
  }

  function getClientName(clientId: string) {
    return clients.find((c) => c.id === clientId)?.full_name || clientId;
  }

  function getWaiverStatus(waiver: HealthWaiver) {
    if (waiver.physician_clearance_required && !waiver.physician_clearance_received) {
      return { label: "Clearance Pending", color: "#F59E0B" };
    }
    if (waiver.signature_url) {
      return { label: "Signed", color: ACCENT };
    }
    return { label: "Unsigned", color: "#EF4444" };
  }

  const filteredWaivers = waivers.filter((w) => {
    const name = getClientName(w.client_id).toLowerCase();
    return name.includes(searchQuery.toLowerCase());
  });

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
    textTransform: "uppercase",
    letterSpacing: "0.05em",
  };

  const checkboxRowStyle: React.CSSProperties = {
    display: "flex",
    alignItems: "center",
    gap: 10,
    padding: "10px 0",
    borderBottom: `1px solid ${BORDER}`,
  };

  if (loading) {
    return (
      <div style={{ background: BG, minHeight: "100vh", display: "flex", alignItems: "center", justifyContent: "center" }}>
        <div style={{ textAlign: "center" }}>
          <div style={{ width: 40, height: 40, border: `3px solid ${BORDER}`, borderTop: `3px solid ${ACCENT}`, borderRadius: "50%", animation: "spin 1s linear infinite", margin: "0 auto 16px" }} />
          <style>{`@keyframes spin { to { transform: rotate(360deg); } }`}</style>
          <p style={{ color: MUTED, fontSize: 14 }}>Loading waivers...</p>
        </div>
      </div>
    );
  }

  if (viewMode === "view" && selectedWaiver) {
    const status = getWaiverStatus(selectedWaiver);
    return (
      <div style={{ background: BG, minHeight: "100vh", padding: "32px 24px", fontFamily: "system-ui, sans-serif" }}>
        <div style={{ maxWidth: 800, margin: "0 auto" }}>
          <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: 32 }}>
            <div>
              <button onClick={() => { setViewMode("list"); setSelectedWaiver(null); }} style={{ background: "none", border: "none", color: MUTED, cursor: "pointer", fontSize: 14, padding: 0, marginBottom: 8 }}>
                ← Back to list
              </button>
              <h1 style={{ color: "#fff", fontSize: 24, fontWeight: 700, margin: 0 }}>Health Waiver</h1>
              <p style={{ color: MUTED, fontSize: 14, marginTop: 4 }}>
                {getClientName(selectedWaiver.client_id)} · {selectedWaiver.submission_date}
              </p>
            </div>
            <div style={{ display: "flex", gap: 12 }}>
              <button
                onClick={() => handleCopyLink(selectedWaiver)}
                style={{ background: copySuccess ? ACCENT : CARD, border: `1px solid ${BORDER}`, color: "#fff", padding: "10px 18px", borderRadius: 8, cursor: "pointer", fontSize: 13, fontWeight: 600 }}
              >
                {copySuccess ? "✓ Copied!" : "📋 Copy Link"}
              </button>
              <button
                onClick={handlePrint}
                style={{ background: CARD, border: `1px solid ${BORDER}`, color: "#fff", padding: "10px 18px", borderRadius: 8, cursor: "pointer", fontSize: 13, fontWeight: 600 }}
              >
                🖨 Print
              </button>
            </div>
          </div>

          {error && (
            <div style={{ background: "#1a0a0a", border: "1px solid #3a1a1a", borderRadius: 8, padding: "12px 16px", marginBottom: 24, color: "#EF4444", fontSize: 14 }}>
              {error}
            </div>
          )}

          <div style={{ background: CARD, border: `1px solid ${BORDER}`, borderRadius: 12, padding: 32 }}>
            <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: 28, paddingBottom: 24, borderBottom: `1px solid ${BORDER}` }}>
              <div>
                <h2 style={{ color: "#fff", fontSize: 18, fontWeight: 700, margin: 0 }}>R22 Health Screening & Liability Waiver</h2>
                <p style={{ color: MUTED, fontSize: 13, marginTop: 4 }}>Version: {selectedWaiver.waiver_version}</p>
              </div>
              <span style={{ background: `${status.color}22`, border: `1px solid ${status.color}`, color: status.color, padding: "4px 12px", borderRadius: 20, fontSize: 12, fontWeight: 600 }}>
                {status.label}
              </span>
            </div>

            <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 24, marginBottom: 28 }}>
              <div>
                <p style={{ color: MUTED, fontSize: 12, fontWeight: 600, textTransform: "uppercase", letterSpacing: "0.05em", margin: "0 0 4px" }}>Client</p>
                <p style={{ color: "#fff", fontSize: 15, margin: 0 }}>{getClientName(selectedWaiver.client_id)}</p>
              </div>
              <div>
                <p style={{ color: MUTED, fontSize: 12, fontWeight: 600, textTransform: "uppercase", letterSpacing: "0.05em", margin: "0 0 4px" }}>Submission Date</p>
                <p style={{ color: "#fff", fontSize: 15, margin: 0 }}>{selectedWaiver.submission_date}</p>
              </div>
              <div>
                <p style={{ color: MUTED, fontSize: 12, fontWeight: 600, textTransform: "uppercase", letterSpacing: "0.05em", margin: "0 0 4px" }}>Emergency Contact</p>
                <p style={{ color: "#fff", fontSize: 15, margin: 0 }}>{selectedWaiver.emergency_contact_name || "—"}</p>
              </div>
              <div>
                <p style={{ color: MUTED, fontSize: 12, fontWeight: 600, textTransform: "uppercase", letterSpacing: "0.05em", margin: "0 0 4px" }}>Emergency Phone</p>
                <p style={{ color: "#fff", fontSize: 15, margin: 0 }}>{selectedWaiver.emergency_contact_phone || "—"}</p>
              </div>
            </div>

            <div style={{ marginBottom: 28, paddingBottom: 24, borderBottom: `1px solid ${BORDER}` }}>
              <h3 style={{ color: "#fff", fontSize: 15, fontWeight: 700, marginBottom: 16 }}>Health Conditions</h3>
              <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 12 }}>
                {[
                  { label: "Heart Condition", value: selectedWaiver.has_heart_condition },
                  { label: "Recent Surgery", value: selectedWaiver.has_recent_surgery },
                  { label: "Pregnant", value: selectedWaiver.is_pregnant },
                  { label: "Diabetes", value: selectedWaiver.has_diabetes },
                ].map((item) => (
                  <div key={item.label} style={{ display: "flex", alignItems: "center", gap: 10 }}>
                    <span style={{ width: 20, height: 20, borderRadius: 4, background: item.value ? "#1a3a1a" : "#1a1a1a", border: `1px solid ${item.value ? ACCENT : BORDER}`, display: "flex", alignItems: "center", justifyContent: "center", fontSize: 12, color: item.value ? ACCENT : MUTED, flexShrink: 0 }}>
                      {item.value ? "✓" : "×"}
                    </span>
                    <span style={{ color: item.value ? "#fff" : MUTED, fontSize: 14 }}>{item.label}</span>
                  </div>
                ))}
              </div>
            </div>

            {selectedWaiver.current_medications && (
              <div style={{ marginBottom: 20 }}>
                <p style={{ color: MUTED, fontSize: 12, fontWeight: 600, textTransform: "uppercase", letterSpacing: "0.05em", margin: "0 0 8px" }}>Current Medications</p>
                <p style={{ color: "#fff", fontSize: 14, margin: 0, lineHeight: 1.6, background: "#111", padding: 12, borderRadius: 8 }}>{selectedWaiver.current_medications}</p>
              </div>
            )}

            {selectedWaiver.injury_history && (
              <div style={{ marginBottom: 20 }}>
                <p style={{ color: MUTED, fontSize: 12, fontWeight: 600, textTransform: "uppercase", letterSpacing: "0.05em", margin: "0 0 8px" }}>Injury History</p>
                <p style={{ color: "#fff", fontSize: 14, margin: 0, lineHeight: 1.6, background: "#111", padding: 12, borderRadius: 8 }}>{selectedWaiver.injury_history}</p>
              </div>
            )}

            <div style={{ paddingTop: 20, borderTop: `1px solid ${BORDER}` }}>
              <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 16 }}>
                <div>
                  <p style={{ color: MUTED, fontSize: 12, fontWeight: 600, textTransform: "uppercase", letterSpacing: "0.05em", margin: "0 0 4px" }}>Physician Clearance Required</p>
                  <p style={{ color: selectedWaiver.physician_clearance_required ? "#F59E0B" : "#fff", fontSize: 14, margin: 0 }}>
                    {selectedWaiver.physician_clearance_required ? "Yes" : "No"}
                  </p>
                </div>
                {selectedWaiver.physician_clearance_required && (
                  <div>
                    <p style={{ color: MUTED, fontSize: 12, fontWeight: 600, textTransform: "uppercase", letterSpacing: "0.05em", margin: "0 0 4px" }}>Clearance Received</p>
                    <p style={{ color: selectedWaiver.physician_clearance_received ? ACCENT : "#EF4444", fontSize: 14, margin: 0 }}>
                      {selectedWaiver.physician_clearance_received ? "Yes" : "No"}
                    </p>
                  </div>
                )}
              </div>
              {selectedWaiver.signature_url && (
                <div style={{ marginTop: 20 }}>
                  <p style={{ color: MUTED, fontSize: 12, fontWeight: 600, textTransform: "uppercase", letterSpacing: "0.05em", margin: "0 0 8px" }}>Signature</p>
                  <img src={selectedWaiver.signature_url} alt="Client signature" style={{ maxHeight: 80, border: `1px solid ${BORDER}`, borderRadius: 6, background: "#fff", padding: 8 }} />
                </div>
              )}
              <p style={{ color: MUTED, fontSize: 12, marginTop: 16, margin: "16px 0 0" }}>IP Address: {selectedWaiver.ip_address || "—"}</p>
            </div>
          </div>
        </div>
      </div>
    );
  }

  if (viewMode === "create") {
    const steps = [
      { label: "Client Info", num: 1 },
      { label: "Health Conditions", num: 2 },
      { label: "Medical Details", num: 3 },
      { label: "Emergency & Sign", num: 4 },
    ];

    return (
      <div style={{ background: BG, minHeight: "100vh", padding: "32px 24px", fontFamily: "system-ui, sans-serif" }}>
        <div style={{ maxWidth: 680, margin: "0 auto" }}>
          <button onClick={() => { setViewMode("list"); resetForm(); }} style={{ background: "none", border: "none", color: MUTED, cursor: "pointer", fontSize: 14, padding: 0, marginBottom: 24 }}>
            ← Back to list
          </button>
          <h1 style={{ color: "#fff", fontSize: 24, fontWeight: 700, margin: "0 0 32px" }}>New Health Waiver</h1>

          {/* Step indicators */}
          <div style={{ display: "flex", gap: 0, marginBottom: 40 }}>
            {steps.map((step, i) => (
              <div key={step.num} style={{ flex: 1, display: "flex", alignItems: "center" }}>
                <div style={{ display: "flex", flexDirection: "column", alignItems: "center", flex: 1 }}>
                  <div style={{
                    width: 32, height: 32, borderRadius: "50%",
                    background: currentStep === step.num ? ACCENT : currentStep > step.num ? "#134e26" : CARD,
                    border: `2px solid ${currentStep >= step.num ? ACCENT : BORDER}`,
                    display: "flex", alignItems: "center", justifyContent: "center",
                    color: currentStep >= step.num ? "#fff" : MUTED,
                    fontSize: 13, fontWeight: 700, transition: "all 0.2s",
                  }}>
                    {currentStep > step.num ? "✓" : step.num}
                  </div>
                  <span style={{ color: currentStep === step.num ? "#fff" : MUTED, fontSize: 11, marginTop: 6, textAlign: "center", fontWeight: currentStep === step.num ? 600 : 400 }}>
                    {step.label}
                  </span>
                </div>
                {i < steps.length - 1 && (
                  <div style={{ height: 2, flex: 1, background: currentStep > step.num ? ACCENT : BORDER, marginBottom: 20, maxWidth: 40 }} />
                )}
              </div>
            ))}
          </div>

          {error && (
            <div style={{ background: "#1a0a0a", border: "1px solid #3a1a1a", borderRadius: 8, padding: "12px 16px", marginBottom: 24, color: "#EF4444", fontSize: 14 }}>
              {error}
            </div>
          )}

          <div style={{ background: CARD, border: `1px solid ${BORDER}`, borderRadius: 12, padding: 32 }}>
            {currentStep === 1 && (
              <div>
                <h2 style={{ color: "#fff", fontSize: 18, fontWeight: 700, margin: "0 0 24px" }}>Client Information</h2>
                <div style={{ marginBottom: 20 }}>
                  <label style={labelStyle}>Client *</label>
                  <select
                    value={formData.client_id}
                    onChange={(e) => setFormData({ ...formData, client_id: e.target.value })}
                    style={inputStyle}
                  >
                    <option value="">Select a client...</option>
                    {clients.map((c) => (
                      <option key={c.id} value={c.id}>{c.full_name}</option>
                    ))}
                  </select>
                  {clients.length === 0 && (
                    <p style={{ color: MUTED, fontSize: 12, marginTop: 6 }}>No clients found. Add clients first.</p>
                  )}
                </div>
                <div style={{ marginBottom: 20 }}>
                  <label style={labelStyle}>Submission Date *</label>
                  <input
                    type="date"
                    value={formData.submission_date}
                    onChange={(e) => setFormData({ ...formData, submission_date: e.target.value })}
                    style={inputStyle}
                  />
                </div>
                <div style={{ marginBottom: 20 }}>
                  <label style={labelStyle}>Waiver Version</label>
                  <input
                    type="text"
                    value={formData.waiver_version}
                    onChange={(e) => setFormData({ ...formData, waiver_version: e.target.value })}
                    style={inputStyle}
                    placeholder="v1.0"
                  />
                </div>
              </div>
            )}

            {currentStep === 2 && (
              <div>
                <h2 style={{ color: "#fff", fontSize: 18, fontWeight: 700, margin: "0 0 8px" }}>Health Conditions</h2>
                <p style={{ color: MUTED, fontSize: 13, marginBottom: 24 }}>Please select all conditions that apply to the client.</p>
                {[
                  { key: "has_heart_condition", label: "Heart Condition", desc: "Any diagnosed heart or cardiovascular condition" },
                  { key: "has_recent_surgery", label: "Recent Surgery", desc: "Surgery within the last 12 months" },
                  { key: "is_pregnant", label: "Currently Pregnant", desc: "Active pregnancy" },
                  { key: "has_diabetes", label: "Diabetes", desc: "Type 1 or Type 2 diabetes" },
                ].map((item) => (
                  <div key={item.key} style={checkboxRowStyle}>
                    <input
                      type="checkbox"
                      id={item.key}
                      checked={formData[item.key as keyof typeof formData] as boolean}
                      onChange={(e) => setFormData({ ...formData, [item.key]: e.target.checked })}
                      style={{ width: 18, height: 18, accentColor: ACCENT, cursor: "pointer", flexShrink: 0 }}
                    />
                    <label htmlFor={item.key} style={{ cursor: "pointer", flex: 1 }}>
                      <span style={{ color: "#fff", fontSize: 14, display: "block", fontWeight: 600 }}>{item.label}</span>
                      <span style={{ color: MUTED, fontSize: 12 }}>{item.desc}</span>
                    </label>
                  </div>
                ))}
                <div style={{ marginTop: 24 }}>
                  <div style={{ display: "flex", alignItems: "center", gap: 10, padding: "10px 0" }}>
                    <input
                      type="checkbox"
                      id="physician_clearance_required"
                      checked={formData.physician_clearance_required}
                      onChange={(e) => setFormData({ ...formData, physician_clearance_required: e.target.checked })}
                      style={{ width: 18, height: 18, accentColor: ACCENT, cursor: "pointer", flexShrink: 0 }}
                    />
                    <label htmlFor="physician_clearance_required" style={{ cursor: "pointer", flex: 1 }}>
                      <span style={{ color: "#F59E0B", fontSize: 14, display: "block", fontWeight: 600 }}>Physician Clearance Required</span>
                      <span style={{ color: MUTED, fontSize: 12 }}>Client must obtain clearance from their doctor before training</span>
                    </label>
                  </div>
                  {formData.physician_clearance_required && (
                    <div style={{ marginLeft: 28, marginTop: 8, display: "flex", alignItems: "center", gap: 10 }}>
                      <input
                        type="checkbox"
                        id="physician_clearance_received"
                        checked={formData.physician_clearance_received}
                        onChange={(e) => setFormData({ ...formData, physician_clearance_received: e.target.checked })}
                        style={{ width: 18, height: 18, accentColor: ACCENT, cursor: "pointer" }}
                      />
                      <label htmlFor="physician_clearance_received" style={{ color: "#fff", fontSize: 14, cursor: "pointer" }}>
                        Clearance has been received
                      </label>
                    </div>
                  )}
                </div>
              </div>
            )}

            {currentStep === 3 && (
              <div>
                <h2 style={{ color: "#fff", fontSize: 18, fontWeight: 700, margin: "0 0 24px" }}>Medical Details</h2>
                <div style={{ marginBottom: 20 }}>
                  <label style={labelStyle}>Current Medications</label>
                  <textarea
                    value={formData.current_medications}
                    onChange={(e) => setFormData({ ...formData, current_medications: e.target.value })}
                    style={{ ...inputStyle, minHeight: 100, resize: "vertical" }}
                    placeholder="List all current medications, dosages, and frequency..."
                  />
                </div>
                <div style={{ marginBottom: 20 }}>
                  <label style={labelStyle}>Injury History</label>
                  <textarea
                    value={formData.injury_history}
                    onChange={(e) => setFormData({ ...formData, injury_history: e.target.value })}
                    style={{ ...inputStyle, minHeight: 120, resize: "vertical" }}
                    placeholder="Previous injuries, chronic pain areas, limitations, surgeries..."
                  />
                </div>
              </div>
            )}

            {currentStep === 4 && (
              <div>
                <h2 style={{ color: "#fff", fontSize: 18, fontWeight: 700, margin: "0 0 24px" }}>Emergency Contact & Signature</h2>
                <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 16, marginBottom: 20 }}>
                  <div>
                    <label style={labelStyle}>Emergency Contact Name *</label>
                    <input
                      type="text"
                      value={formData.emergency_contact_name}
                      onChange={(e) => setFormData({ ...formData, emergency_contact_name: e.target.value })}
                      style={inputStyle}
                      placeholder="Jane Doe"
                    />
                  </div>
                  <div>
                    <label style={labelStyle}>Emergency Contact Phone *</label>
                    <input
                      type="tel"
                      value={formData.emergency_contact_phone}
                      onChange={(e) => setFormData({ ...formData, emergency_contact_phone: e.target.value })}
                      style={inputStyle}
                      placeholder="+1 (555) 000-0000"
                    />
                  </div>
                </div>
                <div style={{ marginBottom: 20 }}>
                  <label style={labelStyle}>Signature URL</label>
                  <input
                    type="url"
                    value={formData.signature_url}
                    onChange={(e) => setFormData({ ...formData, signature_url: e.target.value })}
                    style={inputStyle}
                    placeholder="https://storage.example.com/signatures/..."
                  />
                  <p style={{ color: MUTED, fontSize: 12, marginTop: 6 }}>Upload signature image URL from your storage provider</p>
                </div>
                <div style={{ background: "#111", border: `1px solid ${BORDER}`, borderRadius: 8, padding: 16 }}>
                  <p style={{ color: "#aaa", fontSize: 13, lineHeight: 1.7, margin: 0 }}>
                    By submitting this form, the client acknowledges and agrees that they are voluntarily participating in fitness training with R22. They understand the risks involved and release R22 and its trainers from liability for any injury that may occur during training, provided there is no gross negligence. All health information provided is accurate and complete to the best of their knowledge.
                  </p>
                </div>
              </div>
            )}

            <div style={{ display: "flex", justifyContent: "space-between", marginTop: 32, paddingTop: 24, borderTop: `1px solid ${BORDER}` }}>
              <button
                onClick={() => currentStep > 1 ? setCurrentStep((currentStep - 1) as Step) : setViewMode("list")}
                style={{ background: CARD, border: `1px solid ${BORDER}`, color: "#fff", padding: "10px 20px", borderRadius: 8, cursor: "pointer", fontSize: 14, fontWeight: 600 }}
              >
                {currentStep === 1 ? "Cancel" : "← Back"}
              </button>
              {currentStep < 4 ? (
                <button
                  onClick={() => {
                    if (currentStep === 1 && !formData.client_id) {
                      setError("Please select a client before proceeding.");
                      return;
                    }
                    setError(null);
                    setCurrentStep((currentStep + 1) as Step);
                  }}
                  style={{ background: ACCENT, border: "none", color: "#fff", padding: "10px 24px", borderRadius: 8, cursor: "pointer", fontSize: 14, fontWeight: 700 }}
                >
                  Next →
                </button>
              ) : (
                <button
                  onClick={handleSubmit}
                  disabled={submitting || !formData.emergency_contact_name || !formData.emergency_contact_phone}
                  style={{ background: submitting ? MUTED : ACCENT, border: "none", color: "#fff", padding: "10px 24px", borderRadius: 8, cursor: submitting ? "not-allowed" : "pointer", fontSize: 14, fontWeight: 700, opacity: (!formData.emergency_contact_name || !formData.emergency_contact_phone) ? 0.5 : 1 }}
                >
                  {submitting ? "Saving..." : "✓ Save Waiver"}
                </button>
              )}
            </div>
          </div>
        </div>
      </div>
    );
  }

  return (
    <div style={{ background: BG, minHeight: "100vh", padding: "32px 24px", fontFamily: "system-ui, sans-serif" }}>
      <div style={{ maxWidth: 1100, margin: "0 auto" }}>
        <div style={{ display: "flex", justifyContent: "space-between", alignItems: "flex-start", marginBottom: 32 }}>
          <div>
            <h1 style={{ color: "#fff", fontSize: 28, fontWeight: 800, margin: 0 }}>Health Waivers</h1>
            <p style={{ color: MUTED, fontSize: 14, marginTop: 6 }}>Manage client health screenings and liability waivers</p>
          </div>
          <button
            onClick={() => { setViewMode("create"); resetForm(); }}
            style={{ background: ACCENT, border: "none", color: "#fff", padding: "12px 22px", borderRadius: 10, cursor: "pointer", fontSize: 14, fontWeight: 700, display: "flex", alignItems: "center", gap: 8 }}
          >
            + New Waiver
          </button>
        </div>

        {error && (
          <div style={{ background: "#1a0a0a", border: "1px solid #3a1a1a", borderRadius: 8, padding: "12px 16px", marginBottom: 24, color: "#EF4444", fontSize: 14 }}>
            {error}
          </div>
        )}

        <div style={{ display: "grid", gridTemplateColumns: "repeat(3, 1fr)", gap: 16, marginBottom: 28 }}>
          {[
            { label: "Total Waivers", value: waivers.length, color: "#fff" },
            { label: "Signed", value: waivers.filter((w) => w.signature_url).length, color: ACCENT },
            { label: "Clearance Pending", value: waivers.filter((w) => w.physician_clearance_required && !w.physician_clearance_received).length, color: "#F59E0B" },
          ].map((stat) => (
            <div key={stat.label} style={{ background: CARD, border: `1px solid ${BORDER}`, borderRadius: 10, padding: "20px 24px" }}>
              <p style={{ color: MUTED, fontSize: 12, fontWeight: 600, textTransform: "uppercase", letterSpacing: "0.05em", margin: "0 0 8px" }}>{stat.label}</p>
              <p style={{ color: stat.color, fontSize: 32, fontWeight: 800, margin: 0 }}>{stat.value}</p>
            </div>
          ))}
        </div>

        <div style={{ marginBottom: 20 }}>
          <input
            type="text"
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            placeholder="Search by client name..."
            style={{ background: CARD, border: `1px solid ${BORDER}`, borderRadius: 8, color: "#fff", padding: "10px 16px", fontSize: 14, width: "100%", maxWidth: 360, outline: "none", boxSizing: "border-box" }}
          />
        </div>

        {filteredWaivers.length === 0 ? (
          <div style={{ background: CARD, border: `1px solid ${BORDER}`, borderRadius: 12, padding: "64px 32px", textAlign: "center" }}>
            <div style={{ fontSize: 48, marginBottom: 16 }}>📋</div>
            <h3 style={{ color: "#fff", fontSize: 18, fontWeight: 700, margin: "0 0 8px" }}>
              {searchQuery ? "No matching waivers found" : "No waivers yet"}
            </h3>
            <p style={{ color: MUTED, fontSize: 14, margin: "0 0 24px" }}>
              {searchQuery ? "Try a different search term" : "Create your first health waiver to protect yourself and your clients."}
            </p>
            {!searchQuery && (
              <button
                onClick={() => { setViewMode("create"); resetForm(); }}
                style={{ background: ACCENT, border: "none", color: "#fff", padding: "12px 24px", borderRadius: 8, cursor: "pointer", fontSize: 14, fontWeight: 700 }}
              >
                + Create First Waiver
              </button>
            )}
          </div>
        ) : (
          <div style={{ background: CARD, border: `1px solid ${BORDER}`, borderRadius: 12, overflow: "hidden" }}>
            <table style={{ width: "100%", borderCollapse: "collapse" }}>
              <thead>
                <tr style={{ borderBottom: `1px solid ${BORDER}` }}>
                  {["Client", "Date", "Conditions", "Physician Clearance", "Status", "Actions"].map((h) => (
                    <th key={h} style={{ color: MUTED, fontSize: 12, fontWeight: 600, textTransform: "uppercase", letterSpacing: "0.05em", padding: "14px 16px", textAlign: "left" }}>
                      {h}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {filteredWaivers.map((waiver, idx) => {
                  const status = getWaiverStatus(waiver);
                  const conditionCount = [waiver.has_heart_condition, waiver.has_recent_surgery, waiver.is_pregnant, waiver.has_diabetes].filter(Boolean).length;
                  return (
                    <tr key={waiver.id} style={{ borderBottom: idx < filteredWaivers.length - 1 ? `1px solid ${BORDER}` : "none", transition: "background 0.15s" }}
                      onMouseEnter={(e) => (e.currentTarget.style.background = "#111")}
                      onMouseLeave={(e) => (e.currentTarget.style.background = "transparent")}
                    >
                      <td style={{ padding: "14px 16px", color: "#fff", fontSize: 14, fontWeight: 600 }}>
                        {getClientName(waiver.client_id)}
                      </td>
                      <td style={{ padding: "14px 16px", color: MUTED, fontSize: 14 }}>{waiver.submission_date}</td>
                      <td style={{ padding: "14px 16px" }}>
                        {conditionCount > 0 ? (
                          <span style={{ background: "#3a1a1a", color: "#EF4444", padding: "2px 8px", borderRadius: 20, fontSize: 12, fontWeight: 600 }}>
                            {conditionCount} flagged
                          </span>
                        ) : (
                          <span style={{ color: MUTED, fontSize: 13 }}>None</span>
                        )}
                      </td>
                      <td style={{ padding: "14px 16px" }}>
                        {waiver.physician_clearance_required ? (
                          <span style={{ color: waiver.physician_clearance_received ? ACCENT : "#F59E0B", fontSize: 13 }}>
                            {waiver.physician_clearance_received ? "✓ Received" : "⏳ Pending"}
                          </span>
                        ) : (
                          <span style={{ color: MUTED, fontSize: 13 }}>Not required</span>
                        )}
                      </td>
                      <td style={{ padding: "14px 16px" }}>
                        <span style={{ background: `${status.color}22`, border: `1px solid ${status.color}`, color: status.color, padding: "3px 10px", borderRadius: 20, fontSize: 12, fontWeight: 600 }}>
                          {status.label}
                        </span>
                      </td>
                      <td style={{ padding: "14px 16px" }}>
                        <button
                          onClick={() => { setSelectedWaiver(waiver); setViewMode("view"); }}
                          style={{ background: "none", border: `1px solid ${BORDER}`, color: "#fff", padding: "6px 14px", borderRadius: 6, cursor: "pointer", fontSize: 13, fontWeight: 600 }}
                        >
                          View
                        </button>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </div>
  );
}