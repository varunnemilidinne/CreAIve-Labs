"use client";

import { useEffect, useState, useCallback } from "react";
import { useRouter } from "next/navigation";
import { supabase } from "@/lib/supabase";

const PIPELINE_STAGES = [
  "New Inquiry",
  "Site Visit Needed",
  "Quote In Progress",
  "Quote Sent",
  "Deposit Pending",
  "Scheduled",
  "On Site",
  "Variation Approval",
  "Awaiting Sign-Off",
  "Invoice Sent",
  "Overdue Payment",
  "Complete",
];

const STATUS_COLORS: Record<string, string> = {
  "New Inquiry": "#6366f1",
  "Site Visit Needed": "#8b5cf6",
  "Quote In Progress": "#f59e0b",
  "Quote Sent": "#0EA5E9",
  "Deposit Pending": "#f97316",
  Scheduled: "#10b981",
  "On Site": "#22c55e",
  "Variation Approval": "#eab308",
  "Awaiting Sign-Off": "#14b8a6",
  "Invoice Sent": "#3b82f6",
  "Overdue Payment": "#ef4444",
  Complete: "#555",
};

export default function PlumbDashboard() {
  const router = useRouter();
  const [tenantId, setTenantId] = useState<string | null>(null);
  const [brandName, setBrandName] = useState("");
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  // Urgent attention
  const [emergencyCallouts, setEmergencyCallouts] = useState<any[]>([]);
  const [stalledQuotes, setStalledQuotes] = useState<any[]>([]);
  const [noDepositJobs, setNoDepositJobs] = useState<any[]>([]);
  const [stalledActiveJob, setStalledActiveJob] = useState<any[]>([]);
  const [unpaidCompletedJobs, setUnpaidCompletedJobs] = useState<any[]>([]);

  // Pipeline
  const [pipelineCounts, setPipelineCounts] = useState<Record<string, number>>({});

  // Metrics
  const [revenueThisWeek, setRevenueThisWeek] = useState(0);
  const [revenueLastWeek, setRevenueLastWeek] = useState(0);
  const [oldOpenQuotes, setOldOpenQuotes] = useState(0);
  const [outstandingInvoiceTotal, setOutstandingInvoiceTotal] = useState(0);
  const [avgDaysToPayment, setAvgDaysToPayment] = useState<number | null>(null);

  // Today's appointments
  const [todayAppointments, setTodayAppointments] = useState<any[]>([]);

  // Recent activity
  const [recentActivity, setRecentActivity] = useState<any[]>([]);

  const getGreeting = () => {
    const h = new Date().getHours();
    if (h < 12) return "Good morning";
    if (h < 17) return "Good afternoon";
    return "Good evening";
  };

  const formatDate = () =>
    new Date().toLocaleDateString("en-AU", {
      weekday: "long",
      year: "numeric",
      month: "long",
      day: "numeric",
    });

  const fetchAll = useCallback(async (tid: string) => {
    setLoading(true);
    setError(null);
    try {
      // Brand name
      const { data: settings } = await supabase
        .from("tenant_settings")
        .select("dashboard_config")
        .eq("tenant_id", tid)
        .single();
      if (settings?.dashboard_config?.brandName) {
        setBrandName(settings.dashboard_config.brandName);
      }

      const now = new Date();
      const todayStr = now.toISOString().split("T")[0];
      const threeDaysAgo = new Date(now.getTime() - 3 * 24 * 60 * 60 * 1000).toISOString();
      const fortyEightHoursAgo = new Date(now.getTime() - 48 * 60 * 60 * 1000).toISOString();
      const sevenDaysAgo = new Date(now.getTime() - 7 * 24 * 60 * 60 * 1000).toISOString();
      const lastWeekStart = new Date(now.getTime() - 14 * 24 * 60 * 60 * 1000).toISOString();
      const thisWeekStart = new Date(now.getTime() - 7 * 24 * 60 * 60 * 1000).toISOString();

      // 1. Emergency callouts with no technician
      const { data: ec } = await supabase
        .from("jobs")
        .select("id, title, created_at, customer_id")
        .eq("tenant_id", tid)
        .eq("job_type", "emergency")
        .is("technician_id", null)
        .order("created_at", { ascending: false });
      setEmergencyCallouts(ec || []);

      // 2. Quotes sent 3+ days ago no response
      const { data: sq } = await supabase
        .from("jobs")
        .select("id, title, created_at, customer_id, quote_sent_at")
        .eq("tenant_id", tid)
        .eq("status", "Quote Sent")
        .lt("quote_sent_at", threeDaysAgo)
        .order("quote_sent_at", { ascending: true });
      setStalledQuotes(sq || []);

      // 3. Jobs scheduled this week, deposit not collected
      const { data: nd } = await supabase
        .from("jobs")
        .select("id, title, scheduled_date, customer_id")
        .eq("tenant_id", tid)
        .eq("status", "Scheduled")
        .eq("deposit_collected", false)
        .gte("scheduled_date", todayStr)
        .order("scheduled_date", { ascending: true });
      setNoDepositJobs(nd || []);

      // 4. Active job no status update 48h
      const { data: saj } = await supabase
        .from("jobs")
        .select("id, title, updated_at, customer_id")
        .eq("tenant_id", tid)
        .eq("status", "On Site")
        .lt("updated_at", fortyEightHoursAgo)
        .order("updated_at", { ascending: true });
      setStalledActiveJob(saj || []);

      // 5. Completed jobs last week with unpaid invoices
      const { data: ucj } = await supabase
        .from("jobs")
        .select("id, title, completed_at, invoice_id")
        .eq("tenant_id", tid)
        .eq("status", "Complete")
        .gte("completed_at", sevenDaysAgo)
        .eq("invoice_paid", false)
        .order("completed_at", { ascending: false });
      setUnpaidCompletedJobs(ucj || []);

      // Pipeline counts
      const { data: allJobs } = await supabase
        .from("jobs")
        .select("status")
        .eq("tenant_id", tid);
      const counts: Record<string, number> = {};
      PIPELINE_STAGES.forEach((s) => (counts[s] = 0));
      (allJobs || []).forEach((j: any) => {
        if (counts[j.status] !== undefined) counts[j.status]++;
      });
      setPipelineCounts(counts);

      // Revenue this week
      const { data: twInvoices } = await supabase
        .from("invoices")
        .select("total_amount")
        .eq("tenant_id", tid)
        .eq("status", "paid")
        .gte("paid_at", thisWeekStart);
      setRevenueThisWeek(
        (twInvoices || []).reduce((s: number, i: any) => s + (i.total_amount || 0), 0)
      );

      // Revenue last week same period
      const { data: lwInvoices } = await supabase
        .from("invoices")
        .select("total_amount")
        .eq("tenant_id", tid)
        .eq("status", "paid")
        .gte("paid_at", lastWeekStart)
        .lt("paid_at", thisWeekStart);
      setRevenueLastWeek(
        (lwInvoices || []).reduce((s: number, i: any) => s + (i.total_amount || 0), 0)
      );

      // Old open quotes count
      const { count: oqCount } = await supabase
        .from("jobs")
        .select("id", { count: "exact", head: true })
        .eq("tenant_id", tid)
        .eq("status", "Quote Sent")
        .lt("quote_sent_at", fortyEightHoursAgo);
      setOldOpenQuotes(oqCount || 0);

      // Outstanding invoices total
      const { data: outInv } = await supabase
        .from("invoices")
        .select("total_amount")
        .eq("tenant_id", tid)
        .in("status", ["sent", "overdue"]);
      setOutstandingInvoiceTotal(
        (outInv || []).reduce((s: number, i: any) => s + (i.total_amount || 0), 0)
      );

      // Avg days to payment
      const { data: paidInv } = await supabase
        .from("invoices")
        .select("created_at, paid_at")
        .eq("tenant_id", tid)
        .eq("status", "paid")
        .not("paid_at", "is", null)
        .limit(50)
        .order("paid_at", { ascending: false });
      if (paidInv && paidInv.length > 0) {
        const avg =
          paidInv.reduce((sum: number, inv: any) => {
            const diff =
              (new Date(inv.paid_at).getTime() - new Date(inv.created_at).getTime()) /
              (1000 * 60 * 60 * 24);
            return sum + diff;
          }, 0) / paidInv.length;
        setAvgDaysToPayment(Math.round(avg));
      } else {
        setAvgDaysToPayment(null);
      }

      // Today's appointments
      const { data: appts } = await supabase
        .from("jobs")
        .select("id, title, scheduled_time, status, customer_id, customers(full_name)")
        .eq("tenant_id", tid)
        .eq("scheduled_date", todayStr)
        .order("scheduled_time", { ascending: true });
      setTodayAppointments(appts || []);

      // Recent activity
      const { data: activity } = await supabase
        .from("activity_log")
        .select("id, description, created_at, entity_type")
        .eq("tenant_id", tid)
        .order("created_at", { ascending: false })
        .limit(8);
      setRecentActivity(activity || []);
    } catch (err: any) {
      setError(err.message || "Failed to load dashboard data.");
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    supabase.auth.getUser().then(({ data }) => {
      if (!data?.user) {
        router.push("/login");
        return;
      }
      const tid = data.user.user_metadata?.tenant_id || data.user.id;
      setTenantId(tid);
      fetchAll(tid);
    });
  }, [router, fetchAll]);

  const urgentCards = [
    {
      id: 1,
      label: "Emergency callouts overnight — no technician assigned",
      count: emergencyCallouts.length,
      color: "#ef4444",
      bg: "rgba(239,68,68,0.08)",
      border: "rgba(239,68,68,0.3)",
      icon: "🚨",
      action: () => router.push("/dashboard/plumb/schedule"),
    },
    {
      id: 2,
      label: "Quotes sent 3+ days ago — no customer response",
      count: stalledQuotes.length,
      color: "#f97316",
      bg: "rgba(249,115,22,0.08)",
      border: "rgba(249,115,22,0.3)",
      icon: "📋",
      action: () => router.push("/dashboard/plumb/schedule"),
    },
    {
      id: 3,
      label: "Jobs scheduled this week — deposits not collected",
      count: noDepositJobs.length,
      color: "#eab308",
      bg: "rgba(234,179,8,0.08)",
      border: "rgba(234,179,8,0.3)",
      icon: "💳",
      action: () => router.push("/dashboard/plumb/invoices"),
    },
    {
      id: 4,
      label: "Active jobs with no status update in 48 hours",
      count: stalledActiveJob.length,
      color: "#f59e0b",
      bg: "rgba(245,158,11,0.08)",
      border: "rgba(245,158,11,0.3)",
      icon: "⏱️",
      action: () => router.push("/dashboard/plumb/schedule"),
    },
    {
      id: 5,
      label: "Completed jobs last week with unpaid invoices",
      count: unpaidCompletedJobs.length,
      color: "#ef4444",
      bg: "rgba(239,68,68,0.08)",
      border: "rgba(239,68,68,0.3)",
      icon: "💰",
      action: () => router.push("/dashboard/plumb/invoices"),
    },
  ];

  if (loading) {
    return (
      <div
        style={{
          minHeight: "100vh",
          background: "#030303",
          display: "flex",
          alignItems: "center",
          justifyContent: "center",
          flexDirection: "column",
          gap: 16,
        }}
      >
        <div
          style={{
            width: 48,
            height: 48,
            border: "3px solid #111",
            borderTop: "3px solid #0EA5E9",
            borderRadius: "50%",
            animation: "spin 0.8s linear infinite",
          }}
        />
        <style>{`@keyframes spin{to{transform:rotate(360deg)}}`}</style>
        <p style={{ color: "#555", fontSize: 14 }}>Loading command centre…</p>
      </div>
    );
  }

  if (error) {
    return (
      <div
        style={{
          minHeight: "100vh",
          background: "#030303",
          display: "flex",
          alignItems: "center",
          justifyContent: "center",
          flexDirection: "column",
          gap: 16,
        }}
      >
        <span style={{ fontSize: 48 }}>⚠️</span>
        <p style={{ color: "#ef4444", fontSize: 16, fontWeight: 600 }}>Something went wrong</p>
        <p style={{ color: "#555", fontSize: 13 }}>{error}</p>
        <button
          onClick={() => tenantId && fetchAll(tenantId)}
          style={{
            padding: "10px 24px",
            background: "#0EA5E9",
            color: "#fff",
            border: "none",
            borderRadius: 8,
            cursor: "pointer",
            fontSize: 14,
            fontWeight: 600,
          }}
        >
          Retry
        </button>
      </div>
    );
  }

  return (
    <div
      style={{
        minHeight: "100vh",
        background: "#030303",
        color: "#e5e5e5",
        fontFamily:
          "-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,sans-serif",
        padding: "32px 24px",
        maxWidth: 1400,
        margin: "0 auto",
      }}
    >
      {/* Header */}
      <div
        style={{
          display: "flex",
          justifyContent: "space-between",
          alignItems: "flex-start",
          marginBottom: 8,
          flexWrap: "wrap",
          gap: 12,
        }}
      >
        <div>
          <h1
            style={{
              fontSize: 28,
              fontWeight: 700,
              color: "#fff",
              margin: 0,
              letterSpacing: "-0.5px",
            }}
          >
            {getGreeting()}{brandName ? `, ${brandName}` : ""}
          </h1>
          <p style={{ color: "#555", fontSize: 14, marginTop: 4 }}>{formatDate()}</p>
        </div>
        <div style={{ display: "flex", gap: 10, flexWrap: "wrap" }}>
          {[
            { label: "+ New Job", path: "/dashboard/plumb/schedule" },
            { label: "+ New Customer", path: "/dashboard/plumb/customers" },
            { label: "View Pipeline", path: "/dashboard/plumb/schedule" },
            { label: "View Invoices", path: "/dashboard/plumb/invoices" },
          ].map((btn) => (
            <button
              key={btn.label}
              onClick={() => router.push(btn.path)}
              style={{
                padding: "9px 18px",
                background: btn.label.startsWith("+") ? "#0EA5E9" : "#0a0a0a",
                color: btn.label.startsWith("+") ? "#fff" : "#e5e5e5",
                border: `1px solid ${btn.label.startsWith("+") ? "#0EA5E9" : "#111"}`,
                borderRadius: 8,
                cursor: "pointer",
                fontSize: 13,
                fontWeight: 600,
                whiteSpace: "nowrap",
              }}
            >
              {btn.label}
            </button>
          ))}
        </div>
      </div>

      {/* Morning question */}
      <div
        style={{
          background: "#0a0a0a",
          border: "1px solid #111",
          borderRadius: 12,
          padding: "16px 20px",
          marginBottom: 32,
          borderLeft: "3px solid #0EA5E9",
        }}
      >
        <p style={{ color: "#0EA5E9", fontSize: 12, fontWeight: 600, margin: "0 0 4px" }}>
          MORNING BRIEFING
        </p>
        <p style={{ color: "#aaa", fontSize: 14, margin: 0, lineHeight: 1.6 }}>
          Which jobs are on the tools today, who's on each one, and are there any emergencies I
          haven't heard about yet?
        </p>
      </div>

      {/* Urgent Attention */}
      <h2 style={{ fontSize: 16, fontWeight: 700, color: "#fff", marginBottom: 14 }}>
        🔔 Urgent Attention
      </h2>
      <div
        style={{
          display: "grid",
          gridTemplateColumns: "repeat(auto-fill, minmax(260px, 1fr))",
          gap: 12,
          marginBottom: 36,
        }}
      >
        {urgentCards.map((card) => (
          <div
            key={card.id}
            onClick={card.action}
            style={{
              background: card.bg,
              border: `1px solid ${card.border}`,
              borderRadius: 12,
              padding: "16px 18px",
              cursor: "pointer",
              transition: "transform 0.15s",
            }}
            onMouseEnter={(e) => (e.currentTarget.style.transform = "translateY(-2px)")}
            onMouseLeave={(e) => (e.currentTarget.style.transform = "translateY(0)")}
          >
            <div style={{ display: "flex", alignItems: "center", gap: 10, marginBottom: 8 }}>
              <span style={{ fontSize: 22 }}>{card.icon}</span>
              <span
                style={{
                  fontSize: 32,
                  fontWeight: 800,
                  color: card.color,
                  lineHeight: 1,
                }}
              >
                {card.count}
              </span>
            </div>
            <p style={{ color: "#ccc", fontSize: 13, margin: 0, lineHeight: 1.5 }}>
              {card.label}
            </p>
            <p style={{ color: card.color, fontSize: 12, marginTop: 8, fontWeight: 600 }}>
              {card.count > 0 ? "Action required →" : "All clear ✓"}
            </p>
          </div>
        ))}
      </div>

      {/* Pipeline */}
      <h2 style={{ fontSize: 16, fontWeight: 700, color: "#fff", marginBottom: 14 }}>
        📊 Pipeline Overview
      </h2>
      <div
        style={{
          display: "grid",
          gridTemplateColumns: "repeat(auto-fill, minmax(130px, 1fr))",
          gap: 8,
          marginBottom: 36,
        }}
      >
        {PIPELINE_STAGES.map((stage) => (
          <div
            key={stage}
            style={{
              background: "#0a0a0a",
              border: `1px solid #111`,
              borderRadius: 10,
              padding: "12px 14px",
              borderTop: `3px solid ${STATUS_COLORS[stage]}`,
            }}
          >
            <p
              style={{
                color: STATUS_COLORS[stage],
                fontSize: 22,
                fontWeight: 800,
                margin: "0 0 4px",
              }}
            >
              {pipelineCounts[stage] ?? 0}
            </p>
            <p style={{ color: "#555", fontSize: 11, margin: 0, lineHeight: 1.3 }}>{stage}</p>
          </div>
        ))}
      </div>

      {/* Key Metrics */}
      <h2 style={{ fontSize: 16, fontWeight: 700, color: "#fff", marginBottom: 14 }}>
        📈 Key Metrics
      </h2>
      <div
        style={{
          display: "grid",
          gridTemplateColumns: "repeat(auto-fill, minmax(240px, 1fr))",
          gap: 14,
          marginBottom: 36,
        }}
      >
        {/* Revenue this week */}
        <div
          style={{
            background: "#0a0a0a",
            border: "1px solid #111",
            borderRadius: 12,
            padding: "20px",
          }}
        >
          <p style={{ color: "#555", fontSize: 12, marginBottom: 6, textTransform: "uppercase", letterSpacing: 1 }}>
            Revenue This Week
          </p>
          <p style={{ color: "#22c55e", fontSize: 30, fontWeight: 800, margin: "0 0 4px" }}>
            ${revenueThisWeek.toLocaleString("en-AU", { minimumFractionDigits: 2 })}
          </p>
          <p style={{ color: "#555", fontSize: 12, margin: 0 }}>
            vs ${revenueLastWeek.toLocaleString("en-AU", { minimumFractionDigits: 2 })} last week
            {revenueLastWeek > 0 && (
              <span
                style={{
                  marginLeft: 6,
                  color: revenueThisWeek >= revenueLastWeek ? "#22c55e" : "#ef4444",
                }}
              >
                {revenueThisWeek >= revenueLastWeek ? "▲" : "▼"}
                {Math.abs(
                  Math.round(((revenueThisWeek - revenueLastWeek) / revenueLastWeek) * 100)
                )}
                %
              </span>
            )}
          </p>
          <p style={{ color: "#444", fontSize: 11, marginTop: 8, lineHeight: 1.4 }}>
            The single number that tells you if the business is healthy right now.
          </p>
        </div>

        {/* Old open quotes */}
        <div
          style={{
            background: "#0a0a0a",
            border: "1px solid #111",
            borderRadius: 12,
            padding: "20px",
          }}
        >
          <p style={{ color: "#555", fontSize: 12, marginBottom: 6, textTransform: "uppercase", letterSpacing: 1 }}>
            Stalled Open Quotes (48h+)
          </p>
          <p style={{ color: oldOpenQuotes > 0 ? "#f97316" : "#22c55e", fontSize: 30, fontWeight: 800, margin: "0 0 4px" }}>
            {oldOpenQuotes}
          </p>
          <p style={{ color: "#555", fontSize: 12, margin: 0 }}>open quotes, no response</p>
          <p style={{ color: "#444", fontSize: 11, marginTop: 8, lineHeight: 1.4 }}>
            The pipeline leak indicator — money that's slipping away silently.
          </p>
        </div>

        {/* Outstanding invoices */}
        <div
          style={{
            background: "#0a0a0a",
            border: "1px solid #111",
            borderRadius: 12,
            padding: "20px",
          }}
        >
          <p style={{ color: "#555", fontSize: 12, marginBottom: 6, textTransform: "uppercase", letterSpacing: 1 }}>
            Outstanding Invoices
          </p>
          <p style={{ color: "#0EA5E9", fontSize: 30, fontWeight: 800, margin: "0 0 4px" }}>
            ${outstandingInvoiceTotal.toLocaleString("en-AU", { minimumFractionDigits: 2 })}
          </p>
          <p style={{ color: "#555", fontSize: 12, margin: 0 }}>earned but not yet collected</p>
          <p style={{ color: "#444", fontSize: 11, marginTop: 8, lineHeight: 1.4 }}>
            How much money has been earned but not yet landed in your account.
          </p>
        </div>

        {/* Avg days to payment */}
        <div
          style={{
            background: "#0a0a0a",
            border: "1px solid #111",
            borderRadius: 12,
            padding: "20px",
          }}
        >
          <p style={{ color: "#555", fontSize: 12, marginBottom: 6, textTransform: "uppercase", letterSpacing: 1 }}>
            Avg Days to Payment
          </p>
          <p
            style={{
              color:
                avgDaysToPayment === null
                  ? "#555"
                  : avgDaysToPayment <= 7
                  ? "#22c55e"
                  : avgDaysToPayment <= 14
                  ? "#eab308"
                  : "#ef4444",
              fontSize: 30,
              fontWeight: 800,
              margin: "0 0 4px",
            }}
          >
            {avgDaysToPayment !== null ? `${avgDaysToPayment}d` : "—"}
          </p>
          <p style={{ color: "#555", fontSize: 12, margin: 0 }}>from completion to paid</p>
          <p style={{ color: "#444", fontSize: 11, marginTop: 8, lineHeight: 1.4 }}>
            The cash flow speed metric — how fast your completed work turns into money.
          </p>
        </div>
      </div>

      {/* Bottom row: Today's appointments + Recent activity */}
      <div
        style={{
          display: "grid",
          gridTemplateColumns: "1fr 1fr",
          gap: 20,
        }}
      >
        {/* Today's Appointments */}
        <div
          style={{
            background: "#0a0a0a",
            border: "1px solid #111",
            borderRadius: 12,
            padding: "20px",
          }}
        >
          <h3 style={{ fontSize: 15, fontWeight: 700, color: "#fff", margin: "0 0 16px" }}>
            📅 Today's Appointments
          </h3>
          {todayAppointments.length === 0 ? (
            <div style={{ textAlign: "center", padding: "32px 0" }}>
              <p style={{ fontSize: 32 }}>📭</p>
              <p style={{ color: "#555", fontSize: 13, margin: "8px 0 12px" }}>
                No appointments scheduled for today
              </p>
              <button
                onClick={() => router.push("/dashboard/plumb/schedule")}
                style={{
                  padding: "8px 16px",
                  background: "#0EA5E9",
                  color: "#fff",
                  border: "none",
                  borderRadius: 6,
                  cursor: "pointer",
                  fontSize: 12,
                  fontWeight: 600,
                }}
              >
                Open Schedule
              </button>
            </div>
          ) : (
            <div style={{ display: "flex", flexDirection: "column", gap: 10 }}>
              {todayAppointments.map((appt) => (
                <div
                  key={appt.id}
                  style={{
                    background: "#111",
                    borderRadius: 8,
                    padding: "12px 14px",
                    display: "flex",
                    justifyContent: "space-between",
                    alignItems: "center",
                  }}
                >
                  <div>
                    <p style={{ color: "#fff", fontSize: 13, fontWeight: 600, margin: "0 0 2px" }}>
                      {appt.customers?.full_name || "Unknown Customer"}
                    </p>
                    <p style={{ color: "#555", fontSize: 12, margin: 0 }}>
                      {appt.scheduled_time || "Time TBC"} · {appt.title}
                    </p>
                  </div>
                  <span
                    style={{
                      background: `${STATUS_COLORS[appt.status]}22`,
                      color: STATUS_COLORS[appt.status] || "#555",
                      border: `1px solid ${STATUS_COLORS[appt.status]}44`,
                      padding: "3px 8px",
                      borderRadius: 20,
                      fontSize: 11,
                      fontWeight: 600,
                      whiteSpace: "nowrap",
                    }}
                  >
                    {appt.status}
                  </span>
                </div>
              ))}
            </div>
          )}
        </div>

        {/* Recent Activity */}
        <div
          style={{
            background: "#0a0a0a",
            border: "1px solid #111",
            borderRadius: 12,
            padding: "20px",
          }}
        >
          <h3 style={{ fontSize: 15, fontWeight: 700, color: "#fff", margin: "0 0 16px" }}>
            🕐 Recent Activity
          </h3>
          {recentActivity.length === 0 ? (
            <div style={{ textAlign: "center", padding: "32px 0" }}>
              <p style={{ fontSize: 32 }}>📋</p>
              <p style={{ color: "#555", fontSize: 13, margin: "8px 0 12px" }}>
                No recent activity recorded yet
              </p>
              <button
                onClick={() => router.push("/dashboard/plumb/schedule")}
                style={{
                  padding: "8px 16px",
                  background: "#0EA5E9",
                  color: "#fff",
                  border: "none",
                  borderRadius: 6,
                  cursor: "pointer",
                  fontSize: 12,
                  fontWeight: 600,
                }}
              >
                Start Adding Jobs
              </button>
            </div>
          ) : (
            <div style={{ display: "flex", flexDirection: "column", gap: 10 }}>
              {recentActivity.map((item) => (
                <div
                  key={item.id}
                  style={{
                    display: "flex",
                    alignItems: "flex-start",
                    gap: 10,
                    padding: "10px 0",
                    borderBottom: "1px solid #111",
                  }}
                >
                  <span
                    style={{
                      width: 8,
                      height: 8,
                      borderRadius: "50%",
                      background: "#0EA5E9",
                      marginTop: 4,
                      flexShrink: 0,
                    }}
                  />
                  <div>
                    <p style={{ color: "#ccc", fontSize: 13, margin: "0 0 2px" }}>
                      {item.description}
                    </p>
                    <p style={{ color: "#444", fontSize: 11, margin: 0 }}>
                      {new Date(item.created_at).toLocaleString("en-AU", {
                        month: "short",
                        day: "numeric",
                        hour: "2-digit",
                        minute: "2-digit",
                      })}
                    </p>
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}