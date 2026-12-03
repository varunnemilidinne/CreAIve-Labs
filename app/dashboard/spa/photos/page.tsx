"use client"

import PostComposer from "@/lib/post-composer"

const ACCENT = "#9b6dca"

export default function SpaPhotos() {
  return (
    <div style={{ maxWidth: 860, margin: "0 auto", padding: "16px 12px 80px" }}>
      <PostComposer accent={ACCENT} businessType="spa" />
    </div>
  )
}
