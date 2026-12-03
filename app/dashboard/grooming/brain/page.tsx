import BrainPage from "@/lib/brain-page"

export default function GroomingBrainPage() {
  return (
    <BrainPage
      businessType="grooming"
      accent="#c47a2b"
      retentionHref="/dashboard/grooming/retention"
      scheduleHref="/dashboard/grooming/schedule"
    />
  )
}
