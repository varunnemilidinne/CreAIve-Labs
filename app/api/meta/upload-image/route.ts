import { NextRequest, NextResponse } from "next/server"
import { createClient } from "@supabase/supabase-js"
import { requireAuth } from "@/lib/api-auth"

export const maxDuration = 30

const supabase = createClient(
  process.env.NEXT_PUBLIC_SUPABASE_URL || "https://placeholder.supabase.co",
  process.env.SUPABASE_SERVICE_ROLE_KEY || "placeholder-key"
)

export async function POST(req: NextRequest) {
  const auth = await requireAuth(req)
  if (!auth?.tenantId) return NextResponse.json({ error: "Unauthorized" }, { status: 401 })

  const { data } = await supabase.from("tenants")
    .select("meta_access_token, meta_ad_account_id")
    .eq("id", auth.tenantId).single()

  if (!data?.meta_access_token) return NextResponse.json({ error: "Meta not connected" }, { status: 400 })
  if (!data?.meta_ad_account_id) return NextResponse.json({ error: "No ad account linked" }, { status: 400 })

  const formData = await req.formData()
  const file = formData.get("image") as File | null
  if (!file) return NextResponse.json({ error: "No image provided" }, { status: 400 })

  const metaForm = new FormData()
  metaForm.append("filename", file, file.name)
  metaForm.append("access_token", data.meta_access_token)

  const res = await fetch(
    `https://graph.facebook.com/v19.0/${data.meta_ad_account_id}/adimages`,
    { method: "POST", body: metaForm }
  )
  const json = await res.json()

  if (json.error) return NextResponse.json({ error: json.error.message }, { status: 400 })

  const imageEntry = Object.values(json.images ?? {})[0] as any
  if (!imageEntry?.hash) return NextResponse.json({ error: "Upload failed — no hash returned" }, { status: 400 })

  return NextResponse.json({ hash: imageEntry.hash, url: imageEntry.url })
}
