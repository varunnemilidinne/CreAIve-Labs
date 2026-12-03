"use client";

import { useEffect, useState, useCallback } from "react";
import { useRouter } from "next/navigation";
import { supabase } from "@/lib/supabase";

const PIPELINE_STAGES = [
  "New Inquiry",
  "Awaiting References",
  "Consultation Scheduled",
  "Quote Sent",
  "Deposit Paid",
  "Design In Review",
  "Design Approved",
  "Waiver Pending",
  "In Session",
  "Balance Due",
  "Healing Phase",
  "Complete",
];

export default function DashboardPage() {
  const router = useRouter();
  const [tenantId, setTenantId] = useState<string | null>(null);
  const [brandName, setBrandName] = useState("");
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const [urgentCards, setUrgentCards] = useState({
    unsignedWaivers: [] as any[],
    missingDeposits: [] as any[],
    pendingTouchUps: [] as any[],
    healedPhotos: [] as any[],
    designApprovals: [] as any[],
  });

  const [pipelineCounts, setPipelineCounts] = useState<Record<string, number>>({});
  const [metrics, setMetrics] = useState({
    revenueBooked: 0,
    availableHours: 0,
    depositRate: 0,
    noShowRate: 0,
    healedPhotoRate: 0,
    forfeited: 0,
    totalSessions: 0,
    quotesTotal: 0,
    depositsTotal: 0,
    healedSubmitted: 0,
    completedTotal: 0,
  });
  const [todayAppointments, setTodayAppointments] = useState<any[]>([]);
  const [recentActivity, setRecentActivity] = useState<any[]>([]);

  const getGreeting = () => {
    const h = new Date().getHours();
    if (h < 12) return "Good morning";
    if (h < 17) return "Good afternoon";
    return "Good evening";
  };

  const todayStr = new Date().toLocaleDateString("en-US", {
    weekday: "long",
    year: "numeric",
    month: "long",
    day: "numeric",
  });

  const fetchAll = useCallback(async (tid: string) => {
    try {
      const today = new Date().toISOString().split("T")[0];
      const weekStart = new Date();
      weekStart.setDate(weekStart.getDate() - weekStart.getDay() + 1);
      const weekEnd = new Date(weekStart);
      weekEnd.setDate(weekEnd.getDate() + 6);
      const monthStart = new Date(new Date().getFullYear(), new Date().getMonth(), 1).toISOString();
      const fortyEightHoursAgo = new Date(Date.now() - 48 * 60 * 60 * 1000).toISOString();
      const lastWeekStart = new Date(Date.now() - 14 * 24 * 60 * 60 * 1000).toISOString();
      const lastWeekEnd = new Date(Date.now() - 7 * 24 * 60 * 60 * 1000).toISOString();

      // Unsigned waivers for today
      const { data: waivers } = await supabase
        .from("appointments")
        .select("id, customer_name, scheduled_at, service")
        .eq("tenant_id", tid)
        .gte("scheduled_at", today + "T00:00:00")
        .lte("scheduled_at", today + "T23:59:59")
        .eq("waiver_signed", false);

      // Missing deposits this week
      const { data: deposits } = await supabase
        .from("appointments")
        .select("id, customer_name, scheduled_at, service, price")
        .eq("tenant_id", tid)
        .gte("scheduled_at", weekStart.toISOString())
        .lte("scheduled_at", weekEnd.toISOString())
        .eq("deposit_paid", false)
        .neq("status", "Complete")
        .limit(3);

      // Touch-up requests > 48 hours
      const { data: touchups } = await supabase
        .from("touch_up_requests")
        .select("id, customer_name, created_at, notes")
        .eq("tenant_id", tid)
        .lte("created_at", fortyEightHoursAgo)
        .eq("responded", false);

      // Healed photos not submitted
      const { data: healed } = await supabase
        .from("appointments")
        .select("id, customer_name, scheduled_at, service")
        .eq("tenant_id", tid)
        .gte("scheduled_at", lastWeekStart)
        .lte("scheduled_at", lastWeekEnd)
        .eq("status", "Complete")
        .eq("healed_photo_submitted", false);

      // Design approvals outstanding
      const { data: designs } = await supabase
        .from("appointments")
        .select("id, customer_name, scheduled_at, service")
        .eq("tenant_id", tid)
        .eq("status", "Design In Review")
        .lte("created_at", new Date(Date.now() - 24 * 60 * 60 * 1000).toISOString());

      setUrgentCards({
        unsignedWaivers: waivers || [],
        missingDeposits: deposits || [],
        pendingTouchUps: touchups || [],
        healedPhotos: healed || [],
        designApprovals: designs || [],
      });

      // Pipeline counts
      const counts: Record<string, number> = {};
      await Promise.all(
        PIPELINE_STAGES.map(async (stage) => {
          const { count } = await supabase
            .from("appointments")
            .select("id", { count: "exact", head: true })
            .eq("tenant_id", tid)
            .eq("status", stage);
          counts[stage] = count || 0;
        })
      );
      setPipelineCounts(counts);

      // Revenue booked this week
      const { data: weekRevenue } = await supabase
        .from("appointments")
        .select("price, duration_hours")
        .eq("tenant_id", tid)
        .gte("scheduled_at", weekStart.toISOString())
        .lte("scheduled_at", weekEnd.toISOString())
        .neq("status", "New Inquiry");

      const rev = (weekRevenue || []).reduce((s: number, r: any) => s + (r.price || 0), 0);
      const hrs = (weekRevenue || []).reduce((s: number, r: any) => s + (r.duration_hours || 0), 0);

      // Deposit conversion rate last 30 days
      const { count: quotesTotal } = await supabase
        .from("appointments")
        .select("id", { count: "exact", head: true })
        .eq("tenant_id", tid)
        .gte("created_at", monthStart);

      const { count: depositsTotal } = await supabase
        .from("appointments")
        .select("id", { count: "exact", head: true })
        .eq("tenant_id", tid)
        .gte("created_at", monthStart)
        .eq("deposit_paid", true);

      // No-show rate this month
      const { count: totalSessions } = await supabase
        .from("appointments")
        .select("id", { count: "exact", head: true })
        .eq("tenant_id", tid)
        .gte("scheduled_at", monthStart);

      const { count: forfeited } = await supabase
        .from("appointments")
        .select("id", { count: "exact", head: true })
        .eq("tenant_id", tid)
        .gte("scheduled_at", monthStart)
        .eq("status", "No Show");

      // Healed photo rate
      const { count: completedTotal } = await supabase
        .from("appointments")
        .select("id", { count: "exact", head: true })
        .eq("tenant_id", tid)
        .eq("status", "Complete");

      const { count: healedSubmitted } = await supabase
        .from("appointments")
        .select("id", { count: "exact", head: true })
        .eq("tenant_id", tid)
        .eq("status", "Complete")
        .eq("healed_photo_submitted", true);

      setMetrics({
        revenueBooked: rev,
        availableHours: hrs,
        depositRate: quotesTotal ? Math.round(((depositsTotal || 0) / quotesTotal) * 100) : 0,
        noShowRate: totalSessions ? Math.round(((forfeited || 0) / totalSessions) * 100) : 0,
        healedPhotoRate: completedTotal ? Math.round(((healedSubmitted || 0) / completedTotal) * 100) : 0,
        forfeited: forfeited || 0,
        totalSessions: totalSessions || 0,
        quotesTotal: quotesTotal || 0,
        depositsTotal: depositsTotal || 0,
        healedSubmitted: healedSubmitted || 0,
        completedTotal: completedTotal || 0,
      });

      // Today's appointments
      const { data: todayAppts } = await supabase
        .from("appointments")
        .select("id, customer_name, scheduled_at, service, status, price")
        .eq("tenant_id", tid)
        .gte("scheduled_at", today + "T00:00:00")
        .lte("scheduled_at", today + "T23:59:59")
        .order("scheduled_at", { ascending: true });

      setTodayAppointments(todayAppts || []);

      // Recent activity
      const { data: activity } = await supabase
        .from("activity_log")
        .select("id, description, created_at, type")
        .eq("tenant_id", tid)
        .order("created_at", { ascending: false })
        .limit(8);

      setRecentActivity(activity || []);
    } catch (err: any) {
      setError(err.message || "Failed to load dashboard data");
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
      setTenantId(profile.tenant_id);

      const { data: settings } = await supabase
        .from("tenant_settings")
        .select("dashboard_config")
        .eq("tenant_id", profile.tenant_id)
        .single();

      setBrandName(settings?.dashboard_config?.brandName || "TATI");
      await fetchAll(profile.tenant_id);
      setLoading(false);
    };
    init();
  }, [router, fetchAll]);

  const statusColor = (status: string) => {
    const map: Record<string, string> = {
      "New Inquiry": "#3b82f6",
      "Awaiting References": "#8b5cf6",
      "Consultation Scheduled": "#06b6d4",
      "Quote Sent": "#f59e0b",
      "Deposit Paid": "#10b981",
      "Design In Review": "#f97316",
      "Design Approved": "#22c55e",
      "Waiver Pending": "#ef4444",
      "In Session": "#a855f7",
      "Balance Due": "#ef4444",
      "Healing Phase": "#14b8a6",
      "Complete": "#6b7280",
    };
    return map[status] || "#555";
  };

  if (loading) return (
    <div style={{ minHeight: "100vh", background: "#030303", display: "flex", alignItems: "center", justifyContent: "center" }}>
      <div style={{ textAlign: "center" }}>
        <div style={{ width: 48, height: 48, border: "3px solid #111", borderTop: "3px solid #1A1A2E", borderRadius: "50%", animation: "spin 1s linear infinite", margin: "0 auto 16px" }} />
        <p style={{ color: "#555", fontFamily: "sans-serif" }}>Loading command center…</p>
      </div>
      <style>{`@keyframes spin{to{transform:rotate(360deg)}}`}</style>
    </div>
  );

  if (error) return (
    <div style={{ minHeight: "100vh", background: "#030303", display: "flex", alignItems: "center", justifyContent: "center" }}>
      <div style={{ textAlign: "center", padding: 40 }}>
        <div style={{ fontSize: 48, marginBottom: 16 }}>⚠️</div>
        <p style={{ color: "#ef4444", fontFamily: "sans-serif", marginBottom: 24 }}>{error}</p>
        <button onClick={() => tenantId && fetchAll(tenantId)} style={{ background: "#1A1A2E", color: "#fff", border: "1px solid #333", borderRadius: 8, padding: "12px 24px", cursor: "pointer", fontFamily: "sans-serif" }}>
          Retry
        </button>
      </div>
    </div>
  );

  const urgentTotal = urgentCards.unsignedWaivers.length + urgentCards.missingDeposits.length + urgentCards.pendingTouchUps.length + urgentCards.healedPhotos.length + urgentCards.designApprovals.length;

  return (
    <div style={{ minHeight: "100vh", background: "#030303", fontFamily: "'Inter', sans-serif", color: "#fff", padding: "32px" }}>
      <style>{`@keyframes spin{to{transform:rotate(360deg)}} * { box-sizing: border-box; }`}</style>

      {/* Header */}
      <div style={{ marginBottom: 32 }}>
        <div style={{ display: "flex", justifyContent: "space-between", alignItems: "flex-start", flexWrap: "wrap", gap: 16 }}>
          <div>
            <h1 style={{ fontSize: 28, fontWeight: 700, margin: "0 0 4px", color: "#fff" }}>
              {getGreeting()}, {brandName} 👋
            </h1>
            <p style={{ color: "#555", margin: 0, fontSize: 14 }}>{todayStr}</p>
          </div>
          <div style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
            <button onClick={() => router.push("/dashboard/other/customers?action=new")} style={{ background: "#1A1A2E", color: "#fff", border: "1px solid #333", borderRadius: 8, padding: "10px 18px", cursor: "pointer", fontSize: 13, fontWeight: 600 }}>+ New Job</button>
            <button onClick={() => router.push("/dashboard/other/customers?action=create")} style={{ background: "#1A1A2E", color: "#fff", border: "1px solid #333", borderRadius: 8, padding: "10px 18px", cursor: "pointer", fontSize: 13, fontWeight: 600 }}>+ New Customer</button>
            <button onClick={() => router.push("/dashboard/other/schedule")} style={{ background: "#0a0a0a", color: "#aaa", border: "1px solid #111", borderRadius: 8, padding: "10px 18px", cursor: "pointer", fontSize: 13 }}>View Pipeline</button>
            <button onClick={() => router.push("/dashboard/other/invoices")} style={{ background: "#0a0a0a", color: "#aaa", border: "1px solid #111", borderRadius: 8, padding: "10px 18px", cursor: "pointer", fontSize: 13 }}>View Invoices</button>
          </div>
        </div>
      </div>

      {/* Morning Checklist Banner */}
      <div style={{ background: "#0a0a0a", border: "1px solid #111", borderLeft: "4px solid #1A1A2E", borderRadius: 12, padding: "20px 24px", marginBottom: 32 }}>
        <p style={{ margin: 0, color: "#aaa", fontSize: 15, lineHeight: 1.6 }}>
          <span style={{ color: "#fff", fontWeight: 600 }}>📋 Before you begin: </span>
          Who is sitting in my chair today — is their waiver signed, is their deposit locked, and is the design approved?
        </p>
      </div>

      {/* Urgent Attention */}
      <div style={{ marginBottom: 32 }}>
        <div style={{ display: "flex", alignItems: "center", gap: 12, marginBottom: 16 }}>
          <h2 style={{ margin: 0, fontSize: 18, fontWeight: 700 }}>🚨 Urgent Attention</h2>
          {urgentTotal > 0 && (
            <span style={{ background: "#ef4444", color: "#fff", borderRadius: 20, padding: "2px 10px", fontSize: 12, fontWeight: 700 }}>{urgentTotal} items</span>
          )}
        </div>
        <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fill, minmax(280px, 1fr))", gap: 16 }}>
          {/* Unsigned Waivers */}
          <div style={{ background: "#0a0a0a", border: `1px solid ${urgentCards.unsignedWaivers.length > 0 ? "#ef4444" : "#111"}`, borderRadius: 12, padding: 20 }}>
            <div style={{ display: "flex", justifyContent: "space-between", alignItems: "flex-start", marginBottom: 12 }}>
              <div>
                <p style={{ margin: "0 0 4px", fontSize: 13, color: "#555", fontWeight: 500 }}>WAIVERS NOT SIGNED</p>
                <p style={{ margin: 0, fontSize: 24, fontWeight: 700, color: urgentCards.unsignedWaivers.length > 0 ? "#ef4444" : "#22c55e" }}>{urgentCards.unsignedWaivers.length}</p>
              </div>
              <span style={{ fontSize: 24 }}>📋</span>
            </div>
            <p style={{ margin: "0 0 8px", color: "#555", fontSize: 12, lineHeight: 1.5 }}>Check before client sits in chair — today's appointments</p>
            {urgentCards.unsignedWaivers.slice(0, 2).map((w: any) => (
              <div key={w.id} style={{ background: "#111", borderRadius: 6, padding: "6px 10px", marginBottom: 4 }}>
                <p style={{ margin: 0, fontSize: 12, color: "#aaa" }}>{w.customer_name} · {new Date(w.scheduled_at).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" })}</p>
              </div>
            ))}
            {urgentCards.unsignedWaivers.length === 0 && <p style={{ margin: 0, color: "#22c55e", fontSize: 12 }}>✓ All waivers signed</p>}
          </div>

          {/* Missing Deposits */}
          <div style={{ background: "#0a0a0a", border: `1px solid ${urgentCards.missingDeposits.length > 0 ? "#f59e0b" : "#111"}`, borderRadius: 12, padding: 20 }}>
            <div style={{ display: "flex", justifyContent: "space-between", alignItems: "flex-start", marginBottom: 12 }}>
              <div>
                <p style={{ margin: "0 0 4px", fontSize: 13, color: "#555", fontWeight: 500 }}>DEPOSITS MISSING</p>
                <p style={{ margin: 0, fontSize: 24, fontWeight: 700, color: urgentCards.missingDeposits.length > 0 ? "#f59e0b" : "#22c55e" }}>{urgentCards.missingDeposits.length}</p>
              </div>
              <span style={{ fontSize: 24 }}>💸</span>
            </div>
            <p style={{ margin: "0 0 8px", color: "#555", fontSize: 12, lineHeight: 1.5 }}>Sessions at risk of no-show this week</p>
            {urgentCards.missingDeposits.slice(0, 2).map((d: any) => (
              <div key={d.id} style={{ background: "#111", borderRadius: 6, padding: "6px 10px", marginBottom: 4 }}>
                <p style={{ margin: 0, fontSize: 12, color: "#aaa" }}>{d.customer_name} · ${d.price}</p>
              </div>
            ))}
            {urgentCards.missingDeposits.length === 0 && <p style={{ margin: 0, color: "#22c55e", fontSize: 12 }}>✓ All deposits collected</p>}
          </div>

          {/* Pending Touch-Ups */}
          <div style={{ background: "#0a0a0a", border: `1px solid ${urgentCards.pendingTouchUps.length > 0 ? "#f97316" : "#111"}`, borderRadius: 12, padding: 20 }}>
            <div style={{ display: "flex", justifyContent: "space-between", alignItems: "flex-start", marginBottom: 12 }}>
              <div>
                <p style={{ margin: "0 0 4px", fontSize: 13, color: "#555", fontWeight: 500 }}>TOUCH-UP REQUESTS</p>
                <p style={{ margin: 0, fontSize: 24, fontWeight: 700, color: urgentCards.pendingTouchUps.length > 0 ? "#f97316" : "#22c55e" }}>{urgentCards.pendingTouchUps.length}</p>
              </div>
              <span style={{ fontSize: 24 }}>🔄</span>
            </div>
            <p style={{ margin: "0 0 8px", color: "#555", fontSize: 12, lineHeight: 1.5 }}>Pending response for more than 48 hours</p>
            {urgentCards.pendingTouchUps.slice(0, 2).map((t: any) => (
              <div key={t.id} style={{ background: "#111", borderRadius: 6, padding: "6px 10px", marginBottom: 4 }}>
                <p style={{ margin: 0, fontSize: 12, color: "#aaa" }}>{t.customer_name} · {new Date(t.created_at).toLocaleDateString()}</p>
              </div>
            ))}
            {urgentCards.pendingTouchUps.length === 0 && <p style={{ margin: 0, color: "#22c55e", fontSize: 12 }}>✓ All touch-ups responded</p>}
          </div>

          {/* Healed Photos */}
          <div style={{ background: "#0a0a0a", border: `1px solid ${urgentCards.healedPhotos.length > 0 ? "#8b5cf6" : "#111"}`, borderRadius: 12, padding: 20 }}>
            <div style={{ display: "flex", justifyContent: "space-between", alignItems: "flex-start", marginBottom: 12 }}>
              <div>
                <p style={{ margin: "0 0 4px", fontSize: 13, color: "#555", fontWeight: 500 }}>HEALED PHOTOS MISSING</p>
                <p style={{ margin: 0, fontSize: 24, fontWeight: 700, color: urgentCards.healedPhotos.length > 0 ? "#8b5cf6" : "#22c55e" }}>{urgentCards.healedPhotos.length}</p>
              </div>
              <span style={{ fontSize: 24 }}>📸</span>
            </div>
            <p style={{ margin: "0 0 8px", color: "#555", fontSize: 12, lineHeight: 1.5 }}>Follow up now while memory is fresh</p>
            {urgentCards.healedPhotos.slice(0, 2).map((h: any) => (
              <div key={h.id} style={{ background: "#111", borderRadius: 6, padding: "6px 10px", marginBottom: 4 }}>
                <p style={{ margin: 0, fontSize: 12, color: "#aaa" }}>{h.customer_name} · {h.service}</p>
              </div>
            ))}
            {urgentCards.healedPhotos.length === 0 && <p style={{ margin: 0, color: "#22c55e", fontSize: 12 }}>✓ All healed photos submitted</p>}
          </div>

          {/* Design Approvals */}
          <div style={{ background: "#0a0a0a", border: `1px solid ${urgentCards.designApprovals.length > 0 ? "#ef4444" : "#111"}`, borderRadius: 12, padding: 20 }}>
            <div style={{ display: "flex", justifyContent: "space-between", alignItems: "flex-start", marginBottom: 12 }}>
              <div>
                <p style={{ margin: "0 0 4px", fontSize: 13, color: "#555", fontWeight: 500 }}>DESIGN APPROVALS</p>
                <p style={{ margin: 0, fontSize: 24, fontWeight: 700, color: urgentCards.designApprovals.length > 0 ? "#ef4444" : "#22c55e" }}>{urgentCards.designApprovals.length}</p>
              </div>
              <span style={{ fontSize: 24 }}>🎨</span>
            </div>
            <p style={{ margin: "0 0 8px", color: "#555", fontSize: 12, lineHeight: 1.5 }}>Artist blocked from finalizing stencil for tomorrow</p>
            {urgentCards.designApprovals.slice(0, 2).map((d: any) => (
              <div key={d.id} style={{ background: "#111", borderRadius: 6, padding: "6px 10px", marginBottom: 4 }}>
                <p style={{ margin: 0, fontSize: 12, color: "#aaa" }}>{d.customer_name} · {d.service}</p>
              </div>
            ))}
            {urgentCards.designApprovals.length === 0 && <p style={{ margin: 0, color: "#22c55e", fontSize: 12 }}>✓ All designs approved</p>}
          </div>
        </div>
      </div>

      {/* Pipeline */}
      <div style={{ marginBottom: 32 }}>
        <h2 style={{ margin: "0 0 16px", fontSize: 18, fontWeight: 700 }}>Pipeline Overview</h2>
        <div style={{ overflowX: "auto" }}>
          <div style={{ display: "flex", gap: 8, minWidth: "max-content" }}>
            {PIPELINE_STAGES.map((stage) => (
              <div key={stage} style={{ background: "#0a0a0a", border: "1px solid #111", borderRadius: 10, padding: "16px 14px", minWidth: 110, textAlign: "center" }}>
                <div style={{ width: 8, height: 8, borderRadius: "50%", background: statusColor(stage), margin: "0 auto 8px" }} />
                <p style={{ margin: "0 0 6px", fontSize: 22, fontWeight: 700, color: "#fff" }}>{pipelineCounts[stage] ?? 0}</p>
                <p style={{ margin: 0, fontSize: 10, color: "#555", lineHeight: 1.3 }}>{stage}</p>
              </div>
            ))}
          </div>
        </div>
      </div>

      {/* Key Metrics */}
      <div style={{ marginBottom: 32 }}>
        <h2 style={{ margin: "0 0 16px", fontSize: 18, fontWeight: 700 }}>Key Metrics</h2>
        <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fill, minmax(240px, 1fr))", gap: 16 }}>
          <div style={{ background: "#0a0a0a", border: "1px solid #111", borderRadius: 12, padding: 24 }}>
            <p style={{ margin: "0 0 4px", fontSize: 12, color: "#555", fontWeight: 500, textTransform: "uppercase", letterSpacing: 1 }}>Revenue Booked This Week</p>
            <p style={{ margin: "0 0 8px", fontSize: 32, fontWeight: 700, color: "#22c55e" }}>${metrics.revenueBooked.toLocaleString()}</p>
            <p style={{ margin: 0, fontSize: 12, color: "#555" }}>{metrics.availableHours} artist hours scheduled — {metrics.availableHours > 0 ? `$${Math.round(metrics.revenueBooked / metrics.availableHours)}/hr avg` : "No sessions yet"}</p>
          </div>
          <div style={{ background: "#0a0a0a", border: "1px solid #111", borderRadius: 12, padding: 24 }}>
            <p style={{ margin: "0 0 4px", fontSize: 12, color: "#555", fontWeight: 500, textTransform: "uppercase", letterSpacing: 1 }}>Deposit Collection Rate</p>
            <p style={{ margin: "0 0 8px", fontSize: 32, fontWeight: 700, color: metrics.depositRate >= 70 ? "#22c55e" : metrics.depositRate >= 50 ? "#f59e0b" : "#ef4444" }}>{metrics.depositRate}%</p>
            <p style={{ margin: 0, fontSize: 12, color: "#555" }}>{metrics.depositsTotal} of {metrics.quotesTotal} quotes → deposit in last 30 days</p>
          </div>
          <div style={{ background: "#0a0a0a", border: "1px solid #111", borderRadius: 12, padding: 24 }}>
            <p style={{ margin: "0 0 4px", fontSize: 12, color: "#555", fontWeight: 500, textTransform: "uppercase", letterSpacing: 1 }}>No-Show Rate This Month</p>
            <p style={{ margin: "0 0 8px", fontSize: 32, fontWeight: 700, color: metrics.noShowRate <= 5 ? "#22c55e" : metrics.noShowRate <= 15 ? "#f59e0b" : "#ef4444" }}>{metrics.noShowRate}%</p>
            <p style={{ margin: 0, fontSize: 12, color: "#555" }}>{metrics.forfeited} forfeited of {metrics.totalSessions} sessions — raise deposit if &gt;10%</p>
          </div>
          <div style={{ background: "#0a0a0a", border: "1px solid #111", borderRadius: 12, padding: 24 }}>
            <p style={{ margin: "0 0 4px", fontSize: 12, color: "#555", fontWeight: 500, textTransform: "uppercase", letterSpacing: 1 }}>Healed Photo Rate</p>
            <p style={{ margin: "0 0 8px", fontSize: 32, fontWeight: 700, color: metrics.healedPhotoRate >= 60 ? "#22c55e" : metrics.healedPhotoRate >= 40 ? "#f59e0b" : "#ef4444" }}>{metrics.healedPhotoRate}%</p>
            <p style={{ margin: 0, fontSize: 12, color: "#555" }}>{metrics.healedSubmitted} of {metrics.completedTotal} completed sessions — quality documentation</p>
          </div>
        </div>
      </div>

      {/* Today + Activity */}
      <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 24 }}>
        {/* Today's Appointments */}
        <div style={{ background: "#0a0a0a", border: "1px solid #111", borderRadius: 12, padding: 24 }}>
          <h3 style={{ margin: "0 0 16px", fontSize: 16, fontWeight: 600 }}>📅 Today's Appointments</h3>
          {todayAppointments.length === 0 ? (
            <div style={{ textAlign: "center", padding: "32px 16px" }}>
              <div style={{ fontSize: 40, marginBottom: 12 }}>🗓️</div>
              <p style={{ color: "#555", margin: "0 0 16px", fontSize: 14 }}>No appointments today</p>
              <button onClick={() => router.push("/dashboard/other/schedule")} style={{ background: "#1A1A2E", color: "#fff", border: "none", borderRadius: 8, padding: "10px 20px", cursor: "pointer", fontSize: 13 }}>View Schedule</button>
            </div>
          ) : (
            <div style={{ display: "flex", flexDirection: "column", gap: 10 }}>
              {todayAppointments.map((apt: any) => (
                <div key={apt.id} style={{ display: "flex", alignItems: "center", gap: 12, background: "#111", borderRadius: 8, padding: "12px 14px" }}>
                  <div style={{ width: 8, height: 8, borderRadius: "50%", background: statusColor(apt.status), flexShrink: 0 }} />
                  <div style={{ flex: 1, minWidth: 0 }}>
                    <p style={{ margin: "0 0 2px", fontSize: 14, fontWeight: 600, color: "#fff" }}>{apt.customer_name}</p>
                    <p style={{ margin: 0, fontSize: 12, color: "#555" }}>{apt.service}</p>
                  </div>
                  <div style={{ textAlign: "right", flexShrink: 0 }}>
                    <p style={{ margin: "0 0 2px", fontSize: 13, color: "#aaa" }}>{new Date(apt.scheduled_at).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" })}</p>
                    <p style={{ margin: 0, fontSize: 12, color: "#22c55e" }}>${apt.price}</p>
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>

        {/* Recent Activity */}
        <div style={{ background: "#0a0a0a", border: "1px solid #111", borderRadius: 12, padding: 24 }}>
          <h3 style={{ margin: "0 0 16px", fontSize: 16, fontWeight: 600 }}>⚡ Recent Activity</h3>
          {recentActivity.length === 0 ? (
            <div style={{ textAlign: "center", padding: "32px 16px" }}>
              <div style={{ fontSize: 40, marginBottom: 12 }}>📭</div>
              <p style={{ color: "#555", margin: 0, fontSize: 14 }}>No recent activity</p>
            </div>
          ) : (
            <div style={{ display: "flex", flexDirection: "column", gap: 8 }}>
              {recentActivity.map((act: any) => (
                <div key={act.id} style={{ display: "flex", gap: 12, padding: "8px 0", borderBottom: "1px solid #111" }}>
                  <div style={{ width: 6, height: 6, borderRadius: "50%", background: "#1A1A2E", marginTop: 6, flexShrink: 0 }} />
                  <div style={{ flex: 1 }}>
                    <p style={{ margin: "0 0 2px", fontSize: 13, color: "#ddd" }}>{act.description}</p>
                    <p style={{ margin: 0, fontSize: 11, color: "#555" }}>{new Date(act.created_at).toLocaleString()}</p>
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