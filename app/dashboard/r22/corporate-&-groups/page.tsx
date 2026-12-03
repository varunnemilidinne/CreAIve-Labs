"use client";

import { supabase } from "@/lib/supabase";
import { useEffect, useState, useCallback } from "react";
import { useRouter } from "next/navigation";

// ── Types ──────────────────────────────────────────────────────────────────────
interface CorporateAccount {
  id: string;
  account_id: string;
  company_name: string;
  billing_contact_name: string;
  billing_email: string;
  billing_phone: string;
  contract_start_date: string;
  contract_end_date: string;
  sessions_per_month: number;
  max_participants: number;
  monthly_rate: number;
  payment_terms: string;
  location: string;
  tenant_id: string;
  created_at: string;
}

interface GroupSession {
  id: string;
  group_session_id: string;
  account_id: string;
  session_date: string;
  session_time: string;
  attendee_count: number;
  session_notes: string;
  invoice_id: string;
  tenant_id: string;
  created_at: string;
}

type Tab = "accounts" | "sessions";
type SortField = "company_name" | "monthly_rate" | "contract_end_date" | "sessions_per_month";
type SortDir = "asc" | "desc";
type ModalMode = "create_account" | "edit_account" | "create_session" | "edit_session" | null;

const PAYMENT_TERMS = ["Net 15", "Net 30", "Net 45", "Net 60", "Due on Receipt", "Monthly Auto-Pay"];

const STATUS_COLORS: Record<string, { bg: string; color: string; label: string }> = {
  active:   { bg: "#052e16", color: "#16A34A", label: "Active" },
  expiring: { bg: "#422006", color: "#f97316", label: "Expiring Soon" },
  expired:  { bg: "#1c1917", color: "#78716c", label: "Expired" },
  upcoming: { bg: "#172554", color: "#60a5fa", label: "Upcoming" },
};

function getContractStatus(start: string, end: string): string {
  const now = new Date();
  const startDate = new Date(start);
  const endDate = new Date(end);
  const thirtyDays = new Date();
  thirtyDays.setDate(thirtyDays.getDate() + 30);
  if (startDate > now) return "upcoming";
  if (endDate < now) return "expired";
  if (endDate <= thirtyDays) return "expiring";
  return "active";
}

function formatDate(d: string) {
  if (!d) return "—";
  return new Date(d).toLocaleDateString("en-US", { month: "short", day: "numeric", year: "numeric" });
}

function formatCurrency(n: number) {
  return new Intl.NumberFormat("en-US", { style: "currency", currency: "USD" }).format(n ?? 0);
}

function generateId(prefix: string) {
  return `${prefix}-${Date.now()}-${Math.random().toString(36).slice(2, 7).toUpperCase()}`;
}

// ── Main Component ─────────────────────────────────────────────────────────────
export default function CorporateGroupsPage() {
  const router = useRouter();
  const [tenantId, setTenantId] = useState<string | null>(null);
  const [userId, setUserId] = useState<string | null>(null);

  // ── Data
  const [accounts, setAccounts] = useState<CorporateAccount[]>([]);
  const [sessions, setSessions] = useState<GroupSession[]>([]);

  // ── UI State
  const [tab, setTab] = useState<Tab>("accounts");
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [searchQuery, setSearchQuery] = useState("");
  const [statusFilter, setStatusFilter] = useState<string>("all");
  const [sortField, setSortField] = useState<SortField>("company_name");
  const [sortDir, setSortDir] = useState<SortDir>("asc");
  const [modalMode, setModalMode] = useState<ModalMode>(null);
  const [deleteTarget, setDeleteTarget] = useState<{ type: "account" | "session"; id: string; label: string } | null>(null);
  const [saving, setSaving] = useState(false);
  const [deleting, setDeleting] = useState(false);
  const [saveError, setSaveError] = useState<string | null>(null);
  const [sessionAccountFilter, setSessionAccountFilter] = useState<string>("all");

  // ── Account Form
  const blankAccount = {
    account_id: "",
    company_name: "",
    billing_contact_name: "",
    billing_email: "",
    billing_phone: "",
    contract_start_date: "",
    contract_end_date: "",
    sessions_per_month: 4,
    max_participants: 20,
    monthly_rate: 0,
    payment_terms: "Net 30",
    location: "",
  };
  const [accountForm, setAccountForm] = useState({ ...blankAccount });
  const [editingAccountId, setEditingAccountId] = useState<string | null>(null);

  // ── Session Form
  const blankSession = {
    group_session_id: "",
    account_id: "",
    session_date: "",
    session_time: "",
    attendee_count: 0,
    session_notes: "",
    invoice_id: "",
  };
  const [sessionForm, setSessionForm] = useState({ ...blankSession });
  const [editingSessionId, setEditingSessionId] = useState<string | null>(null);

  // ── Auth & Tenant Bootstrap ────────────────────────────────────────────────
  useEffect(() => {
    (async () => {
      const { data: { user } } = await supabase.auth.getUser();
      if (!user) { router.replace("/login"); return; }
      setUserId(user.id);

      const { data: profile, error: pErr } = await supabase
        .from("profiles")
        .select("tenant_id")
        .eq("id", user.id)
        .single();

      if (pErr || !profile?.tenant_id) {
        setError("Could not load tenant profile.");
        setLoading(false);
        return;
      }
      setTenantId(profile.tenant_id);
    })();
  }, [router]);

  // ── Fetch Data ─────────────────────────────────────────────────────────────
  const fetchData = useCallback(async () => {
    if (!tenantId) return;
    setLoading(true);
    setError(null);
    try {
      const [{ data: accs, error: aErr }, { data: sess, error: sErr }] = await Promise.all([
        supabase.from("corporate_accounts").select("*").eq("tenant_id", tenantId).order("created_at", { ascending: false }),
        supabase.from("group_sessions").select("*").eq("tenant_id", tenantId).order("session_date", { ascending: false }),
      ]);
      if (aErr) throw new Error(aErr.message);
      if (sErr) throw new Error(sErr.message);
      setAccounts(accs ?? []);
      setSessions(sess ?? []);
    } catch (e: any) {
      setError(e.message ?? "Failed to load data.");
    } finally {
      setLoading(false);
    }
  }, [tenantId]);

  useEffect(() => { fetchData(); }, [fetchData]);

  // ── Filtered + Sorted Accounts ─────────────────────────────────────────────
  const filteredAccounts = accounts
    .filter(a => {
      const q = searchQuery.toLowerCase();
      const matchQuery = !q ||
        a.company_name?.toLowerCase().includes(q) ||
        a.billing_contact_name?.toLowerCase().includes(q) ||
        a.billing_email?.toLowerCase().includes(q) ||
        a.location?.toLowerCase().includes(q);
      const status = getContractStatus(a.contract_start_date, a.contract_end_date);
      const matchStatus = statusFilter === "all" || status === statusFilter;
      return matchQuery && matchStatus;
    })
    .sort((a, b) => {
      let av: any = a[sortField as keyof CorporateAccount];
      let bv: any = b[sortField as keyof CorporateAccount];
      if (typeof av === "string") av = av.toLowerCase();
      if (typeof bv === "string") bv = bv.toLowerCase();
      if (av < bv) return sortDir === "asc" ? -1 : 1;
      if (av > bv) return sortDir === "asc" ? 1 : -1;
      return 0;
    });

  // ── Filtered Sessions ──────────────────────────────────────────────────────
  const filteredSessions = sessions.filter(s => {
    const q = searchQuery.toLowerCase();
    const matchQuery = !q ||
      s.session_notes?.toLowerCase().includes(q) ||
      s.group_session_id?.toLowerCase().includes(q) ||
      s.invoice_id?.toLowerCase().includes(q);
    const matchAccount = sessionAccountFilter === "all" || s.account_id === sessionAccountFilter;
    return matchQuery && matchAccount;
  });

  // ── Sort Toggle ────────────────────────────────────────────────────────────
  const toggleSort = (field: SortField) => {
    if (sortField === field) setSortDir(d => d === "asc" ? "desc" : "asc");
    else { setSortField(field); setSortDir("asc"); }
  };

  // ── Account CRUD ───────────────────────────────────────────────────────────
  const openCreateAccount = () => {
    setAccountForm({ ...blankAccount, account_id: generateId("ACC") });
    setEditingAccountId(null);
    setSaveError(null);
    setModalMode("create_account");
  };

  const openEditAccount = (a: CorporateAccount) => {
    setAccountForm({
      account_id: a.account_id,
      company_name: a.company_name,
      billing_contact_name: a.billing_contact_name,
      billing_email: a.billing_email,
      billing_phone: a.billing_phone,
      contract_start_date: a.contract_start_date?.slice(0, 10) ?? "",
      contract_end_date: a.contract_end_date?.slice(0, 10) ?? "",
      sessions_per_month: a.sessions_per_month,
      max_participants: a.max_participants,
      monthly_rate: a.monthly_rate,
      payment_terms: a.payment_terms,
      location: a.location,
    });
    setEditingAccountId(a.id);
    setSaveError(null);
    setModalMode("edit_account");
  };

  const saveAccount = async () => {
    if (!tenantId) return;
    setSaving(true);
    setSaveError(null);
    try {
      const payload = { ...accountForm, tenant_id: tenantId };
      if (modalMode === "create_account") {
        const { error } = await supabase.from("corporate_accounts").insert([payload]);
        if (error) throw new Error(error.message);
      } else {
        const { error } = await supabase.from("corporate_accounts").update(payload).eq("id", editingAccountId!).eq("tenant_id", tenantId);
        if (error) throw new Error(error.message);
      }
      setModalMode(null);
      await fetchData();
    } catch (e: any) {
      setSaveError(e.message ?? "Save failed.");
    } finally {
      setSaving(false);
    }
  };

  // ── Session CRUD ───────────────────────────────────────────────────────────
  const openCreateSession = () => {
    setSessionForm({ ...blankSession, group_session_id: generateId("GS") });
    setEditingSessionId(null);
    setSaveError(null);
    setModalMode("create_session");
  };

  const openEditSession = (s: GroupSession) => {
    setSessionForm({
      group_session_id: s.group_session_id,
      account_id: s.account_id,
      session_date: s.session_date?.slice(0, 10) ?? "",
      session_time: s.session_time ?? "",
      attendee_count: s.attendee_count,
      session_notes: s.session_notes ?? "",
      invoice_id: s.invoice_id ?? "",
    });
    setEditingSessionId(s.id);
    setSaveError(null);
    setModalMode("edit_session");
  };

  const saveSession = async () => {
    if (!tenantId) return;
    setSaving(true);
    setSaveError(null);
    try {
      const payload = { ...sessionForm, tenant_id: tenantId };
      if (modalMode === "create_session") {
        const { error } = await supabase.from("group_sessions").insert([payload]);
        if (error) throw new Error(error.message);
      } else {
        const { error } = await supabase.from("group_sessions").update(payload).eq("id", editingSessionId!).eq("tenant_id", tenantId);
        if (error) throw new Error(error.message);
      }
      setModalMode(null);
      await fetchData();
    } catch (e: any) {
      setSaveError(e.message ?? "Save failed.");
    } finally {
      setSaving(false);
    }
  };

  // ── Delete ─────────────────────────────────────────────────────────────────
  const confirmDelete = async () => {
    if (!deleteTarget || !tenantId) return;
    setDeleting(true);
    try {
      const table = deleteTarget.type === "account" ? "corporate_accounts" : "group_sessions";
      const { error } = await supabase.from(table).delete().eq("id", deleteTarget.id).eq("tenant_id", tenantId);
      if (error) throw new Error(error.message);
      setDeleteTarget(null);
      await fetchData();
    } catch (e: any) {
      setError(e.message ?? "Delete failed.");
    } finally {
      setDeleting(false);
    }
  };

  // ── Export CSV ─────────────────────────────────────────────────────────────
  const exportAccountsCSV = () => {
    const headers = ["Account ID","Company","Contact","Email","Phone","Start","End","Sessions/Month","Max Participants","Monthly Rate","Payment Terms","Location","Status"];
    const rows = filteredAccounts.map(a => [
      a.account_id, a.company_name, a.billing_contact_name, a.billing_email, a.billing_phone,
      a.contract_start_date, a.contract_end_date, a.sessions_per_month, a.max_participants,
      a.monthly_rate, a.payment_terms, a.location,
      getContractStatus(a.contract_start_date, a.contract_end_date),
    ]);
    const csv = [headers, ...rows].map(r => r.map(c => `"${String(c ?? "").replace(/"/g, '""')}"`).join(",")).join("\n");
    const blob = new Blob([csv], { type: "text/csv" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url; a.download = `corporate_accounts_${Date.now()}.csv`; a.click();
    URL.revokeObjectURL(url);
  };

  const exportSessionsCSV = () => {
    const headers = ["Session ID","Account ID","Company","Date","Time","Attendees","Invoice ID","Notes"];
    const rows = filteredSessions.map(s => {
      const acc = accounts.find(a => a.account_id === s.account_id);
      return [s.group_session_id, s.account_id, acc?.company_name ?? "", s.session_date, s.session_time, s.attendee_count, s.invoice_id, s.session_notes];
    });
    const csv = [headers, ...rows].map(r => r.map(c => `"${String(c ?? "").replace(/"/g, '""')}"`).join(",")).join("\n");
    const blob = new Blob([csv], { type: "text/csv" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url; a.download = `group_sessions_${Date.now()}.csv`; a.click();
    URL.revokeObjectURL(url);
  };

  // ── Stats ──────────────────────────────────────────────────────────────────
  const totalMRR = accounts
    .filter(a => getContractStatus(a.contract_start_date, a.contract_end_date) === "active")
    .reduce((s, a) => s + (a.monthly_rate ?? 0), 0);

  const activeCount = accounts.filter(a => getContractStatus(a.contract_start_date, a.contract_end_date) === "active").length;
  const expiringCount = accounts.filter(a => getContractStatus(a.contract_start_date, a.contract_end_date) === "expiring").length;
  const totalSessionsThisMonth = sessions.filter(s => {
    const d = new Date(s.session_date);
    const now = new Date();
    return d.getMonth() === now.getMonth() && d.getFullYear() === now.getFullYear();
  }).length;

  // ── Styles ─────────────────────────────────────────────────────────────────
  const S = {
    page: { minHeight: "100vh", background: "#030303", color: "#e5e5e5", fontFamily: "system-ui, sans-serif", padding: "0" },
    inner: { maxWidth: 1280, margin: "0 auto", padding: "32px 24px" },
    header: { display: "flex", alignItems: "flex-start", justifyContent: "space-between", flexWrap: "wrap" as const, gap: 16, marginBottom: 32 },
    title: { fontSize: 28, fontWeight: 700, color: "#fff", margin: 0 },
    subtitle: { fontSize: 14, color: "#555", marginTop: 4 },
    btnPrimary: { background: "#16A34A", color: "#fff", border: "none", borderRadius: 8, padding: "10px 20px", fontSize: 14, fontWeight: 600, cursor: "pointer", display: "flex", alignItems: "center", gap: 8 },
    btnSecondary: { background: "transparent", color: "#e5e5e5", border: "1px solid #222", borderRadius: 8, padding: "10px 16px", fontSize: 14, cursor: "pointer" },
    btnDanger: { background: "#7f1d1d", color: "#fca5a5", border: "none", borderRadius: 8, padding: "8px 14px", fontSize: 13, cursor: "pointer" },
    btnGhost: { background: "transparent", color: "#888", border: "1px solid #1a1a1a", borderRadius: 6, padding: "6px 12px", fontSize: 12, cursor: "pointer" },
    card: { background: "#0a0a0a", border: "1px solid #111", borderRadius: 12, padding: 20 },
    statsGrid: { display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(180px, 1fr))", gap: 16, marginBottom: 28 },
    statCard: { background: "#0a0a0a", border: "1px solid #111", borderRadius: 12, padding: "18px 20px" },
    statLabel: { fontSize: 12, color: "#555", marginBottom: 6, textTransform: "uppercase" as const, letterSpacing: "0.05em" },
    statValue: { fontSize: 26, fontWeight: 700, color: "#fff" },
    statSub: { fontSize: 12, color: "#555", marginTop: 4 },
    tabs: { display: "flex", gap: 4, marginBottom: 24, background: "#0a0a0a", border: "1px solid #111", borderRadius: 10, padding: 4, width: "fit-content" },
    tab: (active: boolean): React.CSSProperties => ({
      padding: "8px 20px", borderRadius: 7, fontSize: 14, fontWeight: 500, cursor: "pointer", border: "none",
      background: active ? "#16A34A" : "transparent", color: active ? "#fff" : "#555", transition: "all 0.15s",
    }),
    toolbar: { display: "flex", gap: 12, flexWrap: "wrap" as const, marginBottom: 20, alignItems: "center" },
    input: { background: "#0a0a0a", border: "1px solid #111", borderRadius: 8, color: "#e5e5e5", padding: "9px 14px", fontSize: 14, outline: "none", width: "100%", boxSizing: "border-box" as const },
    select: { background: "#0a0a0a", border: "1px solid #111", borderRadius: 8, color: "#e5e5e5", padding: "9px 14px", fontSize: 14, cursor: "pointer", outline: "none" },
    table: { width: "100%", borderCollapse: "collapse" as const },
    th: { padding: "12px 16px", textAlign: "left" as const, fontSize: 12, color: "#555", textTransform: "uppercase" as const, letterSpacing: "0.05em", borderBottom: "1px solid #111", cursor: "pointer", whiteSpace: "nowrap" as const, userSelect: "none" as const },
    td: { padding: "14px 16px", fontSize: 14, color: "#c5c5c5", borderBottom: "1px solid #0d0d0d", verticalAlign: "middle" as const },
    badge: (status: string) => ({
      display: "inline-block", padding: "3px 10px", borderRadius: 20, fontSize: 11, fontWeight: 600,
      background: STATUS_COLORS[status]?.bg ?? "#1a1a1a",
      color: STATUS_COLORS[status]?.color ?? "#888",
    }),
    overlay: { position: "fixed" as const, inset: 0, background: "rgba(0,0,0,0.8)", backdropFilter: "blur(4px)", zIndex: 1000, display: "flex", alignItems: "flex-end", justifyContent: "center" },
    modal: { background: "#0a0a0a", border: "1px solid #1a1a1a", borderRadius: "16px 16px 0 0", width: "100%", maxWidth: 700, maxHeight: "90vh", overflow: "auto", padding: 32 },
    modalTitle: { fontSize: 20, fontWeight: 700, color: "#fff", marginBottom: 24 },
    formGrid: { display: "grid", gridTemplateColumns: "1fr 1fr", gap: 16 },
    formGroup: { display: "flex", flexDirection: "column" as const, gap: 6 },
    label: { fontSize: 12, color: "#555", fontWeight: 500, textTransform: "uppercase" as const, letterSpacing: "0.04em" },
    modalFooter: { display: "flex", gap: 12, justifyContent: "flex-end", marginTop: 28, paddingTop: 20, borderTop: "1px solid #111" },
    emptyState: { textAlign: "center" as const, padding: "60px 20px", color: "#555" },
    emptyIcon: { fontSize: 40, marginBottom: 12 },
    emptyTitle: { fontSize: 16, fontWeight: 600, color: "#444", marginBottom: 6 },
    emptyDesc: { fontSize: 13, color: "#333" },
    errorBanner: { background: "#1c0505", border: "1px solid #3f0b0b", borderRadius: 10, padding: "14px 18px", color: "#f87171", fontSize: 14, marginBottom: 20, display: "flex", alignItems: "center", gap: 10 },
    loadingWrap: { display: "flex", alignItems: "center", justifyContent: "center", padding: "80px 0", gap: 12, color: "#555" },
    spinner: { width: 20, height: 20, border: "2px solid #1a1a1a", borderTopColor: "#16A34A", borderRadius: "50%", animation: "spin 0.7s linear infinite" },
    confirmBox: { background: "#0a0a0a", border: "1px solid #1a1a1a", borderRadius: 16, padding: 32, width: "100%", maxWidth: 440, margin: "auto" },
    tableWrap: { overflowX: "auto" as const },
    actionRow: { display: "flex", gap: 8, alignItems: "center" },
    sortIcon: (field: string, active: boolean, dir: SortDir) => ({
      display: "inline-block", marginLeft: 4, opacity: active ? 1 : 0.3, color: active ? "#16A34A" : "#555", fontSize: 10,
    }),
  };

  // ── Render ─────────────────────────────────────────────────────────────────
  return (
    <div style={S.page}>
      <style>{`
        @keyframes spin { to { transform: rotate(360deg); } }
        * { box-sizing: border-box; }
        ::-webkit-scrollbar { width: 6px; height: 6px; }
        ::-webkit-scrollbar-track { background: #030303; }
        ::-webkit-scrollbar-thumb { background: #1a1a1a; border-radius: 3px; }
        input::placeholder { color: #333; }
        textarea::placeholder { color: #333; }
        tr:hover td { background: #0d0d0d; }
      `}</style>

      <div style={S.inner}>

        {/* ── Header ── */}
        <div style={S.header}>
          <div>
            <h1 style={S.title}>Corporate &amp; Groups</h1>
            <p style={S.subtitle}>Manage corporate wellness accounts, group sessions, and billing</p>
          </div>
          <div style={{ display: "flex", gap: 10 }}>
            <button style={S.btnSecondary} onClick={tab === "accounts" ? exportAccountsCSV : exportSessionsCSV}>
              ↓ Export CSV
            </button>
            <button style={S.btnPrimary} onClick={tab === "accounts" ? openCreateAccount : openCreateSession}>
              + {tab === "accounts" ? "Add Account" : "Log Session"}
            </button>
          </div>
        </div>

        {/* ── Error Banner ── */}
        {error && (
          <div style={S.errorBanner}>
            <span>⚠</span>
            <span>{error}</span>
            <button onClick={() => setError(null)} style={{ marginLeft: "auto", background: "none", border: "none", color: "#f87171", cursor: "pointer", fontSize: 16 }}>×</button>
          </div>
        )}

        {/* ── Stats ── */}
        {!loading && (
          <div style={S.statsGrid}>
            <div style={S.statCard}>
              <div style={S.statLabel}>Active MRR</div>
              <div style={{ ...S.statValue, color: "#16A34A" }}>{formatCurrency(totalMRR)}</div>
              <div style={S.statSub}>from {activeCount} active account{activeCount !== 1 ? "s" : ""}</div>
            </div>
            <div style={S.statCard}>
              <div style={S.statLabel}>Total Accounts</div>
              <div style={S.statValue}>{accounts.length}</div>
              <div style={S.statSub}>{expiringCount} expiring soon</div>
            </div>
            <div style={S.statCard}>
              <div style={S.statLabel}>Sessions This Month</div>
              <div style={S.statValue}>{totalSessionsThisMonth}</div>
              <div style={S.statSub}>{sessions.length} total logged</div>
            </div>
            <div style={S.statCard}>
              <div style={S.statLabel}>Avg Monthly Rate</div>
              <div style={S.statValue}>
                {accounts.length ? formatCurrency(accounts.reduce((s, a) => s + (a.monthly_rate ?? 0), 0) / accounts.length) : "$0"}
              </div>
              <div style={S.statSub}>per corporate account</div>
            </div>
          </div>
        )}

        {/* ── Tabs ── */}
        <div style={S.tabs}>
          <button style={S.tab(tab === "accounts")} onClick={() => setTab("accounts")}>Accounts ({accounts.length})</button>
          <button style={S.tab(tab === "sessions")} onClick={() => setTab("sessions")}>Sessions ({sessions.length})</button>
        </div>

        {/* ── Toolbar ── */}
        <div style={S.toolbar}>
          <div style={{ position: "relative", flex: 1, minWidth: 220, maxWidth: 360 }}>
            <span style={{ position: "absolute", left: 12, top: "50%", transform: "translateY(-50%)", color: "#555", pointerEvents: "none" }}>🔍</span>
            <input
              style={{ ...S.input, paddingLeft: 36 }}
              placeholder={tab === "accounts" ? "Search by company, contact, email…" : "Search sessions, invoice ID…"}
              value={searchQuery}
              onChange={e => setSearchQuery(e.target.value)}
            />
          </div>
          {tab === "accounts" && (
            <select style={S.select} value={statusFilter} onChange={e => setStatusFilter(e.target.value)}>
              <option value="all">All Statuses</option>
              <option value="active">Active</option>
              <option value="expiring">Expiring Soon</option>
              <option value="expired">Expired</option>
              <option value="upcoming">Upcoming</option>
            </select>
          )}
          {tab === "sessions" && (
            <select style={S.select} value={sessionAccountFilter} onChange={e => setSessionAccountFilter(e.target.value)}>
              <option value="all">All Accounts</option>
              {accounts.map(a => (
                <option key={a.id} value={a.account_id}>{a.company_name}</option>
              ))}
            </select>
          )}
          {searchQuery && (
            <button style={S.btnGhost} onClick={() => { setSearchQuery(""); setStatusFilter("all"); setSessionAccountFilter("all"); }}>
              Clear filters
            </button>
          )}
        </div>

        {/* ── Loading ── */}
        {loading && (
          <div style={S.loadingWrap}>
            <div style={S.spinner} />
            <span>Loading data…</span>
          </div>
        )}

        {/* ══════════════════════════ ACCOUNTS TABLE ══════════════════════════ */}
        {!loading && tab === "accounts" && (
          <>
            {filteredAccounts.length === 0 ? (
              <div style={{ ...S.card, ...S.emptyState }}>
                <div style={S.emptyIcon}>🏢</div>
                <div style={S.emptyTitle}>No corporate accounts found</div>
                <div style={S.emptyDesc}>
                  {searchQuery || statusFilter !== "all"
                    ? "Try adjusting your search or filters."
                    : "Add your first corporate account to get started."}
                </div>
                {!searchQuery && statusFilter === "all" && (
                  <button style={{ ...S.btnPrimary, margin: "20px auto 0", display: "inline-flex" }} onClick={openCreateAccount}>
                    + Add Account
                  </button>
                )}
              </div>
            ) : (
              <div style={{ ...S.card, padding: 0 }}>
                <div style={S.tableWrap}>
                  <table style={S.table}>
                    <thead>
                      <tr>
                        <th style={S.th} onClick={() => toggleSort("company_name")}>
                          Company <span style={S.sortIcon("company_name", sortField === "company_name", sortDir)}>{sortField === "company_name" ? (sortDir === "asc" ? "▲" : "▼") : "⇅"}</span>
                        </th>
                        <th style={S.th}>Contact</th>
                        <th style={S.th}>Location</th>
                        <th style={S.th} onClick={() => toggleSort("sessions_per_month")}>
                          Sessions/Mo <span style={S.sortIcon("sessions_per_month", sortField === "sessions_per_month", sortDir)}>{sortField === "sessions_per_month" ? (sortDir === "asc" ? "▲" : "▼") : "⇅"}</span>
                        </th>
                        <th style={S.th}>Max Pax</th>
                        <th style={S.th} onClick={() => toggleSort("monthly_rate")}>
                          Monthly Rate <span style={S.sortIcon("monthly_rate", sortField === "monthly_rate", sortDir)}>{sortField === "monthly_rate" ? (sortDir === "asc" ? "▲" : "▼") : "⇅"}</span>
                        </th>
                        <th style={S.th} onClick={() => toggleSort("contract_end_date")}>
                          Contract End <span style={S.sortIcon("contract_end_date", sortField === "contract_end_date", sortDir)}>{sortField === "contract_end_date" ? (sortDir === "asc" ? "▲" : "▼") : "⇅"}</span>
                        </th>
                        <th style={S.th}>Status</th>
                        <th style={S.th}>Payment</th>
                        <th style={{ ...S.th, cursor: "default" }}>Actions</th>
                      </tr>
                    </thead>
                    <tbody>
                      {filteredAccounts.map(a => {
                        const status = getContractStatus(a.contract_start_date, a.contract_end_date);
                        return (
                          <tr key={a.id}>
                            <td style={S.td}>
                              <div style={{ fontWeight: 600, color: "#fff" }}>{a.company_name}</div>
                              <div style={{ fontSize: 11, color: "#444", marginTop: 2 }}>{a.account_id}</div>
                            </td>
                            <td style={S.td}>
                              <div>{a.billing_contact_name}</div>
                              <div style={{ fontSize: 11, color: "#555" }}>{a.billing_email}</div>
                            </td>
                            <td style={S.td}>{a.location || <span style={{ color: "#333" }}>—</span>}</td>
                            <td style={{ ...S.td, textAlign: "center" }}>{a.sessions_per_month}</td>
                            <td style={{ ...S.td, textAlign: "center" }}>{a.max_participants}</td>
                            <td style={{ ...S.td, color: "#16A34A", fontWeight: 600 }}>{formatCurrency(a.monthly_rate)}</td>
                            <td style={S.td}>{formatDate(a.contract_end_date)}</td>
                            <td style={S.td}><span style={S.badge(status)}>{STATUS_COLORS[status]?.label}</span></td>
                            <td style={S.td}><span style={{ fontSize: 12, color: "#555" }}>{a.payment_terms}</span></td>
                            <td style={S.td}>
                              <div style={S.actionRow}>
                                <button style={S.btnGhost} onClick={() => openEditAccount(a)}>Edit</button>
                                <button style={S.btnDanger} onClick={() => setDeleteTarget({ type: "account", id: a.id, label: a.company_name })}>Del</button>
                              </div>
                            </td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>
                <div style={{ padding: "12px 16px", borderTop: "1px solid #111", fontSize: 12, color: "#444" }}>
                  Showing {filteredAccounts.length} of {accounts.length} accounts
                </div>
              </div>
            )}
          </>
        )}

        {/* ══════════════════════════ SESSIONS TABLE ══════════════════════════ */}
        {!loading && tab === "sessions" && (
          <>
            {filteredSessions.length === 0 ? (
              <div style={{ ...S.card, ...S.emptyState }}>
                <div style={S.emptyIcon}>📅</div>
                <div style={S.emptyTitle}>No group sessions found</div>
                <div style={S.emptyDesc}>
                  {searchQuery || sessionAccountFilter !== "all"
                    ? "Try adjusting your search or filters."
                    : "Log your first group session to track attendance."}
                </div>
                {!searchQuery && sessionAccountFilter === "all" && (
                  <button style={{ ...S.btnPrimary, margin: "20px auto 0", display: "inline-flex" }} onClick={openCreateSession}>
                    + Log Session
                  </button>
                )}
              </div>
            ) : (
              <div style={{ ...S.card, padding: 0 }}>
                <div style={S.tableWrap}>
                  <table style={S.table}>
                    <thead>
                      <tr>
                        <th style={S.th}>Session ID</th>
                        <th style={S.th}>Company</th>
                        <th style={S.th}>Date</th>
                        <th style={S.th}>Time</th>
                        <th style={{ ...S.th, textAlign: "center" }}>Attendees</th>
                        <th style={S.th}>Invoice ID</th>
                        <th style={S.th}>Notes</th>
                        <th style={{ ...S.th, cursor: "default" }}>Actions</th>
                      </tr>
                    </thead>
                    <tbody>
                      {filteredSessions.map(s => {
                        const acc = accounts.find(a => a.account_id === s.account_id);
                        const maxPax = acc?.max_participants ?? 0;
                        const utilPct = maxPax > 0 ? Math.round((s.attendee_count / maxPax) * 100) : null;
                        return (
                          <tr key={s.id}>
                            <td style={S.td}>
                              <span style={{ fontSize: 12, color: "#555", fontFamily: "monospace" }}>{s.group_session_id}</span>
                            </td>
                            <td style={S.td}>
                              <div style={{ fontWeight: 600, color: "#fff" }}>{acc?.company_name ?? <span style={{ color: "#444" }}>Unknown</span>}</div>
                              <div style={{ fontSize: 11, color: "#444" }}>{s.account_id}</div>
                            </td>
                            <td style={S.td}>{formatDate(s.session_date)}</td>
                            <td style={S.td}>{s.session_time || <span style={{ color: "#333" }}>—</span>}</td>
                            <td style={{ ...S.td, textAlign: "center" }}>
                              <span style={{ fontWeight: 600, color: utilPct && utilPct >= 90 ? "#f97316" : "#e5e5e5" }}>{s.attendee_count}</span>
                              {utilPct !== null && (
                                <span style={{ fontSize: 11, color: "#444", marginLeft: 4 }}>({utilPct}%)</span>
                              )}
                            </td>
                            <td style={S.td}>
                              {s.invoice_id
                                ? <span style={{ fontSize: 12, color: "#16A34A", fontFamily: "monospace" }}>{s.invoice_id}</span>
                                : <span style={{ color: "#333" }}>—</span>}
                            </td>
                            <td style={{ ...S.td, maxWidth: 200 }}>
                              <span style={{ overflow: "hidden", display: "-webkit-box", WebkitLineClamp: 2, WebkitBoxOrient: "vertical", fontSize: 12, color: "#555" }}>
                                {s.session_notes || "—"}
                              </span>
                            </td>
                            <td style={S.td}>
                              <div style={S.actionRow}>
                                <button style={S.btnGhost} onClick={() => openEditSession(s)}>Edit</button>
                                <button style={S.btnDanger} onClick={() => setDeleteTarget({ type: "session", id: s.id, label: s.group_session_id })}>Del</button>
                              </div>
                            </td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>
                <div style={{ padding: "12px 16px", borderTop: "1px solid #111", fontSize: 12, color: "#444" }}>
                  Showing {filteredSessions.length} of {sessions.length} sessions
                </div>
              </div>
            )}
          </>
        )}

      </div>{/* /inner */}

      {/* ══════════════════════════ ACCOUNT MODAL ══════════════════════════ */}
      {(modalMode === "create_account" || modalMode === "edit_account") && (
        <div style={S.overlay} onClick={e => { if (e.target === e.currentTarget) setModalMode(null); }}>
          <div style={S.modal}>
            <h2 style={S.modalTitle}>{modalMode === "create_account" ? "New Corporate Account" : "Edit Account"}</h2>

            {saveError && (
              <div style={{ ...S.errorBanner, marginBottom: 20 }}>
                <span>⚠</span><span>{saveError}</span>
              </div>
            )}

            <div style={S.formGrid}>
              <div style={S.formGroup}>
                <label style={S.label}>Account ID</label>
                <input style={{ ...S.input, color: "#555" }} value={accountForm.account_id} readOnly />
              </div>
              <div style={S.formGroup}>
                <label style={S.label}>Company Name *</label>
                <input style={S.input} placeholder="Acme Corp" value={accountForm.company_name}
                  onChange={e => setAccountForm(f => ({ ...f, company_name: e.target.value }))} />
              </div>
              <div style={S.formGroup}>
                <label style={S.label}>Billing Contact Name *</label>
                <input style={S.input} placeholder="Jane Smith" value={accountForm.billing_contact_name}
                  onChange={e => setAccountForm(f => ({ ...f, billing_contact_name: e.target.value }))} />
              </div>
              <div style={S.formGroup}>
                <label style={S.label}>Billing Email *</label>
                <input style={S.input} type="email" placeholder="billing@acme.com" value={accountForm.billing_email}
                  onChange={e => setAccountForm(f => ({ ...f, billing_email: e.target.value }))} />
              </div>
              <div style={S.formGroup}>
                <label style={S.label}>Billing Phone</label>
                <input style={S.input} placeholder="+1 555 000 0000" value={accountForm.billing_phone}
                  onChange={e => setAccountForm(f => ({ ...f, billing_phone: e.target.value }))} />
              </div>
              <div style={S.formGroup}>
                <label style={S.label}>Location</label>
                <input style={S.input} placeholder="123 Main St, City" value={accountForm.location}
                  onChange={e => setAccountForm(f => ({ ...f, location: e.target.value }))} />
              </div>
              <div style={S.formGroup}>
                <label style={S.label}>Contract Start *</label>
                <input style={S.input} type="date" value={accountForm.contract_start_date}
                  onChange={e => setAccountForm(f => ({ ...f, contract_start_date: e.target.value }))} />
              </div>
              <div style={S.formGroup}>
                <label style={S.label}>Contract End *</label>
                <input style={S.input} type="date" value={accountForm.contract_end_date}
                  onChange={e => setAccountForm(f => ({ ...f, contract_end_date: e.target.value }))} />
              </div>
              <div style={S.formGroup}>
                <label style={S.label}>Sessions / Month</label>
                <input style={S.input} type="number" min={1} max={9999} value={accountForm.sessions_per_month}
                  onChange={e => setAccountForm(f => ({ ...f, sessions_per_month: Number(e.target.value) }))} />
              </div>
              <div style={S.formGroup}>
                <label style={S.label}>Max Participants</label>
                <input style={S.input} type="number" min={1} max={9999} value={accountForm.max_participants}
                  onChange={e => setAccountForm(f => ({ ...f, max_participants: Number(e.target.value) }))} />
              </div>
              <div style={S.formGroup}>
                <label style={S.label}>Monthly Rate ($) *</label>
                <input style={S.input} type="number" min={0} step={0.01} placeholder="0.00" value={accountForm.monthly_rate}
                  onChange={e => setAccountForm(f => ({ ...f, monthly_rate: Number(e.target.value) }))} />
              </div>
              <div style={S.formGroup}>
                <label style={S.label}>Payment Terms</label>
                <select style={S.select} value={accountForm.payment_terms}
                  onChange={e => setAccountForm(f => ({ ...f, payment_terms: e.target.value }))}>
                  {PAYMENT_TERMS.map(t => <option key={t} value={t}>{t}</option>)}
                </select>
              </div>
            </div>

            <div style={S.modalFooter}>
              <button style={S.btnSecondary} onClick={() => setModalMode(null)}>Cancel</button>
              <button
                style={{ ...S.btnPrimary, opacity: saving ? 0.6 : 1 }}
                onClick={saveAccount}
                disabled={saving || !accountForm.company_name || !accountForm.billing_email || !accountForm.contract_start_date || !accountForm.contract_end_date}
              >
                {saving ? "Saving…" : modalMode === "create_account" ? "Create Account" : "Save Changes"}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* ══════════════════════════ SESSION MODAL ══════════════════════════ */}
      {(modalMode === "create_session" || modalMode === "edit_session") && (
        <div style={S.overlay} onClick={e => { if (e.target === e.currentTarget) setModalMode(null); }}>
          <div style={S.modal}>
            <h2 style={S.modalTitle}>{modalMode === "create_session" ? "Log Group Session" : "Edit Session"}</h2>

            {saveError && (
              <div style={{ ...S.errorBanner, marginBottom: 20 }}>
                <span>⚠</span><span>{saveError}</span>
              </div>
            )}

            <div style={S.formGrid}>
              <div style={S.formGroup}>
                <label style={S.label}>Session ID</label>
                <input style={{ ...S.input, color: "#555" }} value={sessionForm.group_session_id} readOnly />
              </div>
              <div style={S.formGroup}>
                <label style={S.label}>Corporate Account *</label>
                <select style={S.select} value={sessionForm.account_id}
                  onChange={e => setSessionForm(f => ({ ...f, account_id: e.target.value }))}>
                  <option value="">— Select Account —</option>
                  {accounts.map(a => <option key={a.id} value={a.account_id}>{a.company_name}</option>)}
                </select>
              </div>
              <div style={S.formGroup}>
                <label style={S.label}>Session Date *</label>
                <input style={S.input} type="date" value={sessionForm.session_date}
                  onChange={e => setSessionForm(f => ({ ...f, session_date: e.target.value }))} />
              </div>
              <div style={S.formGroup}>
                <label style={S.label}>Session Time</label>
                <input style={S.input} type="time" value={sessionForm.session_time}
                  onChange={e => setSessionForm(f => ({ ...f, session_time: e.target.value }))} />
              </div>
              <div style={S.formGroup}>
                <label style={S.label}>Attendee Count</label>
                <input style={S.input} type="number" min={0} max={9999} value={sessionForm.attendee_count}
                  onChange={e => setSessionForm(f => ({ ...f, attendee_count: Number(e.target.value) }))} />
              </div>
              <div style={S.formGroup}>
                <label style={S.label}>Invoice ID</label>
                <input style={S.input} placeholder="INV-2024-001" value={sessionForm.invoice_id}
                  onChange={e => setSessionForm(f => ({ ...f, invoice_id: e.target.value }))} />
              </div>
              <div style={{ ...S.formGroup, gridColumn: "1 / -1" }}>
                <label style={S.label}>Session Notes</label>
                <textarea
                  style={{ ...S.input, minHeight: 90, resize: "vertical" }}
                  placeholder="Describe the session, topics covered, special notes…"
                  value={sessionForm.session_notes}
                  onChange={e => setSessionForm(f => ({ ...f, session_notes: e.target.value }))}
                />
              </div>
            </div>

            <div style={S.modalFooter}>
              <button style={S.btnSecondary} onClick={() => setModalMode(null)}>Cancel</button>
              <button
                style={{ ...S.btnPrimary, opacity: saving ? 0.6 : 1 }}
                onClick={saveSession}
                disabled={saving || !sessionForm.account_id || !sessionForm.session_date}
              >
                {saving ? "Saving…" : modalMode === "create_session" ? "Log Session" : "Save Changes"}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* ══════════════════════════ DELETE CONFIRM ══════════════════════════ */}
      {deleteTarget && (
        <div style={{ ...S.overlay, alignItems: "center" }}>
          <div style={S.confirmBox}>
            <div style={{ fontSize: 32, textAlign: "center", marginBottom: 12 }}>🗑️</div>
            <h3 style={{ color: "#fff", textAlign: "center", marginBottom: 8 }}>Confirm Delete</h3>
            <p style={{ color: "#555", textAlign: "center", fontSize: 14, marginBottom: 24 }}>
              Are you sure you want to delete <strong style={{ color: "#e5e5e5" }}>{deleteTarget.label}</strong>?
              {deleteTarget.type === "account" && (
                <span style={{ display: "block", marginTop: 8, color: "#f87171", fontSize: 13 }}>
                  ⚠ This will not automatically delete associated sessions.
                </span>
              )}
            </p>
            {error && <div style={{ ...S.errorBanner, marginBottom: 16 }}>{error}</div>}
            <div style={{ display: "flex", gap: 12, justifyContent: "center" }}>
              <button style={S.btnSecondary} onClick={() => setDeleteTarget(null)} disabled={deleting}>Cancel</button>
              <button
                style={{ ...S.btnPrimary, background: "#dc2626", opacity: deleting ? 0.6 : 1 }}
                onClick={confirmDelete}
                disabled={deleting}
              >
                {deleting ? "Deleting…" : "Delete"}
              </button>
            </div>
          </div>
        </div>
      )}

    </div>
  );
}