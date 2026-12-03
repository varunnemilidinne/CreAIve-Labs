import { createClient } from "@supabase/supabase-js"
import { intelligence } from "@/lib/intelligence"
const supabase = createClient(
  process.env.NEXT_PUBLIC_SUPABASE_URL || "https://placeholder.supabase.co",
  process.env.SUPABASE_SERVICE_ROLE_KEY || "placeholder-key"
)
const anthropic = intelligence("customer-memory")

type BusinessType = "grooming" | "restaurant" | "landscaping" | "contractor" | "spa" | "clinic"

const PROMPTS: Record<BusinessType, string> = {
  grooming: `Extract customer profile info from this grooming salon call transcript.

Return JSON only — no extra text:
{
  "name": "customer's name or empty string",
  "pets": [{"name": "pet name", "breed": "breed or empty", "notes": "health, behavioral, or care notes"}],
  "preferences": "scheduling or groomer preferences",
  "last_service": "service type e.g. Full Groom, Bath Only, Nail Trim",
  "notes": "anything else worth remembering"
}`,

  restaurant: `Extract customer profile info from this restaurant phone call transcript.

Return JSON only — no extra text:
{
  "name": "customer's full name or empty string",
  "pets": [],
  "preferences": "dietary restrictions, favourite dishes, or seating preferences",
  "last_service": "what they ordered (e.g. 1x Mango Lassi, 2x Chicken Biryani)",
  "notes": "memorable facts only: regular customer, birthday, large party, allergy, special request. Leave empty string if nothing notable. Do NOT include phone numbers, pickup times, order totals, or prices."
}`,

  landscaping: `Extract customer profile info from this landscaping service phone call transcript.

Return JSON only — no extra text:
{
  "name": "customer's name or empty string",
  "pets": [],
  "preferences": "scheduling preferences or special requests",
  "last_service": "service type e.g. Lawn Mowing, Irrigation, Cleanup, Landscaping",
  "notes": "address details, recurring schedule, anything worth remembering"
}`,

  contractor: `Extract customer profile info from this contractor/home services phone call transcript.

Return JSON only — no extra text:
{
  "name": "customer's name or empty string",
  "pets": [],
  "preferences": "timing preferences or material preferences",
  "last_service": "job type e.g. Roof Repair, Kitchen Remodel, Plumbing",
  "notes": "address, project scope, budget hints, anything worth remembering"
}`,

  spa: `Extract customer profile info from this spa or wellness center phone call transcript.

Return JSON only — no extra text:
{
  "name": "customer's full name or empty string",
  "pets": [],
  "preferences": "service preferences, therapist preferences, or scheduling notes",
  "last_service": "service type e.g. Swedish Massage, Deep Tissue, Facial, Manicure",
  "notes": "allergies, sensitivities, special requests, anything worth remembering"
}`,

  clinic: `Extract patient profile info from this medical clinic phone call transcript.

Return JSON only — no extra text:
{
  "name": "patient's full name or empty string",
  "pets": [],
  "preferences": "scheduling preferences or doctor preferences",
  "last_service": "visit type e.g. Consultation, Annual Checkup, Vaccination, Blood Test",
  "notes": "insurance info, allergies, conditions, or anything clinically relevant"
}`,
}

export async function extractCustomerProfile(transcript: string, businessType: BusinessType) {
  if (!transcript || transcript.length < 30) return null
  try {
    const res = await anthropic.messages.create({
      model: "claude-haiku-4-5-20251001",
      max_tokens: 500,
      messages: [{
        role: "user",
        content: `${PROMPTS[businessType]}\n\nIf no useful info found for a field, use empty string or empty array.\n\nTranscript:\n${transcript.slice(0, 3000)}`,
      }],
    })
    const text = (res.content[0] as any).text?.trim()
    const match = text.match(/\{[\s\S]*\}/)
    if (match) return JSON.parse(match[0])
    return null
  } catch { return null }
}

function normalizePhone(phone: string): string {
  if (!phone) return phone
  const digits = phone.replace(/\D/g, "")
  if (digits.length === 11 && digits.startsWith("1")) return `+${digits}`
  if (digits.length === 10) return `+1${digits}`
  return phone.startsWith("+") ? phone : `+${digits}`
}

export async function upsertCustomerProfile(
  phone: string,
  tenantId: string | null,
  businessType: BusinessType,
  profile: any
) {
  if (!phone || !profile || !tenantId) return
  const normalizedPhone = normalizePhone(phone)
  try {
    const { data: existing } = await supabase
      .from("customer_profiles")
      .select("*")
      .eq("phone", normalizedPhone)
      .eq("tenant_id", tenantId)
      .maybeSingle()

    if (existing) {
      const existingPets: any[] = existing.pets ?? []
      const newPets: any[] = profile.pets ?? []
      const mergedPets = [...existingPets]
      for (const pet of newPets) {
        if (!pet.name) continue
        const idx = mergedPets.findIndex((p: any) => p.name?.toLowerCase() === pet.name.toLowerCase())
        if (idx >= 0) {
          if (pet.notes && !mergedPets[idx].notes?.includes(pet.notes))
            mergedPets[idx].notes = [mergedPets[idx].notes, pet.notes].filter(Boolean).join("; ")
          if (pet.breed && !mergedPets[idx].breed) mergedPets[idx].breed = pet.breed
        } else {
          mergedPets.push(pet)
        }
      }

      const mergedPrefs = [...new Set([existing.preferences, profile.preferences].filter(Boolean))].join("; ")
      // Only append new notes if they add something not already in the existing notes
      const newNote = (profile.notes || "").trim()
      const existingNote = (existing.notes || "").trim()
      const mergedNotes = (newNote && !existingNote.includes(newNote))
        ? [existingNote, newNote].filter(Boolean).join(" | ")
        : existingNote

      await supabase.from("customer_profiles").update({
        name: profile.name || existing.name,
        pets: mergedPets,
        preferences: mergedPrefs || null,
        last_service: profile.last_service || existing.last_service,
        notes: mergedNotes || null,
        business_type: businessType,
        visit_count: (existing.visit_count ?? 0) + 1,
        last_call_date: new Date().toISOString().split("T")[0],
        updated_at: new Date().toISOString(),
      }).eq("id", existing.id)
    } else {
      await supabase.from("customer_profiles").insert([{
        phone: normalizedPhone,
        tenant_id: tenantId,
        business_type: businessType,
        name: profile.name || null,
        pets: profile.pets ?? [],
        preferences: profile.preferences || null,
        last_service: profile.last_service || null,
        notes: profile.notes || null,
        visit_count: 1,
        last_call_date: new Date().toISOString().split("T")[0],
      }])
    }
  } catch (err) {
    console.error("upsertCustomerProfile error:", err)
  }
}
