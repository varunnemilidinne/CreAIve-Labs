"use client"
import { useEffect } from "react"
import { useParams, useRouter } from "next/navigation"

export default function ReferralRedirect() {
  const { code } = useParams()
  const router = useRouter()

  useEffect(() => {
    if (code) {
      // Store referral code in localStorage so order page can pick it up
      localStorage.setItem("referral_code", String(code))
    }
    // Redirect to home or ordering page
    router.replace("/")
  }, [code])

  return (
    <div style={{ minHeight: "100vh", background: "#030303", display: "flex", alignItems: "center", justifyContent: "center" }}>
      <div style={{ color: "#555", fontSize: 14, fontFamily: "system-ui" }}>Redirecting...</div>
    </div>
  )
}
