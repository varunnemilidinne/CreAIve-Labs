import { NextRequest, NextResponse } from "next/server"
import { tenantFor } from "@/lib/api-session"
import { createClient } from "@supabase/supabase-js"
import { intelligence } from "@/lib/intelligence"
import { friendlyAIError } from "@/lib/ai-error"

export const maxDuration = 60

const supabase = createClient(
  process.env.NEXT_PUBLIC_SUPABASE_URL || "https://placeholder.supabase.co",
  process.env.SUPABASE_SERVICE_ROLE_KEY || "placeholder-key"
)
const anthropic = intelligence("prep.sheet")

function addDays(d: Date, n: number): Date { const x = new Date(d); x.setDate(x.getDate() + n); return x }
function toISO(d: Date): string { return `${d.getFullYear()}-${String(d.getMonth()+1).padStart(2,"0")}-${String(d.getDate()).padStart(2,"0")}` }
function cToF(c: number): number { return Math.round(c * 9/5 + 32) }
const DAY = ["Sun","Mon","Tue","Wed","Thu","Fri","Sat"]

const WMO: Record<number,{label:string;emoji:string}> = {
  0:{label:"Clear sky",emoji:""},1:{label:"Mainly clear",emoji:""},2:{label:"Partly cloudy",emoji:""},
  3:{label:"Overcast",emoji:""},45:{label:"Foggy",emoji:""},48:{label:"Foggy",emoji:""},
  51:{label:"Light drizzle",emoji:""},53:{label:"Drizzle",emoji:""},55:{label:"Heavy drizzle",emoji:""},
  61:{label:"Light rain",emoji:""},63:{label:"Rain",emoji:""},65:{label:"Heavy rain",emoji:""},
  71:{label:"Light snow",emoji:""},73:{label:"Snow",emoji:""},75:{label:"Heavy snow",emoji:""},
  80:{label:"Showers",emoji:""},81:{label:"Rain showers",emoji:""},82:{label:"Heavy showers",emoji:""},
  95:{label:"Thunderstorm",emoji:""},
}
function wmo(code: number) { return WMO[code] ?? {label:"Unknown",emoji:""} }

async function fetchWeather(lat: number, lng: number, days: number) {
  try {
    const url = `https://api.open-meteo.com/v1/forecast?latitude=${lat}&longitude=${lng}&daily=temperature_2m_max,temperature_2m_min,precipitation_sum,precipitation_probability_max,weathercode&hourly=temperature_2m,precipitation_probability,weathercode&timezone=auto&forecast_days=${Math.min(days, 16)}`
    const res = await fetch(url, { signal: AbortSignal.timeout(8000) })
    if (!res.ok) return null
    const json = await res.json()
    return { daily: json.daily, hourly: json.hourly }
  } catch { return null }
}

async function getBookings(tenantId: string, bizType: string, start: string, end: string) {
  if (bizType === "grooming") {
    const { data } = await supabase.from("grooming_appointments")
      .select("id,dog_name,customer_name,service_type,requested_date,requested_time,duration_minutes,status,breed,notes")
      .eq("tenant_id", tenantId).gte("requested_date", start).lte("requested_date", end).neq("status","cancelled")
      .order("requested_date").order("requested_time")
    return data ?? []
  }
  if (bizType === "restaurant") {
    const { data } = await supabase.from("reservations")
      .select("id,customer_name,party_size,date,time,status,special_requests,table_section")
      .eq("tenant_id", tenantId).gte("date", start).lte("date", end).neq("status","cancelled")
      .order("date").order("time")
    return data ?? []
  }
  if (bizType === "landscaping") {
    const { data } = await supabase.from("landscaping_projects")
      .select("id,title,client_name,service_type,scheduled_date,status,notes,value")
      .eq("tenant_id", tenantId).gte("scheduled_date", start).lte("scheduled_date", end).neq("status","cancelled")
      .order("scheduled_date")
    return data ?? []
  }
  const { data } = await supabase.from("projects")
    .select("id,title,client_name,service_type,scheduled_date,status,notes,value")
    .eq("tenant_id", tenantId).gte("scheduled_date", start).lte("scheduled_date", end).neq("status","cancelled")
    .order("scheduled_date")
  return data ?? []
}

async function getHistorical(tenantId: string, bizType: string) {
  const end = toISO(new Date())
  const start = toISO(addDays(new Date(), -84)) // 12 weeks
  if (bizType === "grooming") {
    const { data } = await supabase.from("grooming_appointments")
      .select("requested_date,service_type,status").eq("tenant_id", tenantId)
      .gte("requested_date", start).lte("requested_date", end).neq("status","cancelled")
    return data ?? []
  }
  if (bizType === "restaurant") {
    const { data } = await supabase.from("reservations")
      .select("date,party_size,status").eq("tenant_id", tenantId)
      .gte("date", start).lte("date", end).neq("status","cancelled")
    return data ?? []
  }
  return []
}

export async function POST(req: NextRequest) {
  try {
    const token = req.headers.get("authorization")?.replace("Bearer ","")
    if (!token) return NextResponse.json({error:"Unauthorized"},{status:401})
    const { data: { user } } = await supabase.auth.getUser(token)
    if (!user) return NextResponse.json({error:"Unauthorized"},{status:401})

    const { tenantId: requested, businessType, view = "day", lat = 40.7128, lng = -74.0060 } = await req.json()
    const tenantId = tenantFor(req, requested)
    if (!tenantId) return NextResponse.json({error:"tenantId required"},{status:400})

    const tomorrow = addDays(new Date(), 1)
    let start: string, end: string, fDays: number
    if (view === "day") {
      start = toISO(tomorrow); end = toISO(tomorrow); fDays = 2
    } else if (view === "week") {
      start = toISO(tomorrow); end = toISO(addDays(tomorrow, 6)); fDays = 9
    } else {
      start = toISO(tomorrow); end = toISO(addDays(tomorrow, 29)); fDays = 16
    }

    const [weather, bookings, historical, menuItems, lowStock] = await Promise.all([
      fetchWeather(lat, lng, fDays),
      getBookings(tenantId, businessType, start, end),
      getHistorical(tenantId, businessType),
      businessType === "restaurant"
        ? supabase.from("menu_items").select("name,category,price,batch_size,prep_time_minutes").eq("tenant_id", tenantId).eq("active", true).order("category").then(r => r.data ?? [])
        : Promise.resolve([]),
      businessType === "restaurant"
        ? supabase.from("inventory_items").select("name,unit,current_stock,reorder_point,category").eq("tenant_id", tenantId).then(r => (r.data ?? []).filter((i: any) => i.current_stock <= i.reorder_point))
        : Promise.resolve([]),
    ])

    // Process daily weather
    const daily = weather?.daily
    const hourly = weather?.hourly
    const weatherDays = ((daily?.time ?? []) as string[]).map((date: string, i: number) => ({
      date, tempMax: cToF(daily.temperature_2m_max[i]), tempMin: cToF(daily.temperature_2m_min[i]),
      precipitation: Math.round((daily.precipitation_sum[i] ?? 0) * 10) / 10,
      precipProb: daily.precipitation_probability_max[i] ?? 0,
      ...wmo(daily.weathercode[i]),
    })).filter((w: any) => w.date >= start && w.date <= end)

    // Process hourly weather — only for tomorrow (day view)
    const weatherHourly = view === "day" && hourly ? ((hourly.time ?? []) as string[]).reduce((acc: any[], time: string, i: number) => {
      const [datePart, hourPart] = time.split("T")
      if (datePart === start) {
        const h = parseInt(hourPart.split(":")[0])
        acc.push({
          hour: h,
          timeLabel: h === 0 ? "12 AM" : h < 12 ? `${h} AM` : h === 12 ? "12 PM" : `${h-12} PM`,
          temp: cToF(hourly.temperature_2m[i]),
          precipProb: hourly.precipitation_probability[i] ?? 0,
          ...wmo(hourly.weathercode[i]),
        })
      }
      return acc
    }, []) : []

    // Group bookings by date
    const byDate: Record<string, any[]> = {}
    bookings.forEach((b: any) => {
      const d = b.requested_date || b.date || b.scheduled_date
      if (!byDate[d]) byDate[d] = []
      byDate[d].push(b)
    })

    // Historical avg per day-of-week
    const histDow: Record<number, number[]> = {0:[],1:[],2:[],3:[],4:[],5:[],6:[]}
    const histByDate: Record<string, number> = {}
    historical.forEach((h: any) => {
      const d = h.requested_date || h.date
      if (!d) return
      const cnt = businessType === "restaurant" ? (h.party_size ?? 2) : 1
      histByDate[d] = (histByDate[d] ?? 0) + cnt
    })
    Object.entries(histByDate).forEach(([d, cnt]) => {
      histDow[new Date(d+"T12:00:00").getDay()].push(cnt)
    })
    const avgDow: Record<number,number> = {}
    Object.entries(histDow).forEach(([dow, arr]) => {
      avgDow[parseInt(dow)] = arr.length ? Math.round(arr.reduce((a,b)=>a+b,0)/arr.length) : 0
    })

    // Stats
    const totalBookings = bookings.length
    const totalCovers = businessType === "restaurant"
      ? bookings.reduce((s: number, r: any) => s + (r.party_size ?? 2), 0) : totalBookings

    // AI prompt
    const dateLines = Object.entries(byDate).map(([date, items]) => {
      const w = weatherDays.find((x: any) => x.date === date)
      const dow = new Date(date+"T12:00:00").getDay()
      const avg = avgDow[dow] ?? 0
      const weatherStr = w ? `${w.emoji} ${w.label} ${w.tempMax}°F/${w.tempMin}°F rain${w.precipProb}%` : "weather unavailable"

      if (businessType === "grooming") {
        const svc: Record<string,number> = {}
        items.forEach((a:any) => { svc[a.service_type||"Unknown"]=(svc[a.service_type||"Unknown"]||0)+1 })
        const breeds = [...new Set(items.map((a:any) => a.breed).filter(Boolean))].slice(0,5).join(", ")
        const notes = items.filter((a:any)=>a.notes).map((a:any)=>a.notes).slice(0,3).join("; ")
        return `${date} ${DAY[dow]} | ${weatherStr} | ${items.length} appts (avg ${avg}) | Services: ${Object.entries(svc).map(([s,c])=>`${c}x${s}`).join(",")} | Breeds: ${breeds||"mixed"} | Notes: ${notes||"none"}`
      }
      if (businessType === "restaurant") {
        const covers = items.reduce((s:number,r:any)=>s+(r.party_size??2),0)
        const peakHours: Record<string,number> = {}
        items.forEach((r:any) => { if(r.time){ const h=r.time.slice(0,2); peakHours[h]=(peakHours[h]||0)+(r.party_size??2) } })
        const peak = Object.entries(peakHours).sort((a,b)=>Number(b[1])-Number(a[1]))[0]
        const specials = items.filter((r:any)=>r.special_requests).map((r:any)=>`${r.customer_name}: ${r.special_requests}`).join("; ")
        return `${date} ${DAY[dow]} | ${weatherStr} | ${items.length} reservations ${covers} covers (hist avg ${avg} covers) | Peak: ${peak?`${peak[0]}:00 (${peak[1]} covers)`:"spread"} | Special requests: ${specials||"none"}`
      }
      const vals = items.filter((p:any)=>p.value).map((p:any)=>Number(p.value))
      const rev = vals.reduce((s:number,v:number)=>s+v,0)
      return `${date} ${DAY[dow]} | ${weatherStr} | ${items.length} jobs | Est. revenue: $${rev.toLocaleString()}`
    }).join("\n")

    const bizLabels: Record<string,string> = {grooming:"pet grooming salon",restaurant:"restaurant",landscaping:"landscaping business",contractor:"contractor business"}
    const bizLabel = bizLabels[businessType] ?? businessType

    // Build menu/inventory context for restaurant
    const menuContext = menuItems.length > 0
      ? `\n\nACTUAL MENU (active items):\n${(menuItems as any[]).map((m: any) => `- ${m.name} (${m.category}) $${m.price} | batch=${m.batch_size} | prep=${m.prep_time_minutes}min`).join("\n")}`
      : "\n\nNO MENU ITEMS ADDED YET"
    const inventoryContext = lowStock.length > 0
      ? `\n\nLOW STOCK ITEMS (at or below reorder point):\n${(lowStock as any[]).map((i: any) => `- ${i.name} (${i.category}): ${i.current_stock} ${i.unit} left — ORDER URGENTLY`).join("\n")}`
      : "\n\nInventory: all items above reorder point (no urgent orders needed)"

    const systemPrompt = businessType === "restaurant"
      ? `You are an expert restaurant operations manager. Generate a detailed, accurate prep sheet. Be specific with quantities based on cover counts and the actual menu items provided. Use batch sizes to calculate how many batches to prep.`
      : businessType === "grooming"
      ? `You are an expert pet grooming salon manager. Generate a detailed, accurate prep sheet. Be specific about products, quantities, and groomer assignments.`
      : `You are an expert ${bizLabel} operations manager. Generate a detailed, accurate prep sheet with specific quantities and actions.`

    const noMenuWarning = menuItems.length === 0 && businessType === "restaurant"
    const userPrompt = noMenuWarning ? `
The restaurant has not added any menu items yet. Do NOT invent or guess menu items.

Instead, briefly tell the manager:
1. **Action Required** — Add menu items in the Menu section before the prep sheet can generate accurate kitchen prep quantities.
2. **What you CAN see** — Summarize the reservations/covers data and weather.
3. **Staffing Estimate** — Based on cover count alone, suggest FOH/BOH headcount.
4. Keep it short and practical.

Reservation data: ${dateLines || "No reservations booked yet"}
${inventoryContext}` : businessType === "restaurant" ? `
Generate a complete prep sheet for the following ${view} for our restaurant:

${dateLines || "No reservations booked yet — provide a general prep framework"}
${menuContext}
${inventoryContext}

ANALYSIS NEEDED:
1. **Kitchen Prep List** — Reference the actual menu items above. Calculate how many batches of each item to prep based on cover counts and batch sizes. Be specific (e.g. "Grilled Chicken: prep 3 batches of 30 = 90 portions").
2. **Staffing Plan** — FOH/BOH headcount needed per shift based on covers
3. **Special Requests & VIP Notes** — List all special requests and flag any that need kitchen prep
4. **Inventory Alerts** — Call out any low-stock items that must be ordered before service
5. **Weather Impact** — How does the forecast affect operations? (patio seating, comfort food vs light dishes, rain cancellations)
6. **Revenue Forecast** — Projected revenue based on covers and menu prices vs historical average
7. **Must-Do Before Open** — Top 5 action items for tomorrow morning

Be specific, practical, use the actual menu item names, and use real numbers from the data.` : businessType === "grooming" ? `
Generate a complete prep sheet for the following ${view} for our pet grooming salon:

${dateLines || "No appointments booked yet — provide a general prep framework"}

ANALYSIS NEEDED:
1. **Product & Supply Prep** — What shampoos, conditioners, tools to have ready by service type and breed
2. **Groomer Schedule** — Recommend appointment assignments and time blocking
3. **Special Breed Notes** — Flag any breeds that need special handling (tools, products, extra time)
4. **Weather Impact** — How does the forecast affect demand? (rain = bath upgrades, heat = de-shedding requests, cold = coat care)
5. **Revenue Forecast** — Projected revenue vs historical average. Estimate avg service value.
6. **Must-Do Before Open** — Top 5 prep actions

Be specific with actual product names and quantities where possible.` : `
Generate a complete prep sheet for the following ${view} for our ${bizLabel}:

${dateLines || "No jobs scheduled yet — provide a general prep framework"}

ANALYSIS NEEDED:
1. **Materials & Equipment** — What to load/prep based on jobs scheduled
2. **Team Assignments** — Crew allocation per job
3. **Weather Impact** — How does the forecast affect the work?
4. **Revenue Forecast** — Projected vs average
5. **Must-Do Before Start** — Top 5 prep actions`

    const aiRes = await anthropic.messages.create({
      model: "claude-opus-4-7",
      max_tokens: 1500,
      system: systemPrompt,
      messages: [{ role: "user", content: userPrompt }],
    })
    const aiPrep = aiRes.content[0].type === "text" ? aiRes.content[0].text : ""

    return NextResponse.json({
      weather: weatherDays,
      weatherHourly,
      byDate,
      totalBookings,
      totalCovers,
      avgDow,
      aiPrep,
      noMenu: menuItems.length === 0 && businessType === "restaurant",
      range: { start, end, view },
    })
  } catch (err: any) {
    return NextResponse.json({ error: friendlyAIError(err) }, { status: 500 })
  }
}
