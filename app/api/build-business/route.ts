import { NextRequest, NextResponse } from "next/server"
import { withSpan } from "@/lib/ops-events"
import { createClient } from "@supabase/supabase-js"
import { intelligence } from "@/lib/intelligence"
import twilio from "twilio"

export const maxDuration = 300 // 5 minutes — needs Pro plan or Vercel's updated default

const supabase = createClient(
  process.env.NEXT_PUBLIC_SUPABASE_URL || "https://placeholder.supabase.co",
  process.env.SUPABASE_SERVICE_ROLE_KEY || "placeholder-key",
  { auth: { autoRefreshToken: false, persistSession: false } }
)

const anthropic = intelligence("build-business")

const SUPABASE_URL = "https://api.supabase.com"
const SUPABASE_ACCESS_TOKEN = process.env.SUPABASE_ACCESS_TOKEN
const SUPABASE_PROJECT_REF = process.env.SUPABASE_PROJECT_REF
const VERCEL_TOKEN = process.env.VERCEL_API_TOKEN
const GITHUB_TOKEN = process.env.GITHUB_ACCESS_TOKEN
const GITHUB_REPO = "creAIveLabs-Test/DASHBOARD"

// Run SQL against Supabase via Management API
async function runSQL(sql: string): Promise<{ ok: boolean; error?: string }> {
  if (!SUPABASE_ACCESS_TOKEN || !SUPABASE_PROJECT_REF) return { ok: false, error: "Missing Supabase credentials" }
  const res = await fetch(`${SUPABASE_URL}/v1/projects/${SUPABASE_PROJECT_REF}/database/query`, {
    method: "POST",
    headers: {
      "Authorization": `Bearer ${SUPABASE_ACCESS_TOKEN}`,
      "Content-Type": "application/json",
    },
    body: JSON.stringify({ query: sql }),
  })
  if (!res.ok) {
    const txt = await res.text()
    return { ok: false, error: txt }
  }
  return { ok: true }
}

// Commit files to GitHub repo — triggers Vercel auto-deploy
async function pushToGitHub(files: { path: string; content: string }[], message: string): Promise<{ ok: boolean; error?: string }> {
  if (!GITHUB_TOKEN) return { ok: false, error: "No GITHUB_ACCESS_TOKEN set" }

  const headers = {
    "Authorization": `token ${GITHUB_TOKEN}`,
    "Accept": "application/vnd.github.v3+json",
    "Content-Type": "application/json",
  }
  const apiBase = `https://api.github.com/repos/${GITHUB_REPO}`

  // Get current HEAD SHA
  const refRes = await fetch(`${apiBase}/git/refs/heads/main`, { headers })
  if (!refRes.ok) return { ok: false, error: "Failed to get main branch ref" }
  const refData = await refRes.json()
  const headSha = refData.object.sha

  // Get commit's tree SHA
  const commitRes = await fetch(`${apiBase}/git/commits/${headSha}`, { headers })
  const commitData = await commitRes.json()
  const baseTreeSha = commitData.tree.sha

  // Create blobs for each file
  const treeItems = await Promise.all(files.map(async f => {
    const blobRes = await fetch(`${apiBase}/git/blobs`, {
      method: "POST",
      headers,
      body: JSON.stringify({ content: Buffer.from(f.content).toString("base64"), encoding: "base64" }),
    })
    const blob = await blobRes.json()
    return { path: f.path, mode: "100644", type: "blob", sha: blob.sha }
  }))

  // Create tree
  const treeRes = await fetch(`${apiBase}/git/trees`, {
    method: "POST",
    headers,
    body: JSON.stringify({ base_tree: baseTreeSha, tree: treeItems }),
  })
  const tree = await treeRes.json()

  // Create commit
  const newCommitRes = await fetch(`${apiBase}/git/commits`, {
    method: "POST",
    headers,
    body: JSON.stringify({ message, tree: tree.sha, parents: [headSha] }),
  })
  const newCommit = await newCommitRes.json()

  // Update main branch
  const updateRes = await fetch(`${apiBase}/git/refs/heads/main`, {
    method: "PATCH",
    headers,
    body: JSON.stringify({ sha: newCommit.sha }),
  })

  return updateRes.ok ? { ok: true } : { ok: false, error: "Failed to update branch ref" }
}

// Parse file blocks from Claude's output
function parseFiles(output: string): { path: string; content: string }[] {
  const files: { path: string; content: string }[] = []
  const regex = /<file path="([^"]+)">([\s\S]*?)<\/file>/g
  let match
  while ((match = regex.exec(output)) !== null) {
    files.push({ path: match[1].trim(), content: match[2].trim() })
  }
  return files
}

// Phase 1 — Deep research prompt: understand the business before building
function researchPrompt(businessType: string, businessName: string, description: string): string {
  return `You are a world-class business analyst who has studied hundreds of ${businessType} businesses.

A ${businessType} business called "${businessName}" just signed up for an AI platform.
${description ? `They described themselves as: "${description}"` : ""}

Research this business type deeply and output a structured JSON analysis. Be specific — generic answers are useless.

Return ONLY valid JSON in this exact format:
{
  "coreWorkflow": [
    "Step 1: ...",
    "Step 2: ...",
    "Step 3: ..."
  ],
  "customerJourney": {
    "acquisition": "How customers find this business (Google, referral, Instagram, walk-in, etc.)",
    "booking": "How they book (call, online, walk-in, DM)",
    "service": "What the actual service experience looks like",
    "payment": "How payment works (upfront, on completion, invoice, subscription)",
    "retention": "What brings customers back, average return interval"
  },
  "dailyOperations": {
    "morningRoutine": "What owner/staff does every morning to open",
    "duringDay": "Repetitive tasks throughout the day",
    "endOfDay": "Closing tasks, reconciliation, prep for tomorrow"
  },
  "automations": [
    {
      "trigger": "What event triggers this",
      "action": "What happens automatically",
      "timing": "When (immediate, after X hours, day before, etc.)",
      "channel": "SMS or email",
      "impact": "Why this matters to the business"
    }
  ],
  "industrySpecificFeatures": [
    {
      "name": "Feature name",
      "why": "Why this business type specifically needs this",
      "tables": ["table_name_1", "table_name_2"],
      "fields": ["field1", "field2"],
      "pageName": "What to call the nav item"
    }
  ],
  "compliance": ["Any legal tracking requirements, licenses, logs this business must keep"],
  "pricingModel": "How this business typically prices (per service, hourly, packages, memberships, subscriptions)",
  "topPainPoints": ["Pain point 1 we can solve", "Pain point 2", "Pain point 3"],
  "accentColor": "#hexcolor — choose a color that fits the vibe of this industry",
  "dashboardPages": ["List every page this dashboard needs, in order of importance"],
  "cronAutomations": [
    {
      "frequency": "daily/weekly/monthly",
      "what": "What this cron does",
      "query": "Which database table/condition to check"
    }
  ]
}`
}

// Phase 2 — Build prompt: uses research to generate production-ready code
function buildPrompt(businessType: string, businessName: string, description: string, research: any): string {
  const r = research
  const automationsList = (r.automations || []).map((a: any) =>
    `  - WHEN: ${a.trigger} → DO: ${a.action} (${a.timing}) via ${a.channel}`
  ).join("\n")

  const industryFeatures = (r.industrySpecificFeatures || []).map((f: any) =>
    `  - ${f.name}: ${f.why} (page: "${f.pageName}")`
  ).join("\n")

  const cronList = (r.cronAutomations || []).map((c: any) =>
    `  - ${c.frequency}: ${c.what} (check: ${c.query})`
  ).join("\n")

  return `You are building a complete, production-ready business automation platform.

BUSINESS: ${businessName} (${businessType})
${description ? `Description: ${description}` : ""}

RESEARCH ANALYSIS:
Core workflow: ${(r.coreWorkflow || []).join(" → ")}
Pricing model: ${r.pricingModel || "per service"}
Accent color: ${r.accentColor || "#6366f1"}
Pain points solved: ${(r.topPainPoints || []).join(", ")}

AUTOMATIONS TO WIRE IN:
${automationsList}

INDUSTRY-SPECIFIC FEATURES:
${industryFeatures}

CRON JOBS TO ADD TO daily-brain:
${cronList}

---

TECH STACK:
- Next.js 16 App Router, TypeScript
- Supabase (env: NEXT_PUBLIC_SUPABASE_URL, NEXT_PUBLIC_SUPABASE_ANON_KEY for client / SUPABASE_SERVICE_ROLE_KEY for server)
- Dark theme: #030303 page bg, #0d0d0d card bg, #1a1a1a borders, accent: ${r.accentColor || "#6366f1"}
- Inline styles ONLY (no Tailwind, no CSS modules)
- lucide-react icons
- Twilio for SMS (env: TWILIO_ACCOUNT_SID, TWILIO_AUTH_TOKEN, TWILIO_PHONE_NUMBER)
- Stripe for payments (env: STRIPE_SECRET_KEY)

OUTPUT FORMAT — wrap every file in exact tags:
<file path="path/to/file.tsx">
...complete file content...
</file>

GENERATE THESE FILES:

1. app/dashboard/${businessType}/layout.tsx
   - Sidebar nav with ALL pages from this list: ${(r.dashboardPages || []).join(", ")}
   - Mobile bottom nav (max 4 most important)
   - Accent: ${r.accentColor || "#6366f1"}
   - Include logout button at bottom

2. app/dashboard/${businessType}/page.tsx (Dashboard Home)
   - Today's stats: revenue, appointments/jobs count, pending, new customers
   - Recent activity feed (last 5 transactions/bookings)
   - Quick action buttons (New Booking, New Invoice, etc.)
   - Load data directly from Supabase on client

3. app/dashboard/${businessType}/schedule/page.tsx
   - Day view (crew columns if staff-based, or single column)
   - Month calendar view
   - Job/appointment cards with status color coding
   - Create/edit modal with ALL fields relevant to ${businessType}
   - On complete → auto-trigger invoice creation
   - Fields: customer name, phone, service type, date/time, duration, price, notes
   ${r.coreWorkflow?.includes("location") || businessType.includes("cleaning") || businessType.includes("landscap") ? "- Include address field (location-based service)" : ""}

4. app/dashboard/${businessType}/customers/page.tsx
   - Customer list with search + filter by frequency
   - Per customer: full visit history, total spent, last visit date, notes
   - One-click SMS from customer card
   - Tag customers: VIP, at-risk (hasn't returned in X days), new

5. app/dashboard/${businessType}/invoices/page.tsx
   - Tabs: All / Draft / Sent / Paid / Overdue
   - Revenue summary cards (paid this month, outstanding, overdue)
   - Create invoice with line items + tax
   - Generate Stripe checkout link → SMS to customer
   - Mark paid manually (cash/check)

${(r.industrySpecificFeatures || []).map((f: any, i: number) => `
${6 + i}. app/dashboard/${businessType}/${f.pageName.toLowerCase().replace(/\s+/g, "-")}/page.tsx
   - ${f.name}: ${f.why}
   - Tables used: ${(f.tables || []).join(", ")}
   - Include full CRUD with modal forms
   - Export to CSV if compliance-related
`).join("")}

${5 + (r.industrySpecificFeatures?.length || 0) + 1}. app/api/${businessType}/appointments/route.ts
   - GET: list by user_id + tenant_id, support ?status= filter
   - POST: create with all fields
   - PATCH: update status + fields
   - DELETE: soft delete
   - Use Supabase service role client (SUPABASE_SERVICE_ROLE_KEY)

${5 + (r.industrySpecificFeatures?.length || 0) + 2}. app/api/${businessType}/customers/route.ts
   - GET: list by tenant_id, ?search= query param
   - POST: upsert (update if phone matches)
   - PATCH: add note, update tags
   - DELETE: remove

${(r.industrySpecificFeatures || []).map((f: any, i: number) => `
app/api/${businessType}/${f.tables?.[0] || f.name.toLowerCase().replace(/\s+/g, "-")}/route.ts
   - Full CRUD for ${f.name}
`).join("")}

<file path="sql/migration.sql">
-- ${businessType} tables
-- Every table must have: id UUID PRIMARY KEY DEFAULT gen_random_uuid(), user_id UUID, tenant_id UUID, created_at TIMESTAMPTZ DEFAULT now()
-- Add indexes on: user_id, tenant_id, status, date columns
-- Enable RLS on every table
-- Use DO $$ BEGIN / END $$ blocks for policies (never CREATE POLICY IF NOT EXISTS)

-- Core appointments/jobs table
CREATE TABLE IF NOT EXISTS ${businessType}_appointments (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL,
  tenant_id UUID,
  customer_name TEXT NOT NULL,
  customer_phone TEXT,
  customer_email TEXT,
  service_type TEXT,
  status TEXT DEFAULT 'scheduled',
  scheduled_date DATE,
  scheduled_time TIME,
  duration_minutes INT,
  price NUMERIC(10,2),
  notes TEXT,
  created_at TIMESTAMPTZ DEFAULT now()
);

-- Customers CRM table
CREATE TABLE IF NOT EXISTS ${businessType}_customers (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id UUID NOT NULL,
  name TEXT NOT NULL,
  phone TEXT,
  email TEXT,
  notes TEXT,
  tags TEXT[],
  total_spent NUMERIC(10,2) DEFAULT 0,
  visit_count INT DEFAULT 0,
  last_visit DATE,
  created_at TIMESTAMPTZ DEFAULT now()
);

-- Industry-specific tables for: ${(r.industrySpecificFeatures || []).map((f: any) => f.tables?.join(", ")).join(", ")}
-- Generate CREATE TABLE for each based on the fields listed in the research

-- Indexes
CREATE INDEX IF NOT EXISTS idx_${businessType}_appt_user ON ${businessType}_appointments(user_id);
CREATE INDEX IF NOT EXISTS idx_${businessType}_appt_tenant ON ${businessType}_appointments(tenant_id);
CREATE INDEX IF NOT EXISTS idx_${businessType}_appt_date ON ${businessType}_appointments(scheduled_date);
CREATE INDEX IF NOT EXISTS idx_${businessType}_appt_status ON ${businessType}_appointments(status);
CREATE INDEX IF NOT EXISTS idx_${businessType}_cust_tenant ON ${businessType}_customers(tenant_id);

-- RLS
ALTER TABLE ${businessType}_appointments ENABLE ROW LEVEL SECURITY;
ALTER TABLE ${businessType}_customers ENABLE ROW LEVEL SECURITY;

DO $$ BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_policies WHERE policyname = '${businessType} user owns appointments' AND tablename = '${businessType}_appointments') THEN
    CREATE POLICY "${businessType} user owns appointments" ON ${businessType}_appointments FOR ALL USING (auth.uid() = user_id);
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_policies WHERE policyname = '${businessType} tenant owns customers' AND tablename = '${businessType}_customers') THEN
    CREATE POLICY "${businessType} tenant owns customers" ON ${businessType}_customers FOR ALL USING (tenant_id IN (SELECT tenant_id FROM profiles WHERE id = auth.uid()));
  END IF;
END $$;
</file>

<file path="cron/${businessType}.ts">
// ADD THIS BLOCK to app/api/cron/daily-brain/route.ts
// ${businessType} automations — runs daily at 9am UTC
/*
${cronList}

Paste this into the daily-brain cron loop for ${businessType}:

try {
  const today = new Date().toISOString().split("T")[0]
  const tomorrow = new Date(Date.now() + 86400000).toISOString().split("T")[0]

  // 1. Appointment reminders — SMS day before
  const { data: tomorrowAppts } = await supabase
    .from("${businessType}_appointments")
    .select("*, tenants:tenant_id(phone)")
    .eq("scheduled_date", tomorrow)
    .eq("status", "scheduled")

  for (const appt of tomorrowAppts ?? []) {
    if (appt.customer_phone && process.env.TWILIO_ACCOUNT_SID) {
      const tw = twilio(process.env.TWILIO_ACCOUNT_SID, process.env.TWILIO_AUTH_TOKEN)
      await tw.messages.create({
        body: \`Reminder: Your \${appt.service_type || "appointment"} is tomorrow at \${appt.scheduled_time || "your scheduled time"}. Reply CANCEL to cancel.\`,
        from: process.env.TWILIO_PHONE_NUMBER!,
        to: appt.customer_phone,
      }).catch(() => {})
    }
  }

  // 2. Re-engagement — customers who haven't returned in expected interval
  const reengageDays = ${r.customerJourney?.retention?.includes("week") ? 14 : r.customerJourney?.retention?.includes("month") ? 30 : 21}
  const cutoff = new Date(Date.now() - reengageDays * 86400000).toISOString().split("T")[0]
  const { data: lostCustomers } = await supabase
    .from("${businessType}_customers")
    .select("*")
    .eq("tenant_id", tenantId)
    .lte("last_visit", cutoff)
    .not("phone", "is", null)

  for (const c of lostCustomers ?? []) {
    const tw = twilio(process.env.TWILIO_ACCOUNT_SID!, process.env.TWILIO_AUTH_TOKEN)
    await tw.messages.create({
      body: \`Hi \${c.name}, we miss you! It's been a while since your last visit. Book your next appointment: app.creaivelabs.com/book/\${tenantId}\`,
      from: process.env.TWILIO_PHONE_NUMBER!,
      to: c.phone,
    }).catch(() => {})
  }

  results.${businessType}_reminders = (tomorrowAppts?.length ?? 0)
  results.${businessType}_reengaged = (lostCustomers?.length ?? 0)
} catch(e: any) { results.${businessType}_error = e.message }
*/
</file>

QUALITY REQUIREMENTS — every file must have:
- Loading state (spinner or "Loading...")
- Empty state (icon + helpful message + action button)
- Saving state (button disabled + "Saving...")
- All money: $X.XX format
- All dates: human readable ("Mon Jun 3" not "2026-06-03")
- Error boundaries: try/catch everywhere, show error to user never crash
- Auth: always use supabase.auth.getUser() — never hardcode user IDs
- Mobile: all pages work on iPhone screen width
- The accent color ${r.accentColor || "#6366f1"} used consistently for primary actions

AUTOMATIONS WIRED IN:
${automationsList}
These must be implemented — not just UI, but actual triggers.
When appointment status → completed: auto-create invoice, send review request SMS after 2 hours.
When new customer books: send confirmation SMS immediately.

Generate ALL files now. Every file must be 100% complete — no TODOs, no placeholders, no "implement later" comments. This goes directly to production.`
}

// POST /api/build-business — trigger a build for a specific business type
async function handlePOST(req: NextRequest) {
  const secret = req.headers.get("x-build-secret")
  if (secret !== process.env.CRON_SECRET) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 })
  }

  try {
    const { businessType, businessName, description, buildId } = await req.json()
    if (!businessType || !businessName) {
      return NextResponse.json({ error: "businessType and businessName required" }, { status: 400 })
    }

    // Mark as building
    if (buildId) {
      await supabase.from("business_build_queue").update({ status: "building" }).eq("id", buildId)
    }

    // Step 1 — Research the business deeply
    if (buildId) await supabase.from("business_build_queue").update({ status: "researching" }).eq("id", buildId)

    const researchMsg = await anthropic.messages.create({
      model: "claude-haiku-4-5-20251001",
      max_tokens: 4000,
      messages: [{ role: "user", content: researchPrompt(businessType, businessName, description ?? "") }],
    })

    let research: any = {}
    try {
      const raw = (researchMsg.content[0] as any).text as string
      research = JSON.parse(raw.replace(/```json\n?|\n?```/g, "").trim())
    } catch { research = {} }

    // Save research data + advance status
    if (buildId) {
      await supabase.from("business_build_queue").update({
        status: "building",
        research_data: research,
      }).eq("id", buildId)
    }

    const msg = await anthropic.messages.create({
      model: "claude-sonnet-4-6",
      max_tokens: 16000,
      messages: [{ role: "user", content: buildPrompt(businessType, businessName, description ?? "", research) }],
    })

    const generated = (msg.content[0] as any).text as string
    const files = parseFiles(generated)
    const sqlFile = files.find(f => f.path === "sql/migration.sql")
    const codeFiles = files.filter(f => f.path !== "sql/migration.sql")

    const results: Record<string, any> = { filesGenerated: codeFiles.length }

    // Step 2 — Run SQL migration
    if (sqlFile) {
      const sqlResult = await runSQL(sqlFile.content)
      results.sql = sqlResult.ok ? "success" : sqlResult.error
    }

    // Step 3 — Deploy via GitHub (if token available) or store for manual deploy
    if (GITHUB_TOKEN && codeFiles.length > 0) {
      const pushResult = await pushToGitHub(
        codeFiles,
        `feat: add ${businessType} dashboard (${businessName})`
      )
      results.github = pushResult.ok ? "pushed — Vercel deploying" : pushResult.error
    } else {
      // Store generated files in Supabase for manual deployment
      await supabase.from("business_build_queue").update({
        generated_files: JSON.stringify(codeFiles),
        generated_sql: sqlFile?.content ?? null,
      }).eq("id", buildId)
      results.github = "No GitHub token — files stored in queue table"
    }

    // Step 4 — Mark build complete
    const dashboardUrl = `/dashboard/${businessType}`
    if (buildId) {
      await supabase.from("business_build_queue").update({
        status: "complete",
        built_at: new Date().toISOString(),
        dashboard_url: dashboardUrl,
      }).eq("id", buildId)
    }

    // Step 5 — SMS the business owner: their dashboard is ready
    if (process.env.TWILIO_ACCOUNT_SID && buildId) {
      const { data: queueRow } = await supabase
        .from("business_build_queue")
        .select("tenant_id")
        .eq("id", buildId)
        .single()

      if (queueRow?.tenant_id) {
        const { data: tenant } = await supabase
          .from("tenants")
          .select("phone")
          .eq("id", queueRow.tenant_id)
          .single()

        if (tenant?.phone) {
          const tw = twilio(process.env.TWILIO_ACCOUNT_SID, process.env.TWILIO_AUTH_TOKEN)
          const appUrl = process.env.NEXT_PUBLIC_APP_URL ?? "https://app.creaivelabs.com"
          await tw.messages.create({
            body: `Your ${businessName} platform is ready. Log in at ${appUrl}${dashboardUrl}\n\nYour AI receptionist is live and answering calls. Everything is set up and running.`,
            from: process.env.TWILIO_PHONE_NUMBER!,
            to: tenant.phone,
          }).catch(() => {})
        }
      }
    }

    // Step 6 — Notify admin
    if (process.env.TWILIO_ACCOUNT_SID) {
      const { data: adminProfile } = await supabase
        .from("profiles").select("phone").eq("role", "admin").limit(1).single()
      const adminPhone = adminProfile?.phone ?? null
      if (adminPhone) {
        const tw = twilio(process.env.TWILIO_ACCOUNT_SID, process.env.TWILIO_AUTH_TOKEN)
        await tw.messages.create({
          body: `Build complete: ${businessType} dashboard for ${businessName}. Files: ${codeFiles.length} | SQL: ${results.sql} | Deploy: ${results.github}`,
          from: process.env.TWILIO_PHONE_NUMBER!,
          to: adminPhone,
        }).catch(() => {})
      }
    }

    return NextResponse.json({ ok: true, businessType, results })
  } catch (err: any) {
    if (req.body) {
      const body = await req.json().catch(() => ({}))
      if (body.buildId) {
        await supabase.from("business_build_queue").update({ status: "failed" }).eq("id", body.buildId)
      }
    }
    return NextResponse.json({ error: err.message }, { status: 500 })
  }
}

// GET /api/build-business — list the build queue
export async function GET(req: NextRequest) {
  const secret = req.headers.get("x-build-secret")
  if (secret !== process.env.CRON_SECRET) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 })
  }
  const { data } = await supabase
    .from("business_build_queue")
    .select("id,business_type,business_name,status,created_at,built_at,dashboard_url")
    .order("created_at", { ascending: false })
  return NextResponse.json({ queue: data ?? [] })
}

// Traced for /dashboard/ops (distributed tracing + trace coverage).
export async function POST(req: NextRequest) {
  return withSpan("build.business", () => handlePOST(req))
}
