"use client"
// Inputs and displays for every OS field type.
import { useEffect, useState } from "react"
import Link from "next/link"
import type { OSField, OSRecord } from "@/lib/os/types"
import { osApi, useOS } from "./context"
import { T, fmtDate, fmtTime, inputStyle, money } from "./kit"

export type Refs = Record<string, { entity: string; title: string }>

export function FieldValue({ f, v, refs, link = true }: { f: OSField; v: unknown; refs?: Refs; link?: boolean }) {
  if (v === null || v === undefined || v === "") return <span style={{ color: T.faint }}>-</span>
  switch (f.type) {
    case "money": return <>{money(v)}</>
    case "date": case "datetime": return <>{fmtDate(v)}</>
    case "time": return <>{fmtTime(v)}</>
    case "boolean": return <>{v ? "Yes" : "No"}</>
    case "multi_choice": return <>{(v as string[]).join(", ")}</>
    case "phone": return <a href={`tel:${v}`} style={{ color: "inherit" }}>{String(v).replace(/^\+1(\d{3})(\d{3})(\d{4})$/, "($1) $2-$3")}</a>
    case "email": return <a href={`mailto:${v}`} style={{ color: "inherit" }}>{String(v)}</a>
    case "url": return <a href={String(v)} target="_blank" rel="noreferrer" style={{ color: "inherit" }}>{String(v).replace(/^https?:\/\//, "")}</a>
    case "reference": {
      const r = refs?.[String(v)]
      const title = r?.title ?? "Record"
      return link ? <Link href={`/dashboard/os/r/${v}`} style={{ color: "inherit", textDecoration: "underline", textDecorationColor: T.line }}>{title}</Link> : <>{title}</>
    }
    case "photo": return <PhotoThumb path={String(v)} />
    case "number": case "decimal": {
      const out = (f.safe_min != null && (v as number) < f.safe_min) || (f.safe_max != null && (v as number) > f.safe_max)
      return <span style={{ color: out ? T.red : undefined, fontWeight: out ? 700 : undefined }} title={out ? `Safe range ${f.safe_min ?? ""}-${f.safe_max ?? ""}` : undefined}>
        {String(v)}{f.unit ? ` ${f.unit}` : ""}</span>
    }
    default: return <>{String(v)}</>
  }
}

export function PhotoThumb({ path, size = 44 }: { path: string; size?: number }) {
  const [url, setUrl] = useState<string>()
  useEffect(() => { osApi(`/api/os/files?path=${encodeURIComponent(path)}`).then((d) => setUrl(d.url)).catch(() => {}) }, [path])
  if (!url) return <span style={{ display: "inline-block", width: size, height: size, borderRadius: 8, background: T.soft }} />
  return <a href={url} target="_blank" rel="noreferrer"><img src={url} alt="" style={{ width: size, height: size, objectFit: "cover", borderRadius: 8, verticalAlign: "middle" }} /></a>
}

function RefPicker({ f, value, onChange }: { f: OSField; value: unknown; onChange: (v: unknown) => void }) {
  const os = useOS()
  const target = os.entity(f.ref_entity!)
  const [options, setOptions] = useState<OSRecord[]>([])
  useEffect(() => { osApi(`/api/os/records?entity=${target.id}&limit=500`).then((d) => setOptions(d.records)).catch(() => {}) }, [target.id])
  return (
    <select aria-label={f.label} value={String(value ?? "")} onChange={(e) => onChange(e.target.value || null)} style={inputStyle}>
      <option value="">{options.length ? `Choose ${target.label.toLowerCase()}` : `No ${target.plural.toLowerCase()} yet - add one first`}</option>
      {options.map((o) => <option key={o.id} value={o.id}>{String(o.data[target.title_field] ?? "Untitled")}</option>)}
    </select>
  )
}

function PhotoInput({ f, value, onChange }: { f: OSField; value: unknown; onChange: (v: unknown) => void }) {
  const [busy, setBusy] = useState(false)
  const [err, setErr] = useState<string>()
  async function upload(file: File) {
    setBusy(true); setErr(undefined)
    try {
      const fd = new FormData()
      fd.append("file", file)
      const d = await osApi("/api/os/files", { method: "POST", body: fd })
      onChange(d.path)
    } catch (e) { setErr(e instanceof Error ? e.message : "Upload failed") }
    setBusy(false)
  }
  return (
    <div style={{ display: "flex", alignItems: "center", gap: 10 }}>
      {typeof value === "string" && value && <PhotoThumb path={value} size={52} />}
      <label style={{ ...inputStyle, width: "auto", cursor: "pointer", color: T.muted }}>
        {busy ? "Uploading..." : value ? "Replace photo" : "Add photo"}
        <input aria-label={f.label} type="file" accept="image/*" capture="environment" style={{ display: "none" }}
          onChange={(e) => e.target.files?.[0] && upload(e.target.files[0])} />
      </label>
      {typeof value === "string" && value && <button type="button" onClick={() => onChange(null)} style={{ background: "none", border: "none", color: T.faint, cursor: "pointer" }}>Remove</button>}
      {err && <span style={{ color: T.red, fontSize: 12 }}>{err}</span>}
    </div>
  )
}

export function FieldInput({ f, value, onChange }: { f: OSField; value: unknown; onChange: (v: unknown) => void }) {
  const str = value === null || value === undefined ? "" : String(value)
  switch (f.type) {
    case "long_text": return <textarea aria-label={f.label} value={str} rows={3} onChange={(e) => onChange(e.target.value)} style={{ ...inputStyle, resize: "vertical" }} />
    case "number": case "decimal": case "money":
      return <input aria-label={f.label} inputMode="decimal" value={str} placeholder={f.safe_min != null || f.safe_max != null ? `Safe ${f.safe_min ?? ""}-${f.safe_max ?? ""}` : f.type === "money" ? "0.00" : ""}
        onChange={(e) => onChange(e.target.value)} style={inputStyle} />
    case "boolean": return (
      <label style={{ display: "flex", alignItems: "center", gap: 8, color: T.muted }}>
        <input aria-label={f.label} type="checkbox" checked={value === true} onChange={(e) => onChange(e.target.checked)} /> {f.label}
      </label>)
    case "date": return <input aria-label={f.label} type="date" value={str} onChange={(e) => onChange(e.target.value)} style={inputStyle} />
    case "time": return <input aria-label={f.label} type="time" value={str} onChange={(e) => onChange(e.target.value)} style={inputStyle} />
    case "datetime": return <input aria-label={f.label} type="datetime-local" value={str.slice(0, 16)} onChange={(e) => onChange(e.target.value)} style={inputStyle} />
    case "choice": return (
      <select aria-label={f.label} value={str} onChange={(e) => onChange(e.target.value || null)} style={inputStyle}>
        <option value="">Choose...</option>
        {(f.choices ?? []).map((c) => <option key={c} value={c}>{c}</option>)}
      </select>)
    case "multi_choice": {
      const sel = Array.isArray(value) ? (value as string[]) : []
      return (
        <div style={{ display: "flex", flexWrap: "wrap", gap: 6 }}>
          {(f.choices ?? []).map((c) => {
            const on = sel.includes(c)
            return <button key={c} type="button" onClick={() => onChange(on ? sel.filter((x) => x !== c) : [...sel, c])}
              style={{ borderRadius: 999, padding: "5px 11px", fontSize: 12.5, cursor: "pointer", border: `1px solid ${on ? T.text : T.line}`, background: on ? T.soft : "transparent", color: on ? T.text : T.muted }}>{c}</button>
          })}
        </div>)
    }
    case "reference": return <RefPicker f={f} value={value} onChange={onChange} />
    case "photo": return <PhotoInput f={f} value={value} onChange={onChange} />
    case "phone": return <input aria-label={f.label} type="tel" value={str} onChange={(e) => onChange(e.target.value)} style={inputStyle} />
    case "email": return <input aria-label={f.label} type="email" value={str} onChange={(e) => onChange(e.target.value)} style={inputStyle} />
    default: return <input aria-label={f.label} value={str} onChange={(e) => onChange(e.target.value)} style={inputStyle} />
  }
}
