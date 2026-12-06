"use client";

import { useState, useEffect } from "react";
import { useRouter } from "next/navigation";
import AppShell from "@/components/shell/AppShell";
import { businessColor } from "@/lib/business-color";
import { supabase } from "@/lib/supabase";
import {
  LayoutDashboard,
  Calendar,
  Users,
  FileText,
  Image, Brain, MessageSquare, Receipt, Phone, Megaphone
} from "lucide-react";

const NAV_ITEMS = [
  { href: "/dashboard/photography", label: "Dashboard", icon: LayoutDashboard },
  { href: "/dashboard/photography/schedule", label: "Schedule", icon: Calendar },
  { href: "/dashboard/photography/customers", label: "Customers", icon: Users },
  { href: "/dashboard/photography/invoices", label: "Invoices", icon: FileText },
  { href: "/dashboard/photography/brain", label: "Ask your business", icon: Brain },
  { href: "/dashboard/photography/sms", label: "Text campaigns", icon: MessageSquare },
  { href: "/dashboard/photography/expenses", label: "Expenses", icon: Receipt },
  { href: "/dashboard/photography/calls", label: "AI calls", icon: Phone },
  { href: "/dashboard/photography/marketing", label: "Marketing", icon: Megaphone },
  { href: "/dashboard/photography/staff", label: "Team", icon: Users },
];

const MOBILE_NAV = [
  { href: "/dashboard/photography", label: "Home", icon: LayoutDashboard },
  { href: "/dashboard/photography/schedule", label: "Schedule", icon: Calendar },
  { href: "/dashboard/photography/customers", label: "Clients", icon: Users },
  { href: "/dashboard/photography/invoices", label: "Invoices", icon: FileText },
];

const toItems = (xs: typeof NAV_ITEMS) => xs.map(({ icon, ...r }) => ({ ...r, Icon: icon, exact: r.href === "/dashboard/photography" }));

export default function PhotographyLayout({ children }: { children: React.ReactNode }) {
  const router = useRouter();
  const [email, setEmail] = useState("");
  const [tenantId, setTenantId] = useState<string | null>(null);
  const [bizName, setBizName] = useState("");
  const [ready, setReady] = useState(false);

  useEffect(() => {
    (async () => {
      const { data: { user } } = await supabase.auth.getUser();
      if (!user) {
        setReady(true);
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
    <AppShell ready={ready} brand={{ name: bizName || "PhotoAI", subtitle: "Photography" }} accent={businessColor(tenantId)}
      nav={[{ items: toItems(NAV_ITEMS) }]} tabs={toItems(MOBILE_NAV)} email={email} onSignOut={signOut}>
      {children}
    </AppShell>
  );
}
