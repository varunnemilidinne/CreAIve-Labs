"use client";

import { useEffect, useState, useCallback } from "react";
import { useRouter } from "next/navigation";
import { supabase } from "@/lib/supabase";

interface Variation {
  variation_id: string;
  job_id: string;
  description: string;
  additional_cost: number;
  submitted_at: string;
  approved_by_customer: boolean;
  approval_timestamp: string | null;
  approval_method: string;
  technician_id: string;
  notes: string;
}

const APPROVAL_METHODS = ["Email", "SMS", "In Person", "Phone", "Signed Form", "Pending"];

function formatCurrency(n: number) {
  return new Intl.NumberFormat("en-AU", { style: "currency", currency: "AUD" }).format(n);
}

function formatDate(d: string | null) {
  if (!d) return "—";
  return new Date(d).toLocaleDateString("en-AU", { day: "2-digit", month: "short", year: "numeric" });
}

function formatDateTime(d: string | null) {
  if (!d) return "—";
  return new Date(d).toLocaleString("en-AU", { day: "2-digit", month: "short", year: "numeric", hour: "2-digit", minute: "2-digit" });
}

function exportCSV(data: Variation[]) {
  const headers = ["variation_id", "job_id", "description", "additional_cost", "submitted_at", "approved_by_customer", "approval_timestamp", "approval_method", "technician_id", "notes"];
  const rows = data.map(v => headers.map(h => {
    const val = (v as any)[h];
    if (typeof val === "string" && val.includes(",")) return `"${val}"`;
    return val ?? "";
  }).join(","));
  const csv = [headers.join(","), ...rows].join("\n");
  const blob = new Blob([csv], { type: "text/csv" });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = `variations-${new Date().toISOString().slice(0, 10)}.csv`;
  a.click();
  URL.revokeObjectURL(url);
}

const emptyForm = (): Omit<Variation, "variation_id"> => ({
  job_id: "",
  description: "",
  additional_cost: 0,
  submitted_at: new Date().toISOString().slice(0, 16),
  approved_by_customer: false,
  approval_timestamp: null,
  approval_method: "Pending",
  technician_id: "",
  notes: "",
});

export default function VariationsPage() {
  const router = useRouter();
  const [tenantId, setTenantId] = useState<string | null>(null);
  const [variations, setVariations] = useState<Variation[]>([]);
  const [filtered, setFiltered] = useState<Variation[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [search, setSearch] = useState("");
  const [dateFrom, setDateFrom] = useState("");
  const [dateTo, setDateTo] = useState("");
  const [showModal, setShowModal] = useState(false);
  const [form, setForm] = useState<Omit<Variation, "variation_id">>(emptyForm());
  const [saving, setSaving] = useState(false);
  const [saveError, setSaveError] = useState<string | null>(null);
  const [deleteId, setDeleteId] = useState<string | null>(null);

  useEffect(() => {
    async function init() {
      const { data: { user } } = await supabase.auth.getUser();
      if (!user) { router.push("/login"); return; }
      setTenantId(user.id);
    }
    init();
  }, [router]);

  useEffect(() => {
    if (!tenantId) return;
    fetchVariations();
  }, [tenantId]);

  async function fetchVariations() {
    setLoading(true);
    setError(null);
    try {
      const { data, error: err } = await supabase
        .from("job_variations")
        .select("*")
        .eq("tenant_id", tenantId)
        .order("submitted_at", { ascending: false });
      if (err) throw err;
      setVariations(data || []);
    } catch (e: any) {
      setError(e.message || "Failed to load variations");
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    let result = [...variations];
    if (search.trim()) {
      const q = search.toLowerCase();
      result = result.filter(v =>
        v.job_id.toLowerCase().includes(q) ||
        v.description.toLowerCase().includes(q) ||
        v.technician_id.toLowerCase().includes(q) ||
        v.notes.toLowerCase().includes(q)
      );
    }
    if (dateFrom) result = result.filter(v => new Date(v.submitted_at) >= new Date(dateFrom));
    if (dateTo) result = result.filter(v => new Date(v.submitted_at) <= new Date(dateTo + "T23:59:59"));
    setFiltered(result);
  }, [search, dateFrom, dateTo, variations]);

  function openModal() {
    setForm(emptyForm());
    setSaveError(null);
    setShowModal(true);
  }

  async function handleSave() {
    if (!tenantId) return;
    if (!form.job_id.trim()) { setSaveError("Job ID is required"); return; }
    if (!form.description.trim()) { setSaveError("Description is required"); return; }
    setSaving(true);
    setSaveError(null);
    try {
      const payload = {
        ...form,
        variation_id: crypto.randomUUID(),
        tenant_id: tenantId,
        additional_cost: Number(form.additional_cost),
        submitted_at: form.submitted_at ? new Date(form.submitted_at).toISOString() : new Date().toISOString(),
        approval_timestamp: form.approved_by_customer && form.approval_timestamp ? new Date(form.approval_timestamp).toISOString() : null,
      };
      const { error: err } = await supabase.from("job_variations").insert([payload]);
      if (err) throw err;
      setShowModal(false);
      await fetchVariations();
    } catch (e: any) {
      setSaveError(e.message || "Save failed");
    } finally {
      setSaving(false);
    }
  }

  async function handleDelete(id: string) {
    try {
      const { error: err } = await supabase
        .from("job_variations")
        .delete()
        .eq("variation_id", id)
        .eq("tenant_id", tenantId);
      if (err) throw err;
      setDeleteId(null);
      await fetchVariations();
    } catch (e: any) {
      alert("Delete failed: " + e.message);
    }
  }

  const totalCost = filtered.reduce((sum, v) => sum + (Number(v.additional_cost) || 0), 0);
  const approvedCount = filtered.filter(v => v.approved_by_customer).length;

  const inputStyle = {
    width: "100%",
    background: "#030303",
    border: "1px solid #111",
    borderRadius: 8,
    padding: "10px 12px",
    color: "#fff",
    fontSize: 14,
    outline: "none",
    boxSizing: "border-box" as const,
  };

  const labelStyle = {
    display: "block" as const,
    color: "#555",
    fontSize: 12,
    marginBottom: 6,
    fontWeight: 500 as const,
  };

  return (
    <div style={{ background: "#030303", minHeight: "100vh", color: "#fff", fontFamily: "system-ui, -apple-system, sans-serif" }}>
      {/* Header */}
      <div style={{ padding: "32px 32px 0", display: "flex", justifyContent: "space-between", alignItems: "flex-start", flexWrap: "wrap", gap: 16 }}>
        <div>
          <h1 style={{ fontSize: 28, fontWeight: 700, margin: 0 }}>Variations</h1>
          <p style={{ color: "#555", margin: "6px 0 0", fontSize: 14 }}>Scope change log — track every approved variation</p>
        </div>
        <div style={{ display: "flex", gap: 10 }}>
          <button
            onClick={() => exportCSV(filtered)}
            style={{ background: "#0a0a0a", color: "#0EA5E9", border: "1px solid #0EA5E9", borderRadius: 8, padding: "10px 18px", fontWeight: 600, fontSize: 14, cursor: "pointer" }}
          >
            Export CSV
          </button>
          <button
            onClick={openModal}
            style={{ background: "#0EA5E9", color: "#fff", border: "none", borderRadius: 8, padding: "10px 20px", fontWeight: 600, fontSize: 14, cursor: "pointer" }}
          >
            + Add Variation
          </button>
        </div>
      </div>

      {/* Stats */}
      <div style={{ padding: "24px 32px 0", display: "grid", gridTemplateColumns: "repeat(3, 1fr)", gap: 16, maxWidth: 600 }}>
        {[
          { label: "Total Variations", value: filtered.length },
          { label: "Approved", value: `${approvedCount} / ${filtered.length}` },
          { label: "Total Value", value: formatCurrency(totalCost) },
        ].map(stat => (
          <div key={stat.label} style={{ background: "#0a0a0a", border: "1px solid #111", borderRadius: 10, padding: "16px 20px" }}>
            <p style={{ color: "#555", fontSize: 11, margin: "0 0 6px", textTransform: "uppercase", letterSpacing: "0.05em" }}>{stat.label}</p>
            <p style={{ color: "#0EA5E9", fontSize: 20, fontWeight: 700, margin: 0 }}>{stat.value}</p>
          </div>
        ))}
      </div>

      {/* Filters */}
      <div style={{ padding: "20px 32px 0", display: "flex", gap: 12, flexWrap: "wrap" }}>
        <input
          type="text"
          placeholder="Search job ID, description, technician..."
          value={search}
          onChange={e => setSearch(e.target.value)}
          style={{ ...inputStyle, width: 300, flex: "1 1 200px" }}
        />
        <input type="date" value={dateFrom} onChange={e => setDateFrom(e.target.value)}
          style={{ ...inputStyle, width: 160, flex: "0 0 auto" }} />
        <input type="date" value={dateTo} onChange={e => setDateTo(e.target.value)}
          style={{ ...inputStyle, width: 160, flex: "0 0 auto" }} />
        {(search || dateFrom || dateTo) && (
          <button
            onClick={() => { setSearch(""); setDateFrom(""); setDateTo(""); }}
            style={{ background: "none", border: "1px solid #111", borderRadius: 8, color: "#555", padding: "10px 14px", cursor: "pointer", fontSize: 13 }}
          >
            Clear
          </button>
        )}
      </div>

      {/* Content */}
      <div style={{ padding: 32 }}>
        {loading && (
          <div style={{ display: "flex", justifyContent: "center", alignItems: "center", height: 300 }}>
            <div style={{ width: 40, height: 40, border: "3px solid #111", borderTop: "3px solid #0EA5E9", borderRadius: "50%", animation: "spin 0.8s linear infinite" }} />
            <style>{`@keyframes spin{to{transform:rotate(360deg)}}`}</style>
          </div>
        )}

        {!loading && error && (
          <div style={{ background: "#0a0a0a", border: "1px solid #7f1d1d", borderRadius: 10, padding: 24, textAlign: "center" }}>
            <p style={{ color: "#ef4444", fontSize: 16, margin: 0 }}>⚠ {error}</p>
            <button onClick={fetchVariations} style={{ marginTop: 12, background: "#0EA5E9", color: "#fff", border: "none", borderRadius: 6, padding: "8px 16px", cursor: "pointer" }}>Retry</button>
          </div>
        )}

        {!loading && !error && filtered.length === 0 && (
          <div style={{ background: "#0a0a0a", border: "1px dashed #111", borderRadius: 16, padding: 60, textAlign: "center" }}>
            <div style={{ fontSize: 48, marginBottom: 16 }}>📋</div>
            <h3 style={{ color: "#fff", margin: "0 0 8px", fontSize: 20 }}>No variations found</h3>
            <p style={{ color: "#555", margin: "0 0 24px", fontSize: 14 }}>
              {search || dateFrom || dateTo
                ? "Try adjusting your search or date filters."
                : "Start logging scope changes to ensure you can charge for extra work."}
            </p>
            {!search && !dateFrom && !dateTo && (
              <button onClick={openModal} style={{ background: "#0EA5E9", color: "#fff", border: "none", borderRadius: 8, padding: "10px 24px", fontWeight: 600, fontSize: 14, cursor: "pointer" }}>
                Log First Variation
              </button>
            )}
          </div>
        )}

        {!loading && !error && filtered.length > 0 && (
          <div style={{ display: "flex", flexDirection: "column", gap: 12 }}>
            {filtered.map(v => (
              <div key={v.variation_id} style={{ background: "#0a0a0a", border: "1px solid #111", borderRadius: 12, padding: "20px 24px" }}>
                <div style={{ display: "flex", justifyContent: "space-between", alignItems: "flex-start", flexWrap: "wrap", gap: 12 }}>
                  <div style={{ flex: 1, minWidth: 0 }}>
                    <div style={{ display: "flex", gap: 10, alignItems: "center", flexWrap: "wrap", marginBottom: 8 }}>
                      <span style={{ color: "#0EA5E9", fontWeight: 700, fontSize: 13 }}>Job: {v.job_id}</span>
                      <span style={{
                        background: v.approved_by_customer ? "#052e16" : "#1c1917",
                        color: v.approved_by_customer ? "#10b981" : "#f59e0b",
                        border: `1px solid ${v.approved_by_customer ? "#10b981" : "#f59e0b"}`,
                        borderRadius: 20,
                        padding: "2px 10px",
                        fontSize: 11,
                        fontWeight: 700,
                      }}>
                        {v.approved_by_customer ? "✓ APPROVED" : "PENDING"}
                      </span>
                      {v.approval_method && v.approval_method !== "Pending" && (
                        <span style={{ background: "#0a0a0a", border: "1px solid #111", color: "#555", borderRadius: 20, padding: "2px 10px", fontSize: 11 }}>
                          via {v.approval_method}
                        </span>
                      )}
                    </div>
                    <p style={{ margin: "0 0 8px", fontSize: 15, color: "#fff", fontWeight: 500 }}>{v.description}</p>
                    {v.notes && <p style={{ margin: "0 0 8px", fontSize: 13, color: "#555" }}>{v.notes}</p>}
                    <div style={{ display: "flex", gap: 20, flexWrap: "wrap" }}>
                      <span style={{ color: "#555", fontSize: 12 }}>Submitted: {formatDateTime(v.submitted_at)}</span>
                      {v.approval_timestamp && <span style={{ color: "#555", fontSize: 12 }}>Approved: {formatDateTime(v.approval_timestamp)}</span>}
                      {v.technician_id && <span style={{ color: "#555", fontSize: 12 }}>Technician: {v.technician_id}</span>}
                    </div>
                  </div>
                  <div style={{ display: "flex", alignItems: "flex-start", gap: 16 }}>
                    <div style={{ textAlign: "right" }}>
                      <p style={{ color: "#555", fontSize: 11, margin: "0 0 4px", textTransform: "uppercase" }}>Additional Cost</p>
                      <p style={{ color: "#0EA5E9", fontSize: 22, fontWeight: 700, margin: 0 }}>{formatCurrency(v.additional_cost)}</p>
                    </div>
                    <button
                      onClick={() => setDeleteId(v.variation_id)}
                      style={{ background: "#7f1d1d22", color: "#ef4444", border: "1px solid #7f1d1d", borderRadius: 6, padding: "6px 12px", cursor: "pointer", fontSize: 12, marginTop: 4 }}
                    >
                      Delete
                    </button>
                  </div>
                </div>
              </div>
            ))}
          </div>
        )}
      </div>

      {/* Delete Confirm Modal */}
      {deleteId && (
        <div style={{ position: "fixed", inset: 0, background: "rgba(0,0,0,0.85)", zIndex: 1000, display: "flex", alignItems: "center", justifyContent: "center", padding: 24 }}>
          <div style={{ background: "#0a0a0a", border: "1px solid #7f1d1d", borderRadius: 16, padding: 32, maxWidth: 400, width: "100%", textAlign: "center" }}>
            <div style={{ fontSize: 40, marginBottom: 16 }}>🗑</div>
            <h3 style={{ margin: "0 0 10px", fontSize: 18 }}>Delete Variation?</h3>
            <p style={{ color: "#555", margin: "0 0 24px", fontSize: 14 }}>This action cannot be undone. The variation record will be permanently removed.</p>
            <div style={{ display: "flex", gap: 12, justifyContent: "center" }}>
              <button onClick={() => setDeleteId(null)} style={{ background: "#111", color: "#555", border: "1px solid #111", borderRadius: 8, padding: "10px 24px", cursor: "pointer", fontWeight: 600 }}>Cancel</button>
              <button onClick={() => handleDelete(deleteId)} style={{ background: "#ef4444", color: "#fff", border: "none", borderRadius: 8, padding: "10px 24px", cursor: "pointer", fontWeight: 600 }}>Delete</button>
            </div>
          </div>
        </div>
      )}

      {/* Add Modal */}
      {showModal && (
        <div style={{ position: "fixed", inset: 0, background: "rgba(0,0,0,0.85)", zIndex: 1000, display: "flex", alignItems: "flex-end", justifyContent: "center" }}>
          <div style={{ background: "#0a0a0a", border: "1px solid #111", borderTopLeftRadius: 20, borderTopRightRadius: 20, width: "100%", maxWidth: 680, maxHeight: "90vh", overflow: "auto" }}>
            <div style={{ padding: "20px 24px", borderBottom: "1px solid #111", display: "flex", justifyContent: "space-between", alignItems: "center", position: "sticky", top: 0, background: "#0a0a0a", zIndex: 1 }}>
              <h2 style={{ margin: 0, fontSize: 18, fontWeight: 600 }}>Log Variation</h2>
              <button onClick={() => { setShowModal(false); setSaveError(null); }} style={{ background: "none", border: "none", color: "#555", cursor: "pointer", fontSize: 20 }}>✕</button>
            </div>
            <div style={{ padding: 24, display: "grid", gridTemplateColumns: "1fr 1fr", gap: 16 }}>
              {saveError && (
                <div style={{ gridColumn: "1/-1", background: "#7f1d1d22", border: "1px solid #7f1d1d", borderRadius: 8, padding: 12 }}>
                  <p style={{ color: "#ef4444", margin: 0, fontSize: 13 }}>⚠ {saveError}</p>
                </div>
              )}

              <div>
                <label style={labelStyle}>Job ID *</label>
                <input style={inputStyle} placeholder="e.g. JOB-001" value={form.job_id} onChange={e => setForm(f => ({ ...f, job_id: e.target.value }))} />
              </div>
              <div>
                <label style={labelStyle}>Technician ID</label>
                <input style={inputStyle} placeholder="e.g. TECH-01" value={form.technician_id} onChange={e => setForm(f => ({ ...f, technician_id: e.target.value }))} />
              </div>
              <div style={{ gridColumn: "1/-1" }}>
                <label style={labelStyle}>Description *</label>
                <textarea
                  rows={3}
                  placeholder="Describe the scope change..."
                  value={form.description}
                  onChange={e => setForm(f => ({ ...f, description: e.target.value }))}
                  style={{ ...inputStyle, resize: "vertical" as const }}
                />
              </div>
              <div>
                <label style={labelStyle}>Additional Cost ($)</label>
                <input type="number" step="0.01" min="0" style={inputStyle} value={form.additional_cost} onChange={e => setForm(f => ({ ...f, additional_cost: parseFloat(e.target.value) || 0 }))} />
              </div>
              <div>
                <label style={labelStyle}>Submitted At</label>
                <input type="datetime-local" style={inputStyle} value={form.submitted_at} onChange={e => setForm(f => ({ ...f, submitted_at: e.target.value }))} />
              </div>
              <div>
                <label style={labelStyle}>Approval Method</label>
                <select style={inputStyle} value={form.approval_method} onChange={e => setForm(f => ({ ...f, approval_method: e.target.value }))}>
                  {APPROVAL_METHODS.map(m => <option key={m}>{m}</option>)}
                </select>
              </div>
              <div>
                <label style={labelStyle}>Approval Timestamp</label>
                <input type="datetime-local" style={inputStyle} value={form.approval_timestamp || ""} onChange={e => setForm(f => ({ ...f, approval_timestamp: e.target.value || null }))} />
              </div>
              <div style={{ gridColumn: "1/-1" }}>
                <label style={labelStyle}>Notes</label>
                <textarea
                  rows={2}
                  placeholder="Any additional notes..."
                  value={form.notes}
                  onChange={e => setForm(f => ({ ...f, notes: e.target.value }))}
                  style={{ ...inputStyle, resize: "vertical" as const }}
                />
              </div>
              <div style={{ gridColumn: "1/-1" }}>
                <label style={{ display: "flex", alignItems: "center", gap: 10, cursor: "pointer" }}>
                  <input
                    type="checkbox"
                    checked={form.approved_by_customer}
                    onChange={e => setForm(f => ({ ...f, approved_by_customer: e.target.checked }))}
                    style={{ accentColor: "#0EA5E9", width: 16, height: 16 }}
                  />
                  <span style={{ color: "#aaa", fontSize: 14 }}>Approved by customer</span>
                </label>
              </div>
              <div style={{ gridColumn: "1/-1" }}>
                <button
                  onClick={handleSave}
                  disabled={saving}
                  style={{ width: "100%", background: saving ? "#111" : "#0EA5E9", color: saving ? "#555" : "#fff", border: "none", borderRadius: 8, padding: "13px", fontWeight: 600, fontSize: 15, cursor: saving ? "not-allowed" : "pointer" }}
                >
                  {saving ? "Saving..." : "Save Variation"}
                </button>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}