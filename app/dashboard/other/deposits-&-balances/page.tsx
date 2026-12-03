"use client";

import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { supabase } from "@/lib/supabase";

interface Deposit {
  id: string;
  tenant_id: string;
  customer_name: string;
  appointment_id: string;
  deposit_amount: number;
  deposit_paid_date: string;
  deposit_refundable_policy: string;
  design_revision_count: number;
  final_balance_due: number;
  balance_paid: boolean;
  balance_paid_date: string;
  status: string;
  notes: string;
  created_at: string;
}

interface ModalData {
  id?: string;
  customer_name: string;
  appointment_id: string;
  deposit_amount: string;
  deposit_paid_date: string;
  deposit_refundable_policy: string;
  design_revision_count: string;
  final_balance_due: string;
  balance_paid: boolean;
  balance_paid_date: string;
  status: string;
  notes: string;
}

const emptyModal: ModalData = {
  customer_name: "", appointment_id: "", deposit_amount: "", deposit_paid_date: "", deposit_refundable_policy: "Non-refundable",
  design_revision_count: "0", final_balance_due: "", balance_paid: false, balance_paid_date: "", status: "pending", notes: "",
};

const STATUS_COLORS: Record<string, string> = {
  pending: "#F59E0B",
  "deposit received": "#3B82F6",
  "balance due": "#8B5CF6",
  "fully paid": "#10B981",
  cancelled: "#EF4444",
};

function formatDate(d: string) {
  if (!d) return "—";
  return new Date(d).toLocaleDateString("en-US", { month: "short", day: "numeric", year: "numeric" });
}

function formatCurrency(n: number) {
  return `$${Number(n || 0).toFixed(2)}`;
}

export default function DepositsPage() {
  const router = useRouter();
  const [tenantId, setTenantId] = useState<string | null>(null);
  const [deposits, setDeposits] = useState<Deposit[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [search, setSearch] = useState("");
  const [sortField, setSortField] = useState<string>("created_at");
  const [sortDir, setSortDir] = useState<"asc" | "desc">("desc");
  const [showModal, setShowModal] = useState(false);
  const [modalData, setModalData] = useState<ModalData>(emptyModal);
  const [modalErrors, setModalErrors] = useState<Record<string, string>>({});
  const [saving, setSaving] = useState(false);
  const [deleteId, setDeleteId] = useState<string | null>(null);

  useEffect(() => {
    async function init() {
      const { data: { user } } = await supabase.auth.getUser();
      if (!user) { router.push("/login"); return; }
      setTenantId(user.id);
      await load(user.id);
    }
    init();
  }, []);

  async function load(tid: string) {
    try {
      setLoading(true);
      const { data, error: err } = await supabase.from("payments").select("*").eq("tenant_id", tid).order(sortField, { ascending: sortDir === "asc" });
      if (err) throw err;
      setDeposits(data || []);
    } catch (e: any) {
      setError(e.message);
    } finally {
      setLoading(false);
    }
  }

  function getFiltered() {
    if (!search) return deposits;
    const q = search.toLowerCase();
    return deposits.filter((d) => d.customer_name?.toLowerCase().includes(q));
  }

  function validate() {
    const errs: Record<string, string> = {};
    if (!modalData.customer_name.trim()) errs.customer_name = "Required";
    if (!modalData.deposit_amount) errs.deposit_amount = "Required";
    if (!modalData.final_balance_due) errs.final_balance_due = "Required";
    return errs;
  }

  async function save() {
    const errs = validate();
    if (Object.keys(errs).length) { setModalErrors(errs); return; }
    setSaving(true);
    try {
      const payload = {
        tenant_id: tenantId,
        customer_name: modalData.customer_name,
        appointment_id: modalData.appointment_id || null,
        deposit_amount: parseFloat(modalData.deposit_amount) || 0,
        deposit_paid_date: modalData.deposit_paid_date || null,
        deposit_refundable_policy: modalData.deposit_refundable_policy,
        design_revision_count: parseInt(modalData.design_revision_count) || 0,
        final_balance_due: parseFloat(modalData.final_balance_due) || 0,
        balance_paid: modalData.balance_paid,
        balance_paid_date: modalData.balance_paid_date || null,
        status: modalData.status,
        notes: modalData.notes,
      };
      if (modalData.id) {
        const { error: err } = await supabase.from("payments").update(payload).eq("id", modalData.id).eq("tenant_id", tenantId!);
        if (err) throw err;
      } else {
        const { error: err } = await supabase.from("payments").insert(payload);
        if (err) throw err;
      }
      setShowModal(false);
      await load(tenantId!);
    } catch (e: any) {
      setModalErrors({ general: e.message });
    } finally {
      setSaving(false);
    }
  }

  async function confirmDelete() {
    if (!deleteId) return;
    await supabase.from("payments").delete().eq("id", deleteId).eq("tenant_id", tenantId!);
    setDeleteId(null);
    await load(tenantId!);
  }

  function openEdit(d: Deposit) {
    setModalData({
      id: d.id, customer_name: d.customer_name, appointment_id: d.appointment_id || "",
      deposit_amount: String(d.deposit_amount || ""), deposit_paid_date: d.deposit_paid_date?.split("T")[0] || "",
      deposit_refundable_policy: d.deposit_refundable_policy || "Non-refundable",
      design_revision_count: String(d.design_revision_count || 0),
      final_balance_due: String(d.final_balance_due || ""),
      balance_paid: d.balance_paid || false, balance_paid_date: d.balance_paid_date?.split("T")[0] || "",
      status: d.status || "pending", notes: d.notes || "",
    });
    setModalErrors({});
    setShowModal(true);
  }

  function exportCSV() {
    const headers = ["Customer", "Deposit Amount", "Deposit Paid Date", "Policy", "Revisions", "Final Balance", "Balance Paid", "Status"];
    const rows = deposits.map((d) => [d.customer_name, d.deposit_amount, formatDate(d.deposit_paid_date), d.deposit_refundable_policy, d.design_revision_count, d.final_balance_due, d.balance_paid ? "Yes" : "No", d.status]);
    const csv = [headers, ...rows].map((r) => r.join(",")).join("\n");
    const blob = new Blob([csv], { type: "text/csv" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a"); a.href = url; a.download = "deposits.csv"; a.click();
  }

  const filtered = getFiltered();
  const totalDeposits = deposits.reduce((s, d) => s + Number(d.deposit_amount || 0), 0);
  const totalBalance = deposits.reduce((s, d) => s + Number(d.final_balance_due || 0), 0);
  const pendingBalance = deposits.filter((d) => !d.balance_paid).reduce((s, d) => s + Number(d.final_balance_due || 0), 0);

  if (loading) return <div style={{ background: "#030303", minHeight: "100vh", display: "flex", alignItems: "center", justifyContent: "center", color: "#555" }}>Loading deposits...</div>;
  if (error) return <div style={{ background: "#030303", minHeight: "100vh", display: "flex", alignItems: "center", justifyContent: "center", color: "#EF4444" }}>Error: {error}</div>;

  return (
    <div style={{ background: "#030303", minHeight: "100vh", padding: "32px 24px", fontFamily: "system-ui, sans-serif" }}>
      <div style={{ maxWidth: 1200, margin: "0 auto" }}>
        <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", marginBottom: 28 }}>
          <div>
            <h1 style={{ color: "#fff", fontSize: 26, fontWeight: 700, margin: 0 }}>Deposits & Balances</h1>
            <p style={{ color: "#555", fontSize: 13, margin: "4px 0 0 0" }}>Track design deposits and final balance payments</p>
          </div>
          <div style={{ display: "flex", gap: 10 }}>
            <button onClick={exportCSV} style={{ background: "#0a0a0a", border: "1px solid #111", color: "#888", borderRadius: 8, padding: "10px 16px", fontSize: 13, cursor: "pointer" }}>⬇ Export CSV</button>
            <button onClick={() => { setModalData(emptyModal); setModalErrors({}); setShowModal(true); }} style={{ background: "#C41E3A", color: "#fff", border: "none", borderRadius: 8, padding: "10px 20px", fontSize: 14, cursor: "pointer", fontWeight: 600 }}>+ New Deposit</button>
          </div>
        </div>

        {/* Summary */}
        <div style={{ display: "grid", gridTemplateColumns: "repeat(3, 1fr)", gap: 16, marginBottom: 28 }}>
          {[
            { label: "Total Deposits Collected", value: formatCurrency(totalDeposits), color: "#10B981" },
            { label: "Total Final Balances", value: formatCurrency(totalBalance), color: "#3B82F6" },
            { label: "Pending Balances", value: formatCurrency(pendingBalance), color: "#F59E0B" },
          ].map((s) => (
            <div key={s.label} style={{ background: "#0a0a0a", border: "1px solid #111", borderRadius: 10, padding: "18px 20px" }}>
              <div style={{ color: "#555", fontSize: 12, fontWeight: 600, marginBottom: 6 }}>{s.label}</div>
              <div style={{ color: s.color, fontSize: 24, fontWeight: 800 }}>{s.value}</div>
            </div>
          ))}
        </div>

        <input type="text" placeholder="Search by customer name..." value={search} onChange={(e) => setSearch(e.target.value)}
          style={{ width: "100%", background: "#0a0a0a", border: "1px solid #111", borderRadius: 8, padding: "12px 16px", color: "#fff", fontSize: 14, marginBottom: 16, boxSizing: "border-box" }} />

        {filtered.length === 0 ? (
          <div style={{ textAlign: "center", padding: "80px 0", color: "#555" }}>
            <div style={{ fontSize: 48, marginBottom: 12 }}>💰</div>
            <div style={{ fontSize: 18, fontWeight: 600, color: "#888", marginBottom: 8 }}>No deposits recorded yet</div>
            <div style={{ fontSize: 14, marginBottom: 20 }}>Track design deposits to ensure client commitment before design work begins</div>
            <button onClick={() => { setModalData(emptyModal); setModalErrors({}); setShowModal(true); }} style={{ background: "#C41E3A", color: "#fff", border: "none", borderRadius: 8, padding: "10px 20px", fontSize: 14, cursor: "pointer" }}>+ New Deposit</button>
          </div>
        ) : (
          <div style={{ background: "#0a0a0a", border: "1px solid #111", borderRadius: 12, overflow: "hidden" }}>
            <div style={{ display: "grid", gridTemplateColumns: "1.5fr 1fr 1fr 1fr 1fr 1fr auto", gap: 0, padding: "12px 16px", borderBottom: "1px solid #111" }}>
              {["Customer", "Deposit", "Deposit Date", "Policy", "Revisions", "Final Balance", ""].map((h) => (
                <div key={h} style={{ color: "#555", fontSize: 11, fontWeight: 700 }}>{h}</div>
              ))}
            </div>
            {filtered.map((d) => (
              <div key={d.id} style={{ display: "grid", gridTemplateColumns: "1.5fr 1fr 1fr 1fr 1fr 1fr auto", gap: 0, padding: "14px 16px", borderBottom: "1px solid #111", alignItems: "center" }}>
                <div>
                  <div style={{ color: "#fff", fontWeight: 600, fontSize: 13 }}>{d.customer_name}</div>
                  <span style={{ background: `${STATUS_COLORS[d.status] || "#555"}22`, color: STATUS_COLORS[d.status] || "#555", fontSize: 10, fontWeight: 700, padding: "2px 7px", borderRadius: 10 }}>{d.status}</span>
                </div>
                <div style={{ color: "#10B981", fontWeight: 700, fontSize: 13 }}>{formatCurrency(d.deposit_amount)}</div>
                <div style={{ color: "#888", fontSize: 12 }}>{formatDate(d.deposit_paid_date)}</div>
                <div style={{ color: "#888", fontSize: 12 }}>{d.deposit_refundable_policy}</div>
                <div style={{ color: "#8B5CF6", fontSize: 13, fontWeight: 600 }}>{d.design_revision_count} revisions</div>
                <div>
                  <div style={{ color: d.balance_paid ? "#10B981" : "#F59E0B", fontWeight: 700, fontSize: 13 }}>{formatCurrency(d.final_balance_due)}</div>
                  <div style={{ color: "#555", fontSize: 11 }}>{d.balance_paid ? `Paid ${formatDate(d.balance_paid_date)}` : "Unpaid"}</div>
                </div>
                <div style={{ display: "flex", gap: 6 }}>
                  <button onClick={() => openEdit(d)} style={{ background: "#111", border: "1px solid #222", color: "#888", borderRadius: 6, padding: "4px 10px", fontSize: 11, cursor: "pointer" }}>Edit</button>
                  <button onClick={() => setDeleteId(d.id)} style={{ background: "#EF444422", color: "#EF4444", border: "none", borderRadius: 6, padding: "4px 10px", fontSize: 11, cursor: "pointer" }}>Del</button>
                </div>
              </div>
            ))}
          </div>
        )}
      </div>

      {deleteId && (
        <div style={{ position: "fixed", inset: 0, background: "rgba(0,0,0,0.8)", zIndex: 1000, display: "flex", alignItems: "center", justifyContent: "center" }}>
          <div style={{ background: "#0a0a0a", border: "1px solid #111", borderRadius: 12, padding: 32, maxWidth: 400, width: "100%", margin: "0 16px" }}>
            <h3 style={{ color: "#fff", margin: "0 0 12px 0" }}>Delete Deposit Record?</h3>
            <p style={{ color: "#888", fontSize: 14, margin: "0 0 24px 0" }}>This action cannot be undone.</p>
            <div style={{ display: "flex", gap: 12 }}>
              <button onClick={confirmDelete} style={{ flex: 1, background: "#EF4444", color: "#fff", border: "none", borderRadius: 8, padding: "10px", fontSize: 14, cursor: "pointer", fontWeight: 600 }}>Delete</button>
              <button onClick={() => setDeleteId(null)} style={{ background: "#111", border: "1px solid #222", color: "#888", borderRadius: 8, padding: "10px 20px", fontSize: 14, cursor: "pointer" }}>Cancel</button>
            </div>
          </div>
        </div>
      )}

      {showModal && (
        <div style={{ position: "fixed", inset: 0, background: "rgba(0,0,0,0.8)", zIndex: 1000, display: "flex", alignItems: "flex-end", justifyContent: "center" }} onClick={() => setShowModal(false)}>
          <div style={{ background: "#0a0a0a", border: "1px solid #111", borderRadius: "16px 16px 0 0", padding: 32, width: "100%", maxWidth: 600, maxHeight: "90vh", overflowY: "auto" }} onClick={(e) => e.stopPropagation()}>
            <h2 style={{ color: "#fff", fontSize: 20, fontWeight: 700, margin: "0 0 24px 0" }}>{modalData.id ? "Edit Deposit" : "New Deposit"}</h2>
            {modalErrors.general && <div style={{ background: "#EF444422", border: "1px solid #EF444440", borderRadius: 8, padding: "10px 14px", color: "#EF4444", fontSize: 13, marginBottom: 16 }}>{modalErrors.general}</div>}
            <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 14 }}>
              {[
                { label: "Customer Name *", key: "customer_name", type: "text", span: true },
                { label: "Deposit Amount *", key: "deposit_amount", type: "number" },
                { label: "Deposit Paid Date", key: "deposit_paid_date", type: "date" },
                { label: "Final Balance Due *", key: "final_balance_due", type: "number" },
                { label: "Design Revisions Included", key: "design_revision_count", type: "number" },
                { label: "Balance Paid Date", key: "balance_paid_date", type: "date" },
              ].map((f) => (
                <div key={f.key} style={{ gridColumn: f.span ? "1 / -1" : undefined }}>
                  <label style={{ display: "block", color: "#555", fontSize: 12, marginBottom: 6, fontWeight: 600 }}>{f.label}</label>
                  <input type={f.type} value={(modalData as any)[f.key]} onChange={(e) => setModalData((p) => ({ ...p, [f.key]: e.target.value }))}
                    style={{ width: "100%", background: "#111", border: `1px solid ${modalErrors[f.key] ? "#EF4444" : "#222"}`, borderRadius: 8, padding: "10px 12px", color: "#fff", fontSize: 14, boxSizing: "border-box" }} />
                  {modalErrors[f.key] && <div style={{ color: "#EF4444", fontSize: 11, marginTop: 4 }}>{modalErrors[f.key]}</div>}
                </div>
              ))}
              <div>
                <label style={{ display: "block", color: "#555", fontSize: 12, marginBottom: 6, fontWeight: 600 }}>Refundable Policy</label>
                <select value={modalData.deposit_refundable_policy} onChange={(e) => setModalData((p) => ({ ...p, deposit_refundable_policy: e.target.value }))}
                  style={{ width: "100%", background: "#111", border: "1px solid #222", borderRadius: 8, padding: "10px 12px", color: "#fff", fontSize: 14 }}>
                  <option>Non-refundable</option>
                  <option>Partially refundable</option>
                  <option>Fully refundable</option>
                </select>
              </div>
              <div>
                <label style={{ display: "block", color: "#555", fontSize: 12, marginBottom: 6, fontWeight: 600 }}>Status</label>
                <select value={modalData.status} onChange={(e) => setModalData((p) => ({ ...p, status: e.target.value }))}
                  style={{ width: "100%", background: "#111", border: "1px solid #222", borderRadius: 8, padding: "10px 12px", color: "#fff", fontSize: 14 }}>
                  {Object.keys(STATUS_COLORS).map((s) => <option key={s} value={s}>{s}</option>)}
                </select>
              </div>
              <div style={{ gridColumn: "1 / -1", display: "flex", alignItems: "center", gap: 10 }}>
                <input type="checkbox" id="bpaid" checked={modalData.balance_paid} onChange={(e) => setModalData((p) => ({ ...p, balance_paid: e.target.checked }))} />
                <label htmlFor="bpaid" style={{ color: "#888", fontSize: 13 }}>Final balance has been paid</label>
              </div>
              <div style={{ gridColumn: "1 / -1" }}>
                <label style={{ display: "block", color: "#555", fontSize: 12, marginBottom: 6, fontWeight: 600 }}>Notes</label>
                <textarea value={modalData.notes} onChange={(e) => setModalData((p) => ({ ...p, notes: e.target.value }))}
                  style={{ width: "100%", background: "#111", border: "1px solid #222", borderRadius: 8, padding: "10px 12px", color: "#fff", fontSize: 14, resize: "vertical", minHeight: 70, boxSizing: "border-box" }} />
              </div>
            </div>
            <div style={{ display: "flex", gap: 12, marginTop: 24 }}>
              <button onClick={save} disabled={saving} style={{ flex: 1, background: saving ? "#555" : "#C41E3A", color: "#fff", border: "none", borderRadius: 8, padding: "12px", fontSize: 14, cursor: saving ? "not-allowed" : "pointer", fontWeight: 600 }}>
                {saving ? "Saving..." : "Save"}
              </button>
              <button onClick={() => setShowModal(false)} style={{ background: "#111", border: "1px solid #222", color: "#888", borderRadius: 8, padding: "12px 24px", fontSize: 14, cursor: "pointer" }}>Cancel</button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}