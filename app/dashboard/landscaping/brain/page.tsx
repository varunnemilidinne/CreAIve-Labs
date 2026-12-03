import BrainPage from "@/lib/brain-page"

export default function LandscapingBrainPage() {
  return (
    <BrainPage
      businessType="landscaping"
      accent="#50c8a0"
      retentionHref="/dashboard/landscaping/retention"
      scheduleHref="/dashboard/landscaping/schedule"
    />
  )
}
