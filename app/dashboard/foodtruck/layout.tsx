"use client";

import DeleteAccountLink from "@/components/DeleteAccountLink"
import { useState, useEffect } from "react";
import { useRouter, usePathname } from "next/navigation";
import Link from "next/link";
import { supabase } from "@/lib/supabase";
import {
  LayoutDashboard,
  ClipboardList,
  MapPin,
  BarChart2,
  Package,
  UtensilsCrossed,
  Users,
  DollarSign,
  CalendarDays,
  Settings,
  LogOut,
  Menu,
  X,
  ChevronRight,
  Bell,
} from "lucide-react";

const NAV_ITEMS = [
  { href: "/dashboard/foodtruck", label: "Dashboard", icon: LayoutDashboard },
  { href: "/dashboard/foodtruck/active-orders", label: "Active Orders", icon: ClipboardList },
  { href: "/dashboard/foodtruck/locations", label: "Locations", icon: MapPin },
  { href: "/dashboard/foodtruck/performance-analytics", label: "Performance Analytics", icon: BarChart2 },
  { href: "/dashboard/foodtruck/inventory", label: "Inventory", icon: Package },
  { href: "/dashboard/foodtruck/menu", label: "Menu", icon: UtensilsCrossed },
  { href: "/dashboard/foodtruck/customers", label: "Customers", icon: Users },
  { href: "/dashboard/foodtruck/invoices", label: "Financials", icon: DollarSign },
  { href: "/dashboard/foodtruck/schedule", label: "Schedule", icon: CalendarDays },
  { href: "/dashboard/foodtruck/settings", label: "Settings", icon: Settings },
];

const MOBILE_NAV = [
  { href: "/dashboard/foodtruck", label: "Dashboard", icon: LayoutDashboard },
  { href: "/dashboard/foodtruck/active-orders", label: "Orders", icon: ClipboardList },
  { href: "/dashboard/foodtruck/inventory", label: "Inventory", icon: Package },
  { href: "/dashboard/foodtruck/customers", label: "Customers", icon: Users },
];

export default function FoodtruckLayout({ children }: { children: React.ReactNode }) {
  const router = useRouter();
  const pathname = usePathname();
  const [sidebarOpen, setSidebarOpen] = useState(false);
  const [userName, setUserName] = useState("");
  const [signingOut, setSigningOut] = useState(false);

  useEffect(() => {
    async function loadUser() {
      const { data: { user } } = await supabase.auth.getUser();
      if (!user) {
        router.replace("/login");
        return;
      }
      setUserName(user.email?.split("@")[0] || "Owner");
    }
    loadUser();
  }, [router]);

  async function handleSignOut() {
    setSigningOut(true);
    await supabase.auth.signOut();
    router.replace("/login");
  }

  function isActive(href: string) {
    if (href === "/dashboard/foodtruck") return pathname === href;
    return pathname.startsWith(href);
  }

  return (
    <div style={{ display: "flex", minHeight: "100vh", backgroundColor: "#030303", color: "#ffffff", fontFamily: "'Inter', -apple-system, BlinkMacSystemFont, sans-serif" }}>
      {/* Desktop Sidebar */}
      <aside
        style={{
          width: "260px",
          backgroundColor: "#0d0d0d",
          borderRight: "1px solid #1a1a1a",
          display: "flex",
          flexDirection: "column",
          position: "fixed",
          top: 0,
          left: 0,
          height: "100vh",
          zIndex: 50,
          transition: "transform 0.25s ease",
          transform: sidebarOpen ? "translateX(0)" : "translateX(-100%)",
        }}
        className="desktop-sidebar"
      >
        {/* Logo / Brand */}
        <div style={{ padding: "20px 20px 16px", borderBottom: "1px solid #1a1a1a", display: "flex", alignItems: "center", gap: "12px" }}>
          <div style={{
            width: "40px",
            height: "40px",
            borderRadius: "10px",
            background: "linear-gradient(135deg, #FF6B35, #cc4400)",
            display: "flex",
            alignItems: "center",
            justifyContent: "center",
            fontWeight: "800",
            fontSize: "18px",
            color: "#fff",
            flexShrink: 0,
            letterSpacing: "-1px",
          }}>
            C
          </div>
          <div>
            <div style={{ fontSize: "11px", color: "#666", letterSpacing: "0.5px", textTransform: "uppercase" }}>creAIveLabs</div>
            <div style={{ fontSize: "16px", fontWeight: "700", color: "#fff", lineHeight: 1.2 }}>gulio</div>
            <div style={{ fontSize: "11px", color: "#888" }}>Food Truck</div>
          </div>
          <button
            onClick={() => setSidebarOpen(false)}
            style={{ marginLeft: "auto", background: "none", border: "none", color: "#666", cursor: "pointer", padding: "4px", display: "flex" }}
            className="mobile-close-btn"
          >
            <X size={18} />
          </button>
        </div>

        {/* Navigation */}
        <nav style={{ flex: 1, padding: "12px 12px", overflowY: "auto" }}>
          {NAV_ITEMS.map((item) => {
            const Icon = item.icon;
            const active = isActive(item.href);
            return (
              <Link
                key={item.href}
                href={item.href}
                onClick={() => setSidebarOpen(false)}
                style={{
                  display: "flex",
                  alignItems: "center",
                  gap: "10px",
                  padding: "10px 12px",
                  borderRadius: "8px",
                  marginBottom: "2px",
                  textDecoration: "none",
                  fontSize: "14px",
                  fontWeight: active ? "600" : "400",
                  color: active ? "#FF6B35" : "#aaa",
                  backgroundColor: active ? "rgba(255, 107, 53, 0.1)" : "transparent",
                  borderLeft: active ? "2px solid #FF6B35" : "2px solid transparent",
                  transition: "all 0.15s ease",
                }}
              >
                <Icon size={16} strokeWidth={active ? 2.5 : 2} />
                <span>{item.label}</span>
                {active && <ChevronRight size={14} style={{ marginLeft: "auto", color: "#FF6B35" }} />}
              </Link>
            );
          })}
        </nav>

        {/* User / Sign out */}
        <div style={{ padding: "16px", borderTop: "1px solid #1a1a1a" }}>
          <div style={{ display: "flex", alignItems: "center", gap: "10px", marginBottom: "12px" }}>
            <div style={{
              width: "32px",
              height: "32px",
              borderRadius: "50%",
              backgroundColor: "#1a1a1a",
              display: "flex",
              alignItems: "center",
              justifyContent: "center",
              fontSize: "13px",
              fontWeight: "600",
              color: "#FF6B35",
              textTransform: "uppercase",
            }}>
              {userName.charAt(0)}
            </div>
            <div style={{ flex: 1, minWidth: 0 }}>
              <div style={{ fontSize: "13px", fontWeight: "600", color: "#fff", whiteSpace: "nowrap", overflow: "hidden", textOverflow: "ellipsis" }}>{userName}</div>
              <div style={{ fontSize: "11px", color: "#666" }}>Owner</div>
            </div>
          </div>
          <button
            onClick={handleSignOut}
            disabled={signingOut}
            style={{
              width: "100%",
              display: "flex",
              alignItems: "center",
              gap: "8px",
              padding: "9px 12px",
              borderRadius: "8px",
              border: "1px solid #1a1a1a",
              backgroundColor: "transparent",
              color: signingOut ? "#555" : "#888",
              cursor: signingOut ? "not-allowed" : "pointer",
              fontSize: "13px",
              fontWeight: "500",
              transition: "all 0.15s",
            }}
          >
            <LogOut size={14} />
            {signingOut ? "Signing out..." : "Sign Out"}
          </button>
<DeleteAccountLink />
        </div>
      </aside>

      {/* Sidebar overlay for mobile */}
      {sidebarOpen && (
        <div
          onClick={() => setSidebarOpen(false)}
          style={{
            position: "fixed",
            inset: 0,
            backgroundColor: "rgba(0,0,0,0.6)",
            zIndex: 40,
          }}
        />
      )}

      {/* Main Content */}
      <div style={{ flex: 1, display: "flex", flexDirection: "column", minWidth: 0 }}>
        {/* Top bar */}
        <header style={{
          backgroundColor: "#0d0d0d",
          borderBottom: "1px solid #1a1a1a",
          padding: "0 20px",
          height: "60px",
          display: "flex",
          alignItems: "center",
          position: "sticky",
          top: 0,
          zIndex: 30,
          gap: "12px",
        }}>
          <button
            onClick={() => setSidebarOpen(true)}
            style={{ background: "none", border: "none", color: "#888", cursor: "pointer", display: "flex", padding: "6px" }}
          >
            <Menu size={20} />
          </button>

          {/* Logo visible in header on mobile */}
          <div style={{ display: "flex", alignItems: "center", gap: "8px" }}>
            <div style={{
              width: "28px",
              height: "28px",
              borderRadius: "6px",
              background: "linear-gradient(135deg, #FF6B35, #cc4400)",
              display: "flex",
              alignItems: "center",
              justifyContent: "center",
              fontWeight: "800",
              fontSize: "13px",
              color: "#fff",
            }}>
              C
            </div>
            <span style={{ fontSize: "15px", fontWeight: "700", color: "#fff" }}>gulio</span>
          </div>

          <div style={{ marginLeft: "auto", display: "flex", alignItems: "center", gap: "8px" }}>
            <button style={{
              background: "none",
              border: "1px solid #1a1a1a",
              borderRadius: "8px",
              color: "#888",
              cursor: "pointer",
              display: "flex",
              padding: "7px",
            }}>
              <Bell size={16} />
            </button>
          </div>
        </header>

        {/* Page Content */}
        <main style={{ flex: 1, padding: "24px 20px", paddingBottom: "80px", maxWidth: "1400px", width: "100%", margin: "0 auto" }}>
          {children}
        </main>
      </div>

      {/* Mobile Bottom Nav */}
      <nav style={{
        position: "fixed",
        bottom: 0,
        left: 0,
        right: 0,
        backgroundColor: "#0d0d0d",
        borderTop: "1px solid #1a1a1a",
        display: "flex",
        zIndex: 30,
        height: "64px",
      }}>
        {MOBILE_NAV.map((item) => {
          const Icon = item.icon;
          const active = isActive(item.href);
          return (
            <Link
              key={item.href}
              href={item.href}
              style={{
                flex: 1,
                display: "flex",
                flexDirection: "column",
                alignItems: "center",
                justifyContent: "center",
                gap: "4px",
                textDecoration: "none",
                color: active ? "#FF6B35" : "#555",
                fontSize: "10px",
                fontWeight: active ? "600" : "400",
                transition: "color 0.15s",
              }}
            >
              <Icon size={20} strokeWidth={active ? 2.5 : 2} />
              <span>{item.label}</span>
            </Link>
          );
        })}
      </nav>

      <style>{`
        @media (min-width: 768px) {
          .desktop-sidebar {
            transform: translateX(0) !important;
          }
          .mobile-close-btn {
            display: none !important;
          }
          main {
            margin-left: 260px !important;
          }
          header {
            padding-left: 280px !important;
          }
          nav[style*="bottom: 0"] {
            display: none !important;
          }
        }
      `}</style>
    </div>
  );
}