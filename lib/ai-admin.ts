"use client"
// Client for the Intelligence Runtime admin API (/api/intelligence/v1/admin/*).
// Admin + two-factor enforced server side; the page is also wrapped in AdminMfaGate.
import { supabase } from "@/lib/supabase"

export async function aiAdmin<T = any>(path: string, init?: RequestInit): Promise<T> {
  const { data: { session } } = await supabase.auth.getSession()
  if (!session) { window.location.href = "/login"; throw new Error("Not signed in") }
  const res = await fetch(`/api/intelligence/v1/admin${path}`, {
    ...init, cache: "no-store",
    headers: { "Content-Type": "application/json", Authorization: `Bearer ${session.access_token}`, ...(init?.headers ?? {}) },
  })
  const text = await res.text()
  let data: any = {}
  try { data = text ? JSON.parse(text) : {} } catch { data = { error: text.slice(0, 200) } }
  if (!res.ok) throw new Error(data.error || data.detail || `Request failed (${res.status})`)
  return data as T
}

export const fmt = {
  n: (v: number | null | undefined, d = 0) => v == null ? "-" : Number(v).toLocaleString(undefined, { maximumFractionDigits: d }),
  pct: (v: number | null | undefined) => v == null ? "-" : `${(Number(v) * 100).toFixed(1)}%`,
  usd: (v: number | null | undefined) => v == null ? "-" : `$${Number(v) < 0.01 && Number(v) > 0 ? Number(v).toFixed(4) : Number(v).toFixed(2)}`,
  ms: (v: number | null | undefined) => v == null ? "-" : Number(v) >= 1000 ? `${(Number(v) / 1000).toFixed(2)}s` : `${Math.round(Number(v))}ms`,
  time: (v: string) => new Date(v).toLocaleString(undefined, { month: "short", day: "numeric", hour: "numeric", minute: "2-digit" }),
}
