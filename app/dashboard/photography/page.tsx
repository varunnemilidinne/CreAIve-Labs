"use client";

import { useState, useEffect } from "react";
import { supabase } from "@/lib/supabase";
import {
  DollarSign,
  Calendar,
  Clock,
  UserPlus,
  Plus,
  Camera,
  FileText,
  TrendingUp,
  CheckCircle,
  AlertCircle,
  Loader2,
} from "lucide-react";

interface Stats {
  revenueToday: number;
  appointmentsToday: number;
  pendingCount: number;
  newCustomersThisMonth: number;
}

interface Activity {
  id: string;
  type: "booking" | "invoice" | "customer";
  title: string;
  subtitle: string;
  amount?: number;
  status?: string;
  created_at: string;
}

function formatMoney(n: number) {
  return new Intl.NumberFormat("en-US", { style: "currency", currency: "USD" }).format(n);
}

function formatDate(d: string) {
  return new Date(d).toLocaleDateString("en-US", { weekday: "short", month: "short", day: "numeric" });
}

function formatTime(d: string) {
  return new Date(d).toLocaleTimeString("en-US", { hour: "numeric", minute: "2-digit" });
}

const statusColor: Record<string, string> = {
  scheduled: "#6366f1",
  completed: "#22c55e",
  cancelled: "#ef4444",
  pending: "#f59e0b",
  paid: "#22c55e",
  overdue: "#ef4444",
  draft: "#888",
  sent: "#3b82f6",
};

export default function PhotographyDashboard() {
  const [stats, setStats] = useState<Stats>({ revenueToday: 0, appointmentsToday: 0, pendingCount: 0, newCustomersThisMonth: 0 });
  const [activity, setActivity] = useState<Activity[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");

  useEffect(() => {
    loadDashboard();
  }, []);

  async function loadDashboard() {
    try {
      setLoading(true);
      const { data: { user } } = await supabase.auth.getUser();
      if (!user) return;

      const today = new Date().toISOString().split("T")[0];
      const monthStart = new Date(new Date().getFullYear(), new Date().getMonth(), 1).toISOString().split("T")[0];

      const [apptRes, pendingRes, custRes, invoiceRes] = await Promise.all([
        supabase.from("photography_appointments").select("*").eq("user_id", user.id).eq("scheduled_date", today),
        supabase.from("photography_appointments").select("*").eq("user_id", user.id).eq("status", "scheduled"),
        supabase.from("photography_customers").select("*").gte("created_at", monthStart),
        supabase.from("photography_invoices").select("*").eq("user_id", user.id).eq("status", "paid").gte("created_at", today),
      ]);

      const todayRevenue = (invoiceRes.data || []).reduce((sum: number, inv: any) => sum + (inv.total || 0), 0);

      setStats({
        revenueToday: todayRevenue,
        appointmentsToday: apptRes.data?.length || 0,
        pendingCount: pendingRes.data?.length || 0,
        newCustomersThisMonth: custRes.data?.length || 0,
      });

      // Build activity feed
      const appts = (apptRes.data || []).slice(0, 3).map((a: any) => ({
        id: a.id,
        type: "booking" as const,
        title: a.customer_name,
        subtitle: `${a.service_type || "Photography"} — ${a.scheduled_date}`,
        amount: a.price,
        status: a.status,
        created_at: a.created_at,
      }));

      const invoices = (invoiceRes.data || []).slice(0, 2).map((inv: any) => ({
        id: inv.id,
        type: "invoice" as const,
        title: `Invoice #${inv.invoice_number || inv.id.slice(0, 8)}`,
        subtitle: inv.customer_name || "Customer",
        amount: inv.total,
        status: inv.status,
        created_at: inv.created_at,
      }));

      const combined = [...appts, ...invoices].sort(
        (a, b) => new Date(b.created_at).getTime() - new Date(a.created_at).getTime()
      ).slice(0, 5);

      setActivity(combined);
    } catch (e: any) {
      setError(e.message || "Failed to load dashboard");
    } finally {
      setLoading(false);
    }
  }

  const statCards = [
    { label: "Revenue Today", value: formatMoney(stats.revenueToday), icon: DollarSign, color: "#22c55e", bg: "rgba(34,197,94,0.1)" },
    { label: "Today's Jobs", value: stats.appointmentsToday, icon: Camera, color: "#6366f1", bg: "rgba(99,102,241,0.1)" },
    { label: "Pending", value: stats.pendingCount, icon: Clock, color: "#f59e0b", bg: "rgba(245,158,11,0.1)" },
    { label: "New Clients (Month)", value: stats.newCustomersThisMonth, icon: UserPlus, color: "#3b82f6", bg: "rgba(59,130,246,0.1)" },
  ];

  if (loading) {
    return (
      <div style={{ display: "flex", alignItems: "center", justifyContent: "center", minHeight: "60vh", flexDirection: "column", gap: 16 }}>
        <Loader2 size={40} color="#6366f1" style={{ animation: "spin 1s linear infinite" }} />
        <span style={{ color: "#888" }}>Loading dashboard...</span>
        <style>{`@keyframes spin { from { transform: rotate(0deg); } to { transform: rotate(360deg); } }`}</style>
      </div>
    );
  }

  return (
    <div style={{ padding: "32px 28px", maxWidth: 1100, margin: "0 auto" }}>
      {error && (
        <div style={{ backgroundColor: "rgba(239,68,68,0.1)", border: "1px solid rgba(239,68,68,0.3)", borderRadius: 10, padding: "12px 16px", marginBottom: 24, color: "#ef4444", display: "flex", alignItems: "center", gap: 8 }}>
          <AlertCircle size={18} />
          {error}
        </div>
      )}

      {/* Header */}
      <div style={{ marginBottom: 32 }}>
        <h1 style={{ fontSize: 26, fontWeight: 700, color: "#fff", margin: 0 }}>Good {getGreeting()} </h1>
        <p style={{ color: "#888", marginTop: 4, fontSize: 14 }}>
          {new Date().toLocaleDateString("en-US", { weekday: "long", year: "numeric", month: "long", day: "numeric" })}
        </p>
      </div>

      {/* Stat Cards */}
      <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(200px, 1fr))", gap: 16, marginBottom: 32 }}>
        {statCards.map((card) => {
          const Icon = card.icon;
          return (
            <div key={card.label} style={{ backgroundColor: "#0d0d0d", border: "1px solid #1a1a1a", borderRadius: 14, padding: "20px 22px" }}>
              <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", marginBottom: 12 }}>
                <span style={{ fontSize: 13, color: "#888" }}>{card.label}</span>
                <div style={{ width: 36, height: 36, borderRadius: 10, backgroundColor: card.bg, display: "flex", alignItems: "center", justifyContent: "center" }}>
                  <Icon size={18} color={card.color} />
                </div>
              </div>
              <div style={{ fontSize: 28, fontWeight: 700, color: "#fff" }}>{card.value}</div>
            </div>
          );
        })}
      </div>

      <div style={{ display: "grid", gridTemplateColumns: "1fr 300px", gap: 24 }}>
        {/* Activity Feed */}
        <div style={{ backgroundColor: "#0d0d0d", border: "1px solid #1a1a1a", borderRadius: 14, padding: 24 }}>
          <h2 style={{ fontSize: 16, fontWeight: 600, color: "#fff", margin: "0 0 20px 0" }}>Recent Activity</h2>
          {activity.length === 0 ? (
            <div style={{ textAlign: "center", padding: "40px 20px" }}>
              <Camera size={40} color="#333" style={{ marginBottom: 12 }} />
              <p style={{ color: "#555", fontSize: 14 }}>No recent activity yet.</p>
              <a href="/dashboard/photography/schedule" style={{ color: "#6366f1", fontSize: 13, textDecoration: "none" }}>Create your first booking →</a>
            </div>
          ) : (
            <div style={{ display: "flex", flexDirection: "column", gap: 12 }}>
              {activity.map((item) => (
                <div key={item.id} style={{ display: "flex", alignItems: "center", justifyContent: "space-between", padding: "12px 14px", backgroundColor: "#111", borderRadius: 10, border: "1px solid #1a1a1a" }}>
                  <div style={{ display: "flex", alignItems: "center", gap: 12 }}>
                    <div style={{ width: 36, height: 36, borderRadius: 10, backgroundColor: "rgba(99,102,241,0.1)", display: "flex", alignItems: "center", justifyContent: "center" }}>
                      {item.type === "booking" ? <Calendar size={17} color="#6366f1" /> : <FileText size={17} color="#6366f1" />}
                    </div>
                    <div>
                      <p style={{ margin: 0, fontSize: 14, fontWeight: 500, color: "#fff" }}>{item.title}</p>
                      <p style={{ margin: 0, fontSize: 12, color: "#666" }}>{item.subtitle}</p>
                    </div>
                  </div>
                  <div style={{ textAlign: "right" }}>
                    {item.amount != null && <p style={{ margin: 0, fontSize: 14, fontWeight: 600, color: "#fff" }}>{formatMoney(item.amount)}</p>}
                    {item.status && (
                      <span style={{ fontSize: 11, color: statusColor[item.status] || "#888", backgroundColor: `${statusColor[item.status]}20` || "#88820", padding: "2px 8px", borderRadius: 20, fontWeight: 500 }}>
                        {item.status}
                      </span>
                    )}
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>

        {/* Quick Actions */}
        <div style={{ display: "flex", flexDirection: "column", gap: 16 }}>
          <div style={{ backgroundColor: "#0d0d0d", border: "1px solid #1a1a1a", borderRadius: 14, padding: 24 }}>
            <h2 style={{ fontSize: 16, fontWeight: 600, color: "#fff", margin: "0 0 16px 0" }}>Quick Actions</h2>
            <div style={{ display: "flex", flexDirection: "column", gap: 10 }}>
              {[
                { label: "New Booking", href: "/dashboard/photography/schedule", icon: Calendar, color: "#6366f1" },
                { label: "New Invoice", href: "/dashboard/photography/invoices", icon: FileText, color: "#22c55e" },
                { label: "Add Client", href: "/dashboard/photography/customers", icon: UserPlus, color: "#3b82f6" },
              ].map((action) => {
                const Icon = action.icon;
                return (
                  <a
                    key={action.label}
                    href={action.href}
                    style={{
                      display: "flex",
                      alignItems: "center",
                      gap: 10,
                      padding: "12px 14px",
                      borderRadius: 10,
                      backgroundColor: `${action.color}15`,
                      border: `1px solid ${action.color}30`,
                      textDecoration: "none",
                      color: "#fff",
                      fontSize: 14,
                      fontWeight: 500,
                      transition: "all 0.15s",
                    }}
                    onMouseEnter={(e) => { (e.currentTarget as HTMLElement).style.backgroundColor = `${action.color}25`; }}
                    onMouseLeave={(e) => { (e.currentTarget as HTMLElement).style.backgroundColor = `${action.color}15`; }}
                  >
                    <Icon size={17} color={action.color} />
                    {action.label}
                  </a>
                );
              })}
            </div>
          </div>

          {/* Tips Card */}
          <div style={{ backgroundColor: "rgba(99,102,241,0.08)", border: "1px solid rgba(99,102,241,0.2)", borderRadius: 14, padding: 20 }}>
            <div style={{ display: "flex", alignItems: "center", gap: 8, marginBottom: 10 }}>
              <TrendingUp size={16} color="#6366f1" />
              <span style={{ fontSize: 13, fontWeight: 600, color: "#6366f1" }}>Pro Tip</span>
            </div>
            <p style={{ margin: 0, fontSize: 13, color: "#aaa", lineHeight: 1.6 }}>
              Mark bookings as "Completed" to automatically generate an invoice and send a review request to your client.
            </p>
          </div>
        </div>
      </div>
    </div>
  );
}

function getGreeting() {
  const h = new Date().getHours();
  if (h < 12) return "morning";
  if (h < 17) return "afternoon";
  return "evening";
}