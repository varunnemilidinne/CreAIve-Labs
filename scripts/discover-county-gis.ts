#!/usr/bin/env npx tsx
/**
 * County GIS Auto-Discovery Script
 *
 * Finds working ArcGIS parcel endpoints for all US counties not already in lib/parcel.ts.
 * Uses two strategies:
 *   1. ArcGIS Online public search API  — finds hosted services (best success rate)
 *   2. Common hostname + service patterns — finds self-hosted county servers
 *
 * Run:    npx tsx scripts/discover-county-gis.ts
 * Resume: re-run at any time — progress is saved to scripts/discovered-counties.json
 * Output: scripts/discovered-counties.ts  ← paste into COUNTY_GIS in lib/parcel.ts
 */

import { writeFileSync, readFileSync, existsSync } from "fs"

//  FIPS codes already in lib/parcel.ts — skip these 
const ALREADY_HAVE = new Set([
  "51059","51013","51153","51107","51043",
  "24031","24033","24027","24003","24510","24005",
  "37183","37119","37063","37135","37067","37081",
  "13121","13067","13135","13089","13117","13057",
  "48201","48113","48085","48121","48439","48157","48029","48453","48209","48491",
  "12086","12011","12099","12057","12095","12103","12117","12071","12021",
  "04013","04019","04021",
  "08031","08059","08005","08035","08041","08123",
  "53033","53061","53053","53011",
  "17031","17043","17197","17089","17097",
  "27053","27123","27037","27163","27019","27139",
  "34003","34013","34039","34023","34027","34029","34025",
  "36059","36103","36119","36071","36087",
  "42091","42017","42029","42045","42101",
  "39049","39035","39113","39061","39093","39153",
  "26125","26099","26163","26065","26081",
  "47037","47157","47187","47093",
  "06037","06059","06065","06071","06073","06085","06001","06013","06067","06077",
  "41051","41067","41005","41039",
  "32003","32031",
])

interface County {
  fips: string
  name: string      // e.g. "Fairfax"
  stateName: string // e.g. "Virginia"
  stateCode: string // e.g. "VA"
  lat: number
  lng: number
}

interface Discovered {
  url: string
  source: "arcgis-online" | "pattern"
  sqftField?: string
  acreField?: string
  m2Field?: string
}

//  Fetch all US counties from Census Bureau 

const STATE_CODES: Record<string, string> = {
  "Alabama":"AL","Alaska":"AK","Arizona":"AZ","Arkansas":"AR","California":"CA",
  "Colorado":"CO","Connecticut":"CT","Delaware":"DE","Florida":"FL","Georgia":"GA",
  "Hawaii":"HI","Idaho":"ID","Illinois":"IL","Indiana":"IN","Iowa":"IA",
  "Kansas":"KS","Kentucky":"KY","Louisiana":"LA","Maine":"ME","Maryland":"MD",
  "Massachusetts":"MA","Michigan":"MI","Minnesota":"MN","Mississippi":"MS",
  "Missouri":"MO","Montana":"MT","Nebraska":"NE","Nevada":"NV","New Hampshire":"NH",
  "New Jersey":"NJ","New Mexico":"NM","New York":"NY","North Carolina":"NC",
  "North Dakota":"ND","Ohio":"OH","Oklahoma":"OK","Oregon":"OR","Pennsylvania":"PA",
  "Rhode Island":"RI","South Carolina":"SC","South Dakota":"SD","Tennessee":"TN",
  "Texas":"TX","Utah":"UT","Vermont":"VT","Virginia":"VA","Washington":"WA",
  "West Virginia":"WV","Wisconsin":"WI","Wyoming":"WY","District of Columbia":"DC",
}

async function fetchAllCounties(): Promise<County[]> {
  console.log("Fetching US county centroids from Census Bureau...")
  const res = await fetch(
    "https://www2.census.gov/geo/docs/reference/cenpop2020/county/CenPop2020_Mean_CO.txt"
  )
  const text = await res.text()
  const lines = text.trim().split("\n").slice(1)

  return lines.map(line => {
    const parts = line.split(",")
    const statefp  = parts[0].trim()
    const countyfp = parts[1].trim()
    const couname  = parts[2].trim()
    const stname   = parts[3].trim()
    const lat      = parseFloat(parts[5].trim())
    const lng      = parseFloat(parts[6].trim())
    const fips     = `${statefp}${countyfp}`
    const name     = couname
      .replace(/ County$/, "").replace(/ Parish$/, "").replace(/ Borough$/, "")
      .replace(/ Census Area$/, "").replace(/ Municipality$/, "").replace(/ city$/, "")
    return {
      fips, name, stateName: stname,
      stateCode: STATE_CODES[stname] ?? stname.slice(0, 2).toUpperCase(),
      lat, lng,
    }
  }).filter(c => c.fips.length === 5 && !isNaN(c.lat) && !isNaN(c.lng))
}

//  Test an ArcGIS endpoint with a point query 

async function testEndpoint(url: string, lat: number, lng: number): Promise<boolean> {
  const params = new URLSearchParams({
    geometry:            `${lng},${lat}`,
    geometryType:        "esriGeometryPoint",
    inSR:                "4326",
    spatialRel:          "esriSpatialRelIntersects",
    returnGeometry:      "false",
    outFields:           "OBJECTID",
    resultRecordCount:   "1",
    f:                   "json",
  })
  try {
    const res = await fetch(`${url}/query?${params}`, {
      signal: AbortSignal.timeout(6000),
      headers: { Accept: "application/json" },
    })
    if (!res.ok) return false
    const data = await res.json()
    if (data?.error) return false
    return Array.isArray(data?.features) && data.features.length > 0
  } catch {
    return false
  }
}

// Probe the service metadata to find the best area field
async function detectAreaField(url: string): Promise<Pick<Discovered, "sqftField"|"acreField"|"m2Field">> {
  try {
    const res = await fetch(`${url}?f=json`, { signal: AbortSignal.timeout(5000) })
    if (!res.ok) return {}
    const data = await res.json()
    const fields: { name: string; alias?: string }[] = data?.fields ?? []
    const names = fields.map(f => f.name.toLowerCase())

    // Prefer explicit sqft fields
    const sqftPatterns = ["sqft","sq_ft","squarefeet","land_sqft","lotsqft","lot_sqft","area_sf","areasf","areaft","shape__area"]
    for (const p of sqftPatterns) {
      const match = fields.find(f => f.name.toLowerCase().includes(p))
      if (match) return { sqftField: match.name }
    }
    // Acre fields
    const acrePatterns = ["acres","deed_acres","land_acres","gis_acres","calc_acres","lotacres"]
    for (const p of acrePatterns) {
      const match = fields.find(f => f.name.toLowerCase().includes(p))
      if (match) return { acreField: match.name }
    }
    // Shape area (usually m²)
    const shapeMatch = fields.find(f =>
      ["shape_area","shape__area","st_area","shapearea"].includes(f.name.toLowerCase())
    )
    if (shapeMatch) return { m2Field: shapeMatch.name }
  } catch {}
  return {}
}

//  ArcGIS Online search 

async function searchArcGISOnline(county: County): Promise<string[]> {
  const queries = [
    `"${county.name} County" parcels ${county.stateName} type:"Feature Service"`,
    `${county.name} parcels ${county.stateCode} owner: type:"Feature Service"`,
    `${county.name} parcel boundaries ${county.stateName} type:"Feature Service"`,
  ]

  const seen = new Set<string>()
  const urls: string[] = []

  for (const q of queries) {
    try {
      const params = new URLSearchParams({
        q, f: "json", num: "6",
        sortField: "numViews", sortOrder: "desc",
      })
      const res = await fetch(
        `https://www.arcgis.com/sharing/rest/search?${params}`,
        { signal: AbortSignal.timeout(8000) }
      )
      if (!res.ok) continue
      const data = await res.json()

      for (const item of data?.results ?? []) {
        if (!item.url) continue
        const title: string = (item.title ?? "").toLowerCase()
        const itemUrl: string = item.url

        // Only consider parcel-related services
        if (!/parcel|cadastr|land\s*use|property|lot\s*bound/i.test(title)) continue

        // Normalise to layer 0
        const base = itemUrl
          .replace(/\/FeatureServer\/?\d*\/?$/, "/FeatureServer/0")
          .replace(/\/MapServer\/?\d*\/?$/, "/MapServer/0")

        if (!seen.has(base)) { seen.add(base); urls.push(base) }
      }
    } catch {}
    await sleep(250)
  }
  return urls
}

//  Pattern-based URL generation 

function generatePatternUrls(county: County): string[] {
  const n  = county.name.toLowerCase().replace(/\s+/g, "")
  const nd = county.name.toLowerCase().replace(/\s+/g, "-")
  const s  = county.stateCode.toLowerCase()

  // Most common county GIS hostnames
  const hosts = [
    `https://gis.${n}county.gov`,
    `https://gis.${n}county${s}.gov`,
    `https://gis.co.${n}.${s}.us`,
    `https://maps.${n}county.gov`,
    `https://gis.${nd}county.gov`,
    `https://gisapps.${n}county.gov`,
    `https://gis.${n}.gov`,
    `https://${n}gis.com`,
  ]

  // Most common service paths (ordered by frequency)
  const services = [
    "Parcels/FeatureServer/0",
    "Parcels/MapServer/0",
    "Property/Parcels/MapServer/0",
    "Parcel/FeatureServer/0",
    "Parcel/MapServer/0",
    "Planning/Parcels/MapServer/0",
    "Assessment/Parcels/MapServer/0",
    "Tax/Parcels/MapServer/0",
  ]

  return hosts.flatMap(h =>
    services.map(svc => `${h}/arcgis/rest/services/${svc}`)
  )
}

//  Main 

function sleep(ms: number) { return new Promise(r => setTimeout(r, ms)) }

const PROGRESS_FILE  = "scripts/discovered-counties.json"
const OUTPUT_FILE    = "scripts/discovered-counties.ts"

async function main() {
  const allCounties = await fetchAllCounties()
  const todo = allCounties.filter(c => !ALREADY_HAVE.has(c.fips))
  console.log(`\nTotal US counties: ${allCounties.length}`)
  console.log(`Already in parcel.ts: ${ALREADY_HAVE.size}`)
  console.log(`To discover: ${todo.length}\n`)

  // Load saved progress
  const results: Record<string, Discovered> = existsSync(PROGRESS_FILE)
    ? JSON.parse(readFileSync(PROGRESS_FILE, "utf-8"))
    : {}
  const skipped = Object.keys(results).length
  if (skipped > 0) console.log(`Resuming — ${skipped} already discovered\n`)

  let checked = 0
  let found   = Object.keys(results).length

  for (const county of todo) {
    if (results[county.fips]) { checked++; continue }

    const label = `${county.name}, ${county.stateCode}`
    process.stdout.write(`[${++checked}/${todo.length}] ${label.padEnd(35)} `)

    let discovered: Discovered | null = null

    //  Strategy 1: ArcGIS Online search 
    const onlineUrls = await searchArcGISOnline(county)
    for (const url of onlineUrls) {
      if (await testEndpoint(url, county.lat, county.lng)) {
        const fields = await detectAreaField(url)
        discovered = { url, source: "arcgis-online", ...fields }
        break
      }
      await sleep(150)
    }

    //  Strategy 2: Pattern-based URLs 
    if (!discovered) {
      const patterns = generatePatternUrls(county)
      for (const url of patterns) {
        if (await testEndpoint(url, county.lat, county.lng)) {
          const fields = await detectAreaField(url)
          discovered = { url, source: "pattern", ...fields }
          break
        }
      }
    }

    if (discovered) {
      results[county.fips] = discovered
      found++
      console.log(`  ${discovered.url.slice(0, 70)}`)
    } else {
      console.log("×  not found (OSM will cover)")
    }

    // Save progress every 20 counties so a crash doesn't lose work
    if (checked % 20 === 0) {
      writeFileSync(PROGRESS_FILE, JSON.stringify(results, null, 2))
      writeOutput(results, allCounties)
    }

    await sleep(400)
  }

  // Final save
  writeFileSync(PROGRESS_FILE, JSON.stringify(results, null, 2))
  writeOutput(results, allCounties)

  console.log(`\n Done! ${found} county endpoints discovered out of ${todo.length} attempted.`)
  console.log(`Copy the entries from ${OUTPUT_FILE} into the COUNTY_GIS table in lib/parcel.ts`)
}

function writeOutput(results: Record<string, Discovered>, allCounties: County[]) {
  const byFips = Object.fromEntries(allCounties.map(c => [c.fips, c]))
  let ts = `// Auto-discovered county GIS endpoints\n`
  ts += `// Generated by scripts/discover-county-gis.ts\n`
  ts += `// Paste these entries into the COUNTY_GIS table in lib/parcel.ts\n\n`

  for (const [fips, disc] of Object.entries(results)) {
    const c = byFips[fips]
    ts += `  "${fips}": { // ${c?.name ?? fips}, ${c?.stateCode ?? ""} (${disc.source})\n`
    ts += `    url: "${disc.url}",\n`
    if (disc.sqftField) ts += `    sqftField: "${disc.sqftField}",\n`
    if (disc.acreField) ts += `    acreField: "${disc.acreField}",\n`
    if (disc.m2Field)   ts += `    m2Field: "${disc.m2Field}",\n`
    ts += `  },\n`
  }

  writeFileSync(OUTPUT_FILE, ts)
}

main().catch(err => { console.error(err); process.exit(1) })
