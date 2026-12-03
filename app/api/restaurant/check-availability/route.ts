import { NextRequest, NextResponse } from "next/server"
import { createClient } from "@supabase/supabase-js"

const supabase = createClient(
  process.env.NEXT_PUBLIC_SUPABASE_URL || "https://placeholder.supabase.co",
  process.env.SUPABASE_SERVICE_ROLE_KEY || "placeholder-key"
)

const TABLE_TURN_MINS = 40 // average minutes a party occupies a table

function minsUntilFree(occupiedSince: string): number {
  const elapsed = (Date.now() - new Date(occupiedSince).getTime()) / 60000
  return Math.max(0, Math.ceil(TABLE_TURN_MINS - elapsed))
}

// Best-fit: smallest table with seats >= partySize
function bestFit(tables: any[], partySize: number): any | null {
  const candidates = tables
    .filter(t => t.seats >= partySize)
    .sort((a, b) => a.seats - b.seats)
  return candidates[0] ?? null
}

// Smart wait-time algorithm:
// Simulates table assignments for everyone ahead in the waitlist,
// then finds when a suitable table opens up for the current caller.
function estimateWait(
  occupiedTables: any[],
  waitlistAhead: any[],
  partySize: number
): { waitMins: number; position: number } {
  const position = waitlistAhead.length + 1

  // Build a mutable list of "table release times" (minutes from now)
  // Only include tables that can fit the relevant party sizes
  const tableSlots = occupiedTables.map(t => ({
    seats: t.seats,
    freeAt: minsUntilFree(t.occupied_since ?? new Date().toISOString()),
  }))

  // Simulate each waitlist party ahead claiming their best-fit table
  for (const w of waitlistAhead) {
    let bestIdx = -1
    for (let i = 0; i < tableSlots.length; i++) {
      const s = tableSlots[i]
      if (s.seats < w.party_size) continue
      if (bestIdx === -1) { bestIdx = i; continue }
      const best = tableSlots[bestIdx]
      if (s.seats < best.seats || (s.seats === best.seats && s.freeAt < best.freeAt)) bestIdx = i
    }
    if (bestIdx === -1) continue
    tableSlots[bestIdx] = { ...tableSlots[bestIdx], freeAt: tableSlots[bestIdx].freeAt + TABLE_TURN_MINS }
  }

  // Now find best available slot for current caller
  const mySlot = tableSlots
    .filter(s => s.seats >= partySize)
    .sort((a, b) => a.seats - b.seats || a.freeAt - b.freeAt)[0]

  const waitMins = mySlot ? mySlot.freeAt : position * TABLE_TURN_MINS
  return { waitMins: Math.ceil(waitMins), position }
}

async function getTenantByPhone(phone: string): Promise<string | null> {
  const digits = phone.replace(/\D/g, "")
  const normalized = digits.length === 10 ? `+1${digits}` : `+${digits}`
  const { data } = await supabase
    .from("tenants").select("id")
    .or(`phone.eq.${phone},phone.eq.${normalized}`)
    .limit(1).single()
  return data?.id ?? null
}

export async function POST(req: NextRequest) {
  // Called by the phone agent's tool: the same shared secret as the other Retell tools, when configured.
  const toolSecret = (process.env.RETELL_TOOL_SECRET ?? "").replace(/\\n/g, "").trim()
  if (toolSecret && req.headers.get("x-retell-secret") !== toolSecret) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 })
  }
  try {
    const body = await req.json()
    const args = body.args ?? body
    const toNumber: string = body.call?.to_number ?? args.restaurant_phone ?? ""
    const partySize: number = Math.max(1, parseInt(args.party_size ?? "2", 10))

    const tenantId = await getTenantByPhone(toNumber)
    if (!tenantId) return NextResponse.json({ available: false, message: "Restaurant not found." })

    // All tables for this tenant
    const { data: allTables } = await supabase
      .from("restaurant_tables")
      .select("id,table_number,seats,section,status,occupied_since")
      .eq("tenant_id", tenantId)
      .order("seats", { ascending: true })

    const tables = allTables ?? []
    const availableTables = tables.filter(t => t.status === "available")
    const occupiedTables = tables.filter(t => t.status === "occupied" && t.occupied_since)

    // Try to find best-fit available table
    const bestTable = bestFit(availableTables, partySize)

    if (bestTable) {
      return NextResponse.json({
        available: true,
        table_number: bestTable.table_number,
        seats: bestTable.seats,
        section: bestTable.section,
        message: `Yes, we have a table for ${partySize}. I can book that for you right now.`,
      })
    }

    // No table available — calculate smart wait time
    const { data: waitlistAhead } = await supabase
      .from("restaurant_waitlist")
      .select("id,party_size,added_at")
      .eq("tenant_id", tenantId)
      .eq("status", "waiting")
      .order("added_at", { ascending: true })

    const { waitMins, position } = estimateWait(
      occupiedTables,
      waitlistAhead ?? [],
      partySize
    )

    const waitText = waitMins <= 5
      ? "just a few minutes"
      : waitMins < 60
      ? `about ${waitMins} minutes`
      : `about ${Math.round(waitMins / 60)} hour${waitMins >= 120 ? "s" : ""}`

    const positionText = position === 1 ? "first" : position === 2 ? "second" : position === 3 ? "third" : `number ${position}`

    return NextResponse.json({
      available: false,
      queue_position: position,
      estimated_wait_mins: waitMins,
      message: `We do not have a table for ${partySize} available right now. The estimated wait is ${waitText} and you would be ${positionText} on the waitlist. Would you like me to add you?`,
    })
  } catch (err: any) {
    console.error("check-availability error:", err)
    return NextResponse.json({ error: err.message }, { status: 500 })
  }
}

export async function GET(req: NextRequest) {
  const { searchParams } = new URL(req.url)
  const tenantId = searchParams.get("tenantId")
  const partySize = parseInt(searchParams.get("partySize") ?? "2")
  if (!tenantId) return NextResponse.json({ error: "tenantId required" }, { status: 400 })

  const { data: allTables } = await supabase
    .from("restaurant_tables")
    .select("table_number,seats,section,status,occupied_since")
    .eq("tenant_id", tenantId)
    .order("seats", { ascending: true })

  const tables = allTables ?? []
  const bestTable = bestFit(tables.filter(t => t.status === "available"), partySize)

  if (bestTable) {
    return NextResponse.json({
      available: true,
      best_table: bestTable,
      message: `Table ${bestTable.table_number} is available for ${partySize} (${bestTable.seats} seats)`,
      all_tables: tables,
    })
  }

  const occupiedTables = tables.filter(t => t.status === "occupied" && t.occupied_since)
  const { data: waitlistAhead } = await supabase
    .from("restaurant_waitlist")
    .select("id,party_size,added_at")
    .eq("tenant_id", tenantId)
    .eq("status", "waiting")
    .order("added_at", { ascending: true })

  const { waitMins, position } = estimateWait(occupiedTables, waitlistAhead ?? [], partySize)
  const waitText = waitMins <= 5 ? "just a few minutes" : waitMins < 60 ? `about ${waitMins} minutes` : `about ${Math.round(waitMins / 60)} hour${waitMins >= 120 ? "s" : ""}`
  const positionText = position === 1 ? "first" : position === 2 ? "second" : position === 3 ? "third" : `number ${position}`

  return NextResponse.json({
    available: false,
    best_table: null,
    queue_position: position,
    estimated_wait_mins: waitMins,
    message: `No table for ${partySize} available. Estimated wait: ${waitText}. Queue position: ${positionText}.`,
    all_tables: tables,
  })
}
