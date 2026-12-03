"use client";

import { useEffect, useState, useRef, useCallback } from "react";
import { useRouter } from "next/navigation";
import { supabase } from "@/lib/supabase";

interface JobPhoto {
  photo_id: string;
  job_id: string;
  photo_type: string;
  file_url: string;
  uploaded_by: string;
  upload_timestamp: string;
  caption: string;
  is_before: boolean;
  is_after: boolean;
  visible_to_customer: boolean;
}

const TAGS = ["All", "Before", "After", "Site Docs", "Damage", "Completion"];

export default function JobPhotosPage() {
  const router = useRouter();
  const [tenantId, setTenantId] = useState<string | null>(null);
  const [photos, setPhotos] = useState<JobPhoto[]>([]);
  const [filtered, setFiltered] = useState<JobPhoto[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [activeTag, setActiveTag] = useState("All");
  const [lightbox, setLightbox] = useState<JobPhoto | null>(null);
  const [uploading, setUploading] = useState(false);
  const [uploadError, setUploadError] = useState<string | null>(null);
  const [showUploadModal, setShowUploadModal] = useState(false);
  const [uploadForm, setUploadForm] = useState({
    job_id: "",
    caption: "",
    photo_type: "Site Docs",
    is_before: false,
    is_after: false,
    visible_to_customer: false,
  });
  const fileInputRef = useRef<HTMLInputElement>(null);
  const [selectedFile, setSelectedFile] = useState<File | null>(null);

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
    fetchPhotos();
  }, [tenantId]);

  async function fetchPhotos() {
    setLoading(true);
    setError(null);
    try {
      const { data, error: err } = await supabase
        .from("job_photos")
        .select("*")
        .eq("tenant_id", tenantId)
        .order("upload_timestamp", { ascending: false });
      if (err) throw err;
      setPhotos(data || []);
      setFiltered(data || []);
    } catch (e: any) {
      setError(e.message || "Failed to load photos");
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    if (activeTag === "All") {
      setFiltered(photos);
    } else if (activeTag === "Before") {
      setFiltered(photos.filter(p => p.is_before));
    } else if (activeTag === "After") {
      setFiltered(photos.filter(p => p.is_after));
    } else {
      setFiltered(photos.filter(p => p.photo_type === activeTag));
    }
  }, [activeTag, photos]);

  async function handleUpload() {
    if (!selectedFile || !tenantId) return;
    if (!uploadForm.job_id.trim()) { setUploadError("Job ID is required"); return; }
    setUploading(true);
    setUploadError(null);
    try {
      const ext = selectedFile.name.split(".").pop();
      const fileName = `${tenantId}/${Date.now()}.${ext}`;
      const { error: storageErr } = await supabase.storage
        .from("job-photos")
        .upload(fileName, selectedFile, { upsert: false });
      if (storageErr) throw storageErr;

      const { data: urlData } = supabase.storage.from("job-photos").getPublicUrl(fileName);
      const fileUrl = urlData.publicUrl;

      const newPhoto = {
        photo_id: crypto.randomUUID(),
        tenant_id: tenantId,
        job_id: uploadForm.job_id.trim(),
        photo_type: uploadForm.photo_type,
        file_url: fileUrl,
        uploaded_by: tenantId,
        upload_timestamp: new Date().toISOString(),
        caption: uploadForm.caption,
        is_before: uploadForm.is_before,
        is_after: uploadForm.is_after,
        visible_to_customer: uploadForm.visible_to_customer,
      };

      const { error: dbErr } = await supabase.from("job_photos").insert([newPhoto]);
      if (dbErr) throw dbErr;

      setShowUploadModal(false);
      setSelectedFile(null);
      setUploadForm({ job_id: "", caption: "", photo_type: "Site Docs", is_before: false, is_after: false, visible_to_customer: false });
      await fetchPhotos();
    } catch (e: any) {
      setUploadError(e.message || "Upload failed");
    } finally {
      setUploading(false);
    }
  }

  async function handleDelete(photo: JobPhoto) {
    if (!confirm("Delete this photo?")) return;
    try {
      const { error: err } = await supabase
        .from("job_photos")
        .delete()
        .eq("photo_id", photo.photo_id)
        .eq("tenant_id", tenantId);
      if (err) throw err;
      if (lightbox?.photo_id === photo.photo_id) setLightbox(null);
      await fetchPhotos();
    } catch (e: any) {
      alert("Delete failed: " + e.message);
    }
  }

  const col1 = filtered.filter((_, i) => i % 3 === 0);
  const col2 = filtered.filter((_, i) => i % 3 === 1);
  const col3 = filtered.filter((_, i) => i % 3 === 2);

  function PhotoCard({ photo }: { photo: JobPhoto }) {
    return (
      <div
        onClick={() => setLightbox(photo)}
        style={{
          background: "#0a0a0a",
          border: "1px solid #111",
          borderRadius: 10,
          overflow: "hidden",
          cursor: "pointer",
          marginBottom: 16,
          transition: "border-color 0.2s",
        }}
        onMouseEnter={e => (e.currentTarget.style.borderColor = "#0EA5E9")}
        onMouseLeave={e => (e.currentTarget.style.borderColor = "#111")}
      >
        <div style={{ position: "relative", width: "100%", paddingBottom: "75%", background: "#111" }}>
          <img
            src={photo.file_url}
            alt={photo.caption || "Job photo"}
            style={{ position: "absolute", top: 0, left: 0, width: "100%", height: "100%", objectFit: "cover" }}
            onError={e => { (e.target as HTMLImageElement).src = "https://via.placeholder.com/400x300/0a0a0a/555?text=Photo"; }}
          />
          <div style={{ position: "absolute", top: 8, left: 8, display: "flex", gap: 4, flexWrap: "wrap" }}>
            {photo.is_before && <span style={{ background: "#f59e0b", color: "#030303", fontSize: 10, fontWeight: 700, padding: "2px 6px", borderRadius: 4 }}>BEFORE</span>}
            {photo.is_after && <span style={{ background: "#10b981", color: "#030303", fontSize: 10, fontWeight: 700, padding: "2px 6px", borderRadius: 4 }}>AFTER</span>}
            {photo.visible_to_customer && <span style={{ background: "#0EA5E9", color: "#030303", fontSize: 10, fontWeight: 700, padding: "2px 6px", borderRadius: 4 }}>CLIENT</span>}
          </div>
        </div>
        <div style={{ padding: "10px 12px" }}>
          <p style={{ color: "#fff", fontSize: 13, margin: 0, fontWeight: 500 }}>{photo.caption || "No caption"}</p>
          <p style={{ color: "#555", fontSize: 11, margin: "4px 0 0" }}>Job: {photo.job_id} · {new Date(photo.upload_timestamp).toLocaleDateString()}</p>
          <p style={{ color: "#555", fontSize: 11, margin: "2px 0 0" }}>{photo.photo_type}</p>
        </div>
      </div>
    );
  }

  return (
    <div style={{ background: "#030303", minHeight: "100vh", color: "#fff", fontFamily: "system-ui, -apple-system, sans-serif" }}>
      {/* Header */}
      <div style={{ padding: "32px 32px 0", display: "flex", justifyContent: "space-between", alignItems: "flex-start", flexWrap: "wrap", gap: 16 }}>
        <div>
          <h1 style={{ fontSize: 28, fontWeight: 700, margin: 0 }}>Job Photos</h1>
          <p style={{ color: "#555", margin: "6px 0 0", fontSize: 14 }}>Before/after documentation & site records</p>
        </div>
        <button
          onClick={() => setShowUploadModal(true)}
          style={{ background: "#0EA5E9", color: "#fff", border: "none", borderRadius: 8, padding: "10px 20px", fontWeight: 600, fontSize: 14, cursor: "pointer", display: "flex", alignItems: "center", gap: 8 }}
        >
          <span style={{ fontSize: 18, lineHeight: 1 }}>+</span> Upload Photo
        </button>
      </div>

      {/* Tag Filters */}
      <div style={{ padding: "20px 32px 0", display: "flex", gap: 8, flexWrap: "wrap" }}>
        {TAGS.map(tag => (
          <button
            key={tag}
            onClick={() => setActiveTag(tag)}
            style={{
              background: activeTag === tag ? "#0EA5E9" : "#0a0a0a",
              color: activeTag === tag ? "#fff" : "#555",
              border: `1px solid ${activeTag === tag ? "#0EA5E9" : "#111"}`,
              borderRadius: 20,
              padding: "6px 14px",
              fontSize: 13,
              fontWeight: 500,
              cursor: "pointer",
              transition: "all 0.2s",
            }}
          >
            {tag}
          </button>
        ))}
        <span style={{ color: "#555", fontSize: 13, alignSelf: "center", marginLeft: 8 }}>{filtered.length} photo{filtered.length !== 1 ? "s" : ""}</span>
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
            <button onClick={fetchPhotos} style={{ marginTop: 12, background: "#0EA5E9", color: "#fff", border: "none", borderRadius: 6, padding: "8px 16px", cursor: "pointer" }}>Retry</button>
          </div>
        )}

        {!loading && !error && filtered.length === 0 && (
          <div style={{ background: "#0a0a0a", border: "1px dashed #111", borderRadius: 16, padding: 60, textAlign: "center" }}>
            <div style={{ fontSize: 48, marginBottom: 16 }}>📷</div>
            <h3 style={{ color: "#fff", margin: "0 0 8px", fontSize: 20 }}>No photos yet</h3>
            <p style={{ color: "#555", margin: "0 0 24px", fontSize: 14 }}>Upload before/after photos to document job conditions and protect against disputes.</p>
            <button
              onClick={() => setShowUploadModal(true)}
              style={{ background: "#0EA5E9", color: "#fff", border: "none", borderRadius: 8, padding: "10px 24px", fontWeight: 600, fontSize: 14, cursor: "pointer" }}
            >
              Upload First Photo
            </button>
          </div>
        )}

        {!loading && !error && filtered.length > 0 && (
          <div style={{ display: "grid", gridTemplateColumns: "repeat(3, 1fr)", gap: 16 }}>
            <div>{col1.map(p => <PhotoCard key={p.photo_id} photo={p} />)}</div>
            <div>{col2.map(p => <PhotoCard key={p.photo_id} photo={p} />)}</div>
            <div>{col3.map(p => <PhotoCard key={p.photo_id} photo={p} />)}</div>
          </div>
        )}
      </div>

      {/* Lightbox */}
      {lightbox && (
        <div
          onClick={() => setLightbox(null)}
          style={{ position: "fixed", inset: 0, background: "rgba(0,0,0,0.95)", zIndex: 1000, display: "flex", alignItems: "center", justifyContent: "center", padding: 24 }}
        >
          <div
            onClick={e => e.stopPropagation()}
            style={{ background: "#0a0a0a", border: "1px solid #111", borderRadius: 16, maxWidth: 900, width: "100%", maxHeight: "90vh", overflow: "auto" }}
          >
            <div style={{ padding: "16px 20px", borderBottom: "1px solid #111", display: "flex", justifyContent: "space-between", alignItems: "center" }}>
              <div>
                <h3 style={{ margin: 0, fontSize: 16, fontWeight: 600 }}>{lightbox.caption || "Job Photo"}</h3>
                <p style={{ margin: "2px 0 0", color: "#555", fontSize: 12 }}>Job: {lightbox.job_id} · {lightbox.photo_type}</p>
              </div>
              <div style={{ display: "flex", gap: 8 }}>
                <button
                  onClick={() => handleDelete(lightbox)}
                  style={{ background: "#7f1d1d", color: "#ef4444", border: "1px solid #7f1d1d", borderRadius: 6, padding: "6px 12px", cursor: "pointer", fontSize: 13 }}
                >
                  Delete
                </button>
                <button
                  onClick={() => setLightbox(null)}
                  style={{ background: "#111", color: "#555", border: "1px solid #111", borderRadius: 6, padding: "6px 12px", cursor: "pointer", fontSize: 13 }}
                >
                  ✕ Close
                </button>
              </div>
            </div>
            <img src={lightbox.file_url} alt={lightbox.caption} style={{ width: "100%", maxHeight: "60vh", objectFit: "contain", background: "#030303" }} />
            <div style={{ padding: 20, display: "grid", gridTemplateColumns: "repeat(3, 1fr)", gap: 12 }}>
              {[
                ["Type", lightbox.photo_type],
                ["Uploaded", new Date(lightbox.upload_timestamp).toLocaleString()],
                ["Tags", [lightbox.is_before && "Before", lightbox.is_after && "After", lightbox.visible_to_customer && "Client Visible"].filter(Boolean).join(", ") || "None"],
              ].map(([label, val]) => (
                <div key={label as string} style={{ background: "#030303", borderRadius: 8, padding: 12 }}>
                  <p style={{ color: "#555", fontSize: 11, margin: "0 0 4px", textTransform: "uppercase", letterSpacing: "0.05em" }}>{label}</p>
                  <p style={{ color: "#fff", fontSize: 13, margin: 0, fontWeight: 500 }}>{val as string || "—"}</p>
                </div>
              ))}
            </div>
          </div>
        </div>
      )}

      {/* Upload Modal */}
      {showUploadModal && (
        <div style={{ position: "fixed", inset: 0, background: "rgba(0,0,0,0.85)", zIndex: 1000, display: "flex", alignItems: "center", justifyContent: "center", padding: 24 }}>
          <div style={{ background: "#0a0a0a", border: "1px solid #111", borderRadius: 16, width: "100%", maxWidth: 520 }}>
            <div style={{ padding: "20px 24px", borderBottom: "1px solid #111", display: "flex", justifyContent: "space-between", alignItems: "center" }}>
              <h2 style={{ margin: 0, fontSize: 18, fontWeight: 600 }}>Upload Photo</h2>
              <button onClick={() => { setShowUploadModal(false); setUploadError(null); setSelectedFile(null); }} style={{ background: "none", border: "none", color: "#555", cursor: "pointer", fontSize: 20 }}>✕</button>
            </div>
            <div style={{ padding: 24, display: "flex", flexDirection: "column", gap: 16 }}>
              {uploadError && (
                <div style={{ background: "#7f1d1d22", border: "1px solid #7f1d1d", borderRadius: 8, padding: 12 }}>
                  <p style={{ color: "#ef4444", margin: 0, fontSize: 13 }}>⚠ {uploadError}</p>
                </div>
              )}

              {/* File Drop */}
              <div
                onClick={() => fileInputRef.current?.click()}
                style={{ border: `2px dashed ${selectedFile ? "#0EA5E9" : "#111"}`, borderRadius: 10, padding: 32, textAlign: "center", cursor: "pointer", background: "#030303" }}
              >
                <input ref={fileInputRef} type="file" accept="image/*" style={{ display: "none" }} onChange={e => setSelectedFile(e.target.files?.[0] || null)} />
                {selectedFile ? (
                  <div>
                    <p style={{ color: "#0EA5E9", margin: 0, fontWeight: 600 }}>✓ {selectedFile.name}</p>
                    <p style={{ color: "#555", margin: "4px 0 0", fontSize: 12 }}>{(selectedFile.size / 1024 / 1024).toFixed(2)} MB</p>
                  </div>
                ) : (
                  <div>
                    <p style={{ color: "#555", margin: 0, fontSize: 14 }}>Click to select a photo</p>
                    <p style={{ color: "#333", margin: "4px 0 0", fontSize: 12 }}>JPG, PNG, WEBP supported</p>
                  </div>
                )}
              </div>

              {[
                { label: "Job ID *", key: "job_id", type: "text", placeholder: "e.g. JOB-001" },
                { label: "Caption", key: "caption", type: "text", placeholder: "Brief description..." },
              ].map(field => (
                <div key={field.key}>
                  <label style={{ display: "block", color: "#555", fontSize: 12, marginBottom: 6, fontWeight: 500 }}>{field.label}</label>
                  <input
                    type={field.type}
                    placeholder={field.placeholder}
                    value={(uploadForm as any)[field.key]}
                    onChange={e => setUploadForm(f => ({ ...f, [field.key]: e.target.value }))}
                    style={{ width: "100%", background: "#030303", border: "1px solid #111", borderRadius: 8, padding: "10px 12px", color: "#fff", fontSize: 14, outline: "none", boxSizing: "border-box" }}
                  />
                </div>
              ))}

              <div>
                <label style={{ display: "block", color: "#555", fontSize: 12, marginBottom: 6, fontWeight: 500 }}>Photo Type</label>
                <select
                  value={uploadForm.photo_type}
                  onChange={e => setUploadForm(f => ({ ...f, photo_type: e.target.value }))}
                  style={{ width: "100%", background: "#030303", border: "1px solid #111", borderRadius: 8, padding: "10px 12px", color: "#fff", fontSize: 14, outline: "none" }}
                >
                  {["Site Docs", "Damage", "Completion", "Other"].map(t => <option key={t}>{t}</option>)}
                </select>
              </div>

              <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr 1fr", gap: 12 }}>
                {[
                  { label: "Before Photo", key: "is_before" },
                  { label: "After Photo", key: "is_after" },
                  { label: "Visible to Client", key: "visible_to_customer" },
                ].map(cb => (
                  <label key={cb.key} style={{ display: "flex", alignItems: "center", gap: 8, cursor: "pointer" }}>
                    <input
                      type="checkbox"
                      checked={(uploadForm as any)[cb.key]}
                      onChange={e => setUploadForm(f => ({ ...f, [cb.key]: e.target.checked }))}
                      style={{ accentColor: "#0EA5E9", width: 16, height: 16 }}
                    />
                    <span style={{ color: "#aaa", fontSize: 12 }}>{cb.label}</span>
                  </label>
                ))}
              </div>

              <button
                onClick={handleUpload}
                disabled={uploading || !selectedFile}
                style={{ background: uploading || !selectedFile ? "#111" : "#0EA5E9", color: uploading || !selectedFile ? "#555" : "#fff", border: "none", borderRadius: 8, padding: "12px", fontWeight: 600, fontSize: 15, cursor: uploading || !selectedFile ? "not-allowed" : "pointer", transition: "background 0.2s" }}
              >
                {uploading ? "Uploading..." : "Upload Photo"}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}