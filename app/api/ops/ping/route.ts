import { NextResponse } from "next/server"

// No-database endpoint for load, stress and spike tests.
export function GET() {
  return NextResponse.json({ ok: true, ts: Date.now() }, { headers: { "Cache-Control": "no-store" } })
}
