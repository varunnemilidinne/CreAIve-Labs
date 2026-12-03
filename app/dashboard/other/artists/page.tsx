"use client";

import { useEffect, useState, useRef, useCallback } from "react";
import { useRouter } from "next/navigation";
import { supabase } from "@/lib/supabase";

interface ArtistProfile {
  artist_id: string;
  name: string;
  bio: string;
  instagram_handle: string;
  portfolio_url: string;
  styles: string;
  hourly_rate: number;
  min_piece_price: number;
  availability_days: string;
  booking_lead_days: number;
  active: boolean;
  total_sessions_ytd: number;
  revenue_ytd: number;
  tenant_id?: string;
}

const SORT_OPTIONS = [
  { label: "Name A–Z", key: "name", dir: "asc" },
  { label: "Name Z–A", key: "name", dir: "desc" },
  { label: "Revenue (High)", key: "revenue_ytd", dir: "desc" },
  { label: "Revenue (Low)", key: "revenue_ytd", dir: "asc" },
  { label: "Hourly Rate (High)", key: "hourly_rate", dir: "desc" },
  { label: "Sessions YTD", key: "total_sessions_ytd", dir: "desc" },
];

const STYLE_OPTIONS = ["Traditional", "Neo-Traditional", "Japanese", "Blackwork", "Realism", "Geometric", "Watercolor", "Tribal", "Fineline", "Script", "Surrealism", "Illustrative"];
const DAY_OPTIONS = ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"];

const EMPTY_FORM: Omit<ArtistProfile, "artist_id" | "tenant_id"> = {
  name: "",
  bio: "",
  instagram_handle: "",
  portfolio_url: "",
  styles: "",
  hourly_rate: 0,
  min_piece_price: 0,
  availability_days: "",
  booking_lead_days: 7,
  active: true,
  total_sessions_ytd: 0,
  revenue_ytd: 0,
};

export default function ArtistsPage() {
  const router = useRouter();
  const [tenantId, setTenantId] = useState<string | null>(null);
  const [artists, setArtists] = useState<ArtistProfile[]>([]);
  const [filtered, setFiltered] = useState<ArtistProfile[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [search, setSearch] = useState("");
  const [filterActive, setFilterActive] = useState<"all" | "active" | "inactive">("all");
  const [sortKey, setSortKey] = useState("name");
  const [sortDir, setSortDir] = useState("asc");
  const [showModal, setShowModal] = useState(false);
  const [editArtist, setEditArtist] = useState<ArtistProfile | null>(null);
  const [form, setForm] = useState<typeof EMPTY_FORM>({ ...EMPTY_FORM });
  const [saving, setSaving] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);
  const [deleteTarget, setDeleteTarget] = useState<ArtistProfile | null>(null);
  const [deleting, setDeleting] = useState(false);
  const [selectedDays, setSelectedDays] = useState<string[]>([]);
  const [selectedStyles, setSelectedStyles] = useState<string[]>([]);

  useEffect(() => {
    (async () => {
      const { data: { user } } = await supabase.auth.getUser();
      if (!user) { router.push("/login"); return; }
      setTenantId(user.id);
    })();
  }, [router]);

  useEffect(() => {
    if (!tenantId) return;
    fetchArtists();
  }, [tenantId]);

  useEffect(() => {
    let result = [...artists];
    if (search) result = result.filter(a => a.name.toLowerCase().includes(search.toLowerCase()) || a.styles?.toLowerCase().includes(search.toLowerCase()) || a.instagram_handle?.toLowerCase().includes(search.toLowerCase()));
    if (filterActive === "active") result = result.filter(a => a.active);
    if (filterActive === "inactive") result = result.filter(a => !a.active);
    result.sort((a, b) => {
      const va = (a as any)[sortKey] ?? "";
      const vb = (b as any)[sortKey] ?? "";
      if (typeof va === "string") return sortDir === "asc" ? va.localeCompare(vb) : vb.localeCompare(va);
      return sortDir === "asc" ? va - vb : vb - va;
    });
    setFiltered(result);
  }, [artists, search, filterActive, sortKey, sortDir]);

  async function fetchArtists() {
    setLoading(true);
    setError(null);
    try {
      const { data, error: err } = await supabase
        .from("artist_profiles")
        .select("*")
        .eq("tenant_id", tenantId)
        .order("name", { ascending: true });
      if (err) throw err;
      setArtists(data || []);
    } catch (e: any) {
      setError(e.message || "Failed to load artists");
    } finally {
      setLoading(false);
    }
  }

  function openCreate() {
    setEditArtist(null);
    setForm({ ...EMPTY_FORM });
    setSelectedDays([]);
    setSelectedStyles([]);
    setFormError(null);
    setShowModal(true);
  }

  function openEdit(artist: ArtistProfile) {
    setEditArtist(artist);
    setForm({
      name: artist.name || "",
      bio: artist.bio || "",
      instagram_handle: artist.instagram_handle || "",
      portfolio_url: artist.portfolio_url || "",
      styles: artist.styles || "",
      hourly_rate: artist.hourly_rate || 0,
      min_piece_price: artist.min_piece_price || 0,
      availability_days: artist.availability_days || "",
      booking_lead_days: artist.booking_lead_days || 7,
      active: artist.active ?? true,
      total_sessions_ytd: artist.total_sessions_ytd || 0,
      revenue_ytd: artist.revenue_ytd || 0,
    });
    setSelectedDays(artist.availability_days ? artist.availability_days.split(",").map(d => d.trim()).filter(Boolean) : []);
    setSelectedStyles(artist.styles ? artist.styles.split(",").map(s => s.trim()).filter(Boolean) : []);
    setFormError(null);
    setShowModal(true);
  }

  async function handleSave() {
    if (!form.name.trim()) { setFormError("Artist name is required."); return; }
    setSaving(true);
    setFormError(null);
    const payload = {
      ...form,
      tenant_id: tenantId,
      styles: selectedStyles.join(", "),
      availability_days: selectedDays.join(", "),
      hourly_rate: parseFloat(String(form.hourly_rate)) || 0,
      min_piece_price: parseFloat(String(form.min_piece_price)) || 0,
      booking_lead_days: parseInt(String(form.booking_lead_days)) || 7,
    };
    try {
      if (editArtist) {
        const { error } = await supabase.from("artist_profiles").update(payload).eq("artist_id", editArtist.artist_id).eq("tenant_id", tenantId);
        if (error) throw error;
      } else {
        const { error } = await supabase.from("artist_profiles").insert(payload);
        if (error) throw error;
      }
      setShowModal(false);
      fetchArtists();
    } catch (e: any) {
      setFormError(e.message || "Save failed");
    } finally {
      setSaving(false);
    }
  }

  async function handleDelete() {
    if (!deleteTarget) return;
    setDeleting(true);
    try {
      const { error } = await supabase.from("artist_profiles").delete().eq("artist_id", deleteTarget.artist_id).eq("tenant_id", tenantId);
      if (error) throw error;
      setDeleteTarget(null);
      fetchArtists();
    } catch (e: any) {
      alert(e.message);
    } finally {
      setDeleting(false);
    }
  }

  function exportCSV() {
    const headers = ["Name", "Instagram", "Styles", "Hourly Rate", "Min Price", "Sessions YTD", "Revenue YTD", "Lead Days", "Availability", "Status"];
    const rows = filtered.map(a => [
      `"${a.name}"`,
      `"${a.instagram_handle || ""}"`,
      `"${a.styles || ""}"`,
      a.hourly_rate,
      a.min_piece_price,
      a.total_sessions_ytd,
      a.revenue_ytd,
      a.booking_lead_days,
      `"${a.availability_days || ""}"`,
      a.active ? "Active" : "Inactive",
    ].join(","));
    const csv = [headers.join(","), ...rows].join("\n");
    const blob = new Blob([csv], { type: "text/csv" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `tati_artists_${new Date().toISOString().split("T")[0]}.csv`;
    a.click();
    URL.revokeObjectURL(url);
  }

  const fmtCurrency = (n: number) => n != null ? `$${Number(n).toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}` : "—";
  const totalRevenue = filtered.reduce((s, a) => s + (a.revenue_ytd || 0), 0);
  const activeCnt = filtered.filter(a => a.active).length;

  return (
    <div style={{ minHeight: "100vh", background: "#030303", color: "#fff", fontFamily: "'Inter', sans-serif", padding: "32px 24px" }}>
      {/* Header */}
      <div style={{ display: "flex", justifyContent: "space-between", alignItems: "flex-start", marginBottom: 28, flexWrap: "wrap", gap: 12 }}>
        <div>
          <h1 style={{ fontSize: 26, fontWeight: 700, margin: 0 }}>Artist Profiles</h1>
          <p style={{ color: "#555", fontSize: 14, marginTop: 4 }}>Portfolio & style tags — {filtered.length} artists</p>
        </div>
        <div style={{ display: "flex", gap: 10 }}>
          <button onClick={exportCSV} style={{ background: "#111", color: "#888", border: "1px solid #222", borderRadius: 8, padding: "10px 18px", fontSize: 13, cursor: "pointer" }}>Export CSV</button>
          <button onClick={openCreate} style={{ background: "#1A1A2E", color: "#fff", border: "1px solid #333", borderRadius: 8, padding: "10px 20px", fontSize: 14, fontWeight: 600, cursor: "pointer" }}>+ Add Artist</button>
        </div>
      </div>

      {/* Stats Bar */}
      <div style={{ display: "grid", gridTemplateColumns: "repeat(4, 1fr)", gap: 12, marginBottom: 24 }}>
        {[
          { label: "Total Artists", value: filtered.length },
          { label: "Active", value: activeCnt },
          { label: "Total Revenue YTD", value: fmtCurrency(totalRevenue) },
          { label: "Avg Hourly Rate", value: filtered.length ? fmtCurrency(filtered.reduce((s, a) => s + (a.hourly_rate || 0), 0) / filtered.length) : "—" },
        ].map(({ label, value }) => (
          <div key={label} style={{ background: "#0a0a0a", border: "1px solid #111", borderRadius: 10, padding: "16px 18px" }}>
            <div style={{ color: "#555", fontSize: 11, textTransform: "uppercase", letterSpacing: 1 }}>{label}</div>
            <div style={{ color: "#fff", fontSize: 20, fontWeight: 700, marginTop: 4 }}>{value}</div>
          </div>
        ))}
      </div>

      {/* Search + Filters */}
      <div style={{ display: "flex", gap: 12, marginBottom: 20, flexWrap: "wrap", alignItems: "center" }}>
        <input
          placeholder="Search artists, styles, Instagram..."
          value={search}
          onChange={e => setSearch(e.target.value)}
          style={{ flex: 1, minWidth: 220, background: "#0a0a0a", border: "1px solid #222", borderRadius: 8, color: "#fff", padding: "10px 14px", fontSize: 13 }}
        />
        <div style={{ display: "flex", gap: 6 }}>
          {(["all", "active", "inactive"] as const).map(s => (
            <button key={s} onClick={() => setFilterActive(s)} style={{ background: filterActive === s ? "#1A1A2E" : "#0a0a0a", color: filterActive === s ? "#fff" : "#888", border: `1px solid ${filterActive === s ? "#1A1A2E" : "#222"}`, borderRadius: 20, padding: "6px 16px", fontSize: 12, cursor: "pointer", fontWeight: filterActive === s ? 600 : 400, textTransform: "capitalize" }}>
              {s}
            </button>
          ))}
        </div>
        <select
          value={`${sortKey}:${sortDir}`}
          onChange={e => { const [k, d] = e.target.value.split(":"); setSortKey(k); setSortDir(d); }}
          style={{ background: "#0a0a0a", border: "1px solid #222", borderRadius: 8, color: "#fff", padding: "10px 14px", fontSize: 13 }}
        >
          {SORT_OPTIONS.map(o => <option key={`${o.key}:${o.dir}`} value={`${o.key}:${o.dir}`}>{o.label}</option>)}
        </select>
      </div>

      {/* States */}
      {loading && (
        <div style={{ display: "flex", justifyContent: "center", alignItems: "center", height: 280, flexDirection: "column", gap: 16 }}>
          <div style={{ width: 40, height: 40, border: "3px solid #111", borderTopColor: "#1A1A2E", borderRadius: "50%", animation: "spin 0.8s linear infinite" }} />
          <span style={{ color: "#555" }}>Loading artists...</span>
          <style>{`@keyframes spin { to { transform: rotate(360deg); } }`}</style>
        </div>
      )}

      {!loading && error && (
        <div style={{ background: "#1a0a0a", border: "1px solid #5a1a1a", borderRadius: 12, padding: 24, textAlign: "center" }}>
          <div style={{ fontSize: 32, marginBottom: 8 }}>⚠️</div>
          <div style={{ color: "#E84855", marginBottom: 8 }}>{error}</div>
          <button onClick={fetchArtists} style={{ background: "#1A1A2E", color: "#fff", border: "none", borderRadius: 8, padding: "8px 20px", cursor: "pointer" }}>Retry</button>
        </div>
      )}

      {!loading && !error && filtered.length === 0 && (
        <div style={{ display: "flex", flexDirection: "column", alignItems: "center", justifyContent: "center", height: 300, gap: 14 }}>
          <div style={{ fontSize: 52 }}>🎨</div>
          <div style={{ color: "#fff", fontWeight: 700, fontSize: 20 }}>No artists found</div>
          <div style={{ color: "#555", fontSize: 14 }}>{search ? "Try a different search term." : "Add your first artist to start routing inquiries."}</div>
          {!search && <button onClick={openCreate} style={{ background: "#1A1A2E", color: "#fff", border: "1px solid #333", borderRadius: 8, padding: "12px 28px", fontSize: 14, fontWeight: 600, cursor: "pointer" }}>+ Add First Artist</button>}
        </div>
      )}

      {/* Artist Grid */}
      {!loading && !error && filtered.length > 0 && (
        <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fill, minmax(320px, 1fr))", gap: 16 }}>
          {filtered.map(artist => (
            <div key={artist.artist_id} style={{ background: "#0a0a0a", border: "1px solid #111", borderRadius: 12, padding: 20, transition: "border-color 0.2s" }}
              onMouseEnter={e => (e.currentTarget.style.borderColor = "#1A1A2E")}
              onMouseLeave={e => (e.currentTarget.style.borderColor = "#111")}>
              <div style={{ display: "flex", justifyContent: "space-between", alignItems: "flex-start", marginBottom: 12 }}>
                <div>
                  <div style={{ display: "flex", alignItems: "center", gap: 10 }}>
                    <div style={{ width: 40, height: 40, borderRadius: "50%", background: "#1A1A2E", display: "flex", alignItems: "center", justifyContent: "center", fontWeight: 700, fontSize: 16, color: "#fff", flexShrink: 0 }}>
                      {artist.name.charAt(0).toUpperCase()}
                    </div>
                    <div>
                      <div style={{ fontWeight: 700, fontSize: 15, color: "#fff" }}>{artist.name}</div>
                      {artist.instagram_handle && <div style={{ color: "#555", fontSize: 12 }}>@{artist.instagram_handle}</div>}
                    </div>
                  </div>
                </div>
                <span style={{ background: artist.active ? "rgba(76,175,130,0.15)" : "rgba(85,85,85,0.15)", color: artist.active ? "#4CAF82" : "#555", border: `1px solid ${artist.active ? "#4CAF82" : "#333"}`, borderRadius: 20, padding: "3px 10px", fontSize: 11, fontWeight: 600 }}>
                  {artist.active ? "Active" : "Inactive"}
                </span>
              </div>
              {artist.bio && <p style={{ color: "#888", fontSize: 12, lineHeight: 1.5, marginBottom: 12, display: "-webkit-box", WebkitLineClamp: 2, WebkitBoxOrient: "vertical", overflow: "hidden" }}>{artist.bio}</p>}
              {artist.styles && (
                <div style={{ display: "flex", flexWrap: "wrap", gap: 4, marginBottom: 12 }}>
                  {artist.styles.split(",").map(s => s.trim()).filter(Boolean).map(s => (
                    <span key={s} style={{ background: "#111", color: "#aaa", border: "1px solid #222", borderRadius: 12, padding: "2px 8px", fontSize: 10 }}>{s}</span>
                  ))}
                </div>
              )}
              <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 8, marginBottom: 14 }}>
                {[
                  ["Hourly Rate", fmtCurrency(artist.hourly_rate)],
                  ["Min Price", fmtCurrency(artist.min_piece_price)],
                  ["Sessions YTD", artist.total_sessions_ytd ?? 0],
                  ["Revenue YTD", fmtCurrency(artist.revenue_ytd)],
                  ["Lead Days", `${artist.booking_lead_days ?? 0}d`],
                  ["Available", artist.availability_days || "—"],
                ].map(([label, value]) => (
                  <div key={label as string}>
                    <div style={{ color: "#555", fontSize: 10, textTransform: "uppercase", letterSpacing: 0.8 }}>{label}</div>
                    <div style={{ color: "#fff", fontSize: 13, fontWeight: 600, marginTop: 1 }}>{value}</div>
                  </div>
                ))}
              </div>
              <div style={{ display: "flex", gap: 8 }}>
                {artist.portfolio_url && (
                  <a href={artist.portfolio_url} target="_blank" rel="noreferrer" style={{ background: "#111", color: "#888", border: "1px solid #222", borderRadius: 6, padding: "6px 14px", fontSize: 12, textDecoration: "none", cursor: "pointer" }}>Portfolio ↗</a>
                )}
                <button onClick={() => openEdit(artist)} style={{ background: "#111", color: "#ccc", border: "1px solid #222", borderRadius: 6, padding: "6px 14px", fontSize: 12, cursor: "pointer", flex: 1 }}>Edit</button>
                <button onClick={() => setDeleteTarget(artist)} style={{ background: "#1a0a0a", color: "#E84855", border: "1px solid #5a1a1a", borderRadius: 6, padding: "6px 14px", fontSize: 12, cursor: "pointer" }}>Delete</button>
              </div>
            </div>
          ))}
        </div>
      )}

      {/* Create / Edit Modal */}
      {showModal && (
        <div style={{ position: "fixed", inset: 0, background: "rgba(0,0,0,0.85)", zIndex: 999, display: "flex", alignItems: "flex-end", justifyContent: "center" }}>
          <div style={{ background: "#0a0a0a", border: "1px solid #111", borderRadius: "16px 16px 0 0", width: "100%", maxWidth: 680, maxHeight: "90vh", overflow: "auto", padding: 28 }}>
            <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: 24 }}>
              <h2 style={{ margin: 0, fontSize: 20, fontWeight: 700 }}>{editArtist ? "Edit Artist" : "Add Artist"}</h2>
              <button onClick={() => setShowModal(false)} style={{ background: "none", border: "none", color: "#888", fontSize: 22, cursor: "pointer" }}>✕</button>
            </div>
            {formError && <div style={{ background: "#1a0a0a", border: "1px solid #5a1a1a", borderRadius: 8, padding: 12, color: "#E84855", fontSize: 13, marginBottom: 16 }}>{formError}</div>}
            <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 16 }}>
              {[
                { label: "Full Name *", key: "name", type: "text" },
                { label: "Instagram Handle", key: "instagram_handle", type: "text" },
                { label: "Portfolio URL", key: "portfolio_url", type: "text" },
                { label: "Hourly Rate ($)", key: "hourly_rate", type: "number" },
                { label: "Min Piece Price ($)", key: "min_piece_price", type: "number" },
                { label: "Booking Lead Days", key: "booking_lead_days", type: "number" },
                { label: "Sessions YTD", key: "total_sessions_ytd", type: "number" },
                { label: "Revenue YTD ($)", key: "revenue_ytd", type: "number" },
              ].map(({ label, key, type }) => (
                <div key={key}>
                  <label style={{ color: "#888", fontSize: 12, display: "block", marginBottom: 6 }}>{label}</label>
                  <input
                    type={type}
                    value={(form as any)[key]}
                    onChange={e => setForm(f => ({ ...f, [key]: e.target.value }))}
                    style={{ width: "100%", background: "#111", border: "1px solid #222", borderRadius: 8, color: "#fff", padding: "10px 12px", fontSize: 13, boxSizing: "border-box" }}
                  />
                </div>
              ))}
            </div>
            <div style={{ marginTop: 16 }}>
              <label style={{ color: "#888", fontSize: 12, display: "block", marginBottom: 6 }}>Bio</label>
              <textarea
                value={form.bio}
                onChange={e => setForm(f => ({ ...f, bio: e.target.value }))}
                rows={3}
                style={{ width: "100%", background: "#111", border: "1px solid #222", borderRadius: 8, color: "#fff", padding: "10px 12px", fontSize: 13, resize: "vertical", boxSizing: "border-box" }}
              />
            </div>
            <div style={{ marginTop: 16 }}>
              <label style={{ color: "#888", fontSize: 12, display: "block", marginBottom: 8 }}>Styles</label>
              <div style={{ display: "flex", flexWrap: "wrap", gap: 6 }}>
                {STYLE_OPTIONS.map(s => (
                  <button key={s} onClick={() => setSelectedStyles(prev => prev.includes(s) ? prev.filter(x => x !== s) : [...prev, s])}
                    style={{ background: selectedStyles.includes(s) ? "#1A1A2E" : "#111", color: selectedStyles.includes(s) ? "#fff" : "#888", border: `1px solid ${selectedStyles.includes(s) ? "#1A1A2E" : "#222"}`, borderRadius: 20, padding: "4px 12px", fontSize: 12, cursor: "pointer" }}>
                    {s}
                  </button>
                ))}
              </div>
            </div>
            <div style={{ marginTop: 16 }}>
              <label style={{ color: "#888", fontSize: 12, display: "block", marginBottom: 8 }}>Availability Days</label>
              <div style={{ display: "flex", gap: 6 }}>
                {DAY_OPTIONS.map(d => (
                  <button key={d} onClick={() => setSelectedDays(prev => prev.includes(d) ? prev.filter(x => x !== d) : [...prev, d])}
                    style={{ background: selectedDays.includes(d) ? "#1A1A2E" : "#111", color: selectedDays.includes(d) ? "#fff" : "#888", border: `1px solid ${selectedDays.includes(d) ? "#1A1A2E" : "#222"}`, borderRadius: 6, padding: "6px 12px", fontSize: 12, cursor: "pointer" }}>
                    {d}
                  </button>
                ))}
              </div>
            </div>
            <div style={{ marginTop: 16, display: "flex", alignItems: "center", gap: 10 }}>
              <label style={{ display: "flex", alignItems: "center", gap: 8, cursor: "pointer", color: "#ccc", fontSize: 13 }}>
                <input type="checkbox" checked={form.active} onChange={e => setForm(f => ({ ...f, active: e.target.checked }))} style={{ accentColor: "#1A1A2E", width: 16, height: 16 }} />
                Active Artist
              </label>
            </div>
            <div style={{ display: "flex", gap: 12, marginTop: 24, justifyContent: "flex-end" }}>
              <button onClick={() => setShowModal(false)} style={{ background: "#111", color: "#888", border: "1px solid #222", borderRadius: 8, padding: "10px 24px", fontSize: 14, cursor: "pointer" }}>Cancel</button>
              <button onClick={handleSave} disabled={saving} style={{ background: saving ? "#111" : "#1A1A2E", color: saving ? "#555" : "#fff", border: "1px solid #333", borderRadius: 8, padding: "10px 28px", fontSize: 14, fontWeight: 600, cursor: saving ? "not-allowed" : "pointer" }}>
                {saving ? "Saving..." : editArtist ? "Save Changes" : "Add Artist"}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Delete Confirm */}
      {deleteTarget && (
        <div style={{ position: "fixed", inset: 0, background: "rgba(0,0,0,0.85)", zIndex: 1000, display: "flex", alignItems: "center", justifyContent: "center" }}>
          <div style={{ background: "#0a0a0a", border: "1px solid #5a1a1a", borderRadius: 14, padding: 32, maxWidth: 400, width: "90%", textAlign: "center" }}>
            <div style={{ fontSize: 40, marginBottom: 12 }}>🗑️</div>
            <div style={{ fontWeight: 700, fontSize: 18, marginBottom: 8 }}>Delete {deleteTarget.name}?</div>
            <div style={{ color: "#555", fontSize: 13, marginBottom: 24 }}>This will permanently remove this artist profile and cannot be undone.</div>
            <div style={{ display: "flex", gap: 12, justifyContent: "center" }}>
              <button onClick={() => setDeleteTarget(null)} style={{ background: "#111", color: "#888", border: "1px solid #222", borderRadius: 8, padding: "10px 24px", fontSize: 14, cursor: "pointer" }}>Cancel</button>
              <button onClick={handleDelete} disabled={deleting} style={{ background: "#E84855", color: "#fff", border: "none", borderRadius: 8, padding: "10px 24px", fontSize: 14, fontWeight: 600, cursor: deleting ? "not-allowed" : "pointer" }}>
                {deleting ? "Deleting..." : "Delete"}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}