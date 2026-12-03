"use client"

// Real-user monitoring for /dashboard/ops on app.creaivelabs.com:
// page views, Core Web Vitals (LCP, INP, CLS, FCP, TTFB) and browser errors.
// No personal data: a random id per browser tab and the page path only.

import { useEffect } from "react"
import { usePathname } from "next/navigation"
import { useReportWebVitals } from "next/web-vitals"

const ENDPOINT = "/api/ops/beacon"
type Ev = { kind: "page" | "vital" | "js_error"; name?: string; path: string; value?: number; session: string }

let queue: Ev[] = []
let timer: ReturnType<typeof setTimeout> | null = null

function session() {
  try {
    let id = sessionStorage.getItem("ops_sid")
    if (!id) { id = crypto.randomUUID(); sessionStorage.setItem("ops_sid", id) }
    return id
  } catch {
    return "no-storage"
  }
}

function flush() {
  if (!queue.length) return
  const body = JSON.stringify(queue.splice(0, 20))
  try {
    if (!navigator.sendBeacon?.(ENDPOINT, new Blob([body], { type: "text/plain" }))) {
      fetch(ENDPOINT, { method: "POST", body, keepalive: true, headers: { "Content-Type": "text/plain" } }).catch(() => {})
    }
  } catch {}
}

function push(e: Omit<Ev, "session" | "path"> & { path?: string }) {
  queue.push({ ...e, path: e.path ?? location.pathname, session: session() })
  if (queue.length >= 10) flush()
  else if (!timer) timer = setTimeout(() => { timer = null; flush() }, 4000)
}

export function OpsBeacon() {
  const pathname = usePathname()

  useReportWebVitals((m) => {
    if (["LCP", "INP", "CLS", "FCP", "TTFB"].includes(m.name)) push({ kind: "vital", name: m.name, value: m.value })
  })

  useEffect(() => { push({ kind: "page", path: pathname }) }, [pathname])

  useEffect(() => {
    const onError = (e: ErrorEvent) => push({ kind: "js_error", name: String(e.message || "error").slice(0, 200) })
    const onRejection = (e: PromiseRejectionEvent) => push({ kind: "js_error", name: String(e.reason?.message || e.reason || "unhandled rejection").slice(0, 200) })
    const onHide = () => { if (document.visibilityState === "hidden") flush() }
    window.addEventListener("error", onError)
    window.addEventListener("unhandledrejection", onRejection)
    document.addEventListener("visibilitychange", onHide)
    window.addEventListener("pagehide", flush)
    return () => {
      window.removeEventListener("error", onError)
      window.removeEventListener("unhandledrejection", onRejection)
      document.removeEventListener("visibilitychange", onHide)
      window.removeEventListener("pagehide", flush)
    }
  }, [])

  return null
}
