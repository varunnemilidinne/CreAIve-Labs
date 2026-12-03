"use client";

import { useEffect, useState, useRef, useCallback } from "react";
import { useRouter } from "next/navigation";
import { supabase } from "@/lib/supabase";

interface HealedPhoto {
  photo_id: string;
  session_id: string;
  client_id: string;
  artist_id: string;
  fresh_photo_url: string;
  healed_photo_url: string;
  days_to_heal: number;
  touch_up_needed: boolean;
  touch_up_scheduled: string;
  client_permission_to_post: boolean;
  instagram_posted: boolean;
  submitted_at: string;
  style_tag: string;
  placement: string;
}

const STYLE_TAGS = ["All", "Traditional", "Neo-Traditional", "Japanese", "Blackwork", "Realism", "Geometric", "Watercolor", "Tribal", "Fineline", "Script"];
const PLACEMENTS = ["All", "Arm", "Leg", "Back", "Chest", "Neck", "Hand", "Foot", "Ribs", "Shoulder"];

export default function HealedPhotosPage() {
  const router = useRouter();
  const [tenantId, setTenantId] = useState<string | null>(null);
  const [photos, setPhotos] = useState<HealedPhoto[]>([]);
  const [filtered, setFiltered] = useState<HealedPhoto[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [activeTag, setActiveTag] = useState("All");
  const [activePlacement, setActivePlacement] = useState("All");
  const [lightbox, setLightbox] = useState<HealedPhoto | null>(null);
  const [lightboxView, setLightboxView] = useState<"healed" | "fresh">("healed");
  const [uploading, setUploading] = useState(false);
  const [uploadError, setUploadError] = useState<string | null>(null);
  const [showUploadModal, setShowUploadModal] = useState(false);
  const [uploadForm, setUploadForm] = useState({
    session_id: "",
    client_id: "",
    artist_id: "",
    days_to_heal: "",
    touch_up_needed: false,
    touch_up_scheduled: "",
    client_permission_to_post: false,
    instagram_posted: false,
    style_tag: "Traditional",
    placement: "Arm",
  });
  const [freshFile, setFreshFile] = useState<File | null>(null);
  const [healedFile, setHealedFile] = useState<File | null>(null);
  const fileInputFresh = useRef<HTMLInputElement>(null);
  const fileInputHealed = useRef<HTMLInputElement>(null);

  useEffect(() => {
    (async () => {
      const { data: { user } } = await supabase.auth.getUser();
      if (!user) { router.push("/login"); return; }
      setTenantId(user.id);
    })();
  }, [router]);

  useEffect(() => {
    if (!tenantId) return;
    fetchPhotos();
  }, [tenantId]);

  useEffect(() => {
    let result = [...photos];
    if (activeTag !== "All") result = result.filter(p => p.style_tag === activeTag);
    if (activePlacement !== "All") result = result.filter(p => p.placement === activePlacement);
    setFiltered(result);
  }, [photos, activeTag, activePlacement]);

  async function fetchPhotos() {
    setLoading(true);
    setError(null);
    try {
      const { data, error: err } = await supabase
        .from("healed_photos")
        .select("*")
        .eq("tenant_id", tenantId)
        .order("submitted_at", { ascending: false });
      if (err) throw err;
      setPhotos(data || []);
    } catch (e: any) {
      setError(e.message || "Failed to load healed photos");
    } finally {
      setLoading(false);
    }
  }

  async function uploadToStorage(file: File, path: string): Promise<string> {
    const { data, error } = await supabase.storage.from("healed-photos").upload(path, file, { upsert: true });
    if (error) throw error;
    const { data: urlData } = supabase.storage.from("healed-photos").getPublicUrl(data.path);
    return urlData.publicUrl;
  }

  async function handleUpload() {
    if (!freshFile || !healedFile) { setUploadError("Please select both fresh and healed photos."); return; }
    setUploading(true);
    setUploadError(null);
    try {
      const ts = Date.now();
      const freshUrl = await uploadToStorage(freshFile, `${tenantId}/fresh_${ts}_${freshFile.name}`);
      const healedUrl = await uploadToStorage(healedFile, `${tenantId}/healed_${ts}_${healedFile.name}`);
      const { error: insertErr } = await supabase.from("healed_photos").insert({
        tenant_id: tenantId,
        session_id: uploadForm.session_id,
        client_id: uploadForm.client_id,
        artist_id: uploadForm.artist_id,
        fresh_photo_url: freshUrl,
        healed_photo_url: healedUrl,
        days_to_heal: parseInt(uploadForm.days_to_heal) || 0,
        touch_up_needed: uploadForm.touch_up_needed,
        touch_up_scheduled: uploadForm.touch_up_scheduled || null,
        client_permission_to_post: uploadForm.client_permission_to_post,
        instagram_posted: uploadForm.instagram_posted,
        style_tag: uploadForm.style_tag,
        placement: uploadForm.placement,
        submitted_at: new Date().toISOString(),
      });
      if (insertErr) throw insertErr;
      setShowUploadModal(false);
      setFreshFile(null);
      setHealedFile(null);
      setUploadForm({ session_id: "", client_id: "", artist_id: "", days_to_heal: "", touch_up_needed: false, touch_up_scheduled: "", client_permission_to_post: false, instagram_posted: false, style_tag: "Traditional", placement: "Arm" });
      fetchPhotos();
    } catch (e: any) {
      setUploadError(e.message || "Upload failed");
    } finally {
      setUploading(false);
    }
  }

  async function deletePhoto(photo: HealedPhoto) {
    if (!confirm("Delete this healed photo record?")) return;
    const { error } = await supabase.from("healed_photos").delete().eq("photo_id", photo.photo_id).eq("tenant_id", tenantId);
    if (!error) fetchPhotos();
  }

  const col1 = filtered.filter((_, i) => i % 3 === 0);
  const col2 = filtered.filter((_, i) => i % 3 === 1);
  const col3 = filtered.filter((_, i) => i % 3 === 2);

  function PhotoCard({ photo }: { photo: HealedPhoto }) {
    return (
      <div
        onClick={() => { setLightbox(photo); setLightboxView("healed"); }}
        style={{ background: "#0a0a0a", border: "1px solid #111", borderRadius: 12, overflow: "hidden", cursor: "pointer", marginBottom: 16, transition: "border-color 0.2s" }}
        onMouseEnter={e => (e.currentTarget.style.borderColor = "#1A1A2E")}
        onMouseLeave={e => (e.currentTarget.style.borderColor = "#111")}
      >
        <div style={{ position: "relative", width: "100%" }}>
          <img
            src={photo.healed_photo_url || "https://via.placeholder.com/400x300/0a0a0a/555?text=No+Image"}
            alt={`Healed ${photo.style_tag}`}
            style={{ width: "100%", display: "block", objectFit: "cover", minHeight: 160, maxHeight: 280 }}
            onError={e => { (e.target as HTMLImageElement).src = "https://via.placeholder.com/400x300/0a0a0a/555?text=No+Image"; }}
          />
          <div style={{ position: "absolute", top: 8, left: 8, display: "flex", gap: 4, flexWrap: "wrap" }}>
            <span style={{ background: "#1A1A2E", color: "#fff", fontSize: 10, padding: "2px 8px", borderRadius: 20, fontWeight: 600 }}>{photo.style_tag}</span>
            {photo.instagram_posted && <span style={{ background: "#E1306C", color: "#fff", fontSize: 10, padding: "2px 8px", borderRadius: 20, fontWeight: 600 }}>IG</span>}
            {photo.touch_up_needed && <span style={{ background: "#F0A500", color: "#000", fontSize: 10, padding: "2px 8px", borderRadius: 20, fontWeight: 600 }}>Touch-Up</span>}
          </div>
        </div>
        <div style={{ padding: "10px 12px" }}>
          <div style={{ color: "#fff", fontSize: 13, fontWeight: 600 }}>{photo.placement}</div>
          <div style={{ color: "#555", fontSize: 11, marginTop: 2 }}>{photo.days_to_heal ? `${photo.days_to_heal} days to heal` : "Heal time unknown"}</div>
          <div style={{ color: "#555", fontSize: 11 }}>{photo.submitted_at ? new Date(photo.submitted_at).toLocaleDateString() : ""}</div>
          {!photo.client_permission_to_post && <div style={{ color: "#E84855", fontSize: 10, marginTop: 4 }}>⚠ No post permission</div>}
        </div>
      </div>
    );
  }

  return (
    <div style={{ minHeight: "100vh", background: "#030303", color: "#fff", fontFamily: "'Inter', sans-serif", padding: "32px 24px" }}>
      {/* Header */}
      <div style={{ display: "flex", justifyContent: "space-between", alignItems: "flex-start", marginBottom: 28, flexWrap: "wrap", gap: 12 }}>
        <div>
          <h1 style={{ fontSize: 26, fontWeight: 700, color: "#fff", margin: 0 }}>Healed Photo Archive</h1>
          <p style={{ color: "#555", fontSize: 14, marginTop: 4 }}>Proof-of-quality portfolio — {filtered.length} records</p>
        </div>
        <button
          onClick={() => setShowUploadModal(true)}
          style={{ background: "#1A1A2E", color: "#fff", border: "1px solid #333", borderRadius: 8, padding: "10px 20px", fontSize: 14, fontWeight: 600, cursor: "pointer", display: "flex", alignItems: "center", gap: 8 }}
        >
          <span style={{ fontSize: 18 }}>+</span> Upload Healed Photo
        </button>
      </div>

      {/* Filters */}
      <div style={{ marginBottom: 20 }}>
        <div style={{ display: "flex", gap: 8, flexWrap: "wrap", marginBottom: 10 }}>
          <span style={{ color: "#555", fontSize: 12, alignSelf: "center", marginRight: 4 }}>STYLE:</span>
          {STYLE_TAGS.map(tag => (
            <button key={tag} onClick={() => setActiveTag(tag)} style={{ background: activeTag === tag ? "#1A1A2E" : "#0a0a0a", color: activeTag === tag ? "#fff" : "#888", border: `1px solid ${activeTag === tag ? "#1A1A2E" : "#222"}`, borderRadius: 20, padding: "4px 14px", fontSize: 12, cursor: "pointer", fontWeight: activeTag === tag ? 600 : 400, transition: "all 0.15s" }}>
              {tag}
            </button>
          ))}
        </div>
        <div style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
          <span style={{ color: "#555", fontSize: 12, alignSelf: "center", marginRight: 4 }}>PLACEMENT:</span>
          {PLACEMENTS.map(p => (
            <button key={p} onClick={() => setActivePlacement(p)} style={{ background: activePlacement === p ? "#1A1A2E" : "#0a0a0a", color: activePlacement === p ? "#fff" : "#888", border: `1px solid ${activePlacement === p ? "#1A1A2E" : "#222"}`, borderRadius: 20, padding: "4px 14px", fontSize: 12, cursor: "pointer", fontWeight: activePlacement === p ? 600 : 400, transition: "all 0.15s" }}>
              {p}
            </button>
          ))}
        </div>
      </div>

      {/* States */}
      {loading && (
        <div style={{ display: "flex", justifyContent: "center", alignItems: "center", height: 300, flexDirection: "column", gap: 16 }}>
          <div style={{ width: 40, height: 40, border: "3px solid #111", borderTopColor: "#1A1A2E", borderRadius: "50%", animation: "spin 0.8s linear infinite" }} />
          <span style={{ color: "#555" }}>Loading healed photos...</span>
          <style>{`@keyframes spin { to { transform: rotate(360deg); } }`}</style>
        </div>
      )}

      {!loading && error && (
        <div style={{ background: "#1a0a0a", border: "1px solid #5a1a1a", borderRadius: 12, padding: 24, textAlign: "center" }}>
          <div style={{ fontSize: 32, marginBottom: 8 }}>⚠️</div>
          <div style={{ color: "#E84855", fontWeight: 600, marginBottom: 8 }}>{error}</div>
          <button onClick={fetchPhotos} style={{ background: "#1A1A2E", color: "#fff", border: "none", borderRadius: 8, padding: "8px 20px", cursor: "pointer", fontSize: 13 }}>Retry</button>
        </div>
      )}

      {!loading && !error && filtered.length === 0 && (
        <div style={{ display: "flex", flexDirection: "column", alignItems: "center", justifyContent: "center", height: 340, gap: 16 }}>
          <div style={{ fontSize: 56 }}>🖼️</div>
          <div style={{ color: "#fff", fontWeight: 700, fontSize: 20 }}>No healed photos yet</div>
          <div style={{ color: "#555", fontSize: 14, textAlign: "center", maxWidth: 360 }}>Upload your first healed photo to start building your proof-of-quality portfolio and track healing outcomes.</div>
          <button onClick={() => setShowUploadModal(true)} style={{ background: "#1A1A2E", color: "#fff", border: "1px solid #333", borderRadius: 8, padding: "12px 28px", fontSize: 14, fontWeight: 600, cursor: "pointer" }}>+ Upload First Photo</button>
        </div>
      )}

      {/* Masonry Grid */}
      {!loading && !error && filtered.length > 0 && (
        <div style={{ display: "grid", gridTemplateColumns: "repeat(3, 1fr)", gap: 16, alignItems: "start" }}>
          <div>{col1.map(p => <PhotoCard key={p.photo_id} photo={p} />)}</div>
          <div>{col2.map(p => <PhotoCard key={p.photo_id} photo={p} />)}</div>
          <div>{col3.map(p => <PhotoCard key={p.photo_id} photo={p} />)}</div>
        </div>
      )}

      {/* Lightbox */}
      {lightbox && (
        <div onClick={() => setLightbox(null)} style={{ position: "fixed", inset: 0, background: "rgba(0,0,0,0.95)", zIndex: 1000, display: "flex", alignItems: "center", justifyContent: "center" }}>
          <div onClick={e => e.stopPropagation()} style={{ background: "#0a0a0a", border: "1px solid #111", borderRadius: 16, overflow: "hidden", maxWidth: 900, width: "95vw", maxHeight: "90vh", display: "flex", flexDirection: "column" }}>
            <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", padding: "16px 20px", borderBottom: "1px solid #111" }}>
              <div>
                <span style={{ color: "#fff", fontWeight: 700, fontSize: 16 }}>{lightbox.style_tag} — {lightbox.placement}</span>
                <span style={{ color: "#555", fontSize: 12, marginLeft: 12 }}>{lightbox.days_to_heal ? `${lightbox.days_to_heal} days to heal` : ""}</span>
              </div>
              <div style={{ display: "flex", gap: 8 }}>
                <button onClick={() => setLightboxView("fresh")} style={{ background: lightboxView === "fresh" ? "#1A1A2E" : "#111", color: "#fff", border: "1px solid #222", borderRadius: 6, padding: "6px 14px", fontSize: 12, cursor: "pointer" }}>Fresh</button>
                <button onClick={() => setLightboxView("healed")} style={{ background: lightboxView === "healed" ? "#1A1A2E" : "#111", color: "#fff", border: "1px solid #222", borderRadius: 6, padding: "6px 14px", fontSize: 12, cursor: "pointer" }}>Healed</button>
                <button onClick={() => deletePhoto(lightbox)} style={{ background: "#2a0a0a", color: "#E84855", border: "1px solid #5a1a1a", borderRadius: 6, padding: "6px 14px", fontSize: 12, cursor: "pointer" }}>Delete</button>
                <button onClick={() => setLightbox(null)} style={{ background: "#111", color: "#888", border: "1px solid #222", borderRadius: 6, padding: "6px 14px", fontSize: 12, cursor: "pointer" }}>✕ Close</button>
              </div>
            </div>
            <div style={{ flex: 1, overflow: "auto", display: "flex", justifyContent: "center", alignItems: "center", padding: 16, background: "#050505" }}>
              <img
                src={(lightboxView === "fresh" ? lightbox.fresh_photo_url : lightbox.healed_photo_url) || "https://via.placeholder.com/800x600/0a0a0a/555?text=No+Image"}
                alt={lightboxView}
                style={{ maxWidth: "100%", maxHeight: "60vh", borderRadius: 8, objectFit: "contain" }}
                onError={e => { (e.target as HTMLImageElement).src = "https://via.placeholder.com/800x600/0a0a0a/555?text=No+Image"; }}
              />
            </div>
            <div style={{ padding: "16px 20px", borderTop: "1px solid #111", display: "flex", gap: 24, flexWrap: "wrap" }}>
              {[
                ["Style", lightbox.style_tag],
                ["Placement", lightbox.placement],
                ["Healing Days", lightbox.days_to_heal || "—"],
                ["Touch-Up Needed", lightbox.touch_up_needed ? "Yes" : "No"],
                ["Posted to IG", lightbox.instagram_posted ? "Yes" : "No"],
                ["Post Permission", lightbox.client_permission_to_post ? "Yes" : "No"],
                ["Submitted", lightbox.submitted_at ? new Date(lightbox.submitted_at).toLocaleDateString() : "—"],
              ].map(([label, value]) => (
                <div key={label as string}>
                  <div style={{ color: "#555", fontSize: 10, textTransform: "uppercase", letterSpacing: 1 }}>{label}</div>
                  <div style={{ color: "#fff", fontSize: 13, fontWeight: 600, marginTop: 2 }}>{value}</div>
                </div>
              ))}
            </div>
          </div>
        </div>
      )}

      {/* Upload Modal */}
      {showUploadModal && (
        <div style={{ position: "fixed", inset: 0, background: "rgba(0,0,0,0.85)", zIndex: 999, display: "flex", alignItems: "flex-end", justifyContent: "center" }}>
          <div style={{ background: "#0a0a0a", border: "1px solid #111", borderRadius: "16px 16px 0 0", width: "100%", maxWidth: 640, maxHeight: "90vh", overflow: "auto", padding: 28 }}>
            <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: 24 }}>
              <h2 style={{ margin: 0, fontSize: 20, fontWeight: 700 }}>Upload Healed Photo</h2>
              <button onClick={() => setShowUploadModal(false)} style={{ background: "none", border: "none", color: "#888", fontSize: 22, cursor: "pointer" }}>✕</button>
            </div>
            {uploadError && <div style={{ background: "#1a0a0a", border: "1px solid #5a1a1a", borderRadius: 8, padding: 12, color: "#E84855", fontSize: 13, marginBottom: 16 }}>{uploadError}</div>}
            <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 16 }}>
              {[
                { label: "Session ID", key: "session_id", type: "text" },
                { label: "Client ID", key: "client_id", type: "text" },
                { label: "Artist ID", key: "artist_id", type: "text" },
                { label: "Days to Heal", key: "days_to_heal", type: "number" },
                { label: "Touch-Up Scheduled", key: "touch_up_scheduled", type: "date" },
              ].map(({ label, key, type }) => (
                <div key={key}>
                  <label style={{ color: "#888", fontSize: 12, display: "block", marginBottom: 6 }}>{label}</label>
                  <input
                    type={type}
                    value={(uploadForm as any)[key]}
                    onChange={e => setUploadForm(f => ({ ...f, [key]: e.target.value }))}
                    style={{ width: "100%", background: "#111", border: "1px solid #222", borderRadius: 8, color: "#fff", padding: "10px 12px", fontSize: 13, boxSizing: "border-box" }}
                  />
                </div>
              ))}
              <div>
                <label style={{ color: "#888", fontSize: 12, display: "block", marginBottom: 6 }}>Style Tag</label>
                <select value={uploadForm.style_tag} onChange={e => setUploadForm(f => ({ ...f, style_tag: e.target.value }))} style={{ width: "100%", background: "#111", border: "1px solid #222", borderRadius: 8, color: "#fff", padding: "10px 12px", fontSize: 13 }}>
                  {STYLE_TAGS.filter(t => t !== "All").map(t => <option key={t} value={t}>{t}</option>)}
                </select>
              </div>
              <div>
                <label style={{ color: "#888", fontSize: 12, display: "block", marginBottom: 6 }}>Placement</label>
                <select value={uploadForm.placement} onChange={e => setUploadForm(f => ({ ...f, placement: e.target.value }))} style={{ width: "100%", background: "#111", border: "1px solid #222", borderRadius: 8, color: "#fff", padding: "10px 12px", fontSize: 13 }}>
                  {PLACEMENTS.filter(p => p !== "All").map(p => <option key={p} value={p}>{p}</option>)}
                </select>
              </div>
            </div>
            <div style={{ display: "flex", gap: 24, marginTop: 16 }}>
              {[
                { label: "Touch-Up Needed", key: "touch_up_needed" },
                { label: "Client Permission to Post", key: "client_permission_to_post" },
                { label: "Instagram Posted", key: "instagram_posted" },
              ].map(({ label, key }) => (
                <label key={key} style={{ display: "flex", alignItems: "center", gap: 8, cursor: "pointer", color: "#ccc", fontSize: 13 }}>
                  <input type="checkbox" checked={(uploadForm as any)[key]} onChange={e => setUploadForm(f => ({ ...f, [key]: e.target.checked }))} style={{ accentColor: "#1A1A2E", width: 16, height: 16 }} />
                  {label}
                </label>
              ))}
            </div>
            <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 16, marginTop: 20 }}>
              {[
                { label: "Fresh Photo", ref: fileInputFresh, file: freshFile, setter: setFreshFile },
                { label: "Healed Photo", ref: fileInputHealed, file: healedFile, setter: setHealedFile },
              ].map(({ label, ref, file, setter }) => (
                <div key={label}>
                  <label style={{ color: "#888", fontSize: 12, display: "block", marginBottom: 6 }}>{label} *</label>
                  <div
                    onClick={() => ref.current?.click()}
                    style={{ background: "#111", border: "2px dashed #222", borderRadius: 10, padding: 20, textAlign: "center", cursor: "pointer", transition: "border-color 0.2s" }}
                    onMouseEnter={e => (e.currentTarget.style.borderColor = "#1A1A2E")}
                    onMouseLeave={e => (e.currentTarget.style.borderColor = "#222")}
                  >
                    {file ? (
                      <div>
                        <div style={{ fontSize: 24 }}>📷</div>
                        <div style={{ color: "#4CAF82", fontSize: 12, marginTop: 4 }}>{file.name}</div>
                      </div>
                    ) : (
                      <div>
                        <div style={{ fontSize: 24 }}>📁</div>
                        <div style={{ color: "#555", fontSize: 12, marginTop: 4 }}>Click to select</div>
                      </div>
                    )}
                  </div>
                  <input ref={ref} type="file" accept="image/*" style={{ display: "none" }} onChange={e => setter(e.target.files?.[0] || null)} />
                </div>
              ))}
            </div>
            <div style={{ display: "flex", gap: 12, marginTop: 24, justifyContent: "flex-end" }}>
              <button onClick={() => setShowUploadModal(false)} style={{ background: "#111", color: "#888", border: "1px solid #222", borderRadius: 8, padding: "10px 24px", fontSize: 14, cursor: "pointer" }}>Cancel</button>
              <button onClick={handleUpload} disabled={uploading} style={{ background: uploading ? "#111" : "#1A1A2E", color: uploading ? "#555" : "#fff", border: "1px solid #333", borderRadius: 8, padding: "10px 28px", fontSize: 14, fontWeight: 600, cursor: uploading ? "not-allowed" : "pointer" }}>
                {uploading ? "Uploading..." : "Upload Photos"}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}