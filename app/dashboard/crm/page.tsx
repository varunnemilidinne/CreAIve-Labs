"use client"

import { useEffect, useState } from "react"
import { supabase } from "@/lib/supabase"
import { useRouter } from "next/navigation"
import { ArrowLeft, Plus, X, Loader2, Phone, Mail } from "lucide-react"

interface Deal {
  id: string
  name: string
  company: string
  email: string
  phone: string
  stage: string
  value: number
  notes: string
  next_follow_up: string
  created_at: string
}

const STAGES = ["New Lead", "Discovery Call", "Proposal Sent", "Negotiation", "Won", "Lost"]

const stageColor: Record<string, string> = {
  "New Lead": "#e05555",
  "Discovery Call": "#e07030",
  "Proposal Sent": "#e0c030",
  "Negotiation": "#8060e0",
  "Won": "#50c8a0",
  "Lost": "#444",
}

export default function CRMPage() {
  const router = useRouter()
  const [deals, setDeals] = useState<Deal[]>([])
  const [loading, setLoading] = useState(true)
  const [showForm, setShowForm] = useState(false)
  const [saving, setSaving] = useState(false)
  const [form, setForm] = useState({
    name: "", company: "", email: "", phone: "",
    stage: "New Lead", value: "", notes: "", next_follow_up: "",
  })

  useEffect(() => {
    supabase.auth.getUser().then(({ data }) => {
      if (!data.user) { router.push("/login"); return }
      fetchDeals()
    })
  }, [])

  async function fetchDeals() {
    const { data } = await supabase.from("deals").select("*").order("created_at", { ascending: false })
    setDeals(data ?? [])
    setLoading(false)
  }

  async function addDeal(e: React.FormEvent) {
    e.preventDefault()
    setSaving(true)
    await supabase.from("deals").insert([{ ...form, value: parseFloat(form.value) || 0 }])
    setForm({ name: "", company: "", email: "", phone: "", stage: "New Lead", value: "", notes: "", next_follow_up: "" })
    setShowForm(false)
    setSaving(false)
    fetchDeals()
  }

  async function updateStage(id: string, stage: string) {
    await supabase.from("deals").update({ stage }).eq("id", id)
    fetchDeals()
  }

  async function deleteDeal(id: string) {
    await supabase.from("deals").delete().eq("id", id)
    fetchDeals()
  }

  const groupedByStage = STAGES.map(stage => ({
    stage,
    deals: deals.filter(d => d.stage === stage),
  }))

  return (
    <div className="min-h-screen bg-[#030303] text-white">
      <header className="border-b border-white/6 bg-[#0a0a0a] px-6 py-4 flex items-center justify-between">
        <div className="flex items-center gap-3">
          <button onClick={() => router.push("/dashboard")} className="text-gray-500 hover:text-white transition-colors">
            <ArrowLeft className="h-4 w-4" />
          </button>
          <span className="font-bold text-sm">CRM — Deal Pipeline</span>
        </div>
        <button onClick={() => setShowForm(true)}
          className="flex items-center gap-1.5 text-sm font-semibold bg-[#800000] hover:bg-[#a00000] px-4 py-2 rounded-xl transition-colors">
          <Plus className="h-4 w-4" /> Add Deal
        </button>
      </header>

      <main className="px-6 py-8 overflow-x-auto">
        {loading ? (
          <div className="flex items-center justify-center py-20">
            <Loader2 className="h-6 w-6 animate-spin text-gray-600" />
          </div>
        ) : (
          <div className="flex gap-4 min-w-max pb-4">
            {groupedByStage.map(({ stage, deals: stageDeals }) => (
              <div key={stage} className="w-64 shrink-0">
                {/* Column header */}
                <div className="flex items-center gap-2 mb-3 px-1">
                  <div className="h-2 w-2 rounded-full" style={{ backgroundColor: stageColor[stage] }} />
                  <span className="text-xs font-bold text-gray-400 uppercase tracking-widest">{stage}</span>
                  <span className="ml-auto text-xs text-gray-600">{stageDeals.length}</span>
                </div>

                {/* Cards */}
                <div className="space-y-2">
                  {stageDeals.map(deal => (
                    <div key={deal.id} className="rounded-2xl border border-white/6 bg-[#0a0a0a] p-4 group relative">
                      <button onClick={() => deleteDeal(deal.id)}
                        className="absolute top-3 right-3 text-gray-700 hover:text-red-400 opacity-0 group-hover:opacity-100 transition-all">
                        <X className="h-3.5 w-3.5" />
                      </button>
                      <p className="font-bold text-sm text-white mb-0.5 pr-5">{deal.name}</p>
                      <p className="text-xs text-gray-500 mb-3">{deal.company}</p>

                      {deal.value > 0 && (
                        <p className="text-sm font-bold text-[#e05555] mb-3">${deal.value.toLocaleString()}</p>
                      )}

                      <div className="flex gap-2 mb-3">
                        {deal.email && (
                          <a href={`mailto:${deal.email}`} className="text-gray-600 hover:text-[#e07070] transition-colors">
                            <Mail className="h-3.5 w-3.5" />
                          </a>
                        )}
                        {deal.phone && (
                          <a href={`tel:${deal.phone}`} className="text-gray-600 hover:text-[#e07070] transition-colors">
                            <Phone className="h-3.5 w-3.5" />
                          </a>
                        )}
                      </div>

                      {deal.next_follow_up && (
                        <p className="text-[10px] text-gray-600 mb-3">Follow-up: {deal.next_follow_up}</p>
                      )}

                      {/* Move stage */}
                      <select
                        value={deal.stage}
                        onChange={e => updateStage(deal.id, e.target.value)}
                        className="w-full text-[11px] rounded-lg bg-[#161616] border border-white/6 px-2 py-1.5 text-gray-400 focus:outline-none focus:border-[#800000]"
                      >
                        {STAGES.map(s => <option key={s} value={s}>{s}</option>)}
                      </select>
                    </div>
                  ))}
                  {stageDeals.length === 0 && (
                    <div className="rounded-2xl border border-dashed border-white/6 p-4 text-center">
                      <p className="text-xs text-gray-700">No deals</p>
                    </div>
                  )}
                </div>
              </div>
            ))}
          </div>
        )}
      </main>

      {/* Add Deal Modal */}
      {showForm && (
        <div className="fixed inset-0 bg-black/70 flex items-center justify-center z-50 px-4">
          <div className="w-full max-w-md rounded-2xl border border-white/8 bg-[#0d0d0d] p-6 max-h-[90vh] overflow-y-auto">
            <div className="flex items-center justify-between mb-6">
              <h2 className="font-bold text-white">Add New Deal</h2>
              <button onClick={() => setShowForm(false)} className="text-gray-600 hover:text-white">
                <X className="h-4 w-4" />
              </button>
            </div>
            <form onSubmit={addDeal} className="space-y-4">
              <div>
                <label className="text-xs text-gray-400 font-medium block mb-1.5">Name *</label>
                <input required value={form.name} onChange={e => setForm({ ...form, name: e.target.value })}
                  placeholder="John Smith" className="w-full rounded-xl bg-[#161616] border border-white/8 px-4 py-2.5 text-sm text-white placeholder-gray-600 focus:outline-none focus:border-[#800000]" />
              </div>
              <div>
                <label className="text-xs text-gray-400 font-medium block mb-1.5">Company</label>
                <input value={form.company} onChange={e => setForm({ ...form, company: e.target.value })}
                  placeholder="Acme Inc" className="w-full rounded-xl bg-[#161616] border border-white/8 px-4 py-2.5 text-sm text-white placeholder-gray-600 focus:outline-none focus:border-[#800000]" />
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="text-xs text-gray-400 font-medium block mb-1.5">Email</label>
                  <input type="email" value={form.email} onChange={e => setForm({ ...form, email: e.target.value })}
                    placeholder="john@acme.com" className="w-full rounded-xl bg-[#161616] border border-white/8 px-4 py-2.5 text-sm text-white placeholder-gray-600 focus:outline-none focus:border-[#800000]" />
                </div>
                <div>
                  <label className="text-xs text-gray-400 font-medium block mb-1.5">Phone</label>
                  <input value={form.phone} onChange={e => setForm({ ...form, phone: e.target.value })}
                    placeholder="+1 555 0000" className="w-full rounded-xl bg-[#161616] border border-white/8 px-4 py-2.5 text-sm text-white placeholder-gray-600 focus:outline-none focus:border-[#800000]" />
                </div>
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="text-xs text-gray-400 font-medium block mb-1.5">Stage</label>
                  <select value={form.stage} onChange={e => setForm({ ...form, stage: e.target.value })}
                    className="w-full rounded-xl bg-[#161616] border border-white/8 px-4 py-2.5 text-sm text-white focus:outline-none focus:border-[#800000]">
                    {STAGES.map(s => <option key={s} value={s}>{s}</option>)}
                  </select>
                </div>
                <div>
                  <label className="text-xs text-gray-400 font-medium block mb-1.5">Deal Value ($)</label>
                  <input type="number" value={form.value} onChange={e => setForm({ ...form, value: e.target.value })}
                    placeholder="3500" className="w-full rounded-xl bg-[#161616] border border-white/8 px-4 py-2.5 text-sm text-white placeholder-gray-600 focus:outline-none focus:border-[#800000]" />
                </div>
              </div>
              <div>
                <label className="text-xs text-gray-400 font-medium block mb-1.5">Next Follow-up Date</label>
                <input type="date" value={form.next_follow_up} onChange={e => setForm({ ...form, next_follow_up: e.target.value })}
                  className="w-full rounded-xl bg-[#161616] border border-white/8 px-4 py-2.5 text-sm text-white focus:outline-none focus:border-[#800000]" />
              </div>
              <div>
                <label className="text-xs text-gray-400 font-medium block mb-1.5">Notes</label>
                <textarea value={form.notes} onChange={e => setForm({ ...form, notes: e.target.value })}
                  rows={3} placeholder="Notes about this deal..."
                  className="w-full rounded-xl bg-[#161616] border border-white/8 px-4 py-2.5 text-sm text-white placeholder-gray-600 focus:outline-none focus:border-[#800000] resize-none" />
              </div>
              <button type="submit" disabled={saving}
                className="w-full py-3 rounded-xl bg-[#800000] hover:bg-[#a00000] text-white font-semibold text-sm transition-colors disabled:opacity-50 flex items-center justify-center gap-2">
                {saving && <Loader2 className="h-4 w-4 animate-spin" />}
                {saving ? "Saving..." : "Add Deal"}
              </button>
            </form>
          </div>
        </div>
      )}
    </div>
  )
}
