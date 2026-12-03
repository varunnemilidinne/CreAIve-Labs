"use client"
import { Suspense, useState } from "react"
import { useAdmin, useQueryState, qs } from "@/components/ai/hooks"
import { C, Card, Json, Loading, Pill, Table, statusTone } from "@/components/ai/ui"
import { fmt } from "@/lib/ai-admin"

function Claims() {
  const [status, setStatus] = useQueryState("status", "")
  const [trade] = useQueryState("trade", "")
  const [idParam] = useQueryState("id", "")
  const [open, setOpen] = useState<string>(idParam)
  const { data, error } = useAdmin<any[]>(`/claims${qs({ status, trade, limit: 200 })}`)
  const { data: detail } = useAdmin<any>(open ? `/claims/${open}` : null)
  return (
    <div style={{ display: "grid", gap: 14 }}>
      <div style={{ display: "flex", justifyContent: "space-between", flexWrap: "wrap", gap: 10 }}>
        <h1 style={{ margin: 0, fontSize: 24, fontWeight: 900 }}>Claims{trade ? `: ${trade}` : ""}</h1>
        <div style={{ display: "flex", gap: 6, flexWrap: "wrap" }}>{["", "VERIFIED", "OWNER_CONFIRMED", "INFERRED", "CONFLICTED", "UNKNOWN", "EXPIRED"].map((s) =>
          <button key={s} onClick={() => setStatus(s)} style={{ border: `1px solid ${status === s ? C.text : C.line}`, background: status === s ? C.text : C.card, color: status === s ? "#fff" : C.text, borderRadius: 16, padding: "4px 10px", fontSize: 12, cursor: "pointer" }}>{s || "all"}</button>)}</div>
      </div>
      {open && <Card title="Claim evidence" right={<button onClick={() => setOpen("")}>Close</button>}>{detail ? <Json value={detail} /> : <Loading />}</Card>}
      <Card title={data ? `${data.length} claims` : "Claims"}>
        {!data ? <Loading error={error} /> : <Table rows={data} empty="No claims match." cols={[
          { key: "statement", label: "Claim", render: (r) => <button onClick={() => setOpen(r.id)} style={{ all: "unset", cursor: "pointer", color: C.blue }}>{r.statement}</button> },
          { key: "predicate", label: "Predicate" }, { key: "scope", label: "Scope" },
          { key: "status", label: "Status", render: (r) => <Pill tone={statusTone(r.status)}>{r.status}</Pill> },
          { key: "confidence", label: "Confidence", align: "right" }, { key: "trade", label: "Trade" },
          { key: "last_verified", label: "Verified", render: (r) => fmt.time(r.last_verified) }]} />}
      </Card>
    </div>
  )
}

export default function Page() { return <Suspense><Claims /></Suspense> }
