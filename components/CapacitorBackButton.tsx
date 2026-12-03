"use client"

import { useEffect } from "react"
import { usePathname } from "next/navigation"

// Pages where back should EXIT the app instead of navigating back
const ROOT_PAGES = [
  "/", "/demo", "/login",
  "/dashboard/restaurant", "/dashboard/grooming",
  "/dashboard/landscaping", "/dashboard/contractor",
  "/dashboard/spa", "/dashboard/clinic",
  "/dashboard/client", "/dashboard",
]

export default function CapacitorBackButton() {
  const pathname = usePathname()

  useEffect(() => {
    let cleanup: (() => void) | undefined

    async function setup() {
      try {
        const { App } = await import("@capacitor/app")
        const handle = await App.addListener("backButton", () => {
          const isRoot = ROOT_PAGES.some(p => pathname === p)
          if (isRoot) {
            App.exitApp()
          } else {
            window.history.back()
          }
        })
        cleanup = () => handle.remove()
      } catch {
        // Not running in Capacitor (web browser) — ignore
      }
    }

    setup()
    return () => { cleanup?.() }
  }, [pathname])

  return null
}
