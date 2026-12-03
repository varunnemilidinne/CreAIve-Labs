export function friendlyAIError(err: any): string {
  const raw: string = err?.message || err?.error?.message || String(err) || ""
  if (raw.includes("credit balance") || raw.includes("too low") || raw.includes("billing") || raw.includes("purchase credits")) {
    return "AI credits exhausted — go to console.anthropic.com → Billing to top up, then try again."
  }
  if (raw.includes("invalid x-api-key") || raw.includes("Could not resolve authentication") || err?.status === 401) {
    return "Anthropic API key is invalid — check ANTHROPIC_API_KEY in your Vercel env vars."
  }
  if (raw.includes("overloaded") || err?.status === 529) {
    return "Anthropic is temporarily overloaded — please try again in a moment."
  }
  if (raw.includes("rate limit") || err?.status === 429) {
    return "AI rate limit hit — please wait a few seconds and try again."
  }
  return raw || "AI request failed — please try again."
}
