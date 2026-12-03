"use client";

import { useState, useEffect, useCallback } from "react";
import { useRouter } from "next/navigation";
import { supabase } from "@/lib/supabase";
import {
  BarChart2,
  DollarSign,
  ShoppingBag,
  TrendingUp,
  TrendingDown,
  Users,
  RefreshCw,
  Calendar,
} from "lucide-react";

interface DailyRevenue {
  date: string;
  revenue: number;
  orders: number;
}

interface TopItem {
  name: string;
  quantity: number;
  revenue: number;
}

const ACCENT = "#FF6B35";

function fmt(n: number) { return new Intl.NumberFormat("en-US", { style: "currency", currency: "USD" }).format(n); }

export default function PerformanceAnalyticsPage() {
  const router = useRouter();
  const [loading, setLoading] = useState(true);
  const [range, setRange] = useState<"7d" | "30d" | "90d">("30d");
  const [daily, setDaily] = useState<DailyRevenue[]>([]);
  const [topItems, setTopItems] = useState<TopItem[]>([]);
  const [stats, setStats] = useState({ totalRevenue: 0, totalOrders: 0, avgOrderValue: 0, uniqueCustomers: 0, revenueChange: 0, ordersChange: 0 });

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const { data: { user } } = await supabase.auth.getUser();
      if (!user) { router.replace("/login"); return; }

      const days = range === "7d" ? 7 : range === "30d" ? 30 : 90;
      const since = new Date(Date.now() - days * 86400000).toISOString().split("T")[0];
      const prevSince = new Date(Date.now() - days * 2 * 86400000).toISOString().split("T")[0];

      const [{ data: orders }, { data: prevOrders }] = await Promise.all([
        supabase.from("foodtruck_orders").select("id, total, status, customer_name, created_at, items").eq("user_id", user.id).in("status", ["completed"]).gte("created_at", since + "T00:00:00").order("created_at"),
        supabase.from("foodtruck_orders").select("id, total").eq("user_id", user.id).eq("status", "completed").gte("created_at", prevSince + "T00:00:00").lt("created_at", since + "T00:00:00"),
      ]);

      const allOrders = orders || [];
      const totalRevenue = allOrders.reduce((s, o) => s + (o.total || 0), 0);
      const totalOrders = allOrders.length;
      const avgOrderValue = totalOrders > 0 ? totalRevenue / totalOrders : 0;
      const uniqueCustomers = new Set(allOrders.map(o => o.customer_name).filter(Boolean)).size;

      const prevRevenue = (prevOrders || []).reduce((s, o) => s + (o.total || 0), 0);
      const prevOrderCount = (prevOrders || []).length;
      const revenueChange = prevRevenue > 0 ? ((totalRevenue - prevRevenue) / prevRevenue) * 100 : 0;
      const ordersChange = prevOrderCount > 0 ? ((totalOrders - prevOrderCount) / prevOrderCount) * 100 : 0;

      // Group by day
      const byDay: Record<string, { revenue: number; orders: number }> = {};
      for (let i = 0; i < days; i++) {
        const d = new Date(Date.now() - i * 86400000).toISOString().split("T")[0];
        byDay[d] = { revenue: 0, orders: 0 };
      }
      allOrders.forEach(o => {
        const d = o.created_at.split("T")[0];
        if (byDay[d]) { byDay[d].revenue += o.total || 0; byDay[d].orders++; }
      });
      const dailyArr = Object.entries(byDay).map(([date, v]) => ({ date, ...v })).sort((a, b) => a.date.localeCompare(b.date));
      setDaily(dailyArr);

      // Top items
      const itemCounts: Record<string, { quantity: number; revenue: number }> = {};
      allOrders.forEach(o => {
        const items: Array<{ name: string; qty: number; price: number }> = o.items || [];
        items.forEach(item => {
          if (!itemCounts[item.name]) itemCounts[item.name] = { quantity: 0, revenue: 0 };
          itemCounts[item.name].quantity += item.qty || 1;
          itemCounts[item.name].revenue += (item.price || 0) * (item.qty || 1);
        });
      });
      const topItemsArr = Object.entries(itemCounts).map(([name, v]) => ({ name, ...v })).sort((a, b) => b.revenue - a.revenue).slice(0, 8);
      setTopItems(topItemsArr);

      setStats({ totalRevenue, totalOrders, avgOrderValue, uniqueCustomers, revenueChange, ordersChange });
    } finally { setLoading(false); }
  }, [router, range]);

  useEffect(() => { load(); }, [load]);

  const maxRevenue = Math.max(...daily.map(d => d.revenue), 1);

  return (
    <div style={{ padding: "24px 20px", maxWidth: "1100px" }}>
      <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", marginBottom: "24px", flexWrap: "wrap", gap: "12px" }}>
        <div>
          <h1 style={{ color: "#fff", fontSize: "22px", fontWeight: 700, margin: 0 }}>Performance Analytics</h1>
          <p style={{ color: "#666", fontSize: "13px", margin: "4px 0 0" }}>Sales trends and insights</p>
        </div>
        <div style={{ display: "flex", gap: "4px", background: "#0d0d0d", border: "1px solid #1a1a1a", borderRadius: "10px", padding: "4px" }}>
          {(["7d", "30d", "90d"] as const).map(r => (
            <button key={r} onClick={() => setRange(r)}
              style={{ padding: "7px 14px", borderRadius: "7px", border: "none", cursor: "pointer", fontSize: "12px", fontWeight: range === r ? 600 : 400, background: range === r ? ACCENT : "transparent", color: range === r ? "#fff" : "#666" }}>
              {r === "7d" ? "7 Days" : r === "30d" ? "30 Days" : "90 Days"}
            </button>
          ))}
        </div>
      </div>

      {loading ? (
        <div style={{ textAlign: "center", padding: "80px", color: "#555" }}>
          <RefreshCw size={28} style={{ animation: "spin 1s linear infinite" }} />
          <style>{`@keyframes spin{from{transform:rotate(0deg)}to{transform:rotate(360deg)}}`}</style>
        </div>
      ) : (
        <>
          {/* Stat cards */}
          <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(200px, 1fr))", gap: "16px", marginBottom: "28px" }}>
            {[
              { label: "Total Revenue", value: fmt(stats.totalRevenue), icon: DollarSign, color: ACCENT, bg: `${ACCENT}18`, change: stats.revenueChange },
              { label: "Total Orders", value: stats.totalOrders.toString(), icon: ShoppingBag, color: "#3b82f6", bg: "rgba(59,130,246,0.12)", change: stats.ordersChange },
              { label: "Avg Order Value", value: fmt(stats.avgOrderValue), icon: BarChart2, color: "#8b5cf6", bg: "rgba(139,92,246,0.12)", change: null },
              { label: "Unique Customers", value: stats.uniqueCustomers.toString(), icon: Users, color: "#22c55e", bg: "rgba(34,197,94,0.12)", change: null },
            ].map(card => {
              const Icon = card.icon;
              return (
                <div key={card.label} style={{ background: "#0d0d0d", border: "1px solid #1a1a1a", borderRadius: "12px", padding: "20px" }}>
                  <div style={{ display: "flex", justifyContent: "space-between", alignItems: "flex-start", marginBottom: "12px" }}>
                    <span style={{ color: "#666", fontSize: "13px" }}>{card.label}</span>
                    <div style={{ width: "34px", height: "34px", borderRadius: "8px", background: card.bg, display: "flex", alignItems: "center", justifyContent: "center" }}>
                      <Icon size={16} style={{ color: card.color }} />
                    </div>
                  </div>
                  <div style={{ color: "#fff", fontSize: "26px", fontWeight: 700 }}>{card.value}</div>
                  {card.change !== null && (
                    <div style={{ display: "flex", alignItems: "center", gap: "4px", marginTop: "6px", fontSize: "12px", color: card.change >= 0 ? "#22c55e" : "#ef4444" }}>
                      {card.change >= 0 ? <TrendingUp size={12} /> : <TrendingDown size={12} />}
                      {Math.abs(card.change).toFixed(1)}% vs prior period
                    </div>
                  )}
                </div>
              );
            })}
          </div>

          {/* Revenue chart */}
          <div style={{ background: "#0d0d0d", border: "1px solid #1a1a1a", borderRadius: "12px", padding: "20px", marginBottom: "24px" }}>
            <h2 style={{ color: "#fff", fontSize: "15px", fontWeight: 600, margin: "0 0 20px" }}>Daily Revenue</h2>
            {daily.every(d => d.revenue === 0) ? (
              <div style={{ textAlign: "center", padding: "40px", color: "#555" }}>
                <Calendar size={32} style={{ marginBottom: "12px" }} />
                <p style={{ margin: 0 }}>No completed orders in this period</p>
              </div>
            ) : (
              <div style={{ display: "flex", alignItems: "flex-end", gap: "4px", height: "140px", overflowX: "auto" }}>
                {daily.slice(-Math.min(daily.length, 45)).map((d, i) => (
                  <div key={d.date} style={{ flex: "0 0 auto", display: "flex", flexDirection: "column", alignItems: "center", gap: "4px", minWidth: "20px" }} title={`${d.date}: ${fmt(d.revenue)} (${d.orders} orders)`}>
                    <div style={{ width: "100%", maxWidth: "28px", height: `${Math.max(4, (d.revenue / maxRevenue) * 120)}px`, background: d.revenue > 0 ? ACCENT : "#1a1a1a", borderRadius: "3px 3px 0 0", transition: "height 0.3s" }} />
                    {i % Math.ceil(daily.length / 10) === 0 && (
                      <span style={{ color: "#444", fontSize: "9px", transform: "rotate(-45deg)", whiteSpace: "nowrap" }}>
                        {new Date(d.date).toLocaleDateString("en-US", { month: "short", day: "numeric" })}
                      </span>
                    )}
                  </div>
                ))}
              </div>
            )}
          </div>

          {/* Top items */}
          {topItems.length > 0 && (
            <div style={{ background: "#0d0d0d", border: "1px solid #1a1a1a", borderRadius: "12px", padding: "20px" }}>
              <h2 style={{ color: "#fff", fontSize: "15px", fontWeight: 600, margin: "0 0 16px" }}>Top Menu Items</h2>
              <div style={{ display: "flex", flexDirection: "column", gap: "10px" }}>
                {topItems.map((item, i) => (
                  <div key={item.name} style={{ display: "flex", alignItems: "center", gap: "12px" }}>
                    <span style={{ color: "#555", fontSize: "12px", width: "18px", textAlign: "right", flexShrink: 0 }}>#{i + 1}</span>
                    <div style={{ flex: 1 }}>
                      <div style={{ display: "flex", justifyContent: "space-between", marginBottom: "4px" }}>
                        <span style={{ color: "#ccc", fontSize: "13px", fontWeight: 500 }}>{item.name}</span>
                        <span style={{ color: "#fff", fontSize: "13px", fontWeight: 600 }}>{fmt(item.revenue)}</span>
                      </div>
                      <div style={{ height: "4px", background: "#1a1a1a", borderRadius: "2px", overflow: "hidden" }}>
                        <div style={{ height: "100%", width: `${(item.revenue / topItems[0].revenue) * 100}%`, background: ACCENT, borderRadius: "2px" }} />
                      </div>
                      <span style={{ color: "#555", fontSize: "11px" }}>{item.quantity} sold</span>
                    </div>
                  </div>
                ))}
              </div>
            </div>
          )}
        </>
      )}
    </div>
  );
}
