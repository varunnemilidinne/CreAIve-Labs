import { NextRequest } from "next/server"
import { admin, errorResponse, OSError, osAuth } from "@/lib/os/server"

export const dynamic = "force-dynamic"
const MAX = 10 * 1024 * 1024

// POST /api/os/files (multipart "file", images only) -> {path}
export async function POST(req: NextRequest) {
  try {
    const ctx = await osAuth(req)
    const form = await req.formData()
    const file = form.get("file")
    if (!(file instanceof File)) throw new OSError("No file")
    if (!/^image\/(jpeg|png|webp|heic|heif)$/.test(file.type)) throw new OSError("Photos only (JPEG, PNG, WebP, HEIC)")
    if (file.size > MAX) throw new OSError("Photo is larger than 10 MB")
    const name = file.name.toLowerCase().replace(/[^\w.-]+/g, "-").slice(-60) || "photo"
    const path = `${ctx.tenantId}/${crypto.randomUUID().slice(0, 8)}-${name}`
    const { error } = await admin().storage.from("os-files").upload(path, file, { contentType: file.type })
    if (error) throw new OSError(error.message, 500)
    return Response.json({ path })
  } catch (e) { return errorResponse(e) }
}

// GET /api/os/files?path=<tenant>/<file> -> {url} (signed, 1 hour)
export async function GET(req: NextRequest) {
  try {
    const ctx = await osAuth(req)
    const path = req.nextUrl.searchParams.get("path") ?? ""
    if (!path.startsWith(`${ctx.tenantId}/`) || path.includes("..")) throw new OSError("Not found", 404)
    const { data, error } = await admin().storage.from("os-files").createSignedUrl(path, 3600)
    if (error || !data) throw new OSError("Not found", 404)
    return Response.json({ url: data.signedUrl })
  } catch (e) { return errorResponse(e) }
}
