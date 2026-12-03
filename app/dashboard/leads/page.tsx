"use client"

import { useEffect, useState } from "react"
import { supabase } from "@/lib/supabase"
import { useRouter } from "next/navigation"
import { ArrowLeft, Loader2, Mail, Inbox, ChevronDown } from "lucide-react"

interface Lead {
  id: string
  name: string
  email: string
  company: string
  service: string
  message: string
  status: string
  source: string
  created_at: string
}

const STATUS_OPTIONS = ["new", "contacted", "qualified", "closed"]

const statusColor: Record<string, string> = {
  new: "text-blue-400 bg-blue-900/20 border-blue-900/30",
  contacted: "text-yellow-400 bg-yellow-900/20 border-yellow-900/30",
  qualified: "text-emerald-400 bg-emerald-900/20 border-emerald-900/30",
  closed: "text-gray-400 bg-gray-900/20 border-gray-800",
}

export default function LeadsPage() {
  const router = useRouter()
  const [leads, setLeads] = useState<Lead[]>([])
  const [loading, setLoading] = useState(true)
  const [selected, setSelected] = useState<Lead | null>(null)

  useEffect(() => {
    supabase.auth.getUser().then(({ data }) => {
      if (!data.user) { router.push("/login"); return }
      fetchLeads()
    })
  }, [])

  async function fetchLeads() {
    const { data } = await supabase.from("leads").select("*").order("created_at", { ascending: false })
    setLeads(data ?? [])
    setLoading(false)
  }

  async function updateStatus(id: string, status: string) {
    await supabase.from("leads").update({ status }).eq("id", id)
    fetchLeads()
    if (selected?.id === id) setSelected({ ...selected, status })
  }

  return (
    <div className="min-h-screen bg-[#030303] text-white">
      <header className="border-b border-white/6 bg-[#0a0a0a] px-6 py-4 flex items-center gap-3">
        <button onClick={() => router.push("/dashboard")} className="text-gray-500 hover:text-white transition-colors">
          <ArrowLeft className="h-4 w-4" />
        </button>
        <span className="font-bold text-sm">Leads</span>
        <span className="ml-auto text-xs text-gray-500">{leads.length} total</span>
      </header>

      <main className="max-w-6xl mx-auto px-6 py-8">
        {loading ? (
          <div className="flex items-center justify-center py-20">
            <Loader2 className="h-6 w-6 animate-spin text-gray-600" />
          </div>
        ) : leads.length === 0 ? (
          <div className="text-center py-20">
            <Inbox className="h-10 w-10 text-gray-700 mx-auto mb-4" />
            <p className="text-gray-500">No leads yet. They'll appear here when someone fills your contact form.</p>
          </div>
        ) : (
          <div className="grid lg:grid-cols-[1fr_360px] gap-6">
            {/* Lead list */}
            <div className="space-y-2">
              {leads.map(lead => (
                <div key={lead.id}
                  onClick={() => setSelected(lead)}
                  className={`rounded-2xl border p-4 cursor-pointer transition-all ${selected?.id === lead.id ? "border-[#800000]/60 bg-[#800000]/5" : "border-white/6 bg-[#0a0a0a] hover:border-white/12"}`}
                >
                  <div className="flex items-start justify-between gap-3">
                    <div className="flex-1 min-w-0">
                      <div className="flex items-center gap-2 mb-1">
                        <p className="font-semibold text-sm text-white truncate">{lead.name || "Unknown"}</p>
                        <span className={`text-[10px] font-bold px-2 py-0.5 rounded-full border ${statusColor[lead.status] ?? statusColor.new}`}>
                          {lead.status}
                        </span>
                      </div>
                      <p className="text-xs text-gray-500 truncate">{lead.email}</p>
                      {lead.service && <p className="text-xs text-gray-600 mt-1">{lead.service}</p>}
                    </div>
                    <p className="text-[10px] text-gray-600 shrink-0">
                      {new Date(lead.created_at).toLocaleDateString()}
                    </p>
                  </div>
                </div>
              ))}
            </div>

            {/* Lead detail */}
            {selected ? (
              <div className="rounded-2xl border border-white/8 bg-[#0a0a0a] p-6 h-fit sticky top-6">
                <h3 className="font-bold text-white mb-1">{selected.name || "Unknown"}</h3>
                <a href={`mailto:${selected.email}`} className="text-xs text-[#e07070] hover:underline flex items-center gap-1 mb-4">
                  <Mail className="h-3 w-3" /> {selected.email}
                </a>

                <div className="space-y-3 mb-5">
                  {selected.company && (
                    <div>
                      <p className="text-[10px] text-gray-600 uppercase tracking-widest mb-0.5">Company</p>
                      <p className="text-sm text-gray-300">{selected.company}</p>
                    </div>
                  )}
                  {selected.service && (
                    <div>
                      <p className="text-[10px] text-gray-600 uppercase tracking-widest mb-0.5">Service</p>
                      <p className="text-sm text-gray-300">{selected.service}</p>
                    </div>
                  )}
                  {selected.message && (
                    <div>
                      <p className="text-[10px] text-gray-600 uppercase tracking-widest mb-0.5">Message</p>
                      <p className="text-sm text-gray-400 leading-relaxed">{selected.message}</p>
                    </div>
                  )}
                </div>

                <div>
                  <p className="text-[10px] text-gray-600 uppercase tracking-widest mb-1.5">Update Status</p>
                  <div className="relative">
                    <select
                      value={selected.status}
                      onChange={e => updateStatus(selected.id, e.target.value)}
                      className="w-full appearance-none rounded-xl bg-[#161616] border border-white/8 px-4 py-2.5 text-sm text-white focus:outline-none focus:border-[#800000] pr-8"
                    >
                      {STATUS_OPTIONS.map(s => <option key={s} value={s}>{s}</option>)}
                    </select>
                    <ChevronDown className="absolute right-3 top-3 h-4 w-4 text-gray-500 pointer-events-none" />
                  </div>
                </div>

                <a href={`mailto:${selected.email}`}
                  className="mt-4 flex items-center justify-center gap-2 w-full py-2.5 rounded-xl bg-[#800000] hover:bg-[#a00000] text-sm font-semibold text-white transition-colors">
                  <Mail className="h-4 w-4" /> Reply by Email
                </a>
              </div>
            ) : (
              <div className="rounded-2xl border border-white/6 bg-[#0a0a0a] p-6 flex items-center justify-center text-gray-600 text-sm">
                Select a lead to view details
              </div>
            )}
          </div>
        )}
      </main>
    </div>
  )
}
