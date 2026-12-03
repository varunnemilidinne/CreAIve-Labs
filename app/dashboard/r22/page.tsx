"use client";

import { useEffect, useState, useCallback } from "react";
import { useRouter } from "next/navigation";
import { supabase } from "@/lib/supabase";

const PIPELINE_STAGES = [
  "New Inquiry",
  "Intake Received",
  "Consultation Booked",
  "Proposal Sent",
  "Deposit / Payment Received",
  "Onboarding",
  "Active Program",
  "Progress Review Due",
  "Renewal Pending",
  "At Risk",
  "Paused",
  "Churned / Alumni",
];

const STAGE_COLORS: Record<string, string> = {
  "New Inquiry": "#3B82F6",
  "Intake Received": "#8B5CF6",
  "Consultation Booked": "#F59E0B",
  "Proposal Sent": "#EC4899",
  "Deposit / Payment Received": "#10B981",
  "Onboarding": "#06B6D4",
  "Active Program": "#16A34A",
  "Progress Review Due": "#F97316",
  "Renewal Pending": "#EAB308",
  "At Risk": "#EF4444",
  "Paused": "#6B7280",
  "Churned / Alumni": "#374151",
};

interface UrgentItem {
  id: string;
  title: string;
  description: string;
  count: number;
  severity: "red" | "yellow" | "green";
  action: string;
}

interface MetricCard {
  title: string;
  value: string | number;
  subtitle: string;
  trend?: string;
  trendUp?: boolean;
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

export default function R22Dashboard() {
  const router = useRouter();
  const [tenantId, setTenantId] = useState<string>("");
  const [brandName, setBrandName] = useState("");
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const [urgentItems, setUrgentItems] = useState<UrgentItem[]>([]);
  const [pipelineCounts, setPipelineCounts] = useState<Record<string, number>>({});
  const [metrics, setMetrics] = useState<MetricCard[]>([]);
  const [appointments, setAppointments] = useState<Appointment[]>([]);
  const [activity, setActivity] = useState<ActivityItem[]>([]);

  const getGreeting = () => {
    const hour = new Date().getHours();
    if (hour < 12) return "Good morning";
    if (hour < 17) return "Good afternoon";
    return "Good evening";
  };

  const todayFormatted = new Date().toLocaleDateString("en-US", {
    weekday: "long",
    year: "numeric",
    month: "long",
    day: "numeric",
  });

  const fetchDashboardData = useCallback(async (tid: string) => {
    try {
      const now = new Date();
      const todayStart = new Date(now.getFullYear(), now.getMonth(), now.getDate()).toISOString();
      const todayEnd = new Date(now.getFullYear(), now.getMonth(), now.getDate(), 23, 59, 59).toISOString();
      const twoWeeksAgo = new Date(now.getTime() - 14 * 24 * 60 * 60 * 1000).toISOString();
      const weekEnd = new Date(now.getTime() + 7 * 24 * 60 * 60 * 1000).toISOString();
      const yesterdayStart = new Date(now.getTime() - 24 * 60 * 60 * 1000);
      yesterdayStart.setHours(0, 0, 0, 0);
      const yesterday = yesterdayStart.toISOString();

      // Overnight intake forms (last 12 hours, no session)
      const { count: newIntakesCount } = await supabase
        .from("customers")
        .select("*", { count: "exact", head: true })
        .eq("tenant_id", tid)
        .eq("status", "Intake Received")
        .gte("created_at", new Date(now.getTime() - 12 * 60 * 60 * 1000).toISOString());

      // Clients with sessions today but no waiver
      const { count: noWaiverCount } = await supabase
        .from("appointments")
        .select("*", { count: "exact", head: true })
        .eq("tenant_id", tid)
        .gte("scheduled_at", todayStart)
        .lte("scheduled_at", todayEnd)
        .eq("waiver_on_file", false);

      // Missed yesterday, no reschedule
      const { count: missedCount } = await supabase
        .from("appointments")
        .select("*", { count: "exact", head: true })
        .eq("tenant_id", tid)
        .eq("status", "Missed")
        .gte("scheduled_at", yesterday)
        .lt("scheduled_at", todayStart);

      // Overdue check-ins (no activity 14+ days)
      const { count: overdueCheckIns } = await supabase
        .from("customers")
        .select("*", { count: "exact", head: true })
        .eq("tenant_id", tid)
        .in("status", ["Active Program", "Onboarding"])
        .lt("last_checkin_at", twoWeeksAgo);

      // Renewals due this week
      const { count: renewalsDue } = await supabase
        .from("customers")
        .select("*", { count: "exact", head: true })
        .eq("tenant_id", tid)
        .eq("status", "Renewal Pending")
        .lte("renewal_due_at", weekEnd);

      const urgents: UrgentItem[] = [
        {
          id: "1",
          title: "New Intake Forms",
          description: "Client intake forms submitted overnight — no session booked yet",
          count: newIntakesCount || 0,
          severity: (newIntakesCount || 0) > 0 ? "yellow" : "green",
          action: "Review Intakes",
        },
        {
          id: "2",
          title: "Sessions Today — No Waiver",
          description: "Clients have sessions today with no health screening waiver on file",
          count: noWaiverCount || 0,
          severity: (noWaiverCount || 0) > 0 ? "red" : "green",
          action: "Resolve Waivers",
        },
        {
          id: "3",
          title: "Missed Session — Churn Risk",
          description: "Client missed yesterday's session with no rescheduled date",
          count: missedCount || 0,
          severity: (missedCount || 0) > 0 ? "red" : "green",
          action: "Follow Up Now",
        },
        {
          id: "4",
          title: "Overdue Progress Check-Ins",
          description: "Client progress check-ins overdue — last logged 14+ days ago",
          count: overdueCheckIns || 0,
          severity: (overdueCheckIns || 0) > 0 ? "yellow" : "green",
          action: "Log Check-Ins",
        },
        {
          id: "5",
          title: "Membership Renewals Due",
          description: "Monthly membership renewals due this week — payment not yet confirmed",
          count: renewalsDue || 0,
          severity: (renewalsDue || 0) > 0 ? "yellow" : "green",
          action: "Confirm Payments",
        },
      ];
      setUrgentItems(urgents);

      // Pipeline counts
      const counts: Record<string, number> = {};
      await Promise.all(
        PIPELINE_STAGES.map(async (stage) => {
          const { count } = await supabase
            .from("customers")
            .select("*", { count: "exact", head: true })
            .eq("tenant_id", tid)
            .eq("status", stage);
          counts[stage] = count || 0;
        })
      );
      setPipelineCounts(counts);

      // Sessions this week
      const { count: weekSessions } = await supabase
        .from("appointments")
        .select("*", { count: "exact", head: true })
        .eq("tenant_id", tid)
        .gte("scheduled_at", todayStart)
        .lte("scheduled_at", weekEnd);

      const { data: settingsData } = await supabase
        .from("tenant_settings")
        .select("dashboard_config")
        .eq("tenant_id", tid)
        .single();
      const capacity = settingsData?.dashboard_config?.weeklyCapacity || 40;

      // MRR: sum of active memberships
      const { data: mrrData } = await supabase
        .from("invoices")
        .select("total")
        .eq("tenant_id", tid)
        .eq("status", "Paid")
        .gte("paid_at", new Date(now.getFullYear(), now.getMonth(), 1).toISOString());
      const mrr = mrrData?.reduce((sum, inv) => sum + (inv.total || 0), 0) || 0;

      // Active clients
      const { count: activeClients } = await supabase
        .from("customers")
        .select("*", { count: "exact", head: true })
        .eq("tenant_id", tid)
        .eq("status", "Active Program");

      // Churned clients for retention
      const { count: churnedCount } = await supabase
        .from("customers")
        .select("*", { count: "exact", head: true })
        .eq("tenant_id", tid)
        .eq("status", "Churned / Alumni");

      const totalClients = (activeClients || 0) + (churnedCount || 0);
      const retentionRate =
        totalClients > 0 ? Math.round(((activeClients || 0) / totalClients) * 100) : 0;

      // Avg sessions per client per month
      const { count: monthSessions } = await supabase
        .from("appointments")
        .select("*", { count: "exact", head: true })
        .eq("tenant_id", tid)
        .gte("scheduled_at", new Date(now.getFullYear(), now.getMonth(), 1).toISOString())
        .eq("status", "Completed");

      const avgSessions =
        (activeClients || 0) > 0
          ? ((monthSessions || 0) / (activeClients || 1)).toFixed(1)
          : "0.0";

      setMetrics([
        {
          title: "Active Sessions This Week",
          value: `${weekSessions || 0} / ${capacity}`,
          subtitle: `${capacity - (weekSessions || 0)} empty slots to fill`,
          trend: weekSessions && weekSessions >= capacity * 0.8 ? "Near capacity" : "Below capacity",
          trendUp: weekSessions ? weekSessions >= capacity * 0.8 : false,
        },
        {
          title: "Monthly Recurring Revenue",
          value: `$${mrr.toLocaleString()}`,
          subtitle: "Total paid invoices this month",
          trend: mrr > 5000 ? "Strong month" : "Room to grow",
          trendUp: mrr > 5000,
        },
        {
          title: "Client Retention Rate",
          value: `${retentionRate}%`,
          subtitle: "Clients who renewed after first package",
          trend: retentionRate >= 80 ? "Excellent" : retentionRate >= 60 ? "Good" : "Needs attention",
          trendUp: retentionRate >= 70,
        },
        {
          title: "Avg Sessions / Client / Month",
          value: avgSessions,
          subtitle: "Below 3 = churn warning signal",
          trend: parseFloat(String(avgSessions)) >= 3 ? "Healthy" : "⚠ Churn risk",
          trendUp: parseFloat(String(avgSessions)) >= 3,
        },
      ]);

      // Today's appointments
      const { data: apptData, error: apptErr } = await supabase
        .from("appointments")
        .select("id, customer_name, service, scheduled_at, status, price")
        .eq("tenant_id", tid)
        .gte("scheduled_at", todayStart)
        .lte("scheduled_at", todayEnd)
        .order("scheduled_at", { ascending: true })
        .limit(10);

      if (apptErr) throw apptErr;
      setAppointments(apptData || []);

      // Recent activity
      const { data: actData } = await supabase
        .from("activity_log")
        .select("id, description, created_at, type")
        .eq("tenant_id", tid)
        .order("created_at", { ascending: false })
        .limit(8);
      setActivity(actData || []);
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : "Failed to load dashboard data");
    }
  }, []);

  useEffect(() => {
    const init = async () => {
      const { data: { user } } = await supabase.auth.getUser();
      if (!user) { router.push("/login"); return; }

      const { data: profile } = await supabase
        .from("profiles")
        .select("tenant_id")
        .eq("id", user.id)
        .single();

      if (!profile?.tenant_id) { router.push("/login"); return; }
      const tid = profile.tenant_id;
      setTenantId(tid);

      const { data: settings } = await supabase
        .from("tenant_settings")
        .select("dashboard_config")
        .eq("tenant_id", tid)
        .single();
      setBrandName(settings?.dashboard_config?.brandName || "R22");

      await fetchDashboardData(tid);
      setLoading(false);
    };
    init();
  }, [router, fetchDashboardData]);

  if (loading) {
    return (
      <div style={{ background: "#030303", minHeight: "100vh", display: "flex", alignItems: "center", justifyContent: "center" }}>
        <div style={{ textAlign: "center" }}>
          <div style={{ width: 48, height: 48, border: "3px solid #111", borderTop: "3px solid #16A34A", borderRadius: "50%", animation: "spin 1s linear infinite", margin: "0 auto 16px" }} />
          <p style={{ color: "#555", fontSize: 14 }}>Loading command center...</p>
        </div>
        <style>{`@keyframes spin { to { transform: rotate(360deg); } }`}</style>
      </div>
    );
  }

  if (error) {
    return (
      <div style={{ background: "#030303", minHeight: "100vh", display: "flex", alignItems: "center", justifyContent: "center" }}>
        <div style={{ textAlign: "center", padding: 40 }}>
          <div style={{ fontSize: 48, marginBottom: 16 }}>⚠️</div>
          <h2 style={{ color: "#EF4444", fontSize: 20, marginBottom: 8 }}>Dashboard Error</h2>
          <p style={{ color: "#555", marginBottom: 24 }}>{error}</p>
          <button
            onClick={() => { setError(null); setLoading(true); fetchDashboardData(tenantId).then(() => setLoading(false)); }}
            style={{ background: "#16A34A", color: "#fff", border: "none", borderRadius: 8, padding: "10px 24px", cursor: "pointer", fontSize: 14 }}
          >
            Retry
          </button>
        </div>
      </div>
    );
  }

  return (
    <div style={{ background: "#030303", minHeight: "100vh", color: "#fff", fontFamily: "system-ui, -apple-system, sans-serif" }}>
      {/* Header */}
      <div style={{ borderBottom: "1px solid #111", padding: "24px 32px", display: "flex", justifyContent: "space-between", alignItems: "flex-start" }}>
        <div>
          <h1 style={{ fontSize: 26, fontWeight: 700, margin: 0, color: "#fff" }}>
            {getGreeting()}, {brandName} 👋
          </h1>
          <p style={{ color: "#555", fontSize: 14, margin: "4px 0 0" }}>{todayFormatted}</p>
          <div style={{ marginTop: 12, background: "#0a0a0a", border: "1px solid #111", borderRadius: 10, padding: "12px 16px", maxWidth: 680 }}>
            <p style={{ color: "#9CA3AF", fontSize: 13, margin: 0, lineHeight: 1.6 }}>
              <span style={{ color: "#16A34A", fontWeight: 600 }}>Morning question: </span>
              Who is coming in today, are they cleared to train, and which clients haven't shown up in 2+ weeks?
            </p>
          </div>
        </div>
        <div style={{ display: "flex", gap: 10, flexWrap: "wrap", justifyContent: "flex-end" }}>
          {[
            { label: "+ New Job", href: "/dashboard/r22/schedule" },
            { label: "+ New Customer", href: "/dashboard/r22/customers" },
            { label: "View Pipeline", href: "/dashboard/r22/customers" },
            { label: "View Invoices", href: "/dashboard/r22/invoices" },
          ].map((a) => (
            <button
              key={a.label}
              onClick={() => router.push(a.href)}
              style={{
                background: a.label.startsWith("+") ? "#16A34A" : "#0a0a0a",
                color: "#fff",
                border: `1px solid ${a.label.startsWith("+") ? "#16A34A" : "#111"}`,
                borderRadius: 8,
                padding: "9px 16px",
                cursor: "pointer",
                fontSize: 13,
                fontWeight: 500,
                whiteSpace: "nowrap",
              }}
            >
              {a.label}
            </button>
          ))}
        </div>
      </div>

      <div style={{ padding: "28px 32px" }}>
        {/* Urgent Attention Section */}
        <h2 style={{ fontSize: 15, fontWeight: 600, color: "#555", textTransform: "uppercase", letterSpacing: "0.08em", margin: "0 0 14px" }}>
          Urgent Attention
        </h2>
        <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fill, minmax(280px, 1fr))", gap: 12, marginBottom: 32 }}>
          {urgentItems.map((item) => {
            const borderColor = item.severity === "red" ? "#EF4444" : item.severity === "yellow" ? "#F59E0B" : "#16A34A";
            const bgColor = item.severity === "red" ? "rgba(239,68,68,0.06)" : item.severity === "yellow" ? "rgba(245,158,11,0.06)" : "rgba(22,163,74,0.06)";
            return (
              <div key={item.id} style={{ background: "#0a0a0a", border: `1px solid ${borderColor}`, borderRadius: 12, padding: 18, position: "relative" }}>
                <div style={{ display: "flex", justifyContent: "space-between", alignItems: "flex-start", marginBottom: 8 }}>
                  <div style={{ background: bgColor, border: `1px solid ${borderColor}`, borderRadius: 6, padding: "3px 10px" }}>
                    <span style={{ color: borderColor, fontSize: 13, fontWeight: 700 }}>{item.count}</span>
                  </div>
                  <div style={{ width: 8, height: 8, borderRadius: "50%", background: borderColor, marginTop: 4 }} />
                </div>
                <h3 style={{ fontSize: 14, fontWeight: 600, color: "#fff", margin: "0 0 4px" }}>{item.title}</h3>
                <p style={{ fontSize: 12, color: "#555", margin: "0 0 14px", lineHeight: 1.5 }}>{item.description}</p>
                <button
                  style={{ background: "transparent", border: `1px solid ${borderColor}`, color: borderColor, borderRadius: 6, padding: "5px 12px", fontSize: 12, cursor: "pointer", fontWeight: 500 }}
                >
                  {item.action}
                </button>
              </div>
            );
          })}
        </div>

        {/* Key Metrics */}
        <h2 style={{ fontSize: 15, fontWeight: 600, color: "#555", textTransform: "uppercase", letterSpacing: "0.08em", margin: "0 0 14px" }}>
          Key Metrics
        </h2>
        <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fill, minmax(240px, 1fr))", gap: 12, marginBottom: 32 }}>
          {metrics.map((m, i) => (
            <div key={i} style={{ background: "#0a0a0a", border: "1px solid #111", borderRadius: 12, padding: 20 }}>
              <p style={{ fontSize: 12, color: "#555", margin: "0 0 10px", textTransform: "uppercase", letterSpacing: "0.06em" }}>{m.title}</p>
              <p style={{ fontSize: 28, fontWeight: 700, color: "#fff", margin: "0 0 6px" }}>{m.value}</p>
              <p style={{ fontSize: 12, color: "#555", margin: "0 0 10px" }}>{m.subtitle}</p>
              <span style={{ fontSize: 11, color: m.trendUp ? "#16A34A" : "#EF4444", background: m.trendUp ? "rgba(22,163,74,0.1)" : "rgba(239,68,68,0.1)", padding: "2px 8px", borderRadius: 99 }}>
                {m.trend}
              </span>
            </div>
          ))}
        </div>

        {/* Pipeline */}
        <h2 style={{ fontSize: 15, fontWeight: 600, color: "#555", textTransform: "uppercase", letterSpacing: "0.08em", margin: "0 0 14px" }}>
          Pipeline Overview
        </h2>
        <div style={{ background: "#0a0a0a", border: "1px solid #111", borderRadius: 12, padding: 20, marginBottom: 32, overflowX: "auto" }}>
          <div style={{ display: "flex", gap: 10, minWidth: "max-content" }}>
            {PIPELINE_STAGES.map((stage) => (
              <div key={stage} style={{ background: "#030303", border: `1px solid #111`, borderRadius: 10, padding: "14px 16px", minWidth: 130, textAlign: "center" }}>
                <div style={{ width: 8, height: 8, borderRadius: "50%", background: STAGE_COLORS[stage], margin: "0 auto 8px" }} />
                <p style={{ fontSize: 20, fontWeight: 700, color: "#fff", margin: "0 0 4px" }}>{pipelineCounts[stage] ?? 0}</p>
                <p style={{ fontSize: 11, color: "#555", margin: 0, lineHeight: 1.4 }}>{stage}</p>
              </div>
            ))}
          </div>
        </div>

        {/* Today's Appointments + Activity */}
        <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 24 }}>
          {/* Today's Appointments */}
          <div>
            <h2 style={{ fontSize: 15, fontWeight: 600, color: "#555", textTransform: "uppercase", letterSpacing: "0.08em", margin: "0 0 14px" }}>
              Today's Appointments
            </h2>
            <div style={{ background: "#0a0a0a", border: "1px solid #111", borderRadius: 12, overflow: "hidden" }}>
              {appointments.length === 0 ? (
                <div style={{ padding: 40, textAlign: "center" }}>
                  <div style={{ fontSize: 36, marginBottom: 10 }}>📅</div>
                  <p style={{ color: "#555", fontSize: 14, marginBottom: 12 }}>No appointments scheduled today</p>
                  <button
                    onClick={() => router.push("/dashboard/r22/schedule")}
                    style={{ background: "#16A34A", color: "#fff", border: "none", borderRadius: 8, padding: "8px 18px", cursor: "pointer", fontSize: 13 }}
                  >
                    Schedule a Session
                  </button>
                </div>
              ) : (
                appointments.map((appt, i) => (
                  <div
                    key={appt.id}
                    style={{
                      padding: "14px 18px",
                      borderBottom: i < appointments.length - 1 ? "1px solid #111" : "none",
                      display: "flex",
                      justifyContent: "space-between",
                      alignItems: "center",
                    }}
                  >
                    <div>
                      <p style={{ fontSize: 14, fontWeight: 600, color: "#fff", margin: "0 0 2px" }}>{appt.customer_name}</p>
                      <p style={{ fontSize: 12, color: "#555", margin: 0 }}>
                        {appt.service} · {new Date(appt.scheduled_at).toLocaleTimeString("en-US", { hour: "2-digit", minute: "2-digit" })}
                      </p>
                    </div>
                    <div style={{ textAlign: "right" }}>
                      <p style={{ fontSize: 14, fontWeight: 600, color: "#16A34A", margin: "0 0 4px" }}>${appt.price}</p>
                      <span style={{ fontSize: 10, color: STAGE_COLORS[appt.status] || "#555", background: `${STAGE_COLORS[appt.status] || "#555"}18`, padding: "2px 8px", borderRadius: 99 }}>
                        {appt.status}
                      </span>
                    </div>
                  </div>
                ))
              )}
            </div>
          </div>

          {/* Recent Activity */}
          <div>
            <h2 style={{ fontSize: 15, fontWeight: 600, color: "#555", textTransform: "uppercase", letterSpacing: "0.08em", margin: "0 0 14px" }}>
              Recent Activity
            </h2>
            <div style={{ background: "#0a0a0a", border: "1px solid #111", borderRadius: 12, overflow: "hidden" }}>
              {activity.length === 0 ? (
                <div style={{ padding: 40, textAlign: "center" }}>
                  <div style={{ fontSize: 36, marginBottom: 10 }}>📋</div>
                  <p style={{ color: "#555", fontSize: 14 }}>No recent activity yet</p>
                </div>
              ) : (
                activity.map((item, i) => (
                  <div
                    key={item.id}
                    style={{
                      padding: "13px 18px",
                      borderBottom: i < activity.length - 1 ? "1px solid #111" : "none",
                      display: "flex",
                      gap: 12,
                      alignItems: "flex-start",
                    }}
                  >
                    <div style={{ width: 8, height: 8, borderRadius: "50%", background: "#16A34A", marginTop: 5, flexShrink: 0 }} />
                    <div>
                      <p style={{ fontSize: 13, color: "#D1D5DB", margin: "0 0 2px" }}>{item.description}</p>
                      <p style={{ fontSize: 11, color: "#555", margin: 0 }}>
                        {new Date(item.created_at).toLocaleString("en-US", { month: "short", day: "numeric", hour: "2-digit", minute: "2-digit" })}
                      </p>
                    </div>
                  </div>
                ))
              )}
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}