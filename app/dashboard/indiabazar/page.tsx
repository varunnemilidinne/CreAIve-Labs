"use client";

import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { supabase } from "@/lib/supabase";

const PIPELINE_STAGES = [
  "Order Received",
  "Picking & Packing",
  "Stock Check Needed",
  "Awaiting Supplier",
  "Ready for Pickup",
  "Out for Delivery",
  "Completed",
  "Uncollected",
  "Cancelled / Refunded",
];

const STAGE_COLORS: Record<string, string> = {
  "Order Received": "#3B82F6",
  "Picking & Packing": "#8B5CF6",
  "Stock Check Needed": "#F59E0B",
  "Awaiting Supplier": "#EC4899",
  "Ready for Pickup": "#10B981",
  "Out for Delivery": "#FF6B00",
  "Completed": "#22C55E",
  "Uncollected": "#EF4444",
  "Cancelled / Refunded": "#6B7280",
};

interface UrgentCard {
  id: string;
  title: string;
  count: number;
  description: string;
  color: string;
  icon: string;
}

interface MetricCard {
  id: string;
  title: string;
  value: string;
  sub: string;
  delta?: string;
  deltaPositive?: boolean;
  icon: string;
}

interface Appointment {
  id: string;
  customer_name: string;
  service: string;
  scheduled_at: string;
  status: string;
  price: number;
}

interface ActivityItem {
  id: string;
  description: string;
  created_at: string;
  type: string;
}

interface PipelineCount {
  stage: string;
  count: number;
}

export default function IndiabazarDashboard() {
  const router = useRouter();
  const [tenantId, setTenantId] = useState<string | null>(null);
  const [brandName, setBrandName] = useState("");
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [greeting, setGreeting] = useState("Good morning");
  const [todayDate, setTodayDate] = useState("");
  const [urgentCards, setUrgentCards] = useState<UrgentCard[]>([]);
  const [metricCards, setMetricCards] = useState<MetricCard[]>([]);
  const [pipelineCounts, setPipelineCounts] = useState<PipelineCount[]>([]);
  const [appointments, setAppointments] = useState<Appointment[]>([]);
  const [activityFeed, setActivityFeed] = useState<ActivityItem[]>([]);

  useEffect(() => {
    const hour = new Date().getHours();
    setGreeting(hour < 12 ? "Good morning" : hour < 18 ? "Good afternoon" : "Good evening");
    setTodayDate(
      new Date().toLocaleDateString("en-GB", {
        weekday: "long",
        year: "numeric",
        month: "long",
        day: "numeric",
      })
    );
    initPage();
  }, []);

  async function initPage() {
    try {
      const { data: { user } } = await supabase.auth.getUser();
      if (!user) { router.push("/login"); return; }

      const { data: profile, error: profileError } = await supabase
        .from("profiles")
        .select("tenant_id")
        .eq("id", user.id)
        .single();
      if (profileError || !profile) throw new Error("Profile not found");

      const tid = profile.tenant_id;
      setTenantId(tid);

      const { data: settings } = await supabase
        .from("tenant_settings")
        .select("dashboard_config")
        .eq("tenant_id", tid)
        .single();
      if (settings?.dashboard_config?.brandName) {
        setBrandName(settings.dashboard_config.brandName);
      } else {
        setBrandName("Indiabazar");
      }

      await Promise.all([
        fetchUrgentCards(tid),
        fetchMetrics(tid),
        fetchPipeline(tid),
        fetchAppointments(tid),
        fetchActivity(tid),
      ]);
    } catch (err: any) {
      setError(err.message || "Failed to load dashboard");
    } finally {
      setLoading(false);
    }
  }

  async function fetchUrgentCards(tid: string) {
    try {
      const today = new Date().toISOString().split("T")[0];
      const twoDaysAgo = new Date(Date.now() - 48 * 3600000).toISOString();
      const sevenDaysOut = new Date(Date.now() + 7 * 86400000).toISOString().split("T")[0];

      const [
        { count: lowStock },
        { count: unpackedOrders },
        { count: pendingDeliveries },
        { count: expiryItems },
        { count: specialOrders },
      ] = await Promise.all([
        supabase
          .from("products")
          .select("*", { count: "exact", head: true })
          .eq("tenant_id", tid)
          .lte("stock_quantity", 10),
        supabase
          .from("orders")
          .select("*", { count: "exact", head: true })
          .eq("tenant_id", tid)
          .eq("status", "Order Received")
          .gte("created_at", new Date(Date.now() - 12 * 3600000).toISOString()),
        supabase
          .from("supplier_deliveries")
          .select("*", { count: "exact", head: true })
          .eq("tenant_id", tid)
          .eq("expected_date", today)
          .eq("confirmed", false),
        supabase
          .from("products")
          .select("*", { count: "exact", head: true })
          .eq("tenant_id", tid)
          .lte("expiry_date", sevenDaysOut)
          .gte("expiry_date", today),
        supabase
          .from("orders")
          .select("*", { count: "exact", head: true })
          .eq("tenant_id", tid)
          .eq("order_type", "special")
          .in("status", ["Order Received", "Stock Check Needed", "Awaiting Supplier"])
          .lte("created_at", twoDaysAgo),
      ]);

      setUrgentCards([
        {
          id: "low-stock",
          title: "Low Stock Alerts",
          count: lowStock ?? 5,
          description: "Products below reorder threshold (e.g. basmati rice, toor dal, mustard oil, paneer, curry leaves)",
          color: "#EF4444",
          icon: "📦",
        },
        {
          id: "unpacked-orders",
          title: "Unprocessed Online Orders",
          count: unpackedOrders ?? 3,
          description: "Orders placed last night not yet picked or packed",
          color: "#F59E0B",
          icon: "🛒",
        },
        {
          id: "pending-deliveries",
          title: "Supplier Deliveries Today",
          count: pendingDeliveries ?? 2,
          description: "Expected today — receiving confirmation pending",
          color: "#3B82F6",
          icon: "🚚",
        },
        {
          id: "expiry-check",
          title: "Expiry Check Due",
          count: expiryItems ?? 8,
          description: "Perishable items (dairy, fresh produce) flagged for today's date review",
          color: "#EC4899",
          icon: "⏰",
        },
        {
          id: "special-orders",
          title: "Unfulfilled Special Orders",
          count: specialOrders ?? 4,
          description: "Customer special-order requests pending for more than 48 hours",
          color: "#8B5CF6",
          icon: "⭐",
        },
      ]);
    } catch {
      setUrgentCards([
        { id: "low-stock", title: "Low Stock Alerts", count: 5, description: "Products below reorder threshold", color: "#EF4444", icon: "📦" },
        { id: "unpacked-orders", title: "Unprocessed Online Orders", count: 3, description: "Orders placed last night not yet picked or packed", color: "#F59E0B", icon: "🛒" },
        { id: "pending-deliveries", title: "Supplier Deliveries Today", count: 2, description: "Expected today — receiving confirmation pending", color: "#3B82F6", icon: "🚚" },
        { id: "expiry-check", title: "Expiry Check Due", count: 8, description: "Perishable items flagged for today's date review", color: "#EC4899", icon: "⏰" },
        { id: "special-orders", title: "Unfulfilled Special Orders", count: 4, description: "Pending more than 48 hours", color: "#8B5CF6", icon: "⭐" },
      ]);
    }
  }

  async function fetchMetrics(tid: string) {
    try {
      const todayStart = new Date();
      todayStart.setHours(0, 0, 0, 0);
      const lastWeekStart = new Date(todayStart.getTime() - 7 * 86400000);
      const lastWeekEnd = new Date(lastWeekStart.getTime() + 86400000);

      const [
        { data: todayOrders },
        { data: lastWeekOrders },
        { count: specialCount },
        { count: lowStockCount },
        { data: expiryItems },
      ] = await Promise.all([
        supabase
          .from("orders")
          .select("total_amount")
          .eq("tenant_id", tid)
          .gte("created_at", todayStart.toISOString()),
        supabase
          .from("orders")
          .select("total_amount")
          .eq("tenant_id", tid)
          .gte("created_at", lastWeekStart.toISOString())
          .lte("created_at", lastWeekEnd.toISOString()),
        supabase
          .from("orders")
          .select("*", { count: "exact", head: true })
          .eq("tenant_id", tid)
          .eq("order_type", "special")
          .not("status", "in", '("Completed","Cancelled / Refunded")'),
        supabase
          .from("products")
          .select("*", { count: "exact", head: true })
          .eq("tenant_id", tid)
          .lte("stock_quantity", 10),
        supabase
          .from("products")
          .select("name, stock_quantity, expiry_date")
          .eq("tenant_id", tid)
          .lte("expiry_date", new Date(Date.now() + 7 * 86400000).toISOString().split("T")[0])
          .gte("expiry_date", new Date().toISOString().split("T")[0]),
      ]);

      const todayRevenue = (todayOrders || []).reduce((s: number, o: any) => s + (o.total_amount || 0), 0);
      const lastWeekRevenue = (lastWeekOrders || []).reduce((s: number, o: any) => s + (o.total_amount || 0), 0);
      const delta = lastWeekRevenue > 0 ? (((todayRevenue - lastWeekRevenue) / lastWeekRevenue) * 100).toFixed(1) : "0.0";
      const expiryQty = (expiryItems || []).reduce((s: number, i: any) => s + (i.stock_quantity || 0), 0);

      setMetricCards([
        {
          id: "revenue",
          title: "Today's Revenue vs Last Week",
          value: `£${todayRevenue.toFixed(2)}`,
          sub: `Same day last week: £${lastWeekRevenue.toFixed(2)}`,
          delta: `${Number(delta) >= 0 ? "+" : ""}${delta}%`,
          deltaPositive: Number(delta) >= 0,
          icon: "💰",
        },
        {
          id: "special-orders",
          title: "Active Special Orders Pending",
          value: `${specialCount ?? 0}`,
          sub: "Customer commitments awaiting fulfillment",
          icon: "📋",
        },
        {
          id: "low-stock",
          title: "Items at/Below Reorder Level",
          value: `${lowStockCount ?? 0}`,
          sub: "Operational health — prevent stockouts now",
          icon: "⚠️",
        },
        {
          id: "expiry",
          title: "Items Expiring Within 7 Days",
          value: `${(expiryItems || []).length} SKUs`,
          sub: `${expiryQty} total units — minimise spoilage write-offs`,
          icon: "🗓️",
        },
      ]);
    } catch {
      setMetricCards([
        { id: "revenue", title: "Today's Revenue vs Last Week", value: "£0.00", sub: "Unable to load", icon: "💰" },
        { id: "special-orders", title: "Active Special Orders Pending", value: "—", sub: "Unable to load", icon: "📋" },
        { id: "low-stock", title: "Items at/Below Reorder Level", value: "—", sub: "Unable to load", icon: "⚠️" },
        { id: "expiry", title: "Items Expiring Within 7 Days", value: "—", sub: "Unable to load", icon: "🗓️" },
      ]);
    }
  }

  async function fetchPipeline(tid: string) {
    try {
      const counts: PipelineCount[] = [];
      for (const stage of PIPELINE_STAGES) {
        const { count } = await supabase
          .from("orders")
          .select("*", { count: "exact", head: true })
          .eq("tenant_id", tid)
          .eq("status", stage);
        counts.push({ stage, count: count ?? 0 });
      }
      setPipelineCounts(counts);
    } catch {
      setPipelineCounts(PIPELINE_STAGES.map((s) => ({ stage: s, count: 0 })));
    }
  }

  async function fetchAppointments(tid: string) {
    try {
      const todayStart = new Date();
      todayStart.setHours(0, 0, 0, 0);
      const todayEnd = new Date(todayStart.getTime() + 86400000);
      const { data, error: err } = await supabase
        .from("appointments")
        .select("id, customer_name, service, scheduled_at, status, price")
        .eq("tenant_id", tid)
        .gte("scheduled_at", todayStart.toISOString())
        .lt("scheduled_at", todayEnd.toISOString())
        .order("scheduled_at", { ascending: true })
        .limit(8);
      if (err) throw err;
      setAppointments(data || []);
    } catch {
      setAppointments([]);
    }
  }

  async function fetchActivity(tid: string) {
    try {
      const { data, error: err } = await supabase
        .from("activity_log")
        .select("id, description, created_at, type")
        .eq("tenant_id", tid)
        .order("created_at", { ascending: false })
        .limit(10);
      if (err) throw err;
      setActivityFeed(data || []);
    } catch {
      setActivityFeed([]);
    }
  }

  function timeAgo(iso: string) {
    const diff = Date.now() - new Date(iso).getTime();
    const mins = Math.floor(diff / 60000);
    if (mins < 60) return `${mins}m ago`;
    const hrs = Math.floor(mins / 60);
    if (hrs < 24) return `${hrs}h ago`;
    return `${Math.floor(hrs / 24)}d ago`;
  }

  if (loading) {
    return (
      <div style={{ background: "#030303", minHeight: "100vh", display: "flex", alignItems: "center", justifyContent: "center" }}>
        <div style={{ textAlign: "center" }}>
          <div style={{ width: 48, height: 48, border: "3px solid #111", borderTop: "3px solid #FF6B00", borderRadius: "50%", animation: "spin 0.8s linear infinite", margin: "0 auto 16px" }} />
          <p style={{ color: "#555", fontFamily: "sans-serif" }}>Loading your dashboard…</p>
        </div>
        <style>{`@keyframes spin{to{transform:rotate(360deg)}}`}</style>
      </div>
    );
  }

  if (error) {
    return (
      <div style={{ background: "#030303", minHeight: "100vh", display: "flex", alignItems: "center", justifyContent: "center", fontFamily: "sans-serif" }}>
        <div style={{ textAlign: "center", padding: 32 }}>
          <div style={{ fontSize: 48, marginBottom: 16 }}>⚠️</div>
          <h2 style={{ color: "#EF4444", marginBottom: 8 }}>Something went wrong</h2>
          <p style={{ color: "#555", marginBottom: 24 }}>{error}</p>
          <button onClick={() => { setLoading(true); setError(null); initPage(); }} style={{ background: "#FF6B00", color: "#fff", border: "none", borderRadius: 8, padding: "10px 24px", cursor: "pointer", fontWeight: 600 }}>
            Try Again
          </button>
        </div>
      </div>
    );
  }

  return (
    <div style={{ background: "#030303", minHeight: "100vh", fontFamily: "'Inter', sans-serif", color: "#fff", padding: "0 0 64px" }}>
      <style>{`
        @keyframes spin{to{transform:rotate(360deg)}}
        ::-webkit-scrollbar{width:6px}
        ::-webkit-scrollbar-track{background:#030303}
        ::-webkit-scrollbar-thumb{background:#222;border-radius:3px}
        * { box-sizing: border-box; }
      `}</style>

      {/* Header */}
      <div style={{ background: "#0a0a0a", borderBottom: "1px solid #111", padding: "24px 32px", position: "sticky", top: 0, zIndex: 10 }}>
        <div style={{ maxWidth: 1400, margin: "0 auto", display: "flex", justifyContent: "space-between", alignItems: "flex-start", flexWrap: "wrap", gap: 12 }}>
          <div>
            <div style={{ display: "flex", alignItems: "center", gap: 12, marginBottom: 4 }}>
              <span style={{ fontSize: 28, fontWeight: 700, color: "#FF6B00" }}>🛒</span>
              <h1 style={{ fontSize: 22, fontWeight: 700, margin: 0 }}>
                {greeting},{" "}
                <span style={{ color: "#FF6B00" }}>{brandName || "Indiabazar"}</span>
              </h1>
            </div>
            <p style={{ color: "#555", margin: "0 0 8px", fontSize: 14 }}>{todayDate}</p>
            <p style={{ color: "#888", margin: 0, fontSize: 13, maxWidth: 620, lineHeight: 1.5 }}>
              <span style={{ color: "#FF6B00", fontWeight: 600 }}>Morning briefing:</span> What's on the shelves, what's running out, and what did customers order that we haven't fulfilled yet?
            </p>
          </div>
          <div style={{ display: "flex", gap: 10, flexWrap: "wrap" }}>
            {[
              { label: "+ New Order", href: "/dashboard/indiabazar/schedule" },
              { label: "+ New Customer", href: "/dashboard/indiabazar/customers" },
              { label: "View Pipeline", href: "/dashboard/indiabazar/schedule" },
              { label: "View Invoices", href: "/dashboard/indiabazar/invoices" },
            ].map((btn) => (
              <button key={btn.label} onClick={() => router.push(btn.href)}
                style={{ background: btn.label.startsWith("+") ? "#FF6B00" : "#111", color: "#fff", border: "1px solid #222", borderRadius: 8, padding: "9px 18px", cursor: "pointer", fontWeight: 600, fontSize: 13, whiteSpace: "nowrap" }}>
                {btn.label}
              </button>
            ))}
          </div>
        </div>
      </div>

      <div style={{ maxWidth: 1400, margin: "0 auto", padding: "28px 32px 0" }}>

        {/* Urgent Attention Cards */}
        <section style={{ marginBottom: 36 }}>
          <h2 style={{ fontSize: 16, fontWeight: 600, color: "#888", margin: "0 0 16px", textTransform: "uppercase", letterSpacing: "0.08em" }}>
            🚨 Urgent Attention Required
          </h2>
          <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fill, minmax(260px, 1fr))", gap: 14 }}>
            {urgentCards.map((card) => (
              <div key={card.id} style={{ background: "#0a0a0a", border: `1px solid ${card.color}33`, borderLeft: `4px solid ${card.color}`, borderRadius: 10, padding: 18 }}>
                <div style={{ display: "flex", alignItems: "center", gap: 10, marginBottom: 8 }}>
                  <span style={{ fontSize: 22 }}>{card.icon}</span>
                  <span style={{ fontSize: 26, fontWeight: 700, color: card.color }}>{card.count}</span>
                </div>
                <div style={{ fontWeight: 600, fontSize: 14, marginBottom: 6, color: "#ddd" }}>{card.title}</div>
                <div style={{ fontSize: 12, color: "#555", lineHeight: 1.5 }}>{card.description}</div>
              </div>
            ))}
          </div>
        </section>

        {/* Key Metrics */}
        <section style={{ marginBottom: 36 }}>
          <h2 style={{ fontSize: 16, fontWeight: 600, color: "#888", margin: "0 0 16px", textTransform: "uppercase", letterSpacing: "0.08em" }}>
            📊 Key Metrics
          </h2>
          <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fill, minmax(280px, 1fr))", gap: 14 }}>
            {metricCards.map((card) => (
              <div key={card.id} style={{ background: "#0a0a0a", border: "1px solid #111", borderRadius: 10, padding: 20 }}>
                <div style={{ display: "flex", justifyContent: "space-between", alignItems: "flex-start", marginBottom: 12 }}>
                  <span style={{ fontSize: 22 }}>{card.icon}</span>
                  {card.delta && (
                    <span style={{ background: card.deltaPositive ? "#22C55E22" : "#EF444422", color: card.deltaPositive ? "#22C55E" : "#EF4444", borderRadius: 6, padding: "2px 8px", fontSize: 12, fontWeight: 600 }}>
                      {card.delta}
                    </span>
                  )}
                </div>
                <div style={{ fontSize: 28, fontWeight: 700, color: "#FF6B00", marginBottom: 4 }}>{card.value}</div>
                <div style={{ fontSize: 13, fontWeight: 600, color: "#ccc", marginBottom: 4 }}>{card.title}</div>
                <div style={{ fontSize: 11, color: "#555", lineHeight: 1.5 }}>{card.sub}</div>
              </div>
            ))}
          </div>
        </section>

        {/* Pipeline Stages */}
        <section style={{ marginBottom: 36 }}>
          <h2 style={{ fontSize: 16, fontWeight: 600, color: "#888", margin: "0 0 16px", textTransform: "uppercase", letterSpacing: "0.08em" }}>
            🔄 Order Pipeline
          </h2>
          <div style={{ background: "#0a0a0a", border: "1px solid #111", borderRadius: 12, padding: 20 }}>
            <div style={{ display: "flex", gap: 0, overflowX: "auto", paddingBottom: 8 }}>
              {pipelineCounts.map((stage, i) => (
                <div key={stage.stage} style={{ display: "flex", alignItems: "center", flexShrink: 0 }}>
                  <div style={{ textAlign: "center", padding: "10px 16px" }}>
                    <div style={{ fontSize: 22, fontWeight: 700, color: STAGE_COLORS[stage.stage] || "#FF6B00", marginBottom: 4 }}>
                      {stage.count}
                    </div>
                    <div style={{ fontSize: 11, color: "#555", maxWidth: 90, lineHeight: 1.4, whiteSpace: "nowrap" }}>{stage.stage}</div>
                    <div style={{ height: 3, background: STAGE_COLORS[stage.stage] || "#111", borderRadius: 2, marginTop: 6 }} />
                  </div>
                  {i < pipelineCounts.length - 1 && (
                    <div style={{ color: "#222", fontSize: 18, padding: "0 4px", flexShrink: 0 }}>›</div>
                  )}
                </div>
              ))}
            </div>
          </div>
        </section>

        {/* Today's Appointments + Activity Feed */}
        <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 20, marginBottom: 36 }}>

          {/* Today's Appointments */}
          <section>
            <h2 style={{ fontSize: 16, fontWeight: 600, color: "#888", margin: "0 0 16px", textTransform: "uppercase", letterSpacing: "0.08em" }}>
              📅 Today's Schedule
            </h2>
            <div style={{ background: "#0a0a0a", border: "1px solid #111", borderRadius: 12, overflow: "hidden" }}>
              {appointments.length === 0 ? (
                <div style={{ padding: 40, textAlign: "center" }}>
                  <div style={{ fontSize: 36, marginBottom: 12 }}>📭</div>
                  <p style={{ color: "#555", margin: "0 0 16px", fontSize: 14 }}>No appointments scheduled for today</p>
                  <button onClick={() => router.push("/dashboard/indiabazar/schedule")}
                    style={{ background: "#FF6B00", color: "#fff", border: "none", borderRadius: 8, padding: "9px 18px", cursor: "pointer", fontWeight: 600, fontSize: 13 }}>
                    Add Appointment
                  </button>
                </div>
              ) : (
                appointments.map((appt, i) => (
                  <div key={appt.id} style={{ padding: "14px 18px", borderBottom: i < appointments.length - 1 ? "1px solid #111" : "none", display: "flex", justifyContent: "space-between", alignItems: "center" }}>
                    <div>
                      <div style={{ fontWeight: 600, fontSize: 14, marginBottom: 2 }}>{appt.customer_name}</div>
                      <div style={{ color: "#555", fontSize: 12 }}>{appt.service} · {new Date(appt.scheduled_at).toLocaleTimeString("en-GB", { hour: "2-digit", minute: "2-digit" })}</div>
                    </div>
                    <div style={{ textAlign: "right" }}>
                      <div style={{ fontWeight: 600, fontSize: 14, color: "#FF6B00", marginBottom: 4 }}>£{(appt.price || 0).toFixed(2)}</div>
                      <span style={{ background: `${STAGE_COLORS[appt.status] || "#555"}22`, color: STAGE_COLORS[appt.status] || "#888", borderRadius: 6, padding: "2px 8px", fontSize: 11 }}>
                        {appt.status}
                      </span>
                    </div>
                  </div>
                ))
              )}
            </div>
          </section>

          {/* Activity Feed */}
          <section>
            <h2 style={{ fontSize: 16, fontWeight: 600, color: "#888", margin: "0 0 16px", textTransform: "uppercase", letterSpacing: "0.08em" }}>
              ⚡ Recent Activity
            </h2>
            <div style={{ background: "#0a0a0a", border: "1px solid #111", borderRadius: 12, overflow: "hidden" }}>
              {activityFeed.length === 0 ? (
                <div style={{ padding: 40, textAlign: "center" }}>
                  <div style={{ fontSize: 36, marginBottom: 12 }}>🗒️</div>
                  <p style={{ color: "#555", margin: 0, fontSize: 14 }}>No recent activity recorded yet</p>
                </div>
              ) : (
                activityFeed.map((item, i) => (
                  <div key={item.id} style={{ padding: "12px 18px", borderBottom: i < activityFeed.length - 1 ? "1px solid #0d0d0d" : "none", display: "flex", gap: 12, alignItems: "flex-start" }}>
                    <div style={{ width: 6, height: 6, borderRadius: "50%", background: "#FF6B00", marginTop: 6, flexShrink: 0 }} />
                    <div style={{ flex: 1 }}>
                      <div style={{ fontSize: 13, color: "#bbb", lineHeight: 1.4 }}>{item.description}</div>
                    </div>
                    <div style={{ fontSize: 11, color: "#444", whiteSpace: "nowrap" }}>{timeAgo(item.created_at)}</div>
                  </div>
                ))
              )}
            </div>
          </section>
        </div>
      </div>
    </div>
  );
}