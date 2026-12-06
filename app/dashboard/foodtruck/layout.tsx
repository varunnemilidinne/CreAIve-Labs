"use client";

import { useState, useEffect } from "react";
import { useRouter } from "next/navigation";
import AppShell from "@/components/shell/AppShell";
import { businessColor } from "@/lib/business-color";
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
  Settings, Brain, MessageSquare, Receipt, Phone, Megaphone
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
  { href: "/dashboard/foodtruck/brain", label: "Ask your business", icon: Brain },
  { href: "/dashboard/foodtruck/sms", label: "Text campaigns", icon: MessageSquare },
  { href: "/dashboard/foodtruck/expenses", label: "Expenses", icon: Receipt },
  { href: "/dashboard/foodtruck/calls", label: "AI calls", icon: Phone },
  { href: "/dashboard/foodtruck/marketing", label: "Marketing", icon: Megaphone },
  { href: "/dashboard/foodtruck/staff", label: "Team", icon: Users },
];

const MOBILE_NAV = [
  { href: "/dashboard/foodtruck", label: "Dashboard", icon: LayoutDashboard },
  { href: "/dashboard/foodtruck/active-orders", label: "Orders", icon: ClipboardList },
  { href: "/dashboard/foodtruck/inventory", label: "Inventory", icon: Package },
  { href: "/dashboard/foodtruck/customers", label: "Customers", icon: Users },
];

const toItems = (xs: typeof NAV_ITEMS) => xs.map(({ icon, ...r }) => ({ ...r, Icon: icon, exact: r.href === "/dashboard/foodtruck" }));

export default function FoodtruckLayout({ children }: { children: React.ReactNode }) {
  const router = useRouter();
  const [email, setEmail] = useState("");
  const [tenantId, setTenantId] = useState<string | null>(null);
  const [bizName, setBizName] = useState("");
  const [ready, setReady] = useState(false);

  useEffect(() => {
    (async () => {
      const { data: { user } } = await supabase.auth.getUser();
      if (!user) {
        router.replace("/login");
        return;
      }
      setEmail(user.email || "");
      const { data: profile } = await supabase.from("profiles").select("tenant_id").eq("id", user.id).maybeSingle();
      if (profile?.tenant_id) {
        setTenantId(profile.tenant_id);
        const { data: tenant } = await supabase.from("tenants").select("name").eq("id", profile.tenant_id).maybeSingle();
        if (tenant?.name) setBizName(tenant.name);
      }
      setReady(true);
    })();
  }, [router]);

  async function signOut() {
    await supabase.auth.signOut();
    router.push("/login");
  }

  return (
    <AppShell ready={ready} brand={{ name: bizName || "TruckAI", subtitle: "Food truck" }} accent={businessColor(tenantId)}
      nav={[{ items: toItems(NAV_ITEMS) }]} tabs={toItems(MOBILE_NAV)} email={email} onSignOut={signOut}>
      {children}
    </AppShell>
  );
}
