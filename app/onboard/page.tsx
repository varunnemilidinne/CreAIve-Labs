"use client"
import { useIosApp } from "@/lib/native"

import { useState, useRef, useEffect } from "react"
import { useRouter } from "next/navigation"
import { supabase } from "@/lib/supabase"

type AgentStatus = "pending" | "running" | "done" | "error"

interface AgentState {
  id: string
  label: string
  icon: string
  status: AgentStatus
  output?: string
}

const INITIAL_AGENTS: AgentState[] = [
  { id: "research",     icon: "", label: "Research Agent",           status: "pending" },
  { id: "strategy",     icon: "", label: "Strategy Agent",           status: "pending" },
  { id: "prompt",       icon: "",  label: "Prompt Writer Agent",      status: "pending" },
  { id: "builder",      icon: "", label: "Builder Agent",            status: "pending" },
  { id: "designer",     icon: "", label: "Dashboard Designer Agent", status: "pending" },
  { id: "provisioner",  icon: "",  label: "Provisioner Agent",       status: "pending" },
  { id: "verifier",     icon: "", label: "Verifier Agent",           status: "pending" },
]

interface Result {
  business: { name: string; type: string; services: string[]; tagline: string }
  credentials: { email: string; password: string }
  dashboard: string
}

// Both pages lead to business sign-up, which the iOS app must not offer (App Store rule 3.1.1).
export default function OnboardPage() {
  const ios = useIosApp()
  useEffect(() => { if (ios) window.location.replace("/login") }, [ios])
  if (ios) return null
  return <OnboardContent />
}

function OnboardContent() {
  const router = useRouter()
  const [step, setStep] = useState<"describe" | "email" | "building" | "done">("describe")
  const [description, setDescription] = useState("")
  const [email, setEmail] = useState("")
  const [agents, setAgents] = useState<AgentState[]>(INITIAL_AGENTS)
  const [result, setResult] = useState<Result | null>(null)
  const [error, setError] = useState("")
  const [copied, setCopied] = useState<string | null>(null)
  const readerRef = useRef<ReadableStreamDefaultReader | null>(null)

  function updateAgent(id: string, patch: Partial<AgentState>) {
    setAgents(prev => prev.map(a => a.id === id ? { ...a, ...patch } : a))
  }

  async function startPipeline() {
    if (!email.includes("@")) { setError("Enter a valid email"); return }
    setError("")
    setStep("building")
    setAgents(INITIAL_AGENTS)

    try {
      const res = await fetch("/api/pipeline", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ description, email }),
      })

      if (!res.body) throw new Error("No stream")
      const reader = res.body.getReader()
      readerRef.current = reader
      const decoder = new TextDecoder()
      let buffer = ""
      let doneReceived = false

      while (true) {
        const { done, value } = await reader.read()
        if (done) break
        buffer += decoder.decode(value, { stream: true })
        const lines = buffer.split("\n\n")
        buffer = lines.pop() ?? ""

        for (const line of lines) {
          const dataLine = line.split("\n").find(l => l.startsWith("data:"))
          if (!dataLine) continue
          try {
            const event = JSON.parse(dataLine.replace("data:", "").trim())

            if (event.agentId === "__done__") {
              doneReceived = true
              setResult(event.payload)
              setStep("done")
              // Auto-login so user lands directly in their dashboard
              await supabase.auth.signInWithPassword({
                email: event.payload.credentials.email,
                password: event.payload.credentials.password,
              })
              // Brief pause so user can see the success screen and copy credentials
              setTimeout(() => router.push(event.payload.dashboard ?? "/dashboard/universal"), 4000)
            } else if (event.agentId === "__exists__") {
              doneReceived = true
              router.push("/login?existing=1")
            } else if (event.agentId === "__error__") {
              doneReceived = true
              setError(event.label)
              setStep("email")
            } else {
              updateAgent(event.agentId, {
                status: event.status,
                label: event.label,
                output: event.output,
              })
            }
          } catch { /* skip malformed */ }
        }
      }
      // Only treat stream close as an error if pipeline didn't complete normally
      if (!doneReceived) {
        setAgents(prev => {
          const hasRunning = prev.some(a => a.status === "running")
          if (hasRunning) return prev.map(a => a.status === "running" ? { ...a, status: "error" as AgentStatus, label: "Connection lost — please try again" } : a)
          return prev
        })
        setError("The pipeline was interrupted. Please try again.")
        setStep("email")
      }
    } catch (err: any) {
      setError(err.message)
      setStep("email")
    }
  }

  function copy(text: string, key: string) {
    navigator.clipboard.writeText(text)
    setCopied(key)
    setTimeout(() => setCopied(null), 2000)
  }

  const runningAgent = agents.find(a => a.status === "running")
  const doneCount = agents.filter(a => a.status === "done").length

  return (
    <div style={{ minHeight: "100vh", background: "#030303", color: "#fff", fontFamily: "system-ui, sans-serif", display: "flex", flexDirection: "column", alignItems: "center", justifyContent: "center", padding: "24px 16px", paddingTop: "calc(env(safe-area-inset-top) + 24px)", paddingBottom: "calc(env(safe-area-inset-bottom) + 24px)" }}>

      {/* Logo */}
      <div style={{ display: "flex", alignItems: "center", gap: 8, marginBottom: 36 }}>
        <svg width="30" height="30" viewBox="0 0 52 52" fill="none">
          <rect width="52" height="52" rx="14" fill="#111"/>
          <path d="M34 17a12 12 0 1 0 0 18" stroke="#cc2020" strokeWidth="2.8" strokeLinecap="round"/>
          <circle cx="34" cy="26" r="4" fill="#cc2020"/>
        </svg>
        <span style={{ fontWeight: 800, fontSize: 17 }}>cre<span style={{ color: "#e05555" }}>AI</span>ve Labs</span>
      </div>

      <div style={{ width: "100%", maxWidth: 500 }}>

        {/*  DESCRIBE  */}
        {step === "describe" && (
          <div>
            <h1 style={{ fontSize: 24, fontWeight: 900, marginBottom: 8, textAlign: "center", lineHeight: 1.2 }}>
              Describe your business
            </h1>
            <p style={{ color: "#555", fontSize: 14, textAlign: "center", marginBottom: 28, lineHeight: 1.7 }}>
              Our AI agents will research your industry, write a custom phone receptionist, and build your entire platform — in minutes.
            </p>
            <textarea
              value={description}
              onChange={e => setDescription(e.target.value)}
              placeholder={`Example: "We're a dog grooming salon in Austin, TX. We offer baths, haircuts, nail trims, and teeth cleaning. Open Mon–Sat 8am–6pm. We mostly get bookings by phone..."`}
              rows={6}
              style={{ width: "100%", background: "#0a0a0a", border: "1px solid #1a1a1a", borderRadius: 14, padding: "16px", color: "#fff", fontSize: 14, outline: "none", resize: "none", lineHeight: 1.7, boxSizing: "border-box" }}
              onFocus={e => (e.target.style.borderColor = "#cc2020")}
              onBlur={e => (e.target.style.borderColor = "#1a1a1a")}
            />
            {error && <p style={{ color: "#e05555", fontSize: 12, marginTop: 8 }}>{error}</p>}
            <button
              onClick={() => {
                if (description.trim().length < 15) { setError("Tell us a bit more"); return }
                setError(""); setStep("email")
              }}
              style={{ width: "100%", marginTop: 14, background: "#cc2020", border: "none", borderRadius: 12, padding: "15px", color: "#fff", fontSize: 15, fontWeight: 700, cursor: "pointer" }}>
              Continue →
            </button>
            <button onClick={() => router.push("/login")}
              style={{ width: "100%", marginTop: 10, background: "none", border: "none", color: "#444", fontSize: 13, cursor: "pointer" }}>
              Already have an account? Sign in
            </button>
          </div>
        )}

        {/*  EMAIL  */}
        {step === "email" && (
          <div>
            <h1 style={{ fontSize: 22, fontWeight: 900, marginBottom: 8, textAlign: "center" }}>Where should we send your login?</h1>
            <p style={{ color: "#555", fontSize: 14, textAlign: "center", marginBottom: 28 }}>
              7 AI agents will build your platform. Takes about 30 seconds.
            </p>

            {/* Preview of agents */}
            <div style={{ background: "#080808", border: "1px solid #111", borderRadius: 14, padding: "16px", marginBottom: 20 }}>
              {INITIAL_AGENTS.map((a, i) => (
                <div key={a.id} style={{ display: "flex", alignItems: "center", gap: 10, padding: "6px 0", borderBottom: i < INITIAL_AGENTS.length - 1 ? "1px solid #111" : "none" }}>
                  <span style={{ fontSize: 16 }}>{a.icon}</span>
                  <span style={{ fontSize: 13, color: "#555" }}>{a.id.charAt(0).toUpperCase() + a.id.slice(1)} Agent</span>
                  <span style={{ marginLeft: "auto", fontSize: 11, color: "#333", fontWeight: 600, background: "#111", padding: "2px 8px", borderRadius: 20 }}>READY</span>
                </div>
              ))}
            </div>

            <input
              type="email"
              value={email}
              onChange={e => setEmail(e.target.value)}
              placeholder="you@yourbusiness.com"
              style={{ width: "100%", background: "#0a0a0a", border: "1px solid #1a1a1a", borderRadius: 12, padding: "14px 16px", color: "#fff", fontSize: 14, outline: "none", boxSizing: "border-box", marginBottom: 12 }}
              onFocus={e => (e.target.style.borderColor = "#cc2020")}
              onBlur={e => (e.target.style.borderColor = "#1a1a1a")}
              onKeyDown={e => e.key === "Enter" && startPipeline()}
            />
            {error && <p style={{ color: "#e05555", fontSize: 12, marginBottom: 12 }}>{error}</p>}
            <button onClick={startPipeline}
              style={{ width: "100%", background: "#cc2020", border: "none", borderRadius: 12, padding: "15px", color: "#fff", fontSize: 15, fontWeight: 700, cursor: "pointer" }}>
              Launch 7 AI Agents →
            </button>
            <button onClick={() => setStep("describe")}
              style={{ width: "100%", marginTop: 10, background: "none", border: "none", color: "#444", fontSize: 13, cursor: "pointer" }}>
              ← Back
            </button>
          </div>
        )}

        {/*  BUILDING — LIVE AGENT MONITOR  */}
        {step === "building" && (
          <div>
            <div style={{ textAlign: "center", marginBottom: 28 }}>
              <h2 style={{ fontSize: 20, fontWeight: 900, marginBottom: 6 }}>Agents are building your platform</h2>
              <p style={{ color: "#555", fontSize: 13 }}>
                {runningAgent ? runningAgent.label : "Starting up..."}
              </p>
              {/* Progress bar */}
              <div style={{ background: "#111", borderRadius: 99, height: 4, marginTop: 14, overflow: "hidden" }}>
                <div style={{ height: "100%", width: `${(doneCount / 7) * 100}%`, background: "#cc2020", borderRadius: 99, transition: "width 0.5s ease" }} />
              </div>
              <div style={{ fontSize: 12, color: "#444", marginTop: 6 }}>{doneCount} of 7 agents complete</div>
            </div>

            {/* Agent cards */}
            <div style={{ display: "flex", flexDirection: "column", gap: 8 }}>
              {agents.map(agent => (
                <div key={agent.id} style={{
                  background: "#0a0a0a",
                  border: `1px solid ${agent.status === "done" ? "#50c8a020" : agent.status === "running" ? "#cc202033" : agent.status === "error" ? "#e0555540" : "#111"}`,
                  borderRadius: 12, padding: "14px 16px",
                  display: "flex", alignItems: "center", gap: 12,
                  transition: "border-color 0.3s",
                }}>
                  {/* Status dot */}
                  <div style={{ width: 32, height: 32, borderRadius: 10, flexShrink: 0, display: "flex", alignItems: "center", justifyContent: "center", fontSize: 16,
                    background: agent.status === "done" ? "#50c8a015" : agent.status === "running" ? "#cc202015" : "#111",
                  }}>
                    {agent.status === "done"    ? "" :
                     agent.status === "error"   ? "×" :
                     agent.status === "running" ? <span style={{ display: "inline-block", animation: "spin 0.8s linear infinite" }}></span> :
                     agent.icon}
                  </div>
                  <div style={{ flex: 1, minWidth: 0 }}>
                    <div style={{ fontSize: 13, fontWeight: 600, color: agent.status === "pending" ? "#444" : "#fff", marginBottom: 2 }}>
                      {agent.icon} {agent.id.charAt(0).toUpperCase() + agent.id.slice(1)} Agent
                    </div>
                    <div style={{ fontSize: 11, color: agent.status === "done" ? "#50c8a0" : agent.status === "error" ? "#e05555" : agent.status === "running" ? "#cc4444" : "#333", overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>
                      {agent.label}
                    </div>
                  </div>
                  <div style={{ fontSize: 11, fontWeight: 700, padding: "3px 9px", borderRadius: 20, flexShrink: 0,
                    background: agent.status === "done" ? "#50c8a015" : agent.status === "running" ? "#cc202015" : "#111",
                    color: agent.status === "done" ? "#50c8a0" : agent.status === "running" ? "#cc4444" : "#333",
                    border: `1px solid ${agent.status === "done" ? "#50c8a030" : agent.status === "running" ? "#cc202030" : "#1a1a1a"}`,
                  }}>
                    {agent.status.toUpperCase()}
                  </div>
                </div>
              ))}
            </div>
            <style>{`@keyframes spin { to { transform: rotate(360deg) } }`}</style>
          </div>
        )}

        {/*  DONE  */}
        {step === "done" && result && (
          <div>
            <div style={{ textAlign: "center", marginBottom: 24 }}>
              <div style={{ fontSize: 44, marginBottom: 12 }}></div>
              <h1 style={{ fontSize: 22, fontWeight: 900, marginBottom: 8 }}>Your AI platform is live!</h1>
              <p style={{ color: "#555", fontSize: 14, lineHeight: 1.7 }}>{result.business.tagline}</p>
            </div>

            {/* Agents summary */}
            <div style={{ display: "flex", gap: 6, flexWrap: "wrap", justifyContent: "center", marginBottom: 20 }}>
              {INITIAL_AGENTS.map(a => (
                <div key={a.id} style={{ background: "#50c8a015", border: "1px solid #50c8a030", borderRadius: 20, padding: "3px 10px", fontSize: 11, color: "#50c8a0", fontWeight: 700 }}>
                  {a.icon} {a.id}
                </div>
              ))}
            </div>

            {/* Credentials */}
            <div style={{ background: "#0a0a0a", border: "1px solid #1a1a1a", borderRadius: 14, padding: "18px", marginBottom: 14 }}>
              <div style={{ fontSize: 11, color: "#444", fontWeight: 700, textTransform: "uppercase", letterSpacing: 0.6, marginBottom: 14 }}>Your Login Credentials</div>
              {[
                { label: "Email", value: result.credentials.email, key: "email" },
                { label: "Password", value: result.credentials.password, key: "pw" },
              ].map(row => (
                <div key={row.key} style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: 12 }}>
                  <div>
                    <div style={{ fontSize: 11, color: "#444", marginBottom: 2 }}>{row.label}</div>
                    <div style={{ fontSize: 14, fontWeight: 700, fontFamily: "monospace", color: "#fff" }}>{row.value}</div>
                  </div>
                  <button onClick={() => copy(row.value, row.key)}
                    style={{ background: copied === row.key ? "#50c8a020" : "#111", border: `1px solid ${copied === row.key ? "#50c8a040" : "#222"}`, borderRadius: 8, padding: "6px 12px", color: copied === row.key ? "#50c8a0" : "#666", fontSize: 11, cursor: "pointer", fontWeight: 700 }}>
                    {copied === row.key ? "Copied!" : "Copy"}
                  </button>
                </div>
              ))}
            </div>

            <button onClick={() => router.push(result?.dashboard ?? "/dashboard/universal")}
              style={{ width: "100%", background: "#cc2020", border: "none", borderRadius: 12, padding: "15px", color: "#fff", fontSize: 15, fontWeight: 700, cursor: "pointer" }}>
              Open My Dashboard →
            </button>
            <p style={{ textAlign: "center", color: "#333", fontSize: 12, marginTop: 10 }}>Copy your password — redirecting automatically in 4 seconds</p>
          </div>
        )}

      </div>
    </div>
  )
}
