"use client"

import { useEffect, useState } from "react"
import { supabase } from "@/lib/supabase"
import Link from "next/link"

interface SetupStatus {
  hasStoreAddress: boolean
  hasRetellPhone: boolean
  hasGoogleReviewLink: boolean
  menuItemCount: number
  staffCount: number
  tableCount: number
  inventoryCount: number
  hasTikTok: boolean
  hasInstagram: boolean
  hasFacebook: boolean
  hasGoogle: boolean
  hasTwilio: boolean
  featureReviews: boolean
  featureSms: boolean
  featureSocial: boolean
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
      background: done ? "#50c8a020" : "var(--c-raised)",
      border: `1.5px solid ${done ? "#50c8a0" : "var(--c-border)"}`,
    }}>
      {done
        ? <svg width="12" height="12" viewBox="0 0 12 12"><polyline points="2,6 5,9 10,3" stroke="#50c8a0" strokeWidth="2" fill="none" strokeLinecap="round" strokeLinejoin="round" /></svg>
        : <div style={{ width: 6, height: 6, borderRadius: "50%", background: "var(--c-border)" }} />
      }
    </div>
  )
}

export default function SetupPage() {
  const [status, setStatus] = useState<SetupStatus | null>(null)
  const [loading, setLoading] = useState(true)

  useEffect(() => {
    async function load() {
      const { data: { session } } = await supabase.auth.getSession()
      if (!session?.access_token) return
      const res = await fetch("/api/restaurant/setup-status", {
        headers: { Authorization: `Bearer ${session.access_token}` },
      })
      if (res.ok) setStatus(await res.json())
      setLoading(false)
    }
    load()
  }, [])

  if (loading) return (
    <div style={{ padding: 40, color: "var(--c-dim)", fontSize: 14 }}>Loading...</div>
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
          label: "Store Address",
          detail: status.hasStoreAddress ? "Set — shows on staff clock-ins" : "Not set — add your business address",
          done: status.hasStoreAddress,
          href: "/dashboard/restaurant/timecards",
          actionLabel: "Add address",
        },
        {
          label: "AI Phone Number (Retell)",
          detail: status.hasRetellPhone ? "Assigned — AI calling is active" : "Not assigned — contact your admin",
          done: status.hasRetellPhone,
          href: "/dashboard/restaurant/calls",
          actionLabel: "View calls",
        },
        {
          label: "Google Review Link",
          detail: status.hasGoogleReviewLink ? "Set — review requests will use this link" : "Not set — add your g.page/r/... link",
          done: status.hasGoogleReviewLink,
          href: "/dashboard/restaurant/reviews",
          actionLabel: "Add link",
        },
      ],
    },
    {
      title: "Operations",
      emoji: "",
      items: [
        {
          label: "Menu Items",
          detail: status.menuItemCount > 0 ? `${status.menuItemCount} item${status.menuItemCount === 1 ? "" : "s"} added` : "No menu items — add your dishes and prices",
          done: status.menuItemCount > 0,
          href: "/dashboard/restaurant/menu",
          actionLabel: "Build menu",
        },
        {
          label: "Staff Members",
          detail: status.staffCount > 0 ? `${status.staffCount} staff member${status.staffCount === 1 ? "" : "s"} added` : "No staff added — add your team",
          done: status.staffCount > 0,
          href: "/dashboard/restaurant/crew",
          actionLabel: "Add staff",
        },
        {
          label: "Floor Layout",
          detail: status.tableCount > 0 ? `${status.tableCount} table${status.tableCount === 1 ? "" : "s"} set up` : "No tables — set up your floor plan",
          done: status.tableCount > 0,
          href: "/dashboard/restaurant/tables",
          actionLabel: "Set up tables",
        },
        {
          label: "Inventory",
          detail: status.inventoryCount > 0 ? `${status.inventoryCount} item${status.inventoryCount === 1 ? "" : "s"} tracked` : "No inventory items — track your stock",
          done: status.inventoryCount > 0,
          href: "/dashboard/restaurant/inventory",
          actionLabel: "Add inventory",
        },
      ],
    },
    {
      title: "Social & Marketing",
      emoji: "",
      items: [
        {
          label: "TikTok",
          detail: status.hasTikTok ? "Connected" : "Not connected",
          done: status.hasTikTok,
          href: "/dashboard/restaurant/marketing",
          actionLabel: "Connect",
        },
        {
          label: "Instagram",
          detail: status.hasInstagram ? "Connected" : "Not connected",
          done: status.hasInstagram,
          href: "/dashboard/restaurant/marketing",
          actionLabel: "Connect",
        },
        {
          label: "Facebook",
          detail: status.hasFacebook ? "Connected" : "Not connected",
          done: status.hasFacebook,
          href: "/dashboard/restaurant/marketing",
          actionLabel: "Connect",
        },
        {
          label: "Google Business",
          detail: status.hasGoogle ? "Connected" : "Not connected",
          done: status.hasGoogle,
          href: "/dashboard/restaurant/marketing",
          actionLabel: "Connect",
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
          href: "/dashboard/restaurant/sms",
          actionLabel: "View SMS",
        },
        {
          label: "Auto Review Requests",
          detail: status.featureReviews ? "On — review texts sent automatically after orders" : "Off — turn on to automate review requests",
          done: status.featureReviews,
          href: "/dashboard/restaurant/reviews",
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
          href: "/dashboard/restaurant/calls",
          actionLabel: "View",
        },
        {
          label: "Business Brain",
          detail: status.featureBrain ? "Active — daily briefings enabled" : "Not active",
          done: status.featureBrain,
          href: "/dashboard/restaurant/brain",
          actionLabel: "View",
        },
        {
          label: "Social Auto-Posting",
          detail: status.featureSocial ? "Active — content posts automatically" : "Not active",
          done: status.featureSocial,
          href: "/dashboard/restaurant/marketing",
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
        <h1 style={{ fontSize: 24, fontWeight: 800, marginBottom: 4 }}>Setup Guide</h1>
        <p style={{ color: "var(--c-dim)", fontSize: 14, marginBottom: 20 }}>Complete these steps to get everything running</p>

        {/* Progress bar */}
        <div style={{ background: "var(--c-raised)", borderRadius: 99, height: 8, overflow: "hidden", marginBottom: 8 }}>
          <div style={{ height: "100%", width: `${pct}%`, background: pct === 100 ? "#50c8a0" : "#e05555", borderRadius: 99, transition: "width 0.4s ease" }} />
        </div>
        <div style={{ fontSize: 13, color: "var(--c-dim)", fontWeight: 600 }}>
          {doneCount} of {totalCount} steps complete
          {pct === 100 && <span style={{ color: "#50c8a0", marginLeft: 10 }}>All done!</span>}
        </div>
      </div>

      {sections.map(section => (
        <div key={section.title} style={{ marginBottom: 24 }}>
          <div style={{ fontSize: 12, fontWeight: 700, color: "var(--c-dim)", textTransform: "uppercase", letterSpacing: 0.8, marginBottom: 10 }}>
            {section.emoji} {section.title}
          </div>
          <div style={{ background: "var(--c-bg)", border: "1px solid var(--c-raised)", borderRadius: 14, overflow: "hidden" }}>
            {section.items.map((item, idx) => (
              <div key={item.label} style={{
                padding: "14px 18px",
                borderTop: idx > 0 ? "1px solid var(--c-raised)" : "none",
                display: "flex", alignItems: "center", gap: 14,
              }}>
                <Check done={item.done} />
                <div style={{ flex: 1, minWidth: 0 }}>
                  <div style={{ fontSize: 14, fontWeight: 600, color: item.done ? "var(--c-text)" : "var(--c-muted)", marginBottom: 2 }}>
                    {item.label}
                  </div>
                  <div style={{ fontSize: 12, color: "var(--c-dim)" }}>{item.detail}</div>
                </div>
                {!item.done && (
                  <Link href={item.href} style={{
                    background: "#800000", border: "1px solid #e05555",
                    borderRadius: 8, padding: "6px 14px",
                    color: "#e05555", fontSize: 12, fontWeight: 700,
                    textDecoration: "none", whiteSpace: "nowrap", flexShrink: 0,
                  }}>
                    {item.actionLabel} →
                  </Link>
                )}
                {item.done && (
                  <Link href={item.href} style={{
                    background: "var(--c-raised)", border: "1px solid var(--c-border)",
                    borderRadius: 8, padding: "6px 14px",
                    color: "var(--c-dim)", fontSize: 12,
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
