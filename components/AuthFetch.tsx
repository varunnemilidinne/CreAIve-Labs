"use client"
// Sends the signed-in user's login with every request to this app's own /api routes, so no page can forget it
// (the proxy denies /api requests without a verified login unless the route is public). Other sites are untouched.
import { useEffect } from "react"
import { supabase } from "@/lib/supabase"

declare global { interface Window { __authFetch?: boolean } }

function install() {
    if (typeof window === "undefined" || window.__authFetch) return
    window.__authFetch = true
    const original = window.fetch.bind(window)
    window.fetch = async (input: RequestInfo | URL, init?: RequestInit) => {
      try {
        const url = new URL(typeof input === "string" ? input : input instanceof URL ? input.href : input.url, window.location.origin)
        if (url.origin === window.location.origin && url.pathname.startsWith("/api/")) {
          const headers = new Headers(init?.headers ?? (input instanceof Request ? input.headers : undefined))
          if (!headers.has("authorization")) {
            const { data: { session } } = await supabase.auth.getSession()
            if (session?.access_token) {
              headers.set("authorization", `Bearer ${session.access_token}`)
              if (input instanceof Request) return original(new Request(input, { ...init, headers }))
              return original(input, { ...init, headers })
            }
          }
        }
      } catch { /* fall through to the original request */ }
      return original(input, init)
    }
}

// Installed as soon as this module loads in the browser, before any page's effects can call the API.
install()

export default function AuthFetch() {
  useEffect(install, [])
  return null
}
