"use client";

import { useState, useEffect, useCallback } from "react";
import { useRouter } from "next/navigation";
import { supabase } from "@/lib/supabase";
import {
  ClipboardList,
  Plus,
  RefreshCw,
  AlertTriangle,
  Clock,
  CheckCircle,
  XCircle,
  ChefHat,
  Bell,
} from "lucide-react";

interface Order {
  id: string;
  customer_name: string;
  items: Array<{ name: string; qty: number; price: number }> | null;
  total: number;
  status: "pending" | "preparing" | "ready" | "completed" | "cancelled";
  payment_status: string;
  notes: string | null;
  created_at: string;
}

const STATUS_CONFIG: Record<string, { label: string; color: string; bg: string }> = {
  pending:   { label: "Pending",   color: "#f59e0b", bg: "rgba(245,158,11,0.12)" },
  preparing: { label: "Preparing", color: "#FF6B35", bg: "rgba(255,107,53,0.12)" },
  ready:     { label: "Ready",     color: "#3b82f6", bg: "rgba(59,130,246,0.12)" },
  completed: { label: "Completed", color: "#22c55e", bg: "rgba(34,197,94,0.12)" },
  cancelled: { label: "Cancelled", color: "#ef4444", bg: "rgba(239,68,68,0.12)" },
};

function timeAgo(ts: string) {
  const diff = Date.now() - new Date(ts).getTime();
  const mins = Math.floor(diff / 60000);
  if (mins < 1) return "just now";
  if (mins < 60) return `${mins}m ago`;
  return `${Math.floor(mins / 60)}h ago`;
}

export default function ActiveOrdersPage() {
  const router = useRouter();
  const [orders, setOrders] = useState<Order[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [filter, setFilter] = useState<string>("active");
  const [updating, setUpdating] = useState<string | null>(null);

  const loadOrders = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const { data: { user } } = await supabase.auth.getUser();
      if (!user) { router.replace("/login"); return; }

      let query = supabase
        .from("foodtruck_orders")
        .select("*")
        .eq("user_id", user.id)
        .order("created_at", { ascending: false });

      if (filter === "active") {
        query = query.in("status", ["pending", "preparing", "ready"]);
      } else if (filter !== "all") {
        query = query.eq("status", filter);
      }

      const { data, error: err } = await query.limit(50);
      if (err) throw err;
      setOrders(data || []);
    } catch (e: any) {
      setError(e.message || "Failed to load orders");
    } finally {
      setLoading(false);
    }
  }, [router, filter]);

  useEffect(() => { loadOrders(); }, [loadOrders]);

  async function updateStatus(orderId: string, newStatus: Order["status"]) {
    setUpdating(orderId);
    await supabase.from("foodtruck_orders").update({ status: newStatus }).eq("id", orderId);
    setUpdating(null);
    loadOrders();
  }

  const ACCENT = "#FF6B35";

  const tabs = [
    { key: "active",    label: "Active Queue" },
    { key: "completed", label: "Completed" },
    { key: "cancelled", label: "Cancelled" },
    { key: "all",       label: "All Orders" },
  ];

  return (
    <div style={{ padding: "24px 20px", maxWidth: "1000px" }}>
      {/* Header */}
      <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", marginBottom: "24px", flexWrap: "wrap", gap: "12px" }}>
        <div>
          <h1 style={{ color: "#fff", fontSize: "22px", fontWeight: 700, margin: 0 }}>Active Orders</h1>
          <p style={{ color: "#666", fontSize: "13px", margin: "4px 0 0" }}>Manage your order queue in real time</p>
        </div>
        <button
          onClick={loadOrders}
          style={{ display: "flex", alignItems: "center", gap: "6px", padding: "9px 14px", backgroundColor: "#1a1a1a", border: "1px solid #2a2a2a", borderRadius: "8px", color: "#aaa", cursor: "pointer", fontSize: "13px" }}
        >
          <RefreshCw size={14} /> Refresh
        </button>
      </div>

      {/* Tabs */}
      <div style={{ display: "flex", gap: "4px", marginBottom: "20px", background: "#0d0d0d", border: "1px solid #1a1a1a", borderRadius: "10px", padding: "4px" }}>
        {tabs.map(t => (
          <button key={t.key} onClick={() => setFilter(t.key)}
            style={{ flex: 1, padding: "8px 12px", borderRadius: "7px", border: "none", cursor: "pointer", fontSize: "13px", fontWeight: filter === t.key ? 600 : 400, background: filter === t.key ? ACCENT : "transparent", color: filter === t.key ? "#fff" : "#666", transition: "all 0.15s" }}>
            {t.label}
          </button>
        ))}
      </div>

      {loading ? (
        <div style={{ textAlign: "center", padding: "60px 20px", color: "#555" }}>
          <RefreshCw size={28} style={{ animation: "spin 1s linear infinite", marginBottom: "12px" }} />
          <p style={{ margin: 0 }}>Loading orders...</p>
          <style>{`@keyframes spin { from { transform: rotate(0deg); } to { transform: rotate(360deg); } }`}</style>
        </div>
      ) : error ? (
        <div style={{ textAlign: "center", padding: "60px 20px" }}>
          <AlertTriangle size={32} style={{ color: "#ef4444", marginBottom: "12px" }} />
          <p style={{ color: "#ef4444", margin: "0 0 16px" }}>{error}</p>
          <button onClick={loadOrders} style={{ padding: "10px 20px", background: ACCENT, border: "none", borderRadius: "8px", color: "#fff", cursor: "pointer" }}>Retry</button>
        </div>
      ) : orders.length === 0 ? (
        <div style={{ textAlign: "center", padding: "80px 20px" }}>
          <ClipboardList size={48} style={{ color: "#2a2a2a", marginBottom: "16px" }} />
          <p style={{ color: "#555", fontSize: "16px", margin: "0 0 6px" }}>No orders {filter === "active" ? "in queue" : `with status: ${filter}`}</p>
          <p style={{ color: "#444", fontSize: "13px", margin: 0 }}>Orders will appear here when customers place them</p>
        </div>
      ) : (
        <div style={{ display: "flex", flexDirection: "column", gap: "12px" }}>
          {orders.map(order => {
            const cfg = STATUS_CONFIG[order.status] || STATUS_CONFIG.pending;
            const items = order.items || [];
            return (
              <div key={order.id} style={{ background: "#0d0d0d", border: "1px solid #1a1a1a", borderRadius: "12px", padding: "18px 20px" }}>
                <div style={{ display: "flex", alignItems: "flex-start", justifyContent: "space-between", gap: "12px", flexWrap: "wrap" }}>
                  <div style={{ flex: 1, minWidth: 0 }}>
                    <div style={{ display: "flex", alignItems: "center", gap: "10px", marginBottom: "6px" }}>
                      <span style={{ color: "#fff", fontSize: "15px", fontWeight: 600 }}>{order.customer_name || "Walk-in"}</span>
                      <span style={{ padding: "2px 9px", borderRadius: "20px", background: cfg.bg, color: cfg.color, fontSize: "11px", fontWeight: 700 }}>{cfg.label}</span>
                    </div>
                    {items.length > 0 && (
                      <div style={{ display: "flex", flexWrap: "wrap", gap: "6px", marginBottom: "8px" }}>
                        {items.map((item, i) => (
                          <span key={i} style={{ fontSize: "12px", color: "#888", background: "#111", border: "1px solid #1a1a1a", borderRadius: "6px", padding: "3px 8px" }}>
                            {item.qty}× {item.name}
                          </span>
                        ))}
                      </div>
                    )}
                    {order.notes && <p style={{ color: "#666", fontSize: "12px", margin: "0 0 4px", fontStyle: "italic" }}>Note: {order.notes}</p>}
                    <div style={{ display: "flex", alignItems: "center", gap: "6px", color: "#555", fontSize: "12px" }}>
                      <Clock size={12} /> {timeAgo(order.created_at)}
                    </div>
                  </div>
                  <div style={{ textAlign: "right", flexShrink: 0 }}>
                    <div style={{ color: "#fff", fontSize: "18px", fontWeight: 700, marginBottom: "10px" }}>${(order.total || 0).toFixed(2)}</div>
                    {order.status === "pending" && (
                      <div style={{ display: "flex", gap: "6px" }}>
                        <button onClick={() => updateStatus(order.id, "preparing")} disabled={updating === order.id}
                          style={{ display: "flex", alignItems: "center", gap: "5px", padding: "7px 12px", background: ACCENT, border: "none", borderRadius: "7px", color: "#fff", fontSize: "12px", fontWeight: 600, cursor: "pointer" }}>
                          <ChefHat size={13} /> Prepare
                        </button>
                        <button onClick={() => updateStatus(order.id, "cancelled")} disabled={updating === order.id}
                          style={{ padding: "7px 10px", background: "transparent", border: "1px solid #333", borderRadius: "7px", color: "#666", fontSize: "12px", cursor: "pointer" }}>
                          <XCircle size={13} />
                        </button>
                      </div>
                    )}
                    {order.status === "preparing" && (
                      <button onClick={() => updateStatus(order.id, "ready")} disabled={updating === order.id}
                        style={{ display: "flex", alignItems: "center", gap: "5px", padding: "7px 12px", background: "#3b82f6", border: "none", borderRadius: "7px", color: "#fff", fontSize: "12px", fontWeight: 600, cursor: "pointer" }}>
                        <Bell size={13} /> Mark Ready
                      </button>
                    )}
                    {order.status === "ready" && (
                      <button onClick={() => updateStatus(order.id, "completed")} disabled={updating === order.id}
                        style={{ display: "flex", alignItems: "center", gap: "5px", padding: "7px 12px", background: "#22c55e", border: "none", borderRadius: "7px", color: "#fff", fontSize: "12px", fontWeight: 600, cursor: "pointer" }}>
                        <CheckCircle size={13} /> Complete
                      </button>
                    )}
                  </div>
                </div>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}
