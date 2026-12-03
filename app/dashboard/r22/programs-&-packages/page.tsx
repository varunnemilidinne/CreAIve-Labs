"use client";

import { useEffect, useState, useCallback } from "react";
import { useRouter } from "next/navigation";
import { supabase } from "@/lib/supabase";

interface Program {
  id: string;
  program_id: string;
  program_name: string;
  program_type: string;
  session_count: number;
  duration_weeks: number;
  price: number;
  sessions_per_week: number;
  is_recurring: boolean;
  recurring_interval: string;
  includes_nutrition_coaching: boolean;
  includes_group_sessions: boolean;
  tenant_id: string;
  created_at: string;
}

interface ClientPackage {
  id: string;
  program_id: string;
  client_id: string;
  sessions_used: number;
  sessions_remaining: number;
  start_date: string;
  expiry_date: string;
  payment_status: string;
  auto_renew: boolean;
  tenant_id: string;
  created_at: string;
  program_name?: string;
  client_name?: string;
}

interface Client {
  id: string;
  first_name: string;
  last_name: string;
}

const ACCENT = "#16A34A";
const BG = "#030303";
const CARD = "#0a0a0a";
const BORDER = "#111";
const MUTED = "#555";

const emptyProgram: Omit<Program, "id" | "tenant_id" | "created_at"> = {
  program_id: "",
  program_name: "",
  program_type: "individual",
  session_count: 0,
  duration_weeks: 0,
  price: 0,
  sessions_per_week: 0,
  is_recurring: false,
  recurring_interval: "",
  includes_nutrition_coaching: false,
  includes_group_sessions: false,
};

const emptyPackage: Omit<ClientPackage, "id" | "tenant_id" | "created_at" | "program_name" | "client_name"> = {
  program_id: "",
  client_id: "",
  sessions_used: 0,
  sessions_remaining: 0,
  start_date: "",
  expiry_date: "",
  payment_status: "pending",
  auto_renew: false,
};

export default function ProgramsPackagesPage() {
  const router = useRouter();
  const [tenantId, setTenantId] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [activeTab, setActiveTab] = useState<"programs" | "packages">("programs");

  // Programs state
  const [programs, setPrograms] = useState<Program[]>([]);
  const [programSearch, setProgramSearch] = useState("");
  const [programTypeFilter, setProgramTypeFilter] = useState("all");
  const [programSortField, setProgramSortField] = useState<keyof Program>("program_name");
  const [programSortDir, setProgramSortDir] = useState<"asc" | "desc">("asc");

  // Packages state
  const [packages, setPackages] = useState<ClientPackage[]>([]);
  const [packageSearch, setPackageSearch] = useState("");
  const [packageStatusFilter, setPackageStatusFilter] = useState("all");
  const [clients, setClients] = useState<Client[]>([]);

  // Modal state
  const [showProgramModal, setShowProgramModal] = useState(false);
  const [showPackageModal, setShowPackageModal] = useState(false);
  const [editingProgram, setEditingProgram] = useState<Program | null>(null);
  const [editingPackage, setEditingPackage] = useState<ClientPackage | null>(null);
  const [programForm, setProgramForm] = useState(emptyProgram);
  const [packageForm, setPackageForm] = useState(emptyPackage);
  const [saving, setSaving] = useState(false);
  const [deleteConfirm, setDeleteConfirm] = useState<{ type: "program" | "package"; id: string } | null>(null);

  useEffect(() => {
    (async () => {
      const { data: { user } } = await supabase.auth.getUser();
      if (!user) { router.push("/login"); return; }
      setTenantId(user.id);
    })();
  }, [router]);

  useEffect(() => {
    if (!tenantId) return;
    fetchAll(tenantId);
  }, [tenantId]);

  const fetchAll = async (tid: string) => {
    setLoading(true);
    setError(null);
    try {
      const [{ data: prog, error: pe }, { data: packs, error: pae }, { data: cls, error: ce }] = await Promise.all([
        supabase.from("programs").select("*").eq("tenant_id", tid).order("created_at", { ascending: false }),
        supabase.from("client_packages").select("*").eq("tenant_id", tid).order("created_at", { ascending: false }),
        supabase.from("clients").select("id, first_name, last_name").eq("tenant_id", tid),
      ]);
      if (pe) throw new Error(pe.message);
      if (pae) throw new Error(pae.message);
      if (ce) throw new Error(ce.message);
      setPrograms(prog || []);
      const cls2 = cls || [];
      setClients(cls2);
      const progMap = new Map((prog || []).map((p: Program) => [p.program_id, p.program_name]));
      const clientMap = new Map(cls2.map((c: Client) => [c.id, `${c.first_name} ${c.last_name}`]));
      setPackages((packs || []).map((pk: ClientPackage) => ({
        ...pk,
        program_name: progMap.get(pk.program_id) || pk.program_id,
        client_name: clientMap.get(pk.client_id) || pk.client_id,
      })));
    } catch (e: unknown) {
      setError(e instanceof Error ? e.message : "Failed to load data");
    } finally {
      setLoading(false);
    }
  };

  const filteredPrograms = programs
    .filter(p => {
      const q = programSearch.toLowerCase();
      const matches = p.program_name.toLowerCase().includes(q) || p.program_type.toLowerCase().includes(q);
      const typeMatch = programTypeFilter === "all" || p.program_type === programTypeFilter;
      return matches && typeMatch;
    })
    .sort((a, b) => {
      const av = a[programSortField] as string | number | boolean;
      const bv = b[programSortField] as string | number | boolean;
      if (av < bv) return programSortDir === "asc" ? -1 : 1;
      if (av > bv) return programSortDir === "asc" ? 1 : -1;
      return 0;
    });

  const filteredPackages = packages.filter(p => {
    const q = packageSearch.toLowerCase();
    const matches = (p.client_name || "").toLowerCase().includes(q) || (p.program_name || "").toLowerCase().includes(q);
    const statusMatch = packageStatusFilter === "all" || p.payment_status === packageStatusFilter;
    return matches && statusMatch;
  });

  const handleSort = (field: keyof Program) => {
    if (programSortField === field) setProgramSortDir(d => d === "asc" ? "desc" : "asc");
    else { setProgramSortField(field); setProgramSortDir("asc"); }
  };

  const openProgramModal = (p?: Program) => {
    if (p) { setEditingProgram(p); setProgramForm({ ...p }); }
    else { setEditingProgram(null); setProgramForm({ ...emptyProgram, program_id: `PRG-${Date.now()}` }); }
    setShowProgramModal(true);
  };

  const openPackageModal = (p?: ClientPackage) => {
    if (p) { setEditingPackage(p); setPackageForm({ ...p }); }
    else { setEditingPackage(null); setPackageForm({ ...emptyPackage }); }
    setShowPackageModal(true);
  };

  const saveProgram = async () => {
    if (!tenantId) return;
    setSaving(true);
    try {
      if (editingProgram) {
        const { error } = await supabase.from("programs").update({ ...programForm }).eq("id", editingProgram.id).eq("tenant_id", tenantId);
        if (error) throw new Error(error.message);
      } else {
        const { error } = await supabase.from("programs").insert([{ ...programForm, tenant_id: tenantId }]);
        if (error) throw new Error(error.message);
      }
      setShowProgramModal(false);
      fetchAll(tenantId);
    } catch (e: unknown) {
      alert(e instanceof Error ? e.message : "Save failed");
    } finally {
      setSaving(false);
    }
  };

  const savePackage = async () => {
    if (!tenantId) return;
    setSaving(true);
    try {
      if (editingPackage) {
        const { error } = await supabase.from("client_packages").update({ ...packageForm }).eq("id", editingPackage.id).eq("tenant_id", tenantId);
        if (error) throw new Error(error.message);
      } else {
        const { error } = await supabase.from("client_packages").insert([{ ...packageForm, tenant_id: tenantId }]);
        if (error) throw new Error(error.message);
      }
      setShowPackageModal(false);
      fetchAll(tenantId);
    } catch (e: unknown) {
      alert(e instanceof Error ? e.message : "Save failed");
    } finally {
      setSaving(false);
    }
  };

  const deleteItem = async () => {
    if (!deleteConfirm || !tenantId) return;
    const table = deleteConfirm.type === "program" ? "programs" : "client_packages";
    const { error } = await supabase.from(table).delete().eq("id", deleteConfirm.id).eq("tenant_id", tenantId);
    if (error) { alert(error.message); return; }
    setDeleteConfirm(null);
    fetchAll(tenantId);
  };

  const exportCSV = (type: "programs" | "packages") => {
    if (type === "programs") {
      const rows = [
        ["Program ID", "Name", "Type", "Sessions", "Weeks", "Price", "Per Week", "Recurring", "Nutrition", "Group"],
        ...filteredPrograms.map(p => [
          p.program_id, p.program_name, p.program_type, p.session_count, p.duration_weeks,
          p.price, p.sessions_per_week, p.is_recurring, p.includes_nutrition_coaching, p.includes_group_sessions
        ])
      ];
      downloadCSV(rows, "programs.csv");
    } else {
      const rows = [
        ["Client", "Program", "Used", "Remaining", "Start", "Expiry", "Status", "Auto Renew"],
        ...filteredPackages.map(p => [
          p.client_name, p.program_name, p.sessions_used, p.sessions_remaining,
          p.start_date, p.expiry_date, p.payment_status, p.auto_renew
        ])
      ];
      downloadCSV(rows, "client_packages.csv");
    }
  };

  const downloadCSV = (rows: (string | number | boolean | null | undefined)[][], filename: string) => {
    const csv = rows.map(r => r.map(v => `"${v}"`).join(",")).join("\n");
    const blob = new Blob([csv], { type: "text/csv" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a"); a.href = url; a.download = filename; a.click();
    URL.revokeObjectURL(url);
  };

  const paymentStatusColor = (s: string) => {
    if (s === "paid") return ACCENT;
    if (s === "pending") return "#EAB308";
    if (s === "overdue") return "#DC2626";
    return MUTED;
  };

  if (loading) return (
    <div style={{ background: BG, minHeight: "100vh", display: "flex", alignItems: "center", justifyContent: "center" }}>
      <div style={{ color: MUTED, fontSize: 16 }}>Loading programs & packages...</div>
    </div>
  );

  if (error) return (
    <div style={{ background: BG, minHeight: "100vh", display: "flex", alignItems: "center", justifyContent: "center" }}>
      <div style={{ background: CARD, border: `1px solid #DC2626`, borderRadius: 12, padding: 32, maxWidth: 400, textAlign: "center" }}>
        <div style={{ color: "#DC2626", fontSize: 18, marginBottom: 12 }}>Error Loading Data</div>
        <div style={{ color: MUTED, fontSize: 14, marginBottom: 20 }}>{error}</div>
        <button onClick={() => tenantId && fetchAll(tenantId)} style={{ background: ACCENT, color: "#fff", border: "none", borderRadius: 8, padding: "10px 24px", cursor: "pointer", fontSize: 14 }}>Retry</button>
      </div>
    </div>
  );

  return (
    <div style={{ background: BG, minHeight: "100vh", padding: "32px 24px", fontFamily: "system-ui, sans-serif" }}>
      {/* Header */}
      <div style={{ marginBottom: 28 }}>
        <h1 style={{ color: "#fff", fontSize: 26, fontWeight: 700, margin: 0 }}>Programs & Packages</h1>
        <p style={{ color: MUTED, fontSize: 14, marginTop: 6 }}>Build structured programs and track client package usage</p>
      </div>

      {/* Tabs */}
      <div style={{ display: "flex", gap: 4, marginBottom: 24, background: CARD, border: `1px solid ${BORDER}`, borderRadius: 10, padding: 4, width: "fit-content" }}>
        {(["programs", "packages"] as const).map(tab => (
          <button key={tab} onClick={() => setActiveTab(tab)}
            style={{ background: activeTab === tab ? ACCENT : "transparent", color: activeTab === tab ? "#fff" : MUTED, border: "none", borderRadius: 7, padding: "8px 20px", cursor: "pointer", fontSize: 14, fontWeight: 500, textTransform: "capitalize", transition: "all 0.2s" }}>
            {tab === "programs" ? "Programs" : "Client Packages"}
          </button>
        ))}
      </div>

      {activeTab === "programs" && (
        <>
          {/* Programs toolbar */}
          <div style={{ display: "flex", gap: 12, marginBottom: 20, flexWrap: "wrap", alignItems: "center" }}>
            <input value={programSearch} onChange={e => setProgramSearch(e.target.value)} placeholder="Search programs..."
              style={{ background: CARD, border: `1px solid ${BORDER}`, color: "#fff", borderRadius: 8, padding: "10px 14px", fontSize: 14, flex: 1, minWidth: 200, outline: "none" }} />
            <select value={programTypeFilter} onChange={e => setProgramTypeFilter(e.target.value)}
              style={{ background: CARD, border: `1px solid ${BORDER}`, color: "#fff", borderRadius: 8, padding: "10px 14px", fontSize: 14, outline: "none" }}>
              <option value="all">All Types</option>
              <option value="individual">Individual</option>
              <option value="group">Group</option>
              <option value="online">Online</option>
              <option value="hybrid">Hybrid</option>
            </select>
            <button onClick={() => exportCSV("programs")}
              style={{ background: CARD, border: `1px solid ${BORDER}`, color: "#fff", borderRadius: 8, padding: "10px 18px", cursor: "pointer", fontSize: 14, display: "flex", alignItems: "center", gap: 6 }}>
              ⬇ Export CSV
            </button>
            <button onClick={() => openProgramModal()}
              style={{ background: ACCENT, color: "#fff", border: "none", borderRadius: 8, padding: "10px 20px", cursor: "pointer", fontSize: 14, fontWeight: 600 }}>
              + New Program
            </button>
          </div>

          {/* Programs table */}
          {filteredPrograms.length === 0 ? (
            <div style={{ background: CARD, border: `1px solid ${BORDER}`, borderRadius: 12, padding: 60, textAlign: "center" }}>
              <div style={{ fontSize: 40, marginBottom: 12 }}>📦</div>
              <div style={{ color: "#fff", fontSize: 16, marginBottom: 8 }}>{programSearch || programTypeFilter !== "all" ? "No programs match your filters" : "No programs yet"}</div>
              <div style={{ color: MUTED, fontSize: 14, marginBottom: 20 }}>Create your first program to get started</div>
              <button onClick={() => openProgramModal()} style={{ background: ACCENT, color: "#fff", border: "none", borderRadius: 8, padding: "10px 24px", cursor: "pointer", fontSize: 14 }}>+ New Program</button>
            </div>
          ) : (
            <div style={{ background: CARD, border: `1px solid ${BORDER}`, borderRadius: 12, overflow: "hidden" }}>
              <div style={{ overflowX: "auto" }}>
                <table style={{ width: "100%", borderCollapse: "collapse" }}>
                  <thead>
                    <tr style={{ borderBottom: `1px solid ${BORDER}` }}>
                      {[
                        { label: "Program", field: "program_name" as keyof Program },
                        { label: "Type", field: "program_type" as keyof Program },
                        { label: "Sessions", field: "session_count" as keyof Program },
                        { label: "Weeks", field: "duration_weeks" as keyof Program },
                        { label: "Price", field: "price" as keyof Program },
                        { label: "Per Week", field: "sessions_per_week" as keyof Program },
                        { label: "Features", field: null },
                        { label: "Actions", field: null },
                      ].map(col => (
                        <th key={col.label} onClick={() => col.field && handleSort(col.field)}
                          style={{ padding: "14px 16px", textAlign: "left", color: MUTED, fontSize: 12, fontWeight: 600, textTransform: "uppercase", letterSpacing: 1, cursor: col.field ? "pointer" : "default", whiteSpace: "nowrap", userSelect: "none" }}>
                          {col.label} {col.field && programSortField === col.field ? (programSortDir === "asc" ? "↑" : "↓") : ""}
                        </th>
                      ))}
                    </tr>
                  </thead>
                  <tbody>
                    {filteredPrograms.map((p, i) => (
                      <tr key={p.id} style={{ borderBottom: i < filteredPrograms.length - 1 ? `1px solid ${BORDER}` : "none", transition: "background 0.15s" }}
                        onMouseEnter={e => (e.currentTarget.style.background = "#111")}
                        onMouseLeave={e => (e.currentTarget.style.background = "transparent")}>
                        <td style={{ padding: "14px 16px" }}>
                          <div style={{ color: "#fff", fontWeight: 600, fontSize: 14 }}>{p.program_name}</div>
                          <div style={{ color: MUTED, fontSize: 12 }}>{p.program_id}</div>
                        </td>
                        <td style={{ padding: "14px 16px" }}>
                          <span style={{ background: "#111", border: `1px solid ${BORDER}`, color: "#ccc", borderRadius: 6, padding: "3px 10px", fontSize: 12, textTransform: "capitalize" }}>{p.program_type}</span>
                        </td>
                        <td style={{ padding: "14px 16px", color: "#fff", fontSize: 14 }}>{p.session_count}</td>
                        <td style={{ padding: "14px 16px", color: "#fff", fontSize: 14 }}>{p.duration_weeks}w</td>
                        <td style={{ padding: "14px 16px", color: ACCENT, fontSize: 14, fontWeight: 600 }}>${Number(p.price).toFixed(2)}</td>
                        <td style={{ padding: "14px 16px", color: "#fff", fontSize: 14 }}>{p.sessions_per_week}/wk</td>
                        <td style={{ padding: "14px 16px" }}>
                          <div style={{ display: "flex", gap: 6, flexWrap: "wrap" }}>
                            {p.is_recurring && <span style={{ background: "#052e16", color: ACCENT, borderRadius: 6, padding: "2px 8px", fontSize: 11 }}>Recurring</span>}
                            {p.includes_nutrition_coaching && <span style={{ background: "#1a1a00", color: "#EAB308", borderRadius: 6, padding: "2px 8px", fontSize: 11 }}>Nutrition</span>}
                            {p.includes_group_sessions && <span style={{ background: "#0f172a", color: "#60A5FA", borderRadius: 6, padding: "2px 8px", fontSize: 11 }}>Group</span>}
                          </div>
                        </td>
                        <td style={{ padding: "14px 16px" }}>
                          <div style={{ display: "flex", gap: 8 }}>
                            <button onClick={() => openProgramModal(p)} style={{ background: "transparent", border: `1px solid ${BORDER}`, color: "#fff", borderRadius: 6, padding: "6px 14px", cursor: "pointer", fontSize: 13 }}>Edit</button>
                            <button onClick={() => setDeleteConfirm({ type: "program", id: p.id })} style={{ background: "transparent", border: "1px solid #DC2626", color: "#DC2626", borderRadius: 6, padding: "6px 14px", cursor: "pointer", fontSize: 13 }}>Delete</button>
                          </div>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          )}
        </>
      )}

      {activeTab === "packages" && (
        <>
          {/* Packages toolbar */}
          <div style={{ display: "flex", gap: 12, marginBottom: 20, flexWrap: "wrap", alignItems: "center" }}>
            <input value={packageSearch} onChange={e => setPackageSearch(e.target.value)} placeholder="Search by client or program..."
              style={{ background: CARD, border: `1px solid ${BORDER}`, color: "#fff", borderRadius: 8, padding: "10px 14px", fontSize: 14, flex: 1, minWidth: 200, outline: "none" }} />
            <select value={packageStatusFilter} onChange={e => setPackageStatusFilter(e.target.value)}
              style={{ background: CARD, border: `1px solid ${BORDER}`, color: "#fff", borderRadius: 8, padding: "10px 14px", fontSize: 14, outline: "none" }}>
              <option value="all">All Statuses</option>
              <option value="paid">Paid</option>
              <option value="pending">Pending</option>
              <option value="overdue">Overdue</option>
            </select>
            <button onClick={() => exportCSV("packages")}
              style={{ background: CARD, border: `1px solid ${BORDER}`, color: "#fff", borderRadius: 8, padding: "10px 18px", cursor: "pointer", fontSize: 14 }}>
              ⬇ Export CSV
            </button>
            <button onClick={() => openPackageModal()}
              style={{ background: ACCENT, color: "#fff", border: "none", borderRadius: 8, padding: "10px 20px", cursor: "pointer", fontSize: 14, fontWeight: 600 }}>
              + Assign Package
            </button>
          </div>

          {filteredPackages.length === 0 ? (
            <div style={{ background: CARD, border: `1px solid ${BORDER}`, borderRadius: 12, padding: 60, textAlign: "center" }}>
              <div style={{ fontSize: 40, marginBottom: 12 }}>📋</div>
              <div style={{ color: "#fff", fontSize: 16, marginBottom: 8 }}>{packageSearch || packageStatusFilter !== "all" ? "No packages match your filters" : "No client packages yet"}</div>
              <div style={{ color: MUTED, fontSize: 14, marginBottom: 20 }}>Assign a program package to a client to track their sessions</div>
              <button onClick={() => openPackageModal()} style={{ background: ACCENT, color: "#fff", border: "none", borderRadius: 8, padding: "10px 24px", cursor: "pointer", fontSize: 14 }}>+ Assign Package</button>
            </div>
          ) : (
            <div style={{ background: CARD, border: `1px solid ${BORDER}`, borderRadius: 12, overflow: "hidden" }}>
              <div style={{ overflowX: "auto" }}>
                <table style={{ width: "100%", borderCollapse: "collapse" }}>
                  <thead>
                    <tr style={{ borderBottom: `1px solid ${BORDER}` }}>
                      {["Client", "Program", "Sessions Used", "Remaining", "Start Date", "Expiry", "Payment", "Auto Renew", "Actions"].map(h => (
                        <th key={h} style={{ padding: "14px 16px", textAlign: "left", color: MUTED, fontSize: 12, fontWeight: 600, textTransform: "uppercase", letterSpacing: 1, whiteSpace: "nowrap" }}>{h}</th>
                      ))}
                    </tr>
                  </thead>
                  <tbody>
                    {filteredPackages.map((p, i) => {
                      const total = p.sessions_used + p.sessions_remaining;
                      const pct = total > 0 ? (p.sessions_used / total) * 100 : 0;
                      return (
                        <tr key={p.id} style={{ borderBottom: i < filteredPackages.length - 1 ? `1px solid ${BORDER}` : "none" }}
                          onMouseEnter={e => (e.currentTarget.style.background = "#111")}
                          onMouseLeave={e => (e.currentTarget.style.background = "transparent")}>
                          <td style={{ padding: "14px 16px", color: "#fff", fontSize: 14, fontWeight: 600 }}>{p.client_name}</td>
                          <td style={{ padding: "14px 16px", color: "#ccc", fontSize: 14 }}>{p.program_name}</td>
                          <td style={{ padding: "14px 16px" }}>
                            <div style={{ color: "#fff", fontSize: 14, marginBottom: 4 }}>{p.sessions_used} / {total}</div>
                            <div style={{ background: "#111", borderRadius: 4, height: 4, width: 80 }}>
                              <div style={{ background: pct > 80 ? "#DC2626" : ACCENT, borderRadius: 4, height: 4, width: `${Math.min(pct, 100)}%`, transition: "width 0.3s" }} />
                            </div>
                          </td>
                          <td style={{ padding: "14px 16px", color: p.sessions_remaining <= 2 ? "#DC2626" : ACCENT, fontSize: 14, fontWeight: 600 }}>{p.sessions_remaining}</td>
                          <td style={{ padding: "14px 16px", color: MUTED, fontSize: 13 }}>{p.start_date ? new Date(p.start_date).toLocaleDateString() : "—"}</td>
                          <td style={{ padding: "14px 16px", color: MUTED, fontSize: 13 }}>{p.expiry_date ? new Date(p.expiry_date).toLocaleDateString() : "—"}</td>
                          <td style={{ padding: "14px 16px" }}>
                            <span style={{ background: "#111", border: `1px solid ${paymentStatusColor(p.payment_status)}`, color: paymentStatusColor(p.payment_status), borderRadius: 6, padding: "3px 10px", fontSize: 12, textTransform: "capitalize" }}>{p.payment_status}</span>
                          </td>
                          <td style={{ padding: "14px 16px", color: p.auto_renew ? ACCENT : MUTED, fontSize: 13 }}>{p.auto_renew ? "Yes" : "No"}</td>
                          <td style={{ padding: "14px 16px" }}>
                            <div style={{ display: "flex", gap: 8 }}>
                              <button onClick={() => openPackageModal(p)} style={{ background: "transparent", border: `1px solid ${BORDER}`, color: "#fff", borderRadius: 6, padding: "6px 14px", cursor: "pointer", fontSize: 13 }}>Edit</button>
                              <button onClick={() => setDeleteConfirm({ type: "package", id: p.id })} style={{ background: "transparent", border: "1px solid #DC2626", color: "#DC2626", borderRadius: 6, padding: "6px 14px", cursor: "pointer", fontSize: 13 }}>Delete</button>
                            </div>
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            </div>
          )}
        </>
      )}

      {/* Program Modal */}
      {showProgramModal && (
        <div style={{ position: "fixed", inset: 0, background: "rgba(0,0,0,0.8)", zIndex: 50, display: "flex", alignItems: "flex-end", justifyContent: "center" }} onClick={() => setShowProgramModal(false)}>
          <div onClick={e => e.stopPropagation()} style={{ background: CARD, border: `1px solid ${BORDER}`, borderRadius: "16px 16px 0 0", width: "100%", maxWidth: 640, maxHeight: "90vh", overflow: "auto", padding: 32 }}>
            <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: 24 }}>
              <h2 style={{ color: "#fff", fontSize: 20, fontWeight: 700, margin: 0 }}>{editingProgram ? "Edit Program" : "New Program"}</h2>
              <button onClick={() => setShowProgramModal(false)} style={{ background: "transparent", border: "none", color: MUTED, fontSize: 22, cursor: "pointer" }}>✕</button>
            </div>
            <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 16 }}>
              {[
                { label: "Program ID", key: "program_id", type: "text" },
                { label: "Program Name", key: "program_name", type: "text" },
                { label: "Session Count", key: "session_count", type: "number" },
                { label: "Duration (weeks)", key: "duration_weeks", type: "number" },
                { label: "Price ($)", key: "price", type: "number" },
                { label: "Sessions Per Week", key: "sessions_per_week", type: "number" },
                { label: "Recurring Interval", key: "recurring_interval", type: "text" },
              ].map(f => (
                <div key={f.key} style={{ display: "flex", flexDirection: "column", gap: 6 }}>
                  <label style={{ color: MUTED, fontSize: 12, fontWeight: 600, textTransform: "uppercase", letterSpacing: 0.5 }}>{f.label}</label>
                  <input type={f.type} value={(programForm as Record<string, unknown>)[f.key] as string | number || ""}
                    onChange={e => setProgramForm(prev => ({ ...prev, [f.key]: f.type === "number" ? Number(e.target.value) : e.target.value }))}
                    style={{ background: "#111", border: `1px solid ${BORDER}`, color: "#fff", borderRadius: 8, padding: "10px 12px", fontSize: 14, outline: "none" }} />
                </div>
              ))}
              <div style={{ display: "flex", flexDirection: "column", gap: 6 }}>
                <label style={{ color: MUTED, fontSize: 12, fontWeight: 600, textTransform: "uppercase", letterSpacing: 0.5 }}>Program Type</label>
                <select value={programForm.program_type} onChange={e => setProgramForm(prev => ({ ...prev, program_type: e.target.value }))}
                  style={{ background: "#111", border: `1px solid ${BORDER}`, color: "#fff", borderRadius: 8, padding: "10px 12px", fontSize: 14, outline: "none" }}>
                  <option value="individual">Individual</option>
                  <option value="group">Group</option>
                  <option value="online">Online</option>
                  <option value="hybrid">Hybrid</option>
                </select>
              </div>
            </div>
            <div style={{ display: "flex", gap: 20, marginTop: 16 }}>
              {[
                { label: "Is Recurring", key: "is_recurring" },
                { label: "Includes Nutrition Coaching", key: "includes_nutrition_coaching" },
                { label: "Includes Group Sessions", key: "includes_group_sessions" },
              ].map(f => (
                <label key={f.key} style={{ display: "flex", alignItems: "center", gap: 8, cursor: "pointer", color: "#ccc", fontSize: 14 }}>
                  <input type="checkbox" checked={(programForm as Record<string, unknown>)[f.key] as boolean || false}
                    onChange={e => setProgramForm(prev => ({ ...prev, [f.key]: e.target.checked }))}
                    style={{ accentColor: ACCENT, width: 16, height: 16 }} />
                  {f.label}
                </label>
              ))}
            </div>
            <div style={{ display: "flex", gap: 12, marginTop: 24 }}>
              <button onClick={() => setShowProgramModal(false)} style={{ flex: 1, background: "transparent", border: `1px solid ${BORDER}`, color: "#fff", borderRadius: 8, padding: "12px", cursor: "pointer", fontSize: 15 }}>Cancel</button>
              <button onClick={saveProgram} disabled={saving}
                style={{ flex: 1, background: ACCENT, color: "#fff", border: "none", borderRadius: 8, padding: "12px", cursor: "pointer", fontSize: 15, fontWeight: 600, opacity: saving ? 0.7 : 1 }}>
                {saving ? "Saving..." : editingProgram ? "Update Program" : "Create Program"}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Package Modal */}
      {showPackageModal && (
        <div style={{ position: "fixed", inset: 0, background: "rgba(0,0,0,0.8)", zIndex: 50, display: "flex", alignItems: "flex-end", justifyContent: "center" }} onClick={() => setShowPackageModal(false)}>
          <div onClick={e => e.stopPropagation()} style={{ background: CARD, border: `1px solid ${BORDER}`, borderRadius: "16px 16px 0 0", width: "100%", maxWidth: 640, maxHeight: "90vh", overflow: "auto", padding: 32 }}>
            <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: 24 }}>
              <h2 style={{ color: "#fff", fontSize: 20, fontWeight: 700, margin: 0 }}>{editingPackage ? "Edit Package" : "Assign Package"}</h2>
              <button onClick={() => setShowPackageModal(false)} style={{ background: "transparent", border: "none", color: MUTED, fontSize: 22, cursor: "pointer" }}>✕</button>
            </div>
            <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 16 }}>
              <div style={{ display: "flex", flexDirection: "column", gap: 6 }}>
                <label style={{ color: MUTED, fontSize: 12, fontWeight: 600, textTransform: "uppercase" }}>Client</label>
                <select value={packageForm.client_id} onChange={e => setPackageForm(prev => ({ ...prev, client_id: e.target.value }))}
                  style={{ background: "#111", border: `1px solid ${BORDER}`, color: "#fff", borderRadius: 8, padding: "10px 12px", fontSize: 14, outline: "none" }}>
                  <option value="">Select client</option>
                  {clients.map(c => <option key={c.id} value={c.id}>{c.first_name} {c.last_name}</option>)}
                </select>
              </div>
              <div style={{ display: "flex", flexDirection: "column", gap: 6 }}>
                <label style={{ color: MUTED, fontSize: 12, fontWeight: 600, textTransform: "uppercase" }}>Program</label>
                <select value={packageForm.program_id} onChange={e => setPackageForm(prev => ({ ...prev, program_id: e.target.value }))}
                  style={{ background: "#111", border: `1px solid ${BORDER}`, color: "#fff", borderRadius: 8, padding: "10px 12px", fontSize: 14, outline: "none" }}>
                  <option value="">Select program</option>
                  {programs.map(p => <option key={p.program_id} value={p.program_id}>{p.program_name}</option>)}
                </select>
              </div>
              {[
                { label: "Sessions Used", key: "sessions_used", type: "number" },
                { label: "Sessions Remaining", key: "sessions_remaining", type: "number" },
                { label: "Start Date", key: "start_date", type: "date" },
                { label: "Expiry Date", key: "expiry_date", type: "date" },
              ].map(f => (
                <div key={f.key} style={{ display: "flex", flexDirection: "column", gap: 6 }}>
                  <label style={{ color: MUTED, fontSize: 12, fontWeight: 600, textTransform: "uppercase" }}>{f.label}</label>
                  <input type={f.type} value={(packageForm as Record<string, unknown>)[f.key] as string || ""}
                    onChange={e => setPackageForm(prev => ({ ...prev, [f.key]: f.type === "number" ? Number(e.target.value) : e.target.value }))}
                    style={{ background: "#111", border: `1px solid ${BORDER}`, color: "#fff", borderRadius: 8, padding: "10px 12px", fontSize: 14, outline: "none", colorScheme: "dark" }} />
                </div>
              ))}
              <div style={{ display: "flex", flexDirection: "column", gap: 6 }}>
                <label style={{ color: MUTED, fontSize: 12, fontWeight: 600, textTransform: "uppercase" }}>Payment Status</label>
                <select value={packageForm.payment_status} onChange={e => setPackageForm(prev => ({ ...prev, payment_status: e.target.value }))}
                  style={{ background: "#111", border: `1px solid ${BORDER}`, color: "#fff", borderRadius: 8, padding: "10px 12px", fontSize: 14, outline: "none" }}>
                  <option value="pending">Pending</option>
                  <option value="paid">Paid</option>
                  <option value="overdue">Overdue</option>
                </select>
              </div>
            </div>
            <label style={{ display: "flex", alignItems: "center", gap: 8, cursor: "pointer", color: "#ccc", fontSize: 14, marginTop: 16 }}>
              <input type="checkbox" checked={packageForm.auto_renew} onChange={e => setPackageForm(prev => ({ ...prev, auto_renew: e.target.checked }))}
                style={{ accentColor: ACCENT, width: 16, height: 16 }} />
              Auto Renew
            </label>
            <div style={{ display: "flex", gap: 12, marginTop: 24 }}>
              <button onClick={() => setShowPackageModal(false)} style={{ flex: 1, background: "transparent", border: `1px solid ${BORDER}`, color: "#fff", borderRadius: 8, padding: "12px", cursor: "pointer", fontSize: 15 }}>Cancel</button>
              <button onClick={savePackage} disabled={saving}
                style={{ flex: 1, background: ACCENT, color: "#fff", border: "none", borderRadius: 8, padding: "12px", cursor: "pointer", fontSize: 15, fontWeight: 600, opacity: saving ? 0.7 : 1 }}>
                {saving ? "Saving..." : editingPackage ? "Update Package" : "Assign Package"}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Delete Confirm */}
      {deleteConfirm && (
        <div style={{ position: "fixed", inset: 0, background: "rgba(0,0,0,0.8)", zIndex: 60, display: "flex", alignItems: "center", justifyContent: "center" }}>
          <div style={{ background: CARD, border: `1px solid #DC2626`, borderRadius: 12, padding: 32, maxWidth: 380, width: "90%", textAlign: "center" }}>
            <div style={{ fontSize: 36, marginBottom: 12 }}>⚠️</div>
            <div style={{ color: "#fff", fontSize: 17, fontWeight: 600, marginBottom: 8 }}>Confirm Delete</div>
            <div style={{ color: MUTED, fontSize: 14, marginBottom: 24 }}>This action cannot be undone. The {deleteConfirm.type} will be permanently removed.</div>
            <div style={{ display: "flex", gap: 12 }}>
              <button onClick={() => setDeleteConfirm(null)} style={{ flex: 1, background: "transparent", border: `1px solid ${BORDER}`, color: "#fff", borderRadius: 8, padding: "11px", cursor: "pointer", fontSize: 14 }}>Cancel</button>
              <button onClick={deleteItem} style={{ flex: 1, background: "#DC2626", color: "#fff", border: "none", borderRadius: 8, padding: "11px", cursor: "pointer", fontSize: 14, fontWeight: 600 }}>Delete</button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}