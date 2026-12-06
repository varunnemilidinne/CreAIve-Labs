"use client"
// Loads the signed-in business's published blueprint and exposes an authenticated API helper.
import { createContext, useCallback, useContext, useEffect, useRef, useState, type ReactNode } from "react"
import { supabase } from "@/lib/supabase"
import { businessColor } from "@/lib/business-color"
import type { OSBlueprint, OSEntity, OSPage } from "@/lib/os/types"
import { CORE_FEATURES } from "@/lib/os/types"

export class ApiError extends Error {
  constructor(message: string, public status: number, public fields?: Record<string, string>) { super(message) }
}

// ?preview=<blueprint id> opens a validated, unpublished system (used by browser verification).
function previewId(): string | null {
  if (typeof window === "undefined") return null
  try {
    const q = new URLSearchParams(window.location.search).get("preview")
    if (q) sessionStorage.setItem("os_preview", q)
    return sessionStorage.getItem("os_preview")
  } catch { return null }
}

// eslint-disable-next-line @typescript-eslint/no-explicit-any -- JSON from our own API routes
export async function osApi<T = any>(path: string, init: RequestInit = {}): Promise<T> {
  const { data: { session } } = await supabase.auth.getSession()
  const headers: Record<string, string> = { Authorization: `Bearer ${session?.access_token ?? ""}`, ...(init.headers as Record<string, string> ?? {}) }
  if (init.body && !(init.body instanceof FormData)) headers["Content-Type"] = "application/json"
  const preview = previewId()
  if (preview) headers["x-os-preview"] = preview
  const r = await fetch(path, { ...init, headers, cache: "no-store" })
  const d = await r.json().catch(() => ({}))
  if (!r.ok) throw new ApiError(d.error ?? `Request failed (${r.status})`, r.status, d.fields)
  return d as T
}

type OSState = {
  bp: OSBlueprint; version: number; approved: string[]; tenant: { id: string; name?: string }; me: { role: string; isOwner: boolean }
  pendingApprovals: number; accent: string; entity: (id: string) => OSEntity; page: (id: string) => OSPage | undefined
  pageFor: (entityId: string) => OSPage | undefined; refresh: () => Promise<void>
}
const Ctx = createContext<OSState | null>(null)
export const useOS = () => {
  const v = useContext(Ctx)
  if (!v) throw new Error("useOS outside OSProvider")
  return v
}

export function OSProvider({ children, fallback }: { children: ReactNode; fallback: (status: "loading" | "signin" | "pending" | "error", message?: string) => ReactNode }) {
  const [state, setState] = useState<OSState | null>(null)
  const [status, setStatus] = useState<"loading" | "signin" | "pending" | "error">("loading")
  const [message, setMessage] = useState<string>()
  const reload = useRef<() => Promise<void>>(async () => {})

  const load = useCallback(async () => {
    const { data: { user } } = await supabase.auth.getUser()
    if (!user) { await supabase.auth.signOut({ scope: "local" }); setStatus("signin"); window.location.href = "/login"; return }
    try {
      const d = await osApi("/api/os/blueprint")
      const raw = d.blueprint as OSBlueprint
      // The AI team is shared in every system: its pages are always available, whatever the generated plan
      // switched on. Server-side automations still follow the plan's own feature list.
      const bp: OSBlueprint = { ...raw, features: [...new Set([...raw.features, ...CORE_FEATURES])] }
      const ents = new Map(bp.entities.map((e) => [e.id, e]))
      setState({ bp, version: d.version, approved: d.approved, tenant: d.tenant, me: d.me, pendingApprovals: d.pendingApprovals, accent: businessColor(d.tenant?.id),
        entity: (id) => ents.get(id)!, page: (id) => bp.pages.find((p) => p.id === id),
        pageFor: (eid) => bp.pages.find((p) => p.entity === eid && p.view === "table") ?? bp.pages.find((p) => p.entity === eid), refresh: () => reload.current() })
    } catch (e) {
      if (e instanceof ApiError && e.status === 404) setStatus("pending")
      else { setStatus("error"); setMessage(e instanceof Error ? e.message : String(e)) }
    }
  }, [])
  // eslint-disable-next-line react-hooks/set-state-in-effect -- load() awaits the session before setting state
  useEffect(() => { reload.current = load; load() }, [load])

  if (!state) return <>{fallback(status, message)}</>
  return <Ctx.Provider value={state}>{children}</Ctx.Provider>
}
