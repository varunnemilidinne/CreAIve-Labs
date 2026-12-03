import BrainPage from "@/lib/brain-page"

export default function ContractorBrainPage() {
  return (
    <BrainPage
      businessType="contractor"
      accent="#4a9edd"
      retentionHref="/dashboard/contractor/retention"
      scheduleHref="/dashboard/contractor/jobs"
    />
  )
}
