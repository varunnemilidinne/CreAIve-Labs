// Human category for any business, so the admin never sees "Other" or raw keys like "home_cleaning".
// Works for every business, including new ones, with no stored field: it reads the stored business_type,
// and when that is missing or "other" it reads the business name. business_type itself is NOT changed,
// because it also decides which dashboard a business opens.

export type CategoryGroup =
  | "Food and drink" | "Beauty and grooming" | "Health and fitness" | "Home services"
  | "Automotive" | "Pets" | "Education" | "Creative" | "Retail" | "Professional services" | "Local business"

export interface BusinessCategory { label: string; group: CategoryGroup }

type Rule = { label: string; group: CategoryGroup; types: string[]; words: RegExp }

// Order matters: the first rule whose type or name pattern matches wins.
const RULES: Rule[] = [
  { label: "Food truck", group: "Food and drink", types: ["foodtruck", "food truck", "food_truck"], words: /\bfood ?truck|\btruck\b.*\b(taco|food|eats)|\bstreet food/ },
  { label: "Restaurant", group: "Food and drink", types: ["restaurant"], words: /restaurant|kitchen|\bgrill|\bbistro|\bdiner|\beatery|\bbbq|\bpizza|\btaco|\bsushi|\bcurry|\bbiryani|\bmangoes?\b/ },
  { label: "Cafe and bakery", group: "Food and drink", types: ["cafe", "bakery", "coffee"], words: /\bcaf[eé]|\bcoffee|\bbakery|\bbakes?\b|\bpatisserie|\bdonut/ },
  { label: "Grocery", group: "Retail", types: ["grocery", "indiabazar"], words: /\bgrocer|\bbazaa?r|\bmarket\b|\bmart\b|\bsupermarket/ },
  { label: "Dental", group: "Health and fitness", types: ["dental", "dentist"], words: /dental|dentist|\bsmile\b|orthodont/ },
  { label: "Medical clinic", group: "Health and fitness", types: ["clinic", "medical"], words: /clinic|medical|health ?care|\bchiro|physio|\bpharmacy|urgent care|\bmd\b/ },
  { label: "Fitness", group: "Health and fitness", types: ["gym", "fitness", "r22"], words: /\bgym\b|fitness|crossfit|\byoga|pilates|training|\bboxing|martial|\bmma\b/ },
  { label: "Spa and wellness", group: "Beauty and grooming", types: ["spa", "wellness"], words: /\bspa\b|wellness|massage|\bnails?\b|\blash|\bbrow/ },
  { label: "Barbershop and salon", group: "Beauty and grooming", types: ["barbershop", "barber", "salon", "hair"], words: /barber|\bcuts?\b|\bsalon|\bhair|\bfade/ },
  { label: "Tattoo studio", group: "Beauty and grooming", types: ["tattoo"], words: /tattoo|\binks?\b|piercing/ },
  { label: "Pet grooming", group: "Pets", types: ["grooming", "pet_grooming"], words: /groom|\bwoof|\bpaws?\b.*(spa|groom)/ },
  { label: "Dog walking", group: "Pets", types: ["dog_walking"], words: /dog ?walk|\bwalks\b|pet ?sit/ },
  { label: "Plumbing", group: "Home services", types: ["plumb", "plumbing", "plumber"], words: /plumb|\bdrain|\bpipes?\b|rooter/ },
  { label: "Heating and cooling", group: "Home services", types: ["hvac"], words: /hvac|heating|cooling|\bair ?con|\bcoolair|furnace/ },
  { label: "Electrical", group: "Home services", types: ["electrical", "electrician"], words: /electric/ },
  { label: "Home cleaning", group: "Home services", types: ["home_cleaning", "cleaning", "maid"], words: /clean|\bmaids?\b|janitor/ },
  { label: "Landscaping", group: "Home services", types: ["landscaping", "lawn"], words: /landscap|\blawn|garden|\btree\b|\bmow/ },
  { label: "Pool service", group: "Home services", types: ["pool_service", "pool"], words: /\bpools?\b/ },
  { label: "Roofing", group: "Home services", types: ["roofing"], words: /roof/ },
  { label: "Pest control", group: "Home services", types: ["pest_control"], words: /\bpest|extermin|termite/ },
  { label: "Moving", group: "Home services", types: ["moving", "movers"], words: /\bmov(ing|ers)\b/ },
  { label: "Contractor", group: "Home services", types: ["contractor", "construction", "handyman"], words: /contract|construct|remodel|handyman|renovat|builders?\b|homepro/ },
  { label: "Auto body and repair", group: "Automotive", types: ["auto", "auto_repair", "collision"], words: /collision|auto ?body|\bauto\b|mechanic|\btires?\b|car ?wash|detailing|\bmotors?\b/ },
  { label: "Tutoring and learning", group: "Education", types: ["tutoring", "education", "school"], words: /learning|tutor|academy|\bschool|education|\bprep\b|lessons/ },
  { label: "Photography", group: "Creative", types: ["photography", "photo"], words: /photo|studio\b.*(photo|portrait)|portrait/ },
  { label: "Events", group: "Creative", types: ["events", "wedding"], words: /\bevents?\b|wedding|\bdj\b|catering/ },
  { label: "Retail store", group: "Retail", types: ["retail", "boutique"], words: /\bshop\b|\bstore\b|boutique|\boutlet/ },
  { label: "Real estate", group: "Professional services", types: ["real_estate"], words: /realty|real estate|properties/ },
  { label: "Accounting and tax", group: "Professional services", types: ["accounting"], words: /account|\btax\b|bookkeep|\bcpa\b/ },
  { label: "Legal", group: "Professional services", types: ["legal", "law"], words: /\blaw\b|legal|attorney/ },
]

const VAGUE = new Set(["", "other", "others", "universal", "general", "business", "custom", "unknown"])

function humanize(key: string): string {
  const s = key.replace(/[_-]+/g, " ").trim().toLowerCase()
  return s.charAt(0).toUpperCase() + s.slice(1)
}

/** Category for a business. tradeLabel (from a generated blueprint) wins when present. */
export function businessCategory(t: { business_type?: string | null; name?: string | null; tradeLabel?: string | null }): BusinessCategory {
  const type = (t.business_type ?? "").trim().toLowerCase()
  const name = (t.name ?? "").toLowerCase()
  const trade = (t.tradeLabel ?? "").trim().toLowerCase()

  // 1. A known stored type.
  if (!VAGUE.has(type)) {
    const r = RULES.find((x) => x.types.includes(type))
    if (r) return { label: r.label, group: r.group }
  }
  // 2. The generated trade label, then the stored type, then the name, read as words.
  for (const text of [trade, VAGUE.has(type) ? "" : type.replace(/_/g, " "), name]) {
    if (!text) continue
    const r = RULES.find((x) => x.words.test(text))
    if (r) return { label: r.label, group: r.group }
  }
  // 3. A specific stored type we have no rule for yet: show it readably rather than hiding it.
  if (!VAGUE.has(type)) return { label: humanize(type), group: "Local business" }
  if (trade) return { label: humanize(trade), group: "Local business" }
  return { label: "Local business", group: "Local business" }
}
