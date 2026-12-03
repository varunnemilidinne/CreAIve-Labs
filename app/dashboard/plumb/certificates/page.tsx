"use client";

import { useEffect, useState, useCallback } from "react";
import { supabase } from "@/lib/supabase";
import { useRouter } from "next/navigation";

interface Certificate {
  id: string;
  certificate_id: string;
  job_id: string;
  customer_id: string;
  certificate_type: string;
  work_type: string;
  issued_date: string;
  certificate_number: string;
  issuing_authority: string;
  issued_to_customer: boolean;
  lodged_with_authority: boolean;
  lodgement_date: string | null;
  expiry_date: string | null;
  document_url: string;
  tenant_id: string;
}

const EMPTY_FORM = {
  certificate_id: "",
  job_id: "",
  customer_id: "",
  certificate_type: "",
  work_type: "",
  issued_date: "",
  certificate_number: "",
  issuing_authority: "",
  issued_to_customer: false,
  lodged_with_authority: false,
  lodgement_date: "",
  expiry_date: "",
  document_url: "",
};

export default function CertificatesPage() {
  const router = useRouter();
  const [tenantId, setTenantId] = useState<string | null>(null);
  const [certificates, setCertificates] = useState<Certificate[]>([]);
  const [filtered, setFiltered] = useState<Certificate[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [search, setSearch] = useState("");
  const [dateFrom, setDateFrom] = useState("");
  const [dateTo, setDateTo] = useState("");
  const [showModal, setShowModal] = useState(false);
  const [form, setForm] = useState({ ...EMPTY_FORM });
  const [saving, setSaving] = useState(false);
  const [deleteId, setDeleteId] = useState<string | null>(null);
  const [confirmDelete, setConfirmDelete] = useState(false);

  useEffect(() => {
    async function init() {
      const { data: { user } } = await supabase.auth.getUser();
      if (!user) { router.push("/login"); return; }
      const { data: profile, error: pe } = await supabase
        .from("profiles")
        .select("tenant_id")
        .eq("id", user.id)
        .single();
      if (pe || !profile) { setError("Could not load profile."); setLoading(false); return; }
      setTenantId(profile.tenant_id);
    }
    init();
  }, [router]);

  const fetchCertificates = useCallback(async () => {
    if (!tenantId) return;
    setLoading(true);
    setError(null);
    const { data, error: fe } = await supabase
      .from("compliance_certificates")
      .select("*")
      .eq("tenant_id", tenantId)
      .order("issued_date", { ascending: false });
    if (fe) { setError(fe.message); setLoading(false); return; }
    setCertificates(data || []);
    setLoading(false);
  }, [tenantId]);

  useEffect(() => { fetchCertificates(); }, [fetchCertificates]);

  useEffect(() => {
    let res = [...certificates];
    if (search.trim()) {
      const q = search.toLowerCase();
      res = res.filter(c =>
        c.certificate_number?.toLowerCase().includes(q) ||
        c.certificate_type?.toLowerCase().includes(q) ||
        c.work_type?.toLowerCase().includes(q) ||
        c.customer_id?.toLowerCase().includes(q) ||
        c.job_id?.toLowerCase().includes(q) ||
        c.issuing_authority?.toLowerCase().includes(q)
      );
    }
    if (dateFrom) res = res.filter(c => c.issued_date >= dateFrom);
    if (dateTo) res = res.filter(c => c.issued_date <= dateTo);
    setFiltered(res);
  }, [certificates, search, dateFrom, dateTo]);

  async function handleSave() {
    if (!tenantId) return;
    setSaving(true);
    const payload = {
      ...form,
      tenant_id: tenantId,
      lodgement_date: form.lodgement_date || null,
      expiry_date: form.expiry_date || null,
    };
    const { error: se } = await supabase.from("compliance_certificates").insert([payload]);
    if (se) { setError(se.message); setSaving(false); return; }
    setSaving(false);
    setShowModal(false);
    setForm({ ...EMPTY_FORM });
    fetchCertificates();
  }

  async function handleDelete() {
    if (!deleteId || !tenantId) return;
    const { error: de } = await supabase
      .from("compliance_certificates")
      .delete()
      .eq("id", deleteId)
      .eq("tenant_id", tenantId);
    if (de) { setError(de.message); }
    setConfirmDelete(false);
    setDeleteId(null);
    fetchCertificates();
  }

  function exportCSV() {
    if (!filtered.length) return;
    const headers = [
      "certificate_id","job_id","customer_id","certificate_type","work_type",
      "issued_date","certificate_number","issuing_authority","issued_to_customer",
      "lodged_with_authority","lodgement_date","expiry_date","document_url"
    ];
    const rows = filtered.map(c => headers.map(h => {
      const v = (c as unknown as Record<string, unknown>)[h];
      return `"${v !== null && v !== undefined ? String(v).replace(/"/g,'""') : ''}"`;
    }).join(","));
    const csv = [headers.join(","), ...rows].join("\n");
    const blob = new Blob([csv], { type: "text/csv" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url; a.download = "certificates.csv"; a.click();
    URL.revokeObjectURL(url);
  }

  const labelStyle: React.CSSProperties = { color: "#555", fontSize: 12, marginBottom: 4, display: "block" };
  const inputStyle: React.CSSProperties = {
    background: "#0a0a0a", border: "1px solid #111", color: "#fff",
    borderRadius: 6, padding: "8px 12px", width: "100%", fontSize: 14, outline: "none", boxSizing: "border-box"
  };
  const badgeStyle = (val: boolean): React.CSSProperties => ({
    display: "inline-block", padding: "2px 10px", borderRadius: 12, fontSize: 11, fontWeight: 600,
    background: val ? "rgba(14,165,233,0.15)" : "rgba(85,85,85,0.2)",
    color: val ? "#0EA5E9" : "#555"
  });

  return (
    <div style={{ background: "#030303", minHeight: "100vh", color: "#fff", fontFamily: "system-ui,sans-serif", padding: 24 }}>
      <div style={{ maxWidth: 1200, margin: "0 auto" }}>
        {/* Header */}
        <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: 24 }}>
          <div>
            <h1 style={{ fontSize: 24, fontWeight: 700, margin: 0 }}>Compliance Certificates</h1>
            <p style={{ color: "#555", margin: "4px 0 0", fontSize: 14 }}>Compliance & Certification Log — plumb</p>
          </div>
          <div style={{ display: "flex", gap: 10 }}>
            <button onClick={exportCSV} style={{ background: "#0a0a0a", border: "1px solid #111", color: "#0EA5E9", borderRadius: 8, padding: "8px 16px", cursor: "pointer", fontSize: 14 }}>
              Export CSV
            </button>
            <button onClick={() => { setForm({ ...EMPTY_FORM }); setShowModal(true); }} style={{ background: "#0EA5E9", border: "none", color: "#fff", borderRadius: 8, padding: "8px 20px", cursor: "pointer", fontWeight: 600, fontSize: 14 }}>
              + Add Certificate
            </button>
          </div>
        </div>

        {/* Filters */}
        <div style={{ display: "flex", gap: 12, marginBottom: 20, flexWrap: "wrap" }}>
          <input
            placeholder="Search certificates…"
            value={search} onChange={e => setSearch(e.target.value)}
            style={{ ...inputStyle, width: 260 }}
          />
          <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
            <span style={{ color: "#555", fontSize: 13 }}>From</span>
            <input type="date" value={dateFrom} onChange={e => setDateFrom(e.target.value)} style={{ ...inputStyle, width: 160 }} />
          </div>
          <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
            <span style={{ color: "#555", fontSize: 13 }}>To</span>
            <input type="date" value={dateTo} onChange={e => setDateTo(e.target.value)} style={{ ...inputStyle, width: 160 }} />
          </div>
          {(search || dateFrom || dateTo) && (
            <button onClick={() => { setSearch(""); setDateFrom(""); setDateTo(""); }} style={{ background: "none", border: "1px solid #111", color: "#555", borderRadius: 6, padding: "8px 14px", cursor: "pointer", fontSize: 13 }}>
              Clear
            </button>
          )}
        </div>

        {/* Error */}
        {error && (
          <div style={{ background: "rgba(239,68,68,0.1)", border: "1px solid rgba(239,68,68,0.3)", borderRadius: 8, padding: "12px 16px", marginBottom: 16, color: "#ef4444", fontSize: 14 }}>
            {error}
          </div>
        )}

        {/* Loading */}
        {loading && (
          <div style={{ textAlign: "center", padding: 80, color: "#555" }}>
            <div style={{ fontSize: 32, marginBottom: 12, animation: "spin 1s linear infinite" }}>⟳</div>
            <p>Loading certificates…</p>
          </div>
        )}

        {/* Empty */}
        {!loading && !error && filtered.length === 0 && (
          <div style={{ textAlign: "center", padding: 80, color: "#555" }}>
            <div style={{ fontSize: 48, marginBottom: 12 }}>📋</div>
            <p style={{ fontSize: 16, marginBottom: 8 }}>No certificates found</p>
            <p style={{ fontSize: 13 }}>{certificates.length === 0 ? "Add your first compliance certificate." : "Try adjusting filters."}</p>
          </div>
        )}

        {/* Table */}
        {!loading && filtered.length > 0 && (
          <div style={{ overflowX: "auto" }}>
            <table style={{ width: "100%", borderCollapse: "collapse", fontSize: 13 }}>
              <thead>
                <tr style={{ borderBottom: "1px solid #111" }}>
                  {["Cert #","Type","Work Type","Job ID","Customer ID","Issued Date","Authority","Issued To Customer","Lodged","Expiry","Actions"].map(h => (
                    <th key={h} style={{ textAlign: "left", padding: "10px 12px", color: "#555", fontWeight: 500, whiteSpace: "nowrap" }}>{h}</th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {filtered.map(c => (
                  <tr key={c.id} style={{ borderBottom: "1px solid #0a0a0a" }} onMouseEnter={e => (e.currentTarget.style.background = "#0a0a0a")} onMouseLeave={e => (e.currentTarget.style.background = "transparent")}>
                    <td style={{ padding: "10px 12px", color: "#0EA5E9", fontWeight: 600 }}>{c.certificate_number || "—"}</td>
                    <td style={{ padding: "10px 12px" }}>{c.certificate_type || "—"}</td>
                    <td style={{ padding: "10px 12px" }}>{c.work_type || "—"}</td>
                    <td style={{ padding: "10px 12px", color: "#555" }}>{c.job_id || "—"}</td>
                    <td style={{ padding: "10px 12px", color: "#555" }}>{c.customer_id || "—"}</td>
                    <td style={{ padding: "10px 12px", whiteSpace: "nowrap" }}>{c.issued_date ? new Date(c.issued_date).toLocaleDateString() : "—"}</td>
                    <td style={{ padding: "10px 12px" }}>{c.issuing_authority || "—"}</td>
                    <td style={{ padding: "10px 12px" }}><span style={badgeStyle(c.issued_to_customer)}>{c.issued_to_customer ? "Yes" : "No"}</span></td>
                    <td style={{ padding: "10px 12px" }}><span style={badgeStyle(c.lodged_with_authority)}>{c.lodged_with_authority ? "Yes" : "No"}</span></td>
                    <td style={{ padding: "10px 12px", whiteSpace: "nowrap", color: c.expiry_date && new Date(c.expiry_date) < new Date() ? "#ef4444" : "#fff" }}>
                      {c.expiry_date ? new Date(c.expiry_date).toLocaleDateString() : "—"}
                    </td>
                    <td style={{ padding: "10px 12px" }}>
                      <div style={{ display: "flex", gap: 8 }}>
                        {c.document_url && (
                          <a href={c.document_url} target="_blank" rel="noopener noreferrer" style={{ color: "#0EA5E9", fontSize: 12, textDecoration: "none" }}>View</a>
                        )}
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

      {/* Add Modal */}
      {showModal && (
        <div style={{ position: "fixed", inset: 0, background: "rgba(0,0,0,0.8)", zIndex: 50, display: "flex", alignItems: "center", justifyContent: "center", padding: 16 }}>
          <div style={{ background: "#0a0a0a", border: "1px solid #111", borderRadius: 12, padding: 28, width: "100%", maxWidth: 680, maxHeight: "90vh", overflowY: "auto" }}>
            <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: 20 }}>
              <h2 style={{ margin: 0, fontSize: 18, fontWeight: 700 }}>Add Certificate</h2>
              <button onClick={() => setShowModal(false)} style={{ background: "none", border: "none", color: "#555", cursor: "pointer", fontSize: 22 }}>×</button>
            </div>
            <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 16 }}>
              {[
                ["certificate_id","Certificate ID","text"],["job_id","Job ID","text"],
                ["customer_id","Customer ID","text"],["certificate_number","Certificate Number","text"],
                ["certificate_type","Certificate Type","text"],["work_type","Work Type","text"],
                ["issuing_authority","Issuing Authority","text"],["issued_date","Issued Date","date"],
                ["lodgement_date","Lodgement Date","date"],["expiry_date","Expiry Date","date"],
              ].map(([key, label, type]) => (
                <div key={key}>
                  <label style={labelStyle}>{label}</label>
                  <input
                    type={type} value={(form as Record<string, unknown>)[key as string] as string || ""}
                    onChange={e => setForm(f => ({ ...f, [key as string]: e.target.value }))}
                    style={inputStyle}
                  />
                </div>
              ))}
              <div style={{ gridColumn: "1 / -1" }}>
                <label style={labelStyle}>Document URL</label>
                <input type="url" value={form.document_url} onChange={e => setForm(f => ({ ...f, document_url: e.target.value }))} style={inputStyle} />
              </div>
              <div style={{ display: "flex", alignItems: "center", gap: 10 }}>
                <input type="checkbox" id="issued_to_customer" checked={form.issued_to_customer} onChange={e => setForm(f => ({ ...f, issued_to_customer: e.target.checked }))} style={{ accentColor: "#0EA5E9" }} />
                <label htmlFor="issued_to_customer" style={{ color: "#fff", fontSize: 14, cursor: "pointer" }}>Issued to Customer</label>
              </div>
              <div style={{ display: "flex", alignItems: "center", gap: 10 }}>
                <input type="checkbox" id="lodged_with_authority" checked={form.lodged_with_authority} onChange={e => setForm(f => ({ ...f, lodged_with_authority: e.target.checked }))} style={{ accentColor: "#0EA5E9" }} />
                <label htmlFor="lodged_with_authority" style={{ color: "#fff", fontSize: 14, cursor: "pointer" }}>Lodged with Authority</label>
              </div>
            </div>
            <div style={{ display: "flex", gap: 10, marginTop: 24, justifyContent: "flex-end" }}>
              <button onClick={() => setShowModal(false)} style={{ background: "none", border: "1px solid #111", color: "#555", borderRadius: 8, padding: "9px 20px", cursor: "pointer" }}>Cancel</button>
              <button onClick={handleSave} disabled={saving} style={{ background: "#0EA5E9", border: "none", color: "#fff", borderRadius: 8, padding: "9px 24px", cursor: saving ? "not-allowed" : "pointer", fontWeight: 600, opacity: saving ? 0.7 : 1 }}>
                {saving ? "Saving…" : "Save Certificate"}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Confirm Delete */}
      {confirmDelete && (
        <div style={{ position: "fixed", inset: 0, background: "rgba(0,0,0,0.8)", zIndex: 50, display: "flex", alignItems: "center", justifyContent: "center" }}>
          <div style={{ background: "#0a0a0a", border: "1px solid #111", borderRadius: 12, padding: 28, width: 360, textAlign: "center" }}>
            <div style={{ fontSize: 36, marginBottom: 12 }}>🗑️</div>
            <h3 style={{ margin: "0 0 8px", fontSize: 17 }}>Delete Certificate?</h3>
            <p style={{ color: "#555", fontSize: 14, marginBottom: 24 }}>This action cannot be undone.</p>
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