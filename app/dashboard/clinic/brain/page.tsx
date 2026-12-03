import BrainPage from "@/lib/brain-page"

export default function ClinicBrainPage() {
  return (
    <BrainPage
      businessType="clinic"
      accent="#0ea5e9"
      retentionHref="/dashboard/clinic/retention"
      scheduleHref="/dashboard/clinic/staff"
    />
  )
}
