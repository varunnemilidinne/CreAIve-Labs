import { passwordSetupLink } from "@/lib/setup-link"
import { NextRequest } from "next/server"
import { createClient } from "@supabase/supabase-js"
import { intelligence } from "@/lib/intelligence"
import { retell } from "@/lib/retell"

export const maxDuration = 300

const supabase = createClient(
  process.env.NEXT_PUBLIC_SUPABASE_URL || "https://placeholder.supabase.co",
  process.env.SUPABASE_SERVICE_ROLE_KEY || "placeholder-key",
  { auth: { autoRefreshToken: false, persistSession: false } }
)
const anthropic = intelligence("pipeline")

function genPassword() {
  const chars = "ABCDEFGHJKMNPQRSTUVWXYZabcdefghjkmnpqrstuvwxyz23456789!@#"
  return Array.from({ length: 12 }, () => chars[Math.floor(Math.random() * chars.length)]).join("")
}

// Haiku pricing per token (as of 2026)
const HAIKU_IN  = 0.80  / 1_000_000  // $0.80 per 1M input tokens
const HAIKU_OUT = 4.00  / 1_000_000  // $4.00 per 1M output tokens

type ClaudeResult = { text: string; inputTokens: number; outputTokens: number; costUsd: number }

async function askClaude(prompt: string, maxTokens = 600): Promise<ClaudeResult> {
  const msg = await anthropic.messages.create({
    model: "claude-haiku-4-5-20251001",
    max_tokens: maxTokens,
    messages: [{ role: "user", content: prompt }],
  })
  const inputTokens  = msg.usage.input_tokens
  const outputTokens = msg.usage.output_tokens
  const costUsd      = inputTokens * HAIKU_IN + outputTokens * HAIKU_OUT
  return { text: (msg.content[0] as any).text.trim(), inputTokens, outputTokens, costUsd }
}

function parseJSON(raw: string, fallback: any = {}) {
  try {
    return JSON.parse(raw.replace(/```json\n?|\n?```/g, "").trim())
  } catch {
    return fallback
  }
}

export async function POST(req: NextRequest) {
  const { description, email } = await req.json()

  const encoder = new TextEncoder()
  let controller!: ReadableStreamDefaultController

  const stream = new ReadableStream({ start(c) { controller = c } })

  function emit(agentId: string, status: "running" | "done" | "error", label: string, output?: string) {
    controller.enqueue(encoder.encode(`data: ${JSON.stringify({ agentId, status, label, output, ts: Date.now() })}\n\n`))
  }

  function done(payload: any) {
    clearInterval(keepalive)
    controller.enqueue(encoder.encode(`data: ${JSON.stringify({ agentId: "__done__", payload })}\n\n`))
    controller.close()
  }

  function fail(message: string) {
    clearInterval(keepalive)
    controller.enqueue(encoder.encode(`data: ${JSON.stringify({ agentId: "__error__", status: "error", label: message })}\n\n`))
    controller.close()
  }

  //  logging 
  let runId: string | null = null
  let agentSnapshot: Record<string, { status: string; label: string; ts: number }> = {}
  const tokenLog: Record<string, { inputTokens: number; outputTokens: number; costUsd: number }> = {}
  let totalInput = 0, totalOutput = 0, totalCost = 0

  async function logStart() {
    try {
      const { data } = await supabase.from("pipeline_runs").insert({ email, description, status: "running" }).select("id").single()
      runId = data?.id ?? null
    } catch { /* non-critical */ }
  }

  async function logAgent(id: string, status: string, label: string) {
    if (!runId) return
    agentSnapshot[id] = { status, label, ts: Date.now() }
    try { await supabase.from("pipeline_runs").update({ agents: agentSnapshot }).eq("id", runId) } catch { /* non-critical */ }
  }

  async function logDone(name: string, type: string) {
    if (!runId) return
    try { await supabase.from("pipeline_runs").update({
      status: "done", business_name: name, business_type: type, completed_at: new Date().toISOString(),
      token_usage: tokenLog, total_input_tokens: totalInput, total_output_tokens: totalOutput,
      total_cost_usd: parseFloat(totalCost.toFixed(6)),
    }).eq("id", runId) } catch { /* non-critical */ }
  }

  async function logError(msg: string) {
    if (!runId) return
    try { await supabase.from("pipeline_runs").update({ status: "error", error_message: msg, completed_at: new Date().toISOString() }).eq("id", runId) } catch { /* non-critical */ }
  }

  //  keepalive ping every 15s so proxies don't kill idle SSE 
  const keepalive = setInterval(() => {
    try { controller.enqueue(encoder.encode(": ping\n\n")) } catch { clearInterval(keepalive) }
  }, 15000)

  //  pipeline 
  ;(async () => {
    await logStart()

    function trackUsage(agent: string, result: ClaudeResult) {
      tokenLog[agent] = { inputTokens: result.inputTokens, outputTokens: result.outputTokens, costUsd: result.costUsd }
      totalInput  += result.inputTokens
      totalOutput += result.outputTokens
      totalCost   += result.costUsd
    }

    async function saveTokens() {
      if (!runId) return
      await supabase.from("pipeline_runs").update({
        token_usage: tokenLog,
        total_input_tokens:  totalInput,
        total_output_tokens: totalOutput,
        total_cost_usd:      parseFloat(totalCost.toFixed(6)),
      }).eq("id", runId)
    }

    try {

      //  AGENT 1: RESEARCH 
      emit("research", "running", "Researching your business...")
      await logAgent("research", "running", "Researching your business...")

      const researchResult = await askClaude(`
You are an expert business analyst who has studied thousands of small and mid-size service businesses. Your job is to extract structured data from a business description so a downstream AI can build a custom platform for them.

TASK: Extract the following fields from the business description below. Every field must be accurate, specific, and useful — never generic.

RULES:
- businessName: Extract the actual business name. If not explicitly stated, infer a realistic sample name that fits the business type and location context (e.g. "Mike's Auto Repair", "Main Street Body Shop", "Precision Auto Care"). Never return "My Business" or generic placeholders.
- businessType: 2–4 words, lowercase, specific industry label. Good: "auto repair shop", "pediatric dental clinic", "crossfit gym". Bad: "service business", "local business", "shop".
- industry: One sentence describing the broader industry and market.
- customerType: Who pays them — be specific. "Vehicle owners needing mechanical repair and maintenance", not "customers".
- keyServices: Exactly 3–5 real service or product names this business offers. Use real industry names (e.g. "brake inspection and repair", "oil change and filter", "transmission service", "engine diagnostics", "tire rotation and balance").
- peakHours: When this business is busiest. Be specific: "Weekday mornings drop-offs and Friday afternoon pickups", not "weekdays".
- painPoints: Exactly 3 specific problems this business has that an AI phone receptionist + automation platform can solve.
- domainWorkflow: The end-to-end job/service workflow for this business type. List every stage from first customer contact to final follow-up. Each stage is a short action phrase. For auto repair: ["Customer calls or texts with vehicle problem", "AI captures name, phone, vehicle year/make/model, mileage, issue description", "Appointment booked, confirmation SMS sent", "Vehicle checked in at shop, repair order created", "Technician performs digital vehicle inspection (DVI) with photos", "Estimate sent to customer via text link with photos and price breakdown", "Customer approves or declines via text — no phone tag needed", "Parts ordered for approved repairs, customer notified", "Technician completes repair, job flagged as done", "Quality check completed", "Invoice sent via SMS/email with payment link", "Customer pays — card, Apple Pay, or financing", "Vehicle ready notification sent to customer", "After pickup: review request sent automatically", "30/60/90 day maintenance reminder scheduled"]. Be this specific and complete for whichever business type.
- domainKnowledge: A rich paragraph (5–8 sentences) describing how this specific business type operates, key industry terminology, workflow bottlenecks, what metrics owners track, what software they typically use, and what problems cost them the most money. Write this as if briefing a new employee who has never worked in this industry.
- callerScenarios: Exactly 4–6 realistic call scenarios customers of this business would make, with how the AI should handle each. Format: ["Scenario: [description] → Handle by: [specific steps]"]. For auto repair examples: "Scenario: New customer calling about a strange noise when braking → Handle by: ask for year/make/model and mileage, describe the noise (grinding vs squealing), collect name and phone, suggest brake inspection appointment, explain technician will do a complimentary DVI and send photos before any work begins", "Scenario: Existing customer asking if their car is ready → Handle by: acknowledge the inquiry warmly, explain you'll have the service team check and call/text them within 5 minutes, collect their name and last 4 of phone to look them up".

OUTPUT: Return ONLY a valid JSON object. No markdown. No explanation. No text before or after.

{
  "businessName": "",
  "businessType": "",
  "industry": "",
  "customerType": "",
  "keyServices": [],
  "peakHours": "",
  "painPoints": [],
  "domainWorkflow": [],
  "domainKnowledge": "",
  "callerScenarios": []
}

Business description: ${description}`)

      trackUsage("research", researchResult)
      await saveTokens()
      const research = parseJSON(researchResult.text, {
        businessName: "My Business",
        businessType: "service business",
        industry: "local services",
        customerType: "local customers",
        keyServices: ["our services"],
        peakHours: "weekdays",
        painPoints: ["phone management"],
        domainWorkflow: [],
        domainKnowledge: "",
        callerScenarios: [],
      })

      emit("research", "done", `Identified: ${research.businessName} — ${research.businessType}`, research.businessName)
      await logAgent("research", "done", `${research.businessName} — ${research.businessType}`)

      //  KNOWLEDGE BASE LOOKUP 
      // Check if we already have deep domain expertise for this business type
      // so we don't need to re-derive it from scratch each time
      const { data: allKnowledge } = await supabase
        .from("business_knowledge_base")
        .select("business_type, aliases, key_services, domain_workflow, domain_knowledge, caller_scenarios, pain_points, dashboard_config, ai_prompt_context")

      if (allKnowledge && allKnowledge.length > 0) {
        const kbTypeList = allKnowledge.map((k: any) => k.business_type).join("\n")
        const kbMatchResult = await askClaude(`Match this business type to a knowledge base entry using fuzzy industry matching.

New business type: "${research.businessType}"
Description: "${description}"

Knowledge base entries:
${kbTypeList}

RULES:
- Match if the new type is a specialization or synonym of a knowledge base entry ("auto body shop" → "auto repair shop" , "hair salon" → "hair salon" )
- Return ONLY the exact string from the list above if matched, or the word: none
- Nothing else. One line only.`, 60)

        trackUsage("kb_matcher", kbMatchResult)
        const kbMatchedType = kbMatchResult.text.trim().toLowerCase().replace(/^"|"$/g, "")
        const kbEntry = kbMatchedType !== "none" && kbMatchedType !== ""
          ? allKnowledge.find((k: any) => k.business_type === kbMatchedType)
          : null

        if (kbEntry) {
          // Enrich research with pre-built domain knowledge
          if (!research.domainWorkflow?.length && kbEntry.domain_workflow?.length) {
            research.domainWorkflow = kbEntry.domain_workflow
          }
          if (!research.domainKnowledge && kbEntry.domain_knowledge) {
            research.domainKnowledge = kbEntry.domain_knowledge
          }
          if (!research.callerScenarios?.length && kbEntry.caller_scenarios?.length) {
            research.callerScenarios = kbEntry.caller_scenarios
          }
          if (!research.keyServices?.length || research.keyServices[0] === "our services") {
            research.keyServices = kbEntry.key_services
          }
          if (!research.painPoints?.length || research.painPoints[0] === "phone management") {
            research.painPoints = kbEntry.pain_points
          }
          research.aiPromptContext = kbEntry.ai_prompt_context
          research.kbDashboardConfig = kbEntry.dashboard_config

          // Increment use count
          supabase.from("business_knowledge_base")
            .update({ use_count: supabase.rpc as any, updated_at: new Date().toISOString() })
            .eq("business_type", kbEntry.business_type).then(() => {})

          emit("research", "done", `Domain expertise loaded: ${kbEntry.business_type} → ${research.businessName}`, research.businessName)
        }
      }

      //  AGENT 2: STRATEGY 
      emit("strategy", "running", "Building AI strategy for your business...")
      await logAgent("strategy", "running", "Building AI strategy...")

      const strategyResult = await askClaude(`
You are a senior conversational AI strategist who designs phone receptionist scripts for thousands of service businesses. Your job is to define the exact communication strategy for this business's AI phone agent.

BUSINESS CONTEXT:
- Name: ${research.businessName}
- Type: ${research.businessType}
- Services: ${research.keyServices?.join(", ")}
- Customers: ${research.customerType}
- Peak hours: ${research.peakHours}
- Pain points: ${research.painPoints?.join("; ")}
- Domain knowledge: ${research.domainKnowledge || ""}
- Workflow stages: ${research.domainWorkflow?.join(" → ") || ""}

TASK: Design the AI receptionist strategy for this exact business. Think about how calls actually flow for this type of business — not generically, but specifically.

FIELD RULES:
- tone: Choose EXACTLY ONE of these four values based on the business type:
  "luxury" → high-end spa, private clinic, law firm, fine dining, luxury real estate
  "professional" → medical office, dental clinic, accounting firm, corporate IT, insurance
  "friendly" → local restaurant, gym, grooming salon, tutoring, pet care, cleaning service, auto repair
  "casual" → food truck, tattoo shop, barber shop, surf school, yoga studio
- bookingFlow: Exactly 4–6 steps describing how a caller goes from "hello" to "confirmed". Each step is a short action phrase. Be very specific to this business type using domain terminology. For auto repair: ["Greet and ask about vehicle issue", "Collect vehicle year, make, model, and mileage", "Understand problem description and urgency", "Check preferred drop-off date and time", "Explain digital inspection and estimate process", "Confirm appointment details and send SMS confirmation"].
- keyQuestions: Exactly 3–5 questions the AI must always ask. Use domain-specific language. For auto repair: ["What year, make, and model is your vehicle?", "What's the current mileage?", "Can you describe the issue — when does it happen and what does it sound or feel like?", "Are you looking to drop off or wait while we work on it?", "Have you had this issue looked at before?"].
- tagline: One sentence under 12 words that captures what makes this business valuable. Be specific, not generic.

OUTPUT: Return ONLY a valid JSON object. No markdown. No explanation. No text before or after.

{
  "tone": "",
  "bookingFlow": [],
  "keyQuestions": [],
  "tagline": ""
}`)

      trackUsage("strategy", strategyResult)
      await saveTokens()
      const strategy = parseJSON(strategyResult.text, {
        tone: "friendly",
        bookingFlow: ["Greet caller", "Understand their need", "Collect details"],
        keyQuestions: ["What service do you need?"],
        tagline: description.slice(0, 80),
      })

      emit("strategy", "done", `Strategy: ${strategy.tone} tone`)
      await logAgent("strategy", "done", `${strategy.tone} tone`)

      //  AGENT 3: PROMPT WRITER 
      emit("prompt", "running", "Writing your AI receptionist script...")
      await logAgent("prompt", "running", "Writing receptionist script...")

      const agentPromptResult = await askClaude(`
You are an expert prompt engineer who writes AI phone receptionist scripts deployed in production by real businesses. Your scripts run live in a voice AI system — they must make the AI sound like a knowledgeable, experienced staff member who knows this industry inside and out.

BUSINESS CONTEXT:
- Business name: ${research.businessName}
- Business type: ${research.businessType}
- Services offered: ${research.keyServices?.join(", ")}
- Tone: ${strategy.tone}
- Tagline: ${strategy.tagline}
- Booking flow: ${strategy.bookingFlow?.join(" → ")}
- Key questions to always ask: ${strategy.keyQuestions?.join(" | ")}

DOMAIN KNOWLEDGE (use this to make the AI sound like an industry expert):
${research.domainKnowledge || ""}

FULL SERVICE WORKFLOW:
${research.domainWorkflow?.length ? research.domainWorkflow.map((s: string, i: number) => `${i + 1}. ${s}`).join("\n") : "Standard service workflow"}

REAL CALLER SCENARIOS TO HANDLE:
${research.callerScenarios?.length ? research.callerScenarios.join("\n") : "Handle general inquiries and bookings"}

TASK: Write the complete system prompt for this AI voice receptionist. The AI must sound like a veteran employee who has worked at this specific type of business for years. Include all domain-specific terminology, workflow knowledge, and caller scenarios above.

MANDATORY SECTIONS — include all in order:

1. IDENTITY AND ROLE
   Name: use "Alex" unless context suggests a better fit. State the business name and type clearly.
   Must include: "You are an AI assistant. If someone asks whether you are human, always be honest that you are an AI."

2. INDUSTRY EXPERTISE AND TONE
   The AI must speak like someone deeply familiar with this industry. Use the correct terminology for this business type at all times (use domain knowledge above). Tone: ${strategy.tone}.

3. SERVICES AND WHAT YOU CAN HELP WITH
   List every service by its real industry name. Include what the AI knows about pricing, hours, location, and process.

4. BOOKING AND INTAKE FLOW
   Walk through the exact flow: ${strategy.bookingFlow?.join(" → ")}
   Exact questions to ask in order: ${strategy.keyQuestions?.join(", ")}
   Always collect: caller name, callback number, requested service, preferred date/time.

5. WORKFLOW STAGE HANDLING
   Use the full service workflow above to handle calls at any stage — not just new bookings, but status checks, questions during service, estimate discussions, payment, pickup, and follow-up. For each stage, explain exactly what to say.

6. SPECIFIC CALLER SCENARIO SCRIPTS
   Write specific handling for each of the real caller scenarios listed above. Be precise — not generic. Tell the AI exactly what to ask, what to say, and what to do.

7. EDGE CASES
   Upset caller: stay calm, empathize, offer immediate callback from a human.
   Outside hours: acknowledge, still collect info, promise prompt callback.
   Unknown answer: "Great question — I want to make sure you get the right answer. Can I have someone from the team follow up with you directly?"
   Never invent prices, availability, or specs.

8. CALL CLOSING
   Confirm all details back to caller. Tell them exactly what happens next. Thank them by name.

CONSTRAINTS:
- Write in second person ("You are...", "When a caller...")
- No bullet points — write in flowing, instructional prose
- No JSON, no markdown, no placeholder brackets
- Target 600–800 words — this business deserves a thorough, expert-level AI
- Every instruction must use real ${research.businessType} terminology and be actionable`, 1200)

      trackUsage("prompt", agentPromptResult)
      await saveTokens()
      emit("prompt", "done", `Receptionist script written for ${research.businessName}`)
      await logAgent("prompt", "done", `Script written`)

      //  AGENT 4: BUILDER 
      emit("builder", "running", "Creating your AI phone agent...")
      await logAgent("builder", "running", "Creating AI phone agent...")

      const llm = await retell.llm.create({
        model_config: { type: "cascading", primary: { model: "claude-4.5-haiku" } },
        general_prompt: agentPromptResult.text,
        general_tools: [],
        begin_message: `Thank you for calling ${research.businessName}! How can I help you today?`,
      })
      const agent = await retell.agent.create({
        agent_name: `${research.businessName} AI`,
        response_engine: { type: "retell-llm", llm_id: llm.llm_id },
        voice_id: "11labs-Adrian",
        language: "en-US",
        responsiveness: 1,
        interruption_sensitivity: 1,
        enable_backchannel: true,
        backchannel_frequency: 0.8,
        webhook_url: `${process.env.NEXT_PUBLIC_APP_URL}/api/retell-webhook`,
      })

      emit("builder", "done", `AI agent created — ${agent.agent_id.slice(0, 10)}...`)
      await logAgent("builder", "done", `Agent created`)

      //  AGENT 5: DASHBOARD DESIGNER 
      emit("designer", "running", "Checking template library...")
      await logAgent("designer", "running", "Checking template library...")

      const normType = research.businessType.toLowerCase().trim()

      // Priority 1: use pre-built knowledge base config for this industry (highest quality)
      let dashConfig: any = research.kbDashboardConfig?.sections ? {
        ...research.kbDashboardConfig,
        brandName: research.businessName + " AI",
        businessType: research.businessType,
        welcomeMessage: research.kbDashboardConfig.welcomeMessage
          || `Track every ${(research.kbDashboardConfig.terminology?.job ?? "job").toLowerCase()}, customer, and workflow in one screen.`,
      } : null
      let templateSource: string = dashConfig ? "knowledge_base" : "generated"
      let matchedTemplateId: string | null = null
      let matchedTemplateType: string | null = null

      // Load existing templates only if KB didn't already provide a config
      const { data: allTemplates } = !dashConfig ? await supabase
        .from("business_templates")
        .select("id, business_type, dashboard_config, use_count")
        .order("use_count", { ascending: false }) : { data: null }

      if (!dashConfig && allTemplates && allTemplates.length > 0) {
        // Ask AI: which template (if any) is close enough to reuse?
        const typeList = allTemplates.map(t => t.business_type).join("\n")
        const matchResult = await askClaude(`You are matching a new business to an existing dashboard template library using fuzzy industry matching.

New business type: "${normType}"
New business description: "${description}"

Available templates (these are the ONLY valid return values):
${typeList}

MATCHING RULES — apply in order:
1. MATCH if the new business is a specialization of an existing template type. Examples:
   "sushi restaurant" → matches "restaurant" 
   "indian grocery store" → matches "grocery store" 
   "pediatric dentist" → matches "dental clinic" or "dentist" 
   "crossfit gym" → matches "gym" or "fitness studio" 
   "nail salon" → matches "beauty salon" or "nail studio" 
   "luxury car detailing" → matches "auto detailing" or "car wash" 

2. NO MATCH if the business type serves fundamentally different customers or workflow. Examples:
   "wedding photographer" does NOT match "portrait studio" — different scheduling and deliverables ×
   "food truck" does NOT match "restaurant" — no table service, no reservations ×
   "law firm" does NOT match "consulting" — different compliance and billing needs ×

3. When uncertain, prefer NO MATCH — it is better to generate a fresh config than reuse a wrong one.

OUTPUT RULES:
- If a match exists: return ONLY the exact template type string from the list above, character-for-character. No changes, no quotes, no explanation.
- If no match exists: return ONLY the word: none
- Nothing else. No punctuation. No explanation. One line only.`, 60)

        trackUsage("matcher", matchResult)
        await saveTokens()
        const matchedType = matchResult.text.trim().toLowerCase().replace(/^"|"$/g, "")
        const matched = matchedType !== "none" && matchedType !== ""
          ? allTemplates.find(t => t.business_type === matchedType)
          : null

        if (matched) {
          emit("designer", "running", `Found ${matched.business_type} template — adapting for ${research.businessType}...`)
          dashConfig = {
            ...matched.dashboard_config,
            brandName: research.businessName + " AI",
            businessType: research.businessType,
            welcomeMessage: `Manage your ${research.businessType} — calls, ${matched.dashboard_config?.terminology?.customers ?? "customers"}, and more.`,
          }
          templateSource = "reused"
          matchedTemplateId = matched.id
          matchedTemplateType = matched.business_type
          // Increment use count fire-and-forget
          supabase.from("business_templates")
            .update({ use_count: (matched.use_count ?? 1) + 1, updated_at: new Date().toISOString() })
            .eq("id", matched.id).then(() => {})
        }
      }

      if (!dashConfig) {
        // No match found — generate brand new config with AI
        emit("designer", "running", `New business type — designing custom dashboard for ${research.businessType}...`)
        await logAgent("designer", "running", "Generating new template...")
        templateSource = "generated"

        const designerResult = await askClaude(`
You are a senior SaaS product designer building vertical-specific business dashboards. Design a dashboard for a real business owner who uses this every day.

BUSINESS CONTEXT:
- Name: ${research.businessName}
- Type: ${research.businessType}
- Services: ${research.keyServices?.join(", ")}
- Workflow: ${research.domainWorkflow?.slice(0, 5).join(" → ")}
- Customers: ${research.customerType}
- Industry: ${research.industry}

TASK: Design a dashboard config tailored to how this business actually operates. Use the real language and terminology of this specific industry.

COLOR: Pick the hex that fits this industry's brand personality:
  Medical/dental/clinic → #2563eb   |  Food/restaurant/cafe → #ea580c
  Beauty/spa/salon/nail → #db2777   |  Legal/finance/accounting → #1e3a5f
  Fitness/gym/sports → #16a34a      |  Auto/repair/mechanical → #374151
  Retail/fashion → #7c3aed          |  Education/tutoring → #0891b2
  Real estate → #92400e             |  Pet/veterinary → #15803d
  Tech/software/IT → #0f766e        |  Other → pick what genuinely fits

TERMINOLOGY: Use the exact words this industry uses — never generic words:
  auto repair shop → customer=Customer, customers=Customers, appointment=Appointment, appointments=Appointments, job=Repair Order, jobs=Repair Orders, inventory=Parts & Inventory, staff=Technicians
  dental clinic → customer=Patient, job=Treatment, inventory=Supplies, staff=Dentists
  law firm → customer=Client, job=Case, inventory=Documents, staff=Attorneys
  gym/fitness → customer=Member, job=Session, inventory=Equipment, staff=Trainers
  restaurant → customer=Guest, job=Order, inventory=Menu Items, staff=Staff
  tattoo studio → customer=Client, job=Tattoo, inventory=Supplies, staff=Artists
  For other types: use the real words people in that industry actually use

SECTIONS — CRITICAL RULES:
You MUST use ONLY these exact section IDs (no others, no custom ones):
  overview, calls, customers, inventory, appointments, jobs, staff, expenses, analytics, reviews, sms

ALL 11 IDs must appear. Set show=true or show=false (boolean) based on whether this business uses it daily:
  overview, calls, customers, expenses, analytics → ALWAYS true
  inventory → true if business manages physical stock (auto repair=PARTS, restaurant=INGREDIENTS, retail=PRODUCTS, medical=SUPPLIES). False for pure-service businesses.
  appointments → true if business books time slots. For auto repair: true (vehicle drop-off scheduling).
  jobs → true if business tracks work orders, cases, or projects. For auto repair: true (REPAIR ORDERS are the core unit of work).
  staff → true if shop has multiple employees/technicians. For auto repair: usually true.
  reviews → true for any customer-facing business. For auto repair: true.
  sms → true for any business that uses customer follow-ups. For auto repair: true.
The "label" for each section must use the domain terminology above (auto repair: jobs → "Repair Orders", inventory → "Parts & Inventory", customers → "Customers & Vehicles").

OVERVIEW CARDS: Exactly 4 cards. Use ONLY these metric values: calls_today, customers_today, inventory_low, appointments_today, jobs_active
Pick the 4 most relevant for this business type.

WELCOME MESSAGE: One specific sentence under 15 words telling the owner the value today. For auto repair: "Track every repair order, part, and customer from one screen."

OUTPUT: Return ONLY valid JSON. No markdown. No explanation. Booleans must be true/false not strings.

{
  "color": "",
  "brandName": "${research.businessName} AI",
  "businessType": "${research.businessType}",
  "welcomeMessage": "",
  "terminology": {
    "customer": "",
    "customers": "",
    "appointment": "",
    "appointments": "",
    "job": "",
    "jobs": "",
    "inventory": "",
    "staff": ""
  },
  "sections": [
    { "id": "overview",      "label": "Overview",         "show": true },
    { "id": "calls",         "label": "AI Call Logs",     "show": true },
    { "id": "customers",     "label": "",                 "show": true },
    { "id": "inventory",     "label": "",                 "show": false },
    { "id": "appointments",  "label": "",                 "show": false },
    { "id": "jobs",          "label": "",                 "show": false },
    { "id": "staff",         "label": "",                 "show": false },
    { "id": "expenses",      "label": "Expenses",         "show": true },
    { "id": "analytics",     "label": "Analytics",        "show": true },
    { "id": "reviews",       "label": "Reviews",          "show": false },
    { "id": "sms",           "label": "SMS Campaigns",    "show": false }
  ],
  "overviewCards": [
    { "label": "", "metric": "calls_today",        "color": "" },
    { "label": "", "metric": "customers_today",    "color": "" },
    { "label": "", "metric": "appointments_today", "color": "" },
    { "label": "", "metric": "jobs_active",        "color": "" }
  ]
}`, 1000)

        trackUsage("designer", designerResult)
        await saveTokens()
        dashConfig = parseJSON(designerResult.text, {
          color: "#6366f1",
          brandName: research.businessName + " AI",
          businessType: research.businessType,
          welcomeMessage: "Manage your business with AI.",
          terminology: { customer: "Customer", customers: "Customers", appointment: "Appointment", appointments: "Appointments", job: "Job", jobs: "Jobs", inventory: "Inventory", staff: "Staff" },
          sections: [
            { id: "overview", label: "Overview", show: true },
            { id: "calls", label: "AI Call Logs", show: true },
            { id: "customers", label: "Customers", show: true },
            { id: "inventory", label: "Inventory", show: true },
            { id: "appointments", label: "Appointments", show: true },
            { id: "jobs", label: "Jobs", show: true },
            { id: "staff", label: "Staff", show: true },
            { id: "expenses", label: "Expenses", show: true },
            { id: "analytics", label: "Analytics", show: true },
          ],
          overviewCards: [
            { label: "AI Calls Today", metric: "calls_today", color: "#6366f1" },
            { label: "Customers Today", metric: "customers_today", color: "#50c8a0" },
            { label: "Low Stock", metric: "inventory_low", color: "#f59e0b" },
            { label: "Active Jobs", metric: "jobs_active", color: "#e05555" },
          ],
        })

        // Save as new template for ALL future businesses of this type
        supabase.from("business_templates").upsert({
          business_type: normType,
          dashboard_config: { ...dashConfig, brandName: normType + " AI" },
          use_count: 1,
          updated_at: new Date().toISOString(),
        }, { onConflict: "business_type" }).then(() => {})
      }

      const visibleSections = dashConfig.sections?.filter((s: any) => s.show).length ?? 7
      const designerMsg = templateSource === "knowledge_base"
        ? `${research.businessType} expert dashboard loaded — ${visibleSections} industry-specific sections`
        : templateSource === "reused"
        ? `Using ${matchedTemplateType} template — adapted for ${research.businessType} (${visibleSections} sections)`
        : `New template created for ${research.businessType} — ${visibleSections} sections`
      emit("designer", "done", designerMsg)
      await logAgent("designer", "done", `${visibleSections} sections (${templateSource})`)

      //  AGENT 6: PROVISIONER 
      emit("provisioner", "running", "Setting up your account and workspace...")
      await logAgent("provisioner", "running", "Setting up account...")

      const { data: tenant, error: tenantErr } = await supabase
        .from("tenants")
        .insert([{
          name: research.businessName,
          business_type: research.businessType,
          status: "pending",
          description,
          needs_custom: true,
        }])
        .select().single()
      if (tenantErr) throw new Error("Failed to create workspace: " + tenantErr.message)

      // Check existing user
      const { data: existingUsers } = await supabase.auth.admin.listUsers()
      const existingUser = existingUsers?.users?.find(u => u.email === email)
      if (existingUser) {
        await supabase.from("tenants").delete().eq("id", tenant.id)
        controller.enqueue(encoder.encode(`data: ${JSON.stringify({ agentId: "__exists__", email })}\n\n`))
        controller.close()
        return
      }

      const password = genPassword()
      const { data: authData, error: authErr } = await supabase.auth.admin.createUser({ email, password, email_confirm: true })
      if (authErr) {
        await supabase.from("tenants").delete().eq("id", tenant.id)
        throw new Error("Failed to create account: " + authErr.message)
      }

      const { error: profileErr } = await supabase.from("profiles").insert([{
        id: authData.user.id,
        role: "universal",
        name: research.businessName,
        tenant_id: tenant.id,
      }])
      if (profileErr) throw new Error("Failed to create profile: " + profileErr.message)

      const { error: settingsErr } = await supabase.from("tenant_settings").upsert({
        tenant_id: tenant.id,
        feature_ai_calls: true,
        feature_sms: true,
        feature_brain: true,
        feature_reviews: true,
        retell_agent_id: agent.agent_id,
        retell_llm_id: llm.llm_id,
        dashboard_config: dashConfig,
        updated_at: new Date().toISOString(),
      }, { onConflict: "tenant_id" })
      if (settingsErr) throw new Error("Failed to save settings: " + settingsErr.message)

      // Auto-seed services from the AI-extracted key services (price null — owner fills in)
      if (research.keyServices?.length) {
        const serviceRows = research.keyServices.map((name: string) => ({
          tenant_id: tenant.id,
          name,
          is_active: true,
        }))
        await supabase.from("services").insert(serviceRows)
      }

      // Seed gym-specific default data when business is a gym/fitness center
      const bTypeForSeed = research.businessType?.toLowerCase() ?? ""
      if (getDashboardRoute(bTypeForSeed) === "/dashboard/gym") {
        const uid = authData.user.id
        const tid = tenant.id
        // Default membership plans
        await supabase.from("gym_membership_plans").insert([
          { user_id: uid, tenant_id: tid, name: "Monthly Unlimited", price: 49, billing_cycle: "monthly", features: ["Unlimited classes", "Locker access", "Guest pass (1/month)"], active: true },
          { user_id: uid, tenant_id: tid, name: "Annual Membership", price: 399, billing_cycle: "annual", features: ["All Monthly benefits", "2 free PT sessions", "Priority class booking"], active: true },
          { user_id: uid, tenant_id: tid, name: "Drop-In Pass", price: 15, billing_cycle: "drop_in", features: ["Single visit", "Full facility access"], active: true },
        ])
        // Default class schedule
        await supabase.from("gym_classes").insert([
          { user_id: uid, tenant_id: tid, name: "Morning HIIT", instructor: "Coach", day_of_week: 1, start_time: "06:00", duration_min: 45, max_capacity: 20, active: true },
          { user_id: uid, tenant_id: tid, name: "Yoga Flow", instructor: "Instructor", day_of_week: 3, start_time: "09:00", duration_min: 60, max_capacity: 15, active: true },
          { user_id: uid, tenant_id: tid, name: "Strength Training", instructor: "Coach", day_of_week: 5, start_time: "07:00", duration_min: 60, max_capacity: 12, active: true },
          { user_id: uid, tenant_id: tid, name: "Zumba", instructor: "Instructor", day_of_week: 6, start_time: "10:00", duration_min: 60, max_capacity: 25, active: true },
        ])
      }

      emit("provisioner", "done", `Workspace ready for ${research.businessName}`)
      await logAgent("provisioner", "done", "Workspace created")

      //  AGENT 7: VERIFIER 
      emit("verifier", "running", "Verifying everything is live...")
      await logAgent("verifier", "running", "Verifying...")

      const { data: profileCheck, error: profileCheckErr } = await supabase.from("profiles").select("id").eq("id", authData.user.id).single()
      if (!profileCheck) throw new Error(`Profile verify failed: ${profileCheckErr?.message ?? "not found"} (uid: ${authData.user.id})`)
      const { data: settingsCheck, error: settingsCheckErr } = await supabase.from("tenant_settings").select("tenant_id").eq("tenant_id", tenant.id).single()
      if (!settingsCheck) throw new Error(`Settings verify failed: ${settingsCheckErr?.message ?? "not found"}`)

      emit("verifier", "done", "All systems verified ")
      await logAgent("verifier", "done", "All systems live")

      //  WELCOME EMAIL 
      const appUrl = process.env.NEXT_PUBLIC_APP_URL ?? "https://app.creaivelabs.com"
      fetch(`${appUrl}/api/email`, {
        method: "POST",
        headers: { Authorization: `Bearer ${process.env.CRON_SECRET?.replace(/\\n/g, "").trim() ?? ""}`, "Content-Type": "application/json", "x-internal-secret": process.env.CRON_SECRET?.trim() ?? "" },
        body: JSON.stringify({
          to: email,
          type: "welcome",
          data: {
            email,
            setupLink: await passwordSetupLink(supabase, email),
            businessName: research.businessName,
            businessType: research.businessType,
          },
        }),
      }).catch(e => console.warn("Welcome email failed:", e.message))

      //  DONE 
      await logDone(research.businessName, research.businessType)
      const bType = research.businessType?.toLowerCase() ?? ""
      function getDashboardRoute(t: string): string {
        if (t.includes("gym") || t.includes("fitness") || t.includes("crossfit") || t.includes("yoga") || t.includes("pilates") || t.includes("personal train") || t.includes("martial arts") || t.includes("boxing") || t.includes("mma") || t.includes("karate") || t.includes("kickbox"))
          return "/dashboard/gym"
        if (t.includes("auto repair") || t.includes("auto body") || t.includes("car repair") || t.includes("mechanic") || t.includes("towing") || t.includes("tire shop") || t.includes("car wash") || t.includes("auto detailing") || t.includes("body shop"))
          return "/dashboard/auto"
        if (t.includes("dental") || t.includes("dentist") || t.includes("optom") || t.includes("chiro") || t.includes("physical therapy") || t.includes("veterinar") || t.includes("urgent care") || t.includes("medical clinic") || t.includes("medical practice") || t.includes("occupational therapy"))
          return "/dashboard/clinic"
        if (t.includes("medical spa") || t.includes("medspa") || t.includes("spa") || t.includes("massage") || t.includes("nail salon") || t.includes("nail studio") || t.includes("lash") || t.includes("tattoo") || t.includes("wax") || t.includes("estheti") || t.includes("day spa"))
          return "/dashboard/spa"
        if (t.includes("hair salon") || t.includes("hair studio") || t.includes("barber") || t.includes("blow dry") || t.includes("beauty salon") || t.includes("pet grooming") || t.includes("dog grooming") || t.includes("dog boarding") || t.includes("pet boarding") || t.includes("pet hotel") || t.includes("dog daycare") || t.includes("dog kennel"))
          return "/dashboard/grooming"
        if (t.includes("landscap") || t.includes("lawn") || t.includes("yard care") || t.includes("mowing") || t.includes("pool service") || t.includes("pool cleaning") || t.includes("pool maintenance") || t.includes("tree service") || t.includes("irrigation"))
          return "/dashboard/landscaping"
        if (t.includes("photograph") || t.includes("portrait studio") || t.includes("wedding photo") || t.includes("videograph") || t.includes("photo studio"))
          return "/dashboard/photography"
        if (t.includes("food truck") || t.includes("mobile food") || t.includes("food cart") || t.includes("mobile kitchen"))
          return "/dashboard/foodtruck"
        if (t.includes("restaurant") || t.includes("diner") || t.includes("eatery") || t.includes("bistro") || t.includes("cafe") || t.includes("coffee shop") || t.includes("coffeehouse") || t.includes("bakery") || t.includes("pizza") || t.includes("bar and nightclub") || t.includes("nightclub") || t.includes("pub") || t.includes("tavern") || t.includes("catering service") || t.includes("catering company"))
          return "/dashboard/restaurant"
        if (t.includes("plumb") || t.includes("hvac") || t.includes("heating and cooling") || t.includes("electrical") || t.includes("electrician") || t.includes("house cleaning") || t.includes("cleaning service") || t.includes("painting contractor") || t.includes("house painter") || t.includes("roofing") || t.includes("pest control") || t.includes("exterminator") || t.includes("moving company") || t.includes("mover") || t.includes("handyman") || t.includes("general contractor") || t.includes("construction"))
          return "/dashboard/contractor"
        return "/dashboard/universal"
      }
      const dashboardRoute = getDashboardRoute(bType)
      done({
        business: {
          name: research.businessName,
          type: research.businessType,
          services: research.keyServices,
          tagline: strategy.tagline,
        },
        credentials: { email, password },
        dashboard: dashboardRoute,
        agentId: agent.agent_id,
      })

    } catch (err: any) {
      await logError(err.message || "Something went wrong")
      fail(err.message || "Something went wrong")
    }
  })()

  return new Response(stream, {
    headers: {
      "Content-Type": "text/event-stream",
      "Cache-Control": "no-cache",
      "Connection": "keep-alive",
      "X-Accel-Buffering": "no",
    },
  })
}
