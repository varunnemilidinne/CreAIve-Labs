"use client"
// The four page views any blueprint can use: table, board, calendar, log.
import { useCallback, useEffect, useMemo, useState } from "react"
import Link from "next/link"
import { useRouter } from "next/navigation"
import { ChevronLeft, ChevronRight, Plus, Search } from "lucide-react"
import type { OSEntity, OSField, OSPage, OSRecord } from "@/lib/os/types"
import { osApi, useOS } from "./context"
import { FieldValue, type Refs } from "./fields"
import { Drawer, RecordForm } from "./record-form"
import { Button, Card, Empty, PageHeader, Pill, T, inputStyle } from "./kit"

const ymd = (d: Date) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`

export function columnsFor(entity: OSEntity, page?: OSPage): OSField[] {
  const keys = page?.columns?.length ? page.columns : entity.fields.filter((f) => f.in_list !== false).map((f) => f.key)
  const byKey = new Map(entity.fields.map((f) => [f.key, f]))
  return keys.map((k) => byKey.get(k)!).filter(Boolean).slice(0, 7)
}

export function StatusPill({ entity, status }: { entity: OSEntity; status: string | null }) {
  const s = entity.statuses?.find((x) => x.id === status)
  return s ? <Pill tone={s.tone ?? "neutral"}>{s.label}</Pill> : null
}

export function RecordTitle({ entity, r, refs }: { entity: OSEntity; r: OSRecord; refs: Refs }) {
  const f = entity.fields.find((x) => x.key === entity.title_field)!
  return <FieldValue f={f} v={r.data[entity.title_field]} refs={refs} link={false} />
}

export function EntityPage({ page }: { page: OSPage }) {
  const os = useOS()
  const router = useRouter()
  const entity = os.entity(page.entity)
  const [records, setRecords] = useState<OSRecord[]>([])
  const [refs, setRefs] = useState<Refs>({})
  const [loading, setLoading] = useState(true)
  const [q, setQ] = useState("")
  const [statusFilter, setStatusFilter] = useState<string>("")
  const [flagged, setFlagged] = useState(false)
  const [month, setMonth] = useState(() => { const d = new Date(); return new Date(d.getFullYear(), d.getMonth(), 1) })
  const [form, setForm] = useState<{ open: boolean; record?: OSRecord | null; preset?: Record<string, unknown> }>({ open: false })

  const load = useCallback(async () => {
    const p = new URLSearchParams({ entity: entity.id })
    if (page.view === "calendar") {
      const start = new Date(month.getFullYear(), month.getMonth(), 1 - month.getDay())
      const end = new Date(start); end.setDate(start.getDate() + 41)
      p.set("from", ymd(start)); p.set("to", ymd(end)); p.set("limit", "500")
    }
    if (q) p.set("q", q)
    if (statusFilter) p.set("status", statusFilter)
    if (flagged) p.set("flagged", "1")
    try {
      const d = await osApi(`/api/os/records?${p}`)
      setRecords(d.records); setRefs(d.refs)
    } catch { /* shown as empty */ }
    setLoading(false)
  }, [entity.id, page.view, month, q, statusFilter, flagged])
  useEffect(() => { const t = setTimeout(load, q ? 250 : 0); return () => clearTimeout(t) }, [load, q])

  const add = (preset?: Record<string, unknown>) => setForm({ open: true, record: null, preset })
  const open = (r: OSRecord) => router.push(`/dashboard/os/r/${r.id}`)
  const cols = columnsFor(entity, page)

  async function move(r: OSRecord, status: string) {
    setRecords((rs) => rs.map((x) => (x.id === r.id ? { ...x, status } : x)))
    await osApi(`/api/os/records/${r.id}`, { method: "PATCH", body: JSON.stringify({ status }) }).catch(() => load())
  }

  return (
    <div>
      <PageHeader title={page.label} sub={page.description || os.bp.explanations?.[page.id] || entity.description}
        right={<Button accent={os.accent} onClick={() => add(page.view === "calendar" && entity.date_field ? { [entity.date_field]: ymd(new Date()) } : undefined)}>
          <span style={{ display: "inline-flex", alignItems: "center", gap: 6 }}><Plus size={15} /> {page.view === "log" ? "Log" : "Add"} {entity.label.toLowerCase()}</span></Button>} />

      {page.view !== "calendar" && (
        <div style={{ display: "flex", gap: 10, flexWrap: "wrap", marginBottom: 14 }}>
          <div style={{ position: "relative", flex: "1 1 240px", maxWidth: 360 }}>
            <Search size={15} style={{ position: "absolute", left: 11, top: 12, color: T.faint }} />
            <input aria-label="Search" placeholder={`Search ${entity.plural.toLowerCase()}`} value={q} onChange={(e) => setQ(e.target.value)} style={{ ...inputStyle, paddingLeft: 32 }} />
          </div>
          {page.view !== "board" && !!entity.statuses?.length && (
            <select aria-label="Filter by status" value={statusFilter} onChange={(e) => setStatusFilter(e.target.value)} style={{ ...inputStyle, width: "auto" }}>
              <option value="">All statuses</option>{entity.statuses.map((s) => <option key={s.id} value={s.id}>{s.label}</option>)}
            </select>)}
          {entity.fields.some((f) => f.safe_min != null || f.safe_max != null) && (
            <label style={{ display: "flex", alignItems: "center", gap: 6, color: T.muted, fontSize: 13 }}>
              <input type="checkbox" checked={flagged} onChange={(e) => setFlagged(e.target.checked)} /> Out of range only</label>)}
        </div>
      )}

      {loading ? <Card><div style={{ color: T.muted }}>Loading...</div></Card>
        : page.view === "board" ? <Board entity={entity} records={records} refs={refs} onOpen={open} onMove={move} />
        : page.view === "calendar" ? <MonthCalendar entity={entity} records={records} refs={refs} month={month} setMonth={setMonth} onOpen={open} onAdd={(d) => add({ [entity.date_field!]: d })} />
        : <Table entity={entity} cols={cols} records={records} refs={refs} onOpen={open}
            empty={<Empty title={`No ${entity.plural.toLowerCase()} yet`} hint={q || statusFilter || flagged ? "Nothing matches these filters." : undefined}
              action={!q && !statusFilter && !flagged ? <Button accent={os.accent} onClick={() => add()}>Add the first {entity.label.toLowerCase()}</Button> : undefined} />} />}

      <Drawer open={form.open} onClose={() => setForm({ open: false })}>
        {form.open && <RecordForm entity={entity} record={form.record} preset={form.preset} onCancel={() => setForm({ open: false })}
          onSaved={() => { setForm({ open: false }); load() }} />}
      </Drawer>
    </div>
  )
}

export function Table({ entity, cols, records, refs, onOpen, empty }: { entity: OSEntity; cols: OSField[]; records: OSRecord[]; refs: Refs; onOpen: (r: OSRecord) => void; empty?: React.ReactNode }) {
  if (!records.length) return <Card>{empty ?? <Empty title={`No ${entity.plural.toLowerCase()} yet`} />}</Card>
  return (
    <Card pad={0} style={{ overflowX: "auto" }}>
      <table style={{ width: "100%", borderCollapse: "collapse", fontSize: 14 }}>
        <thead><tr>
          {cols.map((c) => <th key={c.key} style={th}>{c.label}</th>)}
          {!!entity.statuses?.length && <th style={th}>Status</th>}
        </tr></thead>
        <tbody>
          {records.map((r) => (
            <tr key={r.id} onClick={() => onOpen(r)} style={{ cursor: "pointer", borderTop: `1px solid ${T.line}`, background: r.flags?.length ? "rgba(239,68,68,0.06)" : undefined }}>
              {cols.map((c) => <td key={c.key} style={td}><FieldValue f={c} v={r.data[c.key]} refs={refs} link={false} /></td>)}
              {!!entity.statuses?.length && <td style={td}><StatusPill entity={entity} status={r.status} /></td>}
            </tr>
          ))}
        </tbody>
      </table>
    </Card>
  )
}
const th: React.CSSProperties = { textAlign: "left", padding: "12px 16px", fontSize: 11.5, letterSpacing: 0.6, textTransform: "uppercase", color: T.faint, fontWeight: 700, whiteSpace: "nowrap" }
const td: React.CSSProperties = { padding: "12px 16px", verticalAlign: "top" }

function Board({ entity, records, refs, onOpen, onMove }: { entity: OSEntity; records: OSRecord[]; refs: Refs; onOpen: (r: OSRecord) => void; onMove: (r: OSRecord, s: string) => void }) {
  const cols = columnsFor(entity).filter((c) => c.key !== entity.title_field).slice(0, 3)
  return (
    <div style={{ display: "grid", gridAutoFlow: "column", gridAutoColumns: "minmax(250px, 1fr)", gap: 12, overflowX: "auto", paddingBottom: 8 }}>
      {(entity.statuses ?? []).map((s) => {
        const items = records.filter((r) => r.status === s.id)
        return (
          <div key={s.id} style={{ background: T.panel, border: `1px solid ${T.line}`, borderRadius: 14, padding: 10, minHeight: 200 }}>
            <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", padding: "4px 6px 10px" }}>
              <Pill tone={s.tone ?? "neutral"}>{s.label}</Pill><span style={{ color: T.faint, fontSize: 12 }}>{items.length}</span>
            </div>
            {items.map((r) => (
              <div key={r.id} style={{ background: T.card, border: `1px solid ${r.flags?.length ? "#7f1d1d" : T.line}`, borderRadius: 10, padding: 12, marginBottom: 8 }}>
                <div onClick={() => onOpen(r)} style={{ cursor: "pointer", fontWeight: 700, marginBottom: 6 }}><RecordTitle entity={entity} r={r} refs={refs} /></div>
                {cols.map((c) => r.data[c.key] != null && <div key={c.key} style={{ fontSize: 12.5, color: T.muted }}>{c.label}: <FieldValue f={c} v={r.data[c.key]} refs={refs} link={false} /></div>)}
                <select aria-label="Move to" value={r.status ?? ""} onChange={(e) => onMove(r, e.target.value)}
                  style={{ ...inputStyle, marginTop: 8, padding: "6px 8px", fontSize: 12.5 }}>
                  {(entity.statuses ?? []).map((x) => <option key={x.id} value={x.id}>{x.id === r.status ? x.label : `Move to ${x.label}`}</option>)}
                </select>
              </div>
            ))}
          </div>
        )
      })}
    </div>
  )
}

function MonthCalendar({ entity, records, refs, month, setMonth, onOpen, onAdd }: {
  entity: OSEntity; records: OSRecord[]; refs: Refs; month: Date; setMonth: (d: Date) => void; onOpen: (r: OSRecord) => void; onAdd: (day: string) => void
}) {
  const [selected, setSelected] = useState(ymd(new Date()))
  const byDay = useMemo(() => {
    const m = new Map<string, OSRecord[]>()
    for (const r of records) {
      const d = String(r.data[entity.date_field!] ?? "").slice(0, 10)
      if (d) m.set(d, [...(m.get(d) ?? []), r])
    }
    return m
  }, [records, entity.date_field])
  const start = new Date(month.getFullYear(), month.getMonth(), 1 - month.getDay())
  const days = Array.from({ length: 42 }, (_, i) => { const d = new Date(start); d.setDate(start.getDate() + i); return d })
  const today = ymd(new Date())
  const dayItems = byDay.get(selected) ?? []
  return (
    <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit,minmax(min(100%,340px),1fr))", gap: 14, alignItems: "start" }}>
      <Card pad={12} style={{ gridColumn: "span 2" }}>
        <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", marginBottom: 10 }}>
          <button aria-label="Previous month" onClick={() => setMonth(new Date(month.getFullYear(), month.getMonth() - 1, 1))} style={navBtn}><ChevronLeft size={18} /></button>
          <div style={{ fontWeight: 800 }}>{month.toLocaleDateString("en-US", { month: "long", year: "numeric" })}</div>
          <button aria-label="Next month" onClick={() => setMonth(new Date(month.getFullYear(), month.getMonth() + 1, 1))} style={navBtn}><ChevronRight size={18} /></button>
        </div>
        <div style={{ display: "grid", gridTemplateColumns: "repeat(7, 1fr)", gap: 4 }}>
          {["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"].map((d) => <div key={d} style={{ fontSize: 11, color: T.faint, textAlign: "center", padding: 4 }}>{d}</div>)}
          {days.map((d) => {
            const key = ymd(d)
            const items = byDay.get(key) ?? []
            const inMonth = d.getMonth() === month.getMonth()
            return (
              <button key={key} onClick={() => setSelected(key)} aria-label={key}
                style={{ minHeight: 64, textAlign: "left", verticalAlign: "top", borderRadius: 8, padding: 6, cursor: "pointer",
                  background: key === selected ? T.soft : "transparent", border: `1px solid ${key === today ? T.muted : T.line}`, color: inMonth ? T.text : T.faint }}>
                <div style={{ fontSize: 12, fontWeight: key === today ? 800 : 500 }}>{d.getDate()}</div>
                {items.slice(0, 2).map((r) => <div key={r.id} style={{ fontSize: 10.5, marginTop: 3, whiteSpace: "nowrap", overflow: "hidden", textOverflow: "ellipsis", color: T.muted }}>
                  <RecordTitle entity={entity} r={r} refs={refs} /></div>)}
                {items.length > 2 && <div style={{ fontSize: 10.5, color: T.faint }}>+{items.length - 2} more</div>}
              </button>
            )
          })}
        </div>
      </Card>
      <Card title={new Date(selected + "T12:00:00").toLocaleDateString("en-US", { weekday: "long", month: "long", day: "numeric" })}
        right={<Button small kind="ghost" accent="" onClick={() => onAdd(selected)}>Add</Button>}>
        {dayItems.length ? dayItems.map((r) => (
          <div key={r.id} onClick={() => onOpen(r)} style={{ display: "flex", justifyContent: "space-between", gap: 8, padding: "10px 0", borderTop: `1px solid ${T.line}`, cursor: "pointer" }}>
            <span style={{ fontWeight: 600 }}><RecordTitle entity={entity} r={r} refs={refs} /></span><StatusPill entity={entity} status={r.status} />
          </div>
        )) : <div style={{ color: T.muted, fontSize: 13 }}>Nothing scheduled.</div>}
      </Card>
    </div>
  )
}
const navBtn: React.CSSProperties = { background: "none", border: `1px solid ${T.line}`, borderRadius: 8, color: T.text, cursor: "pointer", padding: 4, display: "flex" }

export function RecordLink({ r, children }: { r: OSRecord; children: React.ReactNode }) {
  return <Link href={`/dashboard/os/r/${r.id}`} style={{ color: "inherit", textDecoration: "none" }}>{children}</Link>
}
