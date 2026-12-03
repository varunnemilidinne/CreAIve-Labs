"use client"
// Home screen: the blueprint's widgets, computed from this business's records.
import { useEffect, useState } from "react"
import Link from "next/link"
import { useOS, osApi } from "@/components/os/context"
import type { Refs } from "@/components/os/fields"
import { Card, Empty, Grid, Kpi, PageHeader, T, money } from "@/components/os/kit"
import { RecordTitle, StatusPill } from "@/components/os/views"
import type { OSRecord, OSWidget } from "@/lib/os/types"

type W = { widget: OSWidget; value: number; records?: OSRecord[] }

export default function OSHome() {
  const os = useOS()
  const [data, setData] = useState<{ widgets: W[]; refs: Refs } | null>(null)
  useEffect(() => { osApi("/api/os/summary").then(setData).catch(() => setData({ widgets: [], refs: {} })) }, [])
  const now = new Date().toLocaleDateString("en-US", { weekday: "long", month: "long", day: "numeric", timeZone: os.bp.timezone })
  const kpis = data?.widgets.filter((w) => w.widget.type === "count" || w.widget.type === "sum" || w.widget.type === "today") ?? []
  const lists = data?.widgets.filter((w) => w.widget.type !== "count" && w.widget.type !== "sum") ?? []
  const pageHref = (entity: string) => { const p = os.pageFor(entity); return p ? `/dashboard/os/p/${p.id}` : undefined }

  return (
    <div>
      <PageHeader title="Today" sub={`${now}${os.bp.brand.tagline ? ` · ${os.bp.brand.tagline}` : ""}`} />
      {!data ? <div style={{ color: T.muted }}>Loading...</div> : (
        <>
          <Grid min={210}>
            {kpis.map((w, i) => <Kpi key={i} accent={os.accent} label={w.widget.label} why={w.widget.why} href={pageHref(w.widget.entity)}
              value={w.widget.type === "sum" && os.entity(w.widget.entity).fields.find((f) => f.key === w.widget.field)?.type === "money" ? money(w.value) : w.value} />)}
          </Grid>
          <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit,minmax(min(100%,420px),1fr))", gap: 14, marginTop: 16 }}>
            {lists.map((w, i) => {
              const e = os.entity(w.widget.entity)
              const href = pageHref(e.id)
              return (
                <Card key={i} title={w.widget.label} right={href && <Link href={href} style={{ color: os.accent, fontSize: 13, textDecoration: "none" }}>View all</Link>}>
                  {w.records?.length ? w.records.map((r) => (
                    <Link key={r.id} href={`/dashboard/os/r/${r.id}`} style={{ display: "flex", justifyContent: "space-between", gap: 10, padding: "11px 0",
                      borderTop: `1px solid ${T.line}`, color: T.text, textDecoration: "none" }}>
                      <span style={{ fontWeight: 600 }}><RecordTitle entity={e} r={r} refs={data.refs} /></span>
                      <span style={{ display: "flex", gap: 8, alignItems: "center" }}>
                        {r.flags?.map((f) => <span key={f.field} style={{ color: T.red, fontSize: 12.5, fontWeight: 700 }}>{f.label} {f.value}</span>)}
                        <StatusPill entity={e} status={r.status} />
                      </span>
                    </Link>
                  )) : <Empty title={w.widget.type === "alerts" ? "Nothing out of range" : w.widget.type === "today" ? `No ${e.plural.toLowerCase()} today` : `No ${e.plural.toLowerCase()} yet`}
                    hint={w.widget.why} />}
                </Card>
              )
            })}
          </div>
        </>
      )}
    </div>
  )
}
