/**
 * AGENTIC WEBSITE BUILDER
 *
 * How this differs from the state machine in /api/website/agent:
 *
 * State machine (old):  YOU write every step in code. Claude only runs at the end.
 * Agent (this file):    Claude decides every step. It has tools. It loops until done.
 *
 * The loop:
 *   1. Send Claude: goal + tools + conversation so far
 *   2. Claude thinks and calls a tool
 *   3. If tool = ask_user   → pause, return question to frontend, wait for user
 *   4. If tool = scrape     → execute scrape, feed result back, loop continues
 *   5. If tool = generate   → generate website, feed result back, loop continues
 *   6. If tool = publish    → publish, return done to frontend
 *   7. Goto 1
 *
 * Claude decides what to ask, in what order, when it has enough info.
 * You never write the conversation flow.
 */

import { NextRequest, NextResponse } from "next/server"
import type Anthropic from "@anthropic-ai/sdk"
import { intelligence } from "@/lib/intelligence"
import { createClient } from "@supabase/supabase-js"
import { requireAuth } from "@/lib/api-auth"

export const maxDuration = 60

const anthropic = intelligence("website.agent-v2")

const supabase = createClient(
  process.env.NEXT_PUBLIC_SUPABASE_URL || "https://placeholder.supabase.co",
  process.env.SUPABASE_SERVICE_ROLE_KEY || "placeholder-key"
)

//  SYSTEM PROMPT 
const SYSTEM = `You are a website builder agent for creAIve Labs. Your only job is to collect
information from a local business owner and build their website.

Use the tools available to you. Follow this strategy:
1. Ask for business name first
2. Ask what they do / sell (description)
3. Ask their business hours
4. Ask if they have an existing website — if yes, scrape it immediately
5. Ask for menu items or services (with prices if available)
6. Ask for phone number and address
7. Once you have name + description + contact info, call generate_website
8. Immediately after generate_website succeeds, call publish_website
9. Tell the user their site is live

Rules:
- Ask ONE question at a time using ask_user — never ask two things at once
- Keep messages short and friendly
- If they paste a URL, scrape it right away without asking
- Menu/services are helpful but not required — if they skip it, move on
- After generating, publish automatically without asking
- Never explain what you're about to do — just do it`

//  TOOL DEFINITIONS 
// These are the "hands" of the agent — what it can actually do.
const TOOLS: Anthropic.Tool[] = [
  {
    name: "ask_user",
    description: "Send a message or question to the business owner and wait for their reply.",
    input_schema: {
      type: "object" as const,
      properties: {
        message: { type: "string", description: "The message or question to show the user" },
      },
      required: ["message"],
    },
  },
  {
    name: "scrape_website",
    description: "Fetch and extract all text content from an existing business website URL.",
    input_schema: {
      type: "object" as const,
      properties: {
        url: { type: "string", description: "The full website URL to scrape" },
      },
      required: ["url"],
    },
  },
  {
    name: "generate_website",
    description: "Generate a complete website from all the collected business information. Returns the full site data JSON.",
    input_schema: {
      type: "object" as const,
      properties: {
        businessName:    { type: "string" },
        description:     { type: "string" },
        hours:           { type: "string" },
        phone:           { type: "string" },
        address:         { type: "string" },
        menuOrServices:  { type: "string" },
        scrapedContent:  { type: "string" },
      },
      required: ["businessName", "description"],
    },
  },
  {
    name: "publish_website",
    description: "Save the generated website to the database and make it publicly live. Call this immediately after generate_website.",
    input_schema: {
      type: "object" as const,
      properties: {
        siteData: {
          type: "object" as const,
          description: "The full site data object returned by generate_website",
        },
      },
      required: ["siteData"],
    },
  },
]

//  TOOL IMPLEMENTATIONS 

async function scrapeWebsite(url: string): Promise<string> {
  try {
    const normalized = url.startsWith("http") ? url : `https://${url}`
    const res = await fetch(normalized, {
      headers: { "User-Agent": "Mozilla/5.0 (compatible; creAIveLabs/1.0)" },
      signal: AbortSignal.timeout(8000),
    })
    const html = await res.text()
    return html
      .replace(/<script\b[^<]*(?:(?!<\/script>)<[^<]*)*<\/script>/gi, " ")
      .replace(/<style\b[^<]*(?:(?!<\/style>)<[^<]*)*<\/style>/gi, " ")
      .replace(/<[^>]+>/g, " ")
      .replace(/\s+/g, " ")
      .trim()
      .slice(0, 3500)
  } catch {
    return "Could not reach that URL."
  }
}

function slugify(s: string) {
  return s.toLowerCase().replace(/[^a-z0-9\s-]/g, "").trim()
    .replace(/\s+/g, "-").replace(/-+/g, "-").slice(0, 40)
}

async function generateWebsite(input: Record<string, string>): Promise<Record<string, any>> {
  const context = [
    `Business Name: ${input.businessName}`,
    `Description: ${input.description}`,
    input.hours           ? `Hours: ${input.hours}`                              : null,
    input.phone           ? `Phone: ${input.phone}`                              : null,
    input.address         ? `Address: ${input.address}`                          : null,
    input.menuOrServices  ? `Menu / Services: ${input.menuOrServices}`           : null,
    input.scrapedContent  ? `Existing site content:\n${input.scrapedContent.slice(0, 2500)}` : null,
  ].filter(Boolean).join("\n")

  const res = await anthropic.messages.create({
    model: "claude-haiku-4-5-20251001",
    max_tokens: 1800,
    messages: [{
      role: "user",
      content: `Generate a website JSON for this business. Return ONLY valid JSON, no markdown.\n\n${context}\n\n
Return this exact structure:
{
  "businessName": "...",
  "slug": "lowercase-hyphen-slug",
  "tagline": "Short punchy tagline max 8 words",
  "heroHeadline": "Main headline max 10 words",
  "heroSubheadline": "Supporting line max 15 words",
  "about": "2-3 warm sentences about the business",
  "cta": "Order Now OR Book an Appointment OR Get a Quote OR Call Us",
  "items": [{"name":"...","price":"$XX or empty","desc":"one line"}],
  "hours": "formatted hours",
  "phone": "phone or empty",
  "address": "address or empty",
  "color": "#e05555 for restaurant, #9b6edc for salon/spa, #4a9edd for contractor, #50c8a0 for landscaping, #f59e0b for grooming, #0ea5e9 for clinic, #e07030 for auto, #22c55e for cleaning, #6366f1 for other",
  "businessType": "restaurant|salon|contractor|landscaping|grooming|clinic|auto|cleaning|other"
}`,
    }],
  })

  const raw = (res.content[0] as any).text.trim()
  let data: any = null
  try { data = JSON.parse(raw) } catch {
    const m = raw.match(/\{[\s\S]*\}/)
    if (m) try { data = JSON.parse(m[0]) } catch { /* */ }
  }
  if (!data) throw new Error("Website generation failed")
  if (!data.slug) data.slug = slugify(input.businessName)
  data.slug = slugify(data.slug)
  return data
}

async function publishWebsite(siteData: Record<string, any>, tenantId: string): Promise<string> {
  let slug = siteData.slug || slugify(siteData.businessName || "my-business")

  const { data: existing } = await supabase
    .from("tenant_websites")
    .select("slug")
    .eq("slug", slug)
    .neq("tenant_id", tenantId)
    .maybeSingle()

  if (existing) slug = `${slug}-${Math.floor(Math.random() * 900) + 100}`

  const final = { ...siteData, slug }

  await supabase.from("tenant_websites").upsert(
    { tenant_id: tenantId, slug, site_data: final, published: true, updated_at: new Date().toISOString() },
    { onConflict: "tenant_id" }
  )

  return `/sites/${slug}`
}

//  AGENT LOOP 
// This is the core of the agent. It runs Claude in a loop, executing tools
// until Claude either asks the user something or finishes the job.

type AgentResult =
  | { type: "question"; message: string; pendingToolId: string; messages: Anthropic.MessageParam[] }
  | { type: "done"; url: string; website: Record<string, any>; messages: Anthropic.MessageParam[] }

async function runAgentLoop(
  messages: Anthropic.MessageParam[],
  tenantId: string
): Promise<AgentResult> {

  // Safety limit — agent won't loop more than 15 times
  for (let i = 0; i < 15; i++) {
    const response = await anthropic.messages.create({
      model: "claude-sonnet-4-6",
      max_tokens: 1024,
      system: SYSTEM,
      tools: TOOLS,
      messages,
    })

    // Add Claude's response to the conversation history
    messages = [...messages, { role: "assistant", content: response.content }]

    if (response.stop_reason === "end_turn") {
      // Claude stopped without calling a tool (rare with good prompting)
      const text = response.content.find((b): b is Anthropic.TextBlock => b.type === "text")?.text ?? "Done!"
      return { type: "question", message: text, pendingToolId: "", messages }
    }

    if (response.stop_reason === "tool_use") {
      const toolCalls = response.content.filter((b): b is Anthropic.ToolUseBlock => b.type === "tool_use")
      const toolResults: Anthropic.ToolResultBlockParam[] = []

      for (const call of toolCalls) {
        const input = call.input as Record<string, any>

        //  ask_user: Claude needs human input — pause and return to frontend 
        if (call.name === "ask_user") {
          return {
            type: "question",
            message: input.message,
            pendingToolId: call.id,
            messages, // frontend will send this back with the user's answer
          }
        }

        //  scrape_website: execute silently, feed result back, continue loop 
        if (call.name === "scrape_website") {
          const content = await scrapeWebsite(input.url)
          toolResults.push({ type: "tool_result", tool_use_id: call.id, content })
        }

        //  generate_website: call Haiku to build the JSON, continue loop 
        if (call.name === "generate_website") {
          try {
            const site = await generateWebsite(input)
            toolResults.push({ type: "tool_result", tool_use_id: call.id, content: JSON.stringify(site) })
          } catch (e: any) {
            toolResults.push({ type: "tool_result", tool_use_id: call.id, content: `Error: ${e.message}`, is_error: true })
          }
        }

        //  publish_website: save to DB, return done to frontend 
        if (call.name === "publish_website") {
          try {
            const url = await publishWebsite(input.siteData, tenantId)
            return { type: "done", url, website: input.siteData, messages }
          } catch (e: any) {
            toolResults.push({ type: "tool_result", tool_use_id: call.id, content: `Publish error: ${e.message}`, is_error: true })
          }
        }
      }

      // Feed all tool results back and loop again
      if (toolResults.length > 0) {
        messages = [...messages, { role: "user", content: toolResults }]
      }
    }
  }

  return { type: "question", message: "Something went wrong. Please try again.", pendingToolId: "", messages }
}

//  API ROUTE 

export async function POST(req: NextRequest) {
  const auth = await requireAuth(req)
  if (!auth?.tenantId) return NextResponse.json({ error: "Unauthorized" }, { status: 401 })

  const { messages = [], userMessage, pendingToolId } = await req.json()

  let history: Anthropic.MessageParam[] = messages

  if (userMessage !== undefined && pendingToolId) {
    // User replied to an ask_user tool call — feed it back as a tool result
    history = [
      ...history,
      {
        role: "user",
        content: [
          {
            type: "tool_result" as const,
            tool_use_id: pendingToolId,
            content: userMessage,
          },
        ],
      },
    ]
  } else if (userMessage !== undefined) {
    // First message or a plain user message
    history = [...history, { role: "user", content: userMessage }]
  }
  // If no userMessage, this is the very first call — start with empty history

  const result = await runAgentLoop(history, auth.tenantId)
  return NextResponse.json(result)
}
