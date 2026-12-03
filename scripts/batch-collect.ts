#!/usr/bin/env npx tsx
/**
 * Batch Training Data Collector
 *
 * Reads a list of US addresses (one per line) and calls the auto-measure API
 * for each one. Every successful call saves a satellite image + OpenCV mask
 * to Supabase Storage (lawn-training bucket) as CNN training data.
 *
 * Usage:
 *   npx tsx scripts/batch-collect.ts addresses.txt
 *
 * addresses.txt format — one address per line, blank lines ignored:
 *   13503 Copper Bed Rd, Herndon VA 20171
 *   1600 Pennsylvania Ave NW, Washington DC 20500
 *   ...
 *
 * Progress is printed to the console. Safe to re-run — already-collected
 * samples are deduplicated by lat/lng in Supabase.
 *
 * Tip: you can find good address lists at:
 *   - Zillow saved searches (copy/paste addresses)
 *   - county assessor open data CSVs
 *   - OpenAddresses.io (free, public domain)
 */

import { readFileSync, existsSync } from "fs"

const APP_URL   = process.env.APP_URL   ?? "https://app.creaivelabs.com"
const API_KEY   = process.env.MEASURE_API_KEY ?? ""   // optional future auth
const DELAY_MS  = 3500   // be polite to Google Maps + Vercel cold starts
const TIMEOUT   = 75_000 // 75 s per property — handles Vercel cold starts + slow parcels

function sleep(ms: number) { return new Promise(r => setTimeout(r, ms)) }

async function measure(address: string): Promise<"ok" | "skip" | "err"> {
  try {
    const ctrl = new AbortController()
    const timer = setTimeout(() => ctrl.abort(), TIMEOUT)
    const res = await fetch(`${APP_URL}/api/landscaping/auto-measure`, {
      method:  "POST",
      headers: { "Content-Type": "application/json" },
      body:    JSON.stringify({ address }),
      signal:  ctrl.signal,
    })
    clearTimeout(timer)

    if (!res.ok) {
      console.log(`  ×  HTTP ${res.status}`)
      return "err"
    }
    const data = await res.json()
    if (!data.ok) {
      console.log(`  ×  ${data.error ?? "no result"}`)
      return "skip"
    }
    const zones  = (data.polygons ?? []).length
    const sqft   = data.sqft_estimate ?? 0
    const source = data.cv_method ?? "?"
    console.log(`    ${sqft.toLocaleString()} sqft  zones=${zones}  method=${source}`)
    return "ok"
  } catch (e: any) {
    console.log(`  ×  ${e.message ?? e}`)
    return "err"
  }
}

async function main() {
  const file = process.argv[2]
  if (!file) {
    console.error("Usage: npx tsx scripts/batch-collect.ts addresses.txt")
    process.exit(1)
  }
  if (!existsSync(file)) {
    console.error(`File not found: ${file}`)
    process.exit(1)
  }

  const addresses = readFileSync(file, "utf-8")
    .split("\n")
    .map(l => l.trim())
    .filter(l => l.length > 5 && !l.startsWith("#"))

  console.log(`\n  Batch training data collector`)
  console.log(`   Target: ${APP_URL}`)
  console.log(`   Addresses: ${addresses.length}`)
  console.log(`   Estimated time: ~${Math.ceil(addresses.length * DELAY_MS / 60000)} minutes\n`)

  let ok = 0, skip = 0, err = 0
  for (let i = 0; i < addresses.length; i++) {
    const addr = addresses[i]
    process.stdout.write(`[${i + 1}/${addresses.length}] ${addr.slice(0, 60).padEnd(62)}`)
    const result = await measure(addr)
    if (result === "ok")   ok++
    if (result === "skip") skip++
    if (result === "err")  err++
    await sleep(DELAY_MS)
  }

  console.log(`\n`)
  console.log(` Saved:   ${ok}`)
  console.log(`~ Skipped: ${skip}  (address not found / no parcel)`)
  console.log(`× Errors:  ${err}`)
  console.log(`\nTraining samples now in Supabase → lawn-training/samples/`)
  console.log(`Run scripts/train_lawn_cnn.py when you have 200+ samples.`)
}

main().catch(e => { console.error(e); process.exit(1) })
