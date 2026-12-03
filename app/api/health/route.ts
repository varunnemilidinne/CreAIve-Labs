import { NextResponse } from "next/server"
import { createClient } from "@supabase/supabase-js"

const supabase = createClient(
  process.env.NEXT_PUBLIC_SUPABASE_URL || "https://placeholder.supabase.co",
  process.env.SUPABASE_SERVICE_ROLE_KEY || "placeholder-key"
)

// 
// ADD NEW CHECKS HERE — one object per check.
// Each check must return { ok: boolean, detail: string }
// 
const checks = [
  {
    name: "database",
    run: async () => {
      const { error } = await supabase.from("tenants").select("id", { count: "exact", head: true })
      return error
        ? { ok: false, detail: error.message }
        : { ok: true, detail: "Supabase reachable" }
    },
  },

  {
    name: "retell_api",
    run: async () => {
      const key = process.env.RETELL_API_KEY?.trim()
      if (!key) return { ok: false, detail: "RETELL_API_KEY not set" }
      try {
        const res = await fetch("https://api.retellai.com/list-agents", {
          method: "GET",
          headers: { Authorization: `Bearer ${key}` },
          signal: AbortSignal.timeout(5000),
        })
        return res.ok
          ? { ok: true, detail: "Retell API reachable" }
          : { ok: false, detail: `Retell returned ${res.status}` }
      } catch (e: any) {
        return { ok: false, detail: e.message }
      }
    },
  },

  {
    name: "tenants_with_ai_have_phone",
    run: async () => {
      const { data, error } = await supabase
        .from("tenant_settings")
        .select("tenant_id, tenants!inner(name, phone)")
        .eq("feature_ai_calls", true)
      if (error) return { ok: false, detail: error.message }
      const missing = (data ?? []).filter((r: any) => !r.tenants?.phone)
      return missing.length === 0
        ? { ok: true, detail: "All AI-enabled tenants have a phone number" }
        : { ok: false, detail: `${missing.length} tenant(s) missing phone` }
    },
  },

  {
    name: "active_tenants",
    run: async () => {
      const { count, error } = await supabase
        .from("tenants")
        .select("id", { count: "exact", head: true })
      if (error) return { ok: false, detail: error.message }
      return { ok: true, detail: `${count ?? 0} tenants in database` }
    },
  },
]
// 

export async function GET() {
  const results = await Promise.all(
    checks.map(async (c) => {
      try {
        const result = await c.run()
        return { name: c.name, ...result }
      } catch (e: any) {
        return { name: c.name, ok: false, detail: e.message }
      }
    })
  )

  const allOk = results.every((r) => r.ok)

  return NextResponse.json(
    { status: allOk ? "ok" : "degraded", checks: results, ts: new Date().toISOString() },
    { status: allOk ? 200 : 503 }
  )
}
