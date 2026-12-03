"use client"
import { Suspense } from "react"
import { useAdmin, useQueryState, qs } from "@/components/ai/hooks"
import { C, Card, Loading, Pill, Table } from "@/components/ai/ui"
import { fmt } from "@/lib/ai-admin"

function Sources() {
  const [type, setType] = useQueryState("type", "")
  const { data, error } = useAdmin<any[]>(`/sources${qs({ source_type: type, limit: 300 })}`)
  return (
    <div style={{ display: "grid", gap: 14 }}>
      <div style={{ display: "flex", justifyContent: "space-between", flexWrap: "wrap", gap: 10 }}>
        <div><h1 style={{ margin: 0, fontSize: 24, fontWeight: 900 }}>Sources</h1>
          <p style={{ margin: "4px 0 0", color: C.muted, fontSize: 13 }}>Raw content is kept in private storage with a content hash, so every claim can be re-verified and audited.</p></div>
        <select value={type} onChange={(e) => setType(e.target.value)}>{["", "OWNER", "OFFICIAL_BUSINESS", "GOVERNMENT", "REGULATOR", "TRADE_ASSOCIATION", "COMPETITOR", "DIRECTORY", "DOCUMENT", "BLOG", "INTERNAL", "OTHER"].map((t) => <option key={t} value={t}>{t || "all types"}</option>)}</select>
      </div>
      <Card>{!data ? <Loading error={error} /> : <Table rows={data} empty="No sources." cols={[
        { key: "title", label: "Source", render: (r) => r.url ? <a href={r.url} target="_blank" rel="noreferrer">{r.title || r.url}</a> : r.title },
        { key: "source_type", label: "Type", render: (r) => <Pill tone="info">{r.source_type}</Pill> }, { key: "trade", label: "Trade" },
        { key: "retrieved_at", label: "Retrieved", render: (r) => fmt.time(r.retrieved_at) }, { key: "content_hash", label: "Hash", render: (r) => <code style={{ fontSize: 11 }}>{r.content_hash.slice(0, 12)}</code> }]} />}
      </Card>
    </div>
  )
}

export default function Page() { return <Suspense><Sources /></Suspense> }
