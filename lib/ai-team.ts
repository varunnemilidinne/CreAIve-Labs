// The AI team shared in every system (the six helpers on the website). Every business gets all six,
// switched on from day one; an owner can hide the ones they do not use from Features in the account menu.
// Hiding only removes menu items. Pages, data and automations are untouched, and switching back on
// brings everything back.
import type { ShellNavItem } from "@/components/shell/AppShell"

export type HelperKey = "receptionist" | "marketer" | "customers" | "brain" | "backoffice" | "team"

export const AI_TEAM: { key: HelperKey; label: string; desc: string }[] = [
  { key: "receptionist", label: "AI receptionist", desc: "Answers every call, books, takes orders" },
  { key: "marketer", label: "AI marketer", desc: "Posts, ads, text campaigns" },
  { key: "customers", label: "AI customer manager", desc: "Loyalty, win-back, reviews" },
  { key: "brain", label: "Business Brain", desc: "Morning briefing, answers from your records" },
  { key: "backoffice", label: "Back-office clerk", desc: "Receipts, prep lists, waste log" },
  { key: "team", label: "Staff and crew tools", desc: "Staff logins, time cards, schedules" },
]

const RULES: [HelperKey, RegExp][] = [
  ["receptionist", /^(calls|call-logs|ai-calls|enquiries|inquiries|inbox)$/],
  ["marketer", /^(marketing|sms|text-campaigns|campaigns|broadcasts|social|ads|content)$/],
  ["customers", /^(loyalty|retention|win-back|referrals?|referral-program|reviews?|referrals-&-reviews)$/],
  ["brain", /^brain$/],
  ["backoffice", /^(expenses|prep|prep-sheet|waste|waste-log)$/],
  ["team", /^(staff|team|crew|timecards|time-cards|timesheets|timeclock|artists|therapists|technicians)$/],
]

/** Which helper a menu item belongs to, or null for the business's own screens (never hidden). */
export function helperOf(it: Pick<ShellNavItem, "href">): HelperKey | null {
  const parts = it.href.split("?")[0].replace(/\/+$/, "").split("/").filter(Boolean)
  if (parts.length <= 2) return null
  const seg = parts[parts.length - 1].toLowerCase()
  return RULES.find(([, re]) => re.test(seg))?.[0] ?? null
}

export const HELPER_KEYS = AI_TEAM.map((h) => h.key)
