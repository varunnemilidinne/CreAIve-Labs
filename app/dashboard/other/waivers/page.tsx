"use client";

import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { supabase } from "@/lib/supabase";

interface Waiver {
  waiver_id: string;
  client_id: string;
  session_id: string;
  signed_at: string;
  ip_address: string;
  signature_data: string;
  age_verified: boolean;
  medical_conditions: string;
  allergies: string;
  blood_thinners: boolean;
  pregnant: boolean;
  placement_confirmed: string;
  design_approved: boolean;
  pdf_url: string;
  tenant_id: string;
}

type Step = "list" | "create" | "view";

const STEPS = ["Client Info", "Medical", "Design Approval", "Signature"];

export default function WaiversPage() {
  const router = useRouter();
  const [tenantId, setTenantId] = useState<string | null>(null);
  const [waivers, setWaivers] = useState<Waiver[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [step, setStep] = useState<Step>("list");
  const [currentStepIndex, setCurrentStepIndex] = useState(0);
  const [selectedWaiver, setSelectedWaiver] = useState<Waiver | null>(null);
  const [saving, setSaving] = useState(false);
  const [copySuccess, setCopySuccess] = useState(false);

  const [form, setForm] = useState({
    client_id: "",
    session_id: "",
    ip_address: "",
    age_verified: false,
    medical_conditions: "",
    allergies: "",
    blood_thinners: false,
    pregnant: false,
    placement_confirmed: "",
    design_approved: false,
    signature_data: "",
    pdf_url: "",
  });

  useEffect(() => {
    async function init() {
      try {
        const { data: { user } } = await supabase.auth.getUser();
        if (!user) { router.push("/login"); return; }
        setTenantId(user.id);
        await fetchWaivers(user.id);
      } catch (e: any) {
        setError(e.message || "Failed to initialize");
        setLoading(false);
      }
    }
    init();
  }, [router]);

  async function fetchWaivers(tid: string) {
    setLoading(true);
    setError(null);
    try {
      const { data, error: err } = await supabase
        .from("consent_waivers")
        .select("*")
        .eq("tenant_id", tid)
        .order("signed_at", { ascending: false });
      if (err) throw err;
      setWaivers(data || []);
    } catch (e: any) {
      setError(e.message || "Failed to load waivers");
    } finally {
      setLoading(false);
    }
  }

  async function saveWaiver() {
    if (!tenantId) return;
    setSaving(true);
    setError(null);
    try {
      const payload = {
        waiver_id: crypto.randomUUID(),
        tenant_id: tenantId,
        signed_at: new Date().toISOString(),
        ...form,
      };
      const { error: err } = await supabase.from("consent_waivers").insert(payload);
      if (err) throw err;
      await fetchWaivers(tenantId);
      resetForm();
      setStep("list");
    } catch (e: any) {
      setError(e.message || "Failed to save waiver");
    } finally {
      setSaving(false);
    }
  }

  function resetForm() {
    setForm({
      client_id: "",
      session_id: "",
      ip_address: "",
      age_verified: false,
      medical_conditions: "",
      allergies: "",
      blood_thinners: false,
      pregnant: false,
      placement_confirmed: "",
      design_approved: false,
      signature_data: "",
      pdf_url: "",
    });
    setCurrentStepIndex(0);
  }

  function handleCopyLink(waiverId: string) {
    const link = `${window.location.origin}/waiver/${waiverId}`;
    navigator.clipboard.writeText(link).then(() => {
      setCopySuccess(true);
      setTimeout(() => setCopySuccess(false), 2000);
    });
  }

  function handlePrint() {
    window.print();
  }

  function stepValid(): boolean {
    if (currentStepIndex === 0) return form.client_id.trim() !== "" && form.session_id.trim() !== "";
    if (currentStepIndex === 1) return true;
    if (currentStepIndex === 2) return form.placement_confirmed.trim() !== "" && form.design_approved;
    if (currentStepIndex === 3) return form.signature_data.trim() !== "" && form.age_verified;
    return true;
  }

  const inputStyle = {
    width: "100%",
    padding: "10px 14px",
    background: "#030303",
    border: "1px solid #111",
    borderRadius: 8,
    color: "#fff",
    fontSize: 14,
    outline: "none",
    boxSizing: "border-box" as const,
  };

  const labelStyle = { color: "#888", fontSize: 13, marginBottom: 6, display: "block" };

  const cardStyle = {
    background: "#0a0a0a",
    border: "1px solid #111",
    borderRadius: 12,
    padding: 20,
  };

  const btnPrimary = {
    background: "#1A1A2E",
    color: "#fff",
    border: "1px solid #2a2a4e",
    borderRadius: 8,
    padding: "10px 20px",
    cursor: "pointer",
    fontSize: 14,
    fontWeight: 600,
  };

  const btnSecondary = {
    background: "transparent",
    color: "#888",
    border: "1px solid #222",
    borderRadius: 8,
    padding: "10px 20px",
    cursor: "pointer",
    fontSize: 14,
  };

  if (loading) return (
    <div style={{ background: "#030303", minHeight: "100vh", display: "flex", alignItems: "center", justifyContent: "center" }}>
      <div style={{ textAlign: "center" }}>
        <div style={{ width: 40, height: 40, border: "2px solid #1A1A2E", borderTopColor: "#4a4a8e", borderRadius: "50%", animation: "spin 1s linear infinite", margin: "0 auto 16px" }} />
        <p style={{ color: "#555", fontSize: 14 }}>Loading waivers…</p>
      </div>
      <style>{`@keyframes spin { to { transform: rotate(360deg); } }`}</style>
    </div>
  );

  if (step === "view" && selectedWaiver) return (
    <div style={{ background: "#030303", minHeight: "100vh", padding: "32px 24px", fontFamily: "system-ui, sans-serif" }}>
      <div style={{ maxWidth: 800, margin: "0 auto" }}>
        <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", marginBottom: 28 }}>
          <button onClick={() => setStep("list")} style={btnSecondary}>← Back</button>
          <h1 style={{ color: "#fff", fontSize: 22, fontWeight: 700, margin: 0 }}>Waiver Details</h1>
          <div style={{ display: "flex", gap: 10 }}>
            <button onClick={() => handleCopyLink(selectedWaiver.waiver_id)} style={btnSecondary}>
              {copySuccess ? "✓ Copied!" : "Copy Link"}
            </button>
            <button onClick={handlePrint} style={btnPrimary}>🖨 Print</button>
          </div>
        </div>

        <div style={{ ...cardStyle, marginBottom: 20 }}>
          <h3 style={{ color: "#fff", fontSize: 16, fontWeight: 600, marginBottom: 16, margin: "0 0 16px" }}>Session Info</h3>
          <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 16 }}>
            {[
              ["Client ID", selectedWaiver.client_id],
              ["Session ID", selectedWaiver.session_id],
              ["Signed At", new Date(selectedWaiver.signed_at).toLocaleString()],
              ["IP Address", selectedWaiver.ip_address || "N/A"],
            ].map(([label, value]) => (
              <div key={label}>
                <p style={{ color: "#555", fontSize: 12, margin: "0 0 4px" }}>{label}</p>
                <p style={{ color: "#fff", fontSize: 14, margin: 0 }}>{value}</p>
              </div>
            ))}
          </div>
        </div>

        <div style={{ ...cardStyle, marginBottom: 20 }}>
          <h3 style={{ color: "#fff", fontSize: 16, fontWeight: 600, margin: "0 0 16px" }}>Medical Info</h3>
          <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 16 }}>
            {[
              ["Age Verified", selectedWaiver.age_verified ? "Yes ✓" : "No ✗"],
              ["Blood Thinners", selectedWaiver.blood_thinners ? "Yes ⚠️" : "No"],
              ["Pregnant", selectedWaiver.pregnant ? "Yes ⚠️" : "No"],
              ["Design Approved", selectedWaiver.design_approved ? "Yes ✓" : "No ✗"],
            ].map(([label, value]) => (
              <div key={label}>
                <p style={{ color: "#555", fontSize: 12, margin: "0 0 4px" }}>{label}</p>
                <p style={{ color: "#fff", fontSize: 14, margin: 0 }}>{value}</p>
              </div>
            ))}
          </div>
          <div style={{ marginTop: 16 }}>
            <p style={{ color: "#555", fontSize: 12, margin: "0 0 4px" }}>Medical Conditions</p>
            <p style={{ color: "#fff", fontSize: 14, margin: 0 }}>{selectedWaiver.medical_conditions || "None reported"}</p>
          </div>
          <div style={{ marginTop: 12 }}>
            <p style={{ color: "#555", fontSize: 12, margin: "0 0 4px" }}>Allergies</p>
            <p style={{ color: "#fff", fontSize: 14, margin: 0 }}>{selectedWaiver.allergies || "None reported"}</p>
          </div>
        </div>

        <div style={{ ...cardStyle, marginBottom: 20 }}>
          <h3 style={{ color: "#fff", fontSize: 16, fontWeight: 600, margin: "0 0 16px" }}>Design & Placement</h3>
          <p style={{ color: "#555", fontSize: 12, margin: "0 0 4px" }}>Placement Confirmed</p>
          <p style={{ color: "#fff", fontSize: 14, margin: "0 0 16px" }}>{selectedWaiver.placement_confirmed || "N/A"}</p>
          {selectedWaiver.signature_data && (
            <>
              <p style={{ color: "#555", fontSize: 12, margin: "0 0 8px" }}>Signature</p>
              <div style={{ background: "#111", borderRadius: 8, padding: 16, fontFamily: "cursive", fontSize: 28, color: "#fff", textAlign: "center" }}>
                {selectedWaiver.signature_data}
              </div>
            </>
          )}
        </div>
      </div>
    </div>
  );

  if (step === "create") return (
    <div style={{ background: "#030303", minHeight: "100vh", padding: "32px 24px", fontFamily: "system-ui, sans-serif" }}>
      <div style={{ maxWidth: 640, margin: "0 auto" }}>
        <div style={{ display: "flex", alignItems: "center", marginBottom: 28, gap: 16 }}>
          <button onClick={() => { setStep("list"); resetForm(); }} style={btnSecondary}>← Cancel</button>
          <h1 style={{ color: "#fff", fontSize: 22, fontWeight: 700, margin: 0 }}>New Consent Waiver</h1>
        </div>

        <div style={{ display: "flex", gap: 8, marginBottom: 32 }}>
          {STEPS.map((s, i) => (
            <div key={s} style={{ flex: 1, textAlign: "center" }}>
              <div style={{
                height: 4,
                borderRadius: 2,
                background: i <= currentStepIndex ? "#1A1A2E" : "#111",
                marginBottom: 6,
                border: i <= currentStepIndex ? "1px solid #2a2a4e" : "1px solid #111",
              }} />
              <span style={{ fontSize: 11, color: i === currentStepIndex ? "#fff" : "#555" }}>{s}</span>
            </div>
          ))}
        </div>

        <div style={cardStyle}>
          {currentStepIndex === 0 && (
            <div style={{ display: "flex", flexDirection: "column", gap: 18 }}>
              <h3 style={{ color: "#fff", fontSize: 16, fontWeight: 600, margin: 0 }}>Client Information</h3>
              <div>
                <label style={labelStyle}>Client ID *</label>
                <input style={inputStyle} value={form.client_id} onChange={e => setForm({ ...form, client_id: e.target.value })} placeholder="client_xxx" />
              </div>
              <div>
                <label style={labelStyle}>Session ID *</label>
                <input style={inputStyle} value={form.session_id} onChange={e => setForm({ ...form, session_id: e.target.value })} placeholder="session_xxx" />
              </div>
              <div>
                <label style={labelStyle}>IP Address</label>
                <input style={inputStyle} value={form.ip_address} onChange={e => setForm({ ...form, ip_address: e.target.value })} placeholder="192.168.1.1" />
              </div>
            </div>
          )}

          {currentStepIndex === 1 && (
            <div style={{ display: "flex", flexDirection: "column", gap: 18 }}>
              <h3 style={{ color: "#fff", fontSize: 16, fontWeight: 600, margin: 0 }}>Medical Disclosure</h3>
              <div>
                <label style={labelStyle}>Medical Conditions</label>
                <textarea style={{ ...inputStyle, minHeight: 80, resize: "vertical" }} value={form.medical_conditions} onChange={e => setForm({ ...form, medical_conditions: e.target.value })} placeholder="List any relevant medical conditions..." />
              </div>
              <div>
                <label style={labelStyle}>Allergies</label>
                <textarea style={{ ...inputStyle, minHeight: 60, resize: "vertical" }} value={form.allergies} onChange={e => setForm({ ...form, allergies: e.target.value })} placeholder="List any known allergies..." />
              </div>
              <div style={{ display: "flex", flexDirection: "column", gap: 12 }}>
                {([
                  ["blood_thinners", "Currently taking blood thinners?"],
                  ["pregnant", "Currently pregnant?"],
                ] as const).map(([field, label]) => (
                  <label key={field} style={{ display: "flex", alignItems: "center", gap: 12, cursor: "pointer" }}>
                    <input type="checkbox" checked={form[field]} onChange={e => setForm({ ...form, [field]: e.target.checked })}
                      style={{ width: 18, height: 18, accentColor: "#1A1A2E" }} />
                    <span style={{ color: "#ccc", fontSize: 14 }}>{label}</span>
                  </label>
                ))}
              </div>
            </div>
          )}

          {currentStepIndex === 2 && (
            <div style={{ display: "flex", flexDirection: "column", gap: 18 }}>
              <h3 style={{ color: "#fff", fontSize: 16, fontWeight: 600, margin: 0 }}>Design & Placement</h3>
              <div>
                <label style={labelStyle}>Placement Confirmed *</label>
                <input style={inputStyle} value={form.placement_confirmed} onChange={e => setForm({ ...form, placement_confirmed: e.target.value })} placeholder="e.g. Left forearm, outer wrist" />
              </div>
              <div>
                <label style={labelStyle}>PDF/Design URL</label>
                <input style={inputStyle} value={form.pdf_url} onChange={e => setForm({ ...form, pdf_url: e.target.value })} placeholder="https://..." />
              </div>
              <label style={{ display: "flex", alignItems: "center", gap: 12, cursor: "pointer" }}>
                <input type="checkbox" checked={form.design_approved} onChange={e => setForm({ ...form, design_approved: e.target.checked })}
                  style={{ width: 18, height: 18, accentColor: "#1A1A2E" }} />
                <span style={{ color: "#ccc", fontSize: 14 }}>Client has approved the final design *</span>
              </label>
            </div>
          )}

          {currentStepIndex === 3 && (
            <div style={{ display: "flex", flexDirection: "column", gap: 18 }}>
              <h3 style={{ color: "#fff", fontSize: 16, fontWeight: 600, margin: 0 }}>Signature & Consent</h3>
              <label style={{ display: "flex", alignItems: "center", gap: 12, cursor: "pointer" }}>
                <input type="checkbox" checked={form.age_verified} onChange={e => setForm({ ...form, age_verified: e.target.checked })}
                  style={{ width: 18, height: 18, accentColor: "#1A1A2E" }} />
                <span style={{ color: "#ccc", fontSize: 14 }}>Client age verified (18+ or guardian consent obtained) *</span>
              </label>
              <div>
                <label style={labelStyle}>Digital Signature (type full name) *</label>
                <input style={{ ...inputStyle, fontFamily: "cursive", fontSize: 20, padding: "14px" }} value={form.signature_data} onChange={e => setForm({ ...form, signature_data: e.target.value })} placeholder="Client Full Name" />
                {form.signature_data && (
                  <div style={{ background: "#111", borderRadius: 8, padding: 16, marginTop: 10, textAlign: "center", fontFamily: "cursive", fontSize: 28, color: "#fff", border: "1px dashed #222" }}>
                    {form.signature_data}
                  </div>
                )}
              </div>
              {error && <p style={{ color: "#ff4444", fontSize: 13, margin: 0 }}>{error}</p>}
            </div>
          )}
        </div>

        <div style={{ display: "flex", justifyContent: "space-between", marginTop: 20 }}>
          <button
            onClick={() => setCurrentStepIndex(Math.max(0, currentStepIndex - 1))}
            style={{ ...btnSecondary, opacity: currentStepIndex === 0 ? 0.3 : 1 }}
            disabled={currentStepIndex === 0}
          >← Previous</button>
          {currentStepIndex < STEPS.length - 1 ? (
            <button onClick={() => stepValid() && setCurrentStepIndex(currentStepIndex + 1)} style={{ ...btnPrimary, opacity: stepValid() ? 1 : 0.4 }}>
              Next →
            </button>
          ) : (
            <button onClick={saveWaiver} disabled={!stepValid() || saving} style={{ ...btnPrimary, opacity: !stepValid() || saving ? 0.4 : 1 }}>
              {saving ? "Saving…" : "✓ Submit Waiver"}
            </button>
          )}
        </div>
      </div>
    </div>
  );

  return (
    <div style={{ background: "#030303", minHeight: "100vh", padding: "32px 24px", fontFamily: "system-ui, sans-serif" }}>
      <div style={{ maxWidth: 900, margin: "0 auto" }}>
        <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", marginBottom: 32 }}>
          <div>
            <h1 style={{ color: "#fff", fontSize: 26, fontWeight: 700, margin: "0 0 6px" }}>Consent Waiver Vault</h1>
            <p style={{ color: "#555", fontSize: 14, margin: 0 }}>Signed, timestamped digital waivers for every session</p>
          </div>
          <button onClick={() => { resetForm(); setStep("create"); }} style={btnPrimary}>+ New Waiver</button>
        </div>

        {error && (
          <div style={{ background: "#1a0000", border: "1px solid #330000", borderRadius: 10, padding: "14px 18px", marginBottom: 24, color: "#ff6666", fontSize: 14 }}>
            ⚠️ {error}
            <button onClick={() => tenantId && fetchWaivers(tenantId)} style={{ marginLeft: 16, color: "#ff6666", background: "none", border: "none", cursor: "pointer", textDecoration: "underline", fontSize: 13 }}>Retry</button>
          </div>
        )}

        {waivers.length === 0 && !error ? (
          <div style={{ ...cardStyle, textAlign: "center", padding: "60px 40px" }}>
            <div style={{ fontSize: 48, marginBottom: 16 }}>📋</div>
            <h3 style={{ color: "#fff", fontSize: 18, fontWeight: 600, margin: "0 0 10px" }}>No Waivers Yet</h3>
            <p style={{ color: "#555", fontSize: 14, margin: "0 0 24px" }}>Protect your business by collecting digital consent before every session.</p>
            <button onClick={() => { resetForm(); setStep("create"); }} style={btnPrimary}>Create First Waiver</button>
          </div>
        ) : (
          <div style={{ display: "flex", flexDirection: "column", gap: 12 }}>
            {waivers.map((w) => (
              <div key={w.waiver_id} style={{ ...cardStyle, display: "flex", alignItems: "center", justifyContent: "space-between", gap: 16, cursor: "pointer" }}
                onClick={() => { setSelectedWaiver(w); setStep("view"); }}
                onMouseEnter={e => (e.currentTarget.style.borderColor = "#222")}
                onMouseLeave={e => (e.currentTarget.style.borderColor = "#111")}
                role="button" tabIndex={0}>
                <div style={{ display: "flex", alignItems: "center", gap: 16, flex: 1 }}>
                  <div style={{ width: 40, height: 40, borderRadius: 10, background: "#1A1A2E", border: "1px solid #2a2a4e", display: "flex", alignItems: "center", justifyContent: "center", fontSize: 18, flexShrink: 0 }}>
                    {w.age_verified && w.design_approved ? "✅" : "⚠️"}
                  </div>
                  <div>
                    <p style={{ color: "#fff", fontSize: 14, fontWeight: 600, margin: "0 0 4px" }}>Client: {w.client_id}</p>
                    <p style={{ color: "#555", fontSize: 12, margin: 0 }}>Session: {w.session_id} · {new Date(w.signed_at).toLocaleDateString()}</p>
                  </div>
                </div>
                <div style={{ display: "flex", gap: 8, flexShrink: 0 }}>
                  {w.blood_thinners && <span style={{ background: "#1a0000", color: "#ff6666", border: "1px solid #330000", borderRadius: 6, padding: "3px 8px", fontSize: 11 }}>Blood Thinners</span>}
                  {w.pregnant && <span style={{ background: "#1a0000", color: "#ff6666", border: "1px solid #330000", borderRadius: 6, padding: "3px 8px", fontSize: 11 }}>Pregnant</span>}
                  <span style={{
                    background: w.age_verified && w.design_approved ? "#001a00" : "#1a1000",
                    color: w.age_verified && w.design_approved ? "#44cc44" : "#cc8800",
                    border: `1px solid ${w.age_verified && w.design_approved ? "#003300" : "#332200"}`,
                    borderRadius: 6, padding: "3px 10px", fontSize: 11
                  }}>
                    {w.age_verified && w.design_approved ? "Complete" : "Incomplete"}
                  </span>
                </div>
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}