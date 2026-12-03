import { pinIdentity, tenantFor, userFor } from "@/lib/api-session"
import { NextRequest, NextResponse } from "next/server"
import { createClient } from "@supabase/supabase-js"
import { intelligence } from "@/lib/intelligence"
import { friendlyAIError } from "@/lib/ai-error"

export const maxDuration = 60

const supabase = createClient(
  process.env.NEXT_PUBLIC_SUPABASE_URL || "https://placeholder.supabase.co",
  process.env.SUPABASE_SERVICE_ROLE_KEY || "placeholder-key"
)
const anthropic = intelligence("brain.briefing")

export async function POST(req: NextRequest) {
  try {
    const { tenantId, businessType, localHour } = pinIdentity(req, await req.json())
    if (!tenantId) return NextResponse.json({ error: "tenantId required" }, { status: 400 })

    const today = new Date().toISOString().split("T")[0]
    const hour = typeof localHour === "number" ? localHour : new Date().getHours()
    const greeting = hour < 5 ? "Good night" : hour < 12 ? "Good morning" : hour < 17 ? "Good afternoon" : hour < 21 ? "Good evening" : "Good night"

    // Fetch today's appointments
    let apptQuery = supabase.from("grooming_appointments")
      .select("dog_name, customer_name, service_type, requested_time, status, breed, notes")
      .eq("requested_date", today).eq("tenant_id", tenantId).neq("status", "cancelled")

    if (businessType === "landscaping") {
      apptQuery = supabase.from("landscaping_projects")
        .select("title, client_name, service_type, scheduled_date, status, notes")
        .eq("scheduled_date", today) as any
    }

    const { data: todayAppts } = await apptQuery
    const apptCount = todayAppts?.length ?? 0

    // Fetch at-risk customers (no call in 45+ days)
    const cutoff45 = new Date(); cutoff45.setDate(cutoff45.getDate() - 45)
    const { data: atRisk } = await supabase.from("customer_profiles")
      .select("name, phone, last_service, last_call_date, visit_count")
      .eq("tenant_id", tenantId)
      .eq("business_type", businessType)
      .lt("last_call_date", cutoff45.toISOString().split("T")[0])
      .order("last_call_date", { ascending: true })
      .limit(10)

    // Fetch recent negative sentiment calls (last 7 days)
    const weekAgo = new Date(); weekAgo.setDate(weekAgo.getDate() - 7)
    const { data: negCalls } = await supabase.from("calls")
      .select("from_number, summary, created_at")
      .eq("tenant_id", tenantId)
      .eq("business_type", businessType)
      .gte("created_at", weekAgo.toISOString())
      .limit(50)

    // Fetch customer profiles for today's appointments to get watchlist items
    const { data: watchProfiles } = await supabase.from("customer_profiles")
      .select("name, pets, notes, last_service")
      .eq("tenant_id", tenantId)
      .eq("business_type", businessType)
      .not("notes", "is", null)
      .limit(20)

    // Find watchlist pets (behavioral notes for today's appts)
    const watchlist: string[] = []
    if (businessType === "grooming" && todayAppts) {
      for (const appt of (todayAppts as any[])) {
        const profile = watchProfiles?.find((p: any) =>
          p.pets?.some((pet: any) => pet.name?.toLowerCase() === appt.dog_name?.toLowerCase())
        )
        if (profile) {
          const pet = profile.pets?.find((pet: any) => pet.name?.toLowerCase() === appt.dog_name?.toLowerCase())
          if (pet?.notes) watchlist.push(`${pet.name} (${appt.requested_time ?? "today"}) — ${pet.notes}`)
        }
      }
    }

    // Fetch call volume trend (last 30 days vs previous 30)
    const thirtyAgo = new Date(); thirtyAgo.setDate(thirtyAgo.getDate() - 30)
    const sixtyAgo = new Date(); sixtyAgo.setDate(sixtyAgo.getDate() - 60)
    const { count: recentCalls } = await supabase.from("calls")
      .select("id", { count: "exact", head: true })
      .eq("tenant_id", tenantId).gte("created_at", thirtyAgo.toISOString())
    const { count: prevCalls } = await supabase.from("calls")
      .select("id", { count: "exact", head: true })
      .eq("tenant_id", tenantId).gte("created_at", sixtyAgo.toISOString()).lt("created_at", thirtyAgo.toISOString())

    const callTrend = prevCalls && prevCalls > 0 ? Math.round(((recentCalls ?? 0) - prevCalls) / prevCalls * 100) : 0

    // Build context for Claude
    const context = `
Business type: ${businessType}
Today's date: ${today}
Today's appointments: ${apptCount}
Appointment details: ${JSON.stringify(todayAppts?.slice(0, 10) ?? [])}
Watchlist (behavioral notes): ${watchlist.join(" | ") || "none"}
Customers at churn risk (45+ days): ${atRisk?.length ?? 0} customers
At-risk details: ${atRisk?.slice(0, 5).map((c: any) => `${c.name || "Unknown"} (last seen: ${c.last_call_date}, was here ${c.visit_count} times)`).join(", ") || "none"}
Recent negative calls: ${negCalls?.filter((c: any) => c.summary?.toLowerCase().includes("unhappy") || c.summary?.toLowerCase().includes("complaint")).length ?? 0}
Call volume trend (vs last month): ${callTrend > 0 ? "+" : ""}${callTrend}%
`.trim()

    const res = await anthropic.messages.create({
      model: "claude-haiku-4-5-20251001",
      max_tokens: 600,
      messages: [{
        role: "user",
        content: `You are the Business Brain for a ${businessType} business. Generate a sharp, actionable morning briefing.

Context:
${context}

Return JSON only:
{
  "greeting": "${greeting}! [one punchy sentence about what kind of day it is]",
  "highlights": ["bullet 1", "bullet 2", "bullet 3"],
  "watchlist": ["item1 if any behavioral notes", "item2"],
  "risks": ["churn risk or slow period warning if any"],
  "insight": "one smart forward-looking observation (upcoming holiday, pattern, opportunity)",
  "actions": [
    {"label": "action the owner can take right now", "type": "retention|schedule|review|sms", "count": 0}
  ]
}

Be direct and specific. No fluff. Max 3 highlights, max 2 risks, max 2 actions.`
      }]
    })

    const text = (res.content[0] as any).text?.trim()
    const match = text.match(/\{[\s\S]*\}/)
    const briefing = match ? JSON.parse(match[0]) : { greeting: `${greeting}!`, highlights: [], watchlist: [], risks: [], insight: "", actions: [] }

    return NextResponse.json({
      briefing,
      stats: {
        todayAppts: apptCount,
        atRiskCount: atRisk?.length ?? 0,
        callTrend,
        watchlistCount: watchlist.length,
      }
    })
  } catch (err: any) {
    return NextResponse.json({ error: friendlyAIError(err) }, { status: 500 })
  }
}
