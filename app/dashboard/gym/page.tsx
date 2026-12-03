'use client';

import { useEffect, useState } from 'react';
import { useRouter } from 'next/navigation';
import { supabase } from '@/lib/supabase';

interface StatCard {
  label: string;
  value: string;
  sub: string;
  icon: string;
  color: string;
}

interface RecentAppointment {
  id: string;
  customer_name: string;
  service_type: string;
  scheduled_time: string;
  scheduled_date: string;
  status: string;
  price: number;
}

const STATUS_COLORS: Record<string, { bg: string; color: string; label: string }> = {
  scheduled: { bg: '#1a1a2e', color: '#818cf8', label: 'Scheduled' },
  confirmed: { bg: '#0d2818', color: '#4ade80', label: 'Confirmed' },
  'in-progress': { bg: '#1a1200', color: '#facc15', label: 'In Progress' },
  completed: { bg: '#0d1f0d', color: '#22c55e', label: 'Completed' },
  cancelled: { bg: '#1f0d0d', color: '#ef4444', label: 'Cancelled' },
};

function formatCurrency(amount: number) {
  return '$' + (amount || 0).toFixed(2);
}

function formatTime(timeStr: string) {
  if (!timeStr) return '—';
  const [h, m] = timeStr.split(':');
  const hour = parseInt(h);
  const ampm = hour >= 12 ? 'PM' : 'AM';
  const displayHour = hour % 12 || 12;
  return `${displayHour}:${m} ${ampm}`;
}

function formatDate(dateStr: string) {
  if (!dateStr) return '—';
  const d = new Date(dateStr + 'T00:00:00');
  return d.toLocaleDateString('en-US', { weekday: 'short', month: 'short', day: 'numeric' });
}

function getGreeting() {
  const hour = new Date().getHours();
  if (hour < 12) return 'Good morning';
  if (hour < 17) return 'Good afternoon';
  return 'Good evening';
}

export default function GymDashboard() {
  const router = useRouter();
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [tenantId, setTenantId] = useState('');
  const [stats, setStats] = useState({
    revenueToday: 0,
    appointmentsToday: 0,
    newCustomers: 0,
    pendingItems: 0,
  });
  const [recentAppointments, setRecentAppointments] = useState<RecentAppointment[]>([]);

  useEffect(() => {
    async function init() {
      const { data: { user }, error: authError } = await supabase.auth.getUser();
      if (authError || !user) {
        router.replace('/login');
        return;
      }

      const { data: profile } = await supabase
        .from('profiles')
        .select('tenant_id')
        .eq('id', user.id)
        .single();

      if (!profile?.tenant_id) {
        setError('No tenant found for this account.');
        setLoading(false);
        return;
      }

      setTenantId(profile.tenant_id);
      await loadDashboardData(profile.tenant_id);
    }
    init();
  }, [router]);

  async function loadDashboardData(tid: string) {
    try {
      setLoading(true);
      const today = new Date().toISOString().split('T')[0];
      const thisMonthStart = new Date(new Date().getFullYear(), new Date().getMonth(), 1)
        .toISOString()
        .split('T')[0];

      const [apptTodayRes, revenueRes, newCustRes, pendingRes, recentRes] = await Promise.all([
        supabase
          .from('gym_appointments')
          .select('id', { count: 'exact' })
          .eq('tenant_id', tid)
          .eq('scheduled_date', today)
          .neq('status', 'cancelled'),
        supabase
          .from('gym_appointments')
          .select('price')
          .eq('tenant_id', tid)
          .eq('scheduled_date', today)
          .eq('status', 'completed'),
        supabase
          .from('gym_customers')
          .select('id', { count: 'exact' })
          .eq('tenant_id', tid)
          .gte('created_at', thisMonthStart),
        supabase
          .from('gym_invoices')
          .select('id', { count: 'exact' })
          .eq('tenant_id', tid)
          .in('status', ['draft', 'sent']),
        supabase
          .from('gym_appointments')
          .select('id, customer_name, service_type, scheduled_time, scheduled_date, status, price')
          .eq('tenant_id', tid)
          .order('created_at', { ascending: false })
          .limit(5),
      ]);

      const revenueToday = (revenueRes.data || []).reduce((sum, a) => sum + (a.price || 0), 0);

      setStats({
        revenueToday,
        appointmentsToday: apptTodayRes.count || 0,
        newCustomers: newCustRes.count || 0,
        pendingItems: pendingRes.count || 0,
      });

      setRecentAppointments(recentRes.data || []);
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : 'Failed to load dashboard data.');
    } finally {
      setLoading(false);
    }
  }

  const statCards: StatCard[] = [
    {
      label: 'Revenue Today',
      value: formatCurrency(stats.revenueToday),
      sub: 'Completed sessions',
      icon: '💰',
      color: '#FF6B35',
    },
    {
      label: 'Appointments Today',
      value: String(stats.appointmentsToday),
      sub: 'Active bookings',
      icon: '📅',
      color: '#818cf8',
    },
    {
      label: 'New Members',
      value: String(stats.newCustomers),
      sub: 'This month',
      icon: '👥',
      color: '#4ade80',
    },
    {
      label: 'Pending Invoices',
      value: String(stats.pendingItems),
      sub: 'Awaiting payment',
      icon: '📋',
      color: '#facc15',
    },
  ];

  if (loading) {
    return (
      <div style={{ minHeight: '100vh', background: '#030303', display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
        <div style={{ textAlign: 'center' }}>
          <div style={{
            width: 48, height: 48, border: '3px solid #1a1a1a', borderTop: '3px solid #FF6B35',
            borderRadius: '50%', animation: 'spin 0.8s linear infinite', margin: '0 auto 16px',
          }} />
          <p style={{ color: '#666', fontSize: 14 }}>Loading dashboard...</p>
        </div>
        <style>{`@keyframes spin { to { transform: rotate(360deg); } }`}</style>
      </div>
    );
  }

  if (error) {
    return (
      <div style={{ minHeight: '100vh', background: '#030303', display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
        <div style={{ textAlign: 'center', padding: 32 }}>
          <div style={{ fontSize: 48, marginBottom: 16 }}>⚠️</div>
          <p style={{ color: '#ef4444', fontSize: 16, marginBottom: 16 }}>{error}</p>
          <button
            onClick={() => tenantId ? loadDashboardData(tenantId) : window.location.reload()}
            style={{ background: '#FF6B35', color: '#fff', border: 'none', borderRadius: 8, padding: '10px 24px', cursor: 'pointer', fontSize: 14 }}
          >
            Retry
          </button>
        </div>
      </div>
    );
  }

  return (
    <div style={{ minHeight: '100vh', background: '#030303', padding: '32px 24px', fontFamily: 'system-ui, -apple-system, sans-serif' }}>
      <style>{`@keyframes spin { to { transform: rotate(360deg); } }`}</style>

      {/* Header */}
      <div style={{ marginBottom: 32 }}>
        <h1 style={{ color: '#fff', fontSize: 28, fontWeight: 700, margin: 0, marginBottom: 4 }}>
          {getGreeting()}, Hifi Gym 👋
        </h1>
        <p style={{ color: '#666', fontSize: 14, margin: 0 }}>
          {new Date().toLocaleDateString('en-US', { weekday: 'long', year: 'numeric', month: 'long', day: 'numeric' })}
        </p>
      </div>

      {/* Stat Cards */}
      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(200px, 1fr))', gap: 16, marginBottom: 32 }}>
        {statCards.map((card) => (
          <div key={card.label} style={{
            background: '#0d0d0d', border: '1px solid #1a1a1a', borderRadius: 12,
            padding: 20, transition: 'border-color 0.2s',
          }}>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', marginBottom: 12 }}>
              <span style={{ fontSize: 28 }}>{card.icon}</span>
              <div style={{
                background: card.color + '18', border: `1px solid ${card.color}40`,
                borderRadius: 6, padding: '2px 8px', fontSize: 11, color: card.color, fontWeight: 600,
              }}>
                LIVE
              </div>
            </div>
            <div style={{ fontSize: 28, fontWeight: 700, color: '#fff', marginBottom: 4 }}>{card.value}</div>
            <div style={{ fontSize: 13, color: '#888', marginBottom: 2 }}>{card.label}</div>
            <div style={{ fontSize: 11, color: '#555' }}>{card.sub}</div>
          </div>
        ))}
      </div>

      {/* Quick Actions */}
      <div style={{ marginBottom: 32 }}>
        <h2 style={{ color: '#fff', fontSize: 16, fontWeight: 600, marginBottom: 16, margin: '0 0 16px' }}>Quick Actions</h2>
        <div style={{ display: 'flex', gap: 12, flexWrap: 'wrap' }}>
          <button
            onClick={() => router.push('/dashboard/gym/schedule')}
            style={{
              background: '#FF6B35', color: '#fff', border: 'none', borderRadius: 8,
              padding: '10px 20px', cursor: 'pointer', fontSize: 14, fontWeight: 600,
              display: 'flex', alignItems: 'center', gap: 8,
            }}
          >
            <span>➕</span> New Booking
          </button>
          <button
            onClick={() => router.push('/dashboard/gym/customers')}
            style={{
              background: '#0d0d0d', color: '#fff', border: '1px solid #1a1a1a', borderRadius: 8,
              padding: '10px 20px', cursor: 'pointer', fontSize: 14, fontWeight: 600,
              display: 'flex', alignItems: 'center', gap: 8,
            }}
          >
            <span>👤</span> New Customer
          </button>
          <button
            onClick={() => router.push('/dashboard/gym/schedule')}
            style={{
              background: '#0d0d0d', color: '#fff', border: '1px solid #1a1a1a', borderRadius: 8,
              padding: '10px 20px', cursor: 'pointer', fontSize: 14, fontWeight: 600,
              display: 'flex', alignItems: 'center', gap: 8,
            }}
          >
            <span>📅</span> View Schedule
          </button>
          <button
            onClick={() => router.push('/dashboard/gym/classes-&-scheduling')}
            style={{
              background: '#0d0d0d', color: '#fff', border: '1px solid #1a1a1a', borderRadius: 8,
              padding: '10px 20px', cursor: 'pointer', fontSize: 14, fontWeight: 600,
              display: 'flex', alignItems: 'center', gap: 8,
            }}
          >
            <span>🏋️</span> Classes
          </button>
          <button
            onClick={() => router.push('/dashboard/gym/invoices')}
            style={{
              background: '#0d0d0d', color: '#fff', border: '1px solid #1a1a1a', borderRadius: 8,
              padding: '10px 20px', cursor: 'pointer', fontSize: 14, fontWeight: 600,
              display: 'flex', alignItems: 'center', gap: 8,
            }}
          >
            <span>🧾</span> Invoices
          </button>
        </div>
      </div>

      {/* Recent Activity */}
      <div style={{ background: '#0d0d0d', border: '1px solid #1a1a1a', borderRadius: 12, padding: 24 }}>
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 20 }}>
          <h2 style={{ color: '#fff', fontSize: 16, fontWeight: 600, margin: 0 }}>Recent Activity</h2>
          <button
            onClick={() => router.push('/dashboard/gym/schedule')}
            style={{ background: 'transparent', color: '#FF6B35', border: 'none', cursor: 'pointer', fontSize: 13, fontWeight: 600 }}
          >
            View All →
          </button>
        </div>

        {recentAppointments.length === 0 ? (
          <div style={{ textAlign: 'center', padding: '40px 0' }}>
            <div style={{ fontSize: 48, marginBottom: 12 }}>📭</div>
            <p style={{ color: '#666', fontSize: 15, marginBottom: 8 }}>No appointments yet</p>
            <p style={{ color: '#444', fontSize: 13, marginBottom: 20 }}>Create your first booking to see activity here</p>
            <button
              onClick={() => router.push('/dashboard/gym/schedule')}
              style={{ background: '#FF6B35', color: '#fff', border: 'none', borderRadius: 8, padding: '10px 20px', cursor: 'pointer', fontSize: 14, fontWeight: 600 }}
            >
              Create Booking
            </button>
          </div>
        ) : (
          <div style={{ display: 'flex', flexDirection: 'column', gap: 0 }}>
            {recentAppointments.map((appt, idx) => {
              const statusStyle = STATUS_COLORS[appt.status] || STATUS_COLORS.scheduled;
              return (
                <div
                  key={appt.id}
                  style={{
                    display: 'flex', alignItems: 'center', justifyContent: 'space-between',
                    padding: '14px 0',
                    borderBottom: idx < recentAppointments.length - 1 ? '1px solid #1a1a1a' : 'none',
                  }}
                >
                  <div style={{ display: 'flex', alignItems: 'center', gap: 14 }}>
                    <div style={{
                      width: 40, height: 40, borderRadius: '50%', background: '#FF6B3518',
                      border: '1px solid #FF6B3540', display: 'flex', alignItems: 'center',
                      justifyContent: 'center', fontSize: 16, flexShrink: 0,
                    }}>
                      {appt.customer_name?.charAt(0)?.toUpperCase() || '?'}
                    </div>
                    <div>
                      <div style={{ color: '#fff', fontSize: 14, fontWeight: 600, marginBottom: 2 }}>
                        {appt.customer_name}
                      </div>
                      <div style={{ color: '#666', fontSize: 12 }}>
                        {appt.service_type || 'General'} · {formatDate(appt.scheduled_date)} {appt.scheduled_time ? '@ ' + formatTime(appt.scheduled_time) : ''}
                      </div>
                    </div>
                  </div>
                  <div style={{ display: 'flex', alignItems: 'center', gap: 12 }}>
                    <span style={{ color: '#fff', fontSize: 14, fontWeight: 600 }}>
                      {formatCurrency(appt.price)}
                    </span>
                    <span style={{
                      background: statusStyle.bg, color: statusStyle.color,
                      border: `1px solid ${statusStyle.color}40`,
                      borderRadius: 6, padding: '3px 8px', fontSize: 11, fontWeight: 600, whiteSpace: 'nowrap',
                    }}>
                      {statusStyle.label}
                    </span>
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </div>
    </div>
  );
}