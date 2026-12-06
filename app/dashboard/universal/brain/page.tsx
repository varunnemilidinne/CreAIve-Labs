"use client"
import { useEffect, useState } from "react"
import BrainPage from "@/lib/brain-page"
import { supabase } from "@/lib/supabase"
import { businessColor } from "@/lib/business-color"

export default function Page() {
  const [tenant, setTenant] = useState<{ id: string; type: string } | null>(null)
  useEffect(() => {
    supabase.auth.getUser().then(async ({ data }) => {
      if (!data.user) return
      const { data: p } = await supabase.from("profiles").select("tenant_id").eq("id", data.user.id).single()
      if (!p?.tenant_id) return
      const { data: t } = await supabase.from("tenants").select("business_type").eq("id", p.tenant_id).maybeSingle()
      setTenant({ id: p.tenant_id, type: t?.business_type || "universal" })
    })
  }, [])
  if (!tenant) return null
  return <BrainPage businessType={tenant.type} accent={businessColor(tenant.id)} retentionHref="/dashboard/universal/customers" scheduleHref="/dashboard/universal/schedule" />
}
