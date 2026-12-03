"use client"
import { useAdmin } from "@/components/ai/hooks"
import { A, C, Card, Grid, Kpi, Loading, Pill, Table, statusTone } from "@/components/ai/ui"
import { fmt } from "@/lib/ai-admin"

export default function Knowledge() {
  const { data: d, error } = useAdmin<any>("/rag?w=30d")
  return (
    <div style={{ display: "grid", gap: 14 }}>
      <div><h1 style={{ margin: 0, fontSize: 24, fontWeight: 900 }}>Knowledge</h1>
        <p style={{ margin: "4px 0 0", color: C.muted, fontSize: 13 }}>Levels: tenant claims, customer memory, trade profiles, internal playbooks, approved configurations, expanded retrieval, then web research. Knowledge is versioned and never silently overwritten.</p></div>
      {!d ? <Loading error={error} /> : <>
        <Grid min={170}>
          <Kpi label="Document chunks" value={fmt.n(d.documents)} />
          <Kpi label="Verified claims" value={fmt.n((d.claims_by_status.VERIFIED ?? 0) + (d.claims_by_status.OWNER_CONFIRMED ?? 0))} href="/ai/claims?status=VERIFIED" />
          <Kpi label="Conflicted claims" value={fmt.n(d.claims_by_status.CONFLICTED)} tone={d.claims_by_status.CONFLICTED ? "warn" : undefined} href="/ai/claims?status=CONFLICTED" />
          <Kpi label="Trade profile versions" value={d.trade_coverage.length} />
          <Kpi label="Sources" value={fmt.n(Object.values(d.source_types).reduce((a: number, b: any) => a + b, 0))} href="/ai/sources" />
        </Grid>
        <Card title="Trade profiles">
          <Table rows={d.trade_coverage} empty="No trade profiles yet." cols={[{ key: "trade", label: "Trade", render: (r) => <A href={`/ai/claims?trade=${r.trade}`}>{r.trade}</A> },
            { key: "version", label: "Version", align: "right" }, { key: "status", label: "Status", render: (r) => <Pill tone={statusTone(r.status)}>{r.status}</Pill> },
            { key: "confidence", label: "Verified share", align: "right", render: (r) => fmt.pct(r.confidence) }]} />
        </Card>
      </>}
    </div>
  )
}
