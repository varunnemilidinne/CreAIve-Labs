"use client";

import { useEffect, useState, useRef, useCallback } from "react";
import { useRouter } from "next/navigation";
import { supabase } from "@/lib/supabase";

interface FlashDesign {
  design_id: string;
  artist_id: string;
  title: string;
  style: string;
  size_inches: string;
  base_price: number;
  image_url: string;
  status: string;
  claimed_by_client_id: string | null;
  available_date: string | null;
  vip_only: boolean;
  created_at: string;
  tenant_id: string;
}

const STYLES = ["All", "Traditional", "Neo-Traditional", "Blackwork", "Watercolor", "Realism", "Geometric", "Japanese", "Minimalist", "Tribal"];
const STATUSES = ["available", "claimed", "reserved", "archived"];

export default function FlashGalleryPage() {
  const router = useRouter();
  const fileInputRef = useRef<HTMLInputElement>(null);
  const [tenantId, setTenantId] = useState<string | null>(null);
  const [designs, setDesigns] = useState<FlashDesign[]>([]);
  const [filtered, setFiltered] = useState<FlashDesign[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [activeTag, setActiveTag] = useState("All");
  const [lightbox, setLightbox] = useState<FlashDesign | null>(null);
  const [showUpload, setShowUpload] = useState(false);
  const [uploading, setUploading] = useState(false);
  const [uploadProgress, setUploadProgress] = useState(0);

  const [form, setForm] = useState({
    title: "",
    style: "Traditional",
    size_inches: "",
    base_price: "",
    status: "available",
    vip_only: false,
    available_date: "",
    artist_id: "",
    imageFile: null as File | null,
    imagePreview: "",
  });

  useEffect(() => {
    async function init() {
      try {
        const { data: { user } } = await supabase.auth.getUser();
        if (!user) { router.push("/login"); return; }
        setTenantId(user.id);
        await fetchDesigns(user.id);
      } catch (e: any) {
        setError(e.message || "Initialization failed");
        setLoading(false);
      }
    }
    init();
  }, [router]);

  useEffect(() => {
    if (activeTag === "All") {
      setFiltered(designs);
    } else {
      setFiltered(designs.filter(d => d.style === activeTag));
    }
  }, [activeTag, designs]);

  async function fetchDesigns(tid: string) {
    setLoading(true);
    setError(null);
    try {
      const { data, error: err } = await supabase
        .from("flash_designs")
        .select("*")
        .eq("tenant_id", tid)
        .order("created_at", { ascending: false });
      if (err) throw err;
      setDesigns(data || []);
      setFiltered(data || []);
    } catch (e: any) {
      setError(e.message || "Failed to load designs");
    } finally {
      setLoading(false);
    }
  }

  function handleFileSelect(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    if (!file) return;
    const preview = URL.createObjectURL(file);
    setForm(prev => ({ ...prev, imageFile: file, imagePreview: preview }));
  }

  async function handleUpload() {
    if (!tenantId || !form.title.trim()) { setError("Title is required"); return; }
    setUploading(true);
    setUploadProgress(0);
    setError(null);
    try {
      let imageUrl = "";
      if (form.imageFile) {
        const ext = form.imageFile.name.split(".").pop();
        const fileName = `${tenantId}/flash/${crypto.randomUUID()}.${ext}`;
        setUploadProgress(30);
        const { error: uploadErr } = await supabase.storage.from("flash-designs").upload(fileName, form.imageFile);
        if (uploadErr) throw uploadErr;
        setUploadProgress(70);
        const { data: urlData } = supabase.storage.from("flash-designs").getPublicUrl(fileName);
        imageUrl = urlData.publicUrl;
      }
      setUploadProgress(85);
      const payload = {
        design_id: crypto.randomUUID(),
        tenant_id: tenantId,
        artist_id: form.artist_id || tenantId,
        title: form.title,
        style: form.style,
        size_inches: form.size_inches,
        base_price: parseFloat(form.base_price) || 0,
        image_url: imageUrl,
        status: form.status,
        claimed_by_client_id: null,
        available_date: form.available_date || null,
        vip_only: form.vip_only,
        created_at: new Date().toISOString(),
      };
      const { error: insertErr } = await supabase.from("flash_designs").insert(payload);
      if (insertErr) throw insertErr;
      setUploadProgress(100);
      await fetchDesigns(tenantId);
      setShowUpload(false);
      setForm({ title: "", style: "Traditional", size_inches: "", base_price: "", status: "available", vip_only: false, available_date: "", artist_id: "", imageFile: null, imagePreview: "" });
    } catch (e: any) {
      setError(e.message || "Upload failed");
    } finally {
      setUploading(false);
      setUploadProgress(0);
    }
  }

  async function updateStatus(designId: string, newStatus: string) {
    if (!tenantId) return;
    try {
      const { error: err } = await supabase.from("flash_designs").update({ status: newStatus }).eq("design_id", designId).eq("tenant_id", tenantId);
      if (err) throw err;
      await fetchDesigns(tenantId);
      if (lightbox?.design_id === designId) setLightbox(prev => prev ? { ...prev, status: newStatus } : null);
    } catch (e: any) {
      setError(e.message || "Update failed");
    }
  }

  async function deleteDesign(designId: string) {
    if (!tenantId || !confirm("Delete this flash design?")) return;
    try {
      const { error: err } = await supabase.from("flash_designs").delete().eq("design_id", designId).eq("tenant_id", tenantId);
      if (err) throw err;
      setLightbox(null);
      await fetchDesigns(tenantId);
    } catch (e: any) {
      setError(e.message || "Delete failed");
    }
  }

  const statusColor = (s: string) => {
    if (s === "available") return { bg: "#001a00", text: "#44cc44", border: "#003300" };
    if (s === "claimed") return { bg: "#1a0000", text: "#ff6666", border: "#330000" };
    if (s === "reserved") return { bg: "#1a1000", text: "#cc8800", border: "#332200" };
    return { bg: "#111", text: "#555", border: "#222" };
  };

  const cardStyle = { background: "#0a0a0a", border: "1px solid #111", borderRadius: 12 };
  const btnPrimary = { background: "#1A1A2E", color: "#fff", border: "1px solid #2a2a4e", borderRadius: 8, padding: "10px 20px", cursor: "pointer", fontSize: 14, fontWeight: 600 };
  const btnSecondary = { background: "transparent", color: "#888", border: "1px solid #222", borderRadius: 8, padding: "10px 20px", cursor: "pointer", fontSize: 14 };
  const inputStyle = { width: "100%", padding: "10px 14px", background: "#030303", border: "1px solid #111", borderRadius: 8, color: "#fff", fontSize: 14, outline: "none", boxSizing: "border-box" as const };
  const labelStyle = { color: "#888", fontSize: 13, marginBottom: 6, display: "block" };

  const cols: FlashDesign[][] = [[], [], []];
  filtered.forEach((d, i) => cols[i % 3].push(d));

  if (loading) return (
    <div style={{ background: "#030303", minHeight: "100vh", display: "flex", alignItems: "center", justifyContent: "center" }}>
      <div style={{ textAlign: "center" }}>
        <div style={{ width: 40, height: 40, border: "2px solid #1A1A2E", borderTopColor: "#4a4a8e", borderRadius: "50%", animation: "spin 1s linear infinite", margin: "0 auto 16px" }} />
        <p style={{ color: "#555", fontSize: 14 }}>Loading gallery…</p>
      </div>
      <style>{`@keyframes spin { to { transform: rotate(360deg); } }`}</style>
    </div>
  );

  return (
    <div style={{ background: "#030303", minHeight: "100vh", padding: "32px 24px", fontFamily: "system-ui, sans-serif" }}>
      <style>{`@keyframes spin { to { transform: rotate(360deg); } } @keyframes fadeIn { from { opacity: 0; } to { opacity: 1; } }`}</style>
      <div style={{ maxWidth: 1100, margin: "0 auto" }}>
        <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", marginBottom: 28 }}>
          <div>
            <h1 style={{ color: "#fff", fontSize: 26, fontWeight: 700, margin: "0 0 6px" }}>Flash Gallery</h1>
            <p style={{ color: "#555", fontSize: 14, margin: 0 }}>Browse, upload, and manage ready-to-book flash designs</p>
          </div>
          <button onClick={() => setShowUpload(true)} style={btnPrimary}>+ Upload Design</button>
        </div>

        {error && (
          <div style={{ background: "#1a0000", border: "1px solid #330000", borderRadius: 10, padding: "14px 18px", marginBottom: 24, color: "#ff6666", fontSize: 14 }}>
            ⚠️ {error}
            <button onClick={() => setError(null)} style={{ marginLeft: 16, color: "#ff6666", background: "none", border: "none", cursor: "pointer", fontSize: 18 }}>×</button>
          </div>
        )}

        <div style={{ display: "flex", gap: 8, marginBottom: 28, flexWrap: "wrap" }}>
          {STYLES.map(tag => (
            <button key={tag} onClick={() => setActiveTag(tag)} style={{
              background: activeTag === tag ? "#1A1A2E" : "transparent",
              color: activeTag === tag ? "#fff" : "#555",
              border: `1px solid ${activeTag === tag ? "#2a2a4e" : "#222"}`,
              borderRadius: 20,
              padding: "6px 16px",
              cursor: "pointer",
              fontSize: 13,
              fontWeight: activeTag === tag ? 600 : 400,
            }}>{tag}</button>
          ))}
        </div>

        {filtered.length === 0 && !error ? (
          <div style={{ ...cardStyle, textAlign: "center", padding: "80px 40px" }}>
            <div style={{ fontSize: 56, marginBottom: 16 }}>🎨</div>
            <h3 style={{ color: "#fff", fontSize: 20, fontWeight: 600, margin: "0 0 10px" }}>No Flash Designs Yet</h3>
            <p style={{ color: "#555", fontSize: 14, margin: "0 0 24px", maxWidth: 400, marginLeft: "auto", marginRight: "auto" }}>
              Upload your ready-to-book flash designs so clients can browse and claim them instantly.
            </p>
            <button onClick={() => setShowUpload(true)} style={btnPrimary}>Upload First Design</button>
          </div>
        ) : (
          <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr 1fr", gap: 16, alignItems: "start" }}>
            {cols.map((col, ci) => (
              <div key={ci} style={{ display: "flex", flexDirection: "column", gap: 16 }}>
                {col.map(design => {
                  const sc = statusColor(design.status);
                  return (
                    <div key={design.design_id} style={{ ...cardStyle, overflow: "hidden", cursor: "pointer", transition: "border-color 0.2s" }}
                      onClick={() => setLightbox(design)}
                      onMouseEnter={e => (e.currentTarget.style.borderColor = "#222")}
                      onMouseLeave={e => (e.currentTarget.style.borderColor = "#111")}>
                      <div style={{ position: "relative", background: "#111", minHeight: 200, overflow: "hidden" }}>
                        {design.image_url ? (
                          <img src={design.image_url} alt={design.title} style={{ width: "100%", height: "auto", display: "block" }} />
                        ) : (
                          <div style={{ height: 200, display: "flex", alignItems: "center", justifyContent: "center", color: "#333", fontSize: 40 }}>🖼</div>
                        )}
                        <div style={{ position: "absolute", top: 10, left: 10 }}>
                          <span style={{ background: sc.bg, color: sc.text, border: `1px solid ${sc.border}`, borderRadius: 6, padding: "3px 8px", fontSize: 11, fontWeight: 600 }}>
                            {design.status}
                          </span>
                        </div>
                        {design.vip_only && (
                          <div style={{ position: "absolute", top: 10, right: 10 }}>
                            <span style={{ background: "#1a0a00", color: "#ff9944", border: "1px solid #332200", borderRadius: 6, padding: "3px 8px", fontSize: 11, fontWeight: 600 }}>VIP</span>
                          </div>
                        )}
                      </div>
                      <div style={{ padding: "14px 16px" }}>
                        <p style={{ color: "#fff", fontSize: 14, fontWeight: 600, margin: "0 0 6px" }}>{design.title}</p>
                        <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center" }}>
                          <span style={{ color: "#555", fontSize: 12 }}>{design.style} · {design.size_inches || "?"}"</span>
                          <span style={{ color: "#fff", fontSize: 15, fontWeight: 700 }}>${Number(design.base_price).toFixed(2)}</span>
                        </div>
                      </div>
                    </div>
                  );
                })}
              </div>
            ))}
          </div>
        )}
      </div>

      {lightbox && (
        <div style={{ position: "fixed", inset: 0, background: "rgba(0,0,0,0.95)", zIndex: 1000, display: "flex", alignItems: "center", justifyContent: "center", animation: "fadeIn 0.2s", padding: 24 }}
          onClick={e => e.target === e.currentTarget && setLightbox(null)}>
          <div style={{ background: "#0a0a0a", border: "1px solid #111", borderRadius: 16, maxWidth: 800, width: "100%", maxHeight: "90vh", overflow: "auto", display: "grid", gridTemplateColumns: "1fr 340px" }}>
            <div style={{ background: "#111", display: "flex", alignItems: "center", justifyContent: "center", minHeight: 400, borderRadius: "16px 0 0 16px", overflow: "hidden" }}>
              {lightbox.image_url ? (
                <img src={lightbox.image_url} alt={lightbox.title} style={{ width: "100%", height: "100%", objectFit: "contain" }} />
              ) : (
                <div style={{ fontSize: 60, color: "#333" }}>🖼</div>
              )}
            </div>
            <div style={{ padding: 28, display: "flex", flexDirection: "column", gap: 18 }}>
              <div style={{ display: "flex", justifyContent: "space-between", alignItems: "flex-start" }}>
                <h2 style={{ color: "#fff", fontSize: 20, fontWeight: 700, margin: 0 }}>{lightbox.title}</h2>
                <button onClick={() => setLightbox(null)} style={{ background: "none", border: "none", color: "#555", cursor: "pointer", fontSize: 22 }}>×</button>
              </div>

              <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 12 }}>
                {[
                  ["Style", lightbox.style],
                  ["Size", `${lightbox.size_inches}" `],
                  ["Price", `$${Number(lightbox.base_price).toFixed(2)}`],
                  ["VIP Only", lightbox.vip_only ? "Yes" : "No"],
                  ["Available", lightbox.available_date ? new Date(lightbox.available_date).toLocaleDateString() : "Now"],
                  ["Created", new Date(lightbox.created_at).toLocaleDateString()],
                ].map(([label, value]) => (
                  <div key={label}>
                    <p style={{ color: "#555", fontSize: 11, margin: "0 0 3px" }}>{label}</p>
                    <p style={{ color: "#fff", fontSize: 14, fontWeight: 500, margin: 0 }}>{value}</p>
                  </div>
                ))}
              </div>

              {lightbox.claimed_by_client_id && (
                <div style={{ background: "#1a0000", border: "1px solid #330000", borderRadius: 8, padding: 12 }}>
                  <p style={{ color: "#888", fontSize: 11, margin: "0 0 3px" }}>Claimed By</p>
                  <p style={{ color: "#ff6666", fontSize: 13, margin: 0 }}>{lightbox.claimed_by_client_id}</p>
                </div>
              )}

              <div>
                <label style={labelStyle}>Update Status</label>
                <select value={lightbox.status} onChange={e => updateStatus(lightbox.design_id, e.target.value)}
                  style={{ ...inputStyle, cursor: "pointer" }}>
                  {STATUSES.map(s => <option key={s} value={s}>{s}</option>)}
                </select>
              </div>

              <div style={{ display: "flex", gap: 10, marginTop: "auto" }}>
                <button onClick={() => deleteDesign(lightbox.design_id)} style={{ ...btnSecondary, flex: 1, color: "#ff4444", borderColor: "#330000" }}>Delete</button>
                <button onClick={() => { navigator.clipboard.writeText(lightbox.image_url); }} style={{ ...btnPrimary, flex: 1 }}>Copy URL</button>
              </div>
            </div>
          </div>
        </div>
      )}

      {showUpload && (
        <div style={{ position: "fixed", inset: 0, background: "rgba(0,0,0,0.9)", zIndex: 1000, display: "flex", alignItems: "center", justifyContent: "center", padding: 24 }}>
          <div style={{ background: "#0a0a0a", border: "1px solid #111", borderRadius: 16, width: "100%", maxWidth: 560, maxHeight: "90vh", overflow: "auto", padding: 32 }}>
            <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: 24 }}>
              <h2 style={{ color: "#fff", fontSize: 20, fontWeight: 700, margin: 0 }}>Upload Flash Design</h2>
              <button onClick={() => setShowUpload(false)} style={{ background: "none", border: "none", color: "#555", cursor: "pointer", fontSize: 22 }}>×</button>
            </div>

            <div style={{ display: "flex", flexDirection: "column", gap: 18 }}>
              <div style={{ border: "2px dashed #222", borderRadius: 10, padding: 24, textAlign: "center", cursor: "pointer", background: "#030303" }}
                onClick={() => fileInputRef.current?.click()}
                onDragOver={e => e.preventDefault()}
                onDrop={e => { e.preventDefault(); const f = e.dataTransfer.files[0]; if (f) { const p = URL.createObjectURL(f); setForm(prev => ({ ...prev, imageFile: f, imagePreview: p })); } }}>
                {form.imagePreview ? (
                  <img src={form.imagePreview} alt="preview" style={{ maxHeight: 160, maxWidth: "100%", borderRadius: 8 }} />
                ) : (
                  <>
                    <div style={{ fontSize: 36, marginBottom: 10 }}>📷</div>
                    <p style={{ color: "#555", fontSize: 13, margin: 0 }}>Click or drag & drop image here</p>
                  </>
                )}
                <input ref={fileInputRef} type="file" accept="image/*" onChange={handleFileSelect} style={{ display: "none" }} />
              </div>

              <div>
                <label style={labelStyle}>Title *</label>
                <input style={inputStyle} value={form.title} onChange={e => setForm({ ...form, title: e.target.value })} placeholder="e.g. Black Rose Flash #4" />
              </div>

              <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 14 }}>
                <div>
                  <label style={labelStyle}>Style</label>
                  <select style={{ ...inputStyle, cursor: "pointer" }} value={form.style} onChange={e => setForm({ ...form, style: e.target.value })}>
                    {STYLES.filter(s => s !== "All").map(s => <option key={s} value={s}>{s}</option>)}
                  </select>
                </div>
                <div>
                  <label style={labelStyle}>Size (inches)</label>
                  <input style={inputStyle} value={form.size_inches} onChange={e => setForm({ ...form, size_inches: e.target.value })} placeholder="e.g. 3x3" />
                </div>
                <div>
                  <label style={labelStyle}>Base Price ($)</label>
                  <input style={inputStyle} type="number" min="0" step="0.01" value={form.base_price} onChange={e => setForm({ ...form, base_price: e.target.value })} placeholder="150.00" />
                </div>
                <div>
                  <label style={labelStyle}>Status</label>
                  <select style={{ ...inputStyle, cursor: "pointer" }} value={form.status} onChange={e => setForm({ ...form, status: e.target.value })}>
                    {STATUSES.map(s => <option key={s} value={s}>{s}</option>)}
                  </select>
                </div>
              </div>

              <div>
                <label style={labelStyle}>Available Date</label>
                <input style={inputStyle} type="date" value={form.available_date} onChange={e => setForm({ ...form, available_date: e.target.value })} />
              </div>

              <label style={{ display: "flex", alignItems: "center", gap: 12, cursor: "pointer" }}>
                <input type="checkbox" checked={form.vip_only} onChange={e => setForm({ ...form, vip_only: e.target.checked })} style={{ width: 18, height: 18, accentColor: "#1A1A2E" }} />
                <span style={{ color: "#ccc", fontSize: 14 }}>VIP clients only</span>
              </label>

              {error && <p style={{ color: "#ff4444", fontSize: 13, margin: 0 }}>⚠️ {error}</p>}

              {uploading && (
                <div style={{ background: "#111", borderRadius: 8, height: 6, overflow: "hidden" }}>
                  <div style={{ height: "100%", background: "#1A1A2E", width: `${uploadProgress}%`, transition: "width 0.3s", borderRight: "1px solid #2a2a4e" }} />
                </div>
              )}

              <div style={{ display: "flex", gap: 12 }}>
                <button onClick={() => setShowUpload(false)} style={{ ...btnSecondary, flex: 1 }}>Cancel</button>
                <button onClick={handleUpload} disabled={uploading || !form.title.trim()} style={{ ...btnPrimary, flex: 1, opacity: uploading || !form.title.trim() ? 0.4 : 1 }}>
                  {uploading ? `Uploading… ${uploadProgress}%` : "Upload Design"}
                </button>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}