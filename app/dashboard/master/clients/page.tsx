"use client"

import { useEffect, useState } from "react"
import { supabase } from "@/lib/supabase"
import { Plus, ArrowLeft, Check, Copy, Trash2, Settings, ChevronRight, Users, Building2, Phone, Mail } from "lucide-react"

const ACCENT = "#800000"

type Step = 1 | 2 | 3 | 4

const BUSINESS_TYPES = [
  { id: "restaurant",  label: "Restaurant",     icon: "" },
  { id: "grooming",    label: "Pet Grooming",    icon: "" },
  { id: "contractor",  label: "Contractor",      icon: "" },
  { id: "landscaping", label: "Landscaping",     icon: "" },
  { id: "spa",         label: "Spa & Wellness",  icon: "" },
  { id: "clinic",      label: "Clinic / Medical",icon: "" },
]

const FEATURES = [
  { key: "aiCalls",  label: "AI Phone Calls",    desc: "AI handles inbound calls",    icon: "" },
  { key: "sms",      label: "SMS Campaigns",      desc: "Bulk SMS to customers",       icon: "" },
  { key: "social",   label: "Social Media",       desc: "Auto-post to IG / FB",        icon: "" },
  { key: "reviews",  label: "Review Requests",    desc: "Auto-send Google review asks",icon: "" },
  { key: "rebook",   label: "Rebook Reminders",   desc: "Bring customers back",        icon: "" },
  { key: "brain",    label: "AI Brain",           desc: "Business intelligence",       icon: "" },
]

interface Tenant {
  id: string; name: string; business_type: string
  phone: string | null; email?: string | null; created_at: string
}

const inp: React.CSSProperties = {
  width: "100%", background: "#111", border: "1px solid #222", borderRadius: 8,
  padding: "10px 12px", color: "#fff", fontSize: 13, outline: "none", boxSizing: "border-box",
}
const lbl: React.CSSProperties = { fontSize: 11, color: "#555", fontWeight: 700, marginBottom: 5, display: "block" }

function StepDot({ n, current, done }: { n: number; current: Step; done: boolean }) {
  const active = n === current
  const past = n < current || done
  return (
    <div style={{ display: "flex", alignItems: "center", gap: 6 }}>
      <div style={{
        width: 28, height: 28, borderRadius: "50%", display: "flex", alignItems: "center", justifyContent: "center",
        background: past ? ACCENT : active ? "#1a0000" : "#111",
        border: `2px solid ${past || active ? ACCENT : "#222"}`,
        fontSize: 12, fontWeight: 800, color: past ? "#fff" : active ? ACCENT : "#333",
      }}>
        {past && n < current ? <Check size={13} /> : n}
      </div>
    </div>
  )
}

export default function ClientsPage() {
  const [view, setView] = useState<"list" | "wizard" | "success">("list")
  const [step, setStep] = useState<Step>(1)
  const [tenants, setTenants] = useState<Tenant[]>([])
  const [loading, setLoading] = useState(true)
  const [saving, setSaving] = useState(false)
  const [authToken, setAuthToken] = useState("")
  const [copiedField, setCopiedField] = useState<string | null>(null)

  // Form state
  const [info, setInfo] = useState({ businessName: "", businessType: "", email: "", phone: "", googleReviewLink: "" })
  const [features, setFeatures] = useState({ aiCalls: false, sms: false, social: false, reviews: false, rebook: false, brain: false })
  const [integrations, setIntegrations] = useState({
    retellApiKey: "", retellAgentId: "",
    twilioAccountSid: "", twilioAuthToken: "", twilioPhoneNumber: "",
    instagramAccessToken: "", instagramUserId: "",
    facebookAccessToken: "", facebookPageId: "",
  })

  // Success result
  const [result, setResult] = useState<{ email: string; setupLink: string | null; loginUrl: string; smsSent: boolean; name: string } | null>(null)

  useEffect(() => {
    supabase.auth.getSession().then(async ({ data }) => {
      const tok = data.session?.access_token ?? ""
      setAuthToken(tok)
      const res = await fetch("/api/admin/tenants", { headers: { authorization: `Bearer ${tok}` } })
      const json = await res.json()
      setTenants(json.tenants ?? [])
      setLoading(false)
    })
  }, [])

  function copy(text: string, field: string) {
    navigator.clipboard.writeText(text)
    setCopiedField(field)
    setTimeout(() => setCopiedField(null), 2000)
  }

  async function handleSubmit() {
    setSaving(true)
    try {
      const res = await fetch("/api/admin/onboard", {
        method: "POST",
        headers: { "Content-Type": "application/json", authorization: `Bearer ${authToken}` },
        body: JSON.stringify({ ...info, features, integrations }),
      })
      const data = await res.json()
      if (data.error) { alert(data.error); setSaving(false); return }
      setResult({ ...data.credentials, smsSent: data.smsSent, name: info.businessName })
      setTenants(prev => [...prev, { id: data.tenant.id, name: info.businessName, business_type: info.businessType, phone: info.phone, email: info.email, created_at: new Date().toISOString() }])
      setView("success")
    } catch (e: any) {
      alert(e.message)
    }
    setSaving(false)
  }

  async function deleteTenant(t: Tenant) {
    if (!confirm(`Delete "${t.name}"? This cannot be undone.`)) return
    await fetch("/api/admin/create-client", {
      method: "DELETE",
      headers: { "Content-Type": "application/json", authorization: `Bearer ${authToken}` },
      body: JSON.stringify({ tenantId: t.id }),
    })
    setTenants(prev => prev.filter(x => x.id !== t.id))
  }

  function resetWizard() {
    setStep(1)
    setInfo({ businessName: "", businessType: "", email: "", phone: "", googleReviewLink: "" })
    setFeatures({ aiCalls: false, sms: false, social: false, reviews: false, rebook: false, brain: false })
    setIntegrations({ retellApiKey: "", retellAgentId: "", twilioAccountSid: "", twilioAuthToken: "", twilioPhoneNumber: "", instagramAccessToken: "", instagramUserId: "", facebookAccessToken: "", facebookPageId: "" })
    setResult(null)
  }

  const canNext1 = !!(info.businessName && info.businessType && info.email)

  //  SUCCESS VIEW 
  if (view === "success" && result) {
    return (
      <div style={{ padding: "24px 20px", maxWidth: 520, margin: "0 auto" }}>
        <div style={{ textAlign: "center", marginBottom: 32 }}>
          <div style={{ fontSize: 48, marginBottom: 12 }}></div>
          <div style={{ fontSize: 22, fontWeight: 900, color: "#fff" }}>{result.name} is live!</div>
          <div style={{ fontSize: 13, color: "#555", marginTop: 6 }}>
            Account created · {result.smsSent ? "SMS sent " : "SMS not sent"}
          </div>
        </div>

        <div style={{ background: "#0a0a0a", border: "1px solid #1a1a1a", borderRadius: 16, padding: 20, marginBottom: 16 }}>
          <div style={{ fontSize: 12, fontWeight: 700, color: "#555", textTransform: "uppercase", letterSpacing: 0.5, marginBottom: 16 }}>Login Credentials</div>
          {[
            { label: "Login URL", value: result.loginUrl, field: "url" },
            { label: "Email", value: result.email, field: "email" },
            { label: "Set-password link (one-time, share only with the client)", value: result.setupLink ?? "Not available: client can use Forgot password", field: "password" },
          ].map(row => (
            <div key={row.field} style={{ display: "flex", alignItems: "center", justifyContent: "space-between", padding: "10px 0", borderBottom: "1px solid #111" }}>
              <div>
                <div style={{ fontSize: 11, color: "#444", marginBottom: 3 }}>{row.label}</div>
                <div style={{ fontSize: 13, color: "#fff", fontFamily: "monospace", fontWeight: 600 }}>{row.value}</div>
              </div>
              <button onClick={() => copy(row.value, row.field)}
                style={{ background: copiedField === row.field ? "#50c8a020" : "#111", border: `1px solid ${copiedField === row.field ? "#50c8a040" : "#222"}`, borderRadius: 8, padding: "6px 12px", color: copiedField === row.field ? "#50c8a0" : "#555", fontSize: 11, fontWeight: 700, cursor: "pointer", display: "flex", alignItems: "center", gap: 4 }}>
                {copiedField === row.field ? <Check size={11} /> : <Copy size={11} />}
                {copiedField === row.field ? "Copied" : "Copy"}
              </button>
            </div>
          ))}
        </div>

        <div style={{ background: "#50c8a010", border: "1px solid #50c8a030", borderRadius: 12, padding: "12px 16px", marginBottom: 24, fontSize: 12, color: "#50c8a0" }}>
          {result.smsSent
            ? ` Welcome SMS sent to ${info.phone} with a one-time set-password link`
            : "Share the credentials above with your client to get them started"}
        </div>

        <div style={{ display: "flex", gap: 10 }}>
          <button onClick={() => { resetWizard(); setView("wizard") }}
            style={{ flex: 1, background: ACCENT, border: "none", borderRadius: 10, padding: "13px 0", color: "#fff", fontSize: 14, fontWeight: 700, cursor: "pointer" }}>
            + Add Another Client
          </button>
          <button onClick={() => { resetWizard(); setView("list") }}
            style={{ flex: 1, background: "#111", border: "1px solid #222", borderRadius: 10, padding: "13px 0", color: "#888", fontSize: 14, fontWeight: 700, cursor: "pointer" }}>
            View All Clients
          </button>
        </div>
      </div>
    )
  }

  //  WIZARD VIEW 
  if (view === "wizard") {
    return (
      <div style={{ padding: "24px 20px", maxWidth: 560, margin: "0 auto" }}>
        {/* Header */}
        <div style={{ display: "flex", alignItems: "center", gap: 12, marginBottom: 28 }}>
          <button onClick={() => { resetWizard(); setView("list") }}
            style={{ background: "#111", border: "1px solid #222", borderRadius: 8, padding: "8px 12px", color: "#888", cursor: "pointer", display: "flex", alignItems: "center", gap: 6, fontSize: 13 }}>
            <ArrowLeft size={13} /> Back
          </button>
          <div>
            <div style={{ fontSize: 16, fontWeight: 800, color: "#fff" }}>Onboard New Client</div>
            <div style={{ fontSize: 11, color: "#555" }}>Fill in details — we handle the rest</div>
          </div>
        </div>

        {/* Step indicators */}
        <div style={{ display: "flex", alignItems: "center", gap: 0, marginBottom: 28 }}>
          {[
            { n: 1, label: "Business" },
            { n: 2, label: "Features" },
            { n: 3, label: "Integrations" },
            { n: 4, label: "Review" },
          ].map((s, idx) => (
            <div key={s.n} style={{ display: "flex", alignItems: "center", flex: idx < 3 ? 1 : undefined }}>
              <div style={{ display: "flex", flexDirection: "column", alignItems: "center", gap: 4 }}>
                <StepDot n={s.n as Step} current={step} done={step > s.n} />
                <span style={{ fontSize: 9, fontWeight: 700, color: step === s.n ? ACCENT : step > s.n ? "#888" : "#333", textTransform: "uppercase", letterSpacing: 0.4 }}>{s.label}</span>
              </div>
              {idx < 3 && <div style={{ flex: 1, height: 1, background: step > s.n ? ACCENT : "#1a1a1a", margin: "0 4px", marginBottom: 18 }} />}
            </div>
          ))}
        </div>

        {/* STEP 1: Business Info */}
        {step === 1 && (
          <div>
            <div style={{ fontSize: 16, fontWeight: 800, color: "#fff", marginBottom: 4 }}>Business Details</div>
            <div style={{ fontSize: 12, color: "#555", marginBottom: 20 }}>Basic info about the new client</div>

            <div style={{ display: "flex", flexDirection: "column", gap: 14 }}>
              <div>
                <label style={lbl}>Business Name *</label>
                <input value={info.businessName} onChange={e => setInfo(p => ({ ...p, businessName: e.target.value }))}
                  placeholder="e.g. Smith's Barbershop" style={inp} />
              </div>

              <div>
                <label style={lbl}>Business Type *</label>
                <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 8 }}>
                  {BUSINESS_TYPES.map(bt => (
                    <button key={bt.id} onClick={() => setInfo(p => ({ ...p, businessType: bt.id }))}
                      style={{
                        background: info.businessType === bt.id ? "#1a0000" : "#0a0a0a",
                        border: `1.5px solid ${info.businessType === bt.id ? ACCENT : "#1a1a1a"}`,
                        borderRadius: 10, padding: "10px 12px", cursor: "pointer",
                        display: "flex", alignItems: "center", gap: 8, textAlign: "left",
                      }}>
                      <span style={{ fontSize: 18 }}>{bt.icon}</span>
                      <span style={{ fontSize: 12, fontWeight: 600, color: info.businessType === bt.id ? "#fff" : "#666" }}>{bt.label}</span>
                    </button>
                  ))}
                </div>
              </div>

              <div>
                <label style={lbl}>Owner Email *</label>
                <input type="email" value={info.email} onChange={e => setInfo(p => ({ ...p, email: e.target.value }))}
                  placeholder="owner@business.com" style={inp} />
              </div>

              <div>
                <label style={lbl}>Phone Number (for SMS welcome)</label>
                <input type="tel" value={info.phone} onChange={e => setInfo(p => ({ ...p, phone: e.target.value }))}
                  placeholder="+1 (555) 000-0000" style={inp} />
              </div>

              <div>
                <label style={lbl}>Google Review Link (optional)</label>
                <input value={info.googleReviewLink} onChange={e => setInfo(p => ({ ...p, googleReviewLink: e.target.value }))}
                  placeholder="https://g.page/r/..." style={inp} />
              </div>
            </div>

            <button onClick={() => setStep(2)} disabled={!canNext1}
              style={{ width: "100%", marginTop: 24, background: canNext1 ? ACCENT : "#111", border: canNext1 ? "none" : "1px solid #222", borderRadius: 10, padding: "14px 0", color: canNext1 ? "#fff" : "#333", fontSize: 14, fontWeight: 700, cursor: canNext1 ? "pointer" : "not-allowed", display: "flex", alignItems: "center", justifyContent: "center", gap: 8 }}>
              Continue <ChevronRight size={16} />
            </button>
          </div>
        )}

        {/* STEP 2: Features */}
        {step === 2 && (
          <div>
            <div style={{ fontSize: 16, fontWeight: 800, color: "#fff", marginBottom: 4 }}>Enable Features</div>
            <div style={{ fontSize: 12, color: "#555", marginBottom: 20 }}>Pick what this client gets access to</div>

            <div style={{ display: "flex", flexDirection: "column", gap: 8 }}>
              {FEATURES.map(f => {
                const on = features[f.key as keyof typeof features]
                return (
                  <button key={f.key} onClick={() => setFeatures(p => ({ ...p, [f.key]: !on }))}
                    style={{ background: on ? "#1a0000" : "#0a0a0a", border: `1.5px solid ${on ? ACCENT : "#1a1a1a"}`, borderRadius: 12, padding: "14px 16px", cursor: "pointer", display: "flex", alignItems: "center", gap: 14, textAlign: "left" }}>
                    <span style={{ fontSize: 22, flexShrink: 0 }}>{f.icon}</span>
                    <div style={{ flex: 1 }}>
                      <div style={{ fontSize: 13, fontWeight: 700, color: on ? "#fff" : "#666" }}>{f.label}</div>
                      <div style={{ fontSize: 11, color: "#444", marginTop: 2 }}>{f.desc}</div>
                    </div>
                    <div style={{ width: 40, height: 22, borderRadius: 11, background: on ? ACCENT : "#222", position: "relative", flexShrink: 0 }}>
                      <div style={{ position: "absolute", top: 2, left: on ? 20 : 2, width: 18, height: 18, borderRadius: "50%", background: "#fff", transition: "left 0.15s" }} />
                    </div>
                  </button>
                )
              })}
            </div>

            <div style={{ display: "flex", gap: 10, marginTop: 24 }}>
              <button onClick={() => setStep(1)}
                style={{ flex: 1, background: "#111", border: "1px solid #222", borderRadius: 10, padding: "13px 0", color: "#888", fontSize: 13, fontWeight: 700, cursor: "pointer" }}>
                Back
              </button>
              <button onClick={() => setStep(3)}
                style={{ flex: 2, background: ACCENT, border: "none", borderRadius: 10, padding: "13px 0", color: "#fff", fontSize: 14, fontWeight: 700, cursor: "pointer", display: "flex", alignItems: "center", justifyContent: "center", gap: 8 }}>
                Continue <ChevronRight size={16} />
              </button>
            </div>
          </div>
        )}

        {/* STEP 3: Integrations */}
        {step === 3 && (
          <div>
            <div style={{ fontSize: 16, fontWeight: 800, color: "#fff", marginBottom: 4 }}>API Integrations</div>
            <div style={{ fontSize: 12, color: "#555", marginBottom: 20 }}>Paste their API keys — skip anything you don't have yet</div>

            <div style={{ display: "flex", flexDirection: "column", gap: 18 }}>
              {/* Retell */}
              <div style={{ background: "#0a0a0a", border: "1px solid #1a1a1a", borderRadius: 12, padding: "14px 16px" }}>
                <div style={{ fontSize: 12, fontWeight: 800, color: "#888", textTransform: "uppercase", letterSpacing: 0.5, marginBottom: 12 }}> AI Phone (Retell)</div>
                <div style={{ display: "flex", flexDirection: "column", gap: 10 }}>
                  <div><label style={lbl}>Retell API Key</label><input value={integrations.retellApiKey} onChange={e => setIntegrations(p => ({ ...p, retellApiKey: e.target.value }))} placeholder="key_..." style={inp} /></div>
                  <div><label style={lbl}>Agent ID</label><input value={integrations.retellAgentId} onChange={e => setIntegrations(p => ({ ...p, retellAgentId: e.target.value }))} placeholder="agent_..." style={inp} /></div>
                </div>
              </div>

              {/* Twilio */}
              <div style={{ background: "#0a0a0a", border: "1px solid #1a1a1a", borderRadius: 12, padding: "14px 16px" }}>
                <div style={{ fontSize: 12, fontWeight: 800, color: "#888", textTransform: "uppercase", letterSpacing: 0.5, marginBottom: 12 }}> SMS (Twilio)</div>
                <div style={{ display: "flex", flexDirection: "column", gap: 10 }}>
                  <div><label style={lbl}>Account SID</label><input value={integrations.twilioAccountSid} onChange={e => setIntegrations(p => ({ ...p, twilioAccountSid: e.target.value }))} placeholder="AC..." style={inp} /></div>
                  <div><label style={lbl}>Auth Token</label><input value={integrations.twilioAuthToken} onChange={e => setIntegrations(p => ({ ...p, twilioAuthToken: e.target.value }))} placeholder="Auth token..." style={{ ...inp, letterSpacing: 2 }} /></div>
                  <div><label style={lbl}>Phone Number</label><input value={integrations.twilioPhoneNumber} onChange={e => setIntegrations(p => ({ ...p, twilioPhoneNumber: e.target.value }))} placeholder="+15551234567" style={inp} /></div>
                </div>
              </div>

              {/* Social */}
              <div style={{ background: "#0a0a0a", border: "1px solid #1a1a1a", borderRadius: 12, padding: "14px 16px" }}>
                <div style={{ fontSize: 12, fontWeight: 800, color: "#888", textTransform: "uppercase", letterSpacing: 0.5, marginBottom: 12 }}> Social Media</div>
                <div style={{ display: "flex", flexDirection: "column", gap: 10 }}>
                  <div><label style={lbl}>Instagram Access Token</label><input value={integrations.instagramAccessToken} onChange={e => setIntegrations(p => ({ ...p, instagramAccessToken: e.target.value }))} placeholder="IGQV..." style={inp} /></div>
                  <div><label style={lbl}>Instagram User ID</label><input value={integrations.instagramUserId} onChange={e => setIntegrations(p => ({ ...p, instagramUserId: e.target.value }))} placeholder="17841400..." style={inp} /></div>
                  <div><label style={lbl}>Facebook Page Token</label><input value={integrations.facebookAccessToken} onChange={e => setIntegrations(p => ({ ...p, facebookAccessToken: e.target.value }))} placeholder="EAA..." style={inp} /></div>
                  <div><label style={lbl}>Facebook Page ID</label><input value={integrations.facebookPageId} onChange={e => setIntegrations(p => ({ ...p, facebookPageId: e.target.value }))} placeholder="123456789" style={inp} /></div>
                </div>
              </div>
            </div>

            <div style={{ display: "flex", gap: 10, marginTop: 24 }}>
              <button onClick={() => setStep(2)}
                style={{ flex: 1, background: "#111", border: "1px solid #222", borderRadius: 10, padding: "13px 0", color: "#888", fontSize: 13, fontWeight: 700, cursor: "pointer" }}>
                Back
              </button>
              <button onClick={() => setStep(4)}
                style={{ flex: 2, background: ACCENT, border: "none", borderRadius: 10, padding: "13px 0", color: "#fff", fontSize: 14, fontWeight: 700, cursor: "pointer", display: "flex", alignItems: "center", justifyContent: "center", gap: 8 }}>
                Review <ChevronRight size={16} />
              </button>
            </div>
          </div>
        )}

        {/* STEP 4: Review & Submit */}
        {step === 4 && (
          <div>
            <div style={{ fontSize: 16, fontWeight: 800, color: "#fff", marginBottom: 4 }}>Review & Create</div>
            <div style={{ fontSize: 12, color: "#555", marginBottom: 20 }}>Confirm everything looks right</div>

            {/* Summary cards */}
            <div style={{ display: "flex", flexDirection: "column", gap: 10, marginBottom: 24 }}>
              <div style={{ background: "#0a0a0a", border: "1px solid #1a1a1a", borderRadius: 12, padding: "14px 16px" }}>
                <div style={{ fontSize: 11, fontWeight: 700, color: "#555", textTransform: "uppercase", marginBottom: 10 }}>Business</div>
                <div style={{ fontSize: 15, fontWeight: 800, color: "#fff" }}>{info.businessName}</div>
                <div style={{ fontSize: 12, color: "#666", marginTop: 4, textTransform: "capitalize" }}>{info.businessType} · {info.email}</div>
                {info.phone && <div style={{ fontSize: 12, color: "#666", marginTop: 2 }}>{info.phone}</div>}
              </div>

              <div style={{ background: "#0a0a0a", border: "1px solid #1a1a1a", borderRadius: 12, padding: "14px 16px" }}>
                <div style={{ fontSize: 11, fontWeight: 700, color: "#555", textTransform: "uppercase", marginBottom: 10 }}>Features Enabled</div>
                <div style={{ display: "flex", flexWrap: "wrap", gap: 6 }}>
                  {Object.entries(features).filter(([, v]) => v).map(([k]) => {
                    const f = FEATURES.find(x => x.key === k)
                    return f ? <span key={k} style={{ fontSize: 11, fontWeight: 700, background: "#1a0000", border: "1px solid #2a0000", borderRadius: 6, padding: "3px 10px", color: "#e05555" }}>{f.icon} {f.label}</span> : null
                  })}
                  {Object.values(features).every(v => !v) && <span style={{ fontSize: 12, color: "#333" }}>None selected</span>}
                </div>
              </div>

              <div style={{ background: "#0a0a0a", border: "1px solid #1a1a1a", borderRadius: 12, padding: "14px 16px" }}>
                <div style={{ fontSize: 11, fontWeight: 700, color: "#555", textTransform: "uppercase", marginBottom: 10 }}>Integrations</div>
                {[
                  { label: "Retell", ok: !!(integrations.retellApiKey && integrations.retellAgentId) },
                  { label: "Twilio", ok: !!(integrations.twilioAccountSid && integrations.twilioAuthToken) },
                  { label: "Instagram", ok: !!(integrations.instagramAccessToken && integrations.instagramUserId) },
                  { label: "Facebook", ok: !!(integrations.facebookAccessToken && integrations.facebookPageId) },
                ].map(row => (
                  <div key={row.label} style={{ display: "flex", alignItems: "center", gap: 8, marginBottom: 6 }}>
                    <span style={{ fontSize: 12, color: row.ok ? "#50c8a0" : "#333" }}>{row.ok ? "" : ""}</span>
                    <span style={{ fontSize: 12, color: row.ok ? "#fff" : "#333" }}>{row.label}</span>
                  </div>
                ))}
              </div>

              <div style={{ background: "#50c8a010", border: "1px solid #50c8a025", borderRadius: 12, padding: "12px 16px" }}>
                <div style={{ fontSize: 12, color: "#50c8a0", fontWeight: 600 }}>What happens next:</div>
                <div style={{ fontSize: 11, color: "#50c8a080", marginTop: 6, lineHeight: 1.6 }}>
                   Account created; the client sets their own password from a one-time link<br />
                  {info.phone ? ` Welcome SMS sent to ${info.phone} with a one-time set-password link` : " No phone — credentials shown here only"}<br />
                   All selected features enabled immediately
                </div>
              </div>
            </div>

            <div style={{ display: "flex", gap: 10 }}>
              <button onClick={() => setStep(3)}
                style={{ flex: 1, background: "#111", border: "1px solid #222", borderRadius: 10, padding: "13px 0", color: "#888", fontSize: 13, fontWeight: 700, cursor: "pointer" }}>
                Back
              </button>
              <button onClick={handleSubmit} disabled={saving}
                style={{ flex: 2, background: ACCENT, border: "none", borderRadius: 10, padding: "13px 0", color: "#fff", fontSize: 14, fontWeight: 700, cursor: saving ? "not-allowed" : "pointer", opacity: saving ? 0.7 : 1, display: "flex", alignItems: "center", justifyContent: "center", gap: 8 }}>
                {saving ? "Creating Account..." : " Create & Send"}
              </button>
            </div>
          </div>
        )}
      </div>
    )
  }

  //  LIST VIEW 
  return (
    <div style={{ padding: "24px 20px", maxWidth: 860, margin: "0 auto" }}>
      {/* Header */}
      <div style={{ display: "flex", alignItems: "flex-start", justifyContent: "space-between", marginBottom: 24, flexWrap: "wrap", gap: 12 }}>
        <div>
          <h1 style={{ fontSize: 22, fontWeight: 900, margin: 0 }}>Client Management</h1>
          <p style={{ color: "#555", fontSize: 13, marginTop: 4 }}>Onboard and manage all your business clients</p>
        </div>
        <button onClick={() => { resetWizard(); setView("wizard") }}
          style={{ background: ACCENT, border: "none", borderRadius: 10, padding: "10px 18px", color: "#fff", fontSize: 13, fontWeight: 700, cursor: "pointer", display: "flex", alignItems: "center", gap: 8 }}>
          <Plus size={14} /> Onboard New Client
        </button>
      </div>

      {/* Stats */}
      <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(120px,1fr))", gap: 10, marginBottom: 24 }}>
        {[
          { label: "Total Clients",  value: tenants.length,                                                       color: "#fff"     },
          { label: "Restaurants",   value: tenants.filter(t => t.business_type === "restaurant").length,           color: "#4a9edd"  },
          { label: "Grooming",      value: tenants.filter(t => t.business_type === "grooming").length,             color: "#c47a2b"  },
          { label: "Contractors",   value: tenants.filter(t => t.business_type === "contractor").length,           color: "#50c8a0"  },
          { label: "Landscaping",   value: tenants.filter(t => t.business_type === "landscaping").length,          color: "#22c55e"  },
          { label: "Spa",           value: tenants.filter(t => t.business_type === "spa").length,                  color: "#9b6dca"  },
          { label: "Clinic",        value: tenants.filter(t => t.business_type === "clinic").length,               color: "#0ea5e9"  },
        ].map(s => (
          <div key={s.label} style={{ background: "#0a0a0a", border: "1px solid #111", borderRadius: 12, padding: "14px 16px" }}>
            <div style={{ fontSize: 22, fontWeight: 900, color: s.color }}>{s.value}</div>
            <div style={{ fontSize: 10, color: "#444", fontWeight: 700, textTransform: "uppercase", letterSpacing: 0.4, marginTop: 2 }}>{s.label}</div>
          </div>
        ))}
      </div>

      {/* Client list */}
      {loading ? (
        <div style={{ color: "#555", fontSize: 13, padding: 40, textAlign: "center" }}>Loading clients...</div>
      ) : tenants.length === 0 ? (
        <div style={{ background: "#0a0a0a", border: "1px dashed #1a1a1a", borderRadius: 16, padding: 60, textAlign: "center" }}>
          <div style={{ fontSize: 40, marginBottom: 12 }}></div>
          <div style={{ fontSize: 15, fontWeight: 700, color: "#555", marginBottom: 8 }}>No clients yet</div>
          <div style={{ fontSize: 12, color: "#333", marginBottom: 20 }}>Onboard your first client to get started</div>
          <button onClick={() => { resetWizard(); setView("wizard") }}
            style={{ background: ACCENT, border: "none", borderRadius: 10, padding: "12px 24px", color: "#fff", fontSize: 13, fontWeight: 700, cursor: "pointer" }}>
            + Onboard First Client
          </button>
        </div>
      ) : (
        <div style={{ display: "flex", flexDirection: "column", gap: 8 }}>
          {tenants.map(t => {
            const bt = BUSINESS_TYPES.find(b => b.id === t.business_type)
            return (
              <div key={t.id} style={{ background: "#0a0a0a", border: "1px solid #1a1a1a", borderRadius: 14, padding: "16px 18px", display: "flex", alignItems: "center", gap: 14 }}>
                <div style={{ width: 42, height: 42, borderRadius: 10, background: "#111", display: "flex", alignItems: "center", justifyContent: "center", fontSize: 20, flexShrink: 0 }}>
                  {bt?.icon ?? ""}
                </div>
                <div style={{ flex: 1, minWidth: 0 }}>
                  <div style={{ fontSize: 14, fontWeight: 800, color: "#fff" }}>{t.name}</div>
                  <div style={{ fontSize: 12, color: "#555", marginTop: 3, display: "flex", alignItems: "center", gap: 10, flexWrap: "wrap" }}>
                    <span style={{ textTransform: "capitalize" }}>{t.business_type}</span>
                    {t.email && <span style={{ display: "flex", alignItems: "center", gap: 3 }}><Mail size={10} /> {t.email}</span>}
                    {t.phone && <span style={{ display: "flex", alignItems: "center", gap: 3 }}><Phone size={10} /> {t.phone}</span>}
                  </div>
                </div>
                <div style={{ display: "flex", gap: 6, flexShrink: 0 }}>
                  <a href="/dashboard/master/setup" style={{ background: "#111", border: "1px solid #222", borderRadius: 8, padding: "7px 12px", color: "#888", fontSize: 11, fontWeight: 700, cursor: "pointer", textDecoration: "none", display: "flex", alignItems: "center", gap: 5 }}>
                    <Settings size={11} /> Settings
                  </a>
                  <button onClick={() => deleteTenant(t)}
                    style={{ background: "#1a0000", border: "1px solid #2a0000", borderRadius: 8, padding: "7px 10px", color: "#e05555", cursor: "pointer" }}>
                    <Trash2 size={11} />
                  </button>
                </div>
              </div>
            )
          })}
        </div>
      )}
    </div>
  )
}
