"use client"

import { businessColor } from "@/lib/business-color"
import { businessCategory } from "@/lib/business-category"

import { useEffect, useState } from "react"
import { supabase } from "@/lib/supabase"
import { useRouter } from "next/navigation"
import { Plus, ArrowLeft, Loader2, X, Building2, CheckCircle, PauseCircle, Key, Copy, Check, ExternalLink, Pencil, Phone, Calendar, AlertTriangle } from "lucide-react"

interface Client {
  id: string; company_name: string; business_type: string; system_type: string
  status: string; start_date: string; notes: string; created_at: string
}

interface Tenant {
  id: string; name: string; business_type: string; phone: string | null
  google_review_link: string | null; created_at: string
  clover_merchant_id: string | null; clover_api_token: string | null; clover_sandbox: boolean
  needs_custom: boolean | null
}

interface CreatedCredentials {
  email: string; password: string; tenantId: string; userId: string; businessName: string
}

const BIZ_TYPES = ["restaurant", "landscaping", "contractor", "grooming", "barbershop", "spa", "clinic", "gym", "auto", "foodtruck", "photography"] as const
type BizType = typeof BIZ_TYPES[number]

const bizLabel: Record<BizType, string> = {
  restaurant: "Restaurant", landscaping: "Landscaping",
  contractor: "Contractor", grooming: "Pet Grooming",
  barbershop: "Barbershop", spa: "Spa & Wellness",
  clinic: "Clinic / Medical", gym: "Gym / Fitness",
  auto: "Auto Repair", foodtruck: "Food Truck",
  photography: "Photography",
}

export default function ClientsPage() {
  const router = useRouter()
  const [tenants, setTenants] = useState<Tenant[]>([])
  const [clients, setClients] = useState<Client[]>([])
  const [loading, setLoading] = useState(true)
  const [showForm, setShowForm] = useState(false)
  const [showDirectLogin, setShowDirectLogin] = useState(false)
  const [saving, setSaving] = useState(false)
  const [showLoginForm, setShowLoginForm] = useState<Client | null>(null)
  const [loginForm, setLoginForm] = useState({ email: "", password: "", businessType: "restaurant" as BizType, phone: "", googleReviewLink: "", businessName: "" })
  const [creatingLogin, setCreatingLogin] = useState(false)
  const [created, setCreated] = useState<CreatedCredentials | null>(null)
  const [copied, setCopied] = useState<string | null>(null)
  const [editTenant, setEditTenant] = useState<Tenant | null>(null)
  const [editForm, setEditForm] = useState({ name: "", phone: "", google_review_link: "", clover_merchant_id: "", clover_api_token: "", clover_sandbox: false, business_type: "" })
  const [editSaving, setEditSaving] = useState(false)
  const [deletingTenant, setDeletingTenant] = useState<string | null>(null)
  const [resetTenant, setResetTenant] = useState<Tenant | null>(null)
  const [resetPassword, setResetPassword] = useState("")
  const [resetting, setResetting] = useState(false)
  const [resetDone, setResetDone] = useState(false)
  const [form, setForm] = useState({ company_name: "", business_type: "", system_type: "", status: "active", start_date: "", notes: "" })

  useEffect(() => { fetchAll() }, [])

  async function fetchAll() {
    const [tenantsRes, clientsRes] = await Promise.all([
      supabase.from("tenants").select("*").order("created_at", { ascending: false }),
      supabase.from("clients").select("*").order("created_at", { ascending: false }),
    ])
    setTenants(tenantsRes.data ?? [])
    setClients(clientsRes.data ?? [])
    setLoading(false)
  }

  async function fetchClients() { fetchAll() }

  async function addClient(e: React.FormEvent) {
    e.preventDefault()
    setSaving(true)
    await supabase.from("clients").insert([form])
    setForm({ company_name: "", business_type: "", system_type: "", status: "active", start_date: "", notes: "" })
    setShowForm(false)
    setSaving(false)
    fetchClients()
  }

  async function deleteClient(id: string) {
    await supabase.from("clients").delete().eq("id", id)
    fetchClients()
  }

  async function createLogin(e: React.FormEvent) {
    e.preventDefault()
    if (!showLoginForm) return
    setCreatingLogin(true)
    try {
      const { data: { session } } = await supabase.auth.getSession()
      const res = await fetch("/api/admin/create-client", {
        method: "POST",
        headers: { "Content-Type": "application/json", "Authorization": `Bearer ${session?.access_token}` },
        body: JSON.stringify({
          email: loginForm.email,
          password: loginForm.password,
          businessName: showLoginForm.company_name,
          businessType: loginForm.businessType,
          phone: loginForm.phone || undefined,
          googleReviewLink: loginForm.googleReviewLink || undefined,
        }),
      })
      const data = await res.json()
      if (!res.ok) { alert(data.error); return }
      setCreated({ email: loginForm.email, password: loginForm.password, tenantId: data.tenant.id, userId: data.userId, businessName: showLoginForm.company_name })
      setLoginForm({ email: "", password: "", businessType: "restaurant", phone: "", googleReviewLink: "", businessName: "" })
    } finally { setCreatingLogin(false) }
  }

  function copyToClipboard(text: string, key: string) {
    navigator.clipboard.writeText(text)
    setCopied(key)
    setTimeout(() => setCopied(null), 2000)
  }

  const bizDashboard: Record<string, string> = {
    restaurant: "/dashboard/restaurant",
    landscaping: "/dashboard/landscaping",
    contractor: "/dashboard/contractor",
    grooming: "/dashboard/grooming",
    barbershop: "/dashboard/grooming",
    barber: "/dashboard/grooming",
    spa: "/dashboard/spa",
    clinic: "/dashboard/clinic",
    gym: "/dashboard/gym",
    fitness: "/dashboard/gym",
    auto: "/dashboard/auto",
    foodtruck: "/dashboard/foodtruck",
    "food truck": "/dashboard/foodtruck",
    photography: "/dashboard/photography",
    universal: "/dashboard/universal",
  }

  function openEditModal(t: Tenant) {
    setEditTenant(t)
    setEditForm({ name: t.name, phone: t.phone ?? "", google_review_link: t.google_review_link ?? "", clover_merchant_id: t.clover_merchant_id ?? "", clover_api_token: t.clover_api_token ?? "", clover_sandbox: t.clover_sandbox ?? false, business_type: t.business_type ?? "" })
  }

  async function saveTenant(e: React.FormEvent) {
    e.preventDefault()
    if (!editTenant) return
    setEditSaving(true)
    await supabase.from("tenants").update({
      name: editForm.name,
      phone: editForm.phone || null,
      google_review_link: editForm.google_review_link || null,
      business_type: editForm.business_type || null,
      clover_merchant_id: editForm.clover_merchant_id || null,
      clover_api_token: editForm.clover_api_token || null,
      clover_sandbox: editForm.clover_sandbox,
      instagram_user_id: (editForm as any).instagram_user_id || null,
      instagram_access_token: (editForm as any).instagram_access_token || null,
      facebook_page_id: (editForm as any).facebook_page_id || null,
      facebook_access_token: (editForm as any).facebook_access_token || null,
      tiktok_access_token: (editForm as any).tiktok_access_token || null,
    }).eq("id", editTenant.id)
    setEditSaving(false)
    setEditTenant(null)
    fetchAll()
  }

  async function deleteTenant(id: string) {
    if (!confirm("Delete this client login? This cannot be undone.")) return
    setDeletingTenant(id)
    const { data: { session } } = await supabase.auth.getSession()
    await fetch("/api/admin/create-client", {
      method: "DELETE",
      headers: { "Content-Type": "application/json", "Authorization": `Bearer ${session?.access_token}` },
      body: JSON.stringify({ tenantId: id }),
    })
    setDeletingTenant(null)
    fetchAll()
  }

  async function resetClientPassword(e: React.FormEvent) {
    e.preventDefault()
    if (!resetTenant) return
    setResetting(true)
    const { data: { session } } = await supabase.auth.getSession()
    const res = await fetch("/api/admin/create-client", {
      method: "PATCH",
      headers: { "Content-Type": "application/json", "Authorization": `Bearer ${session?.access_token}` },
      body: JSON.stringify({ tenantId: resetTenant.id, newPassword: resetPassword }),
    })
    const data = await res.json()
    setResetting(false)
    if (!res.ok) { alert(data.error); return }
    setResetDone(true)
  }

  const statusIcon = (s: string) => s === "active" ? <CheckCircle className="h-3.5 w-3.5 text-emerald-400" /> : <PauseCircle className="h-3.5 w-3.5 text-yellow-400" />
  const statusColor = (s: string) => s === "active" ? "text-emerald-400 bg-emerald-900/20 border-emerald-900/30" : s === "paused" ? "text-yellow-400 bg-yellow-900/20 border-yellow-900/30" : "text-gray-400 bg-gray-900/20 border-gray-800"

  return (
    <div className="min-h-screen bg-[#030303] text-white">
      <header className="border-b border-white/6 bg-[#0a0a0a] px-6 py-4 flex items-center justify-between">
        <div className="flex items-center gap-3">
          <button onClick={() => router.push("/dashboard")} className="text-gray-500 hover:text-white transition-colors">
            <ArrowLeft className="h-4 w-4" />
          </button>
          <span className="font-bold text-sm">Clients</span>
        </div>
        <div className="flex gap-2">
          <button onClick={() => { setShowDirectLogin(true); setCreated(null) }} className="flex items-center gap-1.5 text-sm font-semibold bg-[#8060e0] hover:bg-[#6040c0] px-4 py-2 rounded-xl transition-colors">
            <Key className="h-4 w-4" /> Create Client Login
          </button>
          <button onClick={() => setShowForm(true)} className="flex items-center gap-1.5 text-sm font-semibold bg-[#800000] hover:bg-[#a00000] px-4 py-2 rounded-xl transition-colors">
            <Plus className="h-4 w-4" /> Add to CRM
          </button>
        </div>
      </header>

      <main className="max-w-6xl mx-auto px-6 py-8">
        {loading ? (
          <div className="flex items-center justify-center py-20"><Loader2 className="h-6 w-6 animate-spin text-gray-600" /></div>
        ) : (
          <>
            {/* Active client logins */}
            <div className="mb-8">
              <div className="text-xs font-bold text-gray-500 uppercase tracking-widest mb-4">
                Active Client Logins ({tenants.length})
              </div>
              {tenants.length === 0 ? (
                <div className="rounded-2xl border border-white/6 bg-[#0a0a0a] p-8 text-center">
                  <Key className="h-8 w-8 text-gray-700 mx-auto mb-3" />
                  <p className="text-gray-500 text-sm">No client logins yet. Click "Create Client Login" above.</p>
                </div>
              ) : (
                <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
                  {tenants.map(t => {
                    const color = businessColor(t.id)
                    const tint = (pct: number) => `color-mix(in srgb, ${color} ${pct}%, transparent)`
                    return (
                      <div key={t.id} className="rounded-2xl border bg-[#0a0a0a] p-5 flex flex-col" style={{ borderColor: tint(20) }}>
                        <div className="flex items-start gap-3 mb-4">
                          <div className="w-10 h-10 rounded-xl flex items-center justify-center flex-shrink-0" style={{ background: tint(10) }}>
                            <Building2 style={{ color: `color-mix(in srgb, ${color} 55%, white)`, width: 20, height: 20 }} />
                          </div>
                          <div className="flex-1 min-w-0">
                            <div className="font-bold text-white text-sm truncate">{t.name}</div>
                            <div className="text-xs mt-0.5" style={{ color: `color-mix(in srgb, ${color} 55%, white)` }} title={businessCategory(t).group}>{businessCategory(t).label}</div>
                          </div>
                          <button onClick={() => openEditModal(t)} className="text-gray-600 hover:text-white transition-colors flex-shrink-0">
                            <Pencil className="h-3.5 w-3.5" />
                          </button>
                        </div>
                        <div className="space-y-1.5 text-xs text-gray-500 mb-4">
                          {t.phone && <div className="flex items-center gap-1.5"><Phone className="h-3 w-3" /> {t.phone}</div>}
                          <div className="flex items-center gap-1.5"><Calendar className="h-3 w-3" /> Joined {new Date(t.created_at).toLocaleDateString()}</div>
                          <div className="flex items-center gap-2 flex-wrap">
                            <div className="flex items-center gap-1.5">
                              <div className="w-1.5 h-1.5 rounded-full bg-emerald-400" />
                              <span className="text-emerald-400 font-semibold">Login active</span>
                            </div>
                            {t.clover_merchant_id && (
                              <span className="text-[10px] font-bold px-2 py-0.5 rounded-full bg-orange-500/15 border border-orange-500/30 text-orange-400">POS </span>
                            )}
                          </div>
                        </div>
                        <div className="flex gap-2 mt-auto">
                          <a href={t.needs_custom ? "/dashboard/universal" : (bizDashboard[t.business_type] ?? "/dashboard/universal")}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="flex-1 flex items-center justify-center gap-1.5 text-xs font-semibold py-2 rounded-xl border transition-colors"
                            style={{ color: `color-mix(in srgb, ${color} 55%, white)`, borderColor: tint(27), background: tint(7) }}
                          >
                            <ExternalLink className="h-3.5 w-3.5" /> Open Dashboard
                          </a>
                          <button onClick={() => { setResetTenant(t); setResetPassword(""); setResetDone(false) }}
                            className="px-3 py-2 rounded-xl border border-white/8 text-gray-600 hover:text-amber-400 hover:border-amber-900/40 transition-colors text-xs"
                            title="Reset password">
                            <Key className="h-3.5 w-3.5" />
                          </button>
                          <button onClick={() => deleteTenant(t.id)} disabled={deletingTenant === t.id}
                            className="px-3 py-2 rounded-xl border border-white/8 text-gray-600 hover:text-red-400 hover:border-red-900/40 transition-colors text-xs">
                            {deletingTenant === t.id ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <X className="h-3.5 w-3.5" />}
                          </button>
                        </div>
                      </div>
                    )
                  })}
                </div>
              )}
            </div>

            {/* CRM records */}
            {clients.length > 0 && (
              <div>
                <div className="text-xs font-bold text-gray-500 uppercase tracking-widest mb-4">
                  CRM Records ({clients.length})
                </div>
                <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
                  {clients.map(c => (
                    <div key={c.id} className="rounded-2xl border border-white/6 bg-[#0a0a0a] p-5 relative group">
                      <button onClick={() => deleteClient(c.id)} className="absolute top-4 right-4 text-gray-700 hover:text-red-400 transition-colors opacity-0 group-hover:opacity-100">
                        <X className="h-4 w-4" />
                      </button>
                      <div className="mb-4 pr-6">
                        <h3 className="font-bold text-white">{c.company_name}</h3>
                        <p className="text-xs text-gray-500 mt-0.5">{businessCategory({ name: c.company_name, business_type: c.business_type }).label}</p>
                      </div>
                      <div className="space-y-2">
                        <div className={`inline-flex items-center gap-1.5 text-xs font-semibold px-2.5 py-1 rounded-full border ${statusColor(c.status)}`}>
                          {statusIcon(c.status)} {c.status}
                        </div>
                        {c.system_type && <p className="text-xs text-gray-500">System: <span className="text-gray-300">{c.system_type}</span></p>}
                        {c.start_date && <p className="text-xs text-gray-500">Started: <span className="text-gray-300">{c.start_date}</span></p>}
                        {c.notes && <p className="text-xs text-gray-600 mt-2 line-clamp-2">{c.notes}</p>}
                      </div>
                      <button onClick={() => { setShowLoginForm(c); setCreated(null) }}
                        className="mt-4 w-full flex items-center justify-center gap-2 text-xs font-semibold text-[#8060e0] border border-[#8060e033] rounded-xl py-2 hover:bg-[#8060e011] transition-colors">
                        <Key className="h-3.5 w-3.5" /> Create Login
                      </button>
                    </div>
                  ))}
                </div>
              </div>
            )}
          </>
        )}
      </main>

      {/* Create Login Modal */}
      {/* Direct Create Login Modal (no CRM record needed) */}
      {showDirectLogin && (
        <div className="fixed inset-0 bg-black/75 flex items-center justify-center z-50 px-4">
          <div className="w-full max-w-md rounded-2xl border border-white/8 bg-[#0d0d0d] p-6">
            <div className="flex items-center justify-between mb-6">
              <div>
                <h2 className="font-bold text-white">Create Client Login</h2>
                <p className="text-xs text-gray-500 mt-0.5">Create isolated credentials for a new client</p>
              </div>
              <button onClick={() => { setShowDirectLogin(false); setCreated(null) }} className="text-gray-600 hover:text-white"><X className="h-4 w-4" /></button>
            </div>

            {!created ? (
              <form onSubmit={async (e) => {
                e.preventDefault()
                setCreatingLogin(true)
                try {
                  const { data: { session } } = await supabase.auth.getSession()
                  const res = await fetch("/api/admin/create-client", {
                    method: "POST",
                    headers: { "Content-Type": "application/json", "Authorization": `Bearer ${session?.access_token}` },
                    body: JSON.stringify({
                      email: loginForm.email,
                      password: loginForm.password,
                      businessName: loginForm.businessName || loginForm.email.split("@")[0],
                      businessType: loginForm.businessType,
                      phone: loginForm.phone || undefined,
                      googleReviewLink: loginForm.googleReviewLink || undefined,
                    }),
                  })
                  const data = await res.json()
                  if (!res.ok) { alert(data.error); return }
                  setCreated({ email: loginForm.email, password: loginForm.password, tenantId: data.tenant.id, userId: data.userId, businessName: data.tenant.name })
                  setLoginForm({ email: "", password: "", businessType: "restaurant", phone: "", googleReviewLink: "", businessName: "" })
                } finally { setCreatingLogin(false) }
              }} className="space-y-4">
                <div>
                  <label className="text-xs text-gray-400 font-medium block mb-1.5">Business Name *</label>
                  <input required placeholder="Woof Gang Quarry Lake"
                    value={loginForm.businessName} onChange={e => setLoginForm(p => ({ ...p, businessName: e.target.value }))}
                    className="w-full rounded-xl bg-[#161616] border border-white/8 px-4 py-2.5 text-sm text-white placeholder-gray-600 focus:outline-none focus:border-[#8060e0]" />
                </div>
                <div>
                  <label className="text-xs text-gray-400 font-medium block mb-1.5">Client Email *</label>
                  <input required type="email" value={loginForm.email} onChange={e => setLoginForm(p => ({ ...p, email: e.target.value }))}
                    placeholder="owner@business.com"
                    className="w-full rounded-xl bg-[#161616] border border-white/8 px-4 py-2.5 text-sm text-white placeholder-gray-600 focus:outline-none focus:border-[#8060e0]" />
                </div>
                <div>
                  <label className="text-xs text-gray-400 font-medium block mb-1.5">Password *</label>
                  <input required type="text" value={loginForm.password} onChange={e => setLoginForm(p => ({ ...p, password: e.target.value }))}
                    placeholder="Min 8 characters"
                    className="w-full rounded-xl bg-[#161616] border border-white/8 px-4 py-2.5 text-sm text-white placeholder-gray-600 focus:outline-none focus:border-[#8060e0]" />
                </div>
                <div>
                  <label className="text-xs text-gray-400 font-medium block mb-1.5">Business Type *</label>
                  <select value={loginForm.businessType} onChange={e => setLoginForm(p => ({ ...p, businessType: e.target.value as BizType }))}
                    className="w-full rounded-xl bg-[#161616] border border-white/8 px-4 py-2.5 text-sm text-white focus:outline-none focus:border-[#8060e0]">
                    <option value="restaurant">Restaurant</option>
                    <option value="landscaping">Landscaping</option>
                    <option value="contractor">Contractor</option>
                    <option value="grooming">Pet Grooming</option>
                    <option value="barbershop">Barbershop</option>
                    <option value="spa">Spa &amp; Wellness</option>
                    <option value="clinic">Clinic / Medical</option>
                    <option value="gym">Gym / Fitness</option>
                    <option value="auto">Auto Repair</option>
                    <option value="foodtruck">Food Truck</option>
                    <option value="photography">Photography</option>
                  </select>
                </div>
                <div>
                  <label className="text-xs text-gray-400 font-medium block mb-1.5">Retell Phone Number (optional)</label>
                  <input type="text" value={loginForm.phone} onChange={e => setLoginForm(p => ({ ...p, phone: e.target.value }))}
                    placeholder="+14105751682"
                    className="w-full rounded-xl bg-[#161616] border border-white/8 px-4 py-2.5 text-sm text-white placeholder-gray-600 focus:outline-none focus:border-[#8060e0]" />
                </div>
                <div>
                  <label className="text-xs text-gray-400 font-medium block mb-1.5">Google Review Link</label>
                  <input type="text" value={loginForm.googleReviewLink} onChange={e => setLoginForm(p => ({ ...p, googleReviewLink: e.target.value }))}
                    placeholder="https://g.page/r/..."
                    className="w-full rounded-xl bg-[#161616] border border-white/8 px-4 py-2.5 text-sm text-white placeholder-gray-600 focus:outline-none focus:border-[#8060e0]" />
                </div>
                <button type="submit" disabled={creatingLogin}
                  className="w-full py-3 rounded-xl bg-[#8060e0] hover:bg-[#6040c0] text-white font-semibold text-sm transition-colors disabled:opacity-50 flex items-center justify-center gap-2">
                  {creatingLogin && <Loader2 className="h-4 w-4 animate-spin" />}
                  {creatingLogin ? "Creating..." : "Create Login Account"}
                </button>
              </form>
            ) : (
              <div className="space-y-4">
                <div className="bg-[#0a1a0a] border border-emerald-900/30 rounded-xl p-4">
                  <div className="flex items-center gap-2 text-emerald-400 font-semibold text-sm mb-3">
                    <CheckCircle className="h-4 w-4" /> Account created for {created.businessName}
                  </div>
                  {[
                    { label: "Email", value: created.email, key: "email" },
                    { label: "Password", value: created.password, key: "password" },
                    { label: "Tenant ID", value: created.tenantId, key: "tenant" },
                  ].map(field => (
                    <div key={field.key} className="flex items-center justify-between py-2 border-b border-white/5 last:border-0">
                      <div>
                        <div className="text-xs text-gray-500 font-medium">{field.label}</div>
                        <div className="text-sm text-white font-mono mt-0.5">{field.value}</div>
                      </div>
                      <button onClick={() => copyToClipboard(field.value, field.key)} className="text-gray-600 hover:text-white ml-3">
                        {copied === field.key ? <Check className="h-4 w-4 text-emerald-400" /> : <Copy className="h-4 w-4" />}
                      </button>
                    </div>
                  ))}
                </div>
                <p className="text-xs text-yellow-400 flex items-center gap-1.5"><AlertTriangle className="h-3.5 w-3.5" /> Save the password now — it won't be shown again.</p>
                <button onClick={() => { setShowDirectLogin(false); setCreated(null) }}
                  className="w-full py-2.5 rounded-xl border border-white/8 text-gray-400 text-sm hover:text-white transition-colors">Done</button>
              </div>
            )}
          </div>
        </div>
      )}

      {showLoginForm && (
        <div className="fixed inset-0 bg-black/75 flex items-center justify-center z-50 px-4">
          <div className="w-full max-w-md rounded-2xl border border-white/8 bg-[#0d0d0d] p-6">
            <div className="flex items-center justify-between mb-6">
              <div>
                <h2 className="font-bold text-white">Create Login</h2>
                <p className="text-xs text-gray-500 mt-0.5">{showLoginForm.company_name}</p>
              </div>
              <button onClick={() => { setShowLoginForm(null); setCreated(null) }} className="text-gray-600 hover:text-white"><X className="h-4 w-4" /></button>
            </div>

            {!created ? (
              <form onSubmit={createLogin} className="space-y-4">
                <div>
                  <label className="text-xs text-gray-400 font-medium block mb-1.5">Client Email *</label>
                  <input required type="email" value={loginForm.email} onChange={e => setLoginForm(p => ({ ...p, email: e.target.value }))}
                    placeholder="owner@woofgang.com"
                    className="w-full rounded-xl bg-[#161616] border border-white/8 px-4 py-2.5 text-sm text-white placeholder-gray-600 focus:outline-none focus:border-[#8060e0]" />
                </div>
                <div>
                  <label className="text-xs text-gray-400 font-medium block mb-1.5">Password *</label>
                  <input required type="text" value={loginForm.password} onChange={e => setLoginForm(p => ({ ...p, password: e.target.value }))}
                    placeholder="Min 8 characters"
                    className="w-full rounded-xl bg-[#161616] border border-white/8 px-4 py-2.5 text-sm text-white placeholder-gray-600 focus:outline-none focus:border-[#8060e0]" />
                </div>
                <div>
                  <label className="text-xs text-gray-400 font-medium block mb-1.5">Business Type *</label>
                  <select value={loginForm.businessType} onChange={e => setLoginForm(p => ({ ...p, businessType: e.target.value as BizType }))}
                    className="w-full rounded-xl bg-[#161616] border border-white/8 px-4 py-2.5 text-sm text-white focus:outline-none focus:border-[#8060e0]">
                    <option value="restaurant">Restaurant</option>
                    <option value="landscaping">Landscaping</option>
                    <option value="contractor">Contractor</option>
                    <option value="grooming">Pet Grooming</option>
                    <option value="barbershop">Barbershop</option>
                    <option value="spa">Spa &amp; Wellness</option>
                    <option value="clinic">Clinic / Medical</option>
                    <option value="gym">Gym / Fitness</option>
                    <option value="auto">Auto Repair</option>
                    <option value="foodtruck">Food Truck</option>
                    <option value="photography">Photography</option>
                  </select>
                </div>
                <div>
                  <label className="text-xs text-gray-400 font-medium block mb-1.5">Retell Phone Number (optional)</label>
                  <input type="text" value={loginForm.phone} onChange={e => setLoginForm(p => ({ ...p, phone: e.target.value }))}
                    placeholder="+14105751682"
                    className="w-full rounded-xl bg-[#161616] border border-white/8 px-4 py-2.5 text-sm text-white placeholder-gray-600 focus:outline-none focus:border-[#8060e0]" />
                  <p className="text-xs text-gray-600 mt-1">Links their AI phone agent to their data</p>
                </div>
                <div>
                  <label className="text-xs text-gray-400 font-medium block mb-1.5">Google Review Link</label>
                  <input type="text" value={loginForm.googleReviewLink} onChange={e => setLoginForm(p => ({ ...p, googleReviewLink: e.target.value }))}
                    placeholder="https://g.page/r/..."
                    className="w-full rounded-xl bg-[#161616] border border-white/8 px-4 py-2.5 text-sm text-white placeholder-gray-600 focus:outline-none focus:border-[#8060e0]" />
                </div>
                <button type="submit" disabled={creatingLogin}
                  className="w-full py-3 rounded-xl bg-[#8060e0] hover:bg-[#6040c0] text-white font-semibold text-sm transition-colors disabled:opacity-50 flex items-center justify-center gap-2">
                  {creatingLogin && <Loader2 className="h-4 w-4 animate-spin" />}
                  {creatingLogin ? "Creating..." : "Create Login Account"}
                </button>
              </form>
            ) : (
              <div className="space-y-4">
                <div className="bg-[#0a1a0a] border border-emerald-900/30 rounded-xl p-4">
                  <div className="flex items-center gap-2 text-emerald-400 font-semibold text-sm mb-3">
                    <CheckCircle className="h-4 w-4" /> Account created successfully
                  </div>
                  <p className="text-xs text-gray-500 mb-4">Share these credentials with <span className="text-white font-semibold">{created.businessName}</span>. They can log in at your app URL.</p>

                  {[
                    { label: "Email", value: created.email, key: "email" },
                    { label: "Password", value: created.password, key: "password" },
                    { label: "Tenant ID", value: created.tenantId, key: "tenant" },
                  ].map(field => (
                    <div key={field.key} className="flex items-center justify-between py-2 border-b border-white/5 last:border-0">
                      <div>
                        <div className="text-xs text-gray-500 font-medium">{field.label}</div>
                        <div className="text-sm text-white font-mono mt-0.5">{field.value}</div>
                      </div>
                      <button onClick={() => copyToClipboard(field.value, field.key)} className="text-gray-600 hover:text-white transition-colors ml-3">
                        {copied === field.key ? <Check className="h-4 w-4 text-emerald-400" /> : <Copy className="h-4 w-4" />}
                      </button>
                    </div>
                  ))}
                </div>

                <div className="bg-[#111] rounded-xl p-3">
                  <p className="text-xs text-gray-500">
                    <span className="text-yellow-400 font-semibold flex items-center gap-1 inline-flex"><AlertTriangle className="h-3.5 w-3.5" /> Save the password now.</span> It won't be shown again. The client logs in at <span className="text-white">/login</span> and will only see their own data.
                  </p>
                </div>

                <button onClick={() => { setShowLoginForm(null); setCreated(null) }}
                  className="w-full py-2.5 rounded-xl border border-white/8 text-gray-400 text-sm hover:text-white transition-colors">
                  Done
                </button>
              </div>
            )}
          </div>
        </div>
      )}

      {/* Reset Password Modal */}
      {resetTenant && (
        <div className="fixed inset-0 bg-black/75 flex items-center justify-center z-50 px-4">
          <div className="w-full max-w-sm rounded-2xl border border-white/8 bg-[#0d0d0d] p-6">
            <div className="flex items-center justify-between mb-5">
              <div>
                <h2 className="font-bold text-white">Reset Password</h2>
                <p className="text-xs text-gray-500 mt-0.5">{resetTenant.name}</p>
              </div>
              <button onClick={() => { setResetTenant(null); setResetDone(false) }} className="text-gray-600 hover:text-white">
                <X className="h-4 w-4" />
              </button>
            </div>

            {resetDone ? (
              <div className="flex flex-col items-center py-6 gap-3">
                <div className="w-12 h-12 rounded-full bg-emerald-400/10 border border-emerald-400/20 flex items-center justify-center">
                  <CheckCircle className="h-6 w-6 text-emerald-400" />
                </div>
                <p className="text-emerald-400 font-semibold">Password updated!</p>
                <p className="text-xs text-gray-500 text-center">The client can now log in with the new password</p>
                <div className="w-full bg-[#111] border border-white/6 rounded-xl p-3 flex items-center justify-between">
                  <span className="text-sm text-white font-mono">{resetPassword}</span>
                  <button onClick={() => { navigator.clipboard.writeText(resetPassword); setCopied("reset") }}
                    className="text-gray-600 hover:text-white ml-2">
                    {copied === "reset" ? <Check className="h-4 w-4 text-emerald-400" /> : <Copy className="h-4 w-4" />}
                  </button>
                </div>
                <button onClick={() => { setResetTenant(null); setResetDone(false) }}
                  className="w-full py-2.5 rounded-xl border border-white/8 text-gray-400 text-sm hover:text-white transition-colors mt-1">
                  Done
                </button>
              </div>
            ) : (
              <form onSubmit={resetClientPassword} className="space-y-4">
                <div className="bg-amber-400/8 border border-amber-400/20 rounded-xl px-4 py-3 text-xs text-amber-400">
                  Set a new password for this client. Share it with them directly.
                </div>
                <div>
                  <label className="text-xs text-gray-400 font-medium block mb-1.5">New Password</label>
                  <input
                    required
                    type="text"
                    minLength={8}
                    value={resetPassword}
                    onChange={e => setResetPassword(e.target.value)}
                    placeholder="Min 8 characters"
                    className="w-full rounded-xl bg-[#161616] border border-white/8 px-4 py-2.5 text-sm text-white placeholder-gray-600 focus:outline-none focus:border-amber-400"
                  />
                </div>
                <button type="submit" disabled={resetting}
                  className="w-full py-3 rounded-xl bg-amber-500 hover:bg-amber-400 text-black font-bold text-sm transition-colors disabled:opacity-50 flex items-center justify-center gap-2">
                  {resetting && <Loader2 className="h-4 w-4 animate-spin" />}
                  {resetting ? "Resetting..." : "Reset Password"}
                </button>
              </form>
            )}
          </div>
        </div>
      )}

      {/* Edit Tenant Modal */}
      {editTenant && (
        <div className="fixed inset-0 bg-black/75 flex items-center justify-center z-50 px-4">
          <div className="w-full max-w-md rounded-2xl border border-white/8 bg-[#0d0d0d] p-6">
            <div className="flex items-center justify-between mb-6">
              <div>
                <h2 className="font-bold text-white">Edit Client</h2>
                <p className="text-xs text-gray-500 mt-0.5">{editTenant.name}</p>
              </div>
              <button onClick={() => setEditTenant(null)} className="text-gray-600 hover:text-white"><X className="h-4 w-4" /></button>
            </div>
            <form onSubmit={saveTenant} className="space-y-4">
              <div>
                <label className="text-xs text-gray-400 font-medium block mb-1.5">Business Name</label>
                <input required value={editForm.name} onChange={e => setEditForm(p => ({ ...p, name: e.target.value }))}
                  className="w-full rounded-xl bg-[#161616] border border-white/8 px-4 py-2.5 text-sm text-white placeholder-gray-600 focus:outline-none focus:border-[#8060e0]" />
              </div>
              <div>
                <label className="text-xs text-gray-400 font-medium block mb-1.5">Business Type</label>
                <select value={editForm.business_type} onChange={e => setEditForm(p => ({ ...p, business_type: e.target.value }))}
                  className="w-full rounded-xl bg-[#161616] border border-white/8 px-4 py-2.5 text-sm text-white focus:outline-none focus:border-[#8060e0]">
                  <option value="restaurant">Restaurant</option>
                  <option value="landscaping">Landscaping</option>
                  <option value="contractor">Contractor</option>
                  <option value="grooming">Pet Grooming</option>
                  <option value="barbershop">Barbershop</option>
                  <option value="spa">Spa &amp; Wellness</option>
                  <option value="clinic">Clinic / Medical</option>
                  <option value="gym">Gym / Fitness</option>
                  <option value="auto">Auto Repair</option>
                  <option value="foodtruck">Food Truck</option>
                  <option value="photography">Photography</option>
                </select>
              </div>
              <div>
                <label className="text-xs text-gray-400 font-medium block mb-1.5">Retell Phone Number</label>
                <input value={editForm.phone} onChange={e => setEditForm(p => ({ ...p, phone: e.target.value }))}
                  placeholder="+14105751682"
                  className="w-full rounded-xl bg-[#161616] border border-white/8 px-4 py-2.5 text-sm text-white placeholder-gray-600 focus:outline-none focus:border-[#8060e0]" />
              </div>
              <div>
                <label className="text-xs text-gray-400 font-medium block mb-1.5">Google Review Link</label>
                <input value={editForm.google_review_link} onChange={e => setEditForm(p => ({ ...p, google_review_link: e.target.value }))}
                  placeholder="https://g.page/r/..."
                  className="w-full rounded-xl bg-[#161616] border border-white/8 px-4 py-2.5 text-sm text-white placeholder-gray-600 focus:outline-none focus:border-[#8060e0]" />
              </div>

              {editForm.business_type === "restaurant" && (
                <>
                  <div className="border-t border-white/6 pt-4">
                    <div className="text-xs font-bold text-pink-400 uppercase tracking-wide mb-3">Social Media</div>
                    <div className="space-y-3">
                      <div className="grid grid-cols-2 gap-2">
                        <div>
                          <label className="text-xs text-gray-400 font-medium block mb-1.5">Instagram User ID</label>
                          <input value={(editForm as any).instagram_user_id ?? ""} onChange={e => setEditForm(p => ({ ...p, instagram_user_id: e.target.value }))}
                            placeholder="17841400000"
                            className="w-full rounded-xl bg-[#161616] border border-white/8 px-3 py-2 text-sm text-white placeholder-gray-600 focus:outline-none focus:border-pink-500 font-mono" />
                        </div>
                        <div>
                          <label className="text-xs text-gray-400 font-medium block mb-1.5">Instagram Token</label>
                          <input value={(editForm as any).instagram_access_token ?? ""} onChange={e => setEditForm(p => ({ ...p, instagram_access_token: e.target.value }))}
                            placeholder="EAAxxxxxx..."
                            type="password"
                            className="w-full rounded-xl bg-[#161616] border border-white/8 px-3 py-2 text-sm text-white placeholder-gray-600 focus:outline-none focus:border-pink-500" />
                        </div>
                      </div>
                      <div className="grid grid-cols-2 gap-2">
                        <div>
                          <label className="text-xs text-gray-400 font-medium block mb-1.5">Facebook Page ID</label>
                          <input value={(editForm as any).facebook_page_id ?? ""} onChange={e => setEditForm(p => ({ ...p, facebook_page_id: e.target.value }))}
                            placeholder="123456789"
                            className="w-full rounded-xl bg-[#161616] border border-white/8 px-3 py-2 text-sm text-white placeholder-gray-600 focus:outline-none focus:border-blue-500 font-mono" />
                        </div>
                        <div>
                          <label className="text-xs text-gray-400 font-medium block mb-1.5">Facebook Token</label>
                          <input value={(editForm as any).facebook_access_token ?? ""} onChange={e => setEditForm(p => ({ ...p, facebook_access_token: e.target.value }))}
                            placeholder="EAAxxxxxx..."
                            type="password"
                            className="w-full rounded-xl bg-[#161616] border border-white/8 px-3 py-2 text-sm text-white placeholder-gray-600 focus:outline-none focus:border-blue-500" />
                        </div>
                      </div>
                      <div>
                        <label className="text-xs text-gray-400 font-medium block mb-1.5">TikTok Access Token</label>
                        <input value={(editForm as any).tiktok_access_token ?? ""} onChange={e => setEditForm(p => ({ ...p, tiktok_access_token: e.target.value }))}
                          placeholder="act.xxxxxx..."
                          type="password"
                          className="w-full rounded-xl bg-[#161616] border border-white/8 px-3 py-2 text-sm text-white placeholder-gray-600 focus:outline-none focus:border-purple-500" />
                      </div>
                    </div>
                  </div>
                  <div className="border-t border-white/6 pt-4">
                    <div className="text-xs font-bold text-orange-400 uppercase tracking-wide mb-3">POS Integration (Clover)</div>
                    <div className="space-y-3">
                      <div>
                        <label className="text-xs text-gray-400 font-medium block mb-1.5">Clover Merchant ID</label>
                        <input value={editForm.clover_merchant_id} onChange={e => setEditForm(p => ({ ...p, clover_merchant_id: e.target.value }))}
                          placeholder="ABC12DEF34GHI"
                          className="w-full rounded-xl bg-[#161616] border border-white/8 px-4 py-2.5 text-sm text-white placeholder-gray-600 focus:outline-none focus:border-orange-500 font-mono" />
                      </div>
                      <div>
                        <label className="text-xs text-gray-400 font-medium block mb-1.5">Clover API Token</label>
                        <input value={editForm.clover_api_token} onChange={e => setEditForm(p => ({ ...p, clover_api_token: e.target.value }))}
                          placeholder="Paste API token from Clover Developer Dashboard"
                          type="password"
                          className="w-full rounded-xl bg-[#161616] border border-white/8 px-4 py-2.5 text-sm text-white placeholder-gray-600 focus:outline-none focus:border-orange-500" />
                      </div>
                      <label className="flex items-center gap-3 cursor-pointer">
                        <input type="checkbox" checked={editForm.clover_sandbox} onChange={e => setEditForm(p => ({ ...p, clover_sandbox: e.target.checked }))}
                          className="w-4 h-4 rounded accent-orange-500" />
                        <span className="text-xs text-gray-400">Use Clover sandbox (for testing)</span>
                      </label>
                    </div>
                  </div>
                </>
              )}

              <div className="flex gap-3 pt-2">
                <button type="button" onClick={() => setEditTenant(null)}
                  className="flex-1 py-2.5 rounded-xl border border-white/8 text-gray-400 text-sm hover:text-white transition-colors">
                  Cancel
                </button>
                <button type="submit" disabled={editSaving}
                  className="flex-1 py-2.5 rounded-xl bg-[#8060e0] hover:bg-[#6040c0] text-white font-semibold text-sm transition-colors disabled:opacity-50 flex items-center justify-center gap-2">
                  {editSaving && <Loader2 className="h-4 w-4 animate-spin" />}
                  {editSaving ? "Saving..." : "Save Changes"}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Add Client Modal */}
      {showForm && (
        <div className="fixed inset-0 bg-black/70 flex items-center justify-center z-50 px-4">
          <div className="w-full max-w-md rounded-2xl border border-white/8 bg-[#0d0d0d] p-6">
            <div className="flex items-center justify-between mb-6">
              <h2 className="font-bold text-white">Add New Client</h2>
              <button onClick={() => setShowForm(false)} className="text-gray-600 hover:text-white"><X className="h-4 w-4" /></button>
            </div>
            <form onSubmit={addClient} className="space-y-4">
              <div>
                <label className="text-xs text-gray-400 font-medium block mb-1.5">Company Name *</label>
                <input required value={form.company_name} onChange={e => setForm({ ...form, company_name: e.target.value })}
                  placeholder="Acme Roofing" className="w-full rounded-xl bg-[#161616] border border-white/8 px-4 py-2.5 text-sm text-white placeholder-gray-600 focus:outline-none focus:border-[#800000]" />
              </div>
              <div>
                <label className="text-xs text-gray-400 font-medium block mb-1.5">Business Type</label>
                <select value={form.business_type} onChange={e => setForm({ ...form, business_type: e.target.value })}
                  className="w-full rounded-xl bg-[#161616] border border-white/8 px-4 py-2.5 text-sm text-white focus:outline-none focus:border-[#800000]">
                  <option value="">Select type</option>
                  <option>Home Services / Contractor</option>
                  <option>Restaurant / Cafe</option>
                  <option>Dog Grooming</option>
                  <option>Landscaping</option>
                  <option>Medical / Dental / Med Spa</option>
                  <option>Professional Services</option>
                  <option>Other</option>
                </select>
              </div>
              <div>
                <label className="text-xs text-gray-400 font-medium block mb-1.5">AI System Type</label>
                <select value={form.system_type} onChange={e => setForm({ ...form, system_type: e.target.value })}
                  className="w-full rounded-xl bg-[#161616] border border-white/8 px-4 py-2.5 text-sm text-white focus:outline-none focus:border-[#800000]">
                  <option value="">Select system</option>
                  <option>AI Front Desk</option>
                  <option>AI Follow-Up Engine</option>
                  <option>AI Operations Assistant</option>
                  <option>Full Suite</option>
                </select>
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="text-xs text-gray-400 font-medium block mb-1.5">Status</label>
                  <select value={form.status} onChange={e => setForm({ ...form, status: e.target.value })}
                    className="w-full rounded-xl bg-[#161616] border border-white/8 px-4 py-2.5 text-sm text-white focus:outline-none focus:border-[#800000]">
                    <option value="active">Active</option>
                    <option value="paused">Paused</option>
                    <option value="completed">Completed</option>
                  </select>
                </div>
                <div>
                  <label className="text-xs text-gray-400 font-medium block mb-1.5">Start Date</label>
                  <input type="date" value={form.start_date} onChange={e => setForm({ ...form, start_date: e.target.value })}
                    className="w-full rounded-xl bg-[#161616] border border-white/8 px-4 py-2.5 text-sm text-white focus:outline-none focus:border-[#800000]" />
                </div>
              </div>
              <div>
                <label className="text-xs text-gray-400 font-medium block mb-1.5">Notes</label>
                <textarea value={form.notes} onChange={e => setForm({ ...form, notes: e.target.value })} rows={3}
                  placeholder="Any notes about this client..."
                  className="w-full rounded-xl bg-[#161616] border border-white/8 px-4 py-2.5 text-sm text-white placeholder-gray-600 focus:outline-none focus:border-[#800000] resize-none" />
              </div>
              <button type="submit" disabled={saving}
                className="w-full py-3 rounded-xl bg-[#800000] hover:bg-[#a00000] text-white font-semibold text-sm transition-colors disabled:opacity-50 flex items-center justify-center gap-2">
                {saving && <Loader2 className="h-4 w-4 animate-spin" />}
                {saving ? "Saving..." : "Add Client"}
              </button>
            </form>
          </div>
        </div>
      )}
    </div>
  )
}
