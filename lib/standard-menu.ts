// One menu order for every business dashboard, web and iOS app alike (the app loads the web app).
//   Today      Overview, Ask your business, Setup guide, live numbers
//   Work       the trade's own screens (orders, jobs, appointments...), in the dashboard's own order
//   Customers  AI calls, inbox, customers, loyalty, win-back, reviews
//   Marketing  marketing and ads, text campaigns, website and listings
//   Money      invoices, payments, expenses, reports
//   Team       staff, time cards, crew
// Shared items get the same name everywhere. Nothing is dropped: anything not recognised stays in Work.
import type { ShellNavGroup, ShellNavItem } from "@/components/shell/AppShell"

type Section = "Today" | "Work" | "Customers" | "Marketing" | "Money" | "Team"
export const SECTION_ORDER: Section[] = ["Today", "Work", "Customers", "Marketing", "Money", "Team"]

// [section, standard label or null to keep the dashboard's own, pattern on "<last path segment> <label>"]
// First match wins; position in this list is the order inside the section.
const RULES: [Section, string | null, RegExp][] = [
  ["Today", "Overview", /^__root__/],
  ["Today", "Ask your business", /\bbrain\b|business brain|ask your business/],
  ["Today", "Setup guide", /^setup\b|setup guide|onboarding|your setup/],
  ["Today", "Automations", /^automations\b/],
  ["Today", null, /^(sales|live-sales|live-revenue|revenue)\b|live sales|live revenue/],

  ["Customers", "AI calls", /^(calls|call-logs|ai-calls)\b|call logs|ai calls/],
  ["Customers", null, /^(enquiries|inquiries|inbox|messages|leads)\b/],
  ["Customers", null, /^(customers|clients|patients|guests|members|customer-profiles|pet-profiles|owners)\b/],
  ["Customers", "Loyalty", /^loyalty\b/],
  ["Customers", "Win-back", /^(retention|win-back)\b|win-back/],
  ["Customers", null, /^(referrals?|referral-program)\b/],
  ["Customers", "Reviews", /^reviews?\b/],

  ["Marketing", "Marketing and ads", /^marketing\b/],
  ["Marketing", "Text campaigns", /^(sms|text-campaigns|campaigns|broadcasts)\b|sms campaigns/],
  ["Marketing", null, /^(social|ads|content|website|listings|festival-planner)\b/],

  ["Money", null, /^(invoices?|billing|payments?|deposits|deposits-&-balances|quotes?|estimates?)\b/],
  ["Money", "Expenses", /^expenses\b/],
  ["Money", "Reports", /^(analytics|reports?|insights|performance-analytics)\b/],

  ["Team", null, /^(staff|team|crew|employees|technicians|artists|stylists|groomers|trainers|instructors)\b/],
  ["Team", "Time cards", /^(timecards|time-cards|timeclock)\b/],
  ["Team", null, /^timesheets\b/],
  ["Team", null, /^(payroll|commissions)\b/],
]

function classify(it: ShellNavItem): { section: Section; rank: number; label: string } {
  const parts = it.href.split("?")[0].replace(/\/+$/, "").split("/").filter(Boolean)
  // "/dashboard/<name>" is the dashboard's home page. Only the path decides: some menus mark other links
  // "exact" too (Marketing in five dashboards), and those were wrongly turned into a second Overview.
  const seg = parts.length <= 2 ? "__root__" : parts[parts.length - 1]
  const key = `${seg.toLowerCase()} ${it.label.toLowerCase()}`
  for (let i = 0; i < RULES.length; i++) {
    const [section, label, re] = RULES[i]
    if (re.test(key)) return { section, rank: i, label: label ?? it.label }
  }
  return { section: "Work", rank: 1000, label: it.label }
}

/** Reorders any dashboard menu into the standard sections. Original order breaks ties, so a dashboard's
 *  Work screens keep the order its owner is used to. Sections with no items are left out. */
export function standardMenu(nav: ShellNavGroup[]): ShellNavGroup[] {
  const seen = new Set<string>()
  const placed = nav.flatMap((g) => g.items).filter((it) => !seen.has(it.href) && seen.add(it.href))
    .map((it, i) => ({ it, i, ...classify(it) }))
  return SECTION_ORDER.map((section) => ({
    label: section,
    items: placed.filter((p) => p.section === section)
      .sort((a, b) => a.rank - b.rank || a.i - b.i)
      // Two different pages must never share a name: the second keeps its own label.
      .map((p, _i, arr) => ({ ...p.it, label: arr.some((q) => q !== p && q.label === p.label && q.i < p.i) ? p.it.label : p.label })),
  })).filter((g) => g.items.length > 0)
}
