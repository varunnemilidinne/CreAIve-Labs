"use client";

import { useState, useEffect } from "react";
import { useRouter } from "next/navigation";
import AppShell from "@/components/shell/AppShell";
import { businessColor } from "@/lib/business-color";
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
  Shield, Brain, Receipt, Phone, Megaphone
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
  { href: "/dashboard/auto/brain", label: "Ask your business", icon: Brain },
  { href: "/dashboard/auto/sms", label: "Text campaigns", icon: MessageSquare },
  { href: "/dashboard/auto/expenses", label: "Expenses", icon: Receipt },
  { href: "/dashboard/auto/calls", label: "AI calls", icon: Phone },
  { href: "/dashboard/auto/marketing", label: "Marketing", icon: Megaphone },
];

const MOBILE_NAV = [
  { href: "/dashboard/auto", label: "Dashboard", icon: LayoutDashboard, exact: true },
  { href: "/dashboard/auto/schedule", label: "Schedule", icon: Calendar },
  { href: "/dashboard/auto/work-orders", label: "Work Orders", icon: ClipboardList },
  { href: "/dashboard/auto/customers", label: "Customers", icon: Users },
];

const toItems = (xs: typeof NAV_ITEMS) => xs.map(({ icon, ...r }) => ({ ...r, Icon: icon }));

export default function AutoLayout({ children }: { children: React.ReactNode }) {
  const router = useRouter();
  const [userEmail, setUserEmail] = useState("");
  const [tenantId, setTenantId] = useState<string | null>(null);
  const [bizName, setBizName] = useState("");
  const [ready, setReady] = useState(false);

  useEffect(() => {
    const checkAuth = async () => {
      const { data: { user } } = await supabase.auth.getUser();
      if (!user) {
        router.push("/login");
        return;
      }
      setUserEmail(user.email || "");
      const { data: profile } = await supabase.from("profiles").select("tenant_id").eq("id", user.id).maybeSingle();
      if (profile?.tenant_id) {
        setTenantId(profile.tenant_id);
        const { data: tenant } = await supabase.from("tenants").select("name").eq("id", profile.tenant_id).maybeSingle();
        if (tenant?.name) setBizName(tenant.name);
      }
      setReady(true);
    };
    checkAuth();
  }, [router]);

  const handleSignOut = async () => {
    await supabase.auth.signOut();
    router.push("/login");
  };

  return (
    <AppShell ready={ready} brand={{ name: bizName || "AutoPro", subtitle: "Auto shop" }} accent={businessColor(tenantId)}
      nav={[{ items: toItems(NAV_ITEMS) }]} tabs={toItems(MOBILE_NAV)} email={userEmail} onSignOut={handleSignOut}>
      {children}
    </AppShell>
  );
}
