"use client";

import { useEffect, useState, useCallback } from "react";
import { useRouter } from "next/navigation";
import { supabase } from "@/lib/supabase";

interface BroadcastCampaign {
  id: string;
  campaign_id: string;
  campaign_name: string;
  target_segment: string;
  message_text: string;
  scheduled_date: string;
  scheduled_time: string;
  sent_date: string;
  total_recipients: number;
  delivered_count: number;
  replied_count: number;
  opt_out_count: number;
  linked_festival: string;
  linked_product: string;
  status: string;
  created_by: string;
  notes: string;
  tenant_id: string;
  created_at: string;
}

const SEGMENTS = ["All Customers", "VIP Members", "Festival Buyers", "Regular Buyers", "New Customers", "Inactive 30d", "Bulk Buyers", "Online Orders"];
const STATUSES = ["draft", "scheduled", "sending", "sent", "paused", "cancelled"];
const STATUS_COLORS: Record<string, { bg: string; color: string }> = {
  draft: { bg: "#1a1a00", color: "#cccc00" },
  scheduled: { bg: "#001a33", color: "#4db8ff" },
  sending: { bg: "#1a0a00", color: "#FF6B00" },
  sent: { bg: "#001a0d", color: "#00cc66" },
  paused: { bg: "#1a001a", color: "#cc66ff" },
  cancelled: { bg: "#1a0000", color: "#ff4444" },
};

const FESTIVALS = ["Diwali", "Navratri", "Holi", "Eid", "Christmas", "New Year", "Dussehra", "Ganesh Chaturthi", "Pongal", "Baisakhi", "None"];

const emptyForm = {
  campaign_id: "",
  campaign_name: "",
  target_segment: "All Customers",
  message_text: "",
  scheduled_date: "",
  scheduled_time: "",
  sent_date: "",
  total_recipients: 0,
  delivered_count: 0,
  replied_count: 0,
  opt_out_count: 0,
  linked_festival: "None",
  linked_product: "",
  status: "draft",
  created_by: "",
  notes: "",
};

export default function BroadcastsPage() {
  const router = useRouter();
  const [tenantId, setTenantId] = useState<string | null>(null);
  const [campaigns, setCampaigns] = useState<BroadcastCampaign[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [search, setSearch] = useState("");
  const [filterStatus, setFilterStatus] = useState("all");
  const [filterSegment, setFilterSegment] = useState("all");
  const [sortField, setSortField] = useState<keyof BroadcastCampaign>("created_at");
  const [sortDir, setSortDir] = useState<"asc" | "desc">("desc");
  const [showModal, setShowModal] = useState(false);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [form, setForm] = useState({ ...emptyForm });
  const [formError, setFormError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const [deleteId, setDeleteId] = useState<string | null>(null);
  const [deleteConfirm, setDeleteConfirm] = useState(false);
  const [deleting, setDeleting] = useState(false);
  const [expandedId, setExpandedId] = useState<string | null>(null);
  const [exportLoading, setExportLoading] = useState(false);

  useEffect(() => {
    async function init() {
      const { data: { user } } = await supabase.auth.getUser();
      if (!user) { router.push("/login"); return; }
      const { data: profile } = await supabase
        .from("profiles")
        .select("tenant_id")
        .eq("id", user.id)
        .single();
      if (!profile?.tenant_id) { router.push("/login"); return; }
      setTenantId(profile.tenant_id);
    }
    init();
  }, [router]);

  const fetchCampaigns = useCallback(async () => {
    if (!tenantId) return;
    setLoading(true);
    setError(null);
    try {
      const { data, error: dbError } = await supabase
        .from("broadcast_campaigns")
        .select("*")
        .eq("tenant_id", tenantId)
        .order(sortField as string, { ascending: sortDir === "asc" });
      if (dbError) throw dbError;
      setCampaigns(data || []);
    } catch (e: unknown) {
      setError(e instanceof Error ? e.message : "Failed to load campaigns");
    } finally {
      setLoading(false);
    }
  }, [tenantId, sortField, sortDir]);

  useEffect(() => { fetchCampaigns(); }, [fetchCampaigns]);

  const filtered = campaigns.filter(c => {
    const matchSearch =
      c.campaign_name?.toLowerCase().includes(search.toLowerCase()) ||
      c.campaign_id?.toLowerCase().includes(search.toLowerCase()) ||
      c.message_text?.toLowerCase().includes(search.toLowerCase()) ||
      c.linked_festival?.toLowerCase().includes(search.toLowerCase());
    const matchStatus = filterStatus === "all" || c.status === filterStatus;
    const matchSegment = filterSegment === "all" || c.target_segment === filterSegment;
    return matchSearch && matchStatus && matchSegment;
  });

  const handleSort = (field: keyof BroadcastCampaign) => {
    if (sortField === field) setSortDir(d => d === "asc" ? "desc" : "asc");
    else { setSortField(field); setSortDir("asc"); }
  };

  const openCreate = () => {
    setEditingId(null);
    setForm({ ...emptyForm, campaign_id: `BC-${Date.now()}` });
    setFormError(null);
    setShowModal(true);
  };

  const openEdit = (c: BroadcastCampaign) => {
    setEditingId(c.id);
    setForm({
      campaign_id: c.campaign_id || "",
      campaign_name: c.campaign_name || "",
      target_segment: c.target_segment || "All Customers",
      message_text: c.message_text || "",
      scheduled_date: c.scheduled_date || "",
      scheduled_time: c.scheduled_time || "",
      sent_date: c.sent_date || "",
      total_recipients: c.total_recipients || 0,
      delivered_count: c.delivered_count || 0,
      replied_count: c.replied_count || 0,
      opt_out_count: c.opt_out_count || 0,
      linked_festival: c.linked_festival || "None",
      linked_product: c.linked_product || "",
      status: c.status || "draft",
      created_by: c.created_by || "",
      notes: c.notes || "",
    });
    setFormError(null);
    setShowModal(true);
  };

  const handleSave = async () => {
    if (!tenantId) return;
    if (!form.campaign_name.trim()) { setFormError("Campaign name is required"); return; }
    if (!form.message_text.trim()) { setFormError("Message text is required"); return; }
    setSaving(true);
    setFormError(null);
    try {
      const payload = { ...form, tenant_id: tenantId };
      if (editingId) {
        const { error: dbError } = await supabase
          .from("broadcast_campaigns")
          .update(payload)
          .eq("id", editingId)
          .eq("tenant_id", tenantId);
        if (dbError) throw dbError;
      } else {
        const { error: dbError } = await supabase
          .from("broadcast_campaigns")
          .insert([payload]);
        if (dbError) throw dbError;
      }
      setShowModal(false);
      await fetchCampaigns();
    } catch (e: unknown) {
      setFormError(e instanceof Error ? e.message : "Save failed");
    } finally {
      setSaving(false);
    }
  };

  const handleDelete = async () => {
    if (!tenantId || !deleteId) return;
    setDeleting(true);
    try {
      await supabase
        .from("broadcast_recipients")
        .delete()
        .eq("campaign_id", deleteId)
        .eq("tenant_id", tenantId);
      const { error: dbError } = await supabase
        .from("broadcast_campaigns")
        .delete()
        .eq("id", deleteId)
        .eq("tenant_id", tenantId);
      if (dbError) throw dbError;
      setDeleteConfirm(false);
      setDeleteId(null);
      await fetchCampaigns();
    } catch (e: unknown) {
      setError(e instanceof Error ? e.message : "Delete failed");
    } finally {
      setDeleting(false);
    }
  };

  const exportCSV = async () => {
    if (!tenantId) return;
    setExportLoading(true);
    try {
      const { data } = await supabase
        .from("broadcast_campaigns")
        .select("*")
        .eq("tenant_id", tenantId);
      if (!data) return;
      const headers = ["Campaign ID", "Campaign Name", "Segment", "Status", "Scheduled Date", "Sent Date", "Total Recipients", "Delivered", "Replied", "Opt-Outs", "Festival", "Product", "Created By", "Notes"];
      const rows = data.map(r => [
        r.campaign_id, r.campaign_name, r.target_segment, r.status,
        r.scheduled_date, r.sent_date, r.total_recipients, r.delivered_count,
        r.replied_count, r.opt_out_count, r.linked_festival, r.linked_product,
        r.created_by, `"${(r.notes || "").replace(/"/g, '""')}"`
      ]);
      const csv = [headers, ...rows].map(r => r.join(",")).join("\n");
      const blob = new Blob([csv], { type: "text/csv" });
      const url = URL.createObjectURL(blob);
      const a = document.createElement("a");
      a.href = url;
      a.download = `broadcasts_${new Date().toISOString().slice(0, 10)}.csv`;
      a.click();
      URL.revokeObjectURL(url);
    } finally {
      setExportLoading(false);
    }
  };

  const deliveryRate = (c: BroadcastCampaign) =>
    c.total_recipients > 0 ? ((c.delivered_count / c.total_recipients) * 100).toFixed(1) : "0.0";
  const replyRate = (c: BroadcastCampaign) =>
    c.delivered_count > 0 ? ((c.replied_count / c.delivered_count) * 100).toFixed(1) : "0.0";
  const optOutRate = (c: BroadcastCampaign) =>
    c.total_recipients > 0 ? ((c.opt_out_count / c.total_recipients) * 100).toFixed(1) : "0.0";

  const totalSent = campaigns.filter(c => c.status === "sent").reduce((a, c) => a + (c.total_recipients || 0), 0);
  const totalDelivered = campaigns.filter(c => c.status === "sent").reduce((a, c) => a + (c.delivered_count || 0), 0);
  const totalOptOuts = campaigns.reduce((a, c) => a + (c.opt_out_count || 0), 0);

  const SortIcon = ({ field }: { field: keyof BroadcastCampaign }) => (
    <span style={{ color: sortField === field ? "#FF6B00" : "#333", marginLeft: 4, fontSize: 10 }}>
      {sortField === field ? (sortDir === "asc" ? "▲" : "▼") : "⇅"}
    </span>
  );

  return (
    <div style={{ background: "#030303", minHeight: "100vh", padding: "24px", fontFamily: "'Inter', sans-serif", color: "#fff" }}>
      {/* Header */}
      <div style={{ display: "flex", justifyContent: "space-between", alignItems: "flex-start", marginBottom: 28, flexWrap: "wrap", gap: 16 }}>
        <div>
          <div style={{ display: "flex", alignItems: "center", gap: 10, marginBottom: 4 }}>
            <span style={{ fontSize: 28 }}>📣</span>
            <h1 style={{ fontSize: 24, fontWeight: 700, margin: 0, color: "#fff" }}>WhatsApp Broadcasts</h1>
          </div>
          <p style={{ color: "#555", fontSize: 13, margin: 0 }}>Manage campaigns, segments & delivery analytics for Indiabazar</p>
        </div>
        <div style={{ display: "flex", gap: 10 }}>
          <button
            onClick={exportCSV}
            disabled={exportLoading}
            style={{ padding: "10px 18px", background: "#0a0a0a", border: "1px solid #111", borderRadius: 8, color: "#aaa", cursor: "pointer", fontSize: 13, display: "flex", alignItems: "center", gap: 6 }}
          >
            {exportLoading ? "Exporting…" : "⬇ Export CSV"}
          </button>
          <button
            onClick={openCreate}
            style={{ padding: "10px 20px", background: "#FF6B00", border: "none", borderRadius: 8, color: "#fff", cursor: "pointer", fontWeight: 600, fontSize: 14, display: "flex", alignItems: "center", gap: 6 }}
          >
            + New Campaign
          </button>
        </div>
      </div>

      {/* Stats Row */}
      <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(160px, 1fr))", gap: 12, marginBottom: 24 }}>
        {[
          { label: "Total Campaigns", value: campaigns.length, icon: "📋" },
          { label: "Sent Campaigns", value: campaigns.filter(c => c.status === "sent").length, icon: "✅" },
          { label: "Scheduled", value: campaigns.filter(c => c.status === "scheduled").length, icon: "🕐" },
          { label: "Total Sent", value: totalSent.toLocaleString("en-IN"), icon: "📤" },
          { label: "Total Delivered", value: totalDelivered.toLocaleString("en-IN"), icon: "💬" },
          { label: "Total Opt-Outs", value: totalOptOuts.toLocaleString("en-IN"), icon: "🚫" },
        ].map(stat => (
          <div key={stat.label} style={{ background: "#0a0a0a", border: "1px solid #111", borderRadius: 10, padding: "14px 16px" }}>
            <div style={{ fontSize: 20, marginBottom: 6 }}>{stat.icon}</div>
            <div style={{ fontSize: 22, fontWeight: 700, color: "#fff" }}>{stat.value}</div>
            <div style={{ fontSize: 11, color: "#555", marginTop: 2 }}>{stat.label}</div>
          </div>
        ))}
      </div>

      {/* Filters */}
      <div style={{ display: "flex", gap: 10, marginBottom: 20, flexWrap: "wrap" }}>
        <input
          value={search}
          onChange={e => setSearch(e.target.value)}
          placeholder="🔍 Search campaigns, messages, festivals..."
          style={{ flex: "1 1 260px", padding: "10px 14px", background: "#0a0a0a", border: "1px solid #111", borderRadius: 8, color: "#fff", fontSize: 13, outline: "none" }}
        />
        <select
          value={filterStatus}
          onChange={e => setFilterStatus(e.target.value)}
          style={{ padding: "10px 14px", background: "#0a0a0a", border: "1px solid #111", borderRadius: 8, color: "#aaa", fontSize: 13, outline: "none" }}
        >
          <option value="all">All Statuses</option>
          {STATUSES.map(s => <option key={s} value={s}>{s.charAt(0).toUpperCase() + s.slice(1)}</option>)}
        </select>
        <select
          value={filterSegment}
          onChange={e => setFilterSegment(e.target.value)}
          style={{ padding: "10px 14px", background: "#0a0a0a", border: "1px solid #111", borderRadius: 8, color: "#aaa", fontSize: 13, outline: "none" }}
        >
          <option value="all">All Segments</option>
          {SEGMENTS.map(s => <option key={s} value={s}>{s}</option>)}
        </select>
      </div>

      {/* Error */}
      {error && (
        <div style={{ background: "#1a0000", border: "1px solid #ff2222", borderRadius: 8, padding: "12px 16px", marginBottom: 20, color: "#ff6666", fontSize: 13 }}>
          ⚠ {error}
          <button onClick={() => setError(null)} style={{ marginLeft: 12, background: "none", border: "none", color: "#ff4444", cursor: "pointer", fontSize: 16 }}>×</button>
        </div>
      )}

      {/* Table */}
      <div style={{ background: "#0a0a0a", border: "1px solid #111", borderRadius: 12, overflow: "hidden" }}>
        {/* Table Header */}
        <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr 120px 120px 100px 90px 90px 90px 100px", padding: "12px 16px", borderBottom: "1px solid #111", background: "#060606" }}>
          {[
            { label: "Campaign", field: "campaign_name" as keyof BroadcastCampaign },
            { label: "Message Preview", field: "message_text" as keyof BroadcastCampaign },
            { label: "Segment", field: "target_segment" as keyof BroadcastCampaign },
            { label: "Scheduled", field: "scheduled_date" as keyof BroadcastCampaign },
            { label: "Status", field: "status" as keyof BroadcastCampaign },
            { label: "Recipients", field: "total_recipients" as keyof BroadcastCampaign },
            { label: "Delivered", field: "delivered_count" as keyof BroadcastCampaign },
            { label: "Replied", field: "replied_count" as keyof BroadcastCampaign },
            { label: "Actions", field: null },
          ].map(col => (
            <div
              key={col.label}
              onClick={() => col.field && handleSort(col.field)}
              style={{ fontSize: 11, color: "#555", fontWeight: 600, textTransform: "uppercase", letterSpacing: 0.5, cursor: col.field ? "pointer" : "default", userSelect: "none" }}
            >
              {col.label}
              {col.field && <SortIcon field={col.field} />}
            </div>
          ))}
        </div>

        {/* Loading */}
        {loading && (
          <div style={{ padding: "48px 0", textAlign: "center", color: "#333" }}>
            <div style={{ fontSize: 32, marginBottom: 12, animation: "spin 1s linear infinite" }}>⟳</div>
            <div style={{ fontSize: 14 }}>Loading campaigns…</div>
          </div>
        )}

        {/* Empty */}
        {!loading && filtered.length === 0 && (
          <div style={{ padding: "64px 0", textAlign: "center" }}>
            <div style={{ fontSize: 48, marginBottom: 16 }}>📣</div>
            <div style={{ color: "#555", fontSize: 16, marginBottom: 8 }}>No campaigns found</div>
            <div style={{ color: "#333", fontSize: 13, marginBottom: 20 }}>
              {search || filterStatus !== "all" || filterSegment !== "all"
                ? "Try adjusting your filters"
                : "Create your first WhatsApp broadcast campaign"}
            </div>
            {!search && filterStatus === "all" && filterSegment === "all" && (
              <button
                onClick={openCreate}
                style={{ padding: "10px 20px", background: "#FF6B00", border: "none", borderRadius: 8, color: "#fff", cursor: "pointer", fontWeight: 600, fontSize: 13 }}
              >
                + New Campaign
              </button>
            )}
          </div>
        )}

        {/* Rows */}
        {!loading && filtered.map((c, idx) => (
          <div key={c.id}>
            <div
              style={{
                display: "grid",
                gridTemplateColumns: "1fr 1fr 120px 120px 100px 90px 90px 90px 100px",
                padding: "14px 16px",
                borderBottom: idx < filtered.length - 1 ? "1px solid #111" : "none",
                alignItems: "center",
                transition: "background 0.15s",
                background: expandedId === c.id ? "#0f0f0f" : "transparent",
              }}
              onMouseEnter={e => { if (expandedId !== c.id) (e.currentTarget as HTMLDivElement).style.background = "#0d0d0d"; }}
              onMouseLeave={e => { if (expandedId !== c.id) (e.currentTarget as HTMLDivElement).style.background = "transparent"; }}
            >
              <div>
                <div style={{ fontWeight: 600, fontSize: 13, color: "#fff", marginBottom: 2 }}>{c.campaign_name}</div>
                <div style={{ fontSize: 11, color: "#444" }}>{c.campaign_id}</div>
                {c.linked_festival && c.linked_festival !== "None" && (
                  <div style={{ fontSize: 10, color: "#FF6B00", marginTop: 2 }}>🎉 {c.linked_festival}</div>
                )}
              </div>
              <div style={{ fontSize: 12, color: "#666", overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap", paddingRight: 12 }}>
                {c.message_text?.slice(0, 60)}{(c.message_text?.length || 0) > 60 ? "…" : ""}
              </div>
              <div>
                <span style={{ fontSize: 11, padding: "3px 8px", background: "#111", borderRadius: 12, color: "#aaa", border: "1px solid #1a1a1a" }}>
                  {c.target_segment}
                </span>
              </div>
              <div style={{ fontSize: 12, color: "#666" }}>
                {c.scheduled_date ? (
                  <>
                    <div>{new Date(c.scheduled_date).toLocaleDateString("en-IN", { day: "2-digit", month: "short", year: "numeric" })}</div>
                    <div style={{ fontSize: 11, color: "#444" }}>{c.scheduled_time}</div>
                  </>
                ) : <span style={{ color: "#333" }}>—</span>}
              </div>
              <div>
                <span style={{
                  fontSize: 11,
                  padding: "3px 10px",
                  borderRadius: 12,
                  fontWeight: 600,
                  background: STATUS_COLORS[c.status]?.bg || "#111",
                  color: STATUS_COLORS[c.status]?.color || "#aaa",
                  border: `1px solid ${STATUS_COLORS[c.status]?.color || "#333"}22`,
                }}>
                  {c.status?.toUpperCase()}
                </span>
              </div>
              <div style={{ fontSize: 13, color: "#ccc", textAlign: "center" }}>
                {c.total_recipients?.toLocaleString("en-IN") || "0"}
              </div>
              <div style={{ textAlign: "center" }}>
                <div style={{ fontSize: 13, color: "#00cc66" }}>{c.delivered_count?.toLocaleString("en-IN") || "0"}</div>
                <div style={{ fontSize: 10, color: "#444" }}>{deliveryRate(c)}%</div>
              </div>
              <div style={{ textAlign: "center" }}>
                <div style={{ fontSize: 13, color: "#4db8ff" }}>{c.replied_count?.toLocaleString("en-IN") || "0"}</div>
                <div style={{ fontSize: 10, color: "#444" }}>{replyRate(c)}%</div>
              </div>
              <div style={{ display: "flex", gap: 6, justifyContent: "flex-end" }}>
                <button
                  onClick={() => setExpandedId(expandedId === c.id ? null : c.id)}
                  style={{ padding: "5px 8px", background: "#111", border: "1px solid #1a1a1a", borderRadius: 6, color: "#666", cursor: "pointer", fontSize: 12 }}
                  title="Details"
                >
                  {expandedId === c.id ? "▲" : "▼"}
                </button>
                <button
                  onClick={() => openEdit(c)}
                  style={{ padding: "5px 8px", background: "#111", border: "1px solid #1a1a1a", borderRadius: 6, color: "#aaa", cursor: "pointer", fontSize: 12 }}
                  title="Edit"
                >
                  ✏
                </button>
                <button
                  onClick={() => { setDeleteId(c.id); setDeleteConfirm(true); }}
                  style={{ padding: "5px 8px", background: "#1a0000", border: "1px solid #330000", borderRadius: 6, color: "#ff4444", cursor: "pointer", fontSize: 12 }}
                  title="Delete"
                >
                  🗑
                </button>
              </div>
            </div>

            {/* Expanded Row */}
            {expandedId === c.id && (
              <div style={{ background: "#080808", borderBottom: "1px solid #111", padding: "16px 20px" }}>
                <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr 1fr", gap: 16, marginBottom: 16 }}>
                  <div>
                    <div style={{ fontSize: 11, color: "#555", marginBottom: 6, textTransform: "uppercase", letterSpacing: 0.5 }}>Full Message</div>
                    <div style={{ fontSize: 13, color: "#bbb", lineHeight: 1.5, background: "#0f0f0f", padding: "10px 12px", borderRadius: 8, border: "1px solid #111", maxHeight: 100, overflow: "auto", whiteSpace: "pre-wrap" }}>
                      {c.message_text || "—"}
                    </div>
                  </div>
                  <div>
                    <div style={{ fontSize: 11, color: "#555", marginBottom: 6, textTransform: "uppercase", letterSpacing: 0.5 }}>Delivery Analytics</div>
                    <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 8 }}>
                      {[
                        { label: "Delivery Rate", value: `${deliveryRate(c)}%`, color: "#00cc66" },
                        { label: "Reply Rate", value: `${replyRate(c)}%`, color: "#4db8ff" },
                        { label: "Opt-Out Rate", value: `${optOutRate(c)}%`, color: "#ff4444" },
                        { label: "Opt-Outs", value: c.opt_out_count?.toLocaleString("en-IN") || "0", color: "#ff6666" },
                      ].map(m => (
                        <div key={m.label} style={{ background: "#0f0f0f", padding: "8px 12px", borderRadius: 8, border: "1px solid #111" }}>
                          <div style={{ fontSize: 16, fontWeight: 700, color: m.color }}>{m.value}</div>
                          <div style={{ fontSize: 11, color: "#444" }}>{m.label}</div>
                        </div>
                      ))}
                    </div>
                  </div>
                  <div>
                    <div style={{ fontSize: 11, color: "#555", marginBottom: 6, textTransform: "uppercase", letterSpacing: 0.5 }}>Details</div>
                    <div style={{ display: "flex", flexDirection: "column", gap: 6 }}>
                      {[
                        { label: "Created By", value: c.created_by },
                        { label: "Linked Product", value: c.linked_product },
                        { label: "Sent Date", value: c.sent_date ? new Date(c.sent_date).toLocaleDateString("en-IN") : "—" },
                        { label: "Notes", value: c.notes },
                      ].map(d => (
                        <div key={d.label} style={{ display: "flex", gap: 8, fontSize: 12 }}>
                          <span style={{ color: "#444", minWidth: 100 }}>{d.label}:</span>
                          <span style={{ color: "#888" }}>{d.value || "—"}</span>
                        </div>
                      ))}
                    </div>
                  </div>
                </div>
              </div>
            )}
          </div>
        ))}
      </div>

      {/* Results Count */}
      {!loading && filtered.length > 0 && (
        <div style={{ textAlign: "center", color: "#333", fontSize: 12, marginTop: 16 }}>
          Showing {filtered.length} of {campaigns.length} campaigns
        </div>
      )}

      {/* Modal */}
      {showModal && (
        <div style={{ position: "fixed", inset: 0, background: "rgba(0,0,0,0.85)", zIndex: 1000, display: "flex", alignItems: "flex-end", justifyContent: "center" }}>
          <div style={{ background: "#0a0a0a", border: "1px solid #111", borderRadius: "16px 16px 0 0", width: "100%", maxWidth: 780, maxHeight: "92vh", overflowY: "auto", animation: "slideUp 0.25s ease" }}>
            {/* Modal Header */}
            <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", padding: "20px 24px", borderBottom: "1px solid #111", position: "sticky", top: 0, background: "#0a0a0a", zIndex: 1 }}>
              <div>
                <h2 style={{ margin: 0, fontSize: 18, fontWeight: 700 }}>{editingId ? "Edit Campaign" : "New Broadcast Campaign"}</h2>
                <p style={{ margin: 0, fontSize: 12, color: "#555" }}>WhatsApp Broadcast Manager — Indiabazar</p>
              </div>
              <button onClick={() => setShowModal(false)} style={{ background: "none", border: "none", color: "#555", cursor: "pointer", fontSize: 22, lineHeight: 1 }}>×</button>
            </div>

            {/* Modal Body */}
            <div style={{ padding: "24px" }}>
              {formError && (
                <div style={{ background: "#1a0000", border: "1px solid #ff2222", borderRadius: 8, padding: "10px 14px", marginBottom: 20, color: "#ff6666", fontSize: 13 }}>
                  ⚠ {formError}
                </div>
              )}

              <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 16 }}>
                {/* Campaign ID */}
                <div>
                  <label style={{ fontSize: 12, color: "#555", display: "block", marginBottom: 6 }}>Campaign ID</label>
                  <input
                    value={form.campaign_id}
                    onChange={e => setForm(f => ({ ...f, campaign_id: e.target.value }))}
                    style={{ width: "100%", padding: "10px 12px", background: "#060606", border: "1px solid #111", borderRadius: 8, color: "#fff", fontSize: 13, outline: "none", boxSizing: "border-box" }}
                    placeholder="BC-2024001"
                  />
                </div>

                {/* Campaign Name */}
                <div>
                  <label style={{ fontSize: 12, color: "#555", display: "block", marginBottom: 6 }}>Campaign Name *</label>
                  <input
                    value={form.campaign_name}
                    onChange={e => setForm(f => ({ ...f, campaign_name: e.target.value }))}
                    style={{ width: "100%", padding: "10px 12px", background: "#060606", border: "1px solid #111", borderRadius: 8, color: "#fff", fontSize: 13, outline: "none", boxSizing: "border-box" }}
                    placeholder="Diwali Special Offer"
                  />
                </div>

                {/* Target Segment */}
                <div>
                  <label style={{ fontSize: 12, color: "#555", display: "block", marginBottom: 6 }}>Target Segment</label>
                  <select
                    value={form.target_segment}
                    onChange={e => setForm(f => ({ ...f, target_segment: e.target.value }))}
                    style={{ width: "100%", padding: "10px 12px", background: "#060606", border: "1px solid #111", borderRadius: 8, color: "#fff", fontSize: 13, outline: "none", boxSizing: "border-box" }}
                  >
                    {SEGMENTS.map(s => <option key={s} value={s}>{s}</option>)}
                  </select>
                </div>

                {/* Status */}
                <div>
                  <label style={{ fontSize: 12, color: "#555", display: "block", marginBottom: 6 }}>Status</label>
                  <select
                    value={form.status}
                    onChange={e => setForm(f => ({ ...f, status: e.target.value }))}
                    style={{ width: "100%", padding: "10px 12px", background: "#060606", border: "1px solid #111", borderRadius: 8, color: "#fff", fontSize: 13, outline: "none", boxSizing: "border-box" }}
                  >
                    {STATUSES.map(s => <option key={s} value={s}>{s.charAt(0).toUpperCase() + s.slice(1)}</option>)}
                  </select>
                </div>

                {/* Scheduled Date */}
                <div>
                  <label style={{ fontSize: 12, color: "#555", display: "block", marginBottom: 6 }}>Scheduled Date</label>
                  <input
                    type="date"
                    value={form.scheduled_date}
                    onChange={e => setForm(f => ({ ...f, scheduled_date: e.target.value }))}
                    style={{ width: "100%", padding: "10px 12px", background: "#060606", border: "1px solid #111", borderRadius: 8, color: "#fff", fontSize: 13, outline: "none", boxSizing: "border-box", colorScheme: "dark" }}
                  />
                </div>

                {/* Scheduled Time */}
                <div>
                  <label style={{ fontSize: 12, color: "#555", display: "block", marginBottom: 6 }}>Scheduled Time</label>
                  <input
                    type="time"
                    value={form.scheduled_time}
                    onChange={e => setForm(f => ({ ...f, scheduled_time: e.target.value }))}
                    style={{ width: "100%", padding: "10px 12px", background: "#060606", border: "1px solid #111", borderRadius: 8, color: "#fff", fontSize: 13, outline: "none", boxSizing: "border-box", colorScheme: "dark" }}
                  />
                </div>

                {/* Sent Date */}
                <div>
                  <label style={{ fontSize: 12, color: "#555", display: "block", marginBottom: 6 }}>Sent Date</label>
                  <input
                    type="date"
                    value={form.sent_date}
                    onChange={e => setForm(f => ({ ...f, sent_date: e.target.value }))}
                    style={{ width: "100%", padding: "10px 12px", background: "#060606", border: "1px solid #111", borderRadius: 8, color: "#fff", fontSize: 13, outline: "none", boxSizing: "border-box", colorScheme: "dark" }}
                  />
                </div>

                {/* Total Recipients */}
                <div>
                  <label style={{ fontSize: 12, color: "#555", display: "block", marginBottom: 6 }}>Total Recipients</label>
                  <input
                    type="number"
                    min={0}
                    value={form.total_recipients}
                    onChange={e => setForm(f => ({ ...f, total_recipients: parseFloat(e.target.value) || 0 }))}
                    style={{ width: "100%", padding: "10px 12px", background: "#060606", border: "1px solid #111", borderRadius: 8, color: "#fff", fontSize: 13, outline: "none", boxSizing: "border-box" }}
                  />
                </div>

                {/* Delivered Count */}
                <div>
                  <label style={{ fontSize: 12, color: "#555", display: "block", marginBottom: 6 }}>Delivered Count</label>
                  <input
                    type="number"
                    min={0}
                    value={form.delivered_count}
                    onChange={e => setForm(f => ({ ...f, delivered_count: parseFloat(e.target.value) || 0 }))}
                    style={{ width: "100%", padding: "10px 12px", background: "#060606", border: "1px solid #111", borderRadius: 8, color: "#fff", fontSize: 13, outline: "none", boxSizing: "border-box" }}
                  />
                </div>

                {/* Replied Count */}
                <div>
                  <label style={{ fontSize: 12, color: "#555", display: "block", marginBottom: 6 }}>Replied Count</label>
                  <input
                    type="number"
                    min={0}
                    value={form.replied_count}
                    onChange={e => setForm(f => ({ ...f, replied_count: parseFloat(e.target.value) || 0 }))}
                    style={{ width: "100%", padding: "10px 12px", background: "#060606", border: "1px solid #111", borderRadius: 8, color: "#fff", fontSize: 13, outline: "none", boxSizing: "border-box" }}
                  />
                </div>

                {/* Opt-Out Count */}
                <div>
                  <label style={{ fontSize: 12, color: "#555", display: "block", marginBottom: 6 }}>Opt-Out Count</label>
                  <input
                    type="number"
                    min={0}
                    value={form.opt_out_count}
                    onChange={e => setForm(f => ({ ...f, opt_out_count: parseFloat(e.target.value) || 0 }))}
                    style={{ width: "100%", padding: "10px 12px", background: "#060606", border: "1px solid #111", borderRadius: 8, color: "#fff", fontSize: 13, outline: "none", boxSizing: "border-box" }}
                  />
                </div>

                {/* Linked Festival */}
                <div>
                  <label style={{ fontSize: 12, color: "#555", display: "block", marginBottom: 6 }}>Linked Festival</label>
                  <select
                    value={form.linked_festival}
                    onChange={e => setForm(f => ({ ...f, linked_festival: e.target.value }))}
                    style={{ width: "100%", padding: "10px 12px", background: "#060606", border: "1px solid #111", borderRadius: 8, color: "#fff", fontSize: 13, outline: "none", boxSizing: "border-box" }}
                  >
                    {FESTIVALS.map(f => <option key={f} value={f}>{f}</option>)}
                  </select>
                </div>

                {/* Linked Product */}
                <div>
                  <label style={{ fontSize: 12, color: "#555", display: "block", marginBottom: 6 }}>Linked Product</label>
                  <input
                    value={form.linked_product}
                    onChange={e => setForm(f => ({ ...f, linked_product: e.target.value }))}
                    style={{ width: "100%", padding: "10px 12px", background: "#060606", border: "1px solid #111", borderRadius: 8, color: "#fff", fontSize: 13, outline: "none", boxSizing: "border-box" }}
                    placeholder="Basmati Rice 25kg, Premium Ghee..."
                  />
                </div>

                {/* Created By */}
                <div>
                  <label style={{ fontSize: 12, color: "#555", display: "block", marginBottom: 6 }}>Created By</label>
                  <input
                    value={form.created_by}
                    onChange={e => setForm(f => ({ ...f, created_by: e.target.value }))}
                    style={{ width: "100%", padding: "10px 12px", background: "#060606", border: "1px solid #111", borderRadius: 8, color: "#fff", fontSize: 13, outline: "none", boxSizing: "border-box" }}
                    placeholder="Store Manager Name"
                  />
                </div>
              </div>

              {/* Message Text */}
              <div style={{ marginTop: 16 }}>
                <label style={{ fontSize: 12, color: "#555", display: "block", marginBottom: 6 }}>Message Text *</label>
                <div style={{ position: "relative" }}>
                  <textarea
                    value={form.message_text}
                    onChange={e => setForm(f => ({ ...f, message_text: e.target.value }))}
                    rows={5}
                    style={{ width: "100%", padding: "10px 12px", background: "#060606", border: "1px solid #111", borderRadius: 8, color: "#fff", fontSize: 13, outline: "none", boxSizing: "border-box", resize: "vertical", lineHeight: 1.5 }}
                    placeholder="🎉 Diwali Special! Get 20% off on all premium spices & sweets at Indiabazar. Use code DIWALI20. Valid till 12th Nov. Reply YES to confirm your order! 🪔"
                  />
                  <div style={{ position: "absolute", bottom: 8, right: 12, fontSize: 11, color: "#333" }}>
                    {form.message_text.length} chars
                  </div>
                </div>
              </div>

              {/* Notes */}
              <div style={{ marginTop: 16 }}>
                <label style={{ fontSize: 12, color: "#555", display: "block", marginBottom: 6 }}>Notes</label>
                <textarea
                  value={form.notes}
                  onChange={e => setForm(f => ({ ...f, notes: e.target.value }))}
                  rows={3}
                  style={{ width: "100%", padding: "10px 12px", background: "#060606", border: "1px solid #111", borderRadius: 8, color: "#fff", fontSize: 13, outline: "none", boxSizing: "border-box", resize: "vertical" }}
                  placeholder="Internal notes about this campaign..."
                />
              </div>

              {/* Preview Box */}
              {form.message_text && (
                <div style={{ marginTop: 16, background: "#060606", border: "1px solid #1a1a1a", borderRadius: 10, padding: "14px 16px" }}>
                  <div style={{ fontSize: 11, color: "#555", marginBottom: 8, textTransform: "uppercase", letterSpacing: 0.5 }}>📱 WhatsApp Preview</div>
                  <div style={{ background: "#1a2a1a", borderRadius: "4px 12px 12px 12px", padding: "10px 14px", maxWidth: 320, fontSize: 13, color: "#d4f4d4", lineHeight: 1.6, whiteSpace: "pre-wrap" }}>
                    {form.message_text}
                  </div>
                  <div style={{ fontSize: 11, color: "#333", marginTop: 6 }}>
                    → {form.target_segment} • {form.total_recipients.toLocaleString("en-IN")} recipients
                  </div>
                </div>
              )}

              {/* Footer Buttons */}
              <div style={{ display: "flex", gap: 12, justifyContent: "flex-end", marginTop: 24, paddingTop: 20, borderTop: "1px solid #111" }}>
                <button
                  onClick={() => setShowModal(false)}
                  style={{ padding: "10px 20px", background: "transparent", border: "1px solid #222", borderRadius: 8, color: "#666", cursor: "pointer", fontSize: 14 }}
                >
                  Cancel
                </button>
                <button
                  onClick={handleSave}
                  disabled={saving}
                  style={{ padding: "10px 28px", background: saving ? "#661a00" : "#FF6B00", border: "none", borderRadius: 8, color: "#fff", cursor: saving ? "not-allowed" : "pointer", fontWeight: 600, fontSize: 14, opacity: saving ? 0.7 : 1 }}
                >
                  {saving ? "Saving…" : editingId ? "Update Campaign" : "Create Campaign"}
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Delete Confirm Modal */}
      {deleteConfirm && (
        <div style={{ position: "fixed", inset: 0, background: "rgba(0,0,0,0.9)", zIndex: 1100, display: "flex", alignItems: "center", justifyContent: "center" }}>
          <div style={{ background: "#0a0a0a", border: "1px solid #330000", borderRadius: 12, padding: "28px 32px", maxWidth: 400, width: "90%", textAlign: "center" }}>
            <div style={{ fontSize: 40, marginBottom: 16 }}>🗑</div>
            <h3 style={{ margin: "0 0 8px", fontSize: 18, color: "#fff" }}>Delete Campaign?</h3>
            <p style={{ color: "#555", fontSize: 13, marginBottom: 24, lineHeight: 1.5 }}>
              This will permanently delete this broadcast campaign and all associated recipient records. This action cannot be undone.
            </p>
            <div style={{ display: "flex", gap: 12, justifyContent: "center" }}>
              <button
                onClick={() => { setDeleteConfirm(false); setDeleteId(null); }}
                style={{ padding: "10px 24px", background: "transparent", border: "1px solid #222", borderRadius: 8, color: "#666", cursor: "pointer", fontSize: 14 }}
              >
                Cancel
              </button>
              <button
                onClick={handleDelete}
                disabled={deleting}
                style={{ padding: "10px 24px", background: "#cc0000", border: "none", borderRadius: 8, color: "#fff", cursor: deleting ? "not-allowed" : "pointer", fontWeight: 600, fontSize: 14, opacity: deleting ? 0.7 : 1 }}
              >
                {deleting ? "Deleting…" : "Delete"}
              </button>
            </div>
          </div>
        </div>
      )}

      <style>{`
        @keyframes slideUp {
          from { transform: translateY(100%); opacity: 0; }
          to { transform: translateY(0); opacity: 1; }
        }
        @keyframes spin {
          from { transform: rotate(0deg); }
          to { transform: rotate(360deg); }
        }
        input[type="date"]::-webkit-calendar-picker-indicator,
        input[type="time"]::-webkit-calendar-picker-indicator {
          filter: invert(0.4);
          cursor: pointer;
        }
        ::-webkit-scrollbar { width: 4px; height: 4px; }
        ::-webkit-scrollbar-track { background: #060606; }
        ::-webkit-scrollbar-thumb { background: #1a1a1a; border-radius: 2px; }
        select option { background: #0a0a0a; color: #fff; }
      `}</style>
    </div>
  );
}