"use client"

import { useState, useEffect } from "react"
import { supabase } from "@/lib/supabase"
import { Loader2, Eye, EyeOff, CheckCircle2 } from "lucide-react"

export default function ResetPasswordPage() {
  const [password, setPassword]     = useState("")
  const [confirm, setConfirm]       = useState("")
  const [showPw, setShowPw]         = useState(false)
  const [showCf, setShowCf]         = useState(false)
  const [loading, setLoading]       = useState(false)
  const [error, setError]           = useState("")
  const [done, setDone]             = useState(false)
  const [validSession, setValidSession] = useState(false)

  useEffect(() => {
    // Supabase redirects with access_token in the URL hash — it auto-sets the session
    supabase.auth.getSession().then(({ data }) => {
      setValidSession(!!data.session)
    })
  }, [])

  async function handleReset(e: React.FormEvent) {
    e.preventDefault()
    if (password !== confirm) { setError("Passwords don't match"); return }
    if (password.length < 8)  { setError("Password must be at least 8 characters"); return }
    setLoading(true); setError("")
    const { error } = await supabase.auth.updateUser({ password })
    if (error) { setError(error.message); setLoading(false); return }
    setDone(true)
    setTimeout(() => { window.location.href = "/login" }, 2500)
  }

  if (done) return (
    <div className="min-h-screen bg-[#030303] flex items-center justify-center px-4">
      <div className="text-center">
        <CheckCircle2 className="h-14 w-14 text-emerald-400 mx-auto mb-4" />
        <p className="text-white text-xl font-bold mb-2">Password updated!</p>
        <p className="text-gray-500 text-sm">Redirecting you to sign in...</p>
      </div>
    </div>
  )

  if (!validSession) return (
    <div className="min-h-screen bg-[#030303] flex items-center justify-center px-4">
      <div className="text-center">
        <p className="text-red-400 font-semibold mb-2">Invalid or expired reset link</p>
        <a href="/login" className="text-sm text-gray-500 hover:text-gray-300">← Back to sign in</a>
      </div>
    </div>
  )

  return (
    <div className="min-h-screen bg-[#030303] flex items-center justify-center px-4">
      <div className="w-full max-w-sm">
        <div className="text-center mb-8">
          <p className="text-white text-xl font-bold">Set new password</p>
          <p className="text-gray-500 text-sm mt-1">Choose a strong password for your account</p>
        </div>

        <form onSubmit={handleReset} className="space-y-4">
          <div>
            <label className="block text-xs font-medium text-gray-400 mb-1.5">New password</label>
            <div className="relative">
              <input type={showPw ? "text" : "password"} value={password} onChange={e => setPassword(e.target.value)} required
                placeholder="Min. 8 characters"
                className="w-full rounded-xl bg-[#0a0a0a] border border-white/8 px-4 py-3 pr-11 text-sm text-white placeholder-gray-600 focus:outline-none focus:border-[#800000] transition-colors" />
              <button type="button" onClick={() => setShowPw(p => !p)}
                className="absolute right-3 top-1/2 -translate-y-1/2 text-gray-600 hover:text-gray-400">
                {showPw ? <EyeOff size={17} /> : <Eye size={17} />}
              </button>
            </div>
          </div>

          <div>
            <label className="block text-xs font-medium text-gray-400 mb-1.5">Confirm password</label>
            <div className="relative">
              <input type={showCf ? "text" : "password"} value={confirm} onChange={e => setConfirm(e.target.value)} required
                placeholder="Repeat password"
                className="w-full rounded-xl bg-[#0a0a0a] border border-white/8 px-4 py-3 pr-11 text-sm text-white placeholder-gray-600 focus:outline-none focus:border-[#800000] transition-colors" />
              <button type="button" onClick={() => setShowCf(p => !p)}
                className="absolute right-3 top-1/2 -translate-y-1/2 text-gray-600 hover:text-gray-400">
                {showCf ? <EyeOff size={17} /> : <Eye size={17} />}
              </button>
            </div>
          </div>

          {/* Password strength hints */}
          <div className="flex gap-2 flex-wrap">
            {[
              { label: "8+ chars", ok: password.length >= 8 },
              { label: "Uppercase", ok: /[A-Z]/.test(password) },
              { label: "Number", ok: /[0-9]/.test(password) },
            ].map(h => (
              <span key={h.label} className={`text-xs px-2 py-0.5 rounded-full border ${h.ok ? "text-emerald-400 border-emerald-700/40 bg-emerald-900/20" : "text-gray-600 border-white/8"}`}>
                {h.ok ? " " : ""}{h.label}
              </span>
            ))}
          </div>

          {error && <p className="text-sm text-red-400 bg-red-900/20 border border-red-900/30 rounded-lg px-3 py-2">{error}</p>}

          <button type="submit" disabled={loading || password.length < 8}
            className="w-full py-3 rounded-xl bg-[#800000] hover:bg-[#a00000] text-white font-semibold text-sm transition-colors disabled:opacity-50 flex items-center justify-center gap-2">
            {loading && <Loader2 className="h-4 w-4 animate-spin" />}
            {loading ? "Updating..." : "Set New Password"}
          </button>
        </form>
      </div>
    </div>
  )
}
