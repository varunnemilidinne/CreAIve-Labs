"use client";

import { useState, useEffect, useCallback } from "react";
import { useRouter } from "next/navigation";
import Link from "next/link";
import { supabase } from "@/lib/supabase";
import {
  DollarSign,
  ShoppingBag,
  Users,
  AlertTriangle,
  TrendingUp,
  MapPin,
  Clock,
  ChevronRight,
  RefreshCw,
  Plus,
  Package,
  ClipboardList,
  ArrowUpRight,
  ArrowDownRight,
} from "lucide-react";

interface DashboardStats {
  todayRevenue: number;
  todayOrders: number;
  todayCustomers: number;
  pendingOrders: number;
  lowInventoryCount: number;
  activeLocation: string | null;
  expiringPermits: number;
  monthRevenue: number;
  yesterdayRevenue: number;
}

interface ActivityItem {
  id: string;
  type: "order" | "customer" | "inventory" | "permit";
  message: string;
  time: string;
  amount?: number;
  status?: string;
}

function formatCurrency(amount: number): string {
  return new Intl.NumberFormat("en-US", { style: "currency", currency: "USD" }).format(amount);
}

function formatTime(dateStr: string): string {
  const date = new Date(dateStr);
  const now = new Date();
  const diffMs = now.getTime() - date.getTime();
  const diffMins = Math.floor(diffMs / 60000);
  if (diffMins < 1) return "just now";
  if (diffMins < 60) return `${diffMins}m ago`;
  const diffHours = Math.floor(diffMins / 60);
  if (diffHours < 24) return `${diffHours}h ago`;
  return date.toLocaleDateString("en-US", { month: "short", day: "numeric" });
}

export default function FoodtruckDashboard() {
  const router = useRouter();
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [stats, setStats] = useState<DashboardStats>({
    todayRevenue: 0,
    todayOrders: 0,
    todayCustomers: 0,
    pendingOrders: 0,
    lowInventoryCount: 0,
    activeLocation: null,
    expiringPermits: 0,
    monthRevenue: 0,
    yesterdayRevenue: 0,
  });
  const [activity, setActivity] = useState<ActivityItem[]>([]);

  const loadDashboard = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const { data: { user } } = await supabase.auth.getUser();
      if (!user) { router.replace("/login"); return; }

      const today = new Date().toISOString().split("T")[0];
      const yesterday = new Date(Date.now() - 86400000).toISOString().split("T")[0];
      const monthStart = new Date(new Date().getFullYear(), new Date().getMonth(), 1).toISOString().split("T")[0];

      // Today's orders
      const { data: todayOrders } = await supabase
        .from("foodtruck_orders")
        .select("id, total, status, customer_name, created_at")
        .eq("user_id", user.id)
        .gte("created_at", today + "T00:00:00")
        .lte("created_at", today + "T23:59:59")
        .order("created_at", { ascending: false });

      // Yesterday's revenue
      const { data: yesterdayOrders } = await supabase
        .from("foodtruck_orders")
        .select("total")
        .eq("user_id", user.id)
        .eq("payment_status", "paid")
        .gte("created_at", yesterday + "T00:00:00")
        .lte("created_at", yesterday + "T23:59:59");

      // Month revenue
      const { data: monthOrders } = await supabase
        .from("foodtruck_orders")
        .select("total")
        .eq("user_id", user.id)
        .eq("payment_status", "paid")
        .gte("created_at", monthStart + "T00:00:00");

      // Low inventory
      const { data: lowInventory } = await supabase
        .from("foodtruck_inventory")
        .select("id")
        .eq("user_id", user.id)
        .filter("current_quantity", "lte", "minimum_quantity");

      // Active location (today's deployment)
      const { data: deployment } = await supabase
        .from("foodtruck_daily_deployments")
        .select("location_id, foodtruck_locations(name)")
        .eq("user_id", user.id)
        .eq("deployment_date", today)
        .eq("status", "active")
        .maybeSingle();

      // Expiring permits (within 30 days)
      const in30Days = new Date(Date.now() + 30 * 86400000).toISOString().split("T")[0];
      const { data: expiringPermits } = await supabase
        .from("foodtruck_permits")
        .select("id")
        .eq("user_id", user.id)
        .eq("status", "active")
        .lte("expiry_date", in30Days)
        .gte("expiry_date", today);

      const paidToday = (todayOrders || []).filter((o) => o.status === "completed");
      const pendingToday = (todayOrders || []).filter((o) => ["pending", "preparing", "ready"].includes(o.status));

      const todayRevenue = paidToday.reduce((sum, o) => sum + (o.total || 0), 0);
      const yesterdayRevenue = (yesterdayOrders || []).reduce((sum, o) => sum + (o.total || 0), 0);
      const monthRevenue = (monthOrders || []).reduce((sum, o) => sum + (o.total || 0), 0);

      // Build activity feed from recent orders
      const recentActivity: ActivityItem[] = (todayOrders || []).slice(0, 5).map((order) => ({
        id: order.id,
        type: "order" as const,
        message: `Order from ${order.customer_name || "Walk-in"} - ${order.status}`,
        time: formatTime(order.created_at),
        amount: order.total,
        status: order.status,
      }));

      const locationName = (deployment as any)?.foodtruck_locations?.name || null;

      setStats({
        todayRevenue,
        todayOrders: (todayOrders || []).length,
        todayCustomers: new Set((todayOrders || []).map((o) => o.customer_name).filter(Boolean)).size,
        pendingOrders: pendingToday.length,
        lowInventoryCount: (lowInventory || []).length,
        activeLocation: locationName,
        expiringPermits: (expiringPermits || []).length,
        monthRevenue,
        yesterdayRevenue,
      });
      setActivity(recentActivity);
    } catch (err: any) {
      setError(err.message || "Failed to load dashboard");
    } finally {
      setLoading(false);
    }
  }, [router]);

  useEffect(() => {
    loadDashboard();
  }, [loadDashboard]);

  const revenueChange = stats.yesterdayRevenue > 0
    ? ((stats.todayRevenue - stats.yesterdayRevenue) / stats.yesterdayRevenue) * 100
    : 0;

  if (loading) {
    return (
      <div style={{ display: "flex", alignItems: "center", justifyContent: "center", height: "60vh", flexDirection: "column", gap: "16px" }}>
        <RefreshCw size={28} style={{ color: "#FF6B35", animation: "spin 1s linear infinite" }} />
        <p style={{ color: "#666", fontSize: "14px" }}>Loading dashboard...</p>
        <style>{`@keyframes spin { from { transform: rotate(0deg); } to { transform: rotate(360deg); } }`}</style>
      </div>
    );
  }

  if (error) {
    return (
      <div style={{ display: "flex", alignItems: "center", justifyContent: "center", height: "60vh", flexDirection: "column", gap: "16px" }}>
        <AlertTriangle size={32} style={{ color: "#ef4444" }} />
        <p style={{ color: "#ef4444", fontSize: "15px" }}>{error}</p>
        <button onClick={loadDashboard} style={{ padding: "10px 20px", backgroundColor: "#FF6B35", border: "none", borderRadius: "8px", color: "#fff", cursor: "pointer", fontSize: "14px" }}>
          Try Again
        </button>
      </div>
    );
  }

  return (
    <div style={{ display: "flex", flexDirection: "column", gap: "24px" }}>
      {/* Header */}
      <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", flexWrap: "wrap", gap: "12px" }}>
        <div>
          <h1 style={{ fontSize: "24px", fontWeight: "700", color: "#fff", margin: 0 }}>Dashboard</h1>
          <p style={{ fontSize: "14px", color: "#666", margin: "4px 0 0" }}>
            {new Date().toLocaleDateString("en-US", { weekday: "long", month: "long", day: "numeric" })}
          </p>
        </div>
        <div style={{ display: "flex", gap: "10px" }}>
          <button
            onClick={loadDashboard}
            style={{ display: "flex", alignItems: "center", gap: "6px", padding: "9px 14px", backgroundColor: "#1a1a1a", border: "1px solid #2a2a2a", borderRadius: "8px", color: "#aaa", cursor: "pointer", fontSize: "13px" }}
          >
            <RefreshCw size={14} />
            Refresh
          </button>
          <Link href="/dashboard/foodtruck/active-orders" style={{ display: "flex", alignItems: "center", gap: "6px", padding: "9px 16px", backgroundColor: "#FF6B35", border: "none", borderRadius: "8px", color: "#fff", cursor: "pointer", fontSize: "13px", fontWeight: "600", textDecoration: "none" }}>
            <Plus size={14} />
            New Order
          </Link>
        </div>
      </div>

      {/* Alerts bar */}
      {(stats.lowInventoryCount > 0 || stats.expiringPermits > 0) && (
        <div style={{ display: "flex", gap: "10px", flexWrap: "wrap" }}>
          {stats.lowInventoryCount > 0 && (
            <Link href="/dashboard/foodtruck/inventory" style={{ display: "flex", alignItems: "center", gap: "8px", padding: "10px 14px", backgroundColor: "rgba(239,68,68,0.1)", border: "1px solid rgba(239,68,68,0.3)", borderRadius: "8px", color: "#ef4444", textDecoration: "none", fontSize: "13px", fontWeight: "500" }}>
              <AlertTriangle size={14} />
              {stats.lowInventoryCount} item{stats.lowInventoryCount !== 1 ? "s" : ""} low on stock
              <ChevronRight size={14} />
            </Link>
          )}
          {stats.expiringPermits > 0 && (
            <Link href="/dashboard/foodtruck/locations" style={{ display: "flex", alignItems: "center", gap: "8px", padding: "10px 14px", backgroundColor: "rgba(245,158,11,0.1)", border: "1px solid rgba(245,158,11,0.3)", borderRadius: "8px", color: "#f59e0b", textDecoration: "none", fontSize: "13px", fontWeight: "500" }}>
              <AlertTriangle size={14} />
              {stats.expiringPermits} permit{stats.expiringPermits !== 1 ? "s" : ""} expiring soon
              <ChevronRight size={14} />
            </Link>
          )}
        </div>
      )}

      {/* Active Location Banner */}
      {stats.activeLocation && (
        <div style={{ display: "flex", alignItems: "center", gap: "10px", padding: "14px 16px", backgroundColor: "rgba(255,107,53,0.08)", border: "1px solid rgba(255,107,53,0.2)", borderRadius: "10px" }}>
          <div style={{ width: "8px", height: "8px", borderRadius: "50%", backgroundColor: "#22c55e", boxShadow: "0 0 6px #22c55e", flexShrink: 0 }} />
          <MapPin size={15} style={{ color: "#FF6B35" }} />
          <span style={{ color: "#ccc", fontSize: "14px" }}>
            Currently serving at <strong style={{ color: "#fff" }}>{stats.activeLocation}</strong>
          </span>
        </div>
      )}

      {/* Stats Grid */}
      <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(200px, 1fr))", gap: "16px" }}>
        {/* Today's Revenue */}
        <div style={{ backgroundColor: "#0d0d0d", border: "1px solid #1a1a1a", borderRadius: "12px", padding: "20px" }}>
          <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", marginBottom: "12px" }}>
            <span style={{ fontSize: "13px", color: "#666", fontWeight: "500" }}>Today's Revenue</span>
            <div style={{ width: "36px", height: "36px", borderRadius: "8px", backgroundColor: "rgba(255,107,53,0.1)", display: "flex", alignItems: "center", justifyContent: "center" }}>
              <DollarSign size={16} style={{ color: "#FF6B35" }} />
            </div>
          </div>
          <div style={{ fontSize: "28px", fontWeight: "700", color: "#fff", marginBottom: "6px" }}>
            {formatCurrency(stats.todayRevenue)}
          </div>
          <div style={{ display: "flex", alignItems: "center", gap: "4px", fontSize: "12px" }}>
            {revenueChange >= 0 ? (
              <ArrowUpRight size={14} style={{ color: "#22c55e" }} />
            ) : (
              <ArrowDownRight size={14} style={{ color: "#ef4444" }} />
            )}
            <span style={{ color: revenueChange >= 0 ? "#22c55e" : "#ef4444" }}>
              {Math.abs(revenueChange).toFixed(1)}% vs yesterday
            </span>
          </div>
        </div>

        {/* Today's Orders */}
        <div style={{ backgroundColor: "#0d0d0d", border: "1px solid #1a1a1a", borderRadius: "12px", padding: "20px" }}>
          <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", marginBottom: "12px" }}>
            <span style={{ fontSize: "13px", color: "#666", fontWeight: "500" }}>Orders Today</span>
            <div style={{ width: "36px", height: "36px", borderRadius: "8px", backgroundColor: "rgba(59,130,246,0.1)", display: "flex", alignItems: "center", justifyContent: "center" }}>
              <ShoppingBag size={16} style={{ color: "#3b82f6" }} />
            </div>
          </div>
          <div style={{ fontSize: "28px", fontWeight: "700", color: "#fff", marginBottom: "6px" }}>
            {stats.todayOrders}
          </div>
          <div style={{ fontSize: "12px", color: "#666" }}>
            {stats.pendingOrders} in queue
          </div>
        </div>

        {/* Customers */}
        <div style={{ backgroundColor: "#0d0d0d", border: "1px solid #1a1a1a", borderRadius: "12px", padding: "20px" }}>
          <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", marginBottom: "12px" }}>
            <span style={{ fontSize: "13px", color: "#666", fontWeight: "500" }}>Customers Today</span>
            <div style={{ width: "36px", height: "36px", borderRadius: "8px", backgroundColor: "rgba(139,92,246,0.1)", display: "flex", alignItems: "center", justifyContent: "center" }}>
              <Users size={16} style={{ color: "#8b5cf6" }} />
            </div>
          </div>
          <div style={{ fontSize: "28px", fontWeight: "700", color: "#fff", marginBottom: "6px" }}>
            {stats.todayCustomers}
          </div>
          <div style={{ fontSize: "12px", color: "#666" }}>
            unique today
          </div>
        </div>

        {/* Month Revenue */}
        <div style={{ backgroundColor: "#0d0d0d", border: "1px solid #1a1a1a", borderRadius: "12px", padding: "20px" }}>
          <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", marginBottom: "12px" }}>
            <span style={{ fontSize: "13px", color: "#666", fontWeight: "500" }}>Month Revenue</span>
            <div style={{ width: "36px", height: "36px", borderRadius: "8px", backgroundColor: "rgba(34,197,94,0.1)", display: "flex", alignItems: "center", justifyContent: "center" }}>
              <TrendingUp size={16} style={{ color: "#22c55e" }} />
            </div>
          </div>
          <div style={{ fontSize: "28px", fontWeight: "700", color: "#fff", marginBottom: "6px" }}>
            {formatCurrency(stats.monthRevenue)}
          </div>
          <div style={{ fontSize: "12px", color: "#666" }}>
            {new Date().toLocaleDateString("en-US", { month: "long" })}
          </div>
        </div>
      </div>

      {/* Quick Actions + Activity */}
      <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(300px, 1fr))", gap: "20px" }}>
        {/* Quick Actions */}
        <div style={{ backgroundColor: "#0d0d0d", border: "1px solid #1a1a1a", borderRadius: "12px", padding: "20px" }}>
          <h2 style={{ fontSize: "15px", fontWeight: "600", color: "#fff", margin: "0 0 16px" }}>Quick Actions</h2>
          <div style={{ display: "flex", flexDirection: "column", gap: "8px" }}>
            {[
              { href: "/dashboard/foodtruck/active-orders", icon: ClipboardList, label: "View Active Queue", color: "#FF6B35", bg: "rgba(255,107,53,0.1)" },
              { href: "/dashboard/foodtruck/inventory", icon: Package, label: "Check Inventory", color: "#3b82f6", bg: "rgba(59,130,246,0.1)" },
              { href: "/dashboard/foodtruck/menu", icon: ShoppingBag, label: "Update Menu", color: "#8b5cf6", bg: "rgba(139,92,246,0.1)" },
              { href: "/dashboard/foodtruck/customers", icon: Users, label: "View Customers", color: "#22c55e", bg: "rgba(34,197,94,0.1)" },
              { href: "/dashboard/foodtruck/locations", icon: MapPin, label: "Manage Locations", color: "#f59e0b", bg: "rgba(245,158,11,0.1)" },
            ].map((action) => {
              const Icon = action.icon;
              return (
                <Link
                  key={action.href}
                  href={action.href}
                  style={{ display: "flex", alignItems: "center", gap: "12px", padding: "12px 14px", backgroundColor: "#111", border: "1px solid #1a1a1a", borderRadius: "8px", textDecoration: "none", color: "#ccc", fontSize: "14px", fontWeight: "500", transition: "all 0.15s" }}
                >
                  <div style={{ width: "32px", height: "32px", borderRadius: "8px", backgroundColor: action.bg, display: "flex", alignItems: "center", justifyContent: "center", flexShrink: 0 }}>
                    <Icon size={15} style={{ color: action.color }} />
                  </div>
                  {action.label}
                  <ChevronRight size={14} style={{ marginLeft: "auto", color: "#444" }} />
                </Link>
              );
            })}
          </div>
        </div>

        {/* Recent Activity */}
        <div style={{ backgroundColor: "#0d0d0d", border: "1px solid #1a1a1a", borderRadius: "12px", padding: "20px" }}>
          <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", marginBottom: "16px" }}>
            <h2 style={{ fontSize: "15px", fontWeight: "600", color: "#fff", margin: 0 }}>Recent Activity</h2>
            <Link href="/dashboard/foodtruck/active-orders" style={{ fontSize: "12px", color: "#FF6B35", textDecoration: "none" }}>View all</Link>
          </div>

          {activity.length === 0 ? (
            <div style={{ textAlign: "center", padding: "40px 20px" }}>
              <Clock size={32} style={{ color: "#333", margin: "0 auto 12px" }} />
              <p style={{ color: "#555", fontSize: "14px", margin: 0 }}>No activity today yet</p>
              <p style={{ color: "#444", fontSize: "12px", margin: "4px 0 0" }}>Orders will appear here as they come in</p>
            </div>
          ) : (
            <div style={{ display: "flex", flexDirection: "column", gap: "2px" }}>
              {activity.map((item) => {
                const statusColors: Record<string, string> = {
                  completed: "#22c55e",
                  pending: "#f59e0b",
                  preparing: "#FF6B35",
                  cancelled: "#ef4444",
                  ready: "#3b82f6",
                };
                return (
                  <div key={item.id} style={{ display: "flex", alignItems: "center", gap: "12px", padding: "10px 12px", borderRadius: "8px", backgroundColor: "#111" }}>
                    <div style={{ width: "8px", height: "8px", borderRadius: "50%", backgroundColor: statusColors[item.status || ""] || "#666", flexShrink: 0 }} />
                    <div style={{ flex: 1, minWidth: 0 }}>
                      <p style={{ fontSize: "13px", color: "#ccc", margin: 0, whiteSpace: "nowrap", overflow: "hidden", textOverflow: "ellipsis" }}>{item.message}</p>
                      <p style={{ fontSize: "11px", color: "#555", margin: "2px 0 0" }}>{item.time}</p>
                    </div>
                    {item.amount !== undefined && item.amount > 0 && (
                      <span style={{ fontSize: "13px", fontWeight: "600", color: "#fff", flexShrink: 0 }}>{formatCurrency(item.amount)}</span>
                    )}
                  </div>
                );
              })}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}