import { createClient } from "@supabase/supabase-js"
import { notFound } from "next/navigation"
import EstimateClient from "./EstimateClient"

const supabase = createClient(
  process.env.NEXT_PUBLIC_SUPABASE_URL || "https://placeholder.supabase.co",
  process.env.SUPABASE_SERVICE_ROLE_KEY || "placeholder-key"
)

export default async function EstimatePage({ params }: { params: Promise<{ token: string }> }) {
  const { token } = await params
  const { data: quote } = await supabase
    .from("contractor_quotes")
    .select("*")
    .eq("token", token)
    .single()

  if (!quote) notFound()

  return <EstimateClient quote={quote} />
}
