"use client"

import { useEffect, useState } from "react"
import { supabase } from "@/lib/supabase"
import Link from "next/link"

const BLUE = "#0ea5e9"

interface SetupStatus {
  hasStoreAddress: boolean
  retellPhone: string | null
  hasRetellPhone: boolean
  hasGoogleReviewLink: boolean
  staffCount: number
  appointmentCount: number
  inventoryCount: number
  medicationCount: number
  vaccinationCount: number
  hasTwilio: boolean
  featureReviews: boolean
  featureSms: boolean
  featureAiCalls: boolean
  featureBrain: boolean
}

interface CheckItem {
  label: string
  detail: string
  done: boolean
  href: string
  actionLabel: string
}

interface Section {
  title: string
  emoji: string
  items: CheckItem[]
}

function Check({ done }: { done: boolean }) {
  return (
    <div style={{
      width: 22, height: 22, borderRadius: "50%", flexShrink: 0,
      display: "flex", alignItems: "center", justifyContent: "center",
      background: done ? BLUE + "20" : "#111",
      border: `1.5px solid ${done ? BLUE : "#222"}`,
    }}>
      {done
        ? <svg width="12" height="12" viewBox="0 0 12 12"><polyline points="2,6 5,9 10,3" stroke={BLUE} strokeWidth="2" fill="none" strokeLinecap="round" strokeLinejoin="round" /></svg>
        : <div style={{ width: 6, height: 6, borderRadius: "50%", background: "#333" }} />
      }
    </div>
  )
}

export default function ClinicSetupPage() {
  const [status, setStatus] = useState<SetupStatus | null>(null)
  const [loading, setLoading] = useState(true)

  useEffect(() => {
    async function load() {
      const { data: { session } } = await supabase.auth.getSession()
      if (!session?.access_token) return
      const res = await fetch("/api/clinic/setup-status", {
        headers: { Authorization: `Bearer ${session.access_token}` },
      })
      if (res.ok) setStatus(await res.json())
      setLoading(false)
    }
    load()
  }, [])

  if (loading) return (
    <div style={{ padding: 40, color: "#555", fontSize: 14 }}>Loading...</div>
  )

  if (!status) return (
    <div style={{ padding: 40, color: "#e05555", fontSize: 14 }}>Could not load setup status.</div>
  )

  const sections: Section[] = [
    {
      title: "Business Info",
      emoji: "",
      items: [
        {
          label: "Clinic Address",
          detail: status.hasStoreAddress ? "Set — shows on staff clock-ins" : "Not set — add your clinic address",
          done: status.hasStoreAddress,
          href: "/dashboard/clinic/timecards",
          actionLabel: "Add address",
        },
        {
          label: "AI Phone Number (Retell)",
          detail: status.retellPhone ? `${status.retellPhone} — AI is answering calls` : "Not assigned — contact your admin to assign a number",
          done: status.hasRetellPhone,
          href: "/dashboard/clinic/calls",
          actionLabel: "Contact admin",
        },
        {
          label: "Google Review Link",
          detail: status.hasGoogleReviewLink ? "Set — review requests will use this link" : "Not set — add your g.page/r/... link",
          done: status.hasGoogleReviewLink,
          href: "/dashboard/clinic/reviews",
          actionLabel: "Add link",
        },
      ],
    },
    {
      title: "Operations",
      emoji: "",
      items: [
        {
          label: "Staff Members",
          detail: status.staffCount > 0 ? `${status.staffCount} staff member${status.staffCount === 1 ? "" : "s"} added` : "No staff added — add your clinic team",
          done: status.staffCount > 0,
          href: "/dashboard/clinic/staff",
          actionLabel: "Add staff",
        },
        {
          label: "Appointments",
          detail: status.appointmentCount > 0 ? `${status.appointmentCount} appointment${status.appointmentCount === 1 ? "" : "s"} on record` : "No appointments yet — they appear after booking",
          done: status.appointmentCount > 0,
          href: "/dashboard/clinic/appointments",
          actionLabel: "View appointments",
        },
        {
          label: "Inventory",
          detail: status.inventoryCount > 0 ? `${status.inventoryCount} item${status.inventoryCount === 1 ? "" : "s"} tracked` : "No inventory items — track your supplies",
          done: status.inventoryCount > 0,
          href: "/dashboard/clinic/inventory",
          actionLabel: "Add inventory",
        },
        {
          label: "Medications",
          detail: status.medicationCount > 0 ? `${status.medicationCount} medication${status.medicationCount === 1 ? "" : "s"} added` : "No medications — add your clinic formulary",
          done: status.medicationCount > 0,
          href: "/dashboard/clinic/medications",
          actionLabel: "Add medications",
        },
        {
          label: "Vaccinations",
          detail: status.vaccinationCount > 0 ? `${status.vaccinationCount} vaccination record${status.vaccinationCount === 1 ? "" : "s"}` : "No vaccination records yet",
          done: status.vaccinationCount > 0,
          href: "/dashboard/clinic/vaccinations",
          actionLabel: "View vaccinations",
        },
      ],
    },
    {
      title: "Messaging & SMS",
      emoji: "",
      items: [
        {
          label: "SMS / Twilio",
          detail: status.hasTwilio ? "Configured — SMS campaigns are ready" : "Not configured — contact your admin",
          done: status.hasTwilio,
          href: "/dashboard/clinic/sms",
          actionLabel: "View SMS",
        },
        {
          label: "Auto Review Requests",
          detail: status.featureReviews ? "On — review texts sent automatically after visits" : "Off — turn on to automate review requests",
          done: status.featureReviews,
          href: "/dashboard/clinic/reviews",
          actionLabel: "Turn on",
        },
      ],
    },
    {
      title: "AI Features",
      emoji: "",
      items: [
        {
          label: "AI Phone Calls",
          detail: status.featureAiCalls ? "Active — AI is answering calls" : "Not active",
          done: status.featureAiCalls,
          href: "/dashboard/clinic/calls",
          actionLabel: "View",
        },
        {
          label: "Business Brain",
          detail: status.featureBrain ? "Active — daily briefings enabled" : "Not active",
          done: status.featureBrain,
          href: "/dashboard/clinic/brain",
          actionLabel: "View",
        },
      ],
    },
  ]

  const allItems = sections.flatMap(s => s.items)
  const doneCount = allItems.filter(i => i.done).length
  const totalCount = allItems.length
  const pct = Math.round((doneCount / totalCount) * 100)

  return (
    <div style={{ padding: "28px 28px", maxWidth: 760, margin: "0 auto" }}>
      <div style={{ marginBottom: 28 }}>
        <h1 style={{ fontSize: 24, fontWeight: 800, marginBottom: 4, color: "#fff" }}>Setup Guide</h1>
        <p style={{ color: "#555", fontSize: 14, marginBottom: 20 }}>Complete these steps to get your clinic running</p>

        <div style={{ background: "#111", borderRadius: 99, height: 8, overflow: "hidden", marginBottom: 8 }}>
          <div style={{ height: "100%", width: `${pct}%`, background: pct === 100 ? BLUE : "#e05555", borderRadius: 99, transition: "width 0.4s ease" }} />
        </div>
        <div style={{ fontSize: 13, color: "#555", fontWeight: 600 }}>
          {doneCount} of {totalCount} steps complete
          {pct === 100 && <span style={{ color: BLUE, marginLeft: 10 }}>All done!</span>}
        </div>
      </div>

      {sections.map(section => (
        <div key={section.title} style={{ marginBottom: 24 }}>
          <div style={{ fontSize: 12, fontWeight: 700, color: "#444", textTransform: "uppercase", letterSpacing: 0.8, marginBottom: 10 }}>
            {section.emoji} {section.title}
          </div>
          <div style={{ background: "#0a0a0a", border: "1px solid #111", borderRadius: 14, overflow: "hidden" }}>
            {section.items.map((item, idx) => (
              <div key={item.label} style={{
                padding: "14px 18px",
                borderTop: idx > 0 ? "1px solid #111" : "none",
                display: "flex", alignItems: "center", gap: 14,
              }}>
                <Check done={item.done} />
                <div style={{ flex: 1, minWidth: 0 }}>
                  <div style={{ fontSize: 14, fontWeight: 600, color: item.done ? "#fff" : "#888", marginBottom: 2 }}>
                    {item.label}
                  </div>
                  <div style={{ fontSize: 12, color: "#555" }}>{item.detail}</div>
                </div>
                {!item.done && (
                  <Link href={item.href} style={{
                    background: "#1a0000", border: "1px solid #e05555",
                    borderRadius: 8, padding: "6px 14px",
                    color: "#e05555", fontSize: 12, fontWeight: 700,
                    textDecoration: "none", whiteSpace: "nowrap", flexShrink: 0,
                  }}>
                    {item.actionLabel} →
                  </Link>
                )}
                {item.done && (
                  <Link href={item.href} style={{
                    background: "#111", border: "1px solid #1a1a1a",
                    borderRadius: 8, padding: "6px 14px",
                    color: "#555", fontSize: 12,
                    textDecoration: "none", whiteSpace: "nowrap", flexShrink: 0,
                  }}>
                    View
                  </Link>
                )}
              </div>
            ))}
          </div>
        </div>
      ))}
    </div>
  )
}
