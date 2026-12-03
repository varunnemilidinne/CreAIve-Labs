"use client";

import { useState, useEffect, useCallback } from "react";
import { useRouter } from "next/navigation";
import { supabase } from "@/lib/supabase";
import ScanPhotoModal, { ScannedItem, ScannedMenuItem } from "@/app/components/ScanPhotoModal";
import {
  UtensilsCrossed,
  Plus,
  RefreshCw,
  Edit2,
  Trash2,
  X,
  Save,
  Eye,
  EyeOff,
} from "lucide-react";

interface MenuItem {
  id: string;
  name: string;
  description: string | null;
  category: string | null;
  price: number;
  available: boolean;
  preparation_time: number | null;
  allergens: string | null;
  image_url: string | null;
}

const ACCENT = "#FF6B35";
const emptyForm = { name: "", description: "", category: "", price: 0, available: true, preparation_time: 10, allergens: "" };

export default function MenuPage() {
  const router = useRouter();
  const [items, setItems] = useState<MenuItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [showModal, setShowModal] = useState(false);
  const [editId, setEditId] = useState<string | null>(null);
  const [form, setForm] = useState(emptyForm);
  const [saving, setSaving] = useState(false);
  const [userId, setUserId] = useState<string | null>(null);
  const [categoryFilter, setCategoryFilter] = useState("all");
  const [showScan, setShowScan] = useState(false);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const { data: { user } } = await supabase.auth.getUser();
      if (!user) { router.replace("/login"); return; }
      setUserId(user.id);
      const { data } = await supabase.from("foodtruck_menu_items").select("*").eq("user_id", user.id).order("category").order("name");
      setItems(data || []);
    } finally { setLoading(false); }
  }, [router]);

  useEffect(() => { load(); }, [load]);

  const categories = ["all", ...Array.from(new Set(items.map(i => i.category || "Uncategorized")))];

  async function save() {
    if (!form.name.trim() || !userId) return;
    setSaving(true);
    const payload = { user_id: userId, name: form.name, description: form.description || null, category: form.category || null, price: Number(form.price), available: form.available, preparation_time: Number(form.preparation_time) || null, allergens: form.allergens || null };
    if (editId) await supabase.from("foodtruck_menu_items").update(payload).eq("id", editId);
    else await supabase.from("foodtruck_menu_items").insert(payload);
    setSaving(false); setShowModal(false); load();
  }

  async function toggleAvailable(item: MenuItem) {
    await supabase.from("foodtruck_menu_items").update({ available: !item.available }).eq("id", item.id);
    load();
  }

  async function handleScanConfirm(scanned: ScannedItem[]) {
    if (!userId) return;
    const toInsert = scanned.map(item => {
      const m = item as ScannedMenuItem;
      return { user_id: userId, name: m.name.trim(), category: m.category || "Other", price: m.price ?? 0, description: m.description || null, available: true };
    });
    await supabase.from("foodtruck_menu_items").insert(toInsert);
    setShowScan(false);
    load();
  }

  async function deleteItem(id: string) {
    if (!confirm("Remove this menu item?")) return;
    await supabase.from("foodtruck_menu_items").delete().eq("id", id);
    load();
  }

  const filtered = items.filter(i =>
    categoryFilter === "all" || (i.category || "Uncategorized") === categoryFilter
  );

  const groupedItems = filtered.reduce<Record<string, MenuItem[]>>((acc, item) => {
    const cat = item.category || "Uncategorized";
    if (!acc[cat]) acc[cat] = [];
    acc[cat].push(item);
    return acc;
  }, {});

  return (
    <div style={{ padding: "24px 20px", maxWidth: "900px" }}>
      <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", marginBottom: "24px", flexWrap: "wrap", gap: "12px" }}>
        <div>
          <h1 style={{ color: "#fff", fontSize: "22px", fontWeight: 700, margin: 0 }}>Menu</h1>
          <p style={{ color: "#666", fontSize: "13px", margin: "4px 0 0" }}>{items.length} items · {items.filter(i => i.available).length} available</p>
        </div>
        <div style={{ display: "flex", gap: "8px" }}>
          <button onClick={() => setShowScan(true)}
            style={{ display: "flex", alignItems: "center", gap: "6px", padding: "9px 14px", background: "#0d1117", border: "1px solid #30363d", borderRadius: "8px", color: "#888", cursor: "pointer", fontSize: "13px" }}>
            📷 Scan Menu
          </button>
          <button onClick={() => { setEditId(null); setForm(emptyForm); setShowModal(true); }}
            style={{ display: "flex", alignItems: "center", gap: "6px", padding: "9px 16px", background: ACCENT, border: "none", borderRadius: "8px", color: "#fff", cursor: "pointer", fontSize: "13px", fontWeight: 600 }}>
            <Plus size={14} /> Add Item
          </button>
        </div>
      </div>

      {/* Category filter */}
      {categories.length > 2 && (
        <div style={{ display: "flex", gap: "6px", flexWrap: "wrap", marginBottom: "20px" }}>
          {categories.map(cat => (
            <button key={cat} onClick={() => setCategoryFilter(cat)}
              style={{ padding: "6px 14px", borderRadius: "20px", border: "1px solid", borderColor: categoryFilter === cat ? ACCENT : "#222", background: categoryFilter === cat ? `${ACCENT}18` : "transparent", color: categoryFilter === cat ? ACCENT : "#666", fontSize: "12px", fontWeight: categoryFilter === cat ? 600 : 400, cursor: "pointer" }}>
              {cat === "all" ? "All" : cat}
            </button>
          ))}
        </div>
      )}

      {loading ? (
        <div style={{ textAlign: "center", padding: "60px", color: "#555" }}>
          <RefreshCw size={28} style={{ animation: "spin 1s linear infinite" }} />
          <style>{`@keyframes spin{from{transform:rotate(0deg)}to{transform:rotate(360deg)}}`}</style>
        </div>
      ) : items.length === 0 ? (
        <div style={{ textAlign: "center", padding: "80px 20px" }}>
          <UtensilsCrossed size={48} style={{ color: "#2a2a2a", marginBottom: "16px" }} />
          <p style={{ color: "#555", fontSize: "15px", margin: "0 0 12px" }}>Your menu is empty</p>
          <button onClick={() => { setEditId(null); setForm(emptyForm); setShowModal(true); }}
            style={{ padding: "10px 20px", background: ACCENT, border: "none", borderRadius: "8px", color: "#fff", cursor: "pointer" }}>Add First Item</button>
        </div>
      ) : (
        <div style={{ display: "flex", flexDirection: "column", gap: "24px" }}>
          {Object.entries(groupedItems).map(([cat, catItems]) => (
            <div key={cat}>
              <h3 style={{ color: "#666", fontSize: "11px", fontWeight: 700, textTransform: "uppercase", letterSpacing: "1px", margin: "0 0 10px" }}>{cat}</h3>
              <div style={{ display: "flex", flexDirection: "column", gap: "8px" }}>
                {catItems.map(item => (
                  <div key={item.id} style={{ background: "#0d0d0d", border: "1px solid #1a1a1a", borderRadius: "12px", padding: "14px 16px", display: "flex", alignItems: "center", justifyContent: "space-between", gap: "12px", opacity: item.available ? 1 : 0.55 }}>
                    <div style={{ flex: 1, minWidth: 0 }}>
                      <div style={{ display: "flex", alignItems: "center", gap: "8px" }}>
                        <span style={{ color: "#fff", fontSize: "14px", fontWeight: 600 }}>{item.name}</span>
                        {!item.available && <span style={{ padding: "1px 7px", borderRadius: "20px", background: "rgba(239,68,68,0.1)", color: "#ef4444", fontSize: "10px", fontWeight: 700 }}>UNAVAILABLE</span>}
                      </div>
                      {item.description && <p style={{ color: "#666", fontSize: "12px", margin: "3px 0 0" }}>{item.description}</p>}
                      {(item.preparation_time || item.allergens) && (
                        <div style={{ display: "flex", gap: "12px", marginTop: "4px" }}>
                          {item.preparation_time && <span style={{ color: "#555", fontSize: "11px" }}>{item.preparation_time} min</span>}
                          {item.allergens && <span style={{ color: "#555", fontSize: "11px" }}>Allergens: {item.allergens}</span>}
                        </div>
                      )}
                    </div>
                    <div style={{ display: "flex", alignItems: "center", gap: "10px", flexShrink: 0 }}>
                      <span style={{ color: "#fff", fontSize: "16px", fontWeight: 700 }}>${item.price.toFixed(2)}</span>
                      <button onClick={() => toggleAvailable(item)} style={{ padding: "6px", background: "transparent", border: "none", color: item.available ? "#22c55e" : "#555", cursor: "pointer" }} title={item.available ? "Mark unavailable" : "Mark available"}>
                        {item.available ? <Eye size={14} /> : <EyeOff size={14} />}
                      </button>
                      <button onClick={() => { setEditId(item.id); setForm({ name: item.name, description: item.description || "", category: item.category || "", price: item.price, available: item.available, preparation_time: item.preparation_time || 10, allergens: item.allergens || "" }); setShowModal(true); }}
                        style={{ padding: "6px", background: "transparent", border: "none", color: "#555", cursor: "pointer" }}><Edit2 size={14} /></button>
                      <button onClick={() => deleteItem(item.id)} style={{ padding: "6px", background: "transparent", border: "none", color: "#555", cursor: "pointer" }}><Trash2 size={14} /></button>
                    </div>
                  </div>
                ))}
              </div>
            </div>
          ))}
        </div>
      )}

      {showModal && (
        <div style={{ position: "fixed", inset: 0, background: "rgba(0,0,0,0.75)", zIndex: 300, display: "flex", alignItems: "center", justifyContent: "center", padding: "20px" }}>
          <div style={{ background: "#0d0d0d", border: "1px solid #222", borderRadius: "16px", width: "100%", maxWidth: "460px", padding: "24px", maxHeight: "90vh", overflowY: "auto" }}>
            <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: "20px" }}>
              <h2 style={{ color: "#fff", fontSize: "17px", fontWeight: 700, margin: 0 }}>{editId ? "Edit Item" : "Add Menu Item"}</h2>
              <button onClick={() => setShowModal(false)} style={{ background: "transparent", border: "none", color: "#666", cursor: "pointer" }}><X size={18} /></button>
            </div>
            <div style={{ display: "flex", flexDirection: "column", gap: "14px" }}>
              {[{ label: "Item Name *", key: "name", placeholder: "e.g. Classic Burger" }, { label: "Category", key: "category", placeholder: "e.g. Burgers, Sides, Drinks" }, { label: "Description", key: "description", placeholder: "Short description" }, { label: "Price ($)", key: "price", type: "number", placeholder: "0.00" }, { label: "Prep Time (min)", key: "preparation_time", type: "number", placeholder: "10" }, { label: "Allergens", key: "allergens", placeholder: "e.g. Gluten, Dairy" }].map(({ label, key, type, placeholder }) => (
                <div key={key}>
                  <label style={{ display: "block", color: "#666", fontSize: "12px", fontWeight: 600, marginBottom: "6px" }}>{label}</label>
                  <input type={type || "text"} value={(form as any)[key]} onChange={e => setForm(f => ({ ...f, [key]: e.target.value }))} placeholder={placeholder}
                    style={{ width: "100%", background: "#111", border: "1px solid #222", borderRadius: "8px", padding: "10px 12px", color: "#fff", fontSize: "14px", outline: "none", boxSizing: "border-box" }} />
                </div>
              ))}
              <label style={{ display: "flex", alignItems: "center", gap: "10px", cursor: "pointer" }}>
                <input type="checkbox" checked={form.available} onChange={e => setForm(f => ({ ...f, available: e.target.checked }))} />
                <span style={{ color: "#ccc", fontSize: "14px" }}>Available on menu</span>
              </label>
              <div style={{ display: "flex", gap: "10px", marginTop: "4px" }}>
                <button onClick={() => setShowModal(false)} style={{ flex: 1, padding: "12px", background: "transparent", border: "1px solid #222", borderRadius: "8px", color: "#666", cursor: "pointer" }}>Cancel</button>
                <button onClick={save} disabled={saving || !form.name.trim()} style={{ flex: 1, padding: "12px", background: ACCENT, border: "none", borderRadius: "8px", color: "#fff", cursor: "pointer", fontWeight: 600 }}>
                  {saving ? "Saving..." : <><Save size={14} style={{ marginRight: "6px", verticalAlign: "middle" }} />Save</>}
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

      {showScan && (
        <ScanPhotoModal
          businessType="foodtruck"
          accent={ACCENT}
          onConfirm={handleScanConfirm}
          onClose={() => setShowScan(false)}
        />
      )}
    </div>
  );
}
