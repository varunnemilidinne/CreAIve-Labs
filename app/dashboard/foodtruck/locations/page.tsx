"use client";

import { useState, useEffect, useCallback } from "react";
import { useRouter } from "next/navigation";
import { supabase } from "@/lib/supabase";
import {
  MapPin,
  Plus,
  RefreshCw,
  AlertTriangle,
  Edit2,
  Trash2,
  X,
  Save,
  Calendar,
  FileText,
} from "lucide-react";

interface Location {
  id: string;
  name: string;
  address: string | null;
  city: string | null;
  description: string | null;
  active: boolean;
}

interface Permit {
  id: string;
  location_id: string | null;
  permit_type: string;
  permit_number: string | null;
  issuing_authority: string | null;
  issue_date: string | null;
  expiry_date: string | null;
  status: "active" | "expired" | "pending";
  notes: string | null;
}

const ACCENT = "#FF6B35";

export default function LocationsPage() {
  const router = useRouter();
  const [locations, setLocations] = useState<Location[]>([]);
  const [permits, setPermits] = useState<Permit[]>([]);
  const [loading, setLoading] = useState(true);
  const [tab, setTab] = useState<"locations" | "permits">("locations");
  const [showLocModal, setShowLocModal] = useState(false);
  const [showPermitModal, setShowPermitModal] = useState(false);
  const [editLocId, setEditLocId] = useState<string | null>(null);
  const [editPermitId, setEditPermitId] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const [userId, setUserId] = useState<string | null>(null);

  const [locForm, setLocForm] = useState({ name: "", address: "", city: "", description: "", active: true });
  const [permitForm, setPermitForm] = useState({ location_id: "", permit_type: "", permit_number: "", issuing_authority: "", issue_date: "", expiry_date: "", status: "active" as Permit["status"], notes: "" });

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const { data: { user } } = await supabase.auth.getUser();
      if (!user) { router.replace("/login"); return; }
      setUserId(user.id);

      const [{ data: locs }, { data: perms }] = await Promise.all([
        supabase.from("foodtruck_locations").select("*").eq("user_id", user.id).order("name"),
        supabase.from("foodtruck_permits").select("*").eq("user_id", user.id).order("expiry_date"),
      ]);
      setLocations(locs || []);
      setPermits(perms || []);
    } catch (e: any) { console.error(e); }
    finally { setLoading(false); }
  }, [router]);

  useEffect(() => { load(); }, [load]);

  async function saveLoc() {
    if (!locForm.name.trim() || !userId) return;
    setSaving(true);
    const payload = { user_id: userId, name: locForm.name, address: locForm.address || null, city: locForm.city || null, description: locForm.description || null, active: locForm.active };
    if (editLocId) await supabase.from("foodtruck_locations").update(payload).eq("id", editLocId);
    else await supabase.from("foodtruck_locations").insert(payload);
    setSaving(false); setShowLocModal(false); load();
  }

  async function savePermit() {
    if (!permitForm.permit_type.trim() || !userId) return;
    setSaving(true);
    const payload = { user_id: userId, location_id: permitForm.location_id || null, permit_type: permitForm.permit_type, permit_number: permitForm.permit_number || null, issuing_authority: permitForm.issuing_authority || null, issue_date: permitForm.issue_date || null, expiry_date: permitForm.expiry_date || null, status: permitForm.status, notes: permitForm.notes || null };
    if (editPermitId) await supabase.from("foodtruck_permits").update(payload).eq("id", editPermitId);
    else await supabase.from("foodtruck_permits").insert(payload);
    setSaving(false); setShowPermitModal(false); load();
  }

  const today = new Date().toISOString().split("T")[0];
  const in30 = new Date(Date.now() + 30 * 86400000).toISOString().split("T")[0];
  const expiringPermits = permits.filter(p => p.status === "active" && p.expiry_date && p.expiry_date <= in30 && p.expiry_date >= today);

  return (
    <div style={{ padding: "24px 20px", maxWidth: "900px" }}>
      <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", marginBottom: "24px", flexWrap: "wrap", gap: "12px" }}>
        <div>
          <h1 style={{ color: "#fff", fontSize: "22px", fontWeight: 700, margin: 0 }}>Locations & Permits</h1>
          <p style={{ color: "#666", fontSize: "13px", margin: "4px 0 0" }}>Manage where you operate and your business permits</p>
        </div>
        <button onClick={() => tab === "locations" ? (setEditLocId(null), setLocForm({ name: "", address: "", city: "", description: "", active: true }), setShowLocModal(true)) : (setEditPermitId(null), setPermitForm({ location_id: "", permit_type: "", permit_number: "", issuing_authority: "", issue_date: "", expiry_date: "", status: "active", notes: "" }), setShowPermitModal(true))}
          style={{ display: "flex", alignItems: "center", gap: "6px", padding: "9px 16px", background: ACCENT, border: "none", borderRadius: "8px", color: "#fff", cursor: "pointer", fontSize: "13px", fontWeight: 600 }}>
          <Plus size={14} /> Add {tab === "locations" ? "Location" : "Permit"}
        </button>
      </div>

      {expiringPermits.length > 0 && (
        <div style={{ display: "flex", alignItems: "center", gap: "8px", padding: "12px 16px", background: "rgba(245,158,11,0.08)", border: "1px solid rgba(245,158,11,0.25)", borderRadius: "10px", marginBottom: "20px" }}>
          <AlertTriangle size={16} style={{ color: "#f59e0b" }} />
          <span style={{ color: "#f59e0b", fontSize: "13px" }}>{expiringPermits.length} permit{expiringPermits.length > 1 ? "s" : ""} expiring within 30 days</span>
        </div>
      )}

      <div style={{ display: "flex", gap: "4px", marginBottom: "20px", background: "#0d0d0d", border: "1px solid #1a1a1a", borderRadius: "10px", padding: "4px" }}>
        {(["locations", "permits"] as const).map(t => (
          <button key={t} onClick={() => setTab(t)}
            style={{ flex: 1, padding: "8px 12px", borderRadius: "7px", border: "none", cursor: "pointer", fontSize: "13px", fontWeight: tab === t ? 600 : 400, background: tab === t ? ACCENT : "transparent", color: tab === t ? "#fff" : "#666" }}>
            {t === "locations" ? `Locations (${locations.length})` : `Permits (${permits.length})`}
          </button>
        ))}
      </div>

      {loading ? (
        <div style={{ textAlign: "center", padding: "60px", color: "#555" }}>
          <RefreshCw size={28} style={{ animation: "spin 1s linear infinite" }} />
          <style>{`@keyframes spin{from{transform:rotate(0deg)}to{transform:rotate(360deg)}}`}</style>
        </div>
      ) : tab === "locations" ? (
        locations.length === 0 ? (
          <div style={{ textAlign: "center", padding: "80px 20px" }}>
            <MapPin size={48} style={{ color: "#2a2a2a", marginBottom: "16px" }} />
            <p style={{ color: "#555", fontSize: "15px", margin: 0 }}>No locations added yet</p>
          </div>
        ) : (
          <div style={{ display: "flex", flexDirection: "column", gap: "10px" }}>
            {locations.map(loc => (
              <div key={loc.id} style={{ background: "#0d0d0d", border: "1px solid #1a1a1a", borderRadius: "12px", padding: "16px 18px", display: "flex", alignItems: "center", justifyContent: "space-between", gap: "12px" }}>
                <div style={{ flex: 1, minWidth: 0 }}>
                  <div style={{ display: "flex", alignItems: "center", gap: "8px" }}>
                    <MapPin size={15} style={{ color: ACCENT, flexShrink: 0 }} />
                    <span style={{ color: "#fff", fontSize: "15px", fontWeight: 600 }}>{loc.name}</span>
                    {loc.active && <span style={{ padding: "2px 7px", borderRadius: "20px", background: "rgba(34,197,94,0.12)", color: "#22c55e", fontSize: "10px", fontWeight: 700 }}>ACTIVE</span>}
                  </div>
                  {(loc.address || loc.city) && <p style={{ color: "#666", fontSize: "12px", margin: "4px 0 0" }}>{[loc.address, loc.city].filter(Boolean).join(", ")}</p>}
                  {loc.description && <p style={{ color: "#555", fontSize: "12px", margin: "4px 0 0" }}>{loc.description}</p>}
                </div>
                <div style={{ display: "flex", gap: "6px" }}>
                  <button onClick={() => { setEditLocId(loc.id); setLocForm({ name: loc.name, address: loc.address || "", city: loc.city || "", description: loc.description || "", active: loc.active }); setShowLocModal(true); }} style={{ padding: "7px", background: "transparent", border: "none", color: "#555", cursor: "pointer" }}><Edit2 size={14} /></button>
                  <button onClick={async () => { if (confirm("Delete location?")) { await supabase.from("foodtruck_locations").delete().eq("id", loc.id); load(); } }} style={{ padding: "7px", background: "transparent", border: "none", color: "#555", cursor: "pointer" }}><Trash2 size={14} /></button>
                </div>
              </div>
            ))}
          </div>
        )
      ) : (
        permits.length === 0 ? (
          <div style={{ textAlign: "center", padding: "80px 20px" }}>
            <FileText size={48} style={{ color: "#2a2a2a", marginBottom: "16px" }} />
            <p style={{ color: "#555", fontSize: "15px", margin: 0 }}>No permits tracked yet</p>
          </div>
        ) : (
          <div style={{ display: "flex", flexDirection: "column", gap: "10px" }}>
            {permits.map(permit => {
              const expiring = permit.status === "active" && permit.expiry_date && permit.expiry_date <= in30;
              const expired = permit.status === "expired" || (permit.expiry_date && permit.expiry_date < today);
              return (
                <div key={permit.id} style={{ background: "#0d0d0d", border: `1px solid ${expired ? "rgba(239,68,68,0.3)" : expiring ? "rgba(245,158,11,0.3)" : "#1a1a1a"}`, borderRadius: "12px", padding: "16px 18px", display: "flex", alignItems: "center", justifyContent: "space-between", gap: "12px" }}>
                  <div style={{ flex: 1, minWidth: 0 }}>
                    <div style={{ color: "#fff", fontSize: "14px", fontWeight: 600 }}>{permit.permit_type}</div>
                    {permit.permit_number && <div style={{ color: "#666", fontSize: "12px" }}>#{permit.permit_number}</div>}
                    {permit.issuing_authority && <div style={{ color: "#555", fontSize: "12px" }}>{permit.issuing_authority}</div>}
                    {permit.expiry_date && (
                      <div style={{ display: "flex", alignItems: "center", gap: "4px", color: expired ? "#ef4444" : expiring ? "#f59e0b" : "#666", fontSize: "12px", marginTop: "4px" }}>
                        <Calendar size={11} /> Expires: {permit.expiry_date}
                      </div>
                    )}
                  </div>
                  <div style={{ display: "flex", alignItems: "center", gap: "8px" }}>
                    <span style={{ padding: "3px 9px", borderRadius: "20px", fontSize: "11px", fontWeight: 700, background: expired ? "rgba(239,68,68,0.1)" : permit.status === "active" ? "rgba(34,197,94,0.1)" : "rgba(245,158,11,0.1)", color: expired ? "#ef4444" : permit.status === "active" ? "#22c55e" : "#f59e0b" }}>
                      {expired ? "EXPIRED" : permit.status.toUpperCase()}
                    </span>
                    <button onClick={async () => { if (confirm("Delete permit?")) { await supabase.from("foodtruck_permits").delete().eq("id", permit.id); load(); } }} style={{ padding: "7px", background: "transparent", border: "none", color: "#555", cursor: "pointer" }}><Trash2 size={14} /></button>
                  </div>
                </div>
              );
            })}
          </div>
        )
      )}

      {/* Location Modal */}
      {showLocModal && (
        <div style={{ position: "fixed", inset: 0, background: "rgba(0,0,0,0.75)", zIndex: 300, display: "flex", alignItems: "center", justifyContent: "center", padding: "20px" }}>
          <div style={{ background: "#0d0d0d", border: "1px solid #222", borderRadius: "16px", width: "100%", maxWidth: "440px", padding: "24px" }}>
            <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: "20px" }}>
              <h2 style={{ color: "#fff", fontSize: "17px", fontWeight: 700, margin: 0 }}>{editLocId ? "Edit Location" : "Add Location"}</h2>
              <button onClick={() => setShowLocModal(false)} style={{ background: "transparent", border: "none", color: "#666", cursor: "pointer" }}><X size={18} /></button>
            </div>
            <div style={{ display: "flex", flexDirection: "column", gap: "14px" }}>
              {[{ label: "Location Name *", key: "name", placeholder: "e.g. Downtown Market" }, { label: "Street Address", key: "address", placeholder: "123 Main St" }, { label: "City", key: "city", placeholder: "e.g. Austin, TX" }, { label: "Description", key: "description", placeholder: "Optional notes" }].map(({ label, key, placeholder }) => (
                <div key={key}>
                  <label style={{ display: "block", color: "#666", fontSize: "12px", fontWeight: 600, marginBottom: "6px" }}>{label}</label>
                  <input value={(locForm as any)[key]} onChange={e => setLocForm(f => ({ ...f, [key]: e.target.value }))} placeholder={placeholder}
                    style={{ width: "100%", background: "#111", border: "1px solid #222", borderRadius: "8px", padding: "10px 12px", color: "#fff", fontSize: "14px", outline: "none", boxSizing: "border-box" }} />
                </div>
              ))}
              <label style={{ display: "flex", alignItems: "center", gap: "10px", cursor: "pointer" }}>
                <input type="checkbox" checked={locForm.active} onChange={e => setLocForm(f => ({ ...f, active: e.target.checked }))} />
                <span style={{ color: "#ccc", fontSize: "14px" }}>Currently operating at this location</span>
              </label>
              <div style={{ display: "flex", gap: "10px", marginTop: "4px" }}>
                <button onClick={() => setShowLocModal(false)} style={{ flex: 1, padding: "12px", background: "transparent", border: "1px solid #222", borderRadius: "8px", color: "#666", cursor: "pointer" }}>Cancel</button>
                <button onClick={saveLoc} disabled={saving} style={{ flex: 1, padding: "12px", background: ACCENT, border: "none", borderRadius: "8px", color: "#fff", cursor: "pointer", fontWeight: 600 }}>
                  {saving ? "Saving..." : "Save"}
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Permit Modal */}
      {showPermitModal && (
        <div style={{ position: "fixed", inset: 0, background: "rgba(0,0,0,0.75)", zIndex: 300, display: "flex", alignItems: "center", justifyContent: "center", padding: "20px" }}>
          <div style={{ background: "#0d0d0d", border: "1px solid #222", borderRadius: "16px", width: "100%", maxWidth: "440px", padding: "24px" }}>
            <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: "20px" }}>
              <h2 style={{ color: "#fff", fontSize: "17px", fontWeight: 700, margin: 0 }}>Add Permit</h2>
              <button onClick={() => setShowPermitModal(false)} style={{ background: "transparent", border: "none", color: "#666", cursor: "pointer" }}><X size={18} /></button>
            </div>
            <div style={{ display: "flex", flexDirection: "column", gap: "14px" }}>
              {[{ label: "Permit Type *", key: "permit_type", placeholder: "e.g. Health Permit" }, { label: "Permit Number", key: "permit_number", placeholder: "HP-2024-001" }, { label: "Issuing Authority", key: "issuing_authority", placeholder: "e.g. County Health Dept" }, { label: "Issue Date", key: "issue_date", type: "date" }, { label: "Expiry Date", key: "expiry_date", type: "date" }].map(({ label, key, placeholder, type }) => (
                <div key={key}>
                  <label style={{ display: "block", color: "#666", fontSize: "12px", fontWeight: 600, marginBottom: "6px" }}>{label}</label>
                  <input type={type || "text"} value={(permitForm as any)[key]} onChange={e => setPermitForm(f => ({ ...f, [key]: e.target.value }))} placeholder={placeholder}
                    style={{ width: "100%", background: "#111", border: "1px solid #222", borderRadius: "8px", padding: "10px 12px", color: "#fff", fontSize: "14px", outline: "none", boxSizing: "border-box" }} />
                </div>
              ))}
              <div style={{ display: "flex", gap: "10px", marginTop: "4px" }}>
                <button onClick={() => setShowPermitModal(false)} style={{ flex: 1, padding: "12px", background: "transparent", border: "1px solid #222", borderRadius: "8px", color: "#666", cursor: "pointer" }}>Cancel</button>
                <button onClick={savePermit} disabled={saving} style={{ flex: 1, padding: "12px", background: ACCENT, border: "none", borderRadius: "8px", color: "#fff", cursor: "pointer", fontWeight: 600 }}>
                  {saving ? "Saving..." : "Save"}
                </button>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
