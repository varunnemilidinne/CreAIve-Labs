"use client";

import DeleteAccountLink from "@/components/DeleteAccountLink"
import { useState, useEffect } from "react";
import { useRouter, usePathname } from "next/navigation";
import { supabase } from "@/lib/supabase";
import {
  Camera,
  LayoutDashboard,
  Calendar,
  Users,
  FileText,
  LogOut,
  Menu,
  X,
  Image,
} from "lucide-react";

const NAV_ITEMS = [
  { href: "/dashboard/photography", label: "Dashboard", icon: LayoutDashboard },
  { href: "/dashboard/photography/schedule", label: "Schedule", icon: Calendar },
  { href: "/dashboard/photography/customers", label: "Customers", icon: Users },
  { href: "/dashboard/photography/invoices", label: "Invoices", icon: FileText },
];

const MOBILE_NAV = [
  { href: "/dashboard/photography", label: "Home", icon: LayoutDashboard },
  { href: "/dashboard/photography/schedule", label: "Schedule", icon: Calendar },
  { href: "/dashboard/photography/customers", label: "Clients", icon: Users },
  { href: "/dashboard/photography/invoices", label: "Invoices", icon: FileText },
];

export default function PhotographyLayout({ children }: { children: React.ReactNode }) {
  const router = useRouter();
  const pathname = usePathname();
  const [sidebarOpen, setSidebarOpen] = useState(false);
  const [loggingOut, setLoggingOut] = useState(false);

  const handleLogout = async () => {
    setLoggingOut(true);
    await supabase.auth.signOut();
    router.push("/login");
  };

  const isActive = (href: string) => {
    if (href === "/dashboard/photography") return pathname === href;
    return pathname.startsWith(href);
  };

  return (
    <div style={{ display: "flex", minHeight: "100vh", backgroundColor: "#030303", color: "#fff", fontFamily: "system-ui, -apple-system, sans-serif" }}>
      {/* Sidebar Desktop */}
      <aside
        style={{
          width: 240,
          backgroundColor: "#0d0d0d",
          borderRight: "1px solid #1a1a1a",
          display: "flex",
          flexDirection: "column",
          position: "fixed",
          top: 0,
          left: 0,
          height: "100vh",
          zIndex: 100,
          transition: "transform 0.3s ease",
          transform: sidebarOpen ? "translateX(0)" : undefined,
        }}
        className="desktop-sidebar"
      >
        {/* Logo */}
        <div style={{ padding: "24px 20px", borderBottom: "1px solid #1a1a1a", display: "flex", alignItems: "center", gap: 12 }}>
          <div style={{ width: 36, height: 36, backgroundColor: "#6366f1", borderRadius: 10, display: "flex", alignItems: "center", justifyContent: "center" }}>
            <Camera size={20} color="#fff" />
          </div>
          <div>
            <div style={{ fontWeight: 700, fontSize: 16, color: "#fff" }}>VSX</div>
            <div style={{ fontSize: 11, color: "#666" }}>Photography</div>
          </div>
        </div>

        {/* Nav Items */}
        <nav style={{ flex: 1, padding: "16px 12px", overflowY: "auto" }}>
          {NAV_ITEMS.map((item) => {
            const Icon = item.icon;
            const active = isActive(item.href);
            return (
              <a
                key={item.href}
                href={item.href}
                style={{
                  display: "flex",
                  alignItems: "center",
                  gap: 12,
                  padding: "10px 12px",
                  borderRadius: 8,
                  marginBottom: 4,
                  textDecoration: "none",
                  color: active ? "#fff" : "#888",
                  backgroundColor: active ? "#6366f1" : "transparent",
                  fontWeight: active ? 600 : 400,
                  fontSize: 14,
                  transition: "all 0.15s",
                }}
                onMouseEnter={(e) => {
                  if (!active) (e.currentTarget as HTMLElement).style.backgroundColor = "#1a1a1a";
                }}
                onMouseLeave={(e) => {
                  if (!active) (e.currentTarget as HTMLElement).style.backgroundColor = "transparent";
                }}
              >
                <Icon size={18} />
                {item.label}
              </a>
            );
          })}
        </nav>

        {/* Logout */}
        <div style={{ padding: "12px", borderTop: "1px solid #1a1a1a" }}>
          <button
            onClick={handleLogout}
            disabled={loggingOut}
            style={{
              display: "flex",
              alignItems: "center",
              gap: 12,
              padding: "10px 12px",
              borderRadius: 8,
              width: "100%",
              border: "none",
              backgroundColor: "transparent",
              color: "#888",
              cursor: "pointer",
              fontSize: 14,
              transition: "all 0.15s",
            }}
            onMouseEnter={(e) => { (e.currentTarget as HTMLElement).style.backgroundColor = "#1a1a1a"; (e.currentTarget as HTMLElement).style.color = "#fff"; }}
            onMouseLeave={(e) => { (e.currentTarget as HTMLElement).style.backgroundColor = "transparent"; (e.currentTarget as HTMLElement).style.color = "#888"; }}
          >
            <LogOut size={18} />
            {loggingOut ? "Logging out..." : "Logout"}
          </button>
<DeleteAccountLink />
        </div>
      </aside>

      {/* Mobile Overlay */}
      {sidebarOpen && (
        <div
          style={{ position: "fixed", inset: 0, backgroundColor: "rgba(0,0,0,0.6)", zIndex: 99 }}
          onClick={() => setSidebarOpen(false)}
        />
      )}

      {/* Mobile Sidebar */}
      <aside
        style={{
          width: 240,
          backgroundColor: "#0d0d0d",
          borderRight: "1px solid #1a1a1a",
          display: "flex",
          flexDirection: "column",
          position: "fixed",
          top: 0,
          left: 0,
          height: "100vh",
          zIndex: 200,
          transform: sidebarOpen ? "translateX(0)" : "translateX(-100%)",
          transition: "transform 0.3s ease",
        }}
        className="mobile-sidebar"
      >
        <div style={{ padding: "24px 20px", borderBottom: "1px solid #1a1a1a", display: "flex", alignItems: "center", justifyContent: "space-between" }}>
          <div style={{ display: "flex", alignItems: "center", gap: 12 }}>
            <div style={{ width: 36, height: 36, backgroundColor: "#6366f1", borderRadius: 10, display: "flex", alignItems: "center", justifyContent: "center" }}>
              <Camera size={20} color="#fff" />
            </div>
            <div>
              <div style={{ fontWeight: 700, fontSize: 16, color: "#fff" }}>VSX</div>
              <div style={{ fontSize: 11, color: "#666" }}>Photography</div>
            </div>
          </div>
          <button onClick={() => setSidebarOpen(false)} style={{ background: "none", border: "none", color: "#888", cursor: "pointer" }}>
            <X size={20} />
          </button>
        </div>
        <nav style={{ flex: 1, padding: "16px 12px", overflowY: "auto" }}>
          {NAV_ITEMS.map((item) => {
            const Icon = item.icon;
            const active = isActive(item.href);
            return (
              <a
                key={item.href}
                href={item.href}
                onClick={() => setSidebarOpen(false)}
                style={{
                  display: "flex",
                  alignItems: "center",
                  gap: 12,
                  padding: "10px 12px",
                  borderRadius: 8,
                  marginBottom: 4,
                  textDecoration: "none",
                  color: active ? "#fff" : "#888",
                  backgroundColor: active ? "#6366f1" : "transparent",
                  fontWeight: active ? 600 : 400,
                  fontSize: 14,
                }}
              >
                <Icon size={18} />
                {item.label}
              </a>
            );
          })}
        </nav>
        <div style={{ padding: "12px", borderTop: "1px solid #1a1a1a" }}>
          <button
            onClick={handleLogout}
            disabled={loggingOut}
            style={{ display: "flex", alignItems: "center", gap: 12, padding: "10px 12px", borderRadius: 8, width: "100%", border: "none", backgroundColor: "transparent", color: "#888", cursor: "pointer", fontSize: 14 }}
          >
            <LogOut size={18} />
            {loggingOut ? "Logging out..." : "Logout"}
          </button>
<DeleteAccountLink />
        </div>
      </aside>

      {/* Main Content */}
      <div style={{ flex: 1, marginLeft: 240, display: "flex", flexDirection: "column", minHeight: "100vh" }} className="main-content">
        {/* Mobile Header */}
        <header
          style={{
            display: "none",
            alignItems: "center",
            justifyContent: "space-between",
            padding: "16px 20px",
            backgroundColor: "#0d0d0d",
            borderBottom: "1px solid #1a1a1a",
            position: "sticky",
            top: 0,
            zIndex: 50,
          }}
          className="mobile-header"
        >
          <div style={{ display: "flex", alignItems: "center", gap: 10 }}>
            <div style={{ width: 30, height: 30, backgroundColor: "#6366f1", borderRadius: 8, display: "flex", alignItems: "center", justifyContent: "center" }}>
              <Camera size={16} color="#fff" />
            </div>
            <span style={{ fontWeight: 700, fontSize: 15 }}>VSX Photography</span>
          </div>
          <button onClick={() => setSidebarOpen(true)} style={{ background: "none", border: "none", color: "#fff", cursor: "pointer" }}>
            <Menu size={22} />
          </button>
        </header>

        <main style={{ flex: 1, padding: "0 0 80px 0" }} className="page-content">
          {children}
        </main>

        {/* Mobile Bottom Nav */}
        <nav
          style={{
            display: "none",
            position: "fixed",
            bottom: 0,
            left: 0,
            right: 0,
            backgroundColor: "#0d0d0d",
            borderTop: "1px solid #1a1a1a",
            padding: "8px 0",
            zIndex: 50,
          }}
          className="mobile-bottom-nav"
        >
          <div style={{ display: "flex", justifyContent: "space-around" }}>
            {MOBILE_NAV.map((item) => {
              const Icon = item.icon;
              const active = isActive(item.href);
              return (
                <a
                  key={item.href}
                  href={item.href}
                  style={{
                    display: "flex",
                    flexDirection: "column",
                    alignItems: "center",
                    gap: 4,
                    padding: "6px 16px",
                    textDecoration: "none",
                    color: active ? "#6366f1" : "#666",
                    fontSize: 11,
                    fontWeight: active ? 600 : 400,
                  }}
                >
                  <Icon size={20} />
                  {item.label}
                </a>
              );
            })}
          </div>
        </nav>
      </div>

      <style>{`
        @media (max-width: 768px) {
          .desktop-sidebar { display: none !important; }
          .mobile-header { display: flex !important; }
          .mobile-bottom-nav { display: block !important; }
          .main-content { margin-left: 0 !important; }
        }
      `}</style>
    </div>
  );
}