import { NextRequest, NextResponse } from "next/server"
import { requireAdmin } from "@/lib/admin-auth"
import { createClient } from "@supabase/supabase-js"

// GET /api/admin/builds — returns all builds using service role (bypasses RLS)
export async function GET(req: NextRequest) {
  const auth = await requireAdmin(req)
  if (!auth.ok) return NextResponse.json({ error: auth.error }, { status: auth.status })

  const admin = createClient(
    process.env.NEXT_PUBLIC_SUPABASE_URL || "",
    process.env.SUPABASE_SERVICE_ROLE_KEY || "",
    { auth: { autoRefreshToken: false, persistSession: false } }
  )

  const { data: builds } = await admin
    .from("business_build_queue")
    .select("id,business_type,business_name,status,created_at,built_at,dashboard_url,research_data,agent_report,test_score,total_input_tokens,total_output_tokens,total_cost_usd,files_generated")
    .order("created_at", { ascending: false })
    .limit(50)

  return NextResponse.json({ builds: builds ?? [] })
}
