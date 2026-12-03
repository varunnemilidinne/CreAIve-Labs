"use client"

import { useEffect } from "react"
import { usePathname } from "next/navigation"
import { supabase } from "@/lib/supabase"
import { isIosApp } from "@/lib/native"

// iOS app only: once a business owner is signed in and on their dashboard,
// ask for notification permission and register this device with Apple Push,
// so new orders and AI-answered calls arrive as notifications.
// Tapping a notification opens the page it points to.
let started = false

export default function NativePush() {
  const pathname = usePathname()

  useEffect(() => {
    if (started || !isIosApp() || !pathname?.startsWith("/dashboard")) return
    started = true
    ;(async () => {
      try {
        const { data: { session } } = await supabase.auth.getSession()
        if (!session) { started = false; return }
        const { PushNotifications } = await import("@capacitor/push-notifications")

        await PushNotifications.addListener("registration", async ({ value }) => {
          const { data: { session: s } } = await supabase.auth.getSession()
          if (!s?.access_token) return
          await fetch("/api/push/subscribe", {
            method: "POST",
            headers: { "Content-Type": "application/json", Authorization: `Bearer ${s.access_token}` },
            body: JSON.stringify({ apnsToken: value, tz: Intl.DateTimeFormat().resolvedOptions().timeZone }),
          }).catch(() => {})
        })
        await PushNotifications.addListener("pushNotificationActionPerformed", ({ notification }) => {
          const data = notification.data as { url?: string; d?: string } | undefined
          if (data?.d) fetch("/api/notify/opened", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ d: data.d }), keepalive: true }).catch(() => {})
          if (data?.url && data.url.startsWith("/")) {
            if (data.d) fetch("/api/notify/event", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ d: data.d, type: "clicked" }), keepalive: true }).catch(() => {})
            window.location.href = data.url
          }
        })

        let perm = await PushNotifications.checkPermissions()
        if (perm.receive === "prompt" || perm.receive === "prompt-with-rationale") {
          perm = await PushNotifications.requestPermissions()
        }
        if (perm.receive === "granted") await PushNotifications.register()
      } catch {
        // Push is optional; never break the dashboard.
      }
    })()
  }, [pathname])

  return null
}
