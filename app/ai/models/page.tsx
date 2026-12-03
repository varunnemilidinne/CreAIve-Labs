"use client"
import { Suspense, useState } from "react"
import { useAdmin, useQueryState, qs } from "@/components/ai/hooks"
import { A, C, Card, Loading, Pill, Table, WindowPicker, statusTone } from "@/components/ai/ui"
import { aiAdmin, fmt } from "@/lib/ai-admin"

function Flags() {
  const { data, error, reload } = useAdmin<any[]>("/flags")
  const [f, setF] = useState({ key: "", mode: "internal", percent: 0, tenant_ids: "", variant: "{}", description: "" })
  const [msg, setMsg] = useState("")
  async function save() {
    try {
      await aiAdmin("/flags", { method: "PUT", body: JSON.stringify({ ...f, percent: Number(f.percent),
        tenant_ids: f.tenant_ids.split(",").map((s) => s.trim()).filter(Boolean), variant: JSON.parse(f.variant || "{}") }) })
      setMsg("Saved."); reload()
    } catch (e) { setMsg(e instanceof Error ? e.message : "Failed") }
  }
  const input = { border: `1px solid ${C.line}`, borderRadius: 6, padding: "6px 8px", fontSize: 13 } as const
  return (
    <Card title="Rollout flags (canary, per-tenant, rollback)">
      {!data ? <Loading error={error} /> : <Table rows={data} empty="No flags yet." cols={[
        { key: "key", label: "Flag", render: (r) => <button style={{ all: "unset", cursor: "pointer", color: C.blue }} onClick={() => setF({ key: r.key, mode: r.mode, percent: r.percent,
          tenant_ids: (r.tenant_ids || []).join(","), variant: JSON.stringify(r.variant || {}), description: r.description || "" })}>{r.key}</button> },
        { key: "mode", label: "Mode", render: (r) => <Pill tone={r.mode === "off" ? "muted" : r.mode === "full" ? "good" : "warn"}>{r.mode}{r.mode === "percent" ? ` ${r.percent}%` : ""}</Pill> },
        { key: "variant", label: "Variant", render: (r) => <code style={{ fontSize: 11 }}>{JSON.stringify(r.variant)}</code> },
        { key: "updated_by", label: "Updated by" },
      ]} />}
      <div style={{ display: "flex", gap: 8, flexWrap: "wrap", marginTop: 12, alignItems: "center" }}>
        <input style={input} placeholder="flag key (e.g. model.tier.medium)" value={f.key} onChange={(e) => setF({ ...f, key: e.target.value })} />
        <select style={input} value={f.mode} onChange={(e) => setF({ ...f, mode: e.target.value })}>{["off", "internal", "tenants", "percent", "full"].map((m) => <option key={m}>{m}</option>)}</select>
        <input style={{ ...input, width: 70 }} type="number" min={0} max={100} value={f.percent} onChange={(e) => setF({ ...f, percent: Number(e.target.value) })} />
        <input style={input} placeholder="tenant ids, comma separated" value={f.tenant_ids} onChange={(e) => setF({ ...f, tenant_ids: e.target.value })} />
        <input style={{ ...input, minWidth: 220 }} placeholder='variant JSON e.g. {"model":"claude-sonnet-5"}' value={f.variant} onChange={(e) => setF({ ...f, variant: e.target.value })} />
        <button onClick={save}>Save flag</button><span style={{ fontSize: 12, color: C.muted }}>{msg}</span>
      </div>
      <p style={{ fontSize: 12, color: C.faint, marginBottom: 0 }}>Known flags: model.tier.small|medium|large, model.override.&lt;model&gt;, prompt.&lt;prompt_id&gt; ({"{"}"version": N{"}"}), research.enabled, cache.semantic. Roll back by setting a flag to off.</p>
    </Card>
  )
}

function Models() {
  const [w, setW] = useQueryState("w", "7d")
  const { data, error } = useAdmin<any>(`/models${qs({ w })}`)
  const [a, setA] = useState(""), [b, setB] = useState("")
  const rows = data?.models ?? []
  const pick = (id: string) => rows.find((r: any) => r.model_id === id)
  return (
    <div style={{ display: "grid", gap: 14 }}>
      <div style={{ display: "flex", justifyContent: "space-between", flexWrap: "wrap", gap: 10 }}>
        <h1 style={{ margin: 0, fontSize: 24, fontWeight: 900 }}>Models</h1><WindowPicker value={w} onChange={setW} />
      </div>
      {!data ? <Loading error={error} /> : <>
        <Card title="Model registry and live performance">
          <Table rows={rows} cols={[
            { key: "model_id", label: "Model", render: (r) => <A href={`/ai/traces${qs({ w, model: r.model_id })}`}>{r.model_id}</A> },
            { key: "provider", label: "Provider" }, { key: "tier", label: "Tier" },
            { key: "enabled", label: "Status", render: (r) => <Pill tone={r.enabled ? "good" : "muted"}>{r.enabled ? "enabled" : "off"}</Pill> },
            { key: "requests", label: "Requests", align: "right" },
            { key: "success_rate", label: "Success", align: "right", render: (r) => fmt.pct(r.success_rate) },
            { key: "p50_ms", label: "P50", align: "right", render: (r) => fmt.ms(r.p50_ms) }, { key: "p95_ms", label: "P95", align: "right", render: (r) => fmt.ms(r.p95_ms) },
            { key: "tokens", label: "Tokens", align: "right", render: (r) => fmt.n(r.tokens) },
            { key: "cost_usd", label: "Cost", align: "right", render: (r) => fmt.usd(r.cost_usd) },
            { key: "fb", label: "Fallback/esc", align: "right", render: (r) => `${r.fallbacks ?? 0}/${r.escalations ?? 0}` },
            { key: "price", label: "Price in/out per M", align: "right", render: (r) => <span>${r.input_cost} / ${r.output_cost}{!r.pricing_verified && <span title="Estimate: confirm on the provider price page" style={{ color: C.amber }}> *</span>}</span> },
          ]} />
          <p style={{ fontSize: 12, color: C.faint, margin: "8px 0 0" }}>* estimated price, not yet verified against the provider's price page. Models are never chosen because they are newest; tiers change only through flags after evals.</p>
        </Card>
        <Card title="Compare two models">
          <div style={{ display: "flex", gap: 8, marginBottom: 10 }}>
            {[[a, setA], [b, setB]].map(([v, set]: any, i) => <select key={i} value={v} onChange={(e) => set(e.target.value)}><option value="">choose model</option>{rows.map((r: any) => <option key={r.model_id}>{r.model_id}</option>)}</select>)}
          </div>
          {pick(a) && pick(b) && <Table rows={["requests", "success_rate", "p50_ms", "p95_ms", "tokens", "cost_usd", "fallbacks", "escalations"].map((k) => ({ metric: k, a: pick(a)[k], b: pick(b)[k] }))}
            cols={[{ key: "metric", label: "Metric" }, { key: "a", label: a, align: "right" }, { key: "b", label: b, align: "right" }]} />}
        </Card>
        <Card title="Prompt versions in use">
          <Table rows={data.prompts} cols={[{ key: "key", label: "Prompt" }, { key: "requests", label: "Requests", align: "right" },
            { key: "successes", label: "Success", align: "right", render: (r) => fmt.pct(r.requests ? r.successes / r.requests : null) },
            { key: "p95_ms", label: "P95", align: "right", render: (r) => fmt.ms(r.p95_ms) }, { key: "cost_usd", label: "Cost", align: "right", render: (r) => fmt.usd(r.cost_usd) }]} />
        </Card>
        <Card title="Recent eval runs" right={<A href="/ai/evals">Evals</A>}>
          <Table rows={data.evals.slice(0, 10)} cols={[{ key: "created_at", label: "When", render: (r) => fmt.time(r.created_at) },
            { key: "suite", label: "Suite", render: (r) => r.candidate?.suite }, { key: "status", label: "Gate", render: (r) => <Pill tone={statusTone(r.status)}>{r.status}</Pill> }]} />
        </Card>
        <Flags />
      </>}
    </div>
  )
}

export default function Page() { return <Suspense><Models /></Suspense> }
