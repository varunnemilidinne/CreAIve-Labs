"use client"
// Shown while the pipeline is still building this business's system (nothing published yet).
import { useEffect, useState } from "react"
import { supabase } from "@/lib/supabase"
import { osApi } from "./context"
import { AnswerForm } from "./answers"
import { Card, T } from "./kit"
import type { SetupStatus } from "@/lib/os/types"

const STEPS: Record<string, string> = {
  intake: "Reading your description", normalize_identity: "Saving what you told us", lookup_trade_profile: "Looking up your trade",
  determine_gaps: "Finding what we still need to know", research: "Researching your trade", retrieve_knowledge: "Gathering what we know",
  create_blueprint: "Designing your system", validate: "Checking every screen and rule", simulate: "Test-running your daily work",
  browser_verify: "Opening every page as you", provision: "Switching it on", publish: "Publishing",
}

export default function SetupPending() {
  const [s, setS] = useState<SetupStatus | null>(null)
  const load = () => osApi("/api/os/answers").then(setS).catch(() => setS({ run: null, questions: [] }))
  useEffect(() => { load(); const t = setInterval(load, 15000); return () => clearInterval(t) }, [])
  return (
    <div style={{ maxWidth: 720, margin: "0 auto", padding: "48px 18px" }}>
      <h1 style={{ fontSize: 26, fontWeight: 800, marginBottom: 6 }}>We are building your system</h1>
      <p style={{ color: T.muted, marginTop: 0 }}>Every screen, record and rule is designed for your business, checked by code and tested before you see it.</p>
      <Card>
        {!s ? <div style={{ color: T.muted }}>Loading...</div> : !s.run ? <div style={{ color: T.muted }}>Setup has not started yet.</div> : (
          <div>
            <div style={{ fontWeight: 700 }}>{s.run.status === "requires_review" && s.questions.length ? "Waiting for your answers" : STEPS[s.run.step ?? ""] ?? "Working"}</div>
            <div style={{ color: T.faint, fontSize: 12.5, marginTop: 4 }}>Last update {new Date(s.run.updated_at).toLocaleTimeString()}</div>
            {s.run.status === "requires_review" && !s.questions.length && <div style={{ color: T.muted, marginTop: 10, fontSize: 14 }}>Our team is reviewing one detail before your system goes live.</div>}
          </div>)}
      </Card>
      {!!s?.questions?.length && <div style={{ marginTop: 16 }}><AnswerForm questions={s.questions} accent="#3b82f6" onDone={load} /></div>}
      <button onClick={async () => { await supabase.auth.signOut(); window.location.href = "/login" }}
        style={{ marginTop: 24, background: "none", border: "none", color: T.faint, cursor: "pointer" }}>Sign out</button>
    </div>
  )
}
