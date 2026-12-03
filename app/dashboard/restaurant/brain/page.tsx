import BrainPage from "@/lib/brain-page"

export default function RestaurantBrainPage() {
  return (
    <BrainPage
      businessType="restaurant"
      accent="#e07030"
      retentionHref="/dashboard/restaurant/retention"
      scheduleHref="/dashboard/restaurant/reservations"
    />
  )
}
