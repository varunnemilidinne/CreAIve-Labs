"use client";

import DeleteAccountLink from "@/components/DeleteAccountLink"
import { useState, useEffect } from "react";
import { useRouter, usePathname } from "next/navigation";
import Link from "next/link";
import { supabase } from "@/lib/supabase";
import {
  LayoutDashboard,
  ClipboardList,
  Users,
  Package,
  DollarSign,
  UserCog,
  Calendar,
  BarChart2,
  Car,
  Stethoscope,
  Wrench,
  MessageSquare,
  Shield,
  ChevronLeft,
  ChevronRight,
  LogOut,
  Menu,
  X,
} from "lucide-react";

const NAV_ITEMS = [
  { href: "/dashboard/auto", label: "Dashboard", icon: LayoutDashboard, exact: true },
  { href: "/dashboard/auto/schedule", label: "Schedule", icon: Calendar },
  { href: "/dashboard/auto/work-orders", label: "Work Orders", icon: ClipboardList },
  { href: "/dashboard/auto/customers", label: "Customers", icon: Users },
  { href: "/dashboard/auto/vehicles", label: "Vehicles", icon: Car },
  { href: "/dashboard/auto/inventory", label: "Inventory", icon: Package },
  { href: "/dashboard/auto/invoices", label: "Revenue & Payments", icon: DollarSign },
  { href: "/dashboard/auto/team", label: "Team", icon: UserCog },
  { href: "/dashboard/auto/diagnostics", label: "Diagnostics", icon: Stethoscope },
  { href: "/dashboard/auto/services", label: "Services", icon: Wrench },
  { href: "/dashboard/auto/communications", label: "Communications", icon: MessageSquare },
  { href: "/dashboard/auto/warranties", label: "Warranties", icon: Shield },
  { href: "/dashboard/auto/reports", label: "Reports", icon: BarChart2 },
];

const MOBILE_NAV = [
  { href: "/dashboard/auto", label: "Dashboard", icon: LayoutDashboard, exact: true },
  { href: "/dashboard/auto/schedule", label: "Schedule", icon: Calendar },
  { href: "/dashboard/auto/work-orders", label: "Work Orders", icon: ClipboardList },
  { href: "/dashboard/auto/customers", label: "Customers", icon: Users },
];

const ACCENT = "#E74C3C";

export default function AutoLayout({ children }: { children: React.ReactNode }) {
  const router = useRouter();
  const pathname = usePathname();
  const [collapsed, setCollapsed] = useState(false);
  const [mobileOpen, setMobileOpen] = useState(false);
  const [userEmail, setUserEmail] = useState("");

  useEffect(() => {
    const checkAuth = async () => {
      const { data: { user } } = await supabase.auth.getUser();
      if (!user) {
        router.push("/login");
        return;
      }
      setUserEmail(user.email || "");
    };
    checkAuth();
  }, [router]);

  const handleSignOut = async () => {
    await supabase.auth.signOut();
    router.push("/login");
  };

  const isActive = (item: typeof NAV_ITEMS[0]) => {
    if (item.exact) return pathname === item.href;
    return pathname.startsWith(item.href);
  };

  const sidebarWidth = collapsed ? 64 : 240;

  return (
    <div style={{ display: "flex", minHeight: "100vh", background: "#030303", color: "#fff", fontFamily: "'Inter', sans-serif" }}>
      {/* Desktop Sidebar */}
      <aside
        style={{
          width: sidebarWidth,
          minHeight: "100vh",
          background: "#0d0d0d",
          borderRight: "1px solid #1a1a1a",
          display: "flex",
          flexDirection: "column",
          position: "fixed",
          left: 0,
          top: 0,
          bottom: 0,
          zIndex: 50,
          transition: "width 0.2s ease",
          overflowX: "hidden",
        }}
        className="desktop-sidebar"
      >
        {/* Logo Header */}
        <div style={{ padding: collapsed ? "16px 12px" : "16px 20px", borderBottom: "1px solid #1a1a1a", display: "flex", alignItems: "center", gap: 12, minHeight: 72 }}>
          <div style={{
            width: 36, height: 36, borderRadius: 10, flexShrink: 0,
            background: `linear-gradient(135deg, ${ACCENT}, #c0392b)`,
            display: "flex", alignItems: "center", justifyContent: "center",
            fontWeight: 800, fontSize: 18, color: "#fff", letterSpacing: "-0.5px",
          }}>
            C
          </div>
          {!collapsed && (
            <div>
              <div style={{ fontSize: 11, color: "#666", fontWeight: 500, letterSpacing: "0.05em", textTransform: "uppercase" }}>creAIveLabs</div>
              <div style={{ fontSize: 13, fontWeight: 700, color: "#fff", marginTop: 1 }}>jjjj Auto</div>
            </div>
          )}
        </div>

        {/* Navigation */}
        <nav style={{ flex: 1, padding: "12px 8px", overflowY: "auto", overflowX: "hidden" }}>
          {NAV_ITEMS.map((item) => {
            const active = isActive(item);
            const Icon = item.icon;
            return (
              <Link
                key={item.href}
                href={item.href}
                style={{
                  display: "flex",
                  alignItems: "center",
                  gap: 10,
                  padding: collapsed ? "10px 12px" : "10px 12px",
                  borderRadius: 8,
                  marginBottom: 2,
                  textDecoration: "none",
                  color: active ? "#fff" : "#888",
                  background: active ? ACCENT : "transparent",
                  fontWeight: active ? 600 : 400,
                  fontSize: 14,
                  transition: "all 0.15s",
                  whiteSpace: "nowrap",
                  overflow: "hidden",
                }}
                onMouseEnter={(e) => {
                  if (!active) (e.currentTarget as HTMLElement).style.background = "#1a1a1a";
                }}
                onMouseLeave={(e) => {
                  if (!active) (e.currentTarget as HTMLElement).style.background = "transparent";
                }}
              >
                <Icon size={16} style={{ flexShrink: 0 }} />
                {!collapsed && <span>{item.label}</span>}
              </Link>
            );
          })}
        </nav>

        {/* Footer */}
        <div style={{ padding: "12px 8px", borderTop: "1px solid #1a1a1a" }}>
          {!collapsed && (
            <div style={{ padding: "8px 12px", marginBottom: 8, fontSize: 12, color: "#555", overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>
              {userEmail}
            </div>
          )}
          <button
            onClick={handleSignOut}
            style={{
              display: "flex", alignItems: "center", gap: 10,
              padding: collapsed ? "10px 12px" : "10px 12px",
              borderRadius: 8, background: "transparent", border: "none",
              color: "#888", cursor: "pointer", fontSize: 14,
              width: "100%", textAlign: "left",
              whiteSpace: "nowrap", overflow: "hidden",
            }}
            onMouseEnter={(e) => { (e.currentTarget as HTMLElement).style.background = "#1a1a1a"; }}
            onMouseLeave={(e) => { (e.currentTarget as HTMLElement).style.background = "transparent"; }}
          >
            <LogOut size={16} style={{ flexShrink: 0 }} />
            {!collapsed && <span>Sign Out</span>}
          </button>
<DeleteAccountLink />
          <button
            onClick={() => setCollapsed(!collapsed)}
            style={{
              display: "flex", alignItems: "center", justifyContent: "center",
              width: "100%", padding: "8px", borderRadius: 8, marginTop: 4,
              background: "transparent", border: "none", color: "#555", cursor: "pointer",
            }}
            onMouseEnter={(e) => { (e.currentTarget as HTMLElement).style.background = "#1a1a1a"; }}
            onMouseLeave={(e) => { (e.currentTarget as HTMLElement).style.background = "transparent"; }}
          >
            {collapsed ? <ChevronRight size={16} /> : <ChevronLeft size={16} />}
          </button>
        </div>
      </aside>

      {/* Mobile Top Bar */}
      <div style={{
        display: "none",
        position: "fixed", top: 0, left: 0, right: 0,
        height: 56, background: "#0d0d0d", borderBottom: "1px solid #1a1a1a",
        alignItems: "center", justifyContent: "space-between",
        padding: "0 16px", zIndex: 60,
      }} className="mobile-topbar">
        <div style={{ display: "flex", alignItems: "center", gap: 10 }}>
          <div style={{
            width: 32, height: 32, borderRadius: 8,
            background: `linear-gradient(135deg, ${ACCENT}, #c0392b)`,
            display: "flex", alignItems: "center", justifyContent: "center",
            fontWeight: 800, fontSize: 16, color: "#fff",
          }}>C</div>
          <span style={{ fontWeight: 700, fontSize: 14 }}>jjjj Auto</span>
        </div>
        <button
          onClick={() => setMobileOpen(!mobileOpen)}
          style={{ background: "none", border: "none", color: "#fff", cursor: "pointer", padding: 4 }}
        >
          {mobileOpen ? <X size={22} /> : <Menu size={22} />}
        </button>
      </div>

      {/* Mobile Menu Overlay */}
      {mobileOpen && (
        <div style={{
          position: "fixed", inset: 0, background: "rgba(0,0,0,0.8)", zIndex: 55,
          display: "flex", flexDirection: "column",
        }} className="mobile-overlay">
          <div style={{ height: 56 }} />
          <div style={{ background: "#0d0d0d", flex: 1, overflowY: "auto", padding: "12px 8px" }}>
            {NAV_ITEMS.map((item) => {
              const active = isActive(item);
              const Icon = item.icon;
              return (
                <Link
                  key={item.href}
                  href={item.href}
                  onClick={() => setMobileOpen(false)}
                  style={{
                    display: "flex", alignItems: "center", gap: 12,
                    padding: "12px 16px", borderRadius: 8, marginBottom: 2,
                    textDecoration: "none", color: active ? "#fff" : "#aaa",
                    background: active ? ACCENT : "transparent",
                    fontWeight: active ? 600 : 400, fontSize: 15,
                  }}
                >
                  <Icon size={18} />
                  <span>{item.label}</span>
                </Link>
              );
            })}
            <button
              onClick={handleSignOut}
              style={{
                display: "flex", alignItems: "center", gap: 12,
                padding: "12px 16px", borderRadius: 8, marginTop: 8,
                background: "transparent", border: "none", color: "#888",
                cursor: "pointer", fontSize: 15, width: "100%",
              }}
            >
              <LogOut size={18} />
              <span>Sign Out</span>
            </button>
<DeleteAccountLink />
          </div>
        </div>
      )}

      {/* Main Content */}
      <main style={{ marginLeft: sidebarWidth, flex: 1, minHeight: "100vh", transition: "margin-left 0.2s ease" }} className="main-content">
        <div style={{ padding: "24px", maxWidth: 1400, margin: "0 auto" }}>
          {children}
        </div>
      </main>

      {/* Mobile Bottom Nav */}
      <nav style={{
        display: "none",
        position: "fixed", bottom: 0, left: 0, right: 0,
        height: 60, background: "#0d0d0d", borderTop: "1px solid #1a1a1a",
        zIndex: 50,
      }} className="mobile-bottom-nav">
        {MOBILE_NAV.map((item) => {
          const active = isActive(item);
          const Icon = item.icon;
          return (
            <Link
              key={item.href}
              href={item.href}
              style={{
                display: "flex", flexDirection: "column", alignItems: "center",
                justifyContent: "center", flex: 1, textDecoration: "none",
                color: active ? ACCENT : "#666", gap: 3, fontSize: 10, fontWeight: active ? 600 : 400,
              }}
            >
              <Icon size={20} />
              <span>{item.label}</span>
            </Link>
          );
        })}
      </nav>

      <style>{`
        @media (max-width: 768px) {
          .desktop-sidebar { display: none !important; }
          .mobile-topbar { display: flex !important; }
          .mobile-bottom-nav { display: flex !important; }
          .main-content { margin-left: 0 !important; padding-top: 56px; padding-bottom: 68px; }
        }
      `}</style>
    </div>
  );
}