"use client"
// Owner answers to open setup questions; the pipeline re-plans with them.
import { useState } from "react"
import { osApi } from "./context"
import { Button, Card, T, inputStyle } from "./kit"

export function AnswerForm({ questions, accent, onDone }: { questions: { field: string; reason: string }[]; accent: string; onDone: () => void }) {
  const [answers, setAnswers] = useState<Record<string, string>>({})
  const [state, setState] = useState<"idle" | "saving" | "done" | "error">("idle")
  const [msg, setMsg] = useState("")
  async function submit() {
    setState("saving")
    try {
      await osApi("/api/os/answers", { method: "POST", body: JSON.stringify({ answers }) })
      setState("done"); setMsg("Thanks. Your system is being updated with your answers."); onDone()
    } catch (e) { setState("error"); setMsg(e instanceof Error ? e.message : "Could not send") }
  }
  return (
    <Card title="Questions only you can answer">
      {questions.map((q) => (
        <div key={q.field} style={{ marginBottom: 16 }}>
          <label style={{ display: "block", fontWeight: 700, fontSize: 14, marginBottom: 4 }}>{q.field.replace(/_/g, " ")}</label>
          <div style={{ color: T.muted, fontSize: 13, marginBottom: 8 }}>{q.reason}</div>
          <textarea aria-label={q.field} rows={2} value={answers[q.field] ?? ""} onChange={(e) => setAnswers((a) => ({ ...a, [q.field]: e.target.value }))} style={inputStyle} />
        </div>
      ))}
      <Button accent={accent} disabled={state === "saving" || !Object.values(answers).some((v) => v.trim())} onClick={submit}>
        {state === "saving" ? "Updating your system (about 2 minutes)..." : "Send answers"}</Button>
      {msg && <div style={{ marginTop: 10, fontSize: 13, color: state === "error" ? T.red : T.green }}>{msg}</div>}
    </Card>
  )
}
