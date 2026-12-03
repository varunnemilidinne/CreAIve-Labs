// True inside the iOS/Android app shell (Capacitor injects window.Capacitor).
export function nativePlatform(): "ios" | "android" | null {
  if (typeof window === "undefined") return null
  const cap = (window as any).Capacitor
  if (!cap?.isNativePlatform?.()) return null
  const p = cap.getPlatform?.()
  return p === "ios" || p === "android" ? p : null
}

export const isIosApp = () => nativePlatform() === "ios"
