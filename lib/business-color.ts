// Every business gets its own colour, derived from its tenant id so the same business always
// has the same colour everywhere (admin Clients list, its dashboard sidebar, tab bar, buttons).
// Hues are spread with the golden angle so neighbouring ids land far apart on the wheel.

function hash(s: string): number {
  let h = 2166136261
  for (let i = 0; i < s.length; i++) { h ^= s.charCodeAt(i); h = Math.imul(h, 16777619) }
  return h >>> 0
}

export function businessHue(tenantId: string): number {
  return Math.round((hash(tenantId) * 137.508) % 360)
}

/** OKLCH (perceptual lightness, chroma, hue in degrees) to a #rrggbb hex string, clamped to sRGB. */
function oklchToHex(L: number, C: number, h: number): string {
  const a = C * Math.cos((h * Math.PI) / 180), b = C * Math.sin((h * Math.PI) / 180)
  const l = (L + 0.3963377774 * a + 0.2158037573 * b) ** 3
  const m = (L - 0.1055613458 * a - 0.0638541728 * b) ** 3
  const s = (L - 0.0894841775 * a - 1.291485548 * b) ** 3
  const lin = [
    4.0767416621 * l - 3.3077115913 * m + 0.2309699292 * s,
    -1.2684380046 * l + 2.6097574011 * m - 0.3413193965 * s,
    -0.0041960863 * l - 0.7034186147 * m + 1.707614701 * s,
  ]
  return "#" + lin.map((v) => {
    const c = Math.min(1, Math.max(0, v))
    const g = c <= 0.0031308 ? 12.92 * c : 1.055 * c ** (1 / 2.4) - 0.055
    return Math.round(g * 255).toString(16).padStart(2, "0")
  }).join("")
}

/** Hex colour (#rrggbb) for a business. Hex, not oklch(), because shared pages append alpha digits
 *  (accent + "22"). Falls back to a neutral grey when the tenant id is not known yet. */
export function businessColor(tenantId: string | null | undefined): string {
  if (!tenantId) return "#8e8e93"
  // Equal perceived lightness across hues, so every colour passes 4.5:1 with white text.
  return oklchToHex(0.52, 0.16, businessHue(tenantId))
}
