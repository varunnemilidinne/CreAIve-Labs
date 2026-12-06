import { useSyncExternalStore } from "react"
// True inside the iOS/Android app shell (Capacitor injects window.Capacitor).
export function nativePlatform(): "ios" | "android" | null {
  if (typeof window === "undefined") return null
  const cap = (window as any).Capacitor
  if (!cap?.isNativePlatform?.()) return null
  const p = cap.getPlatform?.()
  return p === "ios" || p === "android" ? p : null
}

export const isIosApp = () => nativePlatform() === "ios"

/** True inside the iOS app. App Store rule 3.1.1: the iOS app must not show prices, trials, plans or
 *  any prompt to pay outside Apple, so screens hide those when this is true. Never changes after load. */
const noSubscribe = () => () => {}
export function useIosApp(): boolean {
  return useSyncExternalStore(noSubscribe, isIosApp, () => false)
}
