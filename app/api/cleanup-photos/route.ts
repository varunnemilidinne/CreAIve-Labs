import { NextRequest, NextResponse } from "next/server"
import { createClient } from "@supabase/supabase-js"

const supabase = createClient(
  process.env.NEXT_PUBLIC_SUPABASE_URL || "https://placeholder.supabase.co",
  process.env.SUPABASE_SERVICE_ROLE_KEY || "placeholder-key"
)

export async function GET(req: NextRequest) {
  // Verify cron secret so only Vercel can call this
  const auth = req.headers.get("authorization")
  if (auth !== `Bearer ${process.env.CRON_SECRET}`) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 })
  }

  const cutoff = new Date(Date.now() - 48 * 60 * 60 * 1000).toISOString()

  // Get all photos older than 48 hours
  const { data: oldPhotos, error } = await supabase
    .from("job_photos")
    .select("id, storage_path")
    .lt("created_at", cutoff)

  if (error) return NextResponse.json({ error: error.message }, { status: 500 })
  if (!oldPhotos || oldPhotos.length === 0) {
    return NextResponse.json({ deleted: 0 })
  }

  // Delete from Supabase Storage
  const paths = oldPhotos.map(p => p.storage_path)
  await supabase.storage.from("job-photos").remove(paths)

  // Delete records from DB
  const ids = oldPhotos.map(p => p.id)
  await supabase.from("job_photos").delete().in("id", ids)

  console.log(`Cleaned up ${oldPhotos.length} photos older than 48 hours`)
  return NextResponse.json({ deleted: oldPhotos.length })
}
