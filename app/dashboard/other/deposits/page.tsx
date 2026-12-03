"use client"

import { supabase } from "@/lib/supabase";
import { useEffect, useState, useCallback } from "react";
import { useRouter } from "next/navigation";

interface DepositEntry {
  id: string;
  deposit_id: string;
  client_id: string;
  session_id: string;
  amount: number;
  paid_at: string;
  payment_method: string;
  status: string;
  forfeited: boolean;
  forfeiture_reason: string;
  applied_to_invoice_id: string;
  refunded: boolean;
  refunded_at: string;
  refund_amount: number;
  notes: string;
  tenant_id: string;
  created_at: string;
}

const PAYMENT_METHODS = ["cash", "card", "bank_transfer", "paypal", "venmo", "zelle", "other"];
const STATUSES = ["pending", "paid", "partially_refunded", "fully_refunded", "forfeited", "applied"];

export default function DepositsPage() {
  const router = useRouter();
  const [tenantId, setTenantId] = useState<string | null>(null);
  const [deposits, setDeposits] = useState<DepositEntry[]>([]);
  const [filtered, setFiltered] = useState<DepositEntry[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [search, setSearch] = useState("");
  const [dateFrom, setDateFrom] = useState("");
  const [dateTo, setDateTo] = useState("");
  const [showModal, setShowModal] = useState(false);
  const [deleteConfirm, setDeleteConfirm] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);

  const emptyForm = {
    deposit_id: "",
    client_id: "",
    session_id: "",
    amount: "",
    paid_at: "",
    payment_method: "card",
    status: "pending",
    forfeited: false,
    forfeiture_reason: "",
    applied_to_invoice_id: "",
    refunded: false,
    refunded_at: "",
    refund_amount: "",
    notes: "",
  };
  const [form, setForm] = useState(emptyForm);

  useEffect(() => {
    const init = async () => {
      const { data: { user } } = await supabase.auth.getUser();
      if (!user) { router.push("/login"); return; }
      setTenantId(user.id);
    };
    init();
  }, [router]);

  const fetchDeposits = useCallback(async () => {
    if (!tenantId) return;
    setLoading(true);
    setError(null);
    try {
      const { data, error: err } = await supabase
        .from("deposit_ledger")
        .select("*")
        .eq("tenant_id", tenantId)
        .order("paid_at", { ascending: false });
      if (err) throw err;
      setDeposits(data || []);
    } catch (e: unknown) {
      setError(e instanceof Error ? e.message : "Failed to load deposits");
    } finally {
      setLoading(false);
    }
  }, [tenantId]);

  useEffect(() => {
    if (tenantId) fetchDeposits();
  }, [tenantId, fetchDeposits]);

  useEffect(() => {
    let result = [...deposits];
    if (search.trim()) {
      const s = search.toLowerCase();
      result = result.filter(d =>
        d.deposit_id?.toLowerCase().includes(s) ||
        d.client_id?.toLowerCase().includes(s) ||
        d.session_id?.toLowerCase().includes(s) ||
        d.payment_method?.toLowerCase().includes(s) ||
        d.status?.toLowerCase().includes(s) ||
        d.notes?.toLowerCase().includes(s)
      );
    }
    if (dateFrom) {
      result = result.filter(d => d.paid_at && d.paid_at >= dateFrom);
    }
    if (dateTo) {
      const end = dateTo + "T23:59:59";
      result = result.filter(d => d.paid_at && d.paid_at <= end);
    }
    setFiltered(result);
  }, [deposits, search, dateFrom, dateTo]);

  const handleSubmit = async () => {
    if (!tenantId) return;
    setFormError(null);
    if (!form.deposit_id.trim()) { setFormError("Deposit ID is required"); return; }
    if (!form.client_id.trim()) { setFormError("Client ID is required"); return; }
    if (!form.amount || isNaN(Number(form.amount)) || Number(form.amount) <= 0) { setFormError("Valid amount is required"); return; }
    if (!form.paid_at) { setFormError("Paid at date is required"); return; }
    setSubmitting(true);
    try {
      const payload = {
        deposit_id: form.deposit_id.trim(),
        client_id: form.client_id.trim(),
        session_id: form.session_id.trim() || null,
        amount: parseFloat(form.amount),
        paid_at: new Date(form.paid_at).toISOString(),
        payment_method: form.payment_method,
        status: form.status,
        forfeited: form.forfeited,
        forfeiture_reason: form.forfeiture_reason.trim() || null,
        applied_to_invoice_id: form.applied_to_invoice_id.trim() || null,
        refunded: form.refunded,
        refunded_at: form.refunded && form.refunded_at ? new Date(form.refunded_at).toISOString() : null,
        refund_amount: form.refunded && form.refund_amount ? parseFloat(form.refund_amount) : null,
        notes: form.notes.trim() || null,
        tenant_id: tenantId,
      };
      const { error: err } = await supabase.from("deposit_ledger").insert([payload]);
      if (err) throw err;
      setShowModal(false);
      setForm(emptyForm);
      await fetchDeposits();
    } catch (e: unknown) {
      setFormError(e instanceof Error ? e.message : "Failed to save deposit");
    } finally {
      setSubmitting(false);
    }
  };

  const handleDelete = async (id: string) => {
    if (!tenantId) return;
    try {
      const { error: err } = await supabase
        .from("deposit_ledger")
        .delete()
        .eq("id", id)
        .eq("tenant_id", tenantId);
      if (err) throw err;
      setDeleteConfirm(null);
      await fetchDeposits();
    } catch (e: unknown) {
      setError(e instanceof Error ? e.message : "Failed to delete entry");
    }
  };

  const exportCSV = () => {
    if (filtered.length === 0) return;
    const headers = [
      "deposit_id","client_id","session_id","amount","paid_at","payment_method",
      "status","forfeited","forfeiture_reason","applied_to_invoice_id",
      "refunded","refunded_at","refund_amount","notes"
    ];
    const rows = filtered.map(d => [
      d.deposit_id, d.client_id, d.session_id || "",
      d.amount, d.paid_at, d.payment_method, d.status,
      d.forfeited ? "yes" : "no", d.forfeiture_reason || "",
      d.applied_to_invoice_id || "", d.refunded ? "yes" : "no",
      d.refunded_at || "", d.refund_amount ?? "", d.notes || ""
    ]);
    const csv = [headers, ...rows].map(r => r.map(v => `"${String(v).replace(/"/g, '""')}"`).join(",")).join("\n");
    const blob = new Blob([csv], { type: "text/csv" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `deposits_${new Date().toISOString().split("T")[0]}.csv`;
    a.click();
    URL.revokeObjectURL(url);
  };

  const totalDeposited = filtered.reduce((sum, d) => sum + (d.amount || 0), 0);
  const totalForfeited = filtered.filter(d => d.forfeited).reduce((sum, d) => sum + (d.amount || 0), 0);
  const totalRefunded = filtered.reduce((sum, d) => sum + (d.refund_amount || 0), 0);

  const statusColor = (s: string) => {
    if (s === "paid" || s === "applied") return "#22c55e";
    if (s === "forfeited") return "#ef4444";
    if (s === "pending") return "#f59e0b";
    if (s === "fully_refunded") return "#3b82f6";
    if (s === "partially_refunded") return "#a855f7";
    return "#555";
  };

  const fmt = (v: number) => `$${v.toFixed(2)}`;
  const fmtDate = (s: string) => {
    if (!s) return "—";
    try { return new Date(s).toLocaleDateString("en-US", { year: "numeric", month: "short", day: "numeric" }); }
    catch { return s; }
  };

  return (
    <div style={{ minHeight: "100vh", background: "#030303", color: "#e5e5e5", fontFamily: "system-ui, sans-serif" }}>
      {/* Header */}
      <div style={{ background: "#0a0a0a", borderBottom: "1px solid #111", padding: "24px 32px", display: "flex", alignItems: "center", justifyContent: "space-between", flexWrap: "wrap", gap: 12 }}>
        <div>
          <div style={{ fontSize: 11, color: "#555", textTransform: "uppercase", letterSpacing: 2, marginBottom: 4 }}>TATI</div>
          <h1 style={{ margin: 0, fontSize: 22, fontWeight: 700, color: "#fff" }}>Deposit & Cancellation Ledger</h1>
          <p style={{ margin: "4px 0 0", fontSize: 13, color: "#555" }}>Compliance log — track, reconcile, and audit all deposit activity</p>
        </div>
        <div style={{ display: "flex", gap: 10 }}>
          <button
            onClick={exportCSV}
            style={{ padding: "10px 18px", background: "#111", border: "1px solid #222", borderRadius: 8, color: "#aaa", fontSize: 13, cursor: "pointer", display: "flex", alignItems: "center", gap: 6 }}
          >
            ↓ Export CSV
          </button>
          <button
            onClick={() => { setShowModal(true); setForm(emptyForm); setFormError(null); }}
            style={{ padding: "10px 20px", background: "#1A1A2E", border: "1px solid #2d2d50", borderRadius: 8, color: "#a78bfa", fontSize: 13, fontWeight: 600, cursor: "pointer" }}
          >
            + Add Entry
          </button>
        </div>
      </div>

      <div style={{ padding: "24px 32px", maxWidth: 1400, margin: "0 auto" }}>
        {/* Summary Cards */}
        <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(200px, 1fr))", gap: 16, marginBottom: 28 }}>
          {[
            { label: "Total Deposited", value: fmt(totalDeposited), sub: `${filtered.length} entries`, color: "#22c55e" },
            { label: "Forfeited (No-Show)", value: fmt(totalForfeited), sub: `${filtered.filter(d => d.forfeited).length} records`, color: "#ef4444" },
            { label: "Total Refunded", value: fmt(totalRefunded), sub: `${filtered.filter(d => d.refunded).length} refunds`, color: "#3b82f6" },
            { label: "Net Revenue", value: fmt(totalDeposited - totalRefunded), sub: "deposited minus refunded", color: "#a78bfa" },
          ].map((c) => (
            <div key={c.label} style={{ background: "#0a0a0a", border: "1px solid #111", borderRadius: 12, padding: "20px 24px" }}>
              <div style={{ fontSize: 12, color: "#555", textTransform: "uppercase", letterSpacing: 1, marginBottom: 8 }}>{c.label}</div>
              <div style={{ fontSize: 26, fontWeight: 700, color: c.color }}>{c.value}</div>
              <div style={{ fontSize: 12, color: "#444", marginTop: 4 }}>{c.sub}</div>
            </div>
          ))}
        </div>

        {/* Filters */}
        <div style={{ background: "#0a0a0a", border: "1px solid #111", borderRadius: 12, padding: "16px 20px", marginBottom: 20, display: "flex", gap: 12, flexWrap: "wrap", alignItems: "center" }}>
          <input
            placeholder="Search by client, deposit ID, session, status…"
            value={search}
            onChange={e => setSearch(e.target.value)}
            style={{ flex: "1 1 280px", padding: "9px 14px", background: "#030303", border: "1px solid #1a1a1a", borderRadius: 8, color: "#e5e5e5", fontSize: 13, outline: "none" }}
          />
          <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
            <span style={{ fontSize: 12, color: "#555", whiteSpace: "nowrap" }}>From:</span>
            <input
              type="date"
              value={dateFrom}
              onChange={e => setDateFrom(e.target.value)}
              style={{ padding: "9px 12px", background: "#030303", border: "1px solid #1a1a1a", borderRadius: 8, color: "#e5e5e5", fontSize: 13, outline: "none" }}
            />
          </div>
          <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
            <span style={{ fontSize: 12, color: "#555", whiteSpace: "nowrap" }}>To:</span>
            <input
              type="date"
              value={dateTo}
              onChange={e => setDateTo(e.target.value)}
              style={{ padding: "9px 12px", background: "#030303", border: "1px solid #1a1a1a", borderRadius: 8, color: "#e5e5e5", fontSize: 13, outline: "none" }}
            />
          </div>
          {(search || dateFrom || dateTo) && (
            <button
              onClick={() => { setSearch(""); setDateFrom(""); setDateTo(""); }}
              style={{ padding: "9px 14px", background: "transparent", border: "1px solid #222", borderRadius: 8, color: "#555", fontSize: 12, cursor: "pointer" }}
            >
              Clear
            </button>
          )}
        </div>

        {/* Error Banner */}
        {error && (
          <div style={{ background: "#1a0505", border: "1px solid #3b0f0f", borderRadius: 10, padding: "14px 18px", marginBottom: 20, color: "#f87171", fontSize: 13, display: "flex", justifyContent: "space-between", alignItems: "center" }}>
            <span>⚠ {error}</span>
            <button onClick={() => setError(null)} style={{ background: "none", border: "none", color: "#f87171", cursor: "pointer", fontSize: 16 }}>✕</button>
          </div>
        )}

        {/* Table */}
        {loading ? (
          <div style={{ display: "flex", flexDirection: "column", alignItems: "center", justifyContent: "center", padding: "80px 20px", gap: 16 }}>
            <div style={{ width: 36, height: 36, border: "3px solid #1A1A2E", borderTop: "3px solid #a78bfa", borderRadius: "50%", animation: "spin 0.8s linear infinite" }} />
            <span style={{ color: "#555", fontSize: 14 }}>Loading deposit ledger…</span>
          </div>
        ) : filtered.length === 0 ? (
          <div style={{ background: "#0a0a0a", border: "1px solid #111", borderRadius: 12, padding: "60px 20px", textAlign: "center" }}>
            <div style={{ fontSize: 40, marginBottom: 16 }}>📋</div>
            <div style={{ fontSize: 16, color: "#aaa", marginBottom: 8 }}>
              {deposits.length === 0 ? "No deposit entries yet" : "No entries match your filters"}
            </div>
            <div style={{ fontSize: 13, color: "#555", marginBottom: 24 }}>
              {deposits.length === 0
                ? "Add your first deposit entry to begin tracking cancellation and deposit activity."
                : "Try adjusting your search or date range."}
            </div>
            {deposits.length === 0 && (
              <button
                onClick={() => { setShowModal(true); setForm(emptyForm); setFormError(null); }}
                style={{ padding: "10px 20px", background: "#1A1A2E", border: "1px solid #2d2d50", borderRadius: 8, color: "#a78bfa", fontSize: 13, cursor: "pointer" }}
              >
                + Add First Entry
              </button>
            )}
          </div>
        ) : (
          <div style={{ background: "#0a0a0a", border: "1px solid #111", borderRadius: 12, overflow: "hidden" }}>
            <div style={{ overflowX: "auto" }}>
              <table style={{ width: "100%", borderCollapse: "collapse", fontSize: 13 }}>
                <thead>
                  <tr style={{ background: "#070707", borderBottom: "1px solid #111" }}>
                    {["Date Paid","Deposit ID","Client ID","Session ID","Amount","Method","Status","Forfeited","Refunded","Refund Amt","Invoice Ref","Notes",""].map(h => (
                      <th key={h} style={{ padding: "12px 14px", textAlign: "left", color: "#555", fontWeight: 600, fontSize: 11, textTransform: "uppercase", letterSpacing: 1, whiteSpace: "nowrap" }}>{h}</th>
                    ))}
                  </tr>
                </thead>
                <tbody>
                  {filtered.map((d, i) => (
                    <tr key={d.id} style={{ borderBottom: "1px solid #0d0d0d", background: i % 2 === 0 ? "#0a0a0a" : "#080808", transition: "background 0.15s" }}>
                      <td style={{ padding: "13px 14px", color: "#aaa", whiteSpace: "nowrap" }}>{fmtDate(d.paid_at)}</td>
                      <td style={{ padding: "13px 14px", color: "#e5e5e5", fontFamily: "monospace", fontSize: 12 }}>{d.deposit_id || "—"}</td>
                      <td style={{ padding: "13px 14px", color: "#e5e5e5", fontFamily: "monospace", fontSize: 12 }}>{d.client_id || "—"}</td>
                      <td style={{ padding: "13px 14px", color: "#aaa", fontFamily: "monospace", fontSize: 12 }}>{d.session_id || "—"}</td>
                      <td style={{ padding: "13px 14px", color: "#22c55e", fontWeight: 600 }}>{fmt(d.amount || 0)}</td>
                      <td style={{ padding: "13px 14px" }}>
                        <span style={{ padding: "3px 10px", borderRadius: 20, background: "#111", color: "#aaa", fontSize: 11, textTransform: "capitalize" }}>
                          {d.payment_method || "—"}
                        </span>
                      </td>
                      <td style={{ padding: "13px 14px" }}>
                        <span style={{ padding: "3px 10px", borderRadius: 20, background: "#111", color: statusColor(d.status), fontSize: 11, textTransform: "capitalize", fontWeight: 600 }}>
                          {d.status || "—"}
                        </span>
                      </td>
                      <td style={{ padding: "13px 14px", textAlign: "center" }}>
                        {d.forfeited ? (
                          <span title={d.forfeiture_reason || ""} style={{ color: "#ef4444", fontWeight: 700, cursor: d.forfeiture_reason ? "help" : "default" }}>✓</span>
                        ) : (
                          <span style={{ color: "#333" }}>—</span>
                        )}
                      </td>
                      <td style={{ padding: "13px 14px", textAlign: "center" }}>
                        {d.refunded ? (
                          <span style={{ color: "#3b82f6", fontWeight: 700 }}>✓</span>
                        ) : (
                          <span style={{ color: "#333" }}>—</span>
                        )}
                      </td>
                      <td style={{ padding: "13px 14px", color: d.refund_amount ? "#3b82f6" : "#333" }}>
                        {d.refund_amount ? fmt(d.refund_amount) : "—"}
                      </td>
                      <td style={{ padding: "13px 14px", color: "#aaa", fontFamily: "monospace", fontSize: 12 }}>{d.applied_to_invoice_id || "—"}</td>
                      <td style={{ padding: "13px 14px", color: "#555", maxWidth: 160, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }} title={d.notes || ""}>{d.notes || "—"}</td>
                      <td style={{ padding: "13px 14px" }}>
                        <button
                          onClick={() => setDeleteConfirm(d.id)}
                          style={{ padding: "5px 10px", background: "transparent", border: "1px solid #1f0a0a", borderRadius: 6, color: "#ef4444", fontSize: 11, cursor: "pointer" }}
                        >
                          Delete
                        </button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            <div style={{ padding: "12px 16px", borderTop: "1px solid #111", color: "#555", fontSize: 12 }}>
              {filtered.length} entr{filtered.length === 1 ? "y" : "ies"} {search || dateFrom || dateTo ? "(filtered)" : "total"}
            </div>
          </div>
        )}
      </div>

      {/* Add Entry Modal */}
      {showModal && (
        <div style={{ position: "fixed", inset: 0, background: "rgba(0,0,0,0.85)", zIndex: 1000, display: "flex", alignItems: "center", justifyContent: "center", padding: 20 }}>
          <div style={{ background: "#0a0a0a", border: "1px solid #1a1a1a", borderRadius: 16, width: "100%", maxWidth: 680, maxHeight: "90vh", overflowY: "auto", padding: "28px 32px" }}>
            <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: 24 }}>
              <div>
                <h2 style={{ margin: 0, fontSize: 18, fontWeight: 700, color: "#fff" }}>Add Deposit Entry</h2>
                <p style={{ margin: "4px 0 0", fontSize: 13, color: "#555" }}>Record a deposit transaction in the compliance ledger</p>
              </div>
              <button onClick={() => setShowModal(false)} style={{ background: "none", border: "none", color: "#555", fontSize: 22, cursor: "pointer", lineHeight: 1 }}>✕</button>
            </div>

            {formError && (
              <div style={{ background: "#1a0505", border: "1px solid #3b0f0f", borderRadius: 8, padding: "12px 16px", marginBottom: 20, color: "#f87171", fontSize: 13 }}>
                {formError}
              </div>
            )}

            <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 16 }}>
              {/* Deposit ID */}
              <div>
                <label style={{ display: "block", fontSize: 12, color: "#555", marginBottom: 6, textTransform: "uppercase", letterSpacing: 0.8 }}>Deposit ID *</label>
                <input
                  value={form.deposit_id}
                  onChange={e => setForm(f => ({ ...f, deposit_id: e.target.value }))}
                  placeholder="DEP-001"
                  style={{ width: "100%", padding: "10px 14px", background: "#030303", border: "1px solid #1a1a1a", borderRadius: 8, color: "#e5e5e5", fontSize: 13, outline: "none", boxSizing: "border-box" }}
                />
              </div>
              {/* Client ID */}
              <div>
                <label style={{ display: "block", fontSize: 12, color: "#555", marginBottom: 6, textTransform: "uppercase", letterSpacing: 0.8 }}>Client ID *</label>
                <input
                  value={form.client_id}
                  onChange={e => setForm(f => ({ ...f, client_id: e.target.value }))}
                  placeholder="client-uuid or name"
                  style={{ width: "100%", padding: "10px 14px", background: "#030303", border: "1px solid #1a1a1a", borderRadius: 8, color: "#e5e5e5", fontSize: 13, outline: "none", boxSizing: "border-box" }}
                />
              </div>
              {/* Session ID */}
              <div>
                <label style={{ display: "block", fontSize: 12, color: "#555", marginBottom: 6, textTransform: "uppercase", letterSpacing: 0.8 }}>Session ID</label>
                <input
                  value={form.session_id}
                  onChange={e => setForm(f => ({ ...f, session_id: e.target.value }))}
                  placeholder="session-uuid or reference"
                  style={{ width: "100%", padding: "10px 14px", background: "#030303", border: "1px solid #1a1a1a", borderRadius: 8, color: "#e5e5e5", fontSize: 13, outline: "none", boxSizing: "border-box" }}
                />
              </div>
              {/* Amount */}
              <div>
                <label style={{ display: "block", fontSize: 12, color: "#555", marginBottom: 6, textTransform: "uppercase", letterSpacing: 0.8 }}>Amount *</label>
                <input
                  type="number"
                  min="0"
                  step="0.01"
                  value={form.amount}
                  onChange={e => setForm(f => ({ ...f, amount: e.target.value }))}
                  placeholder="0.00"
                  style={{ width: "100%", padding: "10px 14px", background: "#030303", border: "1px solid #1a1a1a", borderRadius: 8, color: "#e5e5e5", fontSize: 13, outline: "none", boxSizing: "border-box" }}
                />
              </div>
              {/* Paid At */}
              <div>
                <label style={{ display: "block", fontSize: 12, color: "#555", marginBottom: 6, textTransform: "uppercase", letterSpacing: 0.8 }}>Paid At *</label>
                <input
                  type="datetime-local"
                  value={form.paid_at}
                  onChange={e => setForm(f => ({ ...f, paid_at: e.target.value }))}
                  style={{ width: "100%", padding: "10px 14px", background: "#030303", border: "1px solid #1a1a1a", borderRadius: 8, color: "#e5e5e5", fontSize: 13, outline: "none", boxSizing: "border-box" }}
                />
              </div>
              {/* Payment Method */}
              <div>
                <label style={{ display: "block", fontSize: 12, color: "#555", marginBottom: 6, textTransform: "uppercase", letterSpacing: 0.8 }}>Payment Method</label>
                <select
                  value={form.payment_method}
                  onChange={e => setForm(f => ({ ...f, payment_method: e.target.value }))}
                  style={{ width: "100%", padding: "10px 14px", background: "#030303", border: "1px solid #1a1a1a", borderRadius: 8, color: "#e5e5e5", fontSize: 13, outline: "none", boxSizing: "border-box" }}
                >
                  {PAYMENT_METHODS.map(m => <option key={m} value={m}>{m.charAt(0).toUpperCase() + m.slice(1)}</option>)}
                </select>
              </div>
              {/* Status */}
              <div>
                <label style={{ display: "block", fontSize: 12, color: "#555", marginBottom: 6, textTransform: "uppercase", letterSpacing: 0.8 }}>Status</label>
                <select
                  value={form.status}
                  onChange={e => setForm(f => ({ ...f, status: e.target.value }))}
                  style={{ width: "100%", padding: "10px 14px", background: "#030303", border: "1px solid #1a1a1a", borderRadius: 8, color: "#e5e5e5", fontSize: 13, outline: "none", boxSizing: "border-box" }}
                >
                  {STATUSES.map(s => <option key={s} value={s}>{s.replace(/_/g, " ").replace(/\b\w/g, c => c.toUpperCase())}</option>)}
                </select>
              </div>
              {/* Applied to Invoice */}
              <div>
                <label style={{ display: "block", fontSize: 12, color: "#555", marginBottom: 6, textTransform: "uppercase", letterSpacing: 0.8 }}>Applied to Invoice ID</label>
                <input
                  value={form.applied_to_invoice_id}
                  onChange={e => setForm(f => ({ ...f, applied_to_invoice_id: e.target.value }))}
                  placeholder="INV-001"
                  style={{ width: "100%", padding: "10px 14px", background: "#030303", border: "1px solid #1a1a1a", borderRadius: 8, color: "#e5e5e5", fontSize: 13, outline: "none", boxSizing: "border-box" }}
                />
              </div>
            </div>

            {/* Forfeited */}
            <div style={{ marginTop: 18, padding: "14px 18px", background: "#070707", border: "1px solid #111", borderRadius: 10 }}>
              <label style={{ display: "flex", alignItems: "center", gap: 10, cursor: "pointer" }}>
                <input
                  type="checkbox"
                  checked={form.forfeited}
                  onChange={e => setForm(f => ({ ...f, forfeited: e.target.checked }))}
                  style={{ width: 16, height: 16, accentColor: "#ef4444" }}
                />
                <span style={{ fontSize: 14, color: "#e5e5e5", fontWeight: 500 }}>Deposit Forfeited</span>
                <span style={{ fontSize: 12, color: "#555" }}>(no-show / cancellation penalty)</span>
              </label>
              {form.forfeited && (
                <div style={{ marginTop: 12 }}>
                  <label style={{ display: "block", fontSize: 12, color: "#555", marginBottom: 6, textTransform: "uppercase", letterSpacing: 0.8 }}>Forfeiture Reason</label>
                  <input
                    value={form.forfeiture_reason}
                    onChange={e => setForm(f => ({ ...f, forfeiture_reason: e.target.value }))}
                    placeholder="e.g. No-show on scheduled date, late cancellation within 24h..."
                    style={{ width: "100%", padding: "10px 14px", background: "#030303", border: "1px solid #1a1a1a", borderRadius: 8, color: "#e5e5e5", fontSize: 13, outline: "none", boxSizing: "border-box" }}
                  />
                </div>
              )}
            </div>

            {/* Refunded */}
            <div style={{ marginTop: 14, padding: "14px 18px", background: "#070707", border: "1px solid #111", borderRadius: 10 }}>
              <label style={{ display: "flex", alignItems: "center", gap: 10, cursor: "pointer" }}>
                <input
                  type="checkbox"
                  checked={form.refunded}
                  onChange={e => setForm(f => ({ ...f, refunded: e.target.checked }))}
                  style={{ width: 16, height: 16, accentColor: "#3b82f6" }}
                />
                <span style={{ fontSize: 14, color: "#e5e5e5", fontWeight: 500 }}>Deposit Refunded</span>
              </label>
              {form.refunded && (
                <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 12, marginTop: 12 }}>
                  <div>
                    <label style={{ display: "block", fontSize: 12, color: "#555", marginBottom: 6, textTransform: "uppercase", letterSpacing: 0.8 }}>Refunded At</label>
                    <input
                      type="datetime-local"
                      value={form.refunded_at}
                      onChange={e => setForm(f => ({ ...f, refunded_at: e.target.value }))}
                      style={{ width: "100%", padding: "10px 14px", background: "#030303", border: "1px solid #1a1a1a", borderRadius: 8, color: "#e5e5e5", fontSize: 13, outline: "none", boxSizing: "border-box" }}
                    />
                  </div>
                  <div>
                    <label style={{ display: "block", fontSize: 12, color: "#555", marginBottom: 6, textTransform: "uppercase", letterSpacing: 0.8 }}>Refund Amount</label>
                    <input
                      type="number"
                      min="0"
                      step="0.01"
                      value={form.refund_amount}
                      onChange={e => setForm(f => ({ ...f, refund_amount: e.target.value }))}
                      placeholder="0.00"
                      style={{ width: "100%", padding: "10px 14px", background: "#030303", border: "1px solid #1a1a1a", borderRadius: 8, color: "#e5e5e5", fontSize: 13, outline: "none", boxSizing: "border-box" }}
                    />
                  </div>
                </div>
              )}
            </div>

            {/* Notes */}
            <div style={{ marginTop: 16 }}>
              <label style={{ display: "block", fontSize: 12, color: "#555", marginBottom: 6, textTransform: "uppercase", letterSpacing: 0.8 }}>Notes</label>
              <textarea
                value={form.notes}
                onChange={e => setForm(f => ({ ...f, notes: e.target.value }))}
                placeholder="Any additional context, dispute notes, or audit information…"
                rows={3}
                style={{ width: "100%", padding: "10px 14px", background: "#030303", border: "1px solid #1a1a1a", borderRadius: 8, color: "#e5e5e5", fontSize: 13, outline: "none", resize: "vertical", boxSizing: "border-box", fontFamily: "inherit" }}
              />
            </div>

            {/* Actions */}
            <div style={{ display: "flex", justifyContent: "flex-end", gap: 12, marginTop: 24, paddingTop: 20, borderTop: "1px solid #111" }}>
              <button
                onClick={() => setShowModal(false)}
                style={{ padding: "10px 20px", background: "transparent", border: "1px solid #222", borderRadius: 8, color: "#555", fontSize: 14, cursor: "pointer" }}
              >
                Cancel
              </button>
              <button
                onClick={handleSubmit}
                disabled={submitting}
                style={{ padding: "10px 24px", background: submitting ? "#111" : "#1A1A2E", border: "1px solid #2d2d50", borderRadius: 8, color: submitting ? "#555" : "#a78bfa", fontSize: 14, fontWeight: 600, cursor: submitting ? "not-allowed" : "pointer", display: "flex", alignItems: "center", gap: 8 }}
              >
                {submitting && <span style={{ width: 14, height: 14, border: "2px solid #2d2d50", borderTop: "2px solid #a78bfa", borderRadius: "50%", display: "inline-block", animation: "spin 0.7s linear infinite" }} />}
                {submitting ? "Saving…" : "Save Entry"}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Delete Confirmation Modal */}
      {deleteConfirm && (
        <div style={{ position: "fixed", inset: 0, background: "rgba(0,0,0,0.85)", zIndex: 1001, display: "flex", alignItems: "center", justifyContent: "center", padding: 20 }}>
          <div style={{ background: "#0a0a0a", border: "1px solid #1f0a0a", borderRadius: 14, padding: "28px 32px", maxWidth: 400, width: "100%", textAlign: "center" }}>
            <div style={{ fontSize: 36, marginBottom: 14 }}>🗑</div>
            <h3 style={{ margin: "0 0 8px", fontSize: 16, color: "#fff" }}>Delete This Entry?</h3>
            <p style={{ margin: "0 0 24px", fontSize: 13, color: "#555", lineHeight: 1.6 }}>
              This deposit record will be permanently removed from the compliance ledger. This action cannot be undone.
            </p>
            <div style={{ display: "flex", gap: 12, justifyContent: "center" }}>
              <button
                onClick={() => setDeleteConfirm(null)}
                style={{ padding: "10px 22px", background: "transparent", border: "1px solid #222", borderRadius: 8, color: "#aaa", fontSize: 14, cursor: "pointer" }}
              >
                Cancel
              </button>
              <button
                onClick={() => handleDelete(deleteConfirm)}
                style={{ padding: "10px 22px", background: "#1a0505", border: "1px solid #3b0f0f", borderRadius: 8, color: "#ef4444", fontSize: 14, fontWeight: 600, cursor: "pointer" }}
              >
                Delete Entry
              </button>
            </div>
          </div>
        </div>
      )}

      <style>{`
        @keyframes spin { to { transform: rotate(360deg); } }
        input[type="date"]::-webkit-calendar-picker-indicator,
        input[type="datetime-local"]::-webkit-calendar-picker-indicator {
          filter: invert(0.3);
        }
        input::placeholder { color: #333; }
        textarea::placeholder { color: #333; }
        select option { background: #0a0a0a; color: #e5e5e5; }
        ::-webkit-scrollbar { width: 6px; height: 6px; }
        ::-webkit-scrollbar-track { background: #030303; }
        ::-webkit-scrollbar-thumb { background: #1a1a1a; border-radius: 3px; }
        tr:hover td { background: #0d0d0d !important; }
      `}</style>
    </div>
  );
}