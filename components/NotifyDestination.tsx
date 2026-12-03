"use client"

import { useEffect } from "react"

// A page opened from a notification carries ?nd=<delivery id>: record "destination reached" once,
// then remove the parameter from the address bar.
export default function NotifyDestination() {
  useEffect(() => {
    const url = new URL(window.location.href)
    const d = url.searchParams.get("nd")
    if (!d || !/^[0-9a-f-]{36}$/i.test(d)) return
    fetch("/api/notify/event", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ d, type: "destination" }), keepalive: true }).catch(() => {})
    url.searchParams.delete("nd")
    window.history.replaceState(null, "", url.pathname + (url.search ? url.search : "") + url.hash)
  }, [])
  return null
}
