"use client"

import PostComposer from "@/lib/post-composer"

const ACCENT = "#c47a2b"

export default function GroomingMarketing() {
  return (
    <div style={{ maxWidth: 860, margin: "0 auto", padding: "16px 12px 80px" }}>
      <PostComposer accent={ACCENT} businessType="grooming" />
    </div>
  )
}
