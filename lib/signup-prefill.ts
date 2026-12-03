// Reads the business description handed over by the public site
// (creaivelabs.com → app.creaivelabs.com/signup?describe=...) and guesses
// the business type from it, so the visitor lands on the details step with
// their words already filled in. Only the description travels in the URL;
// name, phone, email and password are always entered on this page.

export const MAX_DESCRIBE_LEN = 1000

// Ordered: more specific phrases first ("food truck" before "restaurant",
// "dog wash" before "car wash", "nail" before "salon"). Entries match whole
// words; a trailing * marks a stem ("groom*" matches groomer, grooming).
const TYPE_KEYWORDS: [string, string[]][] = [
  ["foodtruck", ["food truck", "food cart", "taco truck"]],
  ["catering", ["cater*"]],
  ["grooming", ["groom*", "dog wash", "pet wash", "dog spa", "pet salon"]],
  ["autodetail", ["detail*", "car wash", "auto detail", "window tint", "tint"]],
  ["auto", ["auto repair", "mechanic", "auto shop", "tires", "towing", "brake", "oil change"]],
  ["landscaping", ["lawn", "landscap*", "mow*", "tree service", "irrigation", "garden*", "yard"]],
  ["plumber", ["plumb*", "hvac", "heating", "cooling", "air condition*", "furnace"]],
  ["contractor", ["contractor", "construction", "remodel*", "roofing", "roofer", "handyman", "renovat*"]],
  ["cleaning", ["clean*", "maid", "janitor", "pressure wash"]],
  ["dental", ["dental", "dentist", "orthodont*"]],
  ["clinic", ["clinic*", "doctor", "medical", "therap*", "chiropract*", "veterinar*", "physio*"]],
  ["nailsalon", ["nail*", "lash*"]],
  ["barbershop", ["barber*"]],
  ["spa", ["spa", "salon", "massage", "wellness", "beauty"]],
  ["gym", ["gym", "fitness", "yoga", "pilates", "personal train*", "crossfit"]],
  ["photography", ["photograph*", "photo studio"]],
  ["tutoring", ["tutor*", "academy", "coaching", "lessons"]],
  ["realestate", ["real estate", "realtor", "property manag*", "broker"]],
  ["restaurant", ["restaurant", "cafe", "café", "baker*", "diner", "pizza", "bistro", "grill", "bar", "brewer*", "kitchen"]],
  ["retail", ["retail", "boutique", "store", "shop"]],
]

const escape = (w: string) => w.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")

const TYPE_PATTERNS: [string, RegExp][] = TYPE_KEYWORDS.map(([type, words]) => [
  type,
  new RegExp(
    words.map((w) => (w.endsWith("*") ? `\\b${escape(w.slice(0, -1))}` : `\\b${escape(w)}\\b`)).join("|"),
    "i",
  ),
])

export function guessBizType(text: string): string {
  for (const [type, re] of TYPE_PATTERNS) {
    if (re.test(text)) return type
  }
  return "other"
}

export function readSignupPrefill(search: string): { description: string; bizType: string } | null {
  const params = new URLSearchParams(search)
  const raw = params.get("describe")
  if (!raw) return null
  const description = raw.trim().slice(0, MAX_DESCRIBE_LEN)
  if (!description) return null
  return { description, bizType: guessBizType(description) }
}

// ─── Draft from the ChatGPT card ───────────────────────────────────────────
// The CreAIve Labs card in ChatGPT collects the store step's fields and saves
// them on the chat service for 30 minutes (services/chat, save_signup_draft).
// Only a one-time code travels in the URL (signup?draft=<code>); the details
// are loaded from the chat service by that code. The login is never part of it.

const CHAT_API = (process.env.NEXT_PUBLIC_CHAT_API_URL ?? "https://chat.creaivelabs.com").replace(/\/$/, "")

export type SignupDraft = {
  storeName: string; bizType: string; street: string; cityStateZip: string
  phone: string; website: string; description: string
}

export function readDraftCode(search: string): string | null {
  const code = new URLSearchParams(search).get("draft") ?? ""
  return /^[A-Za-z0-9_-]{40,64}$/.test(code) ? code : null
}

export async function fetchSignupDraft(code: string): Promise<SignupDraft | null> {
  try {
    const res = await fetch(`${CHAT_API}/v1/signup-draft/${code}`, { cache: "no-store" })
    if (!res.ok) return null
    const d: Record<string, unknown> = await res.json()
    const str = (v: unknown, max: number) => (typeof v === "string" ? v.trim().slice(0, max) : "")
    const description = str(d.description, MAX_DESCRIBE_LEN)
    const given = str(d.business_type, 20)
    return {
      storeName: str(d.store_name, 120),
      // "other" means the card could not tell; the description usually can.
      bizType: given && given !== "other" ? given : guessBizType(description),
      street: str(d.street, 160),
      cityStateZip: str(d.city_state_zip, 120),
      phone: str(d.phone, 40),
      website: str(d.website, 200),
      description,
    }
  } catch {
    return null   // expired, unknown or offline: the visitor simply fills the page in
  }
}
