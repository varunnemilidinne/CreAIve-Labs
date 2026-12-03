"use client";

import { useState, useEffect, useCallback } from "react";
import { useRouter } from "next/navigation";
import Link from "next/link";
import { supabase } from "@/lib/supabase";
import {
  DollarSign,
  ClipboardList,
  Users,
  AlertCircle,
  Plus,
  FileText,
  Calendar,
  Car,
  TrendingUp,
  Clock,
  CheckCircle,
  Wrench,
  RefreshCw,
} from "lucide-react";

const ACCENT = "#E74C3C";

function formatCurrency(amount: number) {
  return new Intl.NumberFormat("en-US", { style: "currency", currency: "USD" }).format(amount);
}

function formatDate(dateStr: string) {
  return new Date(dateStr).toLocaleDateString("en-US", { weekday: "short", month: "short", day: "numeric" });
}

interface DashboardStats {
  todayRevenue: number;
  activeJobs: number;
  newCustomers: number;
  pendingInvoices: number;
  pendingAmount: number;
  completedToday: number;
  scheduledToday: number;
}

interface ActivityItem {
  id: string;
  type: string;
  description: string;
  time: string;
  status?: string;
}

export default function AutoDashboard() {
  const router = useRouter();
  const [stats, setStats] = useState<DashboardStats | null>(null);
  const [activity, setActivity] = useState<ActivityItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");

  const loadDashboard = useCallback(async () => {
    setLoading(true);
    setError("");
    try {
      const { data: { user } } = await supabase.auth.getUser();
      if (!user) { router.push("/login"); return; }

      const today = new Date().toISOString().split("T")[0];
      const firstOfMonth = new Date(new Date().getFullYear(), new Date().getMonth(), 1).toISOString().split("T")[0];

      const [invoicesRes, workOrdersRes, customersRes, appointmentsRes] = await Promise.all([
        supabase.from("auto_invoices").select("*").eq("user_id", user.id),
        supabase.from("auto_work_orders").select("*").eq("user_id", user.id),
        supabase.from("auto_customers").select("*").eq("user_id", user.id),
        supabase.from("auto_appointments").select("*").eq("user_id", user.id).eq("scheduled_date", today),
      ]);

      const invoices = invoicesRes.data || [];
      const workOrders = workOrdersRes.data || [];
      const customers = customersRes.data || [];
      const todayAppts = appointmentsRes.data || [];

      const todayPaid = invoices.filter(i => i.paid_date === today);
      const todayRevenue = todayPaid.reduce((sum: number, i: any) => sum + (parseFloat(i.total) || 0), 0);

      const activeJobs = workOrders.filter(w => ["open", "in-progress", "waiting-parts"].includes(w.status)).length;

      const thisMonthCustomers = customers.filter(c => c.created_at && c.created_at.startsWith(firstOfMonth.substring(0, 7)));

      const pendingInvoices = invoices.filter(i => ["sent", "overdue"].includes(i.status));
      const pendingAmount = pendingInvoices.reduce((sum: number, i: any) => sum + (parseFloat(i.balance_due) || 0), 0);

      const completedToday = workOrders.filter(w => w.completion_date === today && w.status === "completed").length;

      setStats({
        todayRevenue,
        activeJobs,
        newCustomers: thisMonthCustomers.length,
        pendingInvoices: pendingInvoices.length,
        pendingAmount,
        completedToday,
        scheduledToday: todayAppts.length,
      });

      // Build activity feed from recent records
      const activityItems: ActivityItem[] = [];

      const recentWorkOrders = workOrders
        .sort((a: any, b: any) => new Date(b.created_at).getTime() - new Date(a.created_at).getTime())
        .slice(0, 3);
      recentWorkOrders.forEach((wo: any) => {
        activityItems.push({
          id: wo.id,
          type: "work_order",
          description: `Work order ${wo.order_number || "#" + wo.id.slice(0, 6)} — ${wo.status}`,
          time: wo.created_at,
          status: wo.status,
        });
      });

      const recentInvoices = invoices
        .sort((a: any, b: any) => new Date(b.created_at).getTime() - new Date(a.created_at).getTime())
        .slice(0, 3);
      recentInvoices.forEach((inv: any) => {
        activityItems.push({
          id: inv.id,
          type: "invoice",
          description: `Invoice ${inv.invoice_number || "#" + inv.id.slice(0, 6)} — ${formatCurrency(inv.total || 0)} — ${inv.status}`,
          time: inv.created_at,
          status: inv.status,
        });
      });

      const recentCustomers = customers
        .sort((a: any, b: any) => new Date(b.created_at).getTime() - new Date(a.created_at).getTime())
        .slice(0, 2);
      recentCustomers.forEach((c: any) => {
        activityItems.push({
          id: c.id,
          type: "customer",
          description: `New customer: ${c.name}`,
          time: c.created_at,
        });
      });

      activityItems.sort((a, b) => new Date(b.time).getTime() - new Date(a.time).getTime());
      setActivity(activityItems.slice(0, 5));
    } catch (err: any) {
      setError("Failed to load dashboard data. Please refresh.");
    } finally {
      setLoading(false);
    }
  }, [router]);

  useEffect(() => {
    loadDashboard();
  }, [loadDashboard]);

  if (loading) {
    return (
      <div style={{ display: "flex", alignItems: "center", justifyContent: "center", minHeight: 400 }}>
        <RefreshCw size={24} color={ACCENT} style={{ animation: "spin 1s linear infinite" }} />
        <style>{`@keyframes spin { to { transform: rotate(360deg); } }`}</style>
      </div>
    );
  }

  if (error) {
    return (
      <div style={{ textAlign: "center", padding: 60 }}>
        <AlertCircle size={40} color={ACCENT} style={{ marginBottom: 16 }} />
        <p style={{ color: "#ccc", marginBottom: 16 }}>{error}</p>
        <button onClick={loadDashboard} style={{ padding: "10px 24px", background: ACCENT, border: "none", borderRadius: 8, color: "#fff", cursor: "pointer", fontSize: 14 }}>
          Try Again
        </button>
      </div>
    );
  }

  const statCards = [
    { label: "Today's Revenue", value: formatCurrency(stats?.todayRevenue || 0), icon: DollarSign, color: "#27ae60", sub: `${stats?.completedToday || 0} jobs completed` },
    { label: "Active Jobs", value: stats?.activeJobs || 0, icon: Wrench, color: "#3498db", sub: `${stats?.scheduledToday || 0} scheduled today` },
    { label: "New Customers", value: stats?.newCustomers || 0, icon: Users, color: "#9b59b6", sub: "This month" },
    { label: "Outstanding Balance", value: formatCurrency(stats?.pendingAmount || 0), icon: AlertCircle, color: ACCENT, sub: `${stats?.pendingInvoices || 0} open invoices` },
  ];

  const activityIcon = (type: string) => {
    switch (type) {
      case "work_order": return <Wrench size={14} />;
      case "invoice": return <FileText size={14} />;
      case "customer": return <Users size={14} />;
      default: return <Clock size={14} />;
    }
  };

  const statusColor = (status?: string) => {
    switch (status) {
      case "completed": case "paid": return "#27ae60";
      case "in-progress": case "sent": return "#3498db";
      case "overdue": return ACCENT;
      case "open": return "#f39c12";
      default: return "#888";
    }
  };

  return (
    <div>
      {/* Page Header */}
      <div style={{ marginBottom: 28, display: "flex", alignItems: "center", justifyContent: "space-between", flexWrap: "wrap", gap: 12 }}>
        <div>
          <h1 style={{ fontSize: 24, fontWeight: 700, margin: 0 }}>Dashboard</h1>
          <p style={{ color: "#666", fontSize: 14, margin: "4px 0 0" }}>
            {new Date().toLocaleDateString("en-US", { weekday: "long", month: "long", day: "numeric", year: "numeric" })}
          </p>
        </div>
        <button
          onClick={loadDashboard}
          style={{ display: "flex", alignItems: "center", gap: 8, padding: "8px 16px", background: "#1a1a1a", border: "1px solid #2a2a2a", borderRadius: 8, color: "#ccc", cursor: "pointer", fontSize: 13 }}
        >
          <RefreshCw size={14} /> Refresh
        </button>
      </div>

      {/* Stat Cards */}
      <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(220px, 1fr))", gap: 16, marginBottom: 28 }}>
        {statCards.map((card) => {
          const Icon = card.icon;
          return (
            <div key={card.label} style={{ background: "#0d0d0d", border: "1px solid #1a1a1a", borderRadius: 12, padding: 20 }}>
              <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", marginBottom: 12 }}>
                <span style={{ fontSize: 13, color: "#888" }}>{card.label}</span>
                <div style={{ width: 36, height: 36, borderRadius: 8, background: card.color + "22", display: "flex", alignItems: "center", justifyContent: "center" }}>
                  <Icon size={18} color={card.color} />
                </div>
              </div>
              <div style={{ fontSize: 28, fontWeight: 700, marginBottom: 4 }}>{card.value}</div>
              <div style={{ fontSize: 12, color: "#555" }}>{card.sub}</div>
            </div>
          );
        })}
      </div>

      {/* Content Grid */}
      <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 20 }}>
        {/* Recent Activity */}
        <div style={{ background: "#0d0d0d", border: "1px solid #1a1a1a", borderRadius: 12, padding: 20 }}>
          <h2 style={{ fontSize: 16, fontWeight: 600, marginBottom: 16, margin: "0 0 16px" }}>Recent Activity</h2>
          {activity.length === 0 ? (
            <div style={{ textAlign: "center", padding: "32px 0", color: "#555" }}>
              <Clock size={32} style={{ marginBottom: 8, opacity: 0.5 }} />
              <p style={{ margin: 0, fontSize: 14 }}>No recent activity</p>
            </div>
          ) : (
            <div style={{ display: "flex", flexDirection: "column", gap: 12 }}>
              {activity.map((item) => (
                <div key={item.id} style={{ display: "flex", alignItems: "flex-start", gap: 12 }}>
                  <div style={{
                    width: 28, height: 28, borderRadius: 6, background: "#1a1a1a",
                    display: "flex", alignItems: "center", justifyContent: "center", flexShrink: 0,
                    color: statusColor(item.status),
                  }}>
                    {activityIcon(item.type)}
                  </div>
                  <div style={{ flex: 1, minWidth: 0 }}>
                    <p style={{ margin: 0, fontSize: 13, color: "#ddd", whiteSpace: "nowrap", overflow: "hidden", textOverflow: "ellipsis" }}>
                      {item.description}
                    </p>
                    <p style={{ margin: "2px 0 0", fontSize: 11, color: "#555" }}>
                      {new Date(item.time).toLocaleString("en-US", { month: "short", day: "numeric", hour: "numeric", minute: "2-digit" })}
                    </p>
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>

        {/* Quick Actions */}
        <div style={{ background: "#0d0d0d", border: "1px solid #1a1a1a", borderRadius: 12, padding: 20 }}>
          <h2 style={{ fontSize: 16, fontWeight: 600, margin: "0 0 16px" }}>Quick Actions</h2>
          <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 10 }}>
            {[
              { label: "New Appointment", icon: Calendar, href: "/dashboard/auto/schedule" },
              { label: "New Work Order", icon: ClipboardList, href: "/dashboard/auto/work-orders" },
              { label: "New Invoice", icon: FileText, href: "/dashboard/auto/invoices" },
              { label: "Add Customer", icon: Users, href: "/dashboard/auto/customers" },
              { label: "Add Vehicle", icon: Car, href: "/dashboard/auto/vehicles" },
              { label: "View Reports", icon: TrendingUp, href: "/dashboard/auto/reports" },
            ].map((action) => {
              const Icon = action.icon;
              return (
                <Link
                  key={action.label}
                  href={action.href}
                  style={{
                    display: "flex", alignItems: "center", gap: 10,
                    padding: "12px 14px", background: "#1a1a1a", borderRadius: 8,
                    textDecoration: "none", color: "#ddd", fontSize: 13, fontWeight: 500,
                    border: "1px solid #222", transition: "all 0.15s",
                  }}
                  onMouseEnter={(e) => { (e.currentTarget as HTMLElement).style.borderColor = ACCENT; (e.currentTarget as HTMLElement).style.color = "#fff"; }}
                  onMouseLeave={(e) => { (e.currentTarget as HTMLElement).style.borderColor = "#222"; (e.currentTarget as HTMLElement).style.color = "#ddd"; }}
                >
                  <Icon size={16} color={ACCENT} />
                  {action.label}
                </Link>
              );
            })}
          </div>
        </div>

        {/* Today's Jobs Status */}
        <div style={{ background: "#0d0d0d", border: "1px solid #1a1a1a", borderRadius: 12, padding: 20, gridColumn: "1 / -1" }}>
          <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", marginBottom: 16 }}>
            <h2 style={{ fontSize: 16, fontWeight: 600, margin: 0 }}>Shop Status</h2>
            <Link href="/dashboard/auto/work-orders" style={{ fontSize: 13, color: ACCENT, textDecoration: "none" }}>View All</Link>
          </div>
          <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(140px, 1fr))", gap: 12 }}>
            {[
              { label: "Scheduled Today", value: stats?.scheduledToday || 0, icon: Calendar, color: "#3498db" },
              { label: "Active Jobs", value: stats?.activeJobs || 0, icon: Wrench, color: "#f39c12" },
              { label: "Completed Today", value: stats?.completedToday || 0, icon: CheckCircle, color: "#27ae60" },
              { label: "Open Invoices", value: stats?.pendingInvoices || 0, icon: FileText, color: ACCENT },
            ].map((item) => {
              const Icon = item.icon;
              return (
                <div key={item.label} style={{ background: "#1a1a1a", borderRadius: 8, padding: "14px", textAlign: "center" }}>
                  <Icon size={20} color={item.color} style={{ marginBottom: 6 }} />
                  <div style={{ fontSize: 24, fontWeight: 700, marginBottom: 2 }}>{item.value}</div>
                  <div style={{ fontSize: 11, color: "#666" }}>{item.label}</div>
                </div>
              );
            })}
          </div>
        </div>
      </div>
    </div>
  );
}