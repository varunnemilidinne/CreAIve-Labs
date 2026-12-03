"use client"
import { use } from "react"
import { useOS } from "@/components/os/context"
import { Empty } from "@/components/os/kit"
import { EntityPage } from "@/components/os/views"

export default function OSPageRoute({ params }: { params: Promise<{ page: string }> }) {
  const { page: id } = use(params)
  const os = useOS()
  const page = os.page(id)
  if (!page) return <Empty title="This page is not part of your system" />
  return <EntityPage key={page.id} page={page} />
}
