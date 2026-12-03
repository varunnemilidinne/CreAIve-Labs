"use client"
import { useCallback, useEffect, useState } from "react"
import { useRouter, useSearchParams } from "next/navigation"
import { aiAdmin } from "@/lib/ai-admin"

export function useAdmin<T = any>(path: string | null, refreshMs = 0) {
  const [data, setData] = useState<T | null>(null)
  const [error, setError] = useState("")
  const load = useCallback(async () => {
    if (!path) return
    try { setData(await aiAdmin<T>(path)); setError("") } catch (e) { setError(e instanceof Error ? e.message : "Failed") }
  }, [path])
  useEffect(() => { load(); if (!refreshMs) return; const t = setInterval(load, refreshMs); return () => clearInterval(t) }, [load, refreshMs])
  return { data, error, reload: load }
}

export function useQueryState(key: string, fallback: string): [string, (v: string) => void] {
  const sp = useSearchParams()
  const router = useRouter()
  const value = sp.get(key) ?? fallback
  const set = (v: string) => {
    const next = new URLSearchParams(sp.toString())
    if (v) next.set(key, v); else next.delete(key)
    router.replace(`?${next.toString()}`)
  }
  return [value, set]
}

export function qs(params: Record<string, string | number | null | undefined>) {
  const p = new URLSearchParams()
  Object.entries(params).forEach(([k, v]) => { if (v !== null && v !== undefined && v !== "") p.set(k, String(v)) })
  const s = p.toString()
  return s ? `?${s}` : ""
}
