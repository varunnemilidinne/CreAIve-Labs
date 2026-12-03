// Embeddings for the creAIve knowledge engine: Supabase's built-in gte-small
// model (384 dimensions, normalized, mean-pooled). No external vendor or key.
// Auth: header x-embed-secret must equal the EMBED_FUNCTION_SECRET secret.
/// <reference types="https://esm.sh/@supabase/functions-js/src/edge-runtime.d.ts" />

const session = new Supabase.ai.Session("gte-small")
const MAX_INPUTS = 64
const MAX_CHARS = 8000

Deno.serve(async (req) => {
  if (req.method !== "POST") return new Response("Method not allowed", { status: 405 })
  const secret = Deno.env.get("EMBED_FUNCTION_SECRET") ?? ""
  if (!secret || req.headers.get("x-embed-secret") !== secret) return new Response("Unauthorized", { status: 401 })
  let body: { input?: unknown }
  try { body = await req.json() } catch { return Response.json({ error: "invalid json" }, { status: 400 }) }
  const input = Array.isArray(body.input) ? body.input : typeof body.input === "string" ? [body.input] : null
  if (!input || input.length === 0 || input.length > MAX_INPUTS || input.some((t) => typeof t !== "string")) {
    return Response.json({ error: `input must be 1-${MAX_INPUTS} strings` }, { status: 400 })
  }
  const embeddings: number[][] = []
  for (const text of input as string[]) {
    const out = await session.run(text.slice(0, MAX_CHARS), { mean_pool: true, normalize: true })
    embeddings.push(Array.from(out as number[]))
  }
  return Response.json({ model: "gte-small", dimensions: 384, embeddings })
})
