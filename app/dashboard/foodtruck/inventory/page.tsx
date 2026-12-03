"use client";

import { useState, useEffect, useCallback } from "react";
import { useRouter } from "next/navigation";
import { supabase } from "@/lib/supabase";
import {
  Package,
  Plus,
  RefreshCw,
  AlertTriangle,
  Search,
  Edit2,
  Trash2,
  X,
  Save,
} from "lucide-react";

interface Item {
  id: string;
  name: string;
  category: string | null;
  current_quantity: number;
  minimum_quantity: number;
  unit: string | null;
  cost_per_unit: number | null;
  supplier: string | null;
  notes: string | null;
}

const ACCENT = "#FF6B35";

const emptyForm = {
  name: "",
  category: "",
  current_quantity: 0,
  minimum_quantity: 5,
  unit: "units",
  cost_per_unit: 0,
  supplier: "",
  notes: "",
};

export default function InventoryPage() {
  const router = useRouter();
  const [items, setItems] = useState<Item[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [search, setSearch] = useState("");
  const [showModal, setShowModal] = useState(false);
  const [editId, setEditId] = useState<string | null>(null);
  const [form, setForm] = useState(emptyForm);
  const [saving, setSaving] = useState(false);
  const [userId, setUserId] = useState<string | null>(null);

  const loadItems = useCallback(async () => {
    setLoading(true);
    try {
      const { data: { user } } = await supabase.auth.getUser();
      if (!user) { router.replace("/login"); return; }
      setUserId(user.id);
      const { data, error: err } = await supabase
        .from("foodtruck_inventory")
        .select("*")
        .eq("user_id", user.id)
        .order("name");
      if (err) throw err;
      setItems(data || []);
    } catch (e: any) {
      setError(e.message);
    } finally {
      setLoading(false);
    }
  }, [router]);

  useEffect(() => { loadItems(); }, [loadItems]);

  function openAdd() {
    setEditId(null);
    setForm(emptyForm);
    setShowModal(true);
  }

  function openEdit(item: Item) {
    setEditId(item.id);
    setForm({
      name: item.name,
      category: item.category || "",
      current_quantity: item.current_quantity,
      minimum_quantity: item.minimum_quantity,
      unit: item.unit || "units",
      cost_per_unit: item.cost_per_unit || 0,
      supplier: item.supplier || "",
      notes: item.notes || "",
    });
    setShowModal(true);
  }

  async function saveItem() {
    if (!form.name.trim() || !userId) return;
    setSaving(true);
    const payload = {
      user_id: userId,
      name: form.name.trim(),
      category: form.category || null,
      current_quantity: Number(form.current_quantity),
      minimum_quantity: Number(form.minimum_quantity),
      unit: form.unit || null,
      cost_per_unit: Number(form.cost_per_unit) || null,
      supplier: form.supplier || null,
      notes: form.notes || null,
    };
    if (editId) {
      await supabase.from("foodtruck_inventory").update(payload).eq("id", editId);
    } else {
      await supabase.from("foodtruck_inventory").insert(payload);
    }
    setSaving(false);
    setShowModal(false);
    loadItems();
  }

  async function deleteItem(id: string) {
    if (!confirm("Delete this inventory item?")) return;
    await supabase.from("foodtruck_inventory").delete().eq("id", id);
    loadItems();
  }

  const filtered = items.filter(i =>
    !search || i.name.toLowerCase().includes(search.toLowerCase()) || (i.category || "").toLowerCase().includes(search.toLowerCase())
  );

  const lowStock = items.filter(i => i.current_quantity <= i.minimum_quantity);

  return (
    <div style={{ padding: "24px 20px", maxWidth: "1000px" }}>
      <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", marginBottom: "24px", flexWrap: "wrap", gap: "12px" }}>
        <div>
          <h1 style={{ color: "#fff", fontSize: "22px", fontWeight: 700, margin: 0 }}>Inventory</h1>
          <p style={{ color: "#666", fontSize: "13px", margin: "4px 0 0" }}>{items.length} items tracked</p>
        </div>
        <div style={{ display: "flex", gap: "8px" }}>
          <button onClick={loadItems} style={{ display: "flex", alignItems: "center", gap: "6px", padding: "9px 14px", background: "#1a1a1a", border: "1px solid #2a2a2a", borderRadius: "8px", color: "#aaa", cursor: "pointer", fontSize: "13px" }}>
            <RefreshCw size={14} />
          </button>
          <button onClick={openAdd} style={{ display: "flex", alignItems: "center", gap: "6px", padding: "9px 16px", background: ACCENT, border: "none", borderRadius: "8px", color: "#fff", cursor: "pointer", fontSize: "13px", fontWeight: 600 }}>
            <Plus size={14} /> Add Item
          </button>
        </div>
      </div>

      {lowStock.length > 0 && (
        <div style={{ display: "flex", alignItems: "center", gap: "8px", padding: "12px 16px", background: "rgba(239,68,68,0.08)", border: "1px solid rgba(239,68,68,0.25)", borderRadius: "10px", marginBottom: "20px" }}>
          <AlertTriangle size={16} style={{ color: "#ef4444", flexShrink: 0 }} />
          <span style={{ color: "#ef4444", fontSize: "13px" }}>
            {lowStock.length} item{lowStock.length !== 1 ? "s" : ""} below minimum stock: {lowStock.map(i => i.name).join(", ")}
          </span>
        </div>
      )}

      <div style={{ position: "relative", marginBottom: "20px" }}>
        <Search size={15} style={{ position: "absolute", left: "12px", top: "50%", transform: "translateY(-50%)", color: "#555" }} />
        <input
          value={search} onChange={e => setSearch(e.target.value)}
          placeholder="Search inventory..."
          style={{ width: "100%", background: "#0d0d0d", border: "1px solid #1a1a1a", borderRadius: "10px", padding: "10px 12px 10px 36px", color: "#fff", fontSize: "14px", outline: "none", boxSizing: "border-box" }}
        />
      </div>

      {loading ? (
        <div style={{ textAlign: "center", padding: "60px", color: "#555" }}>
          <RefreshCw size={28} style={{ animation: "spin 1s linear infinite" }} />
          <style>{`@keyframes spin{from{transform:rotate(0deg)}to{transform:rotate(360deg)}}`}</style>
        </div>
      ) : filtered.length === 0 ? (
        <div style={{ textAlign: "center", padding: "80px 20px" }}>
          <Package size={48} style={{ color: "#2a2a2a", marginBottom: "16px" }} />
          <p style={{ color: "#555", fontSize: "15px", margin: "0 0 6px" }}>{search ? "No items match your search" : "No inventory items yet"}</p>
          {!search && <button onClick={openAdd} style={{ marginTop: "12px", padding: "10px 20px", background: ACCENT, border: "none", borderRadius: "8px", color: "#fff", cursor: "pointer", fontSize: "14px" }}>Add First Item</button>}
        </div>
      ) : (
        <div style={{ display: "flex", flexDirection: "column", gap: "8px" }}>
          {/* Table header */}
          <div style={{ display: "grid", gridTemplateColumns: "1fr 100px 100px 100px 80px", gap: "12px", padding: "8px 16px", color: "#555", fontSize: "11px", fontWeight: 700, textTransform: "uppercase", letterSpacing: "0.5px" }}>
            <span>Item</span><span style={{ textAlign: "center" }}>Current</span><span style={{ textAlign: "center" }}>Min</span><span style={{ textAlign: "center" }}>Cost/Unit</span><span />
          </div>
          {filtered.map(item => {
            const low = item.current_quantity <= item.minimum_quantity;
            return (
              <div key={item.id} style={{ display: "grid", gridTemplateColumns: "1fr 100px 100px 100px 80px", gap: "12px", alignItems: "center", padding: "14px 16px", background: "#0d0d0d", border: `1px solid ${low ? "rgba(239,68,68,0.3)" : "#1a1a1a"}`, borderRadius: "10px" }}>
                <div>
                  <div style={{ color: "#fff", fontSize: "14px", fontWeight: 500 }}>{item.name}</div>
                  {item.category && <div style={{ color: "#555", fontSize: "12px" }}>{item.category}</div>}
                  {item.supplier && <div style={{ color: "#444", fontSize: "11px" }}>{item.supplier}</div>}
                </div>
                <div style={{ textAlign: "center" }}>
                  <span style={{ color: low ? "#ef4444" : "#fff", fontSize: "16px", fontWeight: 700 }}>{item.current_quantity}</span>
                  <span style={{ color: "#555", fontSize: "11px", display: "block" }}>{item.unit || "units"}</span>
                </div>
                <div style={{ textAlign: "center", color: "#666", fontSize: "14px" }}>{item.minimum_quantity}</div>
                <div style={{ textAlign: "center", color: "#666", fontSize: "14px" }}>{item.cost_per_unit ? `$${item.cost_per_unit.toFixed(2)}` : "—"}</div>
                <div style={{ display: "flex", justifyContent: "flex-end", gap: "6px" }}>
                  <button onClick={() => openEdit(item)} style={{ padding: "6px", background: "transparent", border: "none", color: "#555", cursor: "pointer", borderRadius: "6px" }}><Edit2 size={14} /></button>
                  <button onClick={() => deleteItem(item.id)} style={{ padding: "6px", background: "transparent", border: "none", color: "#555", cursor: "pointer", borderRadius: "6px" }}><Trash2 size={14} /></button>
                </div>
              </div>
            );
          })}
        </div>
      )}

      {showModal && (
        <div style={{ position: "fixed", inset: 0, background: "rgba(0,0,0,0.75)", zIndex: 300, display: "flex", alignItems: "center", justifyContent: "center", padding: "20px" }}>
          <div style={{ background: "#0d0d0d", border: "1px solid #222", borderRadius: "16px", width: "100%", maxWidth: "480px", padding: "24px" }}>
            <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: "20px" }}>
              <h2 style={{ color: "#fff", fontSize: "17px", fontWeight: 700, margin: 0 }}>{editId ? "Edit Item" : "Add Inventory Item"}</h2>
              <button onClick={() => setShowModal(false)} style={{ background: "transparent", border: "none", color: "#666", cursor: "pointer", padding: "4px" }}><X size={18} /></button>
            </div>
            <div style={{ display: "flex", flexDirection: "column", gap: "14px" }}>
              {[
                { label: "Item Name *", key: "name", type: "text", placeholder: "e.g. Burger Patties" },
                { label: "Category", key: "category", type: "text", placeholder: "e.g. Proteins" },
                { label: "Current Quantity", key: "current_quantity", type: "number", placeholder: "0" },
                { label: "Minimum Quantity", key: "minimum_quantity", type: "number", placeholder: "5" },
                { label: "Unit", key: "unit", type: "text", placeholder: "e.g. lbs, units, oz" },
                { label: "Cost per Unit ($)", key: "cost_per_unit", type: "number", placeholder: "0.00" },
                { label: "Supplier", key: "supplier", type: "text", placeholder: "e.g. US Foods" },
              ].map(({ label, key, type, placeholder }) => (
                <div key={key}>
                  <label style={{ display: "block", color: "#666", fontSize: "12px", fontWeight: 600, marginBottom: "6px", textTransform: "uppercase" }}>{label}</label>
                  <input
                    type={type} value={(form as any)[key]} onChange={e => setForm(f => ({ ...f, [key]: type === "number" ? e.target.value : e.target.value }))}
                    placeholder={placeholder}
                    style={{ width: "100%", background: "#111", border: "1px solid #222", borderRadius: "8px", padding: "10px 12px", color: "#fff", fontSize: "14px", outline: "none", boxSizing: "border-box" }}
                  />
                </div>
              ))}
              <div style={{ display: "flex", gap: "10px", marginTop: "4px" }}>
                <button onClick={() => setShowModal(false)} style={{ flex: 1, padding: "12px", background: "transparent", border: "1px solid #222", borderRadius: "8px", color: "#666", cursor: "pointer", fontSize: "14px" }}>Cancel</button>
                <button onClick={saveItem} disabled={saving || !form.name.trim()} style={{ flex: 1, padding: "12px", background: ACCENT, border: "none", borderRadius: "8px", color: "#fff", cursor: "pointer", fontSize: "14px", fontWeight: 600, opacity: saving ? 0.7 : 1 }}>
                  {saving ? "Saving..." : <><Save size={14} style={{ marginRight: "6px", verticalAlign: "middle" }} />Save</>}
                </button>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
