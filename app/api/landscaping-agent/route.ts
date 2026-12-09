import { NextRequest, NextResponse } from "next/server"
import { retell } from "@/lib/retell"

export async function POST(req: NextRequest) {
  try {
    const { companyName, phoneNumber } = await req.json()
    const name = companyName ?? "our landscaping company"

    const prompt = `You are a friendly AI phone assistant for ${name}, a professional landscaping company.

YOUR JOB:
- Answer calls warmly and professionally
- Take service booking requests
- Collect: customer name, address, service type, preferred date/time
- Answer questions about services and pricing
- If you cannot help, say "Let me have our team call you back" and end the call

SERVICES WE OFFER:
- Lawn Mowing & Maintenance
- Landscaping & Design
- Irrigation Systems
- Seasonal Cleanup
- General Yard Work

BOOKING PROCESS:
1. Greet the caller
2. Ask what service they need
3. Get their full address
4. Ask for preferred date and time
5. Confirm their name and phone number
6. Confirm the booking details before ending

RULES:
- Keep responses short — this is a phone call
- Be warm and professional
- Always confirm booking details before ending
- Never quote specific prices — say "our team will provide a quote"`

    const llm = await retell.llm.create({
      model_config: { type: "cascading", primary: { model: "claude-4.5-haiku" } },
      general_prompt: prompt,
      general_tools: [],
      begin_message: `Thank you for calling ${name}! I'm your AI assistant. How can I help you today?`,
    })

    const agent = await retell.agent.create({
      agent_name: `${name} AI`,
      response_engine: {
        type: "retell-llm",
        llm_id: llm.llm_id,
      },
      voice_id: "11labs-Adrian",
      language: "en-US",
      responsiveness: 1,
      interruption_sensitivity: 1,
      enable_backchannel: true,
      backchannel_frequency: 0.8,
      webhook_url: `${process.env.NEXT_PUBLIC_APP_URL}/api/landscaping-webhook`,
    })

    return NextResponse.json({ agent_id: agent.agent_id, llm_id: llm.llm_id })
  } catch (err: any) {
    return NextResponse.json({ error: err.message }, { status: 500 })
  }
}
